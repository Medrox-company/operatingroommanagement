import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { LocalizedFunction } from '../helpers/localized-function.js';
function load(path, imports = {}) {
  const exports = {};
  const code = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new LocalizedFunction('exports', 'require', code)(exports, name => {
    assert.ok(Object.hasOwn(imports, name), name); return imports[name];
  });
  return exports;
}
const client = load('../../lib/operativity-planning-client.ts');
const { planningPublishRange, readPlanningPublication, planningPublicationChanges, savePlanningPublication } =
  load('../../lib/operativity-publish.ts', { './operativity-planning-client': client });
const seed = { rooms: [{ id: 'r1' }, { id: 'r2' }], specs: [{ id: 's1' }, { id: 's2' }], _medrox: { years: [2026, 2027] } };
const date = '2026-11-20';
const slots = () => seed.rooms.flatMap(({ id: roomId }) => ['AM', 'PM'].map(dayPart => ({ roomId, date, dayPart, departmentId: roomId === 'r1' ? 's1' : null })));
const row = (slot, allocation_kind = 'SPECIALTY') => ({ operating_room_id: slot.roomId, allocation_date: slot.date, day_part: slot.dayPart, department_id: slot.departmentId, allocation_kind });
const signal = () => new AbortController().signal;

test('publication validates complete room/day coverage, dates, tenant identities and duplicates', () => {
  const data = slots();
  assert.equal(readPlanningPublication(data, seed, date, date).length, 4);
  for (const invalid of [data.slice(1), [...data, data[0]], [data[0], data[0], ...data.slice(2)],
    data.map((s, i) => i ? s : { ...s, roomId: 'foreign' }), data.map(s => ({ ...s, departmentId: 'unknown' })),
    data.map(s => ({ ...s, date: '2026-02-31' })), data.map(s => ({ ...s, dayPart: 'FULL_DAY' }))]) {
    assert.throws(() => readPlanningPublication(invalid, seed, date, date));
  }
  assert.equal(planningPublishRange('2026-02-31', date, [2026]), false);
  assert.equal(planningPublishRange(date, '2028-01-01', [2026, 2027]), false);
});

test('publication leaves unchanged assignments alone and protects existing service/closure', () => {
  const data = readPlanningPublication(slots(), seed, date, date);
  assert.equal(planningPublicationChanges(data, data.map(s => row(s))).length, 0);
  assert.equal(planningPublicationChanges(data, [row(data[2], 'SERVICE')]).length, 2);
  assert.throws(() => planningPublicationChanges(data, [row(data[0], 'CLOSED')]), /konflikt/);
});

test('saving uses the existing bulk API for specialties and verifies the database readback', async () => {
  const calls = [], stored = [];
  const changes = readPlanningPublication(slots(), seed, date, date).filter(s => s.departmentId);
  await savePlanningPublication(changes, date, date, signal(), async (url, options) => {
    calls.push([url, options]);
    if (options.method === 'PATCH') {
      const body = JSON.parse(options.body);
      stored.push(...body.targets.map(slot => row({ ...slot, departmentId: body.departmentId })));
      return Response.json({ success: true });
    }
    return Response.json({ allocations: stored, departments: [], nextOffset: null });
  });
  assert.equal(calls.length, 2);
  assert.equal(calls[0][1].method, 'PATCH');
  assert.equal(JSON.parse(calls[0][1].body).targets.length, 2);
  assert.match(calls[1][0], /from=2026-11-20&to=2026-11-20/);
});

test('clearing one day never clears a different room, date or half', async () => {
  const changes = [{ roomId: 'r2', date, dayPart: 'PM', departmentId: null, allocationKind: null }];
  const calls = [];
  await savePlanningPublication(changes, date, date, signal(), async (_url, options) => {
    if (options.method) { calls.push(JSON.parse(options.body)); return Response.json({ success: true }); }
    return Response.json({ allocations: [], departments: [], nextOffset: null });
  });
  assert.deepEqual(calls, [{ roomId: 'r2', date, dayParts: ['PM'], clear: true, repeat: 'single' }]);
});

test('failed or unverifiable saves never report success and can be retried', async () => {
  const changes = readPlanningPublication(slots(), seed, date, date).filter(s => s.departmentId);
  await assert.rejects(savePlanningPublication(changes, date, date, signal(), async () => Response.json({ error: 'Forbidden' }, { status: 403 })), /Forbidden/);
  await assert.rejects(savePlanningPublication(changes, date, date, signal(), async (_url, options) => options.method
    ? Response.json({ success: true }) : Response.json({ allocations: [], departments: [], nextOffset: null })), /Kontrola uloženého/);
  const controller = new AbortController(); controller.abort();
  await assert.rejects(savePlanningPublication(changes, date, date, controller.signal, async () => { assert.fail('no request after cancellation'); }));
});
