import { LocalizedFunction } from '../helpers/localized-function.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import ts from 'typescript';

// Ovládání sálů z Apple Watch: skutečné trasy app/api/watch a knihovny
// lib/watch-*.ts přeložené TypeScriptem proti atrapě dotazovacího rozhraní
// Supabase. Atrapa jako spouštěč v databázi zvyšuje revizi sálu při každé
// změně. Žádná síť, žádná klinická data.
const require = createRequire(import.meta.url);
const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
function load(path, imports = {}) {
  const output = ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  new LocalizedFunction('require', 'exports', output)(name => {
    assert.ok(Object.hasOwn(imports, name), `Unexpected dependency: ${name}`);
    return imports[name];
  }, exports);
  return exports;
}
const sha256 = value => createHash('sha256').update(value).digest('hex');

class TestResponse extends Response {
  static json(body, options) { return new TestResponse(JSON.stringify(body), { ...options, headers: { 'Content-Type': 'application/json', ...options?.headers } }); }
}

const phaseVisual = load('lib/mobile-room-phase-visual.ts');
const phaseStyle = load('lib/phase-style.ts');
const rooms = load('lib/watch-rooms.ts', { './mobile-room-phase-visual': phaseVisual, './phase-style': phaseStyle });
const transition = load('lib/room-step-transition.ts');

// ── Atrapa databáze ──
const STATUSES = [
  { id: 'ready', hospital_id: 'h1', name: 'Sál připraven', sort_order: 1, accent_color: '#5eead4', icon: 'check-circle', is_active: true, is_special: false },
  { id: 'arrival', hospital_id: 'h1', name: 'Příjezd na sál', sort_order: 2, accent_color: '#C4B5FD', icon: 'truck', is_active: true, is_special: false },
  { id: 'surgery', hospital_id: 'h1', name: 'Chirurgický výkon', sort_order: 3, accent_color: '#FDE047', icon: 'scissors', is_active: true, is_special: false },
  { id: 'cleaning', hospital_id: 'h1', name: 'Úklid sálu', sort_order: 4, accent_color: 'oranžová', icon: 'activity', is_active: true, is_special: false },
  { id: 'hygiene', hospital_id: 'h1', name: 'Hygienický režim', sort_order: 5, accent_color: '#F87171', icon: 'shield-alert', is_active: true, is_special: true },
  { id: 'off', hospital_id: 'h1', name: 'Vypnutá fáze', sort_order: 0, accent_color: '#000000', icon: 'x', is_active: false, is_special: false },
  { id: 'other', hospital_id: 'h2', name: 'Cizí fáze', sort_order: 1, accent_color: '#123456', icon: 'x', is_active: true, is_special: false },
  // Jiná nemocnice má statusy se stejným id a vlastní barvou (primární klíč je id + hospital_id).
  { id: 'ready', hospital_id: 'h2', name: 'Sál připraven', sort_order: 1, accent_color: '#0B9D94', icon: 'check-circle', is_active: true, is_special: false },
  { id: 'surgery', hospital_id: 'h2', name: 'Chirurgický výkon', sort_order: 3, accent_color: '#4050B5', icon: 'scissors', is_active: true, is_special: false },
];
const NOW_ISO = () => new Date().toISOString();
const BASE = Date.now();
const minutesAgo = minutes => new Date(BASE - minutes * 60_000).toISOString();

function roomRow(overrides = {}) {
  return {
    id: 'room-1', hospital_id: 'h1', name: 'Sál 1', sort_order: 1, current_step_index: 2, state_revision: 7,
    phase_started_at: minutesAgo(40), is_paused: false, is_locked: false, is_emergency: false,
    operation_started_at: minutesAgo(70),
    status_history: [{ stepIndex: 1, startedAt: minutesAgo(70), color: '#C4B5FD' }, { stepIndex: 2, startedAt: minutesAgo(40), color: '#FDE047' }],
    completed_operations: [], patient_called_at: null, patient_arrived_at: null, estimated_end_time: null,
    patient_name: 'NESMÍ NA HODINKY', diagnosis: 'NESMÍ NA HODINKY', doctor_id: 'NESMÍ NA HODINKY',
    ...overrides,
  };
}

