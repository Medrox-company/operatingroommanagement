import type { OperatingRoom } from '../types';

const HOUR = 3_600_000;
const QUARTER = 15 * 60_000;
const MAX_DATE_MS = 8_640_000_000_000_000;
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;
export interface TimelineVisibleRange { startMs: number; endMs: number }
const timestamp = (value?: string | null) => value ? Date.parse(value) : NaN;

/** The saved shift belongs to the date displayed on the axis, not the live clock. */
export function timelineRoomShiftEnd(room: Pick<OperatingRoom, 'weeklySchedule'>, dayMs: number): number | null {
  const end = new Date(dayMs);
  const shift = room.weeklySchedule?.[WEEKDAYS[end.getDay()]];
  if (shift?.enabled !== true) return null;
  const { startHour, startMinute, endHour, endMinute } = shift;
  for (const [value, maximum] of [[startHour, 23], [startMinute, 59], [endHour, 23], [endMinute, 59]]) {
    if (!Number.isInteger(value) || value < 0 || value > maximum) return null;
  }
  if (endHour * 60 + endMinute <= startHour * 60 + startMinute) return null;
  end.setHours(endHour, endMinute, 0, 0);
  return end.getTime();
}

export function includeTimelineShiftEnds(range: TimelineVisibleRange, rooms: readonly OperatingRoom[]): TimelineVisibleRange {
  const lastShiftEnd = rooms.reduce((latest, room) =>
    Math.max(latest, timelineRoomShiftEnd(room, range.startMs) ?? latest), range.startMs);
  if (lastShiftEnd < range.endMs) return range;
  return { ...range, endMs: Math.min(MAX_DATE_MS, (Math.floor(lastShiftEnd / QUARTER) + 1) * QUARTER) };
}

/** One source for live-cycle display bounds used by both fitting and drawing. */
export function liveTimelineCycle(room: OperatingRoom, nowMs: number) {
  if (room.currentStepIndex <= 0) return null;
  let startMs = timestamp(room.operationStartedAt);
  if (!Number.isFinite(startMs)) {
    const match = /^(\d{1,2}):(\d{2})$/.exec(room.currentProcedure?.startTime ?? '');
    if (match && +match[1] < 24 && +match[2] < 60) {
      const date = new Date(nowMs);
      date.setHours(+match[1], +match[2], 0, 0);
      if (date.getTime() > nowMs) date.setDate(date.getDate() - 1);
      startMs = date.getTime();
    }
  }
  if (!Number.isFinite(startMs)) startMs = timestamp(room.phaseStartedAt);
  if (!Number.isFinite(startMs) || startMs > nowMs) startMs = nowMs - 30 * 60_000;
  let estimatedEnd = timestamp(room.estimatedEndTime);
  if (!Number.isFinite(estimatedEnd)) {
    const duration = room.currentProcedure?.estimatedDuration;
    estimatedEnd = duration && Number.isFinite(duration) && duration > 0 ? startMs + duration * 60_000 : nowMs;
  }
  return { startMs, endMs: Math.max(nowMs, estimatedEnd) };
}

/** Keep the selected day's 07:00 origin; only the right edge follows activity. */
function timelineRangeFromDayStart(startMs: number, lastMs: number): TimelineVisibleRange {
  return { startMs,
    endMs: Math.min(MAX_DATE_MS, Math.ceil((Math.max(startMs, lastMs) + 2 * HOUR) / QUARTER) * QUARTER) };
}

/** Earlier cycles continue from the day boundary without extending the scale left. */
export function liveTimelineRange(rooms: readonly OperatingRoom[], nowMs: number,
  day: TimelineVisibleRange): TimelineVisibleRange {
  let last = nowMs;
  for (const room of rooms) {
    for (const cycle of room.completedOperations ?? []) {
      const start = timestamp(cycle.startedAt), end = timestamp(cycle.endedAt);
      if (Number.isFinite(start) && Number.isFinite(end) && end > start && end > day.startMs && start < day.endMs && end <= nowMs) {
        last = Math.max(last, end);
      }
    }
    const cycle = liveTimelineCycle(room, nowMs);
    if (cycle) last = Math.max(last, cycle.endMs);
  }
  return timelineRangeFromDayStart(day.startMs, last);
}

export function recordedTimelineRange(records: Iterable<{ startedAt: string; observedUntil: string }>, fallback: TimelineVisibleRange): TimelineVisibleRange {
  let last = -Infinity;
  for (const record of records) {
    const start = timestamp(record.startedAt), end = timestamp(record.observedUntil);
    if (Number.isFinite(start) && Number.isFinite(end) && end > start && end > fallback.startMs && start < fallback.endMs) {
      last = Math.max(last, end);
    }
  }
  return Number.isFinite(last) ? timelineRangeFromDayStart(fallback.startMs, last) : fallback;
}

export function timelinePercent(timeMs: number, range: TimelineVisibleRange) {
  return (timeMs - range.startMs) / (range.endMs - range.startMs) * 100;
}
export function timelinePosition(startMs: number, endMs: number, range: TimelineVisibleRange) {
  const left = Math.max(0, Math.min(100, timelinePercent(startMs, range)));
  const right = Math.max(0, Math.min(100, timelinePercent(endMs, range)));
  return { left, width: Math.max(0, right - left), isContinuing: startMs < range.startMs, exceedsBoundary: endMs > range.endMs };
}
/** Offsets in elapsed hours: quarter-hour edges plus local whole-hour ticks. */
export function timelineMarkers(range: TimelineVisibleRange) {
  const markers = [0];
  const first = new Date(range.startMs); first.setMinutes(0, 0, 0);
  const stride = Math.max(1, Math.ceil((range.endMs - range.startMs) / HOUR / 96)) * HOUR;
  let tick = first.getTime();
  while (tick <= range.startMs) tick += stride;
  for (let t = tick; t < range.endMs; t += stride) markers.push((t - range.startMs) / HOUR);
  markers.push((range.endMs - range.startMs) / HOUR);
  return markers;
}
