import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import { LocalizedFunction } from '../helpers/localized-function.js';

function load(name, imports = {}) {
  const source = readFileSync(new URL(`../../lib/${name}.ts`, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  new LocalizedFunction('exports', 'require', compiled)(exports, key => {
    assert.ok(key in imports, key);
    return imports[key];
  });
  return exports;
}

const { roomDayCycles } = load('flow-room-day', { './mobile-phase-breakdown': load('mobile-phase-breakdown') });
const midnight = new Date(2026, 10, 29).getTime();
const at = minutes => midnight + minutes * 60_000;
const iso = minutes => new Date(at(minutes)).toISOString();
const phase = (minutes, stepIndex, stepName) => ({ startedAt: iso(minutes), stepIndex, stepName });
const cycle = (from, to, statusHistory = []) => ({ startedAt: iso(from), endedAt: iso(to), statusHistory });
const statuses = [{ name: 'Připraveno' }, { name: 'Příjezd' }, { name: 'Výkon' }];

test('daily room detail retains exact overnight cycle boundaries and counts only minutes after midnight', () => {
  const overnight = cycle(-45, 30, [phase(-45, 1), phase(-20, 2, 'Historický název'), phase(15, 1)]);
  const room = { currentStepIndex: 0, completedOperations: [cycle(-140, -90), cycle(-60, 0), overnight, cycle(-45, 30), cycle(90, 100)] };
  const rows = roomDayCycles(room, statuses, midnight, at(95));
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].start, rows[0].end, rows[0].durationToday], [at(-45), at(30), 30 * 60_000]);
  assert.deepEqual(rows[0].phases.map(item => [item.name, item.startMs, item.endMs]), [
    ['Historický název', at(0), at(15)], ['Příjezd', at(15), at(30)],
  ]);
});

test('live cycle precedes completed ones, uses the current time, and retains repeated phases', () => {
  const room = { currentStepIndex: 2, operationStartedAt: iso(32),
    statusHistory: [phase(35, 1), phase(45, 2), phase(50, 1), phase(55, 2)],
    completedOperations: [cycle(8, 30), cycle(2, 5)] };
  const rows = roomDayCycles(room, statuses, midnight, at(60));
  assert.deepEqual(rows.map(item => [item.ongoing, item.start, item.end]), [
    [true, at(32), at(60)], [false, at(8), at(30)], [false, at(2), at(5)],
  ]);
  assert.deepEqual(rows[0].phases.map(item => [item.stepIndex, item.live]), [[1, false], [2, false], [1, false], [2, true]]);
  assert.deepEqual(rows[1].phases, []);
  const paused = roomDayCycles({ ...room, isPaused: true, pausedAt: iso(58) }, statuses, midnight, at(60))[0];
  assert.deepEqual([paused.phases.at(-1).endMs, paused.phases.at(-1).live], [at(58), false]);
  assert.deepEqual(roomDayCycles({ currentStepIndex: 0, operationStartedAt: iso(32), statusHistory: room.statusHistory }, statuses, midnight, at(60)), []);
});
