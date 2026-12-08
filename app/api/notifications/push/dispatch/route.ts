import { timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { apnsConfigured, apnsPhaseColor, sendApns, type ApnsPhaseStyle } from '@/lib/apns';
import { matchesPushPreference, validatePushPreferences, type PushEvent } from '@/lib/push-preferences';

export const runtime = 'nodejs';
export const maxDuration = 60;
/** Server scheduler only. A browser can never submit notification content or recipient tokens. */
export async function GET(request: NextRequest) {
  const expected = process.env.PUSH_DISPATCH_SECRET;
  const actual = request.headers.get('authorization')?.replace(/^Bearer /, '') || '';
  if (!expected || expected.length < 32 || Buffer.byteLength(actual) !== Buffer.byteLength(expected) || !timingSafeEqual(Buffer.from(expected), Buffer.from(actual))) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!apnsConfigured()) return NextResponse.json({ ready: false, reason: 'apns_not_configured' }, { status: 503 });
  const db = getSupabaseAdmin();
  try {
    const timed = await db.rpc('enqueue_timed_ios_push'); if (timed.error) throw timed.error;
    const batch = await db.rpc('claim_ios_push_batch'); if (batch.error) throw batch.error;
    const jobs = batch.data as Array<{ deliveryId: string; leaseId: string; deviceId: string; token: string; preferences: unknown; event: PushEvent }>;
    let accepted = 0;
    // Barva a ikona fáze z nastavení nemocnice, ve které událost vznikla, pro vzhled upozornění
    // na hodinkách. Nemocnice mají statusy se stejným id a vlastní barvou (primární klíč je
    // id + hospital_id), proto se páruje podle obojího. Jsou jen kosmetické: když je nejde
    // načíst, upozornění odejde bez nich.
    const phaseStyles = new Map<string, ApnsPhaseStyle>();
    const phaseKey = (hospitalId: string, phaseId: string) => `${hospitalId}\u0000${phaseId}`;
    const phaseEvents = jobs.flatMap(job => job.event.kind === 'phase' && job.event.phase_id ? [{ hospitalId: job.event.hospital_id, phaseId: job.event.phase_id }] : []);
    if (phaseEvents.length) try {
      const hospitalIds = [...new Set(phaseEvents.map(item => item.hospitalId))];
      const phaseIds = [...new Set(phaseEvents.map(item => item.phaseId))];
      // Celý řádek jako aplikace (WorkflowStatusesContext): chybějící volitelný sloupec nesmí shodit dotaz.
      const phases = await db.from('workflow_statuses').select('*').in('hospital_id', hospitalIds).in('id', phaseIds);
      for (const phase of (phases.error ? [] : phases.data ?? []) as Array<{ id: string; hospital_id: string; color?: string | null; accent_color?: string | null; icon?: string | null }>) {
        // Barva ve stejném pořadí jako karta sálu v mobilní aplikaci (mobileRoomPhaseVisual).
        phaseStyles.set(phaseKey(phase.hospital_id, phase.id), { color: apnsPhaseColor(phase.accent_color) ?? apnsPhaseColor(phase.color), icon: phase.icon ?? null });
      }
    } catch { /* Bez barvy a ikony: hodinky použijí neutrální vzhled. */ }
    // Bounded batches/concurrency and short event TTL avoid late or duplicate alert storms.
    for (let offset = 0; offset < jobs.length; offset += 5) await Promise.all(jobs.slice(offset, offset + 5).map(async job => {
      const { data: current, error } = await db.from('push_devices').select('enabled,token,preferences').eq('id', job.deviceId).maybeSingle();
      if (error) throw error;
      let preferences;
      try { preferences = validatePushPreferences(current?.preferences); } catch { /* Cancel corrupted or revoked preferences. */ }
      if (!current?.enabled || current.token !== job.token || !preferences || !matchesPushPreference(preferences, job.event)) {
        const cancelled = await db.from('push_deliveries').update({ state: 'cancelled' }).eq('id', job.deliveryId).eq('lease_id', job.leaseId);
        if (cancelled.error) throw cancelled.error; return;
      }
      const result = await sendApns(job.token, job.event, preferences.sound, preferences.tone, job.event.phase_id ? phaseStyles.get(phaseKey(job.event.hospital_id, job.event.phase_id)) : undefined);
      if (result.accepted) accepted++;
      const recorded = await db.from('push_deliveries').update({ state: result.accepted ? 'accepted' : result.retry ? 'pending' : 'failed', available_at: new Date(Date.now() + 60_000).toISOString() }).eq('id', job.deliveryId).eq('lease_id', job.leaseId);
      if (recorded.error) throw recorded.error;
      if (result.invalidToken) {
        const disabled = await db.from('push_devices').update({ enabled: false, token: null }).eq('id', job.deviceId).eq('token', job.token);
        if (disabled.error) throw disabled.error;
      }
    }));
    return NextResponse.json({ ready: true, processed: jobs.length, accepted }, { headers: { 'Cache-Control': 'no-store' } });
  } catch { return NextResponse.json({ error: 'Push dispatch failed' }, { status: 503 }); }
}
