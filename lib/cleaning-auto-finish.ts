import { mobileRoomPhaseVisual } from './mobile-room-phase-visual';

/**
 * Automatické ukončení úklidu sálu — pravidlo, kdy nastává.
 *
 * Když fáze úklidu trvá déle než limit nemocnice (výchozí 30 minut), ukončí
 * se stejně, jako by ji personál odklikl v detailu sálu. Zapisuje výhradně
 * server (lib/cleaning-auto-finish-server.ts) podle vlastních hodin a
 * čerstvého řádku z databáze; klient pravidlo používá jen k tomu, aby věděl,
 * kdy server pobídnout, a detail sálu k zobrazení upozornění.
 */

/** Výchozí limit úklidu, dokud nemocnice nemá vlastní provozní práh. */
export const DEFAULT_CLEANING_AUTO_FINISH_MINUTES = 30;

/**
 * Po dosažení limitu ukazuje detail sálu 10 s upozornění „Tento krok bude
 * automaticky ukončen". Ukončení proto nastane až po něm.
 */
export const CLEANING_AUTO_FINISH_GRACE_MS = 10_000;

export interface CleaningWorkflowStatus {
  name?: string | null;
  title?: string | null;
  color?: string | null;
  accent_color?: string | null;
}

/**
 * Úklid se pozná podle konfigurovaného názvu fáze. Workflow statusy nemají
 * příznak typu ani role: `special_type` označuje jen speciální statusy mimo
 * kruh fází (hygienický režim). Rozpoznání je stejné, podle kterého karta
 * a detail sálu ukazují ikonu úklidu, takže automatika platí přesně pro fázi,
 * kterou personál vidí jako úklid. „Sál připraven (po úklidu)" úklid není.
 */
export function isCleaningWorkflowStatus(status: CleaningWorkflowStatus | null | undefined): boolean {
  return Boolean(status) && mobileRoomPhaseVisual(status).kind === 'cleaning';
}

/** Limit z nastavení nemocnice; mimo 1–240 minut platí výchozích 30 minut. */
export function cleaningAutoFinishMinutes(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  return value !== null && value !== undefined && value !== ''
    && Number.isInteger(parsed) && parsed >= 1 && parsed <= 240
    ? parsed
    : DEFAULT_CLEANING_AUTO_FINISH_MINUTES;
}

export interface CleaningAutoFinishRoom {
  currentStepIndex: number;
  phaseStartedAt?: string | null;
  statusHistory?: ReadonlyArray<{ stepIndex: number; startedAt: string }> | null;
  isPaused?: boolean | null;
  isLocked?: boolean | null;
}

export interface CleaningAutoFinishPlan {
  fromIndex: number;
  toIndex: number;
  /** Barva cílové fáze pro záznam v historii cyklu (jako při ručním přechodu). */
  color: string;
  startedAtMs: number;
  dueAtMs: number;
}

/** Začátek aktuální fáze: sloupec phase_started_at, jinak poslední úsek historie. */
export function cleaningPhaseStartMs(room: CleaningAutoFinishRoom): number | null {
  const fromColumn = room.phaseStartedAt ? Date.parse(room.phaseStartedAt) : Number.NaN;
  if (Number.isFinite(fromColumn)) return fromColumn;
  const history = room.statusHistory ?? [];
  const last = history.length > 0 ? history[history.length - 1] : null;
  const fromHistory = last && last.stepIndex === room.currentStepIndex ? Date.parse(last.startedAt) : Number.NaN;
  return Number.isFinite(fromHistory) ? fromHistory : null;
}

/**
 * Vrátí přechod, který se má provést, nebo null. Platí stejná omezení jako
 * pro ruční odkliknutí v detailu sálu (RoomDetail.changeStep):
 * - během pauzy přechod nejde,
 * - uzamčený sál se z poslední fáze nevrací na začátek,
 * - další fáze je následující, z poslední fáze se pokračuje od začátku.
 * Navíc automatika nikdy nezahájí výkon (přechod z první fáze) a nejedná,
 * když index sálu neodpovídá konfiguraci statusů.
 */
export function planCleaningAutoFinish(
  room: CleaningAutoFinishRoom,
  statuses: ReadonlyArray<CleaningWorkflowStatus>,
  limitMinutes: number,
  nowMs: number,
): CleaningAutoFinishPlan | null {
  const count = statuses.length;
  const fromIndex = room.currentStepIndex;
  if (count === 0 || !Number.isInteger(fromIndex) || fromIndex <= 0 || fromIndex >= count) return null;
  if (!isCleaningWorkflowStatus(statuses[fromIndex])) return null;
  if (room.isPaused) return null;
  const isFinalStep = fromIndex === count - 1;
  if (room.isLocked && isFinalStep) return null;

  const startedAtMs = cleaningPhaseStartMs(room);
  if (startedAtMs === null) return null;
  const dueAtMs = startedAtMs + cleaningAutoFinishMinutes(limitMinutes) * 60_000 + CLEANING_AUTO_FINISH_GRACE_MS;
  if (!Number.isFinite(nowMs) || nowMs < dueAtMs) return null;

  const toIndex = isFinalStep ? 0 : fromIndex + 1;
  const next = statuses[toIndex];
  return {
    fromIndex,
    toIndex,
    color: next?.accent_color || next?.color || '#6B7280',
    startedAtMs,
    dueAtMs,
  };
}

/**
 * Pobídka serveru z otevřeného klienta: nejvýš jeden požadavek najednou a
 * nejvýš jednou za `intervalMs`. O samotném ukončení rozhoduje server.
 */
export function createCleaningAutoFinishNudger(
  send: () => Promise<unknown>,
  now: () => number = Date.now,
  intervalMs = 30_000,
) {
  let pending = false;
  let nextAt = Number.NEGATIVE_INFINITY;
  return async (): Promise<void> => {
    if (pending || now() < nextAt) return;
    pending = true;
    nextAt = now() + intervalMs;
    try {
      await send();
    } catch {
      // Další pokus po intervalu; zápis provádí jen server.
    } finally {
      pending = false;
    }
  };
}
