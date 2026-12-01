import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'node:crypto';
import { requireHospitalAccess } from '@/lib/hospital/access';
import { assertSameOrigin } from '@/lib/auth/csrf';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { apnsConfigured } from '@/lib/apns';
import { EMPTY_PUSH_PREFERENCES, PUSH_UUID, validatePushPreferences } from '@/lib/push-preferences';
import { readEmailRequest } from '@/lib/email-policy';

export const runtime = 'nodejs';
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
async function authorize(request: NextRequest) {
  const access = await requireHospitalAccess(request);
  if (access instanceof NextResponse) return access;
  if (request.method !== 'DELETE' && (request.headers.get('x-push-user') !== access.user.sub || request.headers.get('x-push-hospital') !== access.hospitalId)) return reply({ error: 'Přihlášený účet nebo nemocnice se změnily. Obnovte nastavení.' }, 409);
  const id = request.headers.get('x-push-installation'), proof = request.headers.get('x-push-proof');
  if (!id || !PUSH_UUID.test(id) || !proof || !/^[a-f0-9]{64}$/.test(proof)) return reply({ error: 'Chybí ověřená identita zařízení.' }, 400);
  const db = getSupabaseAdmin();
  const { data: user, error } = await db.from('app_users').select('is_active,role,password_changed_at').eq('id', access.user.sub).maybeSingle();
  if (error) return reply({ error: 'Oprávnění nelze ověřit.' }, 503);
  if (!user?.is_active || user.role !== access.user.role || (user.password_changed_at && Date.parse(user.password_changed_at) > access.user.iat)) return reply({ error: 'Přihlaste se znovu.' }, 403);
  // Disconnection stays possible even after a role loses the alerts module.
  if (request.method !== 'DELETE' && user.role !== 'superadmin') {
    const { data: module, error: moduleError } = await db.from('app_modules').select('is_enabled,allowed_roles').eq('id', 'alerts').eq('hospital_id', access.hospitalId).maybeSingle();
    if (moduleError) return reply({ error: 'Přístup k upozorněním nelze ověřit.' }, 503);
    if (!module?.is_enabled || !module.allowed_roles?.includes(user.role)) return reply({ error: 'K upozorněním nemáte přidělený přístup.' }, 403);
  }
  return { ...access, db, installation: id, hash: createHash('sha256').update(proof).digest('hex') };
}
export async function GET(request: NextRequest) {
  try {
    const a = await authorize(request); if (a instanceof NextResponse) return a;
    const { data, error } = await a.db.from('push_devices').select('preferences,enabled,token').eq('installation_id', a.installation).eq('secret_hash', a.hash).eq('user_id', a.user.sub).eq('hospital_id', a.hospitalId).maybeSingle();
    if (error) throw error;
    return reply({ preferences: data?.preferences || EMPTY_PUSH_PREFERENCES, enabled: data?.enabled || false, registered: !!data?.token, configured: apnsConfigured() });
  } catch { return reply({ error: 'Nastavení iOS upozornění není zatím dostupné. Zkuste to znovu později.' }, 503); }
}
export async function PUT(request: NextRequest) {
  const csrf = assertSameOrigin(request); if (csrf) return csrf;
  try {
    const a = await authorize(request); if (a instanceof NextResponse) return a;
    const body = await readEmailRequest(request);
    if ((body.refresh !== undefined && typeof body.refresh !== 'boolean') || typeof body.enabled !== 'boolean' || (body.token !== null && (typeof body.token !== 'string' || !/^[a-f0-9]{64,200}$/i.test(body.token)))) return reply({ error: 'Neplatná registrace zařízení.' }, 400);
    const [rooms, phases] = await Promise.all([
      a.db.from('operating_rooms').select('id').eq('hospital_id', a.hospitalId),
      a.db.from('workflow_statuses').select('id').eq('hospital_id', a.hospitalId).eq('is_active', true).eq('is_special', false),
    ]);
    if (rooms.error || phases.error) throw new Error('scope');
    let preferences;
    try { preferences = validatePushPreferences(body.preferences, new Set(rooms.data.map(r => r.id)), new Set(phases.data.map(p => p.id))); }
    catch (error) { return reply({ error: (error as Error).message }, 400); }
    if (body.enabled && (!body.token || !preferences.rules.some(r => r.events.length || r.phaseIds.length))) return reply({ error: 'Pro zapnutí zaregistrujte iPhone a vyberte alespoň jednu událost.' }, 400);
    const { error } = await a.db.rpc('register_ios_push_device', { p_installation: a.installation, p_hash: a.hash, p_user: a.user.sub, p_hospital: a.hospitalId,
      p_refresh: body.refresh === true, p_role: a.user.role, p_token: body.token, p_enabled: body.enabled, p_preferences: preferences, p_expires: new Date(a.user.exp).toISOString(), p_issued: new Date(a.user.iat).toISOString() });
    if (error) return reply({ error: 'Nastavení zařízení nelze bezpečně uložit.' }, error.code === '42501' ? 403 : 503);
    return reply({ preferences, enabled: body.enabled, registered: !!body.token, configured: apnsConfigured() });
  } catch { return reply({ error: 'Nastavení se nepodařilo uložit. Vaše změny zůstávají v otevřeném formuláři.' }, 503); }
}
export async function DELETE(request: NextRequest) {
  const csrf = assertSameOrigin(request); if (csrf) return csrf;
  try {
    const a = await authorize(request); if (a instanceof NextResponse) return a;
    const { error } = await a.db.from('push_devices').update({ enabled: false, token: null, updated_at: new Date().toISOString() }).eq('installation_id', a.installation).eq('secret_hash', a.hash).eq('user_id', a.user.sub).eq('hospital_id', a.hospitalId);
    if (error) throw error;
    return reply({ success: true });
  } catch { return reply({ error: 'Odpojení zařízení nelze potvrdit.' }, 503); }
}
