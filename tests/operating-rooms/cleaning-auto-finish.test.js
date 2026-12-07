import { LocalizedFunction } from '../helpers/localized-function.js';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import ts from 'typescript';

// Automatické ukončení úklidu: skutečné moduly přeložené TypeScriptem, databáze
// je atrapa dotazovacího rozhraní Supabase. Atrapa vyhodnocuje podmínky zápisu
// a stejně jako spouštěče v databázi zvyšuje revizi sálu a zapisuje událost
// změny fáze. Žádná síť, žádná klinická data.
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
const phaseVisual = load('lib/mobile-room-phase-visual.ts');
const cleaning = load('lib/cleaning-auto-finish.ts', { './mobile-room-phase-visual': phaseVisual });
const transition = load('lib/room-step-transition.ts');
const server = load('lib/cleaning-auto-finish-server.ts', { './cleaning-auto-finish': cleaning, './room-step-transition': transition });

const NOW = Date.parse('2026-12-07T10:00:00.000Z');
const at = ms => new Date(ms).toISOString();
const ago = (minutes, seconds = 0) => at(NOW - minutes * 60_000 - seconds * 1000);
const LIMIT_MS = 30 * 60_000 + 10_000;

// Nemocnice A: úklid je poslední fáze → návrat na „Sál připraven".
// Nemocnice B: po úklidu následuje „Sál připraven (po úklidu)".
const statusRows = [
  { id: 'a-ready', hospital_id: 'a', name: 'Sál připraven', sort_order: 0, accent_color: '#10B981', is_active: true, is_special: false },
  { id: 'a-arrival', hospital_id: 'a', name: 'Příjezd na sál', sort_order: 1, accent_color: '#C4B5FD', is_active: true, is_special: false },
  { id: 'a-surgery', hospital_id: 'a', name: 'Chirurgický výkon', sort_order: 2, accent_color: '#EF4444', is_active: true, is_special: false },
  { id: 'a-cleaning', hospital_id: 'a', name: 'Úklid sálu', sort_order: 3, accent_color: '#F97316', is_active: true, is_special: false },
  { id: 'a-hygiene', hospital_id: 'a', name: 'Hygienický režim', sort_order: 4, accent_color: '#F87171', is_active: true, is_special: true },
  { id: 'a-off', hospital_id: 'a', name: 'Úklid navíc', sort_order: 5, accent_color: '#000000', is_active: false, is_special: false },
  { id: 'b-ready', hospital_id: 'b', name: 'Sál připraven', sort_order: 1, accent_color: '#5EEAD4', is_active: true, is_special: false },
  { id: 'b-surgery', hospital_id: 'b', name: 'Chirurgický výkon', sort_order: 2, accent_color: '#FDE047', is_active: true, is_special: false },
  { id: 'b-cleaning', hospital_id: 'b', name: 'Úklid sálu', sort_order: 3, accent_color: '#FDBA74', is_active: true, is_special: false },
  { id: 'b-after', hospital_id: 'b', name: 'Sál připraven (po úklidu)', sort_order: 4, accent_color: '#14B8A6', is_active: true, is_special: false },
];
const workflow = hospital => statusRows.filter(row => row.hospital_id === hospital && row.is_active && !row.is_special)
  .map(row => ({ ...row, title: row.name, color: row.accent_color }));

function roomRow(overrides = {}) {
  return {
    id: 'room-a', hospital_id: 'a', name: 'Sál A', state_revision: 7, current_step_index: 3,
    phase_started_at: ago(31), is_paused: false, is_locked: false, operation_started_at: ago(120),
    status_history: [
      { stepIndex: 1, startedAt: ago(120), color: '#C4B5FD' },
      { stepIndex: 2, startedAt: ago(100), color: '#EF4444' },
      { stepIndex: 3, startedAt: ago(31), color: '#F97316' },
    ],
    completed_operations: [{ startedAt: '2026-12-07T06:00:00.000Z', endedAt: '2026-12-07T07:10:00.000Z', statusHistory: [] }],
    patient_called_at: null, patient_arrived_at: null, estimated_end_time: '2026-12-07T10:30:00.000Z',
    ...overrides,
  };
}

