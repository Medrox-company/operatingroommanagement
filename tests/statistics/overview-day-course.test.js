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

const course = load('../../lib/statistics-day-course.ts');
const operationsLib = load('../../lib/statistics-room-operations.ts');
const at = (hour, minute = 0, day = 24) => new Date(2026, 10, day, hour, minute).getTime();
const day = { startMs: at(7), endMs: at(7, 0, 25) };

test('osa začíná a končí celou hodinou kolem záznamů a nepřekročí provozní den', () => {
  assert.deepEqual(course.courseRange([{ startMs: at(7, 40), endMs: at(9, 10) }], day), { startMs: at(7), endMs: at(10) });
  assert.deepEqual(course.courseRange([{ startMs: at(23), endMs: at(9, 0, 25) }], day), { startMs: at(23), endMs: day.endMs });
  assert.equal(course.courseRange([], day), null);
  assert.equal(course.courseHours({ startMs: at(7), endMs: at(10) }).length, 4);
});

test('poloha výkonu odpovídá skutečnému času, úsek mimo osu se nekreslí', () => {
  const range = { startMs: at(8), endMs: at(12) };
  assert.deepEqual(course.coursePlace({ startMs: at(9), endMs: at(10) }, range), { left: 25, width: 25 });
  assert.deepEqual(course.coursePlace({ startMs: at(11), endMs: at(15) }, range), { left: 75, width: 25 });
  assert.equal(course.coursePlace({ startMs: at(13), endMs: at(14) }, range), null);
  assert.equal(course.courseConcurrency([{ startMs: at(8), endMs: at(10) }, { startMs: at(9), endMs: at(11) }], at(10)), 1);
});

test('pracovní doba přes půlnoc končí další den, vypnutá není žádná', () => {
  const hours = { enabled: true, startHour: 19, startMinute: 0, endHour: 7, endMinute: 0 };
  assert.deepEqual(course.workingSpan(new Date(2026, 10, 24), hours), { startMs: at(19), endMs: at(7, 0, 25) });
  assert.equal(course.workingSpan(new Date(2026, 10, 24), { ...hours, enabled: false }), null);
});

const { OverviewDayCourse } = load('../../components/statistics/OverviewDayCourse.tsx', {
  react: React,
  '../../lib/i18n/translate': { tr: value => value },
  '../../lib/i18n/language': { getAppLocale: () => 'cs-CZ' },
  '../../contexts/LanguageContext': { useAppLanguage() {} },
  '../../lib/statistics-day-course': course,
  '../../lib/statistics-room-operations': operationsLib,
  './overview-day-course.module.css': { __esModule: true, default: new Proxy({}, { get: (_, key) => key }) },
});
const operation = { id: 'a1', label: '08:00–10:00', percent: 100, color: '#111111', startMs: at(8), endMs: at(10), segments: [
  { value: 3_600_000, startMs: at(8), color: '#AA0011', label: 'Výkon · 60m' },
] };

