import { NextRequest } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { isWatchSecret, watchHash, watchReply } from '@/lib/watch-server';

export const runtime = 'nodejs';

/** Hodinky se odpojí samy (Odpojit v nastavení hodinek). Klíč přestane platit. */
export async function DELETE(request: NextRequest) {
  const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/)?.[1];
  if (!isWatchSecret(token)) return watchReply({ success: true });
  try {
    const { error } = await getSupabaseAdmin().from('watch_devices')
      .update({ revoked_at: new Date().toISOString() })
      .eq('token_hash', watchHash(token)).is('revoked_at', null);
    if (error) throw error;
    return watchReply({ success: true });
  } catch {
    return watchReply({ error: 'Odpojení hodinek nelze potvrdit.' }, 503);
  }
}