function fakeDatabase({ rooms, settings = [], settingsError = null, beforeUpdate } = {}) {
  const tables = { operating_rooms: rooms, workflow_statuses: statusRows, app_settings: settings };
  const updates = [];
  const history = [];
  // Spouštěče operating_rooms: revize při každé změně, historie a oznámení při změně fáze.
  const apply = (row, changes) => {
    const previous = row.current_step_index;
    Object.assign(row, structuredClone(changes));
    row.state_revision += 1;
    if (row.current_step_index !== previous) {
      history.push({ roomId: row.id, event: 'step_change', from: previous, to: row.current_step_index, at: row.phase_started_at, revision: row.state_revision });
    }
  };
  const from = table => {
    const filters = [];
    let columns = '*';
    let changes = null;
    let window = null;
    const matches = row => filters.every(filter => filter(row));
    const pick = row => columns === '*' ? structuredClone(row)
      : Object.fromEntries(columns.split(',').map(column => [column.trim(), structuredClone(row[column.trim()])]));
    const run = async () => {
      if (table === 'app_settings' && settingsError) return { data: null, error: settingsError };
      if (changes) {
        updates.push({ table, changes: structuredClone(changes) });
        await beforeUpdate?.({ tables, apply, changes });
        const targets = tables[table].filter(matches);
        for (const row of targets) apply(row, changes);
        return { data: targets.map(pick), error: null };
      }
      let rows = tables[table].filter(matches);
      if (window) rows = rows.slice(window[0], window[1] + 1);
      return { data: rows.map(pick), error: null };
    };
    const query = {
      select: value => { columns = value; return query; },
      gt: (key, value) => { filters.push(row => row[key] > value); return query; },
      eq: (key, value) => { filters.push(row => row[key] === value); return query; },
      in: (key, values) => { filters.push(row => values.includes(row[key])); return query; },
      order: () => query,
      range: (first, last) => { window = [first, last]; return query; },
      update: value => { changes = value; return query; },
      maybeSingle: async () => {
        const result = await run();
        return result.error ? result : { data: result.data[0] ?? null, error: null };
      },
      then: (resolve, reject) => run().then(resolve, reject),
    };
    return query;
  };
  return { db: { from }, updates, history };
}

const finish = (db, options = {}) => server.finishOverdueCleaning(db, { now: () => new Date(options.nowMs ?? NOW), hospitalId: options.hospitalId });

