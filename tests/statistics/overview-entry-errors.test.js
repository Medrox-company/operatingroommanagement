import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { LocalizedFunction } from '../helpers/localized-function.js';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
function load(path, dependencies = {}) {
  const code = ts.transpileModule(read(path), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} };
  new LocalizedFunction('require', 'module', 'exports', code)(name => {
    assert.ok(Object.hasOwn(dependencies, name), `Unexpected dependency: ${name}`);
    return dependencies[name];
  }, module, module.exports);
  return module.exports;
}
const operations = load('../../lib/statistics-room-operations.ts');
const entryErrors = load('../../lib/statistics-entry-errors.ts', { './statistics-room-operations': operations });
const { roomEntryErrors, operationEntryErrors, entryErrorSections } = entryErrors;
const css = name => ({ __esModule: true, default: new Proxy({}, { get: (_, key) => `${name}${String(key)}` }) });
const { OverviewEntryErrors } = load('../../components/statistics/OverviewEntryErrors.tsx', {
  react: React, '../../lib/statistics-entry-errors': entryErrors, './room-metrics-table.module.css': css('metrics-'), './overview-entry-errors.module.css': css(''),
});

const columns = [
  { key: 'prijezd na sal', label: 'Příjezd na sál', color: '#111111' },
  { key: 'vykon', label: 'Výkon', color: '#222222' },
  { key: 'uklid', label: 'Úklid', color: '#333333' },
  { key: 'pauza', label: 'Pauza', color: '#444444' },
];
const START = Date.parse('2026-11-10T08:00:00Z');
const cycle = (id, seconds, extra = {}) => {
  let at = START;
  const segments = Object.entries(seconds).map(([label, value]) => {
    const segment = { label: `${label} · x`, value: value * 1000, color: '#000', startMs: at };
    at += value * 1000;
    return segment;
  });
  return { id, label: `cyklus ${id}`, startMs: START, endMs: at, segments, ...extra };
};
const kinds = (operation, cols = columns) => operationEntryErrors(operation, cols).map(error => error.kind);

test('chyba fáze je délka pod 1 min včetně nuly; nezapsaná fáze chybou není', () => {
  assert.deepEqual(kinds(cycle('a', { 'Příjezd na sál': 59, 'Výkon': 3600, 'Úklid': 60 })), ['short']);
  const zero = operationEntryErrors(cycle('b', { 'Výkon': 3600 }, { zeroPhases: [{ name: 'Úklid', startMs: START + 5 }] }), columns);
  assert.deepEqual(zero.map(error => [error.kind, error.phase.label, error.milliseconds, error.startMs]), [['zero', 'Úklid', 0, START + 5]]);
  assert.deepEqual(kinds(cycle('c', { 'Výkon': 3600 })), []);
});

test('vada celého cyklu: proklikané fáze, chybějící ukončení, zahájení nebo fáze', () => {
  assert.deepEqual(kinds(cycle('a', { 'Příjezd na sál': 2, 'Výkon': 3, 'Úklid': 1 })), ['short', 'short', 'short', 'clicked']);
  assert.deepEqual(kinds(cycle('b', { 'Příjezd na sál': 2, 'Výkon': 3 }, { running: true })), ['short', 'short'], 'Běžící cyklus ještě není proklikaný');
  assert.deepEqual(kinds(cycle('c', { 'Výkon': 3600 }, { dimmed: true, missingStart: true })), ['noStart', 'unterminated']);
  assert.deepEqual(kinds({ id: 'd', label: 'd', startMs: START, segments: [{ label: operations.UNRECORDED_LABEL, value: 60_000, color: '#0' }] }), ['noPhases']);
  assert.deepEqual(kinds(cycle('e', { 'Příjezd na sál': 2, 'Výkon': 3, Pauza: 600 })), ['short', 'short', 'clicked'], 'Pauza není fáze cyklu');
});

test('součty sálu: cykly s chybou, počet podle fáze, fáze a vady cyklu zvlášť', () => {
  const room = roomEntryErrors({ id: 'r', name: 'Sál A' }, [
    cycle('late', { 'Výkon': 3600, 'Úklid': 5 }, { startMs: START + 10 }),
    cycle('first', { 'Příjezd na sál': 2, 'Výkon': 3, 'Úklid': 1 }),
    cycle('ok', { 'Výkon': 3600 }),
  ], columns);
  assert.equal(room.cycles, 3);
  assert.deepEqual(room.faulty.map(entry => entry.operation.id), ['first', 'late']);
  assert.deepEqual([...room.byPhase], [['prijezd na sal', 1], ['vykon', 1], ['uklid', 2]]);
  assert.deepEqual([room.phaseErrors, room.cycleErrors], [4, 1]);
});

