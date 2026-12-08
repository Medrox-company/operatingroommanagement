import { NextRequest, NextResponse } from 'next/server';
import { assertSameOrigin } from '@/lib/auth/csrf';
import { requireHospitalAccess } from '@/lib/hospital/access';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { isMissingWatchTable, watchReply } from '@/lib/watch-server';

export const runtime = 'nodejs';

const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface DeviceRow {
  id: string;
  label: string;
  created_at: string;
  expires_at: string;
  last_used_at: string | null;
}

/** Spárované hodinky přihlášeného uživatele v aktuální nemocnici. */
export async function GET(request: NextRequest) {
  const access = await requireHospitalAccess(request);
  if (access instanceof NextResponse) return access;
  try {
    const { data, error } = await getSupabaseAdmin().from('watch_devices')
      .select('id,label,created_at,expires_at,last_used_at')
      .eq('user_id', access.user.sub).eq('hospital_id', access.hospitalId)
      .is('revoked_at', null).gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false }).limit(20);
    if (error) {
      if (isMissingWatchTable(error)) return watchReply({ available: false, devices: [] });
      throw error;
    }
    return watchReply({
      available: true,
      devices: ((data ?? []) as DeviceRow[]).map(row => ({
        id: row.id,
        label: row.label,
        createdAt: row.created_at,
        expiresAt: row.expires_at,
        lastUsedAt: row.last_used_at,
      })),
    });
  } catch {
    return watchReply({ error: 'Seznam hodinek teď není dostupný.' }, 503);
  }
}

/** Odpojí hodinky: jejich klíč přestane okamžitě platit. */
export async function DELETE(request: NextRequest) {
  const csrf = assertSameOrigin(request);
  if (csrf) return csrf;
  const access = await requireHospitalAccess(request);
  if (access instanceof NextResponse) return access;
  const id = request.nextUrl.searchParams.get('id') ?? '';
  if (!ID_PATTERN.test(id)) return watchReply({ error: 'Neplatné hodinky.' }, 400);
  try {
    const { data, error } = await getSupabaseAdmin().from('watch_devices')
      .update({ revoked_at: new Date().toISOString() })
      .eq('id', id).eq('user_id', access.user.sub).eq('hospital_id', access.hospitalId).is('revoked_at', null)
      .select('id').maybeSingle();
    if (error) throw error;
    if (data?.id !== id) return watchReply({ error: 'Hodinky už spárované nejsou.' }, 404);
    return watchReply({ success: true });
  } catch {
    return watchReply({ error: 'Odpojení hodinek nelze potvrdit.' }, 503);
  }
}