function database(overrides = {}) {
  const tables = {
    app_users: [
      { id: 'u1', name: 'Zkušební lékař', role: 'aro', is_active: true, password_changed_at: null },
      { id: 'u2', name: 'Jiný uživatel', role: 'aro', is_active: true, password_changed_at: null },
      { id: 'boss', name: 'Správce', role: 'superadmin', is_active: true, password_changed_at: null },
    ],
    app_modules: [{ id: 'dashboard', hospital_id: 'h1', is_enabled: true, allowed_roles: ['aro'] }],
    hospitals: [{ id: 'h1', hospital_name: 'Ukázková nemocnice' }, { id: 'h2', hospital_name: 'Jiná nemocnice' }],
    operating_rooms: [roomRow(), roomRow({ id: 'room-2', name: 'Sál 2', sort_order: 2, current_step_index: 0, state_revision: 3 }),
      roomRow({ id: 'foreign', hospital_id: 'h2', name: 'Cizí sál' })],
    workflow_statuses: STATUSES,
    watch_pairings: [],
    watch_devices: [],
    ...overrides,
  };
  const updates = [];
  let beforeUpdate = null;
  let nextId = 1;
  const defaults = {
    watch_pairings: { confirmed_at: null, user_id: null, hospital_id: null, role: null, label: null, consumed_at: null },
    watch_devices: { last_used_at: null, revoked_at: null },
  };
  const from = table => {
    const filters = [];
    let columns = '*';
    let mode = 'select';
    let changes = null;
    let limit = Infinity;
    const matches = row => filters.every(filter => filter(row));
    const pick = row => columns === '*' ? structuredClone(row)
      : Object.fromEntries(columns.split(',').map(column => [column.trim(), structuredClone(row[column.trim()])]));
    const run = async () => {
      if (!tables[table]) return { data: null, error: { code: '42P01', message: `relation "public.${table}" does not exist` } };
      if (mode === 'insert') {
        const row = { id: `${table}-${nextId++}`, created_at: NOW_ISO(), ...defaults[table], ...structuredClone(changes) };
        tables[table].push(row);
        return { data: [pick(row)], error: null };
      }
      if (mode === 'delete') {
        tables[table] = tables[table].filter(row => !matches(row));
        return { data: [], error: null };
      }
      if (mode === 'update') {
        updates.push({ table, changes: structuredClone(changes) });
        await beforeUpdate?.({ table, tables, changes });
        const targets = tables[table].filter(matches);
        for (const row of targets) {
          Object.assign(row, structuredClone(changes));
          if (table === 'operating_rooms') row.state_revision += 1;
        }
        return { data: targets.map(pick), error: null };
      }
      return { data: tables[table].filter(matches).slice(0, limit).map(pick), error: null };
    };
    const query = {
      select: value => { columns = value ?? '*'; return query; },
      eq: (key, value) => { filters.push(row => row[key] === value); return query; },
      is: (key, value) => { filters.push(row => (row[key] ?? null) === value); return query; },
      gt: (key, value) => { filters.push(row => row[key] > value); return query; },
      lt: (key, value) => { filters.push(row => row[key] < value); return query; },
      in: (key, values) => { filters.push(row => values.includes(row[key])); return query; },
      order: () => query,
      limit: value => { limit = value; return query; },
      insert: value => { mode = 'insert'; changes = value; return query; },
      update: value => { mode = 'update'; changes = value; return query; },
      delete: () => { mode = 'delete'; return query; },
      maybeSingle: async () => {
        const result = await run();
        return result.error ? result : { data: result.data[0] ?? null, error: null };
      },
      then: (resolve, reject) => run().then(resolve, reject),
    };
    return query;
  };
  return { db: { from }, tables, updates, onUpdate: hook => { beforeUpdate = hook; } };
}

