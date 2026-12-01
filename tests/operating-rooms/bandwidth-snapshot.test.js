import { LocalizedFunction } from '../helpers/localized-function.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const compiled = ts.transpileModule(readFileSync(new URL('../../lib/db.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
function database(rows, staff = []) {
  const calls = [];
  let responseBytes = 0;
  const client = { from(table) {
    let columns, ids, start = 0, end = Infinity, hospital;
    const q = {
      select(value) { columns = value; return q; },
      eq(key, value) { assert.equal(key, 'hospital_id'); hospital = value; return q; },
      order() { return q; }, range(a, b) { start = a; end = b; return q; },
      in(key, value) { assert.equal(key, 'id'); ids = value; return q; },
      then(resolve) {
        calls.push({ table, columns, ids, hospital });
        const source = table === 'staff' ? staff : rows;
        let data = source.filter(row => row.hospital_id === hospital && (!ids || ids.includes(row.id))).sort((a,b) => a.id.localeCompare(b.id)).slice(start, end + 1);
        if (!columns.includes('*')) data = data.map(row => Object.fromEntries(columns.split(',').map(key => key.trim()).filter(key => key in row).map(key => [key, row[key]])));
        responseBytes += Buffer.byteLength(JSON.stringify(data));
        return Promise.resolve({ data, error: null }).then(resolve);
      },
    };
    return q;
  } };
  const module = { exports: {} };
  new LocalizedFunction('require', 'module', 'exports', compiled)(name => {
    if (name === './supabase') return { supabase: client, isSupabaseConfigured: true };
    if (name === './logger') return { logger: { warn() {}, error() {} } };
    if (name === '../types') return { RoomStatus: { FREE: 'FREE' } };
    throw new Error(name);
  }, module, module.exports);
  return { read: (...args) => module.exports.fetchOperatingRoomsSnapshot(...args), calls, bytes: () => responseBytes };
}
const row = (id, revision = 1, hospital = 'a') => ({ id, hospital_id: hospital, state_revision: revision,
  name: id, department: 'Surgery', status: 'FREE', sort_order: 0, current_step_index: 0,
  doctor_id: 'doctor', nurse_id: null, status_history: [{ timestamp: '2026-11-07', details: 'x'.repeat(20_000) }],
  completed_operations: [{ id: 'archived', endedAt: '2026-11-06', details: 'y'.repeat(20_000) }],
});

test('unchanged full snapshots avoid every archive transfer and retain exact clinical data', async () => {
  const rows = [row('room-1'), row('room-2')];
  const db = database(rows, [{ id: 'doctor', hospital_id: 'a', name: 'Doctor' }]);
  const first = await db.read('a', true, null);
  const initialBytes = db.bytes(); db.calls.length = 0;
  const next = await db.read('a', true, first.snapshot);
  assert.deepEqual(next.rooms, first.rooms);
  assert.deepEqual(db.calls.map(call => call.columns), ['id, state_revision', 'id, name, role, skill_level, availability, is_external, is_recommended, is_active, sick_leave_days, vacation_days, notes']);
  assert.ok(db.bytes() - initialBytes < initialBytes / 100, 'Synthetic unchanged read should transfer under 1% of the initial full snapshot');
});

test('only changed rooms reload; edits, deletes, staff changes and new rooms reconcile', async () => {
  const rows = [row('one'), row('two')], staff = [{ id: 'doctor', hospital_id: 'a', name: 'Before' }];
  const db = database(rows, staff), first = await db.read('a', true, null);
  rows[0] = { ...rows[0], state_revision: 2, is_locked: true, status_history: [] };
  rows.splice(1, 1, row('three'));
  staff[0].name = 'After'; db.calls.length = 0;
  const next = await db.read('a', true, first.snapshot);
  assert.deepEqual(next.rooms.map(room => room.id), ['one', 'three']);
  assert.equal(next.rooms[0].isLocked, true);
  assert.deepEqual(next.rooms[0].statusHistory, []);
  assert.equal(next.rooms[0].staff.doctor.name, 'After');
  assert.deepEqual(db.calls.filter(call => call.ids).flatMap(call => call.ids).sort(), ['one', 'three']);
  staff.splice(0); const removed = await db.read('a', true, next.snapshot);
  assert.equal(removed.rooms[0].staff.doctor.name, null);
});

test('light-to-detail upgrades keep archives and previously loaded individual room history', async () => {
  const db = database([row('one'), row('two')]);
  const light = await db.read('a', false, null);
  assert.deepEqual(light.rooms[0].statusHistory, []);
  assert.equal(light.rooms[0].completedOperations.length, 1);
  db.calls.length = 0;
  const detail = await db.read('a', false, light.snapshot, undefined, new Set(['one']));
  assert.deepEqual(db.calls.filter(call => call.ids).map(call => call.ids), [['one']]);
  assert.equal(detail.rooms[0].statusHistory.length, 1);
  const retained = await db.read('a', false, detail.snapshot);
  assert.deepEqual(retained.rooms, detail.rooms);
  const full = await db.read('a', true, retained.snapshot);
  assert.equal(full.rooms[1].statusHistory.length, 1);
});

test('unknown revisions always reload and caches cannot cross hospitals', async () => {
  const rows = [row('same', undefined), row('same', 1, 'b')];
  delete rows[0].state_revision;
  const db = database(rows), first = await db.read('a', true, null);
  db.calls.length = 0;
  await db.read('a', true, first.snapshot);
  assert.equal(db.calls.filter(call => call.ids).length, 1);
  const foreign = await db.read('b', true, first.snapshot);
  assert.equal(foreign.snapshot.rows[0].hospital_id, 'b');
});

test('complete paginated room lists retain rooms beyond API row caps; empty is authoritative', async () => {
  const rows = Array.from({ length: 1001 }, (_, i) => ({ ...row(`r${String(i).padStart(4, '0')}`), status_history: [], completed_operations: [] }));
  const db = database(rows), first = await db.read('a', true, null);
  assert.equal(first.rooms.length, 1001);
  rows.length = 0;
  const next = await db.read('a', true, first.snapshot);
  assert.deepEqual(next.rooms, []);
  assert.deepEqual(next.snapshot.rows, []);
});
