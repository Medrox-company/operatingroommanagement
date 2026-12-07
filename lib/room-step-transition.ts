import type { OperatingRoom } from '../types';

/**
 * Přechod operačního sálu na jinou fázi workflow — jediný výpočet zápisu.
 *
 * Používá ho ruční přechod v aplikaci (App.updateRoomStep, volaný z detailu
 * sálu) i automatické ukončení úklidu na serveru. Obě cesty proto zapíšou do
 * `operating_rooms` přesně stejné sloupce se stejnými hodnotami. Události
 * historie (step_change / operation_start / operation_end) i iOS notifikace
 * vznikají v databázových spouštěčích nad změnou `current_step_index`, takže
 * jsou pro obě cesty také stejné.
 */

type StatusHistory = NonNullable<OperatingRoom['statusHistory']>;
type CompletedOperations = NonNullable<OperatingRoom['completedOperations']>;

export interface RoomStepTransitionSource {
  currentStepIndex: number;
  operationStartedAt?: string | null;
  statusHistory?: StatusHistory | null;
  completedOperations?: CompletedOperations | null;
}

export interface RoomStepTransitionPayload {
  current_step_index: number;
  phase_started_at: string;
  operation_started_at: string | null;
  status_history: StatusHistory;
  completed_operations?: CompletedOperations;
}

export interface RoomStepTransition {
  /** Sloupce `operating_rooms`, které přechod zapisuje. */
  payload: RoomStepTransitionPayload;
  /** Tytéž hodnoty v podobě klientského modelu sálu (optimistická změna). */
  room: {
    currentStepIndex: number;
    phaseStartedAt: string;
    operationStartedAt: string | null;
    statusHistory: StatusHistory;
    completedOperations: CompletedOperations;
  };
  isOperationStart: boolean;
  isOperationComplete: boolean;
}

export function buildRoomStepTransition(
  room: RoomStepTransitionSource,
  newStepIndex: number,
  stepColor: string | undefined,
  nowIso: string,
): RoomStepTransition {
  const previousStepIndex = room.currentStepIndex;
  const isOperationStart = newStepIndex === 1 && previousStepIndex === 0;
  const isOperationComplete = newStepIndex === 0 && previousStepIndex > 0;
  let completedOperations: CompletedOperations = room.completedOperations || [];
  if (isOperationComplete && room.operationStartedAt) {
    completedOperations = [
      ...completedOperations,
      {
        startedAt: room.operationStartedAt,
        endedAt: nowIso,
        statusHistory: room.statusHistory ? [...room.statusHistory] : [],
      },
    ];
  }

  // Historie cyklu se smí vyčistit až po návratu z poslední fáze do
  // „Sál připraven". Pevný index 7 byl chybný, protože každá nemocnice může
  // mít jiný počet aktivních workflow stavů a úklid může mít jinou pozici.
  const shouldResetHistory = newStepIndex === 0;
  const statusHistory: StatusHistory = shouldResetHistory
    ? []
    : [
        ...(room.statusHistory || []),
        { stepIndex: newStepIndex, startedAt: nowIso, color: stepColor || '#6B7280' },
      ];
  const operationStartedAt =
    isOperationStart
      ? nowIso
      : shouldResetHistory
        ? null
        : room.operationStartedAt || null;

  const payload: RoomStepTransitionPayload = {
    current_step_index: newStepIndex,
    phase_started_at: nowIso,
    operation_started_at: operationStartedAt,
    status_history: statusHistory,
  };
  // Běžný přechod fáze nesmí přepsat archiv dokončených výkonů. „Light"
  // načtení sálů totiž záměrně completed_operations neobsahuje a v klientovi
  // by se tak do DB mohla omylem uložit prázdná hodnota. Archiv zapisujeme
  // pouze ve chvíli, kdy právě vznikl nový dokončený cyklus.
  if (isOperationComplete && room.operationStartedAt) {
    payload.completed_operations = completedOperations;
  }

  return {
    payload,
    room: {
      currentStepIndex: newStepIndex,
      phaseStartedAt: nowIso,
      operationStartedAt,
      statusHistory,
      completedOperations,
    },
    isOperationStart,
    isOperationComplete,
  };
}

/** Fáze „Příjezd na sál", při které se nuluje volání a příjezd pacienta. */
export function isArrivalStepName(name: string | null | undefined): boolean {
  const normalized = (name || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  return normalized.includes('prijezd na sal') || normalized.includes('arrival');
}

export interface StepTransitionFollowUps {
  /** Zahájení výkonu: detail nabídne výchozí předpokládaný konec. */
  setDefaultEndTime: boolean;
  /** Návrat z poslední fáze na začátek: předpokládaný konec se maže. */
  clearEstimatedEndTime: boolean;
  /** Vstup do „Příjezdu na sál": nuluje se volání i příjezd pacienta. */
  resetPatientStatus: boolean;
}

/**
 * Doplňkové zápisy, které ruční přechod z detailu sálu provádí vedle samotné
 * změny fáze (RoomDetail.changeStep). Automatické ukončení úklidu je přidá do
 * téhož zápisu, aby výsledek v databázi odpovídal ručnímu odkliknutí.
 */
export function stepTransitionFollowUps(input: {
  fromIndex: number;
  toIndex: number;
  stepCount: number;
  toStepName: string | null | undefined;
  patientCalledAt: unknown;
  patientArrivedAt: unknown;
}): StepTransitionFollowUps {
  return {
    setDefaultEndTime: input.toIndex === 1 && input.fromIndex === 0,
    clearEstimatedEndTime: input.toIndex === 0 && input.fromIndex === input.stepCount - 1,
    resetPatientStatus: isArrivalStepName(input.toStepName)
      && Boolean(input.patientCalledAt || input.patientArrivedAt),
  };
}
