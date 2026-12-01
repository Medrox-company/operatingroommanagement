import type { OperatingRoom } from '../types';
import type { CompletedOperation, StatusHistoryRow, TimelineScheduleRow } from './db';

export const timelineDateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
export function timelineDateFromKey(key: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!match || Number(match[1]) < 1900) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12);
  return timelineDateKey(date) === key ? date : null;
}
export function shiftTimelineDay(key: string, delta: number): string {
  const date = timelineDateFromKey(key);
  if (!date) return key;
  date.setDate(date.getDate() + delta);
  const next = timelineDateKey(date);
  return timelineDateFromKey(next) ? next : key;
}
export function timelineDayWindow(key: string) {
  const start = timelineDateFromKey(key);
  if (!start) throw new Error('Neplatné datum časové osy');
  start.setHours(7, 0, 0, 0);
  const end = new Date(start); end.setDate(end.getDate() + 1);
  return { key, startMs: start.getTime(), endMs: end.getTime(), hours: (end.getTime() - start.getTime()) / 3600_000 };
}
export type TimelineDayWindow = ReturnType<typeof timelineDayWindow>;
type Phase = CompletedOperation['statusHistory'][number];
export interface TimelineDayRecord {
  id: string;
  roomId: string;
  kind: 'recorded' | 'planned';
  startedAt: string;
  endedAt: string | null;
  observedUntil: string;
  startKnown: boolean;
  statusHistory: Phase[];
  left: number;
  width: number;
  cycle?: CompletedOperation;
}
type RawRecord = Omit<TimelineDayRecord, 'left' | 'width'>;
function position(record: RawRecord, window: TimelineDayWindow): TimelineDayRecord | null {
  const start = Date.parse(record.startedAt), end = Date.parse(record.observedUntil);
  const left = Math.max(window.startMs, start), right = Math.min(window.endMs, end);
  if (!Number.isFinite(start) || !Number.isFinite(end) || right <= left) return null;
  return { ...record, left: (left - window.startMs) / (window.endMs - window.startMs) * 100, width: (right - left) / (window.endMs - window.startMs) * 100 };
}

