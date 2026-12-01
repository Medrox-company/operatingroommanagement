import type { OperatingRoom } from '../types';

export interface TimelinePauseEvent {
  id: string;
  operating_room_id: string;
  event_type: string;
  timestamp: string;
  step_index?: number | null;
}
export interface TimelinePauseInterval {
  startMs: number;
  endMs: number;
  ongoing: boolean;
}

/** Pair recorded pause/resume events. Never invent a pause start or extend a
 * finished pause to an estimated cycle end. The live snapshot fills the short
 * gap before its corresponding history event arrives over realtime.
 */
export function timelinePauseIntervals(
  events: readonly TimelinePauseEvent[], nowMs: number,
  liveRoom?: Pick<OperatingRoom, 'isPaused' | 'pausedAt'>,
): TimelinePauseInterval[] {
  if (!Number.isFinite(nowMs)) return [];
  const intervals: TimelinePauseInterval[] = [];
  let start: number | null = null;
  let lastStop = -Infinity;
  const seen = new Set<string>();
  const ordered = events.map(event => ({ ...event, ms: Date.parse(event.timestamp) }))
    .filter(event => Number.isFinite(event.ms) && event.ms <= nowMs)
    .sort((a, b) => a.ms - b.ms);
  for (const event of ordered) {
    if (seen.has(event.id)) continue;
    seen.add(event.id);
    if (event.event_type === 'pause') {
      start ??= event.ms;
    } else if (event.event_type === 'resume' || event.event_type === 'operation_end'
      || event.event_type === 'operation_completed' || event.event_type === 'operation_start'
      || event.event_type === 'step_change' && event.step_index === 0) {
      if (start !== null && event.ms > start) intervals.push({ startMs: start, endMs: event.ms, ongoing: false });
      start = null;
      lastStop = event.ms;
    }
  }
  if (liveRoom) {
    const snapshotStart = Date.parse(liveRoom.pausedAt ?? '');
    start = liveRoom.isPaused ? Number.isFinite(snapshotStart) && snapshotStart <= nowMs ? snapshotStart : start : null;
    if (start !== null && start <= lastStop) start = null;
  }
  if (start !== null && nowMs > start) intervals.push({ startMs: start, endMs: nowMs, ongoing: true });
  const merged: TimelinePauseInterval[] = [];
  for (const interval of intervals.sort((a, b) => a.startMs - b.startMs)) {
    const previous = merged.at(-1);
    if (previous && interval.startMs <= previous.endMs) {
      previous.endMs = Math.max(previous.endMs, interval.endMs);
      previous.ongoing ||= interval.ongoing;
    } else merged.push({ ...interval });
  }
  return merged;
}

export function timelinePausesByRoom(
  events: ReadonlyMap<string, readonly TimelinePauseEvent[]>, nowMs: number, liveRooms?: readonly OperatingRoom[],
): Map<string, TimelinePauseInterval[]> {
  const rooms = new Map(liveRooms?.map(room => [room.id, room]));
  const ids = new Set([...events.keys(), ...rooms.keys()]);
  return new Map([...ids].map(id => [id, timelinePauseIntervals(events.get(id) ?? [], nowMs, rooms.get(id))]));
}
