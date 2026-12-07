import type { SupabaseClient } from '@supabase/supabase-js';
import {
  cleaningAutoFinishMinutes,
  DEFAULT_CLEANING_AUTO_FINISH_MINUTES,
  planCleaningAutoFinish,
  type CleaningAutoFinishRoom,
} from './cleaning-auto-finish';
import { buildRoomStepTransition, stepTransitionFollowUps } from './room-step-transition';

/**
 * Serverové automatické ukončení úklidu. Jediné místo, které ho zapisuje.
 *
 * Spouští ho plánovač v databázi každou minutu (scripts/25-cleaning-auto-finish-scheduler.sql),
 * takže funguje i bez jediné otevřené obrazovky, a navíc otevřený klient,
 * když u sálu vidí úklid po limitu. Rozhoduje čas serveru a čerstvý řádek
 * z databáze, ne stav v prohlížeči.
 *
 * Souběh: zápis je podmíněný revizí řádku (`state_revision`, zvyšuje ji
 * spouštěč při každé změně sálu) a indexem fáze. Když úklid mezitím ukončí
 * člověk nebo jiné spuštění automatiky, podmínka neplatí, databáze nezmění
 * nic a druhý přechod nevznikne.
 */

const CANDIDATE_COLUMNS = 'id,hospital_id,state_revision,current_step_index,phase_started_at,is_paused,is_locked';
const ROOM_COLUMNS = `${CANDIDATE_COLUMNS},operation_started_at,status_history,completed_operations,patient_called_at,patient_arrived_at`;
const STATUS_COLUMNS = 'id,hospital_id,name,sort_order,accent_color,is_active,is_special';
const THRESHOLD_COLUMN = 'threshold_cleaning_warning_minutes';
const PAGE_SIZE = 1_000;

interface RoomRow {
  id: string;
  hospital_id: string;
  state_revision: number | null;
  current_step_index: number;
  phase_started_at: string | null;
  is_paused: boolean | null;
  is_locked: boolean | null;
  operation_started_at?: string | null;
  status_history?: Array<{ stepIndex: number; startedAt: string; color?: string; stepName?: string }> | null;
  completed_operations?: unknown;
  patient_called_at?: string | null;
  patient_arrived_at?: string | null;
}

interface StatusRow {
  id: string;
  hospital_id: string;
  name: string | null;
  sort_order: number | null;
  accent_color: string | null;
  is_active: boolean | null;
  is_special: boolean | null;
}

export interface CleaningAutoFinishResult {
  checkedRooms: number;
  finished: Array<{ hospitalId: string; roomId: string; fromIndex: number; toIndex: number; stateRevision: number | null }>;
  failedRoomIds: string[];
}

function asRoom(row: RoomRow): CleaningAutoFinishRoom {
  return {
    currentStepIndex: row.current_step_index,
    phaseStartedAt: row.phase_started_at,
    statusHistory: Array.isArray(row.status_history) ? row.status_history : null,
    isPaused: row.is_paused,
    isLocked: row.is_locked,
  };
}

