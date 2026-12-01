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
const shared = {
  react: React, 'lucide-react': new Proxy({}, { get: () => () => React.createElement('svg') }),
  '@radix-ui/react-dialog': { Root: pass('div'), Portal: pass('div'), Overlay: pass('div'), Content: pass('section'), Title: pass('h2') },
  './AppCharts': { GlassCalendar: props => React.createElement('div', { 'data-selected': String(props.selected) }) },
  './OverviewDayMetrics': load('components/statistics/OverviewDayMetrics.tsx', { react: React, './overview-calendar.module.css': css('') }),
  './OverviewDayCourse': load('components/statistics/OverviewDayCourse.tsx', {
    react: React, '../../lib/statistics-day-course': {}, '../../lib/statistics-room-operations': { PAUSE_LABEL: 'Pauza' }, './overview-day-course.module.css': css('c-'),
  }),
  './overview-day-course.module.css': css('c-'), './overview-calendar.module.css': css(''), './room-metrics-table.module.css': css('t-'),
  './statistics-export-dialog.module.css': css('d-'), './finance-dashboard.module.css': css('f-'), './tab-dashboard.module.css': css('n-'),
};
shared['./FinanceDashboard'] = load('components/statistics/FinanceDashboard.tsx', shared);
shared['./performance-trend.module.css'] = css('p-');
shared['../../lib/statistics-performance'] = load('lib/statistics-performance.ts');
shared['./PerformanceTrend'] = load('components/statistics/PerformanceTrend.tsx', shared);
const { PerformanceTrend } = shared['./PerformanceTrend'];
const { performanceTrendScale: trendScale } = shared['../../lib/statistics-performance'];
const { PhasesDashboard } = load('components/statistics/PhasesDashboard.tsx', shared);
const { NotificationsDashboard } = load('components/statistics/NotificationsDashboard.tsx', shared);
const { RoomsDashboard } = load('components/statistics/RoomsDashboard.tsx', shared);
const { PerformanceDashboard } = load('components/statistics/PerformanceDashboard.tsx', shared);
const { DevicesDashboard } = load('components/statistics/DevicesDashboard.tsx', shared);
const render = (Component, props) => renderToStaticMarkup(React.createElement(Component, {
  day: new Date(2026, 10, 10), daySelected: false, onDayChange() {}, heat: {}, today: new Date(2026, 10, 10), ...props,
})).replace(/ /g, ' ');
const row = (html, name) => html.slice(html.indexOf(`>${name}<`)).split('</tr>')[0];

const phases = {
  phases: [
    { title: 'Příjezd', color: '#aa0000', duration: 20, samples: 3, medianSeconds: 900, percent: 25 },
    { title: 'Výkon', color: '#00aa00', duration: 60, samples: 3, medianSeconds: 3000, percent: 75 },
    { title: 'Úklid', color: '#0000aa', duration: 0, samples: 0, medianSeconds: null, percent: 0 },
  ],
  cycle: 80, longest: 'Výkon', shortest: 'Příjezd', roomCount: 2, scopeNote: '',
  rooms: [{ id: 'A', name: 'Sál A', samples: 6, seconds: [1200, 3600, null] }, { id: 'B', name: 'Sál B', samples: 0, seconds: [null, null, null] }],
  live: [{ title: 'Výkon', color: '#00aa00', rooms: ['Sál A'] }, { title: 'Úklid', color: '#0000aa', rooms: [] }],
};