// ── Prostředí tras ──
function environment(options = {}) {
  const data = database(options.tables);
  const state = {
    membership: options.membership ?? (user => user.hospitalId === 'h1' && ['u1', 'u2'].includes(user.sub)),
    session: options.session ?? { sub: 'u1', role: 'aro', name: 'Zkušební lékař', hospitalId: 'h1', iat: Date.now() - 60_000, exp: Date.now() + 3_600_000 },
  };
  const deny = status => TestResponse.json({ error: 'odepřeno' }, { status });
  const watchServer = load('lib/watch-server.ts', {
    'server-only': {},
    'node:crypto': require('node:crypto'),
    'next/server': { NextResponse: TestResponse },
    './auth/roles': { isSuperAdminRole: role => role === 'superadmin' },
    './hospital/access': {
      requireHospitalIdAccess: async (user, hospitalId) => user.role === 'superadmin' || state.membership({ ...user, hospitalId }) ? { user, hospitalId } : deny(403),
    },
    './supabase-server': { getSupabaseAdmin: () => data.db },
  });
  const shared = {
    'next/server': { NextResponse: TestResponse },
    '@/lib/auth/rate-limit': { rateLimit: () => ({ success: true, retryAfterSec: 0 }), getClientIdentifier: () => '127.0.0.1' },
    '@/lib/auth/csrf': { assertSameOrigin: () => null },
    '@/lib/hospital/access': { requireHospitalAccess: async () => state.session ? { user: state.session, hospitalId: state.session.hospitalId } : deny(401) },
    '@/lib/supabase-server': { getSupabaseAdmin: () => data.db },
    '@/lib/watch-server': watchServer,
    '@/lib/watch-rooms': rooms,
    '@/lib/room-step-transition': transition,
  };
  const route = path => {
    const source = read(path);
    const imports = Object.fromEntries([...source.matchAll(/from '([^']+)'/g)].map(match => [match[1], shared[match[1]]]));
    return load(path, imports);
  };
  return {
    ...data, state, watchServer,
    start: route('app/api/watch/pair/start/route.ts'),
    poll: route('app/api/watch/pair/poll/route.ts'),
    confirm: route('app/api/watch/pair/confirm/route.ts'),
    devices: route('app/api/watch/devices/route.ts'),
    device: route('app/api/watch/device/route.ts'),
    rooms: route('app/api/watch/rooms/route.ts'),
    advance: route('app/api/watch/advance/route.ts'),
  };
}

function request(url, { method = 'GET', token, body } = {}) {
  const headers = new Headers();
  if (token) headers.set('authorization', `Bearer ${token}`);
  if (body !== undefined) headers.set('content-type', 'application/json');
  const result = new Request(`https://www.operatingroom.eu${url}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  result.nextUrl = new URL(result.url);
  return result;
}
const json = async response => ({ status: response.status, body: await response.json() });

/** Spáruje hodinky jako uživatel ze session a vrátí jejich klíč. */
async function pair(env, label) {
  const started = await json(await env.start.POST(request('/api/watch/pair/start', { method: 'POST', body: {} })));
  assert.equal(started.status, 201);
  const confirmed = await json(await env.confirm.POST(request('/api/watch/pair/confirm', { method: 'POST', body: { code: started.body.code, label } })));
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
  const polled = await json(await env.poll.POST(request('/api/watch/pair/poll', { method: 'POST', body: { pollSecret: started.body.pollSecret } })));
  assert.equal(polled.status, 200, JSON.stringify(polled.body));
  return polled.body.token;
}

// ── Čistá logika ──

test('další fáze z hodinek: stejná pravidla jako tlačítko v detailu sálu', () => {
  const plan = (index, extra = {}, count = 4) => rooms.planWatchAdvance({ currentStepIndex: index, isPaused: false, isLocked: false, ...extra }, count);
  assert.deepEqual(plan(0), { ok: true, fromIndex: 0, toIndex: 1, isReset: false });
  assert.deepEqual(plan(2), { ok: true, fromIndex: 2, toIndex: 3, isReset: false });
  assert.deepEqual(plan(3), { ok: true, fromIndex: 3, toIndex: 0, isReset: true }, 'z poslední fáze zpět na začátek');
  assert.deepEqual(plan(9), { ok: true, fromIndex: 9, toIndex: 0, isReset: true }, 'index mimo rozsah jako safeStepIndex v detailu');
  assert.deepEqual(plan(1, { isPaused: true }), { ok: false, reason: 'paused' });
  assert.deepEqual(plan(3, { isLocked: true }), { ok: false, reason: 'locked' }, 'zamčený sál se nevrací na začátek');
  assert.deepEqual(plan(1, { isLocked: true }), { ok: true, fromIndex: 1, toIndex: 2, isReset: false }, 'zamčený sál smí vpřed');
  assert.deepEqual(plan(0, {}, 0), { ok: false, reason: 'no-phases' });
});

test('přehled sálu pro hodinky: fáze z nastavení, žádné údaje o pacientovi ani personálu', () => {
  const statuses = rooms.activeWatchStatuses(STATUSES.filter(status => status.hospital_id === 'h1'));
  assert.deepEqual(statuses.map(status => status.id), ['ready', 'arrival', 'surgery', 'cleaning']);
  const summary = rooms.watchRoomSummary(roomRow(), statuses);
  assert.deepEqual(Object.keys(summary).sort(), ['blockedReason', 'canAdvance', 'id', 'isEmergency', 'isLocked', 'isPaused', 'name',
    'nextPhase', 'phase', 'phaseStartedAt', 'stateRevision', 'stepCount', 'stepIndex']);
  assert.deepEqual(summary.phase, { name: 'Chirurgický výkon', color: '#FDE047', kind: 'surgery', icon: 'scissors' });
  assert.deepEqual(summary.nextPhase, { name: 'Úklid sálu', color: null, kind: 'cleaning', icon: null }, 'neplatná barva a výchozí ikona se nepošlou');
  assert.equal(rooms.watchRoomSummary(roomRow({ current_step_index: 0 }), statuses).phase.color, '#5EEAD4');
  assert.doesNotMatch(JSON.stringify(summary), /NESMÍ/);

  const fromHistory = rooms.watchRoomSummary(roomRow({ phase_started_at: null }), statuses);
  assert.equal(fromHistory.phaseStartedAt, roomRow().status_history[1].startedAt);
  assert.equal(rooms.watchRoomSummary(roomRow({ phase_started_at: null, status_history: [] }), statuses).phaseStartedAt, null);
  const paused = rooms.watchRoomSummary(roomRow({ is_paused: true }), statuses);
  assert.equal(paused.canAdvance, false);
  assert.equal(paused.blockedReason, 'paused');
  assert.equal(paused.nextPhase, null);
});

test('výchozí předpokládaný konec: za hodinu, nahoru na čtvrthodinu', () => {
  const at = iso => rooms.defaultEstimatedEndTime(new Date(iso));
  assert.equal(at('2026-12-08T10:00:00.000Z'), '2026-12-08T11:00:00.000Z');
  assert.equal(at('2026-12-08T10:01:30.000Z'), '2026-12-08T11:15:00.000Z');
  assert.equal(at('2026-12-08T10:52:00.000Z'), '2026-12-08T12:00:00.000Z');
});

// ── Párování ──

test('párování: kód z hodinek potvrdí přihlášený uživatel, hodinky dostanou klíč jednou', async () => {
  const env = environment();
  const started = await json(await env.start.POST(request('/api/watch/pair/start', { method: 'POST', body: {} })));
  assert.equal(started.status, 201);
  assert.match(started.body.code, /^\d{6}$/);
  assert.match(started.body.pollSecret, /^[A-Za-z0-9_-]{43}$/);
  const pollBody = { pollSecret: started.body.pollSecret };

  assert.equal((await env.poll.POST(request('/api/watch/pair/poll', { method: 'POST', body: pollBody }))).status, 202);
  const wrong = started.body.code === '000000' ? '000001' : '000000';
  assert.equal((await env.confirm.POST(request('/api/watch/pair/confirm', { method: 'POST', body: { code: wrong } }))).status, 404);
  assert.equal((await env.confirm.POST(request('/api/watch/pair/confirm', { method: 'POST', body: { code: '12345' } }))).status, 400);

  const spaced = `${started.body.code.slice(0, 3)} ${started.body.code.slice(3)}`;
  const confirmed = await json(await env.confirm.POST(request('/api/watch/pair/confirm', { method: 'POST', body: { code: spaced, label: '  Moje hodinky ' } })));
  assert.equal(confirmed.status, 200);
  const pairing = env.tables.watch_pairings[0];
  assert.equal(pairing.user_id, 'u1');
  assert.equal(pairing.hospital_id, 'h1');
  assert.equal(pairing.role, 'aro');
  assert.equal(pairing.label, 'Moje hodinky');
  assert.ok(Date.parse(pairing.expires_at) <= Date.now() + 2 * 60_000 + 1000, 'po potvrzení zbývá jen krátké okno na vyzvednutí');

  const polled = await json(await env.poll.POST(request('/api/watch/pair/poll', { method: 'POST', body: pollBody })));
  assert.equal(polled.status, 200);
  assert.equal(polled.body.userName, 'Zkušební lékař');
  assert.equal(polled.body.hospitalName, 'Ukázková nemocnice');
  assert.match(polled.body.token, /^[A-Za-z0-9_-]{43}$/);
  const device = env.tables.watch_devices[0];
  assert.equal(device.token_hash, sha256(polled.body.token));
  assert.deepEqual([device.user_id, device.hospital_id, device.role, device.label], ['u1', 'h1', 'aro', 'Moje hodinky']);
  const validDays = (Date.parse(device.expires_at) - Date.now()) / 86_400_000;
  assert.ok(validDays > 29.9 && validDays <= 30, String(validDays));

  // Databáze zná jen otisky: kód, tajemství ani klíč v ní nejsou.
  const stored = JSON.stringify(env.tables);
  for (const secret of [started.body.code, started.body.pollSecret, polled.body.token]) assert.ok(!stored.includes(secret));
  assert.equal(pairing.code_hash, sha256(started.body.code));

  assert.equal((await env.poll.POST(request('/api/watch/pair/poll', { method: 'POST', body: pollBody }))).status, 410, 'klíč se vydá jen jednou');
  assert.equal((await env.confirm.POST(request('/api/watch/pair/confirm', { method: 'POST', body: { code: started.body.code } }))).status, 404);
  assert.equal(env.tables.watch_devices.length, 1);
});

test('párování: nejednoznačný kód, chybějící modul a odhlášený uživatel nic nepotvrdí', async () => {
  const env = environment();
  const future = new Date(Date.now() + 5 * 60_000).toISOString();
  for (const poll of ['a', 'b']) env.tables.watch_pairings.push({ id: poll, code_hash: sha256('424242'), poll_hash: sha256(poll), expires_at: future, confirmed_at: null, consumed_at: null });
  assert.equal((await env.confirm.POST(request('/api/watch/pair/confirm', { method: 'POST', body: { code: '424242' } }))).status, 409);
  assert.ok(env.tables.watch_pairings.every(row => row.confirmed_at === null));

  env.tables.watch_pairings = [{ id: 'c', code_hash: sha256('111111'), poll_hash: sha256('c'), expires_at: future, confirmed_at: null, consumed_at: null }];
  env.tables.app_modules[0].allowed_roles = ['management'];
  assert.equal((await env.confirm.POST(request('/api/watch/pair/confirm', { method: 'POST', body: { code: '111111' } }))).status, 403);
  env.tables.app_modules[0].allowed_roles = ['aro'];
  env.state.session = null;
  assert.equal((await env.confirm.POST(request('/api/watch/pair/confirm', { method: 'POST', body: { code: '111111' } }))).status, 401);
  assert.equal(env.tables.watch_pairings[0].confirmed_at, null);

  env.tables.watch_pairings[0].expires_at = new Date(Date.now() - 1000).toISOString();
  assert.equal((await env.poll.POST(request('/api/watch/pair/poll', { method: 'POST', body: { pollSecret: 'c'.repeat(43) } }))).status, 410);
});

test('bez tabulek hodinek (nespuštěný skript) trasy ohlásí chybějící tabulky, nic nespadne', async () => {
  const env = environment({ tables: { watch_pairings: undefined, watch_devices: undefined } });
  const started = await json(await env.start.POST(request('/api/watch/pair/start', { method: 'POST', body: {} })));
  assert.equal(started.status, 503);
  assert.match(started.body.error, /26-apple-watch\.sql/);
  assert.deepEqual((await json(await env.devices.GET(request('/api/watch/devices')))).body, { available: false, devices: [] });
  assert.equal((await env.rooms.GET(request('/api/watch/rooms', { token: 'x'.repeat(43) }))).status, 503);
});

// ── Ověření klíče hodinek ──

test('klíč hodinek: při každém požadavku znovu ověří účet, nemocnici a modul', async () => {
  const env = environment();
  const token = await pair(env);
  const get = async value => json(await env.rooms.GET(request('/api/watch/rooms', { token: value })));

  const ok = await get(token);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.hospitalName, 'Ukázková nemocnice');
  assert.deepEqual(ok.body.rooms.map(room => room.id), ['room-1', 'room-2'], 'jen sály nemocnice z párování');
  assert.doesNotMatch(JSON.stringify(ok.body), /NESMÍ/);

  assert.equal((await get(undefined)).status, 401);
  assert.equal((await get('x'.repeat(43))).status, 401);

  const user = env.tables.app_users[0];
  user.role = 'management';
  assert.equal((await get(token)).body.reason, 'account', 'změna role');
  user.role = 'aro';
  user.password_changed_at = new Date(Date.now() + 1000).toISOString();
  assert.equal((await get(token)).status, 401, 'změna hesla po spárování');
  user.password_changed_at = null;
  user.is_active = false;
  assert.equal((await get(token)).status, 401, 'deaktivovaný účet');
  user.is_active = true;

  env.state.membership = () => false;
  assert.equal((await get(token)).body.reason, 'hospital');
  env.state.membership = () => true;
  env.tables.app_modules[0].is_enabled = false;
  assert.equal((await get(token)).status, 403);
  env.tables.app_modules[0].is_enabled = true;

  env.tables.watch_devices[0].expires_at = new Date(Date.now() - 1).toISOString();
  assert.equal((await get(token)).status, 401, 'konec platnosti');
  env.tables.watch_devices[0].expires_at = new Date(Date.now() + 86_400_000).toISOString();
  assert.equal((await get(token)).status, 200);
});

test('barvy fází jsou z nastavení nemocnice, se kterou jsou hodinky spárované', async () => {
  const env = environment();
  const token = await pair(env);
  const { status, body } = await json(await env.rooms.GET(request('/api/watch/rooms', { token })));
  assert.equal(status, 200);
  const byId = Object.fromEntries(body.rooms.map(room => [room.id, room]));
  assert.equal(byId['room-1'].phase.name, 'Chirurgický výkon');
  assert.equal(byId['room-1'].phase.color, '#FDE047', 'barva z h1, ne #4050B5 ze stejného statusu v h2');
  assert.equal(byId['room-2'].phase.color, '#5EEAD4', 'barva z h1, ne #0B9D94 ze stejného statusu v h2');
  assert.equal(byId['room-2'].nextPhase.color, '#C4B5FD');
  assert.equal(byId['room-1'].nextPhase.color, null, 'neplatnou barvu nenahradí barva jiné nemocnice');
});

test('odpojení: uživatel odpojí jen své hodinky a klíč okamžitě přestane platit', async () => {
  const env = environment();
  const token = await pair(env, 'První');
  env.state.session = { ...env.state.session, sub: 'u2', name: 'Jiný uživatel' };
  const foreignToken = await pair(env, 'Cizí');
  env.state.session = { ...env.state.session, sub: 'u1', name: 'Zkušební lékař' };

  const list = await json(await env.devices.GET(request('/api/watch/devices')));
  assert.deepEqual(list.body.devices.map(device => device.label), ['První']);
  const own = list.body.devices[0].id;
  const foreign = env.tables.watch_devices.find(device => device.label === 'Cizí').id;
  assert.equal((await env.devices.DELETE(request(`/api/watch/devices?id=${foreign}`, { method: 'DELETE' }))).status, 400, 'cizí id není UUID atrapy');
  env.tables.watch_devices.find(device => device.id === foreign).id = '00000000-0000-4000-8000-000000000002';
  env.tables.watch_devices.find(device => device.id === own).id = '00000000-0000-4000-8000-000000000001';
  assert.equal((await env.devices.DELETE(request('/api/watch/devices?id=00000000-0000-4000-8000-000000000002', { method: 'DELETE' }))).status, 404);
  assert.equal((await env.rooms.GET(request('/api/watch/rooms', { token: foreignToken }))).status, 200, 'cizí hodinky zůstaly');

  assert.equal((await env.devices.DELETE(request('/api/watch/devices?id=00000000-0000-4000-8000-000000000001', { method: 'DELETE' }))).status, 200);
  assert.equal((await env.rooms.GET(request('/api/watch/rooms', { token }))).status, 401);

  // Hodinky se odpojí samy.
  assert.equal((await env.device.DELETE(request('/api/watch/device', { method: 'DELETE', token: foreignToken }))).status, 200);
  assert.equal((await env.rooms.GET(request('/api/watch/rooms', { token: foreignToken }))).status, 401);
});

// ── Přechod na další fázi ──

async function advance(env, token, body) {
  return json(await env.advance.POST(request('/api/watch/advance', { method: 'POST', token, body })));
}

test('další fáze: zápis jako ruční přechod, podmíněný revizí, kterou uživatel viděl', async () => {
  const env = environment();
  const token = await pair(env);
  const before = Date.now();
  const result = await advance(env, token, { roomId: 'room-1', fromIndex: 2, stateRevision: 7 });
  assert.equal(result.status, 200, JSON.stringify(result.body));
  const room = env.tables.operating_rooms[0];
  assert.equal(room.current_step_index, 3);
  assert.equal(room.state_revision, 8);
  assert.ok(Date.parse(room.phase_started_at) >= before);
  assert.deepEqual(room.status_history.at(-1), { stepIndex: 3, startedAt: room.phase_started_at, color: 'oranžová' },
    'barva v historii jako u ručního přechodu (accent_color fáze)');
  assert.equal(room.operation_started_at, roomRow().operation_started_at);
  assert.equal(result.body.room.stepIndex, 3);
  assert.equal(result.body.room.stateRevision, 8);
  assert.equal(result.body.room.nextPhase.name, 'Sál připraven');
  const [write] = env.updates.filter(update => update.table === 'operating_rooms');
  assert.deepEqual(Object.keys(write.changes).sort(), ['current_step_index', 'operation_started_at', 'phase_started_at', 'status_history']);

  // Totéž, co by zapsal ruční přechod ze stejného stavu (App.updateRoomStep).
  const manual = transition.buildRoomStepTransition({
    currentStepIndex: 2, operationStartedAt: roomRow().operation_started_at, statusHistory: roomRow().status_history, completedOperations: [],
  }, 3, 'oranžová', room.phase_started_at).payload;
  assert.deepEqual(write.changes, manual);
});

test('další fáze: zastaralý stav, souběžná změna, pauza a zámek nic nezapíší', async () => {
  const env = environment();
  const token = await pair(env);
  const writes = () => env.updates.filter(update => update.table === 'operating_rooms').length;

  const stale = await advance(env, token, { roomId: 'room-1', fromIndex: 2, stateRevision: 6 });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.reason, 'changed');
  assert.equal(stale.body.room.stateRevision, 7, 'hodinky dostanou aktuální stav');
  assert.equal((await advance(env, token, { roomId: 'room-1', fromIndex: 1, stateRevision: 7 })).status, 409);
  assert.equal(writes(), 0);

  // Někdo jiný změní sál mezi čtením a zápisem: podmínka revize zápis zastaví.
  env.onUpdate(({ table, tables }) => { if (table === 'operating_rooms') tables.operating_rooms[0].state_revision = 99; });
  const raced = await advance(env, token, { roomId: 'room-1', fromIndex: 2, stateRevision: 7 });
  assert.equal(raced.status, 409);
  assert.equal(env.tables.operating_rooms[0].current_step_index, 2);
  env.onUpdate(null);
  env.tables.operating_rooms[0].state_revision = 7;

  env.tables.operating_rooms[0].is_paused = true;
  const paused = await advance(env, token, { roomId: 'room-1', fromIndex: 2, stateRevision: 7 });
  assert.deepEqual([paused.status, paused.body.reason], [409, 'paused']);
  env.tables.operating_rooms[0].is_paused = false;
  Object.assign(env.tables.operating_rooms[0], { is_locked: true, current_step_index: 3 });
  const locked = await advance(env, token, { roomId: 'room-1', fromIndex: 3, stateRevision: 7 });
  assert.deepEqual([locked.status, locked.body.reason], [409, 'locked']);
  assert.equal(env.tables.operating_rooms[0].current_step_index, 3);

  assert.equal((await advance(env, token, { roomId: 'foreign', fromIndex: 2, stateRevision: 7 })).status, 404, 'sál jiné nemocnice');
  assert.equal((await advance(env, token, { roomId: 'room-1', fromIndex: '3', stateRevision: 7 })).status, 400);
});

test('další fáze: zahájení výkonu, návrat na začátek a příjezd pacienta mají stejné doplňky jako detail sálu', async () => {
  const env = environment();
  const token = await pair(env);

  // Sál připraven → Příjezd na sál: zahájení výkonu, výchozí předpokládaný konec, nulování pacienta.
  Object.assign(env.tables.operating_rooms[1], { patient_called_at: minutesAgo(5), patient_arrived_at: null, operation_started_at: null, status_history: [] });
  const started = await advance(env, token, { roomId: 'room-2', fromIndex: 0, stateRevision: 3 });
  assert.equal(started.status, 200);
  const room2 = env.tables.operating_rooms[1];
  assert.equal(room2.operation_started_at, room2.phase_started_at);
  assert.equal(room2.estimated_end_time, rooms.defaultEstimatedEndTime(new Date(room2.phase_started_at)));
  assert.equal(room2.patient_called_at, null);

  // Poslední fáze → Sál připraven: archiv výkonu, prázdná historie, smazaný předpokládaný konec.
  Object.assign(env.tables.operating_rooms[0], { current_step_index: 3, estimated_end_time: '2026-12-08T12:00:00.000Z' });
  const reset = await advance(env, token, { roomId: 'room-1', fromIndex: 3, stateRevision: 7 });
  assert.equal(reset.status, 200);
  const room1 = env.tables.operating_rooms[0];
  assert.equal(room1.current_step_index, 0);
  assert.deepEqual(room1.status_history, []);
  assert.equal(room1.operation_started_at, null);
  assert.equal(room1.estimated_end_time, null);
  assert.equal(room1.completed_operations.length, 1);
  assert.equal(room1.completed_operations[0].startedAt, roomRow().operation_started_at);
});