test('daily PDF and CSV select the requested view and keep measured intervals separate from estimates', () => {
  const { buildStatisticsPrintHtml } = load('../../lib/statistics-print.ts');
  const { buildStatisticsCsv } = load('../../lib/statistics-csv.ts');
  const entryErrors = load('../../lib/statistics-entry-errors.ts', { './statistics-room-operations': operationsLib });
  const { buildStatisticsDayReport } = load('../../lib/statistics-day-report.ts', {
    './statistics-day-course': course, './statistics-room-operations': operationsLib, './statistics-entry-errors': entryErrors,
  });
  const input = {
    day, dayLabel: '24. listopadu 2026', context: 'Provozní den', metrics: [], columns: [],
    errors: [
      { id: 'a', name: 'Sál A', cycles: 2, phaseErrors: 2, cycleErrors: 1, faulty: [], byPhase: new Map() },
      { id: 'b', name: 'Sál B', cycles: 0, phaseErrors: 0, cycleErrors: 0, faulty: [], byPhase: new Map() },
      { id: 'c', name: 'Sál C', cycles: 1, phaseErrors: 0, cycleErrors: 0, faulty: [], byPhase: new Map() },
    ],
    rooms: [{
      id: 'a', name: 'Sál A', working: { startMs: at(8), endMs: at(12) },
      metrics: { efficiency: 50, idleMinutes: 120, pausedMinutes: 60 },
      operations: [
        { ...operation, recordedEndMs: at(10) },
        { ...operation, id: 'night', startMs: at(23), endMs: at(10, 0, 25), running: true, segments: [
          { startMs: at(23), value: 3_600_000, color: '#22D3EE', label: 'Pauza · 60 min' },
          { startMs: at(0, 0, 25), value: 1_800_000, color: '#F58A3C', label: 'Úklid sálu · 30 min' },
        ] },
      ],
    }, { id: 'b', name: 'Sál B', working: null, operations: [] }],
    phaseShares: [{ label: 'Výkon', color: '#AA0011', percent: 100, detail: '60 min' }],
    roomPhaseShares: new Map([['a', [
      { label: 'Výkon', color: '#AA0011', milliseconds: 3_600_000 },
      { label: 'Pauza', color: '#22D3EE', milliseconds: 1_800_000 },
    ]]]),
    roomMetrics: [
      { id: 'a', name: 'Sál A', utilization: 40, operations: 2, workingHours: '08:00–12:00', activeMinutes: 100, capacityMinutes: 240, pausedMinutes: 60, overtimeMinutes: 0 },
      { id: 'b', name: 'Sál B', utilization: null, operations: 0, workingHours: 'Zavřeno', activeMinutes: 0, capacityMinutes: null, pausedMinutes: 0, overtimeMinutes: null },
    ],
  };
  const meta = { tabLabel: 'Přehled · Souhrn dne', periodLabel: input.dayLabel, generatedAt: new Date(day.endMs), filename: 'daily' };
  const summary = buildStatisticsDayReport({ ...input, view: 'summary' });
  const html = buildStatisticsPrintHtml(summary, meta);
  assert.match(html, /@page statistics-day-course \{ size: A4 landscape/);
  assert.match(html, /@page \{ size: A4 portrait/);
  assert.match(html, /<\/article><article class="day-timeline-page"/);
  assert.match(html, /timeline-phase is-pause[^>]*--mark:#22D3EE/);
  assert.match(html, /timeline-phase is-clean[^>]*--mark:#F58A3C/);
  assert.match(html, /timeline-tick is-midnight[^>]*>00:00/);
  assert.match(html, /class="timeline-metric-heading">Efektivita <small>%<\/small>[\s\S]+class="timeline-metric-heading">Prostoje <small>min<\/small>[\s\S]+class="timeline-metric-heading">Pauzy <small>min<\/small>/);
  assert.match(html, /class="timeline-metric">50<\/td><td class="timeline-metric">120<\/td><td class="timeline-metric">60<\/td>/);
  assert.ok(summary.timeline.rooms[0].cycles[1].width < 10, 'An unfinished cycle stops at the last measured phase');
  assert.equal(summary.timeline.rooms[1].cycles.length, 0);
  const csv = buildStatisticsCsv(summary, meta);
  assert.match(csv, /Sál A;2;.*23:00:00[^;]*;—;Probíhá/);
  assert.match(csv, /Sál A;2;Úklid sálu;.*00:00:00[^;]*;.*00:30:00[^;]*;1800/);
  assert.match(csv, /Sál A;1;.*08:00:00[^;]*;.*10:00:00/);
  assert.match(csv, /Efektivita \(%\);Prostoje \(min\)/);
  assert.doesNotMatch(csv, /Chybná zadání po sálech/);

  for (const [view, titles] of [
    ['rooms', ['Výkony podle sálů', 'Výkony jednotlivých sálů']],
    ['metrics', ['Provozní metriky jednotlivých sálů']],
    ['errors', ['Chybná zadání po sálech', 'Výpis chybných zadání']],
  ]) {
    const report = buildStatisticsDayReport({ ...input, view });
    assert.deepEqual(report.sections.map(section => section.title), titles);
    const sectionHtml = buildStatisticsPrintHtml(report, meta);
    assert.doesNotMatch(sectionHtml, /statistics-day-course|report-print-timeline/);
    assert.equal(sectionHtml.includes('class="room-phase-row"'), view === 'rooms');
  }

  const full = buildStatisticsDayReport({ ...input, view: 'all' });
  const fullCsv = buildStatisticsCsv(full, meta);
  const fullHtml = buildStatisticsPrintHtml(full, meta);
  assert.deepEqual(full.sections.map(section => section.title), ['Souhrn dne', 'Sály', 'Časové metriky', 'Chybná zadání', 'Výkony jednotlivých sálů']);
  assert.deepEqual(full.sections[3].columns.map(column => column.label), ['Operační sál', 'Počet chybných zadání']);
  assert.deepEqual(full.sections[3].rows, [['Sál A', 3], ['Sál B', '—'], ['Sál C', 0]]);
  assert.match(fullHtml, /class="chart-stacked-mark"/);
  assert.match(fullHtml, /<article class="day-timeline-page"/);
  const roomCharts = fullHtml.match(/<section class="report-section room-phase-sheet[^]*?<\/section>/)[0];
  assert.doesNotMatch(roomCharts, /<table|<circle|Naměřené fáze a stav záznamu|23:00:00/);
  assert.equal((roomCharts.match(/<li class="room-phase-row">/g) ?? []).length, 2);
  assert.equal((roomCharts.match(/class="room-phase-legend"/g) ?? []).length, 1);
  assert.match(roomCharts, /class="chart-stack-segment"[^>]*width:66\.667%;--bar-color:#AA0011/);
  assert.match(roomCharts, /class="chart-stack-segment"[^>]*width:33\.333%;--bar-color:#22D3EE/);
  assert.match(roomCharts, /<strong class="room-phase-name">Sál A<\/strong>[\s\S]*?Celkový čas fází <\/span>1 h 30 min<\/strong>[\s\S]*?Zahájené výkony <\/span>2<\/strong>/);
  assert.match(roomCharts, /<strong class="room-phase-name">Sál B<\/strong>[\s\S]*?title="Bez naměřených fází">—<\/span>[\s\S]*?Zahájené výkony <\/span>0<\/strong>/);
  assert.match(fullCsv, /Chybná zadání\r\n[^\r]+\r\nOperační sál;Počet chybných zadání\r\nSál A;3\r\nSál B;—\r\nSál C;0/);
  assert.match(fullCsv, /Průběh dne\r\nOperační sál;Pořadí výkonu v sále;Fáze/);
  assert.doesNotMatch(fullCsv, /Výpis chybných zadání/);
  assert.equal((fullCsv.match(/Výkony jednotlivých sálů/g) ?? []).length, 1);
});

test('room phase bars share an absolute seconds scale across print pages', () => {
  const { buildStatisticsPrintHtml } = load('../../lib/statistics-print.ts');
  const report = { metrics: [], sections: [{ title: 'Výkony jednotlivých sálů', columns: [], rows: [],
    roomPhaseCharts: Array.from({ length: 19 }, (_, index) => ({ name: `Sál ${index + 1}`, operations: 1,
      phases: [{ label: 'Příjezd na sál', color: '#AA0011', milliseconds: index === 18 ? 60_000 : 15_000 }],
    })),
  }] };
  const html = buildStatisticsPrintHtml(report, { tabLabel: 'Statistiky dne', periodLabel: '24. listopadu 2026', generatedAt: new Date(day.endMs), filename: 'daily' });
  const sheets = html.match(/<section class="report-section room-phase-sheet[^]*?<\/section>/g);
  assert.equal(sheets.length, 2);
  assert.ok(sheets.every(sheet => sheet.includes('left:100.000%">60 s')));
  assert.equal((sheets[0].match(/width:25\.000%;--bar-color:#AA0011/g) ?? []).length, 18);
  assert.match(sheets[1], /width:100\.000%;--bar-color:#AA0011/);
});

const render = props => renderToStaticMarkup(React.createElement(OverviewDayCourse, {
  rooms: [{ id: 'a', name: 'Sál A', working: { startMs: at(8), endMs: at(12) }, operations: [operation] }, { id: 'b', name: 'Sál B', working: null, operations: [] }],
  phases: [{ key: 'vykon', label: 'Výkon', color: '#AA0011' }], day, isCurrentDay: false, selectedId: null, onSelect() {}, ...props,
}));

test('průběh kreslí fáze v barvách nemocnice na skutečném čase a má legendu', () => {
  const html = render();
  assert.match(html, /<button type="button" class="trip" aria-pressed="false" aria-label="Sál A, 08:00–10:00, 60 min" style="left:0%;width:50%;--c:#111111;--d:0ms">/);
  assert.match(html, /<i style="left:0%;width:50%;--c:#AA0011;color:#fff"><em>60 min<\/em>/);
  assert.match(html, /<span class="title">08:00–10:00 · 60 min<\/span>/);
  // Pracovní doba je jen v hlavičce řádku, pod výkony se nekreslí.
  assert.doesNotMatch(html, /class="working"/);
  assert.match(html, /style="--c:#AA0011"><\/i>Výkon<\/li>/);
  assert.match(html, /<b>Sál A<\/b><small>08:00–12:00<\/small>/);
  assert.match(render({ selectedId: 'a1' }), /aria-pressed="true"/);
  assert.doesNotMatch(html, /class="now"|data-live|NaN/);
});

test('otevřený sál bez výkonu je šrafovaný řádek, zavřený je jen vypsaný pod grafem', () => {
  const html = render({ rooms: [
    { id: 'a', name: 'Sál A', working: null, operations: [operation] },
    { id: 'b', name: 'Sál B', working: { startMs: at(8), endMs: at(12) }, operations: [] },
    { id: 'c', name: 'Sál C', working: null, operations: [] },
  ] });
  assert.equal((html.match(/class="row"/g) ?? []).length, 2);
  assert.equal((html.match(/class="off">Bez výkonu</g) ?? []).length, 1);
  // Sál s výkonem mimo rozvrh zůstává v grafu.
  assert.match(html, /<b>Sál A<\/b><small>Zavřeno<\/small>/);
  assert.match(html, /class="idle">Zavřené sály bez výkonu: Sál C</);
});

test('průběh dne řadí za osu efektivitu, prostoje a pauzy a zachovává naměřenou nulu', () => {
  const html = render({ rooms: [
    { id: 'a', name: 'Sál A', working: null, operations: [operation], metrics: { efficiency: null, idleMinutes: null, pausedMinutes: 12 } },
    { id: 'b', name: 'Sál B', working: { startMs: at(8), endMs: at(12) }, operations: [], metrics: { efficiency: 0, idleMinutes: 240, pausedMinutes: 0 } },
  ] });
  assert.match(html, /class="axis"[\s\S]*?class="metricHeading">Efektivita<small>%<\/small>[\s\S]*?class="metricHeading">Prostoje<small>min<\/small>[\s\S]*?class="metricHeading">Pauzy<small>min<\/small>/);
  assert.match(html, /data-missing="true"><span class="sr-only">Efektivita <\/span>—<\/span>/);
  assert.match(html, /<span class="sr-only">Pauzy <\/span>0<span class="sr-only"> min<\/span>/);
  assert.match(html, /<span class="sr-only">Prostoje <\/span>240<span class="sr-only"> min<\/span>/);
});

test('pauza a úklid mají vzorek, neukončený a probíhající výkon jsou odlišené a popisek je čitelný', () => {
  const html = render({ isCurrentDay: true, rooms: [{ id: 'a', name: 'Sál A', working: null, operations: [
    { ...operation, dimmed: true, segments: [
      { value: 1_800_000, startMs: at(8), color: '#22D3EE', label: 'Pauza · 30m' },
      { value: 1_800_000, startMs: at(8, 30), color: '#F58A3C', label: 'Úklid sálu · 30m' },
      { value: 3_600_000, startMs: at(9), color: '#FFE08A', label: 'Výkon · 60m' }] },
    { ...operation, id: 'a2', startMs: at(10), endMs: at(11), running: true, segments: [{ value: 3_600_000, startMs: at(10), color: '#111111', label: 'Výkon · 60m' }] },
  ] }] });
  assert.match(html, /data-look="pause"/);
  assert.match(html, /data-look="clean"/);
  assert.match(html, /--c:#FFE08A;color:#0f2233/);
  assert.equal((html.match(/data-open="true"/g) ?? []).length, 1);
  assert.equal((html.match(/data-running="true"/g) ?? []).length, 1);
  assert.match(html, /data-live="true"/);
});

test('animace: výkony postupně narůstají, probíhající sál pulzuje; nic nezůstane posunuté', () => {
  const css = read('../../components/statistics/overview-day-course.module.css');
  for (const name of ['course-grow', 'course-live', 'course-flow', 'course-now']) assert.match(css, new RegExp(`@keyframes ${name} `));
  assert.match(css, /\.trip \{[^}]*animation: course-grow [^;]*var\(--d, 0ms\) backwards;/);
  assert.doesNotMatch(css, /animation:[^;]*\b(both|forwards)\b/);
  // Omezený pohyb vypíná společné pravidlo statistics-astra.css pro celý Přehled.
  assert.match(read('../../components/statistics/statistics-astra.css'), /prefers-reduced-motion: reduce\) \{\s*\.statistics-desktop\[data-stats-design='astra'\] \*,[\s\S]*animation: none !important/);
});

test('bez jediného záznamu a pracovní doby se průběh neukáže', () => {
  assert.equal(render({ rooms: [{ id: 'b', name: 'Sál B', working: null, operations: [] }] }), '');
});

test('průběh je jen v Souhrnu dne nového vzhledu na obrazovce', () => {
  const css = read('../../components/statistics/overview-day-course.module.css');
  assert.match(css, /^\.course \{ display: none; \}/m);
  assert.match(css, /@media screen \{\s*:global\(\[data-stats-design='astra'\]\) \.course \{[^}]*display: block/);
  const source = read('../../components/StatisticsModule.tsx');
  assert.equal((source.match(/<OverviewDayCourse/g) ?? []).length, 1);
  assert.match(source, /dayView === 'summary' \? \(\s*<>\s*<OverviewDayCourse key=[\s\S]*?\/>\s*<OverviewPhaseTable/);
});
