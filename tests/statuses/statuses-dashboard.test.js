import { LocalizedFunction } from '../helpers/localized-function.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import ts from 'typescript';

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
function compile(path, imports) {
  const code = ts.transpileModule(read(path), { compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const mod = { exports: {} };
  new LocalizedFunction('require', 'module', 'exports', code)(name => {
    if (name.endsWith('.css')) return {};
    assert.ok(Object.hasOwn(imports, name), name);
    return imports[name];
  }, mod, mod.exports);
  return mod.exports;
}
function nodes(node, match) {
  if (Array.isArray(node)) return node.flatMap(child => nodes(child, match));
  if (!React.isValidElement(node)) return [];
  if (typeof node.type === 'function') return nodes(node.type(node.props), match);
  return [...(match(node) ? [node] : []), ...nodes(node.props.children, match)];
}
const THRESHOLDS = { shortPhaseMinutes: 5, cleaningWarningMinutes: 30, rapidSurgeryMinutes: 5, firstCaseGraceMinutes: 15 };
const FIELDS = Object.keys(THRESHOLDS).map(key => ({ key, label: key, hint: key }));
const status = (id, over = {}) => ({ id, name: id, description: null, accent_color: '#b3004d', default_duration_minutes: 10, include_in_statistics: true, is_active: true, is_special: false, special_type: null, sort_order: 0, ...over });
const statuses = [status('Příjezd'), status('Výkon', { sort_order: 1, default_duration_minutes: 60 }), status('Anestezie', { sort_order: 2, default_duration_minutes: 20, is_active: false, include_in_statistics: false }), status('Pauza', { is_special: true, special_type: 'pause', default_duration_minutes: 0 })];

function render({ section = 'statuses', typed = {}, thresholds = {}, ...props } = {}) {
  let cursor = 0;
  const passthrough = p => React.createElement('div', null, p.head, p.foot, p.children);
  const { StatusesDashboard } = compile('components/statuses/StatusesDashboard.tsx', {
    react: { ...React, useState: () => [[section, typed][cursor++], () => {}], useEffect: () => {} },
    'lucide-react': new Proxy({}, { get: (_, name) => name === '__esModule' ? false : `icon-${String(name)}` }),
    '@radix-ui/react-dialog': Object.fromEntries(['Root', 'Portal', 'Overlay', 'Content', 'Title'].map(name => [name, `dialog-${name}`])),
    '../../hooks/useOperationalThresholds': { DEFAULT_THRESHOLDS: THRESHOLDS },
    '../../hooks/useThresholdSettings': { THRESHOLD_FIELDS: FIELDS, useThresholdSettings: () => ({ saved: THRESHOLDS, loading: false, loadSucceeded: true, configured: true, state: 'idle', message: null, save: () => {}, ...thresholds }) },
    '../LiveClock': () => null,
    '../ModulePageHeading': () => null,
    '../statistics/AstraAppearance': { useAstraTone: () => ({ tone: 'dark', switchTone: () => {} }), AstraToneSwitch: 'tone-switch' },
    '../statistics/FinanceDashboard': { FinanceTable: passthrough, financeDuration: value => `${value} min`, number: value => String(value) },
    '../statistics/OverviewDayMetrics': { OverviewMeasures: p => React.createElement('measures', { items: p.items }), OverviewRoomBars: () => null, OverviewRoomTicks: () => null },
  });
  return StatusesDashboard({ statuses, visible: statuses, loading: false, saving: false, error: null, loadError: false, filter: 'all', search: '', draft: null, ...props });
}
const measures = tree => nodes(tree, n => n.type === 'measures')[0].props.items.map(item => item.value);
const button = (tree, text) => nodes(tree, n => n.type === 'button' && [].concat(n.props.children).includes(text))[0];

test('status table uses the statistics design with the shared appearance switch', () => {
  const tree = render();
  const root = nodes(tree, n => n.props['data-stats-design'] === 'astra')[0];
  assert.equal(root.props['data-astra-tone'], 'dark');
  assert.equal(nodes(tree, n => n.type === 'tone-switch').length, 1);
  assert.match(read('components/StatusesManager.tsx'), /if \(!isMobileViewport\) return \(\s*<StatusesDashboard/, 'mobil má dál původní podobu');
});

test('cards count real statuses and show a dash instead of zeros before loading', () => {
  assert.deepEqual(measures(render()), ['3 / 4', '70 min', '3 / 4']);
  assert.deepEqual(measures(render({ loading: true, statuses: [], visible: [] })), ['—', '—', '—']);
  assert.equal(measures(render({ statuses: [status('A', { default_duration_minutes: 0 })] }))[1], '—', 'bez trvání se délka cyklu nevymýšlí');
});

test('every row offers labelled switches and editing of its own status', () => {
  const calls = [];
  const tree = render({ onToggleActive: item => calls.push(['active', item.id]), onToggleStatistics: item => calls.push(['stats', item.id]), onEdit: item => calls.push(['edit', item.id]) });
  const switches = nodes(tree, n => n.type === 'input' && n.props.role === 'switch');
  assert.deepEqual(switches.slice(4, 6).map(n => [n.props['aria-label'], n.props.checked]), [['Anestezie: Aktivní', false], ['Anestezie: Ve statistikách', false]]);
  switches[4].props.onChange({ target: { checked: true } });
  switches[5].props.onChange({ target: { checked: true } });
  nodes(tree, n => n.type === 'button' && n.props['aria-label'] === 'Upravit Výkon')[0].props.onClick();
  assert.deepEqual(calls, [['active', 'Anestezie'], ['stats', 'Anestezie'], ['edit', 'Výkon']]);
  assert.ok(nodes(render({ saving: true }), n => n.type === 'input' && n.props.role === 'switch').every(n => n.props.disabled));
});

test('status dialog blocks an empty name and an incomplete colour but keeps the stored one', () => {
  const draft = { id: 'Výkon', name: 'Výkon', description: '', accent_color: '#b3004d', default_duration_minutes: 60, include_in_statistics: true, is_active: true };
  const submit = over => nodes(render({ draft: { ...draft, ...over } }), n => n.type === 'button' && n.props.type === 'submit')[0].props.disabled;
  assert.equal(submit({}), false);
  assert.equal(submit({ name: '  ' }), true);
  assert.equal(submit({ accent_color: '#b30' }), true);
  const inputs = id => nodes(render({ draft: { ...draft, id } }), n => n.type === 'input' && n.props.type === 'number').length;
  assert.deepEqual([inputs('Výkon'), inputs('Pauza')], [1, 0], 'speciální status trvání nemá');
});

test('thresholds save only valid whole minutes and never before loading', () => {
  const state = options => button(render({ section: 'thresholds', ...options }), 'Uložit prahy').props.disabled;
  assert.equal(state({}), true, 'beze změny není co ukládat');
  assert.equal(state({ typed: { shortPhaseMinutes: '7' } }), false);
  for (const value of ['', '0', '241', '5.5', 'x']) assert.equal(state({ typed: { shortPhaseMinutes: value } }), true, value);
  assert.equal(state({ typed: { shortPhaseMinutes: '7' }, thresholds: { loadSucceeded: false } }), true);
  const saves = [];
  button(render({ section: 'thresholds', typed: { cleaningWarningMinutes: '25' }, thresholds: { save: value => saves.push(value) } }), 'Uložit prahy').props.onClick();
  assert.deepEqual(saves, [{ ...THRESHOLDS, cleaningWarningMinutes: 25 }]);
  assert.deepEqual(measures(render({ section: 'thresholds', thresholds: { loadSucceeded: false } })), ['—', '—', '—', '—']);
});
