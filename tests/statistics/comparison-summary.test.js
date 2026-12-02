import { LocalizedFunction } from '../helpers/localized-function.js';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import ts from 'typescript';

const read = name => readFileSync(new URL(`../../${name}`, import.meta.url), 'utf8');
function load(name, imports = {}, globals = {}) {
  const code = ts.transpileModule(read(name), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const module = { exports: {} };
  new LocalizedFunction('require', 'module', 'exports', ...Object.keys(globals), code)(name => {
    assert.ok(name in imports, name); return imports[name];
  }, module, module.exports, ...Object.values(globals));
  return module.exports;
}
const model = load('lib/statistics-comparison-summary.ts');
const ranges = new URLSearchParams({ currentFrom: '2026-11-01', currentTo: '2026-11-02', previousFrom: '2026-10-31', previousTo: '2026-11-01', lastYearFrom: '2025-11-01', lastYearTo: '2025-11-02' });
test('comparison endpoint accepts only bounded finite ranges and validates exact summary shape', () => {
  assert.equal(model.parseComparisonRanges(ranges).length, 3);
  for (const [key, value] of [['currentFrom', 'garbage'], ['currentTo', '2030-01-01'], ['previousFrom', '2027-01-01']]) {
    const invalid = new URLSearchParams(ranges); invalid.set(key, value); assert.equal(model.parseComparisonRanges(invalid), null);
  }
  assert.equal(model.validPeriodSummary({ operations: 2, emergencies: 1, averageOperationMinutes: 60, hasData: true }), true);
  for (const value of [null, {}, { operations: -1 }, { operations: 1, emergencies: 0, averageOperationMinutes: 2.4, hasData: true }]) assert.equal(model.validPeriodSummary(value), false);
});

class ResponseStub {
  constructor(body, options = {}) { this.body = body; this.status = options.status ?? 200; this.headers = options.headers; }
  static json(body, options) { return new ResponseStub(body, options); }
}
function route({ role = 'management', denied = null, module = { is_enabled: true, allowed_roles: ['management'] }, rpcError = false } = {}) {
  const calls = [];
  const admin = {
    from(table) { const query = { table }; const builder = { select() { return builder; }, eq(key, value) { query[key] = value; return builder; }, async maybeSingle() { calls.push(query); return { data: module }; } }; return builder; },
    async rpc(name, args) { calls.push({ name, args }); return { data: { operations: 2, emergencies: 0, averageOperationMinutes: 15, hasData: calls.length < 4 }, error: rpcError ? { message: 'Unavailable' } : null }; },
  };
  const moduleExports = load('app/api/statistics/comparison/route.ts', {
    'next/server': { NextResponse: ResponseStub }, '@/lib/hospital/access': { requireHospitalAccess: async () => denied ?? ({ hospitalId: 'hospital-a', user: { role } }) },
    '@/lib/supabase-server': { getSupabaseAdmin: () => admin }, '@/lib/auth/roles': { isSuperAdminRole: value => value === 'superadmin' },
    '@/lib/statistics-comparison-summary': model,
  });
  return { get: () => moduleExports.GET({ nextUrl: { searchParams: ranges } }), calls };
}
test('server summary authorizes hospital and statistics role before invoking only tenant-scoped RPCs', async () => {
  const allowed = route(); const result = await allowed.get(); assert.equal(result.status, 200);
  assert.equal(result.headers['Cache-Control'], 'private, no-store');
  assert.equal(allowed.calls[0].hospital_id, 'hospital-a'); assert.equal(allowed.calls[0].id, 'statistics');
  assert.equal(allowed.calls.filter(call => call.name).length, 3);
  for (const call of allowed.calls.filter(call => call.name)) assert.equal(call.args.p_hospital_id, 'hospital-a');
  const forbidden = route({ module: { is_enabled: false, allowed_roles: ['management'] } });
  assert.equal((await forbidden.get()).status, 403); assert.equal(forbidden.calls.filter(call => call.name).length, 0);
  const membership = route({ denied: ResponseStub.json({}, { status: 403 }) });
  assert.equal((await membership.get()).status, 403); assert.equal(membership.calls.length, 0);
  const missing = route({ rpcError: true }); assert.equal((await missing.get()).status, 503);
});

const pgBin = process.env.ORM_TEST_PG_BIN;
test('SQL summaries exactly match existing UI cycle aggregation, corrections and tenant isolation', { skip: !pgBin || !existsSync(path.join(pgBin, 'initdb')) }, () => {
  const root = mkdtempSync(path.join(tmpdir(), 'orm-stat-summary-')); const dataDir = path.join(root, 'data');
  // Bez platného LC_ALL se PostgreSQL na macOS nespustí (postmaster became multithreaded).
  const run = (bin, args) => execFileSync(path.join(pgBin, bin), args, { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' }, stdio: ['ignore', 'pipe', 'pipe'] });
  const shared = process.env.ORM_TEST_LOCAL_SERVER === '1';
  const suffix = `${process.pid}_${Date.now()}`;
  const database = `orm_summary_${suffix}`;
  const roles = { anon: `orm_summary_anon_${suffix}`, authenticated: `orm_summary_auth_${suffix}`, service_role: `orm_summary_service_${suffix}` };
  const admin = ['-X', '-A', '-t', '-w', '-v', 'ON_ERROR_STOP=1', '-h', '/tmp', '-p', '5432', '-U', userInfo().username, '-d', 'postgres'];
  const connection = shared ? admin.map((v,i) => admin[i-1] === '-d' ? database : v) : ['-X', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-h', root, '-p', '55489', '-d', 'postgres'];
  const mapped = source => shared ? source.replace(/\b(anon|authenticated|service_role)\b/g, role => roles[role]) : source;
  const sql = source => run('psql', [...connection, '-c', mapped(source)]).trim();
  let databaseCreated = false;
  let started = false;
  try {
    if (shared) { run('psql', [...admin, '-c', `create database ${database}`]); databaseCreated = true; } else {
    run('initdb', ['-D', dataDir, '-A', 'trust', '--no-locale', '-c', 'shared_memory_type=mmap', '-c', 'dynamic_shared_memory_type=mmap']);
    run('pg_ctl', ['-D', dataDir, '-l', path.join(root, 'postgres.log'), '-o', `-F -k ${root} -p 55489 -c listen_addresses=''`, '-w', 'start']); started = true;
    }
    sql('create role anon; create role authenticated; create role service_role; create table public.room_status_history(id text primary key, hospital_id text, operating_room_id text, event_type text, timestamp timestamptz);');
    sql(read('supabase/migrations/20261107211631_statistics_comparison_summary.sql'));
    const events = []; let id = 0;
    const event = (room, kind, minute, hospital = 'a') => events.push({ id: String(++id).padStart(3, '0'), hospital_id: hospital, operating_room_id: room, event_type: kind, timestamp: new Date(Date.UTC(2026, 10, 1, 7) + minute * 60000).toISOString(), step_index: null, metadata: {} });
    event('r1', 'operation_end', 0); event('r1', 'operation_start', 1); event('r1', 'operation_start', 3); // exactly120s duplicate
    event('r1', 'step_change', 10); event('r1', 'operation_completed', 31); event('r1', 'operation_end', 32);
    event('r1', 'operation_start', 40); event('r1', 'operation_start', 43); event('r1', 'operation_end', 63); // replace unfinished
    event('r2', 'operation_start', 5); event('r2', 'operation_end', 15.5); event('r2', 'emergency_on', 20); event('r2', 'operation_start', 25); // incomplete
    event('r3', 'emergency_on', 30); event('r1', 'operation_start', 1, 'b'); event('r1', 'operation_end', 300, 'b');
    event('r4', 'operation_start', 80); events.at(-1).timestamp = '2026-11-01T08:20:00.000200Z';
    event('r4', 'operation_end', 80); events.at(-1).timestamp = '2026-11-01T08:20:00.000800Z';
    sql(`insert into public.room_status_history values ${events.map(e => `('${e.id}','${e.hospital_id}','${e.operating_room_id}','${e.event_type}','${e.timestamp}')`).join(',')}`);
    const dbSource = ts.createSourceFile('db.ts', read('lib/db.ts'), ts.ScriptTarget.Latest, true);
    const build = dbSource.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === 'buildCompletedOperationsFromEvents');
    const hookSource = ts.createSourceFile('hook.ts', read('hooks/useStatisticsData.ts'), ts.ScriptTarget.Latest, true);
    const aggregate = hookSource.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === 'aggregateRoomStatistics');
    const code = ts.transpileModule(`const getStepColor=()=>'';\n${build.getText(dbSource)}\n${aggregate.getText(hookSource)}`, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const exports = {}; new LocalizedFunction('exports', code)(exports);
    const expected = rows => { const ordered = [...rows].sort((a,b) => b.timestamp.localeCompare(a.timestamp) || b.id.localeCompare(a.id)); const v = exports.aggregateRoomStatistics(ordered); return { operations: v.totalOperations, emergencies: v.emergencyCount, averageOperationMinutes: v.averageOperationDuration, hasData: rows.length > 0 }; };
    const summary = hospital => JSON.parse(sql(`select public.statistics_period_summary('${hospital}','2026-11-01','2026-11-02')`));
    assert.deepEqual(summary('a'), expected(events.filter(e => e.hospital_id === 'a')));
    assert.deepEqual(summary('b'), expected(events.filter(e => e.hospital_id === 'b')));
    assert.deepEqual(summary('empty'), expected([]));
    sql("delete from public.room_status_history where id='005'");
    assert.deepEqual(summary('a'), expected(events.filter(e => e.hospital_id === 'a' && e.id !== '005')), 'historical deletes are reflected immediately');
    sql("update public.room_status_history set timestamp='2026-11-01T09:00:00Z' where id='009'");
    const corrected = events.filter(e => e.hospital_id === 'a' && e.id !== '005').map(e => e.id === '009' ? { ...e, timestamp: '2026-11-01T09:00:00Z' } : e);
    assert.deepEqual(summary('a'), expected(corrected));
    assert.equal(sql("select has_function_privilege('anon','public.statistics_period_summary(text,timestamptz,timestamptz)','EXECUTE')"), 'f');
    assert.equal(sql("select has_function_privilege('authenticated','public.statistics_period_summary(text,timestamptz,timestamptz)','EXECUTE')"), 'f');
  } finally {
    if (started) run('pg_ctl', ['-D', dataDir, '-m', 'immediate', '-w', 'stop']);
    if (databaseCreated) run('psql', [...admin, '-c', `drop database ${database} with (force);`]);
    if (databaseCreated) run('psql', [...admin, '-c', Object.values(roles).map(role => `drop role if exists ${role}`).join(';')]);
    rmSync(root, { recursive: true, force: true });
  }
});

function comparisonHook(response, historyResults = [[], [], []]) {
  let fetcher, requestKey, eventListener, onSubscribed; let reads = 0, refreshes = 0; const timers = [];
  const hook = load('hooks/useStatisticsComparison.ts', {
    swr: { __esModule: true, default: (key, callback) => { fetcher = callback; requestKey = key; return { mutate() { refreshes += 1; } }; } },
    react: { useCallback: callback => callback, useEffect() {}, useRef: value => ({ current: value }) },
    '../contexts/RealtimeContext': { useHospitalRealtime(_table, listener, ready) { eventListener = listener; onSubscribed = ready; } },
    '../lib/db': { getDatabaseHospitalId: () => 'hospital-a', fetchStatusHistory: async () => historyResults[reads++] },
    '../contexts/HospitalContext': { useHospital: () => ({ activeHospitalId: 'hospital-a' }) },
    './useStatisticsData': { aggregateRoomStatistics: rows => ({ totalOperations: rows.length, emergencyCount: 0, averageOperationDuration: 0 }) },
  }, { fetch: async () => response, setTimeout: callback => { timers.push(callback); return timers.length; }, clearTimeout() {} });
  hook.useStatisticsComparison('rok');
  return { run: () => fetcher(requestKey), get reads() { return reads; }, event: () => eventListener({ new: { hospital_id: 'hospital-a' } }), ready: () => onSubscribed(), flush: () => { while (timers.length) timers.shift()(); }, get refreshes() { return refreshes; }, key: requestKey };
}
test('client summary avoids history downloads; missing RPC retains exact fallback and authorization failure never bypasses API', async () => {
  const metric = { operations: 3, emergencies: 1, averageOperationMinutes: 12 };
  const success = comparisonHook({ ok: true, json: async () => ({ hospitalId: 'hospital-a', comparison: { current: metric, previous: metric, lastYear: null } }) });
  assert.deepEqual(await success.run(), { current: metric, previous: metric, lastYear: null }); assert.equal(success.reads, 0);
  const olderServer = comparisonHook({ ok: false, status: 503 });
  assert.equal((await olderServer.run()).current.operations, 0); assert.equal(olderServer.reads, 3);
  const forbidden = comparisonHook({ ok: false, status: 403 });
  await assert.rejects(forbidden.run()); assert.equal(forbidden.reads, 0);
  const wrongTenant = comparisonHook({ ok: true, json: async () => ({ hospitalId: 'hospital-b', comparison: { current: metric, previous: metric, lastYear: metric } }) });
  await assert.rejects(wrongTenant.run()); assert.equal(wrongTenant.reads, 0);
  const brokenFallback = comparisonHook({ ok: false, status: 503 }, [[], null, []]);
  await assert.rejects(brokenFallback.run(), /Historii/);
});


test('live summary refreshes coalesce event bursts while legacy fallback never repeatedly downloads history', async () => {
  const metric = { operations: 1, emergencies: 0, averageOperationMinutes: 20 };
  const summary = comparisonHook({ ok: true, json: async () => ({ hospitalId: 'hospital-a', comparison: { current: metric, previous: metric, lastYear: null } }) });
  assert.equal(summary.key[2], 0, 'SWR cache identity includes the access token revision');
  summary.event(); summary.flush(); assert.equal(summary.refreshes, 0);
  await summary.run();
  summary.event(); summary.event(); summary.ready(); summary.flush(); assert.equal(summary.refreshes, 1);
  const fallback = comparisonHook({ ok: false, status: 503 });
  await fallback.run(); fallback.event(); fallback.ready(); fallback.flush();
  assert.equal(fallback.reads, 3); assert.equal(fallback.refreshes, 0);
});
