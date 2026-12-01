import type { OperatingRoom } from '../types';

/** Occupancy and idle time over elapsed working hours, with overlapping cycles counted once. */
export function elapsedShiftMetrics(startMs: number, endMs: number, intervals: readonly { startMs: number; endMs: number }[]) {
  const elapsed = endMs - startMs;
  if (elapsed <= 0) return { idleMinutes: 0, efficiency: null };
  let used = 0, lastEnd = startMs;
  for (const interval of [...intervals].sort((a, b) => a.startMs - b.startMs)) {
    const start = Math.max(startMs, interval.startMs, lastEnd), end = Math.min(endMs, interval.endMs);
    if (end > start) { used += end - start; lastEnd = end; }
  }
  return { idleMinutes: Math.floor(Math.max(0, elapsed - used) / 60_000), efficiency: Math.round(Math.min(100, used / elapsed * 100)) };
}

/** Live cycle occupancy inside the configured shift; never counts future time.
 * A planned break has a duration but no recorded position, so no break interval
 * is invented or subtracted from this gross working-time measurement.
 */
export function roomDailyMetrics(room: OperatingRoom, nowMs: number, selectedDayKey?: string) {
  const unknown = { idleMinutes: null as number | null, efficiency: null as number | null, shift: 'Pracovní doba není nastavena' };
  if (!Number.isFinite(nowMs) || !room.weeklySchedule) return unknown;
  const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Prague', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const wall = (ms: number) => Object.fromEntries(formatter.formatToParts(new Date(ms)).map(p => [p.type, p.value]));
  const now = wall(nowMs);
  const today = `${now.year}-${now.month}-${now.day}`;
  const addDay = (key: string, amount: number) => new Date(Date.parse(`${key}T12:00:00Z`) + amount * 86400000).toISOString().slice(0, 10);
  const instant = (key: string, minutes: number) => {
    const desired = Date.parse(`${key}T00:00:00Z`) + minutes * 60000;
    const candidates = [-86400000, 0, 86400000].map(delta => {
      const p = wall(desired + delta);
      const stamp = Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`);
      return desired - (stamp - (desired + delta));
    });
    return Math.min(...candidates.filter(ms => {
      const p = wall(ms);
      return `${p.year}-${p.month}-${p.day}` === key && Number(p.hour) * 60 + Number(p.minute) === minutes;
    }));
  };
  const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;
  const shiftFor = (key: string) => {
    const h = room.weeklySchedule?.[days[new Date(`${key}T12:00:00Z`).getUTCDay()]];
    if (!h?.enabled || ![h.startHour, h.startMinute, h.endHour, h.endMinute].every(Number.isInteger)
      || h.startHour < 0 || h.startHour > 23 || h.endHour < 0 || h.endHour > 23 || h.startMinute < 0 || h.startMinute > 59 || h.endMinute < 0 || h.endMinute > 59) return null;
    const from = h.startHour * 60 + h.startMinute, to = h.endHour * 60 + h.endMinute;
    const start = instant(key, from), end = instant(to <= from ? addDay(key, 1) : key, to);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
    const time = (hour: number, minute: number) => `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
    return { start, end, label: `${key === today ? 'Dnes' : `${Number(key.slice(8))}. ${Number(key.slice(5, 7))}.`} · ${time(h.startHour, h.startMinute)}–${time(h.endHour, h.endMinute)}` };
  };
  const previous = shiftFor(addDay(today, -1));
  const previousNight = previous && previous.end > instant(today, 0);
  const shift = selectedDayKey ? shiftFor(selectedDayKey) : previous && previous.start <= nowMs && (nowMs < previous.end || (previousNight && nowMs < instant(today, 7 * 60))) ? previous : shiftFor(today);
  if (!shift) return { ...unknown, shift: 'Dnes bez pracovní doby' };
  const end = Math.min(nowMs, shift.end);
  if (end <= shift.start) return { idleMinutes: 0, efficiency: null, shift: `${shift.label} · před začátkem` };
  if (!Array.isArray(room.completedOperations)) return { ...unknown, shift: `${shift.label} · chybí záznamy cyklů` };
  const intervals: { startMs: number; endMs: number }[] = [];
  for (const op of room.completedOperations) {
    const start = Date.parse(op.startedAt), stop = Date.parse(op.endedAt);
    if (!Number.isFinite(start) || !Number.isFinite(stop) || stop <= start || stop > nowMs) return { ...unknown, shift: `${shift.label} · neúplné záznamy` };
    intervals.push({ startMs: start, endMs: stop });
  }
  if (room.operationStartedAt && room.currentStepIndex > 0) {
    const start = Date.parse(room.operationStartedAt);
    if (!Number.isFinite(start)) return { ...unknown, shift: `${shift.label} · neúplné záznamy` };
    intervals.push({ startMs: start, endMs: end });
  }
  return { ...elapsedShiftMetrics(shift.start, end, intervals), shift: shift.label };
}

export type RoomDailyMetrics = ReturnType<typeof roomDailyMetrics>;
