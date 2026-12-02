import { LocalizedFunction } from '../helpers/localized-function.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const source = readFileSync(new URL('../../components/statistics/OverviewWorkingHours.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../components/statistics/room-metrics-table.module.css', import.meta.url), 'utf8');
const parent = readFileSync(new URL('../../components/StatisticsModule.tsx', import.meta.url), 'utf8');
const module = { exports: {} };
const C = { accent: '#06B6D4', green: '#10B981', yellow: '#FBBF24', orange: '#F97316', text: 'var(--stats-text)', muted: 'var(--stats-muted)' };
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
new LocalizedFunction('require', 'exports', 'module', compiled)(name => {
  if (name === 'react') return React;
  if (name === './statistics-theme') return { C };
  if (name.endsWith('.module.css')) return { __esModule: true, default: new Proxy({}, { get: (_, key) => key }) };
  assert.fail(`Unexpected working-hours dependency ${name}`);
}, module.exports, module);
const { OverviewWorkingHours } = module.exports;

function elements(node, predicate) {
  if (Array.isArray(node)) return node.flatMap(child => elements(child, predicate));
  if (!React.isValidElement(node)) return [];
  return [...(predicate(node) ? [node] : []), ...elements(node.props.children, predicate)];
}

const makeRow = (overrides = {}) => ({
  id: 'private-room-id', name: 'NEUROCHIRURGIE — skutečný dlouhý název sálu', department: 'Neurochirurgie',
  statusColor: '#A78BFA', statusLabel: 'Příjezd pacienta', enabled: true, workingHours: '07:00 – 15:30',
  workingMinutes: 480, operations: 3, utilization: 86, queue: 2, ...overrides,
});

test('working-hours strip retains all supplied rooms, full names, and order', () => {
  const rows = Array.from({ length: 15 }, (_, index) => makeRow({ id: `room-${index}`, name: `Skutečný operační sál s úplným názvem ${index}`, operations: index }));
  const tree = OverviewWorkingHours({ rows });
  const html = renderToStaticMarkup(tree);
  const identities = elements(tree, node => node.props.scope === 'row');
  assert.equal(identities.length, rows.length);
  rows.forEach(row => assert.ok(html.includes(row.name)));
  assert.deepEqual(elements(tree, node => node.props.scope === 'row').map(node => node.props.children), rows.map(row => row.name));
  assert.equal(elements(tree, node => node.type === 'button').length, 0);
  assert.doesNotMatch(html, /room-\d/);
});

test('room rows have a shared heading and label every metric', () => {
  const tree = OverviewWorkingHours({ rows: [makeRow()] });
  assert.equal(elements(tree, node => node.type === 'caption')[0].props.children, 'Operace a využití sálů');
  assert.deepEqual(elements(tree, node => node.props.scope === 'col').map(node => node.props.children), ['Operační sál', 'Operace', 'Využití']);
});

test('working-hours strip distinguishes unknown utilization from real zero and preserves exact semantic thresholds', () => {
  const tree = OverviewWorkingHours({ rows: [null, 0, 49, 50, 79, 80, 100].map((utilization, index) => makeRow({ id: String(index), utilization })) });
  const utilization = elements(tree, node => node.props.className === 'percent');
  assert.deepEqual(utilization.map(node => node.props.children), ['—', '0%', '49%', '50%', '79%', '80%', '100%']);
  assert.deepEqual(utilization.map(node => node.props.style.color), [C.muted, C.orange, C.orange, C.yellow, C.yellow, C.green, C.green]);
  assert.ok(elements(tree, node => node.type === 'td' && node.props.className === 'numeric').every(node => node.props.style.color === C.accent));
});

test('closed rooms show only their name and both metrics', () => {
  const html = renderToStaticMarkup(OverviewWorkingHours({ rows: [makeRow({ enabled: false, workingHours: 'Zavřeno', name: 'Sál 4', operations: 0, utilization: null })] }));
  assert.match(html, /Sál 4/);
  assert.doesNotMatch(html, /Zavřeno|Fronta|Neurochirurgie|Příjezd pacienta/);
});

test('working-hours strip keeps an accessible empty message and React-escapes room content', () => {
  const empty = OverviewWorkingHours({ rows: [] });
  const emptyCell = elements(empty, node => node.props.className === 'emptyState')[0];
  assert.equal(emptyCell.props.children, 'Nejsou dostupné žádné operační sály.');
  const html = renderToStaticMarkup(OverviewWorkingHours({ rows: [makeRow({ name: '<script>unsafe</script>', statusLabel: '<b>Not a status element</b>' })] }));
  assert.ok(html.includes('&lt;script&gt;unsafe&lt;/script&gt;'));
  assert.doesNotMatch(html, /<script>|private-room-id/);
});

test('summary table adapts to its container and keeps printed rooms together', () => {
  assert.match(css, /\.table\.summary \{ min-width: 0/);
  assert.match(css, /overflow-wrap: anywhere/);
  assert.match(css, /@media print[\s\S]*break-inside: avoid/);
});

test('Overview adapter supplies existing working-hours calculations without filtering or truncating rooms', () => {
  const adapter = parent.match(/const overviewPeriodRoomRows = [^\n]*rooms\.map\(room => \(\{[\s\S]*?\}\)\) : \[\];/)?.[0];
  assert.ok(adapter);
  assert.match(adapter, /countOperationsInWorkingHours\(room, statusHistory, period\)/);
  assert.match(adapter, /getRoomTotalWorkingMinutes\(room, period\) > 0\s*\? calculateRoomUtilization\(room, statusHistory, period\)\s*: null/);
  assert.match(parent, /<OverviewWorkingHours rows=\{overviewPeriodRoomRows\} \/>/);
  assert.match(parent, /rows: overviewPeriodRoomRows\.map\(room =>/);
  assert.doesNotMatch(adapter, /\.filter\(|\.slice\(/);
});
