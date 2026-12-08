import { mobileRoomPhaseVisual } from './mobile-room-phase-visual';
import { normalizePhaseColor, normalizePhaseIcon } from './phase-style';

/**
 * Přehled sálů a přechod na další fázi pro aplikaci Apple Watch.
 *
 * Čistý výpočet bez databáze: server (app/api/watch) do něj dává čerstvé
 * řádky. Pravidla přechodu jsou stejná jako u tlačítka „Další fáze“ v detailu
 * sálu (RoomDetail.handleNextStep a changeStep): jen o jednu fázi vpřed, z
 * poslední fáze zpět na začátek, nic při pauze a nic u zamčeného sálu na
 * poslední fázi. Zamčený sál se nikdy nevrací na začátek.
 *
 * Hodinky nedostanou nic o pacientovi ani o personálu: jen název sálu,
 * fázi (název, barvu a ikonu z nastavení nemocnice) a její začátek.
 */

export interface WatchStatusRow {
  id: string;
  name: string | null;
  sort_order: number | null;
  accent_color?: string | null;
  color?: string | null;
  icon?: string | null;
  is_active: boolean | null;
  is_special: boolean | null;
}

export interface WatchRoomRow {
  id: string;
  name: string | null;
  current_step_index: number | null;
  phase_started_at: string | null;
  is_paused: boolean | null;
  is_locked: boolean | null;
  is_emergency: boolean | null;
  state_revision: number | null;
  status_history?: Array<{ stepIndex: number; startedAt: string }> | null;
}

export interface WatchPhase {
  name: string;
  /** Barva fáze #RRGGBB z nastavení nemocnice; chybí, když není platná. */
  color: string | null;
  /** Druh fáze podle názvu (lib/mobile-room-phase-visual.ts), podle něj hodinky volí ikonu. */
  kind: string;
  /** Ikona statusu z nastavení nemocnice (Lucide), záloha pro fáze, které název nepozná. */
  icon: string | null;
}

export type WatchAdvanceBlock = 'no-phases' | 'paused' | 'locked';

export interface WatchRoomSummary {
  id: string;
  name: string;
  stepIndex: number;
  stepCount: number;
  stateRevision: number | null;
  phase: WatchPhase | null;
  nextPhase: WatchPhase | null;
  /** Začátek aktuální fáze (ISO); chybí, když ho databáze nezná. */
  phaseStartedAt: string | null;
  isPaused: boolean;
  isLocked: boolean;
  isEmergency: boolean;
  /** Přechod z hodinek je možný (stejná pravidla jako v detailu sálu). */
  canAdvance: boolean;
  blockedReason: WatchAdvanceBlock | null;
}

export type WatchAdvancePlan =
  | { ok: true; fromIndex: number; toIndex: number; isReset: boolean }
  | { ok: false; reason: WatchAdvanceBlock };

export const WATCH_BLOCK_MESSAGES: Record<WatchAdvanceBlock, string> = {
  'no-phases': 'Nemocnice nemá nastavené fáze sálu.',
  paused: 'Sál je pozastavený. Pokračujte v aplikaci.',
  locked: 'Sál je zamčený na poslední fázi.',
};

/** Aktivní fáze kruhu ve stejném pořadí jako current_step_index (viz lib/cleaning-auto-finish-server.ts). */
export function activeWatchStatuses(rows: WatchStatusRow[]): WatchStatusRow[] {
  return rows
    .filter(row => row.is_active === true && row.is_special !== true)
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.id.localeCompare(b.id));
}

export function watchPhase(status: WatchStatusRow | undefined): WatchPhase | null {
  if (!status) return null;
  const name = (status.name ?? '').trim();
  return {
    name: name || 'Fáze bez názvu',
    // Stejné pořadí jako karta sálu a upozornění: accent_color, jinak starší sloupec color.
    color: normalizePhaseColor(status.accent_color) ?? normalizePhaseColor(status.color) ?? null,
    kind: mobileRoomPhaseVisual({ name }).kind,
    icon: normalizePhaseIcon(status.icon) ?? null,
  };
}

/** Další fáze podle pravidel tlačítka „Další fáze“ v detailu sálu. */
export function planWatchAdvance(
  room: { currentStepIndex: number; isPaused: boolean; isLocked: boolean },
  stepCount: number,
): WatchAdvancePlan {
  if (stepCount < 1) return { ok: false, reason: 'no-phases' };
  const safeIndex = Math.min(Math.max(room.currentStepIndex, 0), stepCount - 1);
  const isFinal = safeIndex === stepCount - 1;
  if (room.isPaused) return { ok: false, reason: 'paused' };
  if (room.isLocked && isFinal) return { ok: false, reason: 'locked' };
  const toIndex = isFinal ? 0 : safeIndex + 1;
  return { ok: true, fromIndex: room.currentStepIndex, toIndex, isReset: toIndex === 0 };
}

/** Začátek fáze stejně jako v detailu sálu: sloupec, jinak poslední úsek historie téže fáze. */
function phaseStart(row: WatchRoomRow, stepIndex: number): string | null {
  const history = Array.isArray(row.status_history) ? row.status_history : [];
  const latest = history[history.length - 1];
  const raw = row.phase_started_at || (latest?.stepIndex === stepIndex ? latest.startedAt : null);
  return raw && Number.isFinite(Date.parse(raw)) ? new Date(raw).toISOString() : null;
}

export function watchRoomSummary(row: WatchRoomRow, statuses: WatchStatusRow[]): WatchRoomSummary {
  const stepIndex = Number.isInteger(row.current_step_index) ? Number(row.current_step_index) : 0;
  const stepCount = statuses.length;
  const safeIndex = stepCount > 0 ? Math.min(Math.max(stepIndex, 0), stepCount - 1) : 0;
  const isPaused = row.is_paused === true;
  const isLocked = row.is_locked === true;
  const plan = planWatchAdvance({ currentStepIndex: stepIndex, isPaused, isLocked }, stepCount);
  return {
    id: row.id,
    name: (row.name ?? '').trim() || 'Sál bez názvu',
    stepIndex,
    stepCount,
    stateRevision: typeof row.state_revision === 'number' ? row.state_revision : null,
    phase: watchPhase(statuses[safeIndex]),
    nextPhase: 'toIndex' in plan ? watchPhase(statuses[plan.toIndex]) : null,
    phaseStartedAt: phaseStart(row, stepIndex),
    isPaused,
    isLocked,
    isEmergency: row.is_emergency === true,
    canAdvance: plan.ok,
    blockedReason: 'reason' in plan ? plan.reason : null,
  };
}

/** Výchozí předpokládaný konec při zahájení výkonu: za 60 minut, zaokrouhleno nahoru na čtvrthodinu (RoomDetail.roundUpTo15Min). */
export function defaultEstimatedEndTime(now: Date): string {
  const date = new Date(now.getTime() + 60 * 60 * 1000);
  const remainder = date.getMinutes() % 15;
  if (remainder !== 0) date.setMinutes(date.getMinutes() + (15 - remainder));
  date.setSeconds(0, 0);
  return date.toISOString();
}