/** Recorded intervals only. Unknown boundaries stay explicit, never synthetic completions. */
export function timelineRecordedDay(rooms: readonly OperatingRoom[], events: readonly StatusHistoryRow[], window: TimelineDayWindow, nowMs: number): Map<string, TimelineDayRecord[]> {
  const result = new Map<string, TimelineDayRecord[]>();
  const until = Math.min(window.endMs, nowMs);
  if (until <= window.startMs) return result;
  const add = (record: RawRecord) => {
    const positioned = position(record, window);
    if (!positioned) return;
    const list = result.get(record.roomId) ?? [];
    // A persisted completed cycle is authoritative for its boundaries; do not
    // duplicate it with an orphaned or still-open portion from the event log.
    const known = list.find(existing => existing.cycle && Date.parse(existing.startedAt) <= Date.parse(record.startedAt)
      && Date.parse(existing.observedUntil) >= Date.parse(record.observedUntil));
    if (known) {
      if (record.statusHistory.length > known.statusHistory.length) {
        known.statusHistory = record.statusHistory;
        known.cycle = { ...known.cycle!, statusHistory: record.statusHistory };
      }
      return;
    }
    const sameStart = list.find(existing => Math.abs(Date.parse(existing.startedAt) - Date.parse(record.startedAt)) <= 120_000
      && Math.min(Date.parse(existing.observedUntil), Date.parse(record.observedUntil)) > Math.max(Date.parse(existing.startedAt), Date.parse(record.startedAt))
      && (!(existing.cycle && positioned.cycle) || Math.abs(Date.parse(existing.observedUntil) - Date.parse(record.observedUntil)) <= 120_000));
    if (sameStart) {
      if (positioned.cycle || !sameStart.cycle && positioned.statusHistory.length > sameStart.statusHistory.length) Object.assign(sameStart, positioned);
      return;
    }
    list.push(positioned); result.set(record.roomId, list);
  };
  for (const room of rooms) {
    for (const cycle of room.completedOperations ?? []) {
      if (Date.parse(cycle.endedAt) > nowMs) continue;
      add({ id: `${room.id}:${cycle.startedAt}`, roomId: room.id, kind: 'recorded', startedAt: cycle.startedAt,
        endedAt: cycle.endedAt, observedUntil: cycle.endedAt, startKnown: true, statusHistory: cycle.statusHistory, cycle });
    }
  }
  const roomIds = new Set(rooms.map(room => room.id));
  const grouped = new Map<string, StatusHistoryRow[]>();
  const seen = new Set<string>();
  for (const event of events) {
    if (!roomIds.has(event.operating_room_id) || seen.has(event.id) || Date.parse(event.timestamp) > until || !Number.isFinite(Date.parse(event.timestamp))) continue;
    seen.add(event.id);
    const list = grouped.get(event.operating_room_id) ?? []; list.push(event); grouped.set(event.operating_room_id, list);
  }
  for (const [roomId, rows] of grouped) {
    let current: RawRecord | null = null;
    let stoppedAt: string | null = null;
    const flush = (end: string, closed: boolean) => {
      if (!current) return;
      current.observedUntil = !closed && stoppedAt ? stoppedAt : end; current.endedAt = closed ? end : null;
      if (closed && current.startKnown) current.cycle = { startedAt: current.startedAt, endedAt: end, statusHistory: current.statusHistory };
      add(current); current = null; stoppedAt = null;
    };
    for (const event of [...rows].sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp) || a.id.localeCompare(b.id))) {
      if (event.event_type === 'operation_start') {
        if (current && Math.abs(Date.parse(event.timestamp) - Date.parse(current.startedAt)) <= 120_000) continue;
        flush(event.timestamp, false);
        current = { id: `${roomId}:${event.timestamp}`, roomId, kind: 'recorded', startedAt: event.timestamp, endedAt: null,
          observedUntil: event.timestamp, startKnown: true, statusHistory: [{ stepIndex: event.step_index ?? -1, startedAt: event.timestamp }] };
      } else if (event.event_type === 'step_change' && event.step_index !== null) {
        if (!current && event.step_index > 0) {
          current = { id: `${roomId}:${event.timestamp}`, roomId, kind: 'recorded', startedAt: event.timestamp, endedAt: null,
            observedUntil: event.timestamp, startKnown: false, statusHistory: [{ stepIndex: event.step_index, startedAt: event.timestamp }] };
        } else if (current) {
          const last = current.statusHistory.at(-1);
          if (last?.stepIndex !== event.step_index) {
            if (last && event.step_name) last.stepName = event.step_name;
            if (event.step_index > 0) { current.statusHistory.push({ stepIndex: event.step_index, startedAt: event.timestamp }); stoppedAt = null; }
            else stoppedAt = event.timestamp;
          }
        }
      } else if (event.event_type === 'operation_end' || event.event_type === 'operation_completed') flush(event.timestamp, true);
    }
    flush(new Date(until).toISOString(), false);
  }
  // The shared room snapshot can supply a long-running cycle whose explicit
  // start precedes the bounded log query. Its recorded phases are not estimates.
  for (const room of rooms) {
    if (!room.operationStartedAt || room.currentStepIndex <= 0) continue;
    add({ id: `${room.id}:${room.operationStartedAt}`, roomId: room.id, kind: 'recorded', startedAt: room.operationStartedAt,
      endedAt: null, observedUntil: new Date(until).toISOString(), startKnown: true,
      statusHistory: (room.statusHistory ?? []).filter(phase => Date.parse(phase.startedAt) <= until) });
  }
  for (const records of result.values()) records.sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
  return result;
}

/** Future reservations stay separate from measured workflow phases. */
export function timelinePlannedDay(rows: readonly TimelineScheduleRow[], window: TimelineDayWindow): Map<string, TimelineDayRecord[]> {
  const result = new Map<string, TimelineDayRecord[]>();
  for (const row of rows) {
    if (row.status !== 'PLANNED' || !row.operating_room_id || !Number.isFinite(row.duration_minutes) || (row.duration_minutes ?? 0) <= 0) continue;
    const date = timelineDateFromKey(row.scheduled_date), match = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(row.scheduled_time ?? '');
    if (!date || !match) continue;
    const hour = Number(match[1]), minute = Number(match[2]), second = Number(match[3] ?? 0);
    if (hour > 23 || minute > 59 || second > 59) continue;
    date.setHours(hour, minute, second, 0);
    if (date.getHours() !== hour || date.getMinutes() !== minute) continue;
    const endDate = new Date(date.getTime() + row.duration_minutes! * 60_000);
    if (!Number.isFinite(endDate.getTime())) continue;
    const start = date.toISOString(), end = endDate.toISOString();
    const record = position({ id: row.id, roomId: row.operating_room_id, kind: 'planned', startedAt: start, endedAt: end,
      observedUntil: end, startKnown: true, statusHistory: [] }, window);
    if (!record) continue;
    const list = result.get(record.roomId) ?? []; list.push(record); result.set(record.roomId, list);
  }
  for (const records of result.values()) records.sort((a, b) => a.left - b.left);
  return result;
}
