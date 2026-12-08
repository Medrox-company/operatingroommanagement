import 'server-only';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';
import { isSuperAdminRole } from './auth/roles';
import type { SessionPayload } from './auth/session';
import { requireHospitalIdAccess } from './hospital/access';
import { getSupabaseAdmin } from './supabase-server';

/**
 * Ověřování aplikace Apple Watch (scripts/26-apple-watch.sql).
 *
 * Hodinky nemají přihlašovací údaje. Spárují se kódem, který uživatel zadá
 * v přihlášené aplikaci, a dostanou vlastní klíč. Databáze zná jen jeho otisk.
 * Klíč patří jednomu uživateli a jedné nemocnici a při každém požadavku se
 * znovu ověří, že účet je aktivní, má stejnou roli, heslo se od spárování
 * nezměnilo, přístup k nemocnici trvá a role smí do modulu Operační sály.
 */

/** Jak dlouho platí kód na hodinkách. */
export const WATCH_PAIRING_TTL_MS = 10 * 60 * 1000;
/** Jak dlouho si hodinky smí vyzvednout klíč po potvrzení kódu. */
export const WATCH_PICKUP_TTL_MS = 2 * 60 * 1000;
/** Platnost klíče hodinek. Potom je spárujte znovu. */
export const WATCH_DEVICE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** Modul, do kterého musí role smět, aby z hodinek viděla a ovládala sály. */
export const WATCH_MODULE_ID = 'dashboard';

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const LAST_USED_INTERVAL_MS = 5 * 60 * 1000;

export const watchReply = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });

