import { DEFAULT_WEEKLY_SCHEDULE, type WeeklySchedule } from '../types';

export const DEFAULT_ARO_TIMEZONE = process.env.NEXT_PUBLIC_OPERATINGROOM_TIMEZONE || 'Europe/Prague';
export interface AroOvertimeRoom {
  currentStepIndex: number;
  isEmergency?: boolean;
  estimatedEndTime?: string | null;
  weeklySchedule?: WeeklySchedule | null;
  operationStartedAt?: string | null;
}
const dayKeys = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;
const formatters = new Map<string, Intl.DateTimeFormat>();
function civilParts(value: Date, timeZone: string) {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
    formatters.set(timeZone, formatter);
  }
  const parts = Object.fromEntries(formatter.formatToParts(value).map(part => [part.type, part.value]));
  return { year: +parts.year, month: +parts.month, day: +parts.day, hour: +parts.hour, minute: +parts.minute, second: +parts.second };
}
// Resolve a hospital wall-clock shift end independently of the viewer/server TZ.
function zonedDate(day: Date, hour: number, minute: number, timeZone: string): Date {
  const target = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), hour, minute);
  let candidate = target;
  for (let pass = 0; pass < 4; pass++) {
    const parts = civilParts(new Date(candidate), timeZone);
    const represented = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
    const correction = target - represented;
    if (!correction) break;
    candidate += correction;
  }
  return new Date(candidate);
}

/** ARO classification is a read-only derivation. Never mutate room state here. */
export function evaluateAroOvertime(room: AroOvertimeRoom, now: Date, timeZone = DEFAULT_ARO_TIMEZONE): {
  workingEndTime: Date; estimatedEndTime: Date; overtimeMinutes: number;
} | null {
  if (room.currentStepIndex >= 6 || room.isEmergency || !Number.isFinite(now.getTime())) return null;
  const estimatedEndTime = new Date(room.estimatedEndTime || '');
  if (!Number.isFinite(estimatedEndTime.getTime())) return null;
  const started = new Date(room.operationStartedAt || '');
  const anchor = Number.isFinite(started.getTime()) && started <= now ? started : now;
  const parts = civilParts(anchor, timeZone);
  const day = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  const schedule = room.weeklySchedule || DEFAULT_WEEKLY_SCHEDULE;
  let hours = schedule[dayKeys[day.getUTCDay()]];
  // Without a recorded start, an early-morning case may still belong to the
  // previous overnight shift; a recorded start always takes precedence.
  if (anchor === now) {
    const previous = new Date(day.getTime() - 86_400_000);
    const previousHours = schedule[dayKeys[previous.getUTCDay()]];
    if (previousHours?.enabled && previousHours.endHour * 60 + previousHours.endMinute <= previousHours.startHour * 60 + previousHours.startMinute
      && parts.hour * 60 + parts.minute < previousHours.endHour * 60 + previousHours.endMinute) {
      day.setUTCDate(day.getUTCDate() - 1);
      hours = previousHours;
    }
  }
  if (!hours?.enabled || ![hours.startHour, hours.startMinute, hours.endHour, hours.endMinute].every(Number.isFinite)
    || hours.startHour < 0 || hours.startHour > 23 || hours.endHour < 0 || hours.endHour > 23
    || hours.startMinute < 0 || hours.startMinute > 59 || hours.endMinute < 0 || hours.endMinute > 59) return null;
  if (hours.endHour * 60 + hours.endMinute <= hours.startHour * 60 + hours.startMinute) day.setUTCDate(day.getUTCDate() + 1);
  const workingEndTime = zonedDate(day, hours.endHour, hours.endMinute, timeZone);
  if (estimatedEndTime <= workingEndTime) return null;
  return { workingEndTime, estimatedEndTime, overtimeMinutes: Math.round((estimatedEndTime.getTime() - workingEndTime.getTime()) / 60_000) };
}