function parseCompletedOperations(value: unknown) {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') {
    try {
      const parsed: unknown = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function isMissingColumn(error: { code?: string; message?: string }): boolean {
  return error.code === '42703' || error.code === 'PGRST204' || /column .* does not exist/i.test(error.message ?? '');
}

/** Aktivní fáze kruhu ve stejném pořadí jako current_step_index (viz spouštěč historie). */
function workflowStatusesByHospital(rows: StatusRow[]) {
  const byHospital = new Map<string, StatusRow[]>();
  for (const row of rows) {
    if (row.is_active !== true || row.is_special === true) continue;
    const list = byHospital.get(row.hospital_id) ?? [];
    list.push(row);
    byHospital.set(row.hospital_id, list);
  }
  for (const list of byHospital.values()) {
    list.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.id.localeCompare(b.id));
  }
  return byHospital;
}

async function readCandidates(db: SupabaseClient, hospitalId?: string): Promise<RoomRow[]> {
  const rows: RoomRow[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    let query = db.from('operating_rooms').select(CANDIDATE_COLUMNS).gt('current_step_index', 0);
    if (hospitalId) query = query.eq('hospital_id', hospitalId);
    const { data, error } = await query.order('id', { ascending: true }).range(offset, offset + PAGE_SIZE - 1);
    if (error) throw error;
    const page = (data ?? []) as unknown as RoomRow[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}

async function readLimits(db: SupabaseClient, hospitalIds: string[]): Promise<Map<string, number>> {
  const limits = new Map<string, number>();
  const { data, error } = await db.from('app_settings')
    .select(`id,hospital_id,${THRESHOLD_COLUMN}`)
    .in('id', hospitalIds.map(id => `${id}-global`));
  if (error) {
    // Dokud neproběhne scripts/add-operational-thresholds.sql, sloupec chybí
    // a platí výchozích 30 minut. Jiná chyba zápis zastaví: s neznámým
    // limitem nemocnice se úklid ukončovat nesmí.
    if (isMissingColumn(error)) return limits;
    throw error;
  }
  for (const row of (data ?? []) as Array<Record<string, unknown>>) {
    if (typeof row.hospital_id === 'string' && row.id === `${row.hospital_id}-global`) {
      limits.set(row.hospital_id, cleaningAutoFinishMinutes(row[THRESHOLD_COLUMN]));
    }
  }
  return limits;
}

export async function finishOverdueCleaning(
  db: SupabaseClient,
  options: { hospitalId?: string; now?: () => Date } = {},
): Promise<CleaningAutoFinishResult> {
  const now = options.now ?? (() => new Date());
  const result: CleaningAutoFinishResult = { checkedRooms: 0, finished: [], failedRoomIds: [] };
  const candidates = await readCandidates(db, options.hospitalId);
  result.checkedRooms = candidates.length;
  if (candidates.length === 0) return result;

  const hospitalIds = [...new Set(candidates.map(room => room.hospital_id))];
  const statusResult = await db.from('workflow_statuses').select(STATUS_COLUMNS).in('hospital_id', hospitalIds);
  if (statusResult.error) throw statusResult.error;
  const statusesByHospital = workflowStatusesByHospital((statusResult.data ?? []) as unknown as StatusRow[]);

  const startMs = now().getTime();
  const isRoughlyDue = (room: RoomRow) => {
    const statuses = statusesByHospital.get(room.hospital_id) ?? [];
    // Bez úklidu a bez nejkratšího možného limitu není potřeba číst nastavení.
    return planCleaningAutoFinish(asRoom(room), statuses, 1, startMs) !== null;
  };
  const due = candidates.filter(isRoughlyDue);
  if (due.length === 0) return result;
  const limits = await readLimits(db, [...new Set(due.map(room => room.hospital_id))]);

  for (const candidate of due) {
    const statuses = statusesByHospital.get(candidate.hospital_id) ?? [];
    const limit = limits.get(candidate.hospital_id) ?? DEFAULT_CLEANING_AUTO_FINISH_MINUTES;
    if (!planCleaningAutoFinish(asRoom(candidate), statuses, limit, now().getTime())) continue;
    try {
      // Celý řádek až teď a znovu ověřit: historie cyklu a archiv výkonů se
      // počítají z toho, co je v databázi, nikdy z lehké kopie.
      const fresh = await db.from('operating_rooms').select(ROOM_COLUMNS)
        .eq('id', candidate.id).eq('hospital_id', candidate.hospital_id).maybeSingle();
      if (fresh.error) throw fresh.error;
      const row = fresh.data as unknown as RoomRow | null;
      if (!row || row.state_revision === null || row.state_revision === undefined) continue;
      const nowDate = now();
      const plan = planCleaningAutoFinish(asRoom(row), statuses, limit, nowDate.getTime());
      if (!plan) continue;

      // Totéž, co zapíše ruční odkliknutí: App.updateRoomStep + doplňky
      // z detailu sálu (RoomDetail.changeStep).
      const transition = buildRoomStepTransition({
        currentStepIndex: row.current_step_index,
        operationStartedAt: row.operation_started_at ?? null,
        statusHistory: Array.isArray(row.status_history) ? row.status_history : [],
        completedOperations: parseCompletedOperations(row.completed_operations),
      }, plan.toIndex, plan.color, nowDate.toISOString());
      const followUps = stepTransitionFollowUps({
        fromIndex: plan.fromIndex,
        toIndex: plan.toIndex,
        stepCount: statuses.length,
        toStepName: statuses[plan.toIndex]?.name,
        patientCalledAt: row.patient_called_at,
        patientArrivedAt: row.patient_arrived_at,
      });
      if (transition.isOperationStart || followUps.setDefaultEndTime) continue;
      const payload: Record<string, unknown> = { ...transition.payload };
      if (followUps.clearEstimatedEndTime) payload.estimated_end_time = null;
      if (followUps.resetPatientStatus) {
        payload.patient_called_at = null;
        payload.patient_arrived_at = null;
      }

      const written = await db.from('operating_rooms').update(payload)
        .eq('id', row.id)
        .eq('hospital_id', row.hospital_id)
        .eq('state_revision', row.state_revision)
        .eq('current_step_index', plan.fromIndex)
        .select('id,state_revision')
        .maybeSingle();
      if (written.error) throw written.error;
      const saved = written.data as { id?: string; state_revision?: number } | null;
      // Žádný řádek = sál se mezitím změnil (člověk nebo jiné spuštění).
      if (saved?.id !== row.id) continue;
      result.finished.push({
        hospitalId: row.hospital_id,
        roomId: row.id,
        fromIndex: plan.fromIndex,
        toIndex: plan.toIndex,
        stateRevision: typeof saved.state_revision === 'number' ? saved.state_revision : null,
      });
    } catch {
      result.failedRoomIds.push(candidate.id);
    }
  }
  return result;
}
