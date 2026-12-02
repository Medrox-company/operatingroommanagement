import type { StatusHistoryRow } from './db';

const normalize = (name: string) => name.normalize('NFD').replace(/[̀-ͯ]/g, '')
  .trim().toLowerCase().replace(/\s+/g, ' ');

/** Barva pro fázi, kterou nastavení nemocnice nezná. Nevydává se za žádný status. */
export const UNKNOWN_PHASE_COLOR = '#94a3b8';
export const PAUSE_LABEL = 'Pauza';
export const UNRECORDED_LABEL = 'Bez záznamu fází';

export interface StatusColorSource {
  name: string;
  title?: string | null;
  accent_color?: string | null;
  color?: string | null;
  is_active?: boolean;
  special_type?: string | null;
}

/**
 * Barvy přesně podle statusů nemocnice. Historie může obsahovat i fázi, která
 * byla mezitím vypnutá; platný status má při shodě názvu přednost.
 */
export function statusColorLookup(statuses: StatusColorSource[]) {
  const byName = new Map<string, string>();
  let pause: string | null = null;
  for (const status of [...statuses].sort((a, b) => Number(a.is_active !== false) - Number(b.is_active !== false))) {
    const color = status.accent_color || status.color;
    if (!color) continue;
    byName.set(normalize(status.name), color);
    if (status.title) byName.set(normalize(status.title), color);
    if (status.special_type === 'pause') pause = color;
  }
  return {
    phase: (name: string) => byName.get(normalize(name)) ?? UNKNOWN_PHASE_COLOR,
    pause: pause ?? byName.get(normalize(PAUSE_LABEL)) ?? UNKNOWN_PHASE_COLOR,
  };
}

export interface PhaseSegment { name: string; startMs: number; endMs: number }
export interface Interval { startMs: number; endMs: number }

/** Skutečné pauzy sálu z dvojic pause → resume. Otevřená pauza platí do `now`, jen když sál opravdu stojí. */
export function roomPauseIntervals(events: StatusHistoryRow[], now: number, stillPaused: boolean): Interval[] {
  const intervals: Interval[] = [];
  let open: number | null = null;
  const sorted = events
    .filter(event => event.event_type === 'pause' || event.event_type === 'resume')
    .map(event => ({ type: event.event_type, at: Date.parse(event.timestamp) }))
    .filter(event => Number.isFinite(event.at))
    .sort((a, b) => a.at - b.at);
  for (const event of sorted) {
    if (event.type === 'pause') open ??= event.at;
    else if (open !== null) {
      if (event.at > open) intervals.push({ startMs: open, endMs: event.at });
      open = null;
    }
  }
  if (open !== null && stillPaused && now > open) intervals.push({ startMs: open, endMs: now });
  return intervals;
}

/**
 * Délka fáze v databázi běží i během pauzy. Pauza se proto z fáze vyřízne,
 * aby se její čas nepočítal dvakrát a poměr kostiček odpovídal skutečnosti.
 */
export function splitPhasesByPauses(phases: PhaseSegment[], pauses: Interval[]): PhaseSegment[] {
  const out: PhaseSegment[] = [];
  for (const phase of phases) {
    let cursor = phase.startMs;
    for (const pause of pauses) {
      const start = Math.max(pause.startMs, cursor);
      const end = Math.min(pause.endMs, phase.endMs);
      if (end <= start) continue;
      if (start > cursor) out.push({ name: phase.name, startMs: cursor, endMs: start });
      const last = out[out.length - 1];
      // Pauza přes hranici dvou fází zůstane jednou kostičkou.
      if (last?.name === PAUSE_LABEL && last.endMs === start) last.endMs = end;
      else out.push({ name: PAUSE_LABEL, startMs: start, endMs: end });
      cursor = end;
    }
    if (phase.endMs > cursor) out.push({ name: phase.name, startMs: cursor, endMs: phase.endMs });
  }
  return out;
}

/** Součty podle názvu v pořadí, v jakém fáze proběhly. */
export function sumPhases(segments: { label?: string; value: number; color: string }[]) {
  const totals = new Map<string, { label: string; ms: number; color: string }>();
  for (const segment of segments) {
    const label = (segment.label ?? '').split(' · ')[0] || 'Fáze';
    const total = totals.get(label);
    if (total) total.ms += segment.value;
    else totals.set(label, { label, ms: segment.value, color: segment.color });
  }
  return [...totals.values()];
}

export interface PhaseColumn { key: string; label: string; color: string }
type Segments = { label?: string; value: number; color: string }[];

/**
 * Sloupce fází: nejdřív statusy nemocnice v jejich pořadí, pak pauza a nakonec
 * fáze, které jsou jen v historii (např. mezitím vypnuté statusy).
 */
export function phaseColumns(steps: string[], statuses: StatusColorSource[], operations: { segments?: Segments }[]): PhaseColumn[] {
  const colors = statusColorLookup(statuses);
  const columns = new Map<string, PhaseColumn>();
  const add = (label: string, color: string) => {
    const key = normalize(label);
    if (!columns.has(key)) columns.set(key, { key, label, color });
  };
  for (const step of steps) add(step, colors.phase(step));
  add(PAUSE_LABEL, colors.pause);
  for (const operation of operations) for (const phase of sumPhases(operation.segments ?? [])) {
    if (phase.label !== UNRECORDED_LABEL) add(phase.label, phase.color);
  }
  return [...columns.values()];
}

export interface EntryOperation {
  segments?: { label?: string; value: number; color: string; startMs?: number }[];
  /** Fáze zapsané s délkou 0 s; v průběhu dne nemají šířku, ale zadané jsou. */
  zeroPhases?: { name: string; startMs: number }[];
}

/** Fáze výkonu i s těmi, které mají zapsanou nulovou délku. Nezapsaná fáze v mapě není. */
export function operationPhaseTotals(operation: EntryOperation) {
  const totals = new Map<string, { ms: number; startMs?: number }>();
  for (const segment of operation.segments ?? []) {
    const key = normalize((segment.label ?? '').split(' · ')[0] || 'Fáze');
    const total = totals.get(key);
    if (total) total.ms += segment.value;
    else totals.set(key, { ms: segment.value, startMs: segment.startMs });
  }
  for (const phase of operation.zeroPhases ?? []) {
    const key = normalize(phase.name);
    if (!totals.has(key)) totals.set(key, { ms: 0, startMs: phase.startMs });
  }
  return totals;
}

/** Chybné zadání: zaznamenaná fáze kratší než 1 min, i s nulovou délkou. */
export const isShortEntry = (milliseconds: number) => milliseconds >= 0 && milliseconds < 60_000;
