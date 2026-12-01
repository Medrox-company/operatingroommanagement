import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { LocalizedFunction } from '../helpers/localized-function.js';

const chart = props => React.createElement('div', { 'data-chart': 'columns' }, props.items.map(item => React.createElement('span', { key: item.label }, `${item.label}: ${item.value}`)));
const tableCalls = [];
const imports = {
  react: React,
  'lucide-react': new Proxy({}, { get: () => () => null }),
  '../../lib/i18n/translate': { tr: value => value },
  '../../contexts/LanguageContext': { useAppLanguage() {} },
  '../../lib/i18n/language': { getAppLocale: () => 'cs-CZ' },
  './AppCharts': { ColumnChart: chart, GaugeRing: props => React.createElement('span', null, props.valueLabel ?? `${props.value} %`), DayNavigator: () => null },
  './OverviewTable': { OverviewTable: props => { tableCalls.push(props); return React.createElement('div', null, props.rows.map(row => React.createElement('div', { key: row.id }, row.cells))); } },
  './statistics-theme': { C: { accent: '#06b6d4', yellow: '#fbbf24', green: '#10b981' } },
  './statistics-overview-dashboard.module.css': { __esModule: true, default: new Proxy({}, { get: (_, key) => key }) },
};
const module = { exports: {} };
const code = ts.transpileModule(readFileSync(new URL('../../components/statistics/StatisticsOverviewDashboard.tsx', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
new LocalizedFunction('require', 'module', 'exports', code)(name => { assert.ok(name in imports, name); return imports[name]; }, module, module.exports);
const { StatisticsOverviewDashboard } = module.exports;
const props = () => ({ day: new Date(2026, 10, 20), onDayChange() {}, today: new Date(2026, 10, 20), operations: 123,
  utilization: null, activeRooms: 2, totalRooms: 3, capacityLabel: '8 h', trend: [{ t: '19. 11.', v: 12 }], trendLabel: '7 dní',
  insights: [{ title: 'Bez kapacity', text: 'Kapacita není určena' }], rooms: [
    { id: 'low', name: 'Dlouhý skutečný název <sál>', operations: 0, utilization: null, color: '#06b6d4' },
    { id: 'high', name: 'Vyšší využití', operations: 7, utilization: 85, color: '#10b981' },
  ], onSelectRoom() {}, phases: [{ label: 'Chirurgický výkon', milliseconds: 120000, percent: 100, color: '#a10040' }], phaseNote: 'Doložený čas' });

test('overview preserves real counts, missing-capacity state and complete escaped room names', () => {
  const html = renderToStaticMarkup(StatisticsOverviewDashboard(props()));
  assert.equal((html.match(/<article/g) ?? []).length, 4);
  assert.match(html, /123/);
  assert.match(html, /2 \/ 3/);
  assert.match(html, /Dlouhý skutečný název &lt;sál&gt;/);
  assert.match(html, /Bez určené pracovní kapacity/);
  assert.doesNotMatch(html, /Ukázková data|NaN|Infinity/);
  assert.match(html, /19\. 11\.: 12/);
  assert.match(html, /2 min/);
});

test('room ranking remains interactive and places unknown utilization after measured values', () => {
  let selected;
  const input = props(); input.onSelectRoom = id => { selected = id; };
  renderToStaticMarkup(StatisticsOverviewDashboard(input));
  const table = tableCalls.at(-1);
  assert.deepEqual(table.rows.map(row => row.id), ['high', 'low']);
  table.rows[0].cells[0].props.onClick();
  assert.equal(selected, 'high');
  assert.equal(table.rows[1].cells[2], '—');
});
