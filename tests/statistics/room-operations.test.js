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

const lib = load('../../lib/statistics-room-operations.ts');
const entryErrors = load('../../lib/statistics-entry-errors.ts', { './statistics-room-operations': lib });
const statuses = [
  { name: 'Chirurgický výkon', accent_color: '#AA0011', is_active: true },
  { name: 'Úklid sálu', accent_color: '#00AA22', is_active: false },
  { name: 'Chirurgický výkon', accent_color: '#999999', is_active: false },
  { name: 'Přestávka', accent_color: '#0033CC', is_active: true, special_type: 'pause' },
];

test('barvy fází jsou přesně barvy statusů nemocnice, i vypnutých a pauzy', () => {
  const colors = lib.statusColorLookup(statuses);
  assert.equal(colors.phase('chirurgicky  vykon'), '#AA0011');
  assert.equal(colors.phase('Úklid sálu'), '#00AA22');
  assert.equal(colors.pause, '#0033CC');
  assert.equal(colors.phase('Neznámá fáze'), lib.UNKNOWN_PHASE_COLOR);
});

test('pauza se z fáze vyřízne a celkový čas se nezmění', () => {
  const parts = lib.splitPhasesByPauses(
    [{ name: 'A', startMs: 0, endMs: 100 }, { name: 'B', startMs: 100, endMs: 150 }],
    [{ startMs: 40, endMs: 60 }, { startMs: 90, endMs: 110 }],
  );
  assert.deepEqual(parts, [
    { name: 'A', startMs: 0, endMs: 40 }, { name: 'Pauza', startMs: 40, endMs: 60 },
    { name: 'A', startMs: 60, endMs: 90 }, { name: 'Pauza', startMs: 90, endMs: 110 },
    { name: 'B', startMs: 110, endMs: 150 },
  ]);
  assert.equal(parts.reduce((sum, part) => sum + part.endMs - part.startMs, 0), 150);
});

test('neukončená pauza platí jen u sálu, který skutečně stojí', () => {
  const at = minutes => new Date(Date.UTC(2026, 10, 23, 8, minutes)).toISOString();
  const events = [{ event_type: 'pause', timestamp: at(0) }, { event_type: 'resume', timestamp: at(5) }, { event_type: 'pause', timestamp: at(20) }];
  const now = Date.parse(at(30));
  assert.equal(lib.roomPauseIntervals(events, now, false).length, 1);
  assert.deepEqual(lib.roomPauseIntervals(events, now, true)[1], { startMs: Date.parse(at(20)), endMs: now });
});

test('rozdělená fáze je v součtu jen jednou', () => {
  assert.deepEqual(lib.sumPhases([
    { label: 'A · 4m', value: 4, color: '#1' }, { label: 'Pauza · 1m', value: 1, color: '#2' }, { label: 'A · 3m', value: 3, color: '#1' },
  ]), [{ label: 'A', ms: 7, color: '#1' }, { label: 'Pauza', ms: 1, color: '#2' }]);
});

