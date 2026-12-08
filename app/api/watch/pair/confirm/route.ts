import { NextRequest, NextResponse } from 'next/server';
import { assertSameOrigin } from '@/lib/auth/csrf';
import { rateLimit } from '@/lib/auth/rate-limit';
import { requireHospitalAccess } from '@/lib/hospital/access';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import {
  isMissingWatchTable,
  normalizeWatchLabel,
  readWatchJson,
  verifyWatchAccount,
  WATCH_PICKUP_TTL_MS,
  WATCH_TABLES_MISSING,
  watchHash,
  watchReply,
} from '@/lib/watch-server';

export const runtime = 'nodejs';

/**
 * Přihlášený uživatel v aplikaci potvrdí kód z hodinek. Hodinky pak dostanou
 * klíč k jeho účtu a k nemocnici, ve které je právě přihlášený.
 */
export async function POST(request: NextRequest) {
  const csrf = assertSameOrigin(request);
  if (csrf) return csrf;
  const access = await requireHospitalAccess(request);
  if (access instanceof NextResponse) return access;
  const limit = rateLimit(`watch-pair-confirm:${access.user.sub}`, { limit: 10, windowMs: 10 * 60_000 });
  if (!limit.success) {
    return watchReply({ error: 'Příliš mnoho pokusů. Zkuste to za chvíli.' }, 429, { 'Retry-After': String(limit.retryAfterSec) });
  }
  const body = await readWatchJson(request);
  const code = typeof body?.code === 'string' ? body.code.replace(/\s+/g, '') : '';
  const label = normalizeWatchLabel(body?.label);
  if (!/^\d{6}$/.test(code)) return watchReply({ error: 'Zadejte šestimístný kód z hodinek.' }, 400);
  if (!label) return watchReply({ error: 'Název hodinek může mít nejvýš 60 znaků.' }, 400);

  try {
    const db = getSupabaseAdmin();
    const account = await verifyWatchAccount(db, {
      userId: access.user.sub, role: access.user.role, hospitalId: access.hospitalId, sinceMs: access.user.iat,
    });
    if ('failure' in account) {
      if (account.failure === 'module') return watchReply({ error: 'K operačním sálům nemáte přidělený přístup.' }, 403);
      if (account.failure === 'unavailable') return watchReply({ error: 'Oprávnění nelze ověřit. Zkuste to za chvíli.' }, 503);
      return watchReply({ error: 'Přihlaste se znovu.' }, 403);
    }

    const now = new Date();
    const pending = await db.from('watch_pairings').select('id')
      .eq('code_hash', watchHash(code)).is('confirmed_at', null).gt('expires_at', now.toISOString()).limit(2);
    if (pending.error) {
      return isMissingWatchTable(pending.error)
        ? watchReply({ error: WATCH_TABLES_MISSING, tablesMissing: true }, 503)
        : watchReply({ error: 'Párování teď není dostupné.' }, 503);
    }
    const matches = (pending.data ?? []) as Array<{ id: string }>;
    if (matches.length === 0) return watchReply({ error: 'Kód neplatí nebo vypršel. Na hodinkách zobrazte nový.' }, 404);
    if (matches.length > 1) return watchReply({ error: 'Kód nelze jednoznačně přiřadit. Na hodinkách zobrazte nový.' }, 409);

    const confirmed = await db.from('watch_pairings').update({
      confirmed_at: now.toISOString(),
      user_id: access.user.sub,
      hospital_id: access.hospitalId,
      role: access.user.role,
      label,
      // Hodinky si klíč vyzvednou během několika sekund; déle nečeká.
      expires_at: new Date(now.getTime() + WATCH_PICKUP_TTL_MS).toISOString(),
    }).eq('id', matches[0].id).is('confirmed_at', null).gt('expires_at', now.toISOString()).select('id').maybeSingle();
    if (confirmed.error) return watchReply({ error: 'Párování teď není dostupné.' }, 503);
    if (confirmed.data?.id !== matches[0].id) return watchReply({ error: 'Kód neplatí nebo vypršel. Na hodinkách zobrazte nový.' }, 404);
    return watchReply({ success: true, label });
  } catch {
    return watchReply({ error: 'Párování teď není dostupné.' }, 503);
  }
}