// Ruční odkliknutí: skutečný App.updateRoomStep vytažený ze zdrojového kódu.
const app = ts.createSourceFile('App.tsx', read('App.tsx'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
function appCallback(name) {
  let expression;
  (function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(app) === name) expression = node.initializer.arguments[0].getText(app);
    ts.forEachChild(node, visit);
  })(app);
  assert.ok(expression, name);
  return expression;
}
function manualStep(clientRoom, newIndex, color) {
  const writes = [];
  class FixedDate extends Date {
    constructor(...args) { super(...(args.length ? args : [NOW])); }
    static now() { return NOW; }
  }
  const dependencies = {
    markRoomLocallyUpdated: () => {}, roomsRef: { current: [clientRoom] }, setRooms: () => {},
    buildRoomStepTransition: transition.buildRoomStepTransition, Date: FixedDate,
    updateOperatingRoom: (id, payload) => { writes.push([id, structuredClone(payload)]); return Promise.resolve(true); },
  };
  const output = ts.transpileModule(`module.exports = ${appCallback('updateRoomStep')}`, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  new LocalizedFunction('module', 'exports', ...Object.keys(dependencies), output)(module, module.exports, ...Object.values(dependencies));
  module.exports('room-a', newIndex, color);
  return writes;
}
const clientRoomFrom = row => ({
  id: row.id, currentStepIndex: row.current_step_index, operationStartedAt: row.operation_started_at,
  statusHistory: structuredClone(row.status_history), completedOperations: structuredClone(row.completed_operations),
});

test('úklid se pozná podle názvu fáze; připravený sál po úklidu úklidem není', () => {
  for (const name of ['Úklid sálu', 'Úklid', 'ÚKLID SÁLU', 'Zahájení úklidu', 'Cleaning']) {
    assert.equal(cleaning.isCleaningWorkflowStatus({ name }), true, name);
  }
  for (const name of ['Sál připraven (po úklidu)', 'Sál připraven po úklidu', 'Chirurgický výkon', 'Příjezd na sál', '']) {
    assert.equal(cleaning.isCleaningWorkflowStatus({ name }), false, name);
  }
  assert.equal(cleaning.isCleaningWorkflowStatus(null), false);
});

test('pravidlo: přechod až po limitu + 10 s, nikdy před ním', () => {
  const statuses = workflow('a');
  const room = startedAgoMs => ({ currentStepIndex: 3, phaseStartedAt: at(NOW - startedAgoMs) });
  assert.equal(cleaning.planCleaningAutoFinish(room(30 * 60_000), statuses, 30, NOW), null, '30:00 je ještě v limitu');
  assert.equal(cleaning.planCleaningAutoFinish(room(LIMIT_MS - 1), statuses, 30, NOW), null);
  assert.deepEqual(cleaning.planCleaningAutoFinish(room(LIMIT_MS), statuses, 30, NOW),
    { fromIndex: 3, toIndex: 0, color: '#10B981', startedAtMs: NOW - LIMIT_MS, dueAtMs: NOW });
  // Úklid uprostřed cyklu pokračuje následující fází a její barvou.
  const plan = cleaning.planCleaningAutoFinish({ currentStepIndex: 2, phaseStartedAt: ago(31) }, workflow('b'), 30, NOW);
  assert.deepEqual([plan.fromIndex, plan.toIndex, plan.color], [2, 3, '#14B8A6']);
});

test('pravidlo: limit nemocnice platí, nesmyslná hodnota vrací výchozích 30 minut', () => {
  const statuses = workflow('a');
  const room = { currentStepIndex: 3, phaseStartedAt: ago(31) };
  assert.equal(cleaning.planCleaningAutoFinish(room, statuses, 45, NOW), null);
  assert.ok(cleaning.planCleaningAutoFinish({ ...room, phaseStartedAt: ago(45, 10) }, statuses, 45, NOW));
  for (const value of [0, -5, 241, 12.5, null, undefined, '', 'abc']) assert.equal(cleaning.cleaningAutoFinishMinutes(value), 30, String(value));
  assert.equal(cleaning.cleaningAutoFinishMinutes('20'), 20);
});

test('pravidlo: stejná omezení jako ruční odkliknutí v detailu sálu', () => {
  const statuses = workflow('a');
  const base = { currentStepIndex: 3, phaseStartedAt: ago(40) };
  assert.equal(cleaning.planCleaningAutoFinish({ ...base, isPaused: true }, statuses, 30, NOW), null, 'pauza blokuje přechod');
  assert.equal(cleaning.planCleaningAutoFinish({ ...base, isLocked: true }, statuses, 30, NOW), null, 'zamčený sál nezačne znovu');
  assert.ok(cleaning.planCleaningAutoFinish({ currentStepIndex: 2, phaseStartedAt: ago(40), isLocked: true }, workflow('b'), 30, NOW),
    'zamčený sál smí pokračovat dopředu');
  assert.equal(cleaning.planCleaningAutoFinish({ ...base, currentStepIndex: 2 }, statuses, 30, NOW), null, 'výkon není úklid');
  assert.equal(cleaning.planCleaningAutoFinish({ ...base, currentStepIndex: 9 }, statuses, 30, NOW), null, 'index mimo konfiguraci');
  assert.equal(cleaning.planCleaningAutoFinish({ currentStepIndex: 0, phaseStartedAt: ago(40) }, [{ name: 'Úklid' }, { name: 'Příjezd na sál' }], 30, NOW),
    null, 'automatika nikdy nezahájí výkon');
  assert.equal(cleaning.planCleaningAutoFinish({ currentStepIndex: 3, phaseStartedAt: null }, statuses, 30, NOW), null);
  assert.ok(cleaning.planCleaningAutoFinish({ currentStepIndex: 3, phaseStartedAt: null, statusHistory: [{ stepIndex: 3, startedAt: ago(40) }] }, statuses, 30, NOW),
    'bez sloupce platí začátek z historie fáze');
});

test('server ukončí úklid po 30 minutách stejně, jako by ho personál odklikl', async () => {
  const row = roomRow({ phase_started_at: at(NOW - LIMIT_MS) });
  const before = structuredClone(row);
  const { db, updates, history } = fakeDatabase({ rooms: [row] });
  const result = await finish(db);

  assert.deepEqual(result.finished, [{ hospitalId: 'a', roomId: 'room-a', fromIndex: 3, toIndex: 0, stateRevision: 8 }]);
  assert.deepEqual(result.failedRoomIds, []);
  assert.equal(updates.length, 1);
  // Ruční cesta: App.updateRoomStep (zápis fáze) + RoomDetail.changeStep
  // (smazání předpokládaného konce při návratu z poslední fáze).
  const manual = manualStep(clientRoomFrom(before), 0, '#10B981');
  assert.equal(manual.length, 1);
  assert.deepEqual(updates[0].changes, { ...manual[0][1], estimated_end_time: null });
  assert.deepEqual(updates[0].changes, {
    current_step_index: 0, phase_started_at: at(NOW), operation_started_at: null, status_history: [],
    completed_operations: [...before.completed_operations,
      { startedAt: before.operation_started_at, endedAt: at(NOW), statusHistory: before.status_history }],
    estimated_end_time: null,
  });
  assert.deepEqual(history, [{ roomId: 'room-a', event: 'step_change', from: 3, to: 0, at: at(NOW), revision: 8 }]);
});

test('úklid uprostřed cyklu: stejný zápis jako ruční přechod, archiv výkonů zůstane netknutý', async () => {
  const row = roomRow({ id: 'room-a', hospital_id: 'b', current_step_index: 2,
    status_history: [{ stepIndex: 1, startedAt: ago(90), color: '#FDE047' }, { stepIndex: 2, startedAt: ago(35), color: '#FDBA74' }],
    phase_started_at: ago(35) });
  const before = structuredClone(row);
  const { db, updates } = fakeDatabase({ rooms: [row] });
  const result = await finish(db);
  assert.equal(result.finished.length, 1);
  const manual = manualStep(clientRoomFrom(before), 3, '#14B8A6');
  assert.deepEqual(updates.map(update => update.changes), manual.map(([, payload]) => payload));
  assert.equal('completed_operations' in updates[0].changes, false);
  assert.equal(updates[0].changes.operation_started_at, before.operation_started_at);
  assert.deepEqual(row.completed_operations, before.completed_operations);
});

test('před limitem se nic nezapíše', async () => {
  const row = roomRow({ phase_started_at: at(NOW - LIMIT_MS + 1) });
  const before = structuredClone(row);
  const { db, updates, history } = fakeDatabase({ rooms: [row] });
  const result = await finish(db);
  assert.deepEqual(result.finished, []);
  assert.deepEqual(updates, []);
  assert.deepEqual(history, []);
  assert.deepEqual(row, before);
});

test('žádné dvojí ukončení: opakované i souběžné spuštění zapíše jediný přechod', async () => {
  const sequential = fakeDatabase({ rooms: [roomRow()] });
  assert.equal((await finish(sequential.db)).finished.length, 1);
  assert.equal((await finish(sequential.db, { nowMs: NOW + 60_000 })).finished.length, 0);
  assert.equal(sequential.history.length, 1);

  // Plánovač a otevřený klient současně: oba přečtou stejnou revizi, zapisovat
  // začnou až po sobě. Uspěje jen první podmíněný zápis.
  let arrivals = 0;
  let release;
  const bothArrived = new Promise(resolve => { release = resolve; });
  const concurrent = fakeDatabase({
    rooms: [roomRow()],
    beforeUpdate: async () => { arrivals += 1; if (arrivals === 2) release(); await bothArrived; },
  });
  const results = await Promise.all([finish(concurrent.db), finish(concurrent.db, { hospitalId: 'a' })]);
  assert.equal(arrivals, 2);
  assert.equal(results.flatMap(result => result.finished).length, 1);
  assert.deepEqual(results.flatMap(result => result.failedRoomIds), []);
  assert.equal(concurrent.history.length, 1);
  assert.equal(concurrent.history[0].to, 0);
});

test('úklid ukončený člověkem mezi čtením a zápisem automatika podruhé neukončí', async () => {
  const row = roomRow();
  const humanAt = at(NOW - 5_000);
  const { db, history } = fakeDatabase({
    rooms: [row],
    beforeUpdate: async ({ apply }) => {
      // Personál odklikl úklid těsně před zápisem automatiky.
      const [[, payload]] = manualStep(clientRoomFrom(row), 0, '#10B981');
      apply(row, { ...payload, phase_started_at: humanAt, estimated_end_time: null });
    },
  });
  const result = await finish(db);
  assert.deepEqual(result.finished, []);
  assert.deepEqual(result.failedRoomIds, []);
  assert.equal(history.length, 1, 'jen ruční přechod');
  assert.equal(row.current_step_index, 0);
  assert.equal(row.phase_started_at, humanAt);
  assert.equal(row.state_revision, 8);
});

test('limit z nastavení nemocnice; bez sloupce platí 30 minut, jiná chyba nezapíše nic', async () => {
  const configured = { id: 'a-global', hospital_id: 'a', threshold_cleaning_warning_minutes: 45 };
  const waiting = fakeDatabase({ rooms: [roomRow({ phase_started_at: ago(40) })], settings: [configured] });
  assert.deepEqual((await finish(waiting.db)).finished, []);
  const due = fakeDatabase({ rooms: [roomRow({ phase_started_at: ago(45, 10) })], settings: [configured] });
  assert.equal((await finish(due.db)).finished.length, 1);

  const missingColumn = fakeDatabase({ rooms: [roomRow()], settingsError: { code: '42703', message: 'column app_settings.threshold_cleaning_warning_minutes does not exist' } });
  assert.equal((await finish(missingColumn.db)).finished.length, 1);

  const outage = fakeDatabase({ rooms: [roomRow()], settingsError: { code: '08006', message: 'connection failure' } });
  await assert.rejects(finish(outage.db));
  assert.deepEqual(outage.updates, []);
});

test('pauza, zámek na konci cyklu a připravený sál po úklidu zůstanou beze změny', async () => {
  const rooms = [
    roomRow({ id: 'paused', is_paused: true }),
    roomRow({ id: 'locked', is_locked: true }),
    roomRow({ id: 'ready-after', hospital_id: 'b', current_step_index: 3, phase_started_at: ago(120) }),
    roomRow({ id: 'surgery', current_step_index: 2, phase_started_at: ago(240) }),
  ];
  const { db, updates } = fakeDatabase({ rooms });
  const result = await finish(db);
  assert.equal(result.checkedRooms, 4);
  assert.deepEqual(result.finished, []);
  assert.deepEqual(updates, []);
});

test('pobídka z klienta ukončí úklid jen v nemocnici přihlášeného uživatele', async () => {
  const rooms = [roomRow({ id: 'room-a' }), roomRow({ id: 'room-b', hospital_id: 'b', current_step_index: 2, phase_started_at: ago(50) })];
  const { db } = fakeDatabase({ rooms });
  const result = await finish(db, { hospitalId: 'b' });
  assert.deepEqual(result.finished.map(entry => entry.roomId), ['room-b']);
  assert.equal(rooms[0].current_step_index, 3);
});

test('doplňky ručního přechodu: konec cyklu maže předpokládaný konec, příjezd nuluje pacienta', () => {
  const followUps = transition.stepTransitionFollowUps;
  assert.deepEqual(followUps({ fromIndex: 3, toIndex: 0, stepCount: 4, toStepName: 'Sál připraven', patientCalledAt: null, patientArrivedAt: null }),
    { setDefaultEndTime: false, clearEstimatedEndTime: true, resetPatientStatus: false });
  assert.deepEqual(followUps({ fromIndex: 2, toIndex: 3, stepCount: 5, toStepName: 'Příjezd na sál', patientCalledAt: ago(5), patientArrivedAt: null }),
    { setDefaultEndTime: false, clearEstimatedEndTime: false, resetPatientStatus: true });
  assert.deepEqual(followUps({ fromIndex: 0, toIndex: 1, stepCount: 5, toStepName: 'Příjezd na sál', patientCalledAt: null, patientArrivedAt: null }),
    { setDefaultEndTime: true, clearEstimatedEndTime: false, resetPatientStatus: false });
});

test('pobídka klienta: jeden požadavek najednou, nejvýš jednou za interval, chyba se nešíří', async () => {
  let clock = 0;
  let calls = 0;
  let fail = true;
  let finishSend;
  const nudge = cleaning.createCleaningAutoFinishNudger(() => {
    calls += 1;
    return new Promise((resolve, reject) => { finishSend = () => (fail ? reject(new Error('503')) : resolve()); });
  }, () => clock, 30_000);
  const first = nudge();
  await nudge();
  assert.equal(calls, 1, 'souběžná pobídka se nespustí');
  finishSend();
  await first;
  clock = 29_999; await nudge();
  assert.equal(calls, 1);
  clock = 30_000; fail = false; const second = nudge(); finishSend(); await second;
  assert.equal(calls, 2);
});

class TestResponse extends Response {
  static json(body, options) { return new TestResponse(JSON.stringify(body), { ...options, headers: { 'Content-Type': 'application/json', ...options?.headers } }); }
}
function routeHarness({ authStatus, csrfStatus, outcome } = {}) {
  const calls = [];
  const db = { marker: 'admin' };
  const route = load('app/api/rooms/cleaning-auto-finish/route.ts', {
    'node:crypto': require('node:crypto'),
    'next/server': { NextResponse: TestResponse },
    '@/lib/auth/csrf': { assertSameOrigin: () => csrfStatus ? TestResponse.json({}, { status: csrfStatus }) : null },
    '@/lib/hospital/access': { requireHospitalAccess: async () => authStatus ? TestResponse.json({}, { status: authStatus }) : { hospitalId: 'a' } },
    '@/lib/supabase-server': { getSupabaseAdmin: () => db },
    '@/lib/cleaning-auto-finish-server': {
      finishOverdueCleaning: async (client, options) => {
        assert.equal(client, db);
        calls.push(options ?? {});
        if (outcome instanceof Error) throw outcome;
        return outcome ?? { checkedRooms: 2, finished: [{ hospitalId: 'a', roomId: 'room-a', fromIndex: 3, toIndex: 0, stateRevision: 8 }], failedRoomIds: [] };
      },
    },
  });
  return { calls, route };
}

test('plánovač: bez správného tajemství nic nespustí, se správným zpracuje všechny nemocnice', async t => {
  const secret = 's'.repeat(48);
  const previous = process.env.PUSH_DISPATCH_SECRET;
  t.after(() => { if (previous === undefined) delete process.env.PUSH_DISPATCH_SECRET; else process.env.PUSH_DISPATCH_SECRET = previous; });
  const get = (harness, authorization) => harness.route.GET({ headers: new Headers(authorization ? { authorization } : {}) });

  process.env.PUSH_DISPATCH_SECRET = secret;
  const harness = routeHarness();
  for (const header of [undefined, 'Bearer wrong', `Bearer ${secret}x`, secret.slice(1)]) {
    assert.equal((await get(harness, header)).status, 401, String(header));
  }
  assert.deepEqual(harness.calls, []);
  const ok = await get(harness, `Bearer ${secret}`);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await ok.json(), { checkedRooms: 2, finished: [{ hospitalId: 'a', roomId: 'room-a', fromIndex: 3, toIndex: 0 }], failed: 0 });
  assert.deepEqual(harness.calls, [{}], 'plánovač neomezuje nemocnici');

  process.env.PUSH_DISPATCH_SECRET = 'short';
  assert.equal((await get(routeHarness(), 'Bearer short')).status, 401, 'krátké tajemství se nepřijme');
  process.env.PUSH_DISPATCH_SECRET = secret;
  assert.equal((await get(routeHarness({ outcome: { checkedRooms: 1, finished: [], failedRoomIds: ['room-a'] } }), `Bearer ${secret}`)).status, 503);
  assert.equal((await get(routeHarness({ outcome: new Error('private') }), `Bearer ${secret}`)).status, 503);
});