test('nezměřená fáze má pomlčku, ne nulu; cyklus je součtem průměrů', () => {
  const html = render(PhasesDashboard, { model: phases, section: 'cycle' });
  assert.equal((row(html, 'Úklid').match(/—/g) ?? []).length >= 5, true);
  assert.doesNotMatch(html.slice(html.indexOf('<tbody')), /Úklid<\/span><\/th><td[^>]*>0/);
  assert.match(html, /Fáze bez měření<\/strong><p>Úklid/);
  assert.match(html, /Bez naměřených fází/, 'sál bez měření je v Průběhu cyklu vidět');
  assert.match(html, /background-color:#aa0000/);
  assert.match(render(PhasesDashboard, { model: phases, section: 'rooms' }), /Sál B<\/th><td[^>]*><span[^>]*>—/);
});

test('živý panel se nepřebírá z obrazovky do tisku a nic nezměřeného se nevydává za výsledek', () => {
  assert.match(render(PhasesDashboard, { model: phases, section: 'live' }), /<div class="print-hide"><div class="t-panel">/);
  const none = { ...phases, cycle: 0, longest: null, shortest: null, phases: phases.phases.map(phase => ({ ...phase, duration: 0, samples: 0, medianSeconds: null, percent: 0 })), rooms: [] };
  const html = render(PhasesDashboard, { model: none, section: 'cycle' });
  assert.doesNotMatch(html, /NaN|Infinity|<figure/);
  assert.match(html, /není ukončená žádná fáze/);
});

const item = (id, extra = {}) => ({ id, at: '2026-11-10T08:00:00', type: 'late_surgeon', label: 'Pozdní příchod operatéra', emergency: false, roomId: 'A', roomName: 'Sál A', department: 'Chirurgie',
  recipients: 2, reason: null, durationSeconds: 1800, loss: 5000, rate: 10000, basis: 'Od hlášení do začátku', endAt: '2026-11-10T08:30:00', ...extra });
const notifications = { items: [item('1'), item('2', { loss: null, rate: null, durationSeconds: null, endAt: null, emergency: true, label: 'Stav nouze' })],
  rooms: [{ id: 'A', name: 'Sál A' }, { id: 'B', name: 'Sál B' }], days: ['2026-11-09', '2026-11-10'], yearly: false, scopeNote: '' };
const renderNotifications = (section, extra = {}) => render(NotificationsDashboard, { model: notifications, section, selectedId: null, onSelect() {}, status: React.createElement('p', null, 'Načítám'), ...extra });

test('notifikace bez načtených dat ukazují stav načítání, ne nuly', () => {
  const html = renderNotifications('types', { model: null, calendarStatus: React.createElement('p', null, 'Kalendář selhal') });
  assert.match(html, /Načítám/);
  assert.match(html, /Kalendář selhal/);
  assert.doesNotMatch(html, /Odeslané notifikace|<table/);
});

test('notifikace mají všechny sály, nevyčíslený dopad pomlčkou a detail v okně', () => {
  const rooms = renderNotifications('rooms');
  assert.match(row(rooms, 'Sál A'), /1 z 2[\s\S]*5 000 Kč/);
  assert.match(row(rooms, 'Sál B'), />0<[\s\S]*—/);
  const types = renderNotifications('types');
  assert.match(row(types.slice(types.indexOf('<tbody')), 'Stav nouze'), /0 z 1[\s\S]*—/);
  assert.match(renderNotifications('days'), /Notifikace po dnech[\s\S]*Notifikace po hodinách/);
  const dialog = renderNotifications('log', { selectedId: '2' });
  assert.match(dialog, /Není evidován[\s\S]*Nevyčíslitelné[\s\S]*Sazba chybí/);
});

test('dlouhá evidence notifikací se odkrývá po stovce', () => {
  const items = Array.from({ length: 130 }, (_, index) => item(String(index)));
  const html = renderNotifications('log', { model: { ...notifications, items } });
  assert.equal((html.match(/<tr>/g) ?? []).length, 101);
  assert.match(html, /Zobrazeno 100 z 130/);
});

const device = (id, extra = {}) => ({ id, name: `Zařízení ${id}`, type: 'Desktop', platform: 'macos', platformKey: 'macos', browser: 'Chrome', browserKey: 'chrome', online: false, active: true, pwa: false, lastSeenAt: null, lastSeen: 'Nikdy', ...extra });
test('evidence zařízení rozlišuje online, chybějící údaje a neukazuje IP adresy', () => {
  const html = render(DevicesDashboard, { items: [device('1', { online: true, lastSeenAt: '2026-11-10T08:00:00', lastSeen: 'Právě teď' }), device('2', { browser: 'unknown', browserKey: 'unknown', active: false })], section: 'log' });
  assert.match(row(html, 'Zařízení 1'), /data-on="true"[\s\S]*Online[\s\S]*macOS[\s\S]*Povolený[\s\S]*Právě teď/);
  assert.match(row(html, 'Zařízení 2'), /Offline[\s\S]*—[\s\S]*Zakázaný[\s\S]*Nikdy/);
  assert.match(render(DevicesDashboard, { items: null, section: 'log' }), /Načítání dat/);
  assert.match(render(DevicesDashboard, { items: [], section: 'types' }), /Žádná registrovaná zařízení/);
  assert.doesNotMatch(read('components/statistics/DevicesDashboard.tsx'), /ip_address|GlassCalendar/);
});

const roomRow = (id, extra = {}) => ({ id, name: `Sál ${id}`, department: 'Chirurgie', septic: false, utilization: 40, operations: 2, avgMinutes: null, rate: null, state: { label: 'Volné', color: '#00aa00' }, phase: { title: 'Výkon', color: '#00aa00' }, queue: 0, ...extra });
const roomsModel = { rooms: [roomRow('A'), roomRow('B', { utilization: null, operations: 0, phase: null })], utilization: 40, operations: 2,
  phases: [{ label: 'Výkon', minutes: 60, percent: 75, color: '#00aa00' }, { label: 'Úklid', minutes: 20, percent: 25, color: '#0000aa' }], insights: [], scopeNote: '', dayNote: false };
const renderRooms = (section, extra = {}) => render(RoomsDashboard, { model: roomsModel, section, sort: 'utilization', onSort() {}, onOpen() {}, minDate: new Date(2026, 9, 1), ...extra });

test('sál bez kapacity má místo vytížení pomlčku a řazení hlásí čtečce', () => {
  const html = renderRooms('rooms');
  assert.match(html, /aria-sort="descending"><button[^>]*data-active="true"[^>]*>Vytížení/);
  const body = html.slice(html.indexOf('<tbody'));
  assert.match(body.slice(body.indexOf('statistiky sálu Sál B')).split('</tr>')[0], /<\/th><td[^>]*><span[^>]*>—/);
  assert.match(html, /Bez provozu<\/span><em[^>]*>Sál B/);
  assert.match(renderRooms('phases').split('<tbody')[1], /Úklid[\s\S]*25,0 %[\s\S]*100,0 %/);
  assert.match(renderRooms('live'), /<div class="print-hide"><div class="t-panel">/);
  const none = renderRooms('phases', { model: { ...roomsModel, rooms: [], phases: [], utilization: null, operations: 0 } });
  assert.doesNotMatch(none, /NaN|Infinity/);
  assert.match(none, /nejsou k dispozici naměřené fáze/);
});

const KEYS = ['aroStart', 'surgery', 'aroEnd', 'cleanup', 'turnover'];
const measured = { average: 12.4, median: 10, p90: 20, count: 5 };
const missing = { average: null, median: null, p90: null, count: 0 };
const performanceModel = {
  metrics: KEYS.map((key, index) => ({ key, label: `Ukazatel ${index}`, detail: 'Od A do B', explanation: 'Chybí hranice', values: index === 1 ? measured : missing })),
  months: [{ key: '2026-10', label: 'říjen 2026', short: '10/26', partial: false, values: missing, observed: 0, short1: 0 }, { key: '2026-11', label: 'listopad 2026', short: '11/26', partial: true, values: measured, observed: 7, short1: 2 }],
  rooms: [{ id: 'A', name: 'Sál A', values: Object.fromEntries(KEYS.map(key => [key, key === 'surgery' ? measured : missing])) }],
  quality: KEYS.map((key, index) => ({ key, label: `Ukazatel ${index}`, observed: index === 1 ? 7 : 0, included: index === 1 ? 5 : 0, short: 2, missing: 1, nonPositive: 0, unassigned: 0 })),
  excludedSynthetic: 0, periodLabel: 'listopad 2026', rangeLabel: 'Posledních 12 kalendářních měsíců', roomLabel: 'Všechny sály', shortExcluded: false,
};
const renderPerformance = (section, extra = {}) => render(PerformanceDashboard, { model: performanceModel, section, metric: 'surgery', onMetricChange() {}, status: React.createElement('p', { role: 'alert' }, 'Chyba načtení'),
  loader: null, filters: React.createElement('section', null, 'Výběr dat'), selectedRoomId: 'all', onRoomChange() {}, monthKey: '2026-11', onMonthChange() {}, minDate: new Date(2026, 0, 1), ...extra });

test('výkonnost má pět volitelných ukazatelů, nezměřené s pomlčkou, a při chybě žádná čísla', () => {
  const html = renderPerformance('trend');
  assert.equal((renderPerformance('rooms').match(/aria-pressed="[a-z]+"[^>]*><b>/g) ?? []).length, 5);
  assert.match(html, /aria-pressed="true"[^>]*><b>Ukazatel 1<\/b><strong>12<small> min/);
  assert.equal((html.match(/<strong>—<\/strong>/g) ?? []).length, 4);
  assert.match(html.slice(html.indexOf('<tbody')), /listopad 2026<small[^>]*>průběžně[\s\S]*říjen 2026<\/th><td[^>]*><span[^>]*>—/);
  assert.match(renderPerformance('rooms'), /Sál A<\/button><\/th><td[^>]*><span[^>]*>—[\s\S]*5 měření/);
  assert.match(renderPerformance('quality'), /71 %/);
  assert.match(renderPerformance('definitions'), /Od A do B/);
  assert.doesNotMatch(renderPerformance('trend', { daySelected: true }), /měsíční trend/);
  const failed = renderPerformance('trend', { model: null });
  assert.match(failed, /Chyba načtení[\s\S]*Výběr dat/);
  assert.doesNotMatch(failed, /<table|0 min/);
});

test('graf vývoje nekreslí nulu za chybějící měsíc a označí měsíc ukazatelů', () => {
  const html = renderPerformance('trend');
  const columns = html.split('<ol')[1].split('</ol>')[0].split('<li').slice(1);
  assert.equal(columns.length, 2);
  assert.match(columns[0], /aria-label="říjen 2026 · Bez platného měření" aria-pressed="false" tabindex="-1" data-empty="true"/i);
  assert.match(columns[0], /<s[^>]*>—<\/s>/);
  assert.doesNotMatch(columns[0], /<b>0<\/b>/);
  assert.match(columns[1], /Průměr 12 min · Medián 10 min · 90\. percentil 20 min · 5 měření" aria-pressed="true" tabindex="0"/i);
  assert.match(html, /Průměr 12 měsíců<\/dt><dd><b>12 min<\/b>5 měření/);
  const tree = key => render(PerformanceTrend, { months: performanceModel.months, label: 'X', detail: 'Y', selectedKey: key, onSelect() {} });
  assert.equal((tree(null).match(/aria-pressed="true"/g) ?? []).length, 0);
  assert.equal((tree(null).match(/tabindex="0"/gi) ?? []).length, 1, 'graf je jedna zastávka klávesnice');
  assert.equal(render(PerformanceTrend, { months: [performanceModel.months[0]], label: 'X', detail: 'Y', selectedKey: null, onSelect() {} }), '');
});

test('měřítko grafu drží průměry čitelné a ojedinělý percentil nechá přesáhnout', () => {
  const month = (average, p90, median = average) => ({ values: { average, median, p90, count: 1 } });
  assert.equal(trendScale([month(null, null)]), null);
  const plain = trendScale([month(20, 34), month(30, 41)]);
  assert.ok(plain.top >= 41 && plain.ticks.length <= 6);
  const spike = trendScale([month(116, 305), month(16, 32)]);
  assert.ok(spike.top >= 116 * 1.5 && spike.top < 305);
  for (const value of [.2, 1, 7, 59, 480, 2000]) {
    const { top, ticks } = trendScale([month(value, value * 1.5)]);
    assert.ok(top >= value * 1.5, String(value));
    assert.equal(ticks[0], 0);
    assert.equal(ticks.at(-1), top);
    assert.ok(ticks.length <= 7, `${value}: ${ticks}`);
  }
  const motion = read('components/statistics/performance-trend.module.css');
  assert.match(motion.slice(motion.indexOf('prefers-reduced-motion')), /animation: none !important; transition: none !important/);
  // Karty mají zaoblení 14 px jako Přehled, drobné prvky nejvýš 10 px.
  for (const [, radius] of motion.matchAll(/border-radius: (\d+)px/g)) assert.ok(Number(radius) <= 10 || Number(radius) === 14, radius);
});

test('nový vzhled je jen na počítači, barvy fází drží nemocnice a nic není modré', () => {
  const source = read('components/StatisticsModule.tsx');
  const desktop = source.indexOf('DESKTOP (hidden md:block)');
  for (const tab of ['saly', 'faze', 'vykonnost', 'notifikace', 'zarizeni']) {
    const usage = `dashboard={tabDashboard('${tab}')}`;
    assert.equal(source.split(usage).length, 2, tab);
    assert.ok(source.indexOf(usage) > desktop, tab);
  }
  assert.match(source, /tab !== 'sazby' && tab !== 'zarizeni' && \(/, 'registr zařízení nemá období');
  assert.match(source, /!\(sectionTab && tabHeader\.day\)/);
  for (const file of ['RoomsDashboard', 'PhasesDashboard', 'PerformanceDashboard', 'NotificationsDashboard', 'DevicesDashboard']) {
    const code = read(`components/statistics/${file}.tsx`);
    assert.deepEqual(code.match(/#[0-9a-f]{6}/gi)?.filter(color => color !== '#1c1c1e') ?? [], [], file);
    assert.match(code, /overviewStyles\.dayLayout[\s\S]*overviewStyles\.daySidebar/);
  }
  const layout = read('components/statistics/tab-dashboard.module.css');
  for (const [, radius] of layout.matchAll(/border-radius: (\d+)px/g)) assert.ok(Number(radius) <= 10 || Number(radius) === 14, radius);
});

test('průměrný výkon pozná fázi podle názvu nemocnice i starších názvů, ne začátek ani konec', () => {
  const { isSurgeryPhaseEvent } = load('lib/statistics-performance.ts', {});
  const event = (step_name, extra = {}) => ({ event_type: 'step_change', step_name, metadata: null, ...extra });
  for (const name of ['Chirurgický výkon', 'CHIRURGICKÝ  VÝKON', 'Operace', 'Zákrok', 'Surgery']) assert.equal(isSurgeryPhaseEvent(event(name)), true, name);
  for (const name of ['Ukončení výkonu', 'Příjezd na sál', 'Úklid sálu', 'Sál připraven', 'Operace ukončena', null]) assert.equal(isSurgeryPhaseEvent(event(name)), false, String(name));
  // Délka události patří fázi, která skončila.
  assert.equal(isSurgeryPhaseEvent(event('Ukončení výkonu', { metadata: { previous_step: 'Chirurgický výkon' } })), true);
  assert.equal(isSurgeryPhaseEvent(event('Chirurgický výkon', { metadata: { previous_step: 'Příjezd na sál' } })), false);
  assert.equal(isSurgeryPhaseEvent(event('Chirurgický výkon', { event_type: 'pause' })), false);
});

test('mobilní Sály čtou stav z hodnot databáze, ne z českých slov', () => {
  const source = read('components/statistics/RoomsTab.tsx');
  assert.doesNotMatch(source, /'volny'|'obsazeny'|'uklid'|'udrzba'|'priprava'/);
  assert.match(source, /r\.status === RoomStatus\.CLEANING\) clean\+\+;\s+else if \(r\.status === RoomStatus\.MAINTENANCE\) maint\+\+;\s+else if \(isRoomBusyByStep\(r\)\) busy\+\+;\s+else free\+\+;/);
  assert.equal((source.match(/const st = roomCurrentState\(/g) ?? []).length, 2);
});
