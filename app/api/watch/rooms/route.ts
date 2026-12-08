import { NextRequest, NextResponse } from 'next/server';
import { rateLimit } from '@/lib/auth/rate-limit';
import { authenticateWatch, watchReply } from '@/lib/watch-server';
import { activeWatchStatuses, watchRoomSummary, type WatchRoomRow, type WatchStatusRow } from '@/lib/watch-rooms';

export const runtime = 'nodejs';

const ROOM_COLUMNS = 'id,name,current_step_index,phase_started_at,is_paused,is_locked,is_emergency,state_revision,status_history';

/** Přehled sálů nemocnice pro hodinky: fáze, její barva, ikona a začátek. Nic o pacientech. */
export async function GET(request: NextRequest) {
  const device = await authenticateWatch(request);
  if (device instanceof NextResponse) return device;
  const limit = rateLimit(`watch-rooms:${device.id}`, { limit: 120, windowMs: 60_000 });
  if (!limit.success) {
    return watchReply({ error: 'Příliš mnoho dotazů.' }, 429, { 'Retry-After': String(limit.retryAfterSec) });
  }
  try {
    const { db, hospitalId } = device;
    const [rooms, statuses, hospital] = await Promise.all([
      db.from('operating_rooms').select(ROOM_COLUMNS).eq('hospital_id', hospitalId)
        .order('sort_order', { ascending: true, nullsFirst: false }).order('name', { ascending: true }),
      db.from('workflow_statuses').select('*').eq('hospital_id', hospitalId),
      db.from('hospitals').select('hospital_name').eq('id', hospitalId).maybeSingle(),
    ]);
    if (rooms.error || statuses.error) throw new Error('rooms');
    const phases = activeWatchStatuses((statuses.data ?? []) as WatchStatusRow[]);
    return watchReply({
      serverTime: new Date().toISOString(),
      userName: device.account.name,
      hospitalName: (hospital.data as { hospital_name?: string | null } | null)?.hospital_name ?? null,
      rooms: ((rooms.data ?? []) as unknown as WatchRoomRow[]).map(row => watchRoomSummary(row, phases)),
    });
  } catch {
    return watchReply({ error: 'Sály teď nelze načíst.' }, 503);
  }
}
