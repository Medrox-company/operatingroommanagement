import { LocalizedFunction } from '../helpers/localized-function.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import ts from 'typescript';
const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
function load(path, imports = {}) {
  const output = ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  new LocalizedFunction('require', 'exports', output)(name => { assert.ok(Object.hasOwn(imports, name), name); return imports[name]; }, exports);
  return exports;
}
const { DEFAULT_WEEKLY_SCHEDULE } = load('types.ts');
const { evaluateAroOvertime } = load('lib/aro-overtime.ts', { '../types': { DEFAULT_WEEKLY_SCHEDULE } });
const schedule = Object.fromEntries(Object.keys(DEFAULT_WEEKLY_SCHEDULE).map(day => [day, { enabled: true, startHour: 7, startMinute: 0, endHour: 15, endMinute: 30 }]));
const base = { currentStepIndex: 2, weeklySchedule: schedule, estimatedEndTime: '2026-11-06T16:00:00Z' };

test('canonical hospital shift is independent of browser timezone and wall-clock estimates', () => {
  const result = evaluateAroOvertime(base, new Date('2026-11-06T12:00:00Z'));
  assert.equal(result.workingEndTime.toISOString(), '2026-11-06T14:30:00.000Z');
  assert.equal(result.overtimeMinutes, 90);
  assert.equal(evaluateAroOvertime({ ...base, estimatedEndTime: '2026-11-06T14:30:00Z' }, new Date('2026-11-06T12:00:00Z')), null);
  for (const override of [{ isEmergency: true }, { currentStepIndex: 6 }, { estimatedEndTime: null }, { estimatedEndTime: 'invalid' }, { weeklySchedule: { ...schedule, friday: { ...schedule.friday, enabled: false } } }]) {
    assert.equal(evaluateAroOvertime({ ...base, ...override }, new Date('2026-11-06T12:00:00Z')), null);
  }
});

