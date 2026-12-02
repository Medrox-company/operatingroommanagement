import { NextRequest, NextResponse } from 'next/server';
import { assertSameOrigin } from '@/lib/auth/csrf';
import { requireHospitalAccess } from '@/lib/hospital/access';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { DEFAULT_ARO_TIMEZONE, evaluateAroOvertime } from '@/lib/aro-overtime';

export const runtime = 'nodejs';
const COLUMNS = 'id,state_revision,current_step_index,is_emergency,estimated_end_time,weekly_schedule,aro_overtime_since,operation_started_at';
const headers = { 'Cache-Control': 'no-store' };

/** Reconcile from fresh canonical state, never from a client's desired flag. */
export async function POST(request: NextRequest) {
  const access = await requireHospitalAccess(request);
  if (access instanceof NextResponse) return access;
  const csrf = assertSameOrigin(request);
  if (csrf) return csrf;
  try {
    const body = await request.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)
      || Object.keys(body).some(key => !['roomId', 'hospitalId'].includes(key))
      || typeof body.roomId !== 'string' || !body.roomId || body.roomId.length > 200
      || typeof body.hospitalId !== 'string') return NextResponse.json({ error: 'Neplatný požadavek.' }, { status: 400, headers });
    if (body.hospitalId !== access.hospitalId) return NextResponse.json({ error: 'Zdravotnické zařízení se změnilo.' }, { status: 409, headers });
    const db = getSupabaseAdmin();
    const { data: room, error } = await db.from('operating_rooms').select(COLUMNS)
      .eq('id', body.roomId).eq('hospital_id', access.hospitalId).maybeSingle();
    if (error) throw error;
    if (!room) return NextResponse.json({ error: 'Sál nebyl nalezen.' }, { status: 404, headers });
    if (room.state_revision == null) return NextResponse.json({ error: 'Revize sálu není dostupná.' }, { status: 503, headers });
    const now = new Date();
    const overtime = evaluateAroOvertime({ currentStepIndex: room.current_step_index, isEmergency: room.is_emergency,
      estimatedEndTime: room.estimated_end_time, weeklySchedule: room.weekly_schedule, operationStartedAt: room.operation_started_at },
      now, DEFAULT_ARO_TIMEZONE);
    const hasFlag = Boolean(room.aro_overtime_since);
    if (Boolean(overtime) === hasFlag) return NextResponse.json({ changed: false,
      aroOvertimeSince: room.aro_overtime_since, stateRevision: room.state_revision }, { headers });
    const since = overtime ? now.toISOString() : null;
    let update = db.from('operating_rooms').update({ aro_overtime_since: since, updated_at: now.toISOString() })
      .eq('id', body.roomId).eq('hospital_id', access.hospitalId).eq('state_revision', room.state_revision);
    update = hasFlag ? update.eq('aro_overtime_since', room.aro_overtime_since) : update.is('aro_overtime_since', null);
    const result = await update.select('aro_overtime_since,state_revision').maybeSingle();
    if (result.error) throw result.error;
    if (!result.data) return NextResponse.json({ error: 'Stav sálu se mezitím změnil.' }, { status: 409, headers });
    return NextResponse.json({ changed: true, aroOvertimeSince: result.data.aro_overtime_since,
      stateRevision: result.data.state_revision }, { headers });
  } catch {
    return NextResponse.json({ error: 'Přesah sálu se nepodařilo ověřit.' }, { status: 503, headers });
  }
}