const { OverviewRoomOperations } = load('../../components/statistics/OverviewRoomOperations.tsx', {
  react: React,
  '../../lib/i18n/translate': { tr: value => value },
  '../../contexts/LanguageContext': { useAppLanguage() {} },
  '../../lib/statistics-room-operations': lib,
  './room-metrics-table.module.css': { __esModule: true, default: new Proxy({}, { get: (_, key) => `metrics-${key}` }) },
  './overview-room-operations.module.css': { __esModule: true, default: new Proxy({}, { get: (_, key) => key }) },
});
const operation = (id, segments, extra = {}) => ({ id, label: id, percent: 100, color: '#111111', segments, ...extra });
const rooms = [
  { id: 'a', name: 'Sál <A>', utilization: '80 %', percent: 80, color: '#123456', closed: false, operations: [
    operation('a1', [{ value: 600000, color: '#AA0011', label: 'Výkon · 10m' }, { value: 60000, color: '#0033CC', label: 'Pauza · 1m' },
      { value: 120000, color: '#AA0011', label: 'Výkon · 2m' }, { value: 20000, color: '#00AA22', label: 'Úklid · 0m' }]),
    operation('a2', [{ value: 450000, color: '#AA0011', label: 'Výkon · 8m' }], { note: 'neukončeno v datech' }),
  ] },
  { id: 'b', name: 'Sál B', utilization: '—', percent: 0, color: '#777777', closed: true, operations: [] },
];
const columns = [{ key: 'vykon', label: 'Výkon', color: '#AA0011' }, { key: 'uklid', label: 'Úklid', color: '#00AA22' }, { key: 'pauza', label: 'Pauza', color: '#0033CC' }];
const render = props => renderToStaticMarkup(React.createElement(OverviewRoomOperations, {
  rooms, columns, selectedId: null, onSelect() {}, emptyText: 'Žádné sály', ...props,
}));
const values = html => [...html.matchAll(/<td class="value[^"]*">(.*?)<\/td>/g)].map(match => match[1].replace(/<[^>]+>/g, ''));

test('každá fáze má sloupec s minutami, chybějící fáze není nula', () => {
  // Fáze rozdělená pauzou se sečte, naměřených 20 s není nula.
  assert.deepEqual(values(render()), ['12', '&lt;1', '1', '13', '8', '—', '—', '8']);
  assert.doesNotMatch(render(), /NaN|Infinity/);
});

test('hlavička sloupce nese přesnou barvu statusu', () => {
  const html = render();
  assert.match(html, /background-color:#AA0011"><\/i>Výkon/);
  assert.match(html, /background-color:#0033CC"><\/i>Pauza/);
  assert.equal((html.match(/<th scope="col"/g) ?? []).length, columns.length + 4);
});

test('tabulka má styly Časových metrik, sál je sloučený přes své výkony', () => {
  const html = render();
  assert.match(html, /<table class="metrics-table table"/);
  assert.match(html, /<th scope="rowgroup" rowSpan="2"/);
  assert.match(html, /Sál &lt;A&gt;/);
  assert.match(html, /neukončeno v datech/);
  assert.match(html, /Bez výkonu/);
  assert.match(render({ rooms: [] }), /Žádné sály/);
  assert.equal((render({ selectedId: 'a1' }).match(/aria-pressed="true"/g) ?? []).length, 1);
});

test('využití sálu má vlastní sloupec sloučený přes výkony sálu', () => {
  const html = render();
  assert.match(html, /<th scope="col" class="share">Využití<\/th>/);
  assert.match(html, /Sál &lt;A&gt;<\/th><td rowSpan="2" class="share" style="color:#123456">80 %<span class="meter" data-meter="" aria-hidden="true"><i style="width:80%;background-color:#123456"><\/i><\/span><\/td>/);
  // Sál bez pracovní doby nemá 0 %, ale pomlčku bez barvy.
  assert.match(html, /Sál B<\/th><td rowSpan="1" class="share lastRoom metrics-empty">—<\/td>/);
});

test('sloupce jdou v pořadí statusů, pak pauza a fáze jen z historie', () => {
  const result = lib.phaseColumns(['Chirurgický výkon'], statuses, [{ segments: [
    { label: 'Chirurgický výkon · 5m', value: 1, color: '#x' }, { label: 'Úklid sálu · 5m', value: 1, color: '#00AA22' },
    { label: lib.UNRECORDED_LABEL, value: 1, color: '#y' },
  ] }]);
  assert.deepEqual(result.map(column => [column.label, column.color]),
    [['Chirurgický výkon', '#AA0011'], ['Pauza', '#0033CC'], ['Úklid sálu', '#00AA22']]);
});

test('barvy statusů bez průhlednosti a přechodů, dotyková plocha 44 px', () => {
  const css = read('../../components/statistics/overview-room-operations.module.css');
  assert.doesNotMatch(css, /opacity|gradient|box-shadow|color-mix/);
  assert.match(css, /pointer: coarse[\s\S]*min-height: 44px/);
});

test('červenou výplň má jen naměřená hodnota pod 5 minut', () => {
  const cells = [5, 4.6, 4.4, 0.3].map((value, index) => ({ id: `s${index}`, name: `S${index}`, utilization: '—', percent: 0, color: '#1', closed: true,
    operations: [operation(`x${index}`, [{ value: value * 60000, color: '#AA0011', label: 'Výkon · x' }, { value: 600000, color: '#0033CC', label: 'Pauza · 10m' }])] }));
  const short = [...render({ rooms: cells }).matchAll(/<td class="value pick short">(.*?)<\/td>/g)].map(match => match[1]);
  assert.deepEqual(short, ['4', '&lt;1']);
});

test('den se vybírá jen v kalendáři vedle tabulky', () => {
  const source = read('../../components/StatisticsModule.tsx');
  assert.doesNotMatch(source, /DayNavigator|stats-day-row/);
  assert.match(source, /<GlassCalendar[\s\S]{0,120}value=\{metricsDay\} onChange=\{setMetricsDay\}/);
});

test('počet fází kratších než 1 min odpovídá buňkám „<1“ a stojí nad doporučením', () => {
  const count = props => {
    const html = render(props);
    const value = (props?.rooms ?? rooms).reduce((sum, room) => sum + entryErrors.roomEntryErrors(room, room.operations, columns).phaseErrors, 0);
    const cells = [...html.matchAll(/<td class="value pick short">&lt;1<\/td>/g)].length;
    assert.equal(value, cells);
    assert.doesNotMatch(html, /chybných zadání/);
    return value;
  };
  const phases = (id, ...ms) => operation(id, ms.map((value, index) => ({ value, color: columns[index].color, label: `${columns[index].label} · x` })));
  // Ve výchozích datech je krátký jen úklid (20 s) uvnitř dlouhého výkonu.
  assert.equal(count(), 1);
  // 59,999 s je chyba a neukáže se jako 1; přesně minuta chyba není.
  assert.equal(count({ rooms: [{ ...rooms[0], operations: [phases('x', 59_999, 60_000, 40_000), phases('y', 3_600_000, 1)] }] }), 3);
  assert.equal(count({ rooms: [{ ...rooms[0], operations: [phases('x', 60_000)] }, rooms[1]] }), 0);
  // Fáze zapsaná s délkou 0 s zadaná je: v tabulce je „<1“, ne „—“.
  assert.equal(count({ rooms: [{ ...rooms[0], operations: [{ ...phases('x', 3_600_000), zeroPhases: [{ name: columns[1].label, startMs: 1 }] }] }] }), 1);
  const source = read('../../components/StatisticsModule.tsx');
  assert.match(source, /<GlassCalendar[\s\S]*<OverviewMeasures inline className=\{overviewStyles\.sideMeasure\}[\s\S]*Počet chybných zadání \(fáze kratší než 1 min\)[\s\S]*overviewStyles\.insights/);
});

const { OverviewPhaseTable } = load('../../components/statistics/OverviewPhaseTable.tsx', {
  react: React,
  '../../lib/i18n/translate': { tr: value => value },
  '../../lib/i18n/language': { getAppLocale: () => 'cs-CZ' },
  '../../contexts/LanguageContext': { useAppLanguage() {} },
  './room-metrics-table.module.css': { __esModule: true, default: new Proxy({}, { get: (_, key) => `metrics-${key}` }) },
  './overview-phase-table.module.css': { __esModule: true, default: new Proxy({}, { get: (_, key) => key }) },
});
const summary = phases => renderToStaticMarkup(React.createElement(OverviewPhaseTable, {
  phases, totalMilliseconds: phases.reduce((sum, phase) => sum + phase.milliseconds, 0), pause: { label: 'Pauza', color: '#0033CC' }, note: 'Poznámka', emptyText: 'Bez fází',
}));

test('souhrn dne je tabulka se styly Časových metrik, barvami statusů a součtem', () => {
  const html = summary([
    { label: 'Výkon', color: '#AA0011', milliseconds: 5400000, exactPercent: 99.6, percent: 100 },
    { label: 'Úklid', color: '#00AA22', milliseconds: 20000, exactPercent: 0.4, percent: 0 },
  ]);
  assert.match(html, /<table class="metrics-table table"><caption class="metrics-caption">Poznámka/);
  assert.match(html, /background-color:#AA0011"><\/i>Výkon/);
  assert.match(html, /<td class="metrics-numeric">90</);
  // Naměřených 20 s není nula.
  assert.match(html, /<td class="metrics-numeric">&lt;1</);
  // Pauza má řádek vždy, nezaznamenaná není nula; podíl je jen číslo bez grafu.
  assert.match(html, /background-color:#0033CC"><\/i>Pauza<\/span><\/th><td class="metrics-numeric"><span class="metrics-empty">—/);
  assert.doesNotMatch(html, /metrics-track/);
  assert.match(html, /<tr class="sum"><th scope="row">Celkem<\/th><td class="metrics-numeric">90/);
});

test('zaznamenaná pauza je poslední řádek před součtem, jen jednou', () => {
  const html = summary([
    { label: 'Pauza', color: '#0033CC', milliseconds: 3600000, exactPercent: 60, percent: 60 },
    { label: 'Výkon', color: '#AA0011', milliseconds: 2400000, exactPercent: 40, percent: 40 },
  ]);
  assert.deepEqual([...html.matchAll(/<th scope="row">(.*?)<\/th>/g)].map(match => match[1].replace(/<[^>]+>/g, '')), ['Výkon', 'Pauza', 'Celkem']);
  assert.match(html, /Pauza<\/span><\/th><td class="metrics-numeric">60</);
});

test('den bez fází nemá vymyšlené nuly ani součet', () => {
  const html = summary([]);
  assert.match(html, /Bez fází/);
  assert.doesNotMatch(html, /caption|100|class="sum"/);
});