test('výpis má řádek pro každé zadání; den bez cyklu ani sál bez cyklu neukazují nulu', () => {
  const render = rooms => renderToStaticMarkup(React.createElement(OverviewEntryErrors, { rooms, columns, selectedId: null, onSelect() {} }));
  const busy = roomEntryErrors({ id: 'r', name: 'Sál A' }, [cycle('first', { 'Příjezd na sál': 2, 'Výkon': 3, 'Úklid': 1 })], columns);
  const idle = roomEntryErrors({ id: 'i', name: 'Sál B' }, [], columns);
  const html = render([busy, idle]);
  const [summary, list] = html.split('Výpis chybných zadání</h3>');
  assert.equal([...list.matchAll(/<tr/g)].length, 1 + 4, 'hlavička + 3 fáze + 1 vada cyklu');
  assert.match(list, /rowSpan="4"|rowspan="4"/);
  assert.match(list, /Všechny zapsané fáze cyklu jsou kratší než 1 min/);
  const idleRow = summary.slice(summary.indexOf('Sál B'), summary.indexOf('<tfoot'));
  assert.equal([...idleRow.matchAll(/—/g)].length, columns.length + 5);
  // Počet cyklů s chybou a jejich podíl jsou dva samostatné sloupce.
  assert.match(summary, /Cykly s chybou<\/th><th[^>]*>Podíl<\/th>/);
  assert.match(summary, /<span class="bad">1<\/span><\/td><td[^>]*>100 %<\/td>/);
  assert.doesNotMatch(idleRow, />0</);
  assert.match(render([idle]), /Pro vybraný den nejsou zaznamenané žádné cykly\./);
  assert.match(render([roomEntryErrors({ id: 'r', name: 'A' }, [cycle('ok', { 'Výkon': 3600 })], columns)]), /Ve vybraném dni není žádné chybné zadání\./);
});

test('tisk, PDF a CSV mají stejné počty a výpis jako obrazovka, bez živého stavu', () => {
  const rooms = [
    roomEntryErrors({ id: 'r', name: 'Sál A' }, [
      cycle('first', { 'Příjezd na sál': 2, 'Výkon': 3, 'Úklid': 1 }),
      cycle('live', { 'Příjezd na sál': 4 }, { running: true, label: '08:00 – probíhá', startMs: START + 1 }),
    ], columns),
    roomEntryErrors({ id: 'i', name: 'Sál B' }, [], columns),
  ];
  const [summary, list] = entryErrorSections(rooms, columns, '10. listopadu 2026', false);
  assert.deepEqual(summary.rows, [
    ['Sál A', 2, 2, 1, 4, 'Příjezd na sál 2×, Výkon 1×, Úklid 1×'],
    ['Sál B', '—', '—', '—', '—', '—'],
    ['Celkem', 2, 2, 1, 4, 'Příjezd na sál 2×, Výkon 1×, Úklid 1×'],
  ]);
  assert.equal(list.rows.length, 5);
  // Na papíře se nedělí slova, čas cyklu ani začátek.
  assert.ok([...summary.columns, ...list.columns].every(column => column.wrap));
  assert.deepEqual(list.columns.filter(column => column.wrap === 'none').map(column => column.label), ['Cyklus', 'Začátek']);
  for (const row of [...summary.rows, ...list.rows]) assert.equal(row.length, 6);
  assert.deepEqual(list.rows[0].filter((_, index) => index !== 3), ['Sál A', 'cyklus first', 'Příjezd na sál', 2, 'Fáze kratší než 1 min']);
  assert.doesNotMatch(JSON.stringify([summary, list]), /probíhá/);
  assert.match(list.rows.at(-1)[1], /^\d{2}:\d{2} –$/);
  const [filtered, ...rest] = entryErrorSections(rooms, columns, '10. listopadu 2026', true);
  assert.deepEqual([filtered.rows, rest], [[], []]);
  assert.match(filtered.emptyMessage, /nelze vykázat/);
  const [empty, emptyList] = entryErrorSections([rooms[1]], columns, 'x', false);
  assert.deepEqual([empty.rows, emptyList.rows], [[], []]);
});

test('Chybné zadání je sekce Přehledu a karta vpravo počítá ze stejných dat', () => {
  const source = read('../../components/StatisticsModule.tsx');
  assert.match(source, /aria-pressed=\{dayView === 'errors'\}[\s\S]{0,160}Chybné zadání/);
  assert.match(source, /dayView === 'errors' \? \(\s*<OverviewEntryErrors[\s\S]{0,120}rooms=\{dayEntryErrors\}/);
  assert.match(source, /const dayShortEntries = dayEntryErrors\.map\(room => \(\{[^}]*count: room\.phaseErrors \}\)\)/);
  assert.match(source, /if \(ms === 0 && owner/);
});
