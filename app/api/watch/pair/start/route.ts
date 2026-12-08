import { NextRequest } from 'next/server';
import { getClientIdentifier, rateLimit } from '@/lib/auth/rate-limit';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import {
  isMissingWatchTable,
  newWatchCode,
  newWatchSecret,
  WATCH_PAIRING_TTL_MS,
  WATCH_TABLES_MISSING,
  watchHash,
  watchReply,
} from '@/lib/watch-server';

export const runtime = 'nodejs';

/**
 * Hodinky si vyžádají šestimístný kód k zobrazení a tajemství, kterým si po
 * potvrzení kódu v aplikaci vyzvednou vlastní klíč. Uloží se jen otisky.
 */
export async function POST(request: NextRequest) {
  const limit = rateLimit(`watch-pair-start:${getClientIdentifier(request.headers)}`, { limit: 10, windowMs: 10 * 60_000 });
  if (!limit.success) {
    return watchReply({ error: 'Příliš mnoho pokusů. Zkuste to za chvíli.' }, 429, { 'Retry-After': String(limit.retryAfterSec) });
  }
  try {
    const db = getSupabaseAdmin();
    const now = new Date();
    const failure = (error: { code?: string; message?: string }) =>
      watchReply({ error: isMissingWatchTable(error) ? WATCH_TABLES_MISSING : 'Párování teď není dostupné.' }, 503);

    // Úklid: nepotřebná párování starší než den (jen otisky, nic jiného neobsahují).
    await db.from('watch_pairings').delete().lt('expires_at', new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString())
      .then(() => undefined, () => undefined);

    const pollSecret = newWatchSecret();
    const expiresAt = new Date(now.getTime() + WATCH_PAIRING_TTL_MS).toISOString();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const code = newWatchCode();
      const codeHash = watchHash(code);
      // Kód se nesmí shodovat s jiným čekajícím párováním, jinak by ho
      // potvrzení v aplikaci nedokázalo přiřadit.
      const clash = await db.from('watch_pairings').select('id')
        .eq('code_hash', codeHash).is('confirmed_at', null).gt('expires_at', now.toISOString()).limit(1);
      if (clash.error) return failure(clash.error);
      if ((clash.data ?? []).length > 0) continue;
      const { error } = await db.from('watch_pairings').insert({ code_hash: codeHash, poll_hash: watchHash(pollSecret), expires_at: expiresAt });
      if (error) return failure(error);
      return watchReply({ code, pollSecret, expiresAt }, 201);
    }
    return watchReply({ error: 'Kód se nepodařilo vytvořit. Zkuste to znovu.' }, 503);
  } catch {
    return watchReply({ error: 'Párování teď není dostupné.' }, 503);
  }
}