test('pobídka z aplikace: přihlášení, původ, tvar požadavku a nemocnice', async () => {
  const post = (harness, body) => harness.route.POST({ json: async () => { if (body instanceof Error) throw body; return body; } });
  assert.equal((await post(routeHarness({ authStatus: 401 }), { hospitalId: 'a' })).status, 401);
  assert.equal((await post(routeHarness({ csrfStatus: 403 }), { hospitalId: 'a' })).status, 403);
  for (const body of [null, [], {}, { hospitalId: 5 }, { hospitalId: 'a', roomId: 'room-a' }, new Error('bad json')]) {
    const harness = routeHarness();
    assert.equal((await post(harness, body)).status, 400, JSON.stringify(body));
    assert.deepEqual(harness.calls, []);
  }
  const switched = routeHarness();
  assert.equal((await post(switched, { hospitalId: 'b' })).status, 409);
  assert.deepEqual(switched.calls, []);

  const harness = routeHarness();
  const response = await post(harness, { hospitalId: 'a' });
  assert.equal(response.status, 200);
  assert.deepEqual(harness.calls, [{ hospitalId: 'a' }]);
  assert.deepEqual((await response.json()).finished, [{ roomId: 'room-a', fromIndex: 3, toIndex: 0, stateRevision: 8 }]);
});