export function watchHash(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** Šestimístný kód pro zobrazení na hodinkách. */
export function newWatchCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

/** Tajemství pro vyzvednutí klíče a samotný klíč hodinek (32 náhodných bajtů). */
export function newWatchSecret(): string {
  return randomBytes(32).toString('base64url');
}

export function isWatchSecret(value: unknown): value is string {
  return typeof value === 'string' && TOKEN_PATTERN.test(value);
}

/** Tabulky hodinek ještě nejsou v databázi (scripts/26-apple-watch.sql). */
export function isMissingWatchTable(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const message = error.message ?? '';
  return error.code === '42P01' || error.code === 'PGRST205'
    || (/watch_(?:pairings|devices)/.test(message) && /does not exist|could not find/i.test(message));
}

export const WATCH_TABLES_MISSING = 'Ovládání z hodinek ještě není v databázi zapnuté (scripts/26-apple-watch.sql).';

export interface WatchAccount {
  name: string;
  role: string;
}

export type WatchAccountFailure = 'unavailable' | 'account' | 'hospital' | 'module';

/**
 * Aktuální stav účtu pro hodinky: aktivní, stejná role, heslo nezměněné od
 * `sinceMs`, přístup k nemocnici a modul Operační sály.
 */
export async function verifyWatchAccount(
  db: SupabaseClient,
  input: { userId: string; role: string; hospitalId: string; sinceMs: number },
): Promise<WatchAccount | { failure: WatchAccountFailure }> {
  const { data: user, error } = await db.from('app_users')
    .select('name,is_active,role,password_changed_at').eq('id', input.userId).maybeSingle();
  if (error) return { failure: 'unavailable' };
  const changedAt = user?.password_changed_at ? Date.parse(user.password_changed_at) : NaN;
  if (!user?.is_active || user.role !== input.role || (Number.isFinite(changedAt) && changedAt > input.sinceMs)) {
    return { failure: 'account' };
  }
  const session: SessionPayload = {
    sub: input.userId, email: '', role: input.role, name: user.name ?? '', hospitalId: input.hospitalId,
    iat: input.sinceMs, exp: input.sinceMs + WATCH_DEVICE_TTL_MS,
  };
  const access = await requireHospitalIdAccess(session, input.hospitalId);
  if (access instanceof NextResponse) return { failure: access.status === 503 ? 'unavailable' : 'hospital' };
  if (!isSuperAdminRole(user.role)) {
    const { data: module, error: moduleError } = await db.from('app_modules')
      .select('is_enabled,allowed_roles').eq('id', WATCH_MODULE_ID).eq('hospital_id', input.hospitalId).maybeSingle();
    if (moduleError) return { failure: 'unavailable' };
    if (!module?.is_enabled || !Array.isArray(module.allowed_roles) || !module.allowed_roles.includes(user.role)) {
      return { failure: 'module' };
    }
  }
  return { name: user.name ?? '', role: user.role };
}

/** Odpověď hodinkám, když účet neprošel ověřením. Kód 401 znamená „spárujte znovu“. */
export function watchAccountFailureReply(failure: WatchAccountFailure): NextResponse {
  switch (failure) {
    case 'unavailable': return watchReply({ error: 'Oprávnění nelze ověřit. Zkuste to za chvíli.' }, 503);
    case 'account': return watchReply({ error: 'Účet se změnil. Spárujte hodinky znovu.', reason: 'account' }, 401);
    case 'hospital': return watchReply({ error: 'K nemocnici už nemáte přístup.', reason: 'hospital' }, 401);
    case 'module': return watchReply({ error: 'K operačním sálům nemáte přidělený přístup.', reason: 'module' }, 403);
  }
}

export interface WatchDevice {
  id: string;
  userId: string;
  hospitalId: string;
  role: string;
  label: string;
  account: WatchAccount;
  db: SupabaseClient;
}

interface WatchDeviceRow {
  id: string;
  user_id: string;
  hospital_id: string;
  role: string;
  label: string;
  created_at: string;
  expires_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}

/** Ověří klíč hodinek z hlavičky `Authorization: Bearer …` a účet, ke kterému patří. */
export async function authenticateWatch(request: NextRequest, now = new Date()): Promise<WatchDevice | NextResponse> {
  const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/)?.[1];
  if (!isWatchSecret(token)) return watchReply({ error: 'Hodinky nejsou spárované.', reason: 'token' }, 401);
  try {
    const db = getSupabaseAdmin();
    const { data, error } = await db.from('watch_devices')
      .select('id,user_id,hospital_id,role,label,created_at,expires_at,last_used_at,revoked_at')
      .eq('token_hash', watchHash(token)).maybeSingle();
    if (error) return watchReply({ error: isMissingWatchTable(error) ? WATCH_TABLES_MISSING : 'Hodinky nelze ověřit.' }, 503);
    const row = data as WatchDeviceRow | null;
    if (!row || row.revoked_at || Date.parse(row.expires_at) <= now.getTime()) {
      return watchReply({ error: 'Spárování skončilo. Spárujte hodinky znovu.', reason: 'token' }, 401);
    }
    const account = await verifyWatchAccount(db, {
      userId: row.user_id, role: row.role, hospitalId: row.hospital_id, sinceMs: Date.parse(row.created_at),
    });
    if ('failure' in account) return watchAccountFailureReply(account.failure);
    const lastUsed = row.last_used_at ? Date.parse(row.last_used_at) : 0;
    if (!(now.getTime() - lastUsed < LAST_USED_INTERVAL_MS)) {
      // Jen orientační údaj pro seznam hodinek v aplikaci; chyba nic neblokuje.
      await db.from('watch_devices').update({ last_used_at: now.toISOString() }).eq('id', row.id).then(() => undefined, () => undefined);
    }
    return { id: row.id, userId: row.user_id, hospitalId: row.hospital_id, role: row.role, label: row.label, account, db };
  } catch {
    return watchReply({ error: 'Hodinky nelze ověřit.' }, 503);
  }
}

/** Popis hodinek v seznamu: 1–60 znaků bez řídicích znaků. */
export function normalizeWatchLabel(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return 'Apple Watch';
  if (typeof value !== 'string') return null;
  const label = value.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return label.length >= 1 && label.length <= 60 ? label : null;
}

/** Tělo požadavku jako objekt JSON (nejvýš 4 kB), jinak null. */
export async function readWatchJson(request: Request): Promise<Record<string, unknown> | null> {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return null;
  const text = await request.text().catch(() => '');
  if (!text || text.length > 4096) return null;
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
  } catch {
    return null;
  }
}