test('the same absolute instant resolves identically in Prague, Toronto and UTC processes', () => {
  const typesOutput = ts.transpileModule(read('types.ts'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const helperOutput = ts.transpileModule(read('lib/aro-overtime.ts'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const script = `const types={};new Function('exports',${JSON.stringify(typesOutput)})(types);const helper={};new Function('require','exports',${JSON.stringify(helperOutput)})(()=>types,helper);console.log(JSON.stringify(helper.evaluateAroOvertime(${JSON.stringify(base)},new Date('2026-11-06T12:00:00Z'))));`;
  const results = ['Europe/Prague', 'America/Toronto', 'UTC'].map(TZ => execFileSync(process.execPath, ['-e', script], { env: { ...process.env, TZ }, encoding: 'utf8' }).trim());
  assert.equal(new Set(results).size, 1);
});

test('summer daylight saving resolves a real hospital working end', () => {
  const result = evaluateAroOvertime({ ...base, estimatedEndTime: '2026-07-06T16:00:00Z' }, new Date('2026-07-06T10:00:00Z'));
  assert.equal(result.workingEndTime.toISOString(), '2026-07-06T13:30:00.000Z');
});

test('overnight shift ends on the next hospital date including DST change', () => {
  const overnight = Object.fromEntries(Object.keys(schedule).map(day => [day, { enabled: true, startHour: 20, startMinute: 0, endHour: 7, endMinute: 0 }]));
  const result = evaluateAroOvertime({ ...base, weeklySchedule: overnight, operationStartedAt: '2026-10-24T19:00:00Z', estimatedEndTime: '2026-10-25T08:00:00Z' }, new Date('2026-10-25T04:00:00Z'));
  assert.equal(result.workingEndTime.toISOString(), '2026-10-25T06:00:00.000Z');
  assert.equal(result.overtimeMinutes, 120);
});

class TestResponse extends Response {
  static json(body, options) { return new TestResponse(JSON.stringify(body), { ...options, headers: { 'Content-Type': 'application/json', ...options?.headers } }); }
}
function harness({ authStatus, csrfStatus, dbError, missing, conflict = false } = {}) {
  const calls = [];
  const now = new Date();
  const until = new Date(now); until.setUTCFullYear(until.getUTCFullYear() + 1);
  const row = { id: 'room-a', hospital_id: 'hospital-a', state_revision: 4, current_step_index: 2, is_emergency: false,
    estimated_end_time: until.toISOString(), weekly_schedule: schedule, aro_overtime_since: null, operation_started_at: now.toISOString() };
  const db = { from: table => {
    assert.equal(table, 'operating_rooms'); const filters = []; let changes;
    const query = {
      select: columns => { calls.push(['select', columns]); return query; },
      eq: (key, value) => { filters.push([key, value]); calls.push(['eq', key, value]); return query; },
      is: (key, value) => { filters.push([key, value]); calls.push(['is', key, value]); return query; },
      update: value => { changes = value; calls.push(['update', value]); return query; },
      maybeSingle: async () => {
        if (dbError) return { data: null, error: new Error('private database error') };
        if (missing || (conflict && changes) || filters.some(([key, value]) => row[key] !== value)) return { data: null, error: null };
        if (changes) Object.assign(row, changes, { state_revision: row.state_revision + 1 });
        return { data: structuredClone(row), error: null };
      },
    }; return query;
  } };
  const route = load('app/api/rooms/aro-overtime/route.ts', {
    'next/server': { NextResponse: TestResponse }, '@/lib/auth/csrf': { assertSameOrigin: () => csrfStatus ? TestResponse.json({}, { status: csrfStatus }) : null },
    '@/lib/hospital/access': { requireHospitalAccess: async () => authStatus ? TestResponse.json({}, { status: authStatus }) : { hospitalId: 'hospital-a' } },
    '@/lib/supabase-server': { getSupabaseAdmin: () => db }, '@/lib/aro-overtime': { evaluateAroOvertime, DEFAULT_ARO_TIMEZONE: 'Europe/Prague' },
  });
  return { calls, row, send: (body = { roomId: 'room-a', hospitalId: 'hospital-a' }) => route.POST({ json: async () => body }) };
}

test('repeated reconciliation writes once and stale clients cannot choose contradictory flags', async () => {
  const app = harness();
  assert.equal((await app.send()).status, 200);
  assert.ok(app.row.aro_overtime_since);
  for (let count = 0; count < 200; count++) {
    assert.equal((await (await app.send()).json()).changed, false);
    assert.equal((await app.send({ roomId: 'room-a', hospitalId: 'hospital-a', inOvertime: false, since: null })).status, 400);
  }
  assert.equal(app.calls.filter(([key]) => key === 'update').length, 1);
  assert.ok(app.calls.some(call => call[0] === 'eq' && call[1] === 'hospital_id' && call[2] === 'hospital-a'));
  assert.ok(app.calls.some(call => call[0] === 'eq' && call[1] === 'state_revision' && call[2] === 4));
  assert.ok(app.calls.some(call => call[0] === 'is' && call[1] === 'aro_overtime_since' && call[2] === null));
  assert.ok(app.calls.filter(([key]) => key === 'select').every(([, columns]) => !columns.includes('*') && !columns.includes('status_history')));
});

test('fresh canonical state clears obsolete flags once without altering clinical fields', async () => {
  const app = harness(); app.row.estimated_end_time = null; app.row.aro_overtime_since = new Date().toISOString();
  const first = await (await app.send()).json(); assert.equal(first.changed, true); assert.equal(first.aroOvertimeSince, null);
  assert.equal((await (await app.send()).json()).changed, false);
  assert.equal(app.calls.filter(([key]) => key === 'update').length, 1);
  assert.deepEqual(Object.keys(app.calls.find(([key]) => key === 'update')[1]).sort(), ['aro_overtime_since', 'updated_at']);
});

test('auth, CSRF, scope, missing rows and concurrent revisions fail closed', async () => {
  for (const [options, expected] of [[{ authStatus: 401 }, 401], [{ csrfStatus: 403 }, 403], [{ missing: true }, 404], [{ dbError: true }, 503], [{ conflict: true }, 409]]) {
    const app = harness(options); const response = await app.send(); assert.equal(response.status, expected);
    if (options.authStatus || options.csrfStatus) assert.equal(app.calls.length, 0);
    assert.equal(app.row.aro_overtime_since, null);
  }
  const app = harness(); assert.equal((await app.send({ roomId: 'room-a', hospitalId: 'other' })).status, 409); assert.equal(app.calls.length, 0);
  app.row.state_revision = null; assert.equal((await app.send()).status, 503); assert.equal(app.calls.filter(([key]) => key === 'update').length, 0);
});