test('aplikace úklid sama nezapisuje: jen pobídne server, ruční přechod sdílí výpočet zápisu', () => {
  const source = read('App.tsx');
  const effect = source.slice(source.indexOf('// ── Automatické ukončení úklidu ──'), source.indexOf('const toggleEmergency'));
  assert.match(effect, /fetch\('\/api\/rooms\/cleaning-auto-finish', \{\s+method: 'POST'/);
  assert.match(effect, /planCleaningAutoFinish\(room, statuses, cleaningLimitMinutes, now\)/);
  assert.doesNotMatch(effect, /updateRoomStep\(|updateOperatingRoom\(|sessionStartedMs|includes\('uklid'\)/);
  assert.match(appCallback('updateRoomStep'), /buildRoomStepTransition\(currentRoom, newStepIndex, stepColor, new Date\(\)\.toISOString\(\)\)/);
  assert.doesNotMatch(read('lib/db.ts'), /advanceRoomStepIfUnchanged/);

  const detail = read('components/RoomDetail.tsx');
  assert.match(detail, /const isCleaningStatus = isCleaningWorkflowStatus\(currentStep\);/);
  assert.match(detail, /const followUps = stepTransitionFollowUps\(\{/);
  assert.doesNotMatch(detail, /includes\('uklid'\)|includes\('prijezd na sal'\)/);
});

test('plánovač v databázi volá tuto cestu každou minutu s tajemstvím z Vault', () => {
  const sql = read('scripts/25-cleaning-auto-finish-scheduler.sql');
  assert.ok(existsSync(new URL('../../app/api/rooms/cleaning-auto-finish/route.ts', import.meta.url)));
  assert.match(sql, /url := 'https:\/\/www\.operatingroom\.eu\/api\/rooms\/cleaning-auto-finish'/);
  assert.match(sql, /cron\.schedule\(\s*'medrox-cleaning-auto-finish',\s*'\* \* \* \* \*'/);
  assert.match(sql, /FROM vault\.decrypted_secrets WHERE name = 'ios_push_dispatch_secret'/);
  assert.match(sql, /REVOKE ALL ON FUNCTION cleaning_private\.auto_finish_tick\(\) FROM PUBLIC, anon, authenticated, service_role;/);
  assert.match(sql, /^BEGIN;$/m);
  assert.match(sql, /^COMMIT;$/m);
  assert.doesNotMatch(sql, /Bearer [A-Za-z0-9]{16,}/, 'tajemství nepatří do skriptu');
});
