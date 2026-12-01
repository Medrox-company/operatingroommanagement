import { DEFAULT_DAILY_BREAK_MINUTES, type OperatingRoom } from '../types';

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;
export interface TimelineUtilization {
  workingMinutes: number;
  occupiedMinutes: number;
  utilizationPct: number;
  utilizationAvailable: boolean;
}

/** Actual occupation of the selected day's shift, never planned/estimated time.
 * Breaks have no start time in the schedule, so the existing proportional
 * net/gross adjustment is applied equally to capacity and occupied intervals.
 */
export function timelineUtilization(room: OperatingRoom, day: Date, now: Date, historyReady: boolean): TimelineUtilization {
  const unknown = { workingMinutes: 0, occupiedMinutes: 0, utilizationPct: 0, utilizationAvailable: false };
  const shift = room.weeklySchedule?.[DAYS[day.getDay()]];
  if (!shift?.enabled || !Number.isFinite(now.getTime()) || !Number.isFinite(day.getTime())) return unknown;
  for (const [value, maximum] of [[shift.startHour, 23], [shift.endHour, 23], [shift.startMinute, 59], [shift.endMinute, 59]]) {
    if (!Number.isInteger(value) || value < 0 || value > maximum) return unknown;
  }
  const start = new Date(day); start.setHours(shift.startHour, shift.startMinute, 0, 0);
  const end = new Date(day); end.setHours(shift.endHour, shift.endMinute, 0, 0);
  const grossMinutes = (end.getTime() - start.getTime()) / 60_000;
  const breakMinutes = shift.breakMinutes ?? DEFAULT_DAILY_BREAK_MINUTES;
  if (grossMinutes <= 0 || !Number.isFinite(breakMinutes) || breakMinutes < 0) return unknown;
  const workingMinutes = Math.max(0, grossMinutes - breakMinutes);
  if (!workingMinutes) return unknown;
  const unavailable = { ...unknown, workingMinutes };
  if (!historyReady) return unavailable;

  const intervals: { start: number; end: number }[] = [];
  let valid = true;
  const add = (from: string | null | undefined, to: number) => {
    const a = from ? Date.parse(from) : NaN;
    if (!Number.isFinite(a) || !Number.isFinite(to) || to < a) { valid = false; return; }
    const s = Math.max(a, start.getTime());
    const e = Math.min(to, end.getTime(), now.getTime());
    if (e > s) intervals.push({ start: s, end: e });
  };
  for (const cycle of room.completedOperations ?? []) add(cycle.startedAt, Date.parse(cycle.endedAt));
  if (room.currentStepIndex > 0 && !room.isLocked) {
    const measuredEnd = room.isPaused ? (room.pausedAt ? Date.parse(room.pausedAt) : NaN) : now.getTime();
    add(room.operationStartedAt, Math.min(now.getTime(), measuredEnd));
  }
  if (!valid) return unavailable;

  // Duplicate or overlapping records describe one occupied room, not two.
  intervals.sort((a, b) => a.start - b.start || a.end - b.end);
  let occupiedMs = 0, mergedEnd = start.getTime();
  for (const interval of intervals) {
    occupiedMs += Math.max(0, interval.end - Math.max(interval.start, mergedEnd));
    mergedEnd = Math.max(mergedEnd, interval.end);
  }
  const occupiedNetMinutes = occupiedMs / 60_000 * workingMinutes / grossMinutes;
  return { workingMinutes, occupiedMinutes: Math.round(occupiedNetMinutes),
    utilizationPct: Math.min(100, Math.max(0, Math.round(occupiedNetMinutes / workingMinutes * 100))),
    utilizationAvailable: true };
}
