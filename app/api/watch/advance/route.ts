import { NextRequest, NextResponse } from 'next/server';
import { rateLimit } from '@/lib/auth/rate-limit';
import { buildRoomStepTransition, stepTransitionFollowUps } from '@/lib/room-step-transition';
import { authenticateWatch, readWatchJson, watchReply } from '@/lib/watch-server';
import {
  activeWatchStatuses,
  defaultEstimatedEndTime,
  planWatchAdvance,
  WATCH_BLOCK_MESSAGES,
  watchRoomSummary,
  type WatchRoomRow,
  type WatchStatusRow,
} from '@/lib/watch-rooms';

export const runtime = 'nodejs';

const SUMMARY_COLUMNS = 'id,name,current_step_index,phase_started_at,is_paused,is_locked,is_emergency,state_revision,status_history';
const ROOM_COLUMNS = `${SUMMARY_COLUMNS},hospital_id,operation_started_at,completed_operations,patient_called_at,patient_arrived_at`;

interface RoomRow extends WatchRoomRow {
  hospital_id: string;
  operation_started_at: string | null;
  completed_operations: unknown;
  patient_called_at: string | null;
  patient_arrived_at: string | null;
}

function completedOperations(value: unknown) {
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

/**
 * Přechod sálu na další fázi z hodinek. Stejná pravidla i stejný zápis jako
 * tlačítko „Další fáze“ v detailu sálu (App.updateRoomStep + RoomDetail.changeStep)
 * a automatické ukončení úklidu (lib/room-step-transition.ts).
 *
 * Hodinky posílají fázi a revizi sálu, kterou uživatel viděl a potvrdil.
 * Zápis je podmíněný touto revizí: když sál mezitím změnil někdo jiný,
 * nezmění se nic a hodinky dostanou aktuální stav.
 */
export async function POST(request: NextRequest) {
  const device = await authenticateWatch(request);
  if (device instanceof NextResponse) return device;
  const limit = rateLimit(`watch-advance:${device.id}`, { limit: 20, windowMs: 60_000 });
  if (!limit.success) {
    return watchReply({ error: 'Příliš mnoho změn za sebou. Zkuste to za chvíli.' }, 429, { 'Retry-After': String(limit.retryAfterSec) });
  }
  const body = await readWatchJson(request);
  const roomId = typeof body?.roomId === 'string' && body.roomId.length <= 100 ? body.roomId : null;
  const fromIndex = body?.fromIndex;
  const stateRevision = body?.stateRevision;
  if (!roomId || !Number.isInteger(fromIndex) || !Number.isInteger(stateRevision)) {
    return watchReply({ error: 'Neplatný požadavek.' }, 400);
  }

  try {
    const { db, hospitalId } = device;
    const [fresh, statusResult] = await Promise.all([
      db.from('operating_rooms').select(ROOM_COLUMNS).eq('id', roomId).eq('hospital_id', hospitalId).maybeSingle(),
      db.from('workflow_statuses').select('*').eq('hospital_id', hospitalId),
    ]);
    if (fresh.error || statusResult.error) throw new Error('read');
    const row = fresh.data as unknown as RoomRow | null;
    if (!row) return watchReply({ error: 'Sál nebyl nalezen.' }, 404);
    const statuses = activeWatchStatuses((statusResult.data ?? []) as WatchStatusRow[]);
    const summary = watchRoomSummary(row, statuses);
    if (typeof row.state_revision !== 'number') return watchReply({ error: 'Sál nelze z hodinek bezpečně změnit.', room: summary }, 409);
    if (row.state_revision !== stateRevision || row.current_step_index !== fromIndex) {
      return watchReply({ error: 'Sál se mezitím změnil. Zkontrolujte fázi.', reason: 'changed', room: summary }, 409);
    }
    const plan = planWatchAdvance({
      currentStepIndex: row.current_step_index ?? 0,
      isPaused: row.is_paused === true,
      isLocked: row.is_locked === true,
    }, statuses.length);
    if ('reason' in plan) return watchReply({ error: WATCH_BLOCK_MESSAGES[plan.reason], reason: plan.reason, room: summary }, 409);

    const now = new Date();
    const target = statuses[plan.toIndex];
    const transition = buildRoomStepTransition({
      currentStepIndex: plan.fromIndex,
      operationStartedAt: row.operation_started_at ?? null,
      statusHistory: Array.isArray(row.status_history) ? row.status_history : [],
      completedOperations: completedOperations(row.completed_operations),
    }, plan.toIndex, target?.accent_color || target?.color || '#6B7280', now.toISOString());
    const followUps = stepTransitionFollowUps({
      fromIndex: plan.fromIndex,
      toIndex: plan.toIndex,
      stepCount: statuses.length,
      toStepName: target?.name,
      patientCalledAt: row.patient_called_at,
      patientArrivedAt: row.patient_arrived_at,
    });
    const payload: Record<string, unknown> = { ...transition.payload };
    if (followUps.setDefaultEndTime) payload.estimated_end_time = defaultEstimatedEndTime(now);
    else if (followUps.clearEstimatedEndTime) payload.estimated_end_time = null;
    if (followUps.resetPatientStatus) {
      payload.patient_called_at = null;
      payload.patient_arrived_at = null;
    }

    const written = await db.from('operating_rooms').update(payload)
      .eq('id', row.id)
      .eq('hospital_id', hospitalId)
      .eq('state_revision', row.state_revision)
      .eq('current_step_index', plan.fromIndex)
      .select(SUMMARY_COLUMNS)
      .maybeSingle();
    if (written.error) throw written.error;
    const saved = written.data as unknown as WatchRoomRow | null;
    if (saved?.id !== row.id) {
      // Někdo jiný sál změnil mezi čtením a zápisem: vrátit jeho aktuální stav.
      const latest = await db.from('operating_rooms').select(SUMMARY_COLUMNS).eq('id', row.id).eq('hospital_id', hospitalId).maybeSingle();
      const latestRow = latest.data as unknown as WatchRoomRow | null;
      return watchReply({
        error: 'Sál se mezitím změnil. Zkontrolujte fázi.',
        reason: 'changed',
        room: latestRow ? watchRoomSummary(latestRow, statuses) : summary,
      }, 409);
    }
    return watchReply({ room: watchRoomSummary(saved, statuses) });
  } catch {
    return watchReply({ error: 'Fázi teď nelze změnit. Zkuste to znovu.' }, 503);
  }
}
