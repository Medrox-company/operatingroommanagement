import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Klíče pro Power BI uložené v databázi (tabulka `powerbi_keys`,
 * scripts/24-powerbi-keys.sql). V tabulce je jen otisk klíče; přístup má
 * pouze server přes service role.
 */
export const POWERBI_KEYS_TABLE = 'powerbi_keys';
export const POWERBI_KEYS_SCRIPT = 'scripts/24-powerbi-keys.sql';

export interface PowerBiKeyRecord {
  id: string;
  label: string;
  hint: string;
  createdAt: string;
  createdByName: string | null;
  revokedAt: string | null;
  lastUsedAt: string | null;
}

type DbError = { code?: string; message?: string } | null | undefined;

/** Neproběhlá migrace — tabulka neexistuje nebo ji PostgREST ještě nezná. */
export function isMissingPowerBiKeysTable(error: DbError): boolean {
  if (!error) return false;
  if (error.code === '42P01' || error.code === 'PGRST205') return true;
  const message = error.message ?? '';
  return message.includes(POWERBI_KEYS_TABLE) && /does not exist|schema cache|could not find/i.test(message);
}

export const POWERBI_KEY_COLUMNS = 'id,label,key_hint,created_at,created_by_name,revoked_at,last_used_at';

export function toPowerBiKeyRecord(row: Record<string, unknown>): PowerBiKeyRecord {
  const text = (value: unknown) => typeof value === 'string' && value ? value : null;
  return {
    id: String(row.id),
    label: String(row.label ?? ''),
    hint: String(row.key_hint ?? ''),
    createdAt: String(row.created_at ?? ''),
    createdByName: text(row.created_by_name),
    revokedAt: text(row.revoked_at),
    lastUsedAt: text(row.last_used_at),
  };
}

export type PowerBiKeyLookup =
  | { status: 'found'; hospitalId: string; keyId: string }
  | { status: 'none' }
  | { status: 'error' };

/**
 * Najde platný (nezneplatněný) klíč podle otisku. Chybějící tabulka znamená
 * „v databázi žádné klíče“, ne chybu — dál platí klíče z proměnné prostředí.
 */
export async function findPowerBiKeyInDatabase(admin: SupabaseClient, hash: string): Promise<PowerBiKeyLookup> {
  const { data, error } = await admin.from(POWERBI_KEYS_TABLE)
    .select('id,hospital_id')
    .eq('key_hash', hash)
    .is('revoked_at', null)
    .maybeSingle();
  if (error) return isMissingPowerBiKeysTable(error) ? { status: 'none' } : { status: 'error' };
  if (!data) return { status: 'none' };
  return { status: 'found', hospitalId: String(data.hospital_id), keyId: String(data.id) };
}

/** Zapíše čas posledního použití; selhání nesmí shodit načtení statistik. */
export async function markPowerBiKeyUsed(admin: SupabaseClient, keyId: string, at: Date): Promise<void> {
  try {
    const { error } = await admin.from(POWERBI_KEYS_TABLE).update({ last_used_at: at.toISOString() }).eq('id', keyId);
    if (error) console.warn('[Power BI] Čas použití klíče se nepodařilo zapsat:', error.message);
  } catch (error) {
    console.warn('[Power BI] Čas použití klíče se nepodařilo zapsat:', error instanceof Error ? error.message : error);
  }
}
