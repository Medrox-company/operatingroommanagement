import { LocalizedFunction } from '../helpers/localized-function.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const source = readFileSync(new URL('../../lib/room-live-transport.ts', import.meta.url), 'utf8');
const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const exports = {};
new LocalizedFunction('exports', output)(exports);
const { resolveRoomLiveTable, normalizeRoomLiveRecord } = exports;

test('capability probe is tenant filtered and fails safely to the original stream', async () => {
  const calls = [];
  const client = { from(table) { calls.push(table); return {
    select(columns) { calls.push(columns); return this; },
    eq(column, value) { calls.push([column, value]); return this; },
    async limit(value) { calls.push(value); return { error: null, data: [] }; },
  }; } };
  assert.equal(await resolveRoomLiveTable(client, 'hospital-a'), 'operating_room_live_state');
  assert.deepEqual(calls, ['operating_room_live_state', 'id', ['hospital_id', 'hospital-a'], 1]);
  assert.equal(await resolveRoomLiveTable({ from() { throw new Error('Offline'); } }, 'a'), 'operating_rooms');
  client.from = () => ({ select() { return this; }, eq() { return this; }, limit: async () => ({ error: { code: '42P01' } }) });
  assert.equal(await resolveRoomLiveTable(client, 'a'), 'operating_rooms');
});

test('slim clinical events retain identity, active phase history and archive invalidation', () => {
  const identity = { id: 'room-a', hospital_id: 'a', state_revision: 10 };
  const normalized = normalizeRoomLiveRecord({ ...identity, archive_changed: true, live_state: {
    id: 'spoof', hospital_id: 'b', state_revision: 0, current_step_index: 2,
    status_history: [{ stepIndex: 2, startedAt: '2026-11-07T10:00:00Z' }],
    completed_operations: [{ shouldNotBeTransmitted: true }], is_enhanced_hygiene: true,
  } }, 'operating_room_live_state');
  assert.deepEqual(normalized, { ...identity, current_step_index: 2,
    status_history: [{ stepIndex: 2, startedAt: '2026-11-07T10:00:00Z' }],
    is_enhanced_hygiene: true, __archive_changed: true });
  assert.equal(Object.hasOwn(normalized, 'completed_operations'), false);
  assert.deepEqual(normalizeRoomLiveRecord(identity, 'operating_room_live_state'), identity);
  const legacy = { ...identity, completed_operations: [{ oldClient: true }] };
  assert.equal(normalizeRoomLiveRecord(legacy, 'operating_rooms'), legacy);
  assert.equal(normalizeRoomLiveRecord(null, 'operating_room_live_state'), null);
});
