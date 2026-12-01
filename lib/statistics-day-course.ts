/** Rozložení provozního dne na časové ose: jen skutečné začátky a konce výkonů a pracovní doba sálů. */
export interface CourseSpan { startMs: number; endMs: number }

export const DAY_COURSE_METRICS = [
  { key: 'efficiency', label: 'Efektivita', unit: '%' },
  { key: 'idleMinutes', label: 'Prostoje', unit: 'min' },
  { key: 'pausedMinutes', label: 'Pauzy', unit: 'min' },
] as const;
export type DayCourseMetrics = Record<(typeof DAY_COURSE_METRICS)[number]['key'], number | null>;

const HOUR = 3_600_000;

/** Osa od celé hodiny před prvním po celou hodinu za posledním záznamem, nikdy mimo provozní den. */
export function courseRange(spans: CourseSpan[], day: CourseSpan): CourseSpan | null {
  const valid = spans.filter(span => span.endMs > span.startMs && span.endMs > day.startMs && span.startMs < day.endMs);
  if (!valid.length) return null;
  const startMs = Math.max(day.startMs, Math.floor(Math.min(...valid.map(span => span.startMs)) / HOUR) * HOUR);
  const endMs = Math.min(day.endMs, Math.ceil(Math.max(...valid.map(span => span.endMs)) / HOUR) * HOUR);
  return endMs > startMs ? { startMs, endMs } : null;
}

/** Poloha úseku na ose v procentech; úsek mimo osu je null. */
export function coursePlace(span: CourseSpan, range: CourseSpan): { left: number; width: number } | null {
  const start = Math.max(span.startMs, range.startMs);
  const end = Math.min(span.endMs, range.endMs);
  if (end <= start) return null;
  const length = range.endMs - range.startMs;
  return { left: (start - range.startMs) / length * 100, width: (end - start) / length * 100 };
}

/** Celé hodiny na ose. */
export function courseHours(range: CourseSpan): number[] {
  const count = Math.round((range.endMs - range.startMs) / HOUR);
  return Array.from({ length: count + 1 }, (_, index) => range.startMs + index * HOUR);
}

/** Kolik výkonů v daném okamžiku skutečně probíhalo. */
export const courseConcurrency = (spans: CourseSpan[], at: number) =>
  spans.filter(span => span.startMs <= at && at < span.endMs).length;

/** Pracovní doba sálu v daném dni; konec po půlnoci patří do následujícího dne. */
export function workingSpan(day: Date, hours: { enabled: boolean; startHour: number; startMinute: number; endHour: number; endMinute: number }): CourseSpan | null {
  if (!hours.enabled) return null;
  const start = new Date(day); start.setHours(hours.startHour, hours.startMinute, 0, 0);
  const end = new Date(day); end.setHours(hours.endHour, hours.endMinute, 0, 0);
  if (end.getTime() <= start.getTime()) end.setDate(end.getDate() + 1);
  return { startMs: start.getTime(), endMs: end.getTime() };
}
