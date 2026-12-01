import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { LocalizedFunction } from '../helpers/localized-function.js';

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
function load(path, dependencies) {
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
const css = name => ({ __esModule: true, default: new Proxy({}, { get: (_, key) => `${name}${String(key)}` }) });
const pass = tag => ({ children }) => React.createElement(tag, null, children);
const metrics = load('components/statistics/OverviewDayMetrics.tsx', { react: React, './overview-calendar.module.css': css('') });
const course = load('components/statistics/OverviewDayCourse.tsx', {
  react: React, '../../lib/statistics-day-course': {}, '../../lib/statistics-room-operations': { PAUSE_LABEL: 'Pauza' }, './overview-day-course.module.css': css('c-'),
});
const icons = new Proxy({}, { get: () => () => React.createElement('svg') });
const { FinanceDashboard, financeAxis, financeDuration, financeMoneyShort } = load('components/statistics/FinanceDashboard.tsx', {
  react: React, 'lucide-react': icons,
  '@radix-ui/react-dialog': { Root: pass('div'), Portal: pass('div'), Overlay: pass('div'), Content: pass('section'), Title: pass('h2') },
  './AppCharts': { GlassCalendar: props => React.createElement('div', { 'data-selected': String(props.selected) }) },
  './OverviewDayMetrics': metrics, './OverviewDayCourse': course, './overview-day-course.module.css': css('c-'),
  './overview-calendar.module.css': css(''), './room-metrics-table.module.css': css('t-'),
  './statistics-export-dialog.module.css': css('d-'), './finance-dashboard.module.css': css('f-'),
});

const room = (id, extra = {}) => ({
  id, name: `Sál ${id}`, department: 'Chirurgie', rate: 1000, hours: 5, capacityHours: 8, cost: 5000, utilizationPct: 60, opsCount: 4, configured: true,
  downtimeMinutes: 90, downtimeIntervals: 2, downtimeCost: 1500, delayedStartMinutes: 0, delayedStartDays: 0, scheduledDaysWithOperation: 0,
  lateSurgeon: 0, lateAnesthesiologist: 0, patientNotReady: 0, surgeonSpecialties: [], ...extra,
});
const rooms = [room('A'), room('B', { rate: null, configured: false, cost: null, downtimeCost: null, capacityHours: 0 })];
const model = {
  rooms, operations: 8, utilization: 60, yearly: false, scopeNote: '',
  roomPhases: [{ id: 'A', name: 'Sál A', cost: 5000, phases: [{ name: 'Výkon', hours: 4, cost: 4000 }, { name: 'Úklid', hours: 1, cost: 1000 }] }],
  phaseColumns: [{ name: 'Výkon', color: '#aa0000' }, { name: 'Úklid', color: '#00aa00' }],
  departments: [{ label: 'Chirurgie', value: 5000, hours: 5, ops: 4 }],
  days: [{ date: '2026-11-09', label: '9. 11.', hours: 5, cost: 5000 }, { date: '2026-11-10', label: '10. 11.', hours: 0, cost: 0 }],
  summary: { totalCost: 5000, totalHours: 5, avgRate: 1000, costPerOperation: 1250, costPerHour: 1000, configuredCount: 1, unconfiguredCount: 1 },
};
const render = (section, extra = {}) => renderToStaticMarkup(React.createElement(FinanceDashboard, {
  model, section, day: new Date(2026, 10, 10), daySelected: false, onDayChange() {}, heat: {}, today: new Date(2026, 10, 10),
  selectedRoomId: null, onSelectRoom() {}, scopeLabel: 'Posledních 7 dní', status: React.createElement('p', null, 'Načítám'), ...extra,
})).replace(/ /g, ' ');
const row = (html, name) => html.slice(html.indexOf(`>${name}<`)).split('</tr>')[0];

test('bez úplných dat je vidět stav načítání a kalendář, ne nulové náklady', () => {
  const html = render('rooms', { model: null });
  assert.match(html, /Načítám/);
  assert.match(html, /data-selected="false"/);
  assert.doesNotMatch(html, /Kč|<table/);
});

test('sál bez sazby nemá nulový náklad a bez kapacity nemá využití', () => {
  const html = render('rooms');
  assert.match(html, /Bez sazby<\/span><em title="Sál B">/);
  const missing = html.slice(html.indexOf('aria-label="Zobrazit rozpad nákladů sálu Sál B"')).split('</tr>')[0];
  assert.match(missing, /Sazba chybí/);
  assert.doesNotMatch(missing, /data-meter|>0</);
  // Neoceněná nemocnice nemá nulové součty.
  const none = { ...model, rooms: [rooms[1]], roomPhases: [], departments: [], summary: { ...model.summary, totalCost: 0, totalHours: 0, avgRate: 0, costPerOperation: 0, costPerHour: 0, configuredCount: 0 } };
  assert.doesNotMatch(render('rooms', { model: none }), />0(?:,0)?<(?:small|span)[^>]*> (?:Kč|h)/);
});

test('sekce ukazují tabulky se stejnými součty', () => {
  assert.match(render('rooms').split('<tfoot>')[1], /5 000/);
  const phases = render('phases');
  assert.match(phases, /background-color:#aa0000/);
  assert.match(phases.split('<tfoot>')[1], /4 000<small>80 %<\/small>[\s\S]*1 000<small>20 %<\/small>[\s\S]*5 000/);
  assert.match(render('departments'), /Chirurgie[\s\S]*1 250[\s\S]*100 %/);
  const days = render('days');
  assert.match(row(days, 'úterý 10. 11. 2026'), /—[\s\S]*—[\s\S]*—/, 'den bez provozu nemá nulu');
  assert.match(render('days', { model: { ...model, days: [] } }), /Denní vývoj ukazuje období týden, měsíc a rok\./);
  const lateRoom = { ...rooms[0], delayedStartMinutes: 12, delayedStartDays: 1, scheduledDaysWithOperation: 2, lateSurgeon: 3 };
  const losses = render('losses', { model: { ...model, rooms: [lateRoom, rooms[1]] } });
  assert.match(losses, /Bez rozpisu/);
  assert.match(losses, /Náklady na zpoždění nelze spolehlivě vyčíslit/);
  assert.match(losses.split('<tbody>')[1], /12 min<small>1 z 2 dnů<\/small>[\s\S]*3×/);
  assert.doesNotMatch(losses, /<th[^>]*>Náklad zpoždění<\/th>/);
  assert.match(losses.split('<tfoot>')[1], /3 h[\s\S]*1 500/);
});

test('skladba nákladů má vzhled Průběhu dne s osou v Kč', () => {
  const priced = [...rooms, room('C', { cost: 0, hours: 0, opsCount: 0 })];
  const html = render('phases', { model: { ...model, rooms: priced } });
  const figure = html.slice(html.indexOf('<figure'), html.indexOf('</figure>'));
  assert.match(figure, /c-legend[\s\S]*Výkon[\s\S]*Úklid/);
  assert.match(figure, /c-axis[\s\S]*0 Kč[\s\S]*1 000 Kč[\s\S]*5 000 Kč/);
  // Nejdražší sál sahá na konec osy, fáze jdou za sebou podle pořadí cyklu a úklid má vlastní vzorek.
  assert.match(figure, /<button type="button" class="c-trip"[^>]*style="left:0;width:100%/);
  assert.match(figure, /left:0%;width:80%;--c:#aa0000[\s\S]*data-look="clean" style="left:80%;width:20%;--c:#00aa00/);
  assert.match(figure, /5 000 Kč · 5,0 h/);
  assert.match(figure, /Sál C[\s\S]*Bez naměřeného provozu/);
  assert.match(figure, /Sály bez sazby: Sál B/);
  assert.doesNotMatch(render('phases', { model: { ...model, roomPhases: [] } }), /<figure/);
  assert.deepEqual(financeAxis(0), []);
  for (const peak of [3, 940, 5000, 683_210, 14_390_000]) {
    const ticks = financeAxis(peak);
    assert.ok(ticks.at(-1) >= peak && ticks.at(-2) < peak && ticks.length <= 9, String(peak));
  }
});

test('detail sálu má podíl fází a stav bez rozpisu; zavřený se nekreslí', () => {
  assert.doesNotMatch(render('rooms'), /Zavřít detail nákladů/);
  const html = render('rooms', { selectedRoomId: 'A' });
  assert.match(html, /Zavřít detail nákladů/);
  assert.match(html, /Nelze porovnat s plánem/);
  assert.match(html, /Hlášení o pozdním příchodu neuvádí délku zpoždění/);
  assert.match(html, /4 000 Kč[\s\S]*80 %/);
});

test('zkrácené částky a doby', () => {
  const plain = value => value.replace(/ /g, ' ');
  assert.deepEqual([1250, 683_210, 14_390_000].map(value => plain(financeMoneyShort(value))), ['1 250 Kč', '683 tis. Kč', '14,39 mil. Kč']);
  assert.deepEqual([45, 60, 90].map(financeDuration), ['45 min', '1 h', '1 h 30 min']);
});

test('na počítači kreslí Finance nové rozvržení, mobil zůstává beze změny', () => {
  const source = read('components/StatisticsModule.tsx');
  assert.equal((source.match(/dashboard=\{financeDashboard\}/g) ?? []).length, 1);
  assert.ok(source.indexOf('dashboard={financeDashboard}') > source.indexOf('DESKTOP (hidden md:block)'));
  // Období ruší vybraný den i opětovným stiskem stejného období.
  assert.match(source, /setPeriod\(p\); setFinancePeriodKey\(key => key \+ 1\);/);
  const tab = read('components/statistics/FinanceTab.tsx');
  assert.match(tab, /\[periodLabel, dashboard\?\.periodKey\]/);
  assert.ok(tab.indexOf('if (dashboard) {') > tab.indexOf("if (view === 'rates') {"));
  const layout = read('components/statistics/finance-dashboard.module.css');
  // Karty mají zaoblení 14 px jako Přehled, drobné prvky nejvýš 10 px.
  for (const [, radius] of layout.matchAll(/border-radius: (\d+)px/g)) assert.ok(Number(radius) <= 10 || Number(radius) === 14, radius);
});

const { FinanceRates } = load('components/statistics/FinanceRates.tsx', {
  react: React, 'lucide-react': icons, './OverviewDayMetrics': metrics,
  './FinanceDashboard': load('components/statistics/FinanceDashboard.tsx', {
    react: React, 'lucide-react': icons, '@radix-ui/react-dialog': {}, './AppCharts': {}, './OverviewDayMetrics': metrics, './OverviewDayCourse': course,
    './overview-day-course.module.css': css('c-'), './overview-calendar.module.css': css(''), './room-metrics-table.module.css': css('t-'),
    './statistics-export-dialog.module.css': css('d-'), './finance-dashboard.module.css': css('f-'),
  }),
  './overview-calendar.module.css': css(''), './room-metrics-table.module.css': css('t-'), './finance-rates.module.css': css('r-'),
});
const renderRates = (rates, extra = {}) => renderToStaticMarkup(React.createElement(FinanceRates, {
  rooms: rates, average: 1500, median: 1500, editingId: null, editingValue: '', savingId: null,
  onEdit() {}, onValue() {}, onSave() {}, onCancel() {}, ...extra,
})).replace(/[\u00a0\u202f]/g, ' ');

test('Nastavení sazby rozlišuje nulovou a chybějící sazbu a upravuje jen vybraný sál', () => {
  const rates = [{ id: 'A', name: 'Sál A', department: 'Chirurgie', rate: 3000 }, { id: 'B', name: 'Sál B', department: '', rate: 0 }, { id: 'C', name: 'Sál C', department: '', rate: null }];
  const html = renderRates(rates);
  assert.match(row(html.split('<tbody>')[1], 'Sál B'), /Zahrnuto do výpočtů[\s\S]*<b>0<\/b>/);
  assert.match(row(html.split('<tbody>')[1], 'Sál C'), /Vyžaduje doplnění[\s\S]*Nenastaveno[\s\S]*Nastavit/);
  assert.match(html, /2 z 3 sálů/);
  assert.doesNotMatch(html, /<input/);
  const editing = renderRates(rates, { editingId: 'C', editingValue: '1 200,50' });
  assert.equal((editing.match(/<input/g) ?? []).length, 1);
  // Číselné pole by desetinnou čárku tiše vyprázdnilo a prázdná hodnota sazbu ruší.
  assert.match(editing, /<input type="text" inputMode="decimal"/);
  assert.match(row(editing.split('<tbody>')[1], 'Sál C'), /Uložit[\s\S]*Zrušit/);
  // Bez jediné sazby není průměr ani rozpětí nula.
  const none = renderRates([rates[2]], { average: 0, median: 0 });
  assert.doesNotMatch(none, />0(?:<small>)? ?Kč|<b>0/);
  assert.match(none, /—/);
});

test('sazby jsou sekce Financí, ne samostatná záložka', () => {
  const source = read('components/StatisticsModule.tsx');
  const desktop = source.slice(source.indexOf('DESKTOP (hidden md:block)'));
  assert.match(desktop, /aria-pressed=\{tab === 'sazby'\} onClick=\{\(\) => setTab\('sazby'\)\}/);
  assert.match(desktop, /view=\{tab === 'sazby' \? 'rates' : 'finance'\}/);
  assert.match(source, /tabs=\{\[\{ id: 'finance', label: 'Finance' \}, \{ id: 'sazby', label: 'Nastavení sazby' \}\]\}/);
  const layout = read('components/statistics/finance-rates.module.css');
  for (const [, radius] of layout.matchAll(/border-radius: (\d+)px/g)) assert.ok(Number(radius) <= 10, radius);
});
