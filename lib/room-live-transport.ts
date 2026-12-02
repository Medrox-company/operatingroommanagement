import type { SupabaseClient } from '@supabase/supabase-js';

export type RoomLiveTable = 'operating_rooms' | 'operating_room_live_state';

/** Probe with the user's hospital JWT. Older databases keep the legacy stream. */
export async function resolveRoomLiveTable(client: SupabaseClient, hospitalId: string): Promise<RoomLiveTable> {
  try {
    const { error } = await client.from('operating_room_live_state')
      .select('id').eq('hospital_id', hospitalId).limit(1);
    return error ? 'operating_rooms' : 'operating_room_live_state';
  } catch {
    return 'operating_rooms';
  }
}

/** Keep the shared logical event contract; never invent an empty archive. */
export function normalizeRoomLiveRecord(
  record: Record<string, unknown> | null,
  physicalTable: string,
): Record<string, unknown> | null {
  if (!record || physicalTable !== 'operating_room_live_state') return record;
  const state = record.live_state;
  // DELETE may carry only the replica identity, sufficient to remove this ID.
  if (!state || typeof state !== 'object' || Array.isArray(state)) {
    return { id: record.id, hospital_id: record.hospital_id, state_revision: record.state_revision };
  }
  const { completed_operations: _archive, ...live } = state as Record<string, unknown>;
  return { ...live, id: record.id, hospital_id: record.hospital_id,
    state_revision: record.state_revision, __archive_changed: record.archive_changed === true };
}
