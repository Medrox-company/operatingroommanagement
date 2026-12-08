import { NextRequest } from 'next/server';
import { getClientIdentifier, rateLimit } from '@/lib/auth/rate-limit';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import {
  isMissingWatchTable,
  isWatchSecret,
  newWatchSecret,
  readWatchJson,
  verifyWatchAccount,
  watchAccountFailureReply,
  WATCH_DEVICE_TTL_MS,
  WATCH_TABLES_MISSING,
  watchHash,
  watchReply,
} from '@/lib/watch-server';

export const runtime = 'nodejs';

interface PairingRow {
  id: string;
  expires_at: string;
  confirmed_at: string | null;
  consumed_at: string | null;
  user_id: string | null;
  hospital_id: string | null;
  role: string | null;
  label: string | null;
}

/**
 * Hodinky se ptají, jestli uživatel kód potvrdil. Po potvrzení dostanou
 * jedinkrát vlastní klíč; párování se tím spotřebuje.
 */
export async function POST(request: NextRequest) {
  const limit = rateLimit(`watch-pair-poll:${getClientIdentifier(request.headers)}`, { limit: 60, windowMs: 60_000 });
  if (!limit.success) {
    return watchReply({ error: 'Příliš mnoho dotazů.' }, 429, { 'Retry-After': String(limit.retryAfterSec) });
  }
  const body = await readWatchJson(request);
  if (!body || !isWatchSecret(body.pollSecret)) return watchReply({ error: 'Neplatný požadavek.' }, 400);
  try {
    const db = getSupabaseAdmin();
    const now = new Date();
    const { data, error } = await db.from('watch_pairings')
      .select('id,expires_at,confirmed_at,consumed_at,user_id,hospital_id,role,label')
      .eq('poll_hash', watchHash(body.pollSecret)).maybeSingle();
    if (error) return watchReply({ error: isMissingWatchTable(error) ? WATCH_TABLES_MISSING : 'Párování teď není dostupné.' }, 503);
    const pairing = data as PairingRow | null;
    if (!pairing || pairing.consumed_at || Date.parse(pairing.expires_at) <= now.getTime()) {
      return watchReply({ status: 'expired', error: 'Kód vypršel. Zobrazte nový.' }, 410);
    }
    if (!pairing.confirmed_at || !pairing.user_id || !pairing.hospital_id || !pairing.role || !pairing.label) {
      return watchReply({ status: 'pending', expiresAt: pairing.expires_at }, 202);
    }

    // Spotřebovat párování dřív, než vznikne klíč: souběžný dotaz už nic nedostane.
    const claim = await db.from('watch_pairings').update({ consumed_at: now.toISOString() })
      .eq('id', pairing.id).is('consumed_at', null).select('id').maybeSingle();
    if (claim.error) return watchReply({ error: 'Párování teď není dostupné.' }, 503);
    if (claim.data?.id !== pairing.id) return watchReply({ status: 'expired', error: 'Kód vypršel. Zobrazte nový.' }, 410);

    const account = await verifyWatchAccount(db, {
      userId: pairing.user_id, role: pairing.role, hospitalId: pairing.hospital_id, sinceMs: Date.parse(pairing.confirmed_at),
    });
    if ('failure' in account) return watchAccountFailureReply(account.failure);

    const token = newWatchSecret();
    const expiresAt = new Date(now.getTime() + WATCH_DEVICE_TTL_MS).toISOString();
    const inserted = await db.from('watch_devices').insert({
      user_id: pairing.user_id,
      hospital_id: pairing.hospital_id,
      role: pairing.role,
      label: pairing.label,
      token_hash: watchHash(token),
      created_at: now.toISOString(),
      expires_at: expiresAt,
    });
    if (inserted.error) return watchReply({ error: 'Hodinky se nepodařilo spárovat. Zobrazte nový kód.' }, 503);
    const hospital = await db.from('hospitals').select('hospital_name').eq('id', pairing.hospital_id).maybeSingle();
    return watchReply({
      status: 'paired',
      token,
      expiresAt,
      userName: account.name,
      hospitalName: (hospital.data as { hospital_name?: string | null } | null)?.hospital_name ?? null,
    });
  } catch {
    return watchReply({ error: 'Párování teď není dostupné.' }, 503);
  }
}
