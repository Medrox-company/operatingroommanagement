import { LocalizedFunction } from '../helpers/localized-function.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

function load(file, dependencies = {}) {
  const source = readFileSync(new URL(`../../components/statistics/${file}.tsx`, import.meta.url), 'utf8');
  const module = { exports: {} };
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
  new LocalizedFunction('require', 'exports', 'module', compiled)(name => {
    if (name === 'react') return React;
    if (name.endsWith('.module.css')) return { __esModule: true, default: new Proxy({}, { get: (_, key) => key }) };
    if (name in dependencies) return dependencies[name];
    assert.fail(`Unexpected table dependency ${name}`);
  }, module.exports, module);
  return module.exports;
}
const { OverviewTable } = load('OverviewTable');
const { OverviewMetricList } = load('OverviewMetricList', { './OverviewTable': { OverviewTable } });

test('ranked overview table preserves all full room names, supplied order and exact counts', () => {
  const items = Array.from({ length: 15 }, (_, index) => ({ label: `Dlouhý skutečný název operačního sálu ${index}`, value: index }));
  const view = OverviewMetricList({ title: 'Výkony / sál (24 h)', items, ranked: true, emptyText: 'Bez výkonů.' });
  assert.deepEqual(view.props.rows.map(row => row.cells), items.map((item, i) => [i + 1, item.label, String(item.value)]));
  const html = renderToStaticMarkup(view);
  assert.match(html, /<caption>/);
  assert.equal((html.split('<tbody>')[1].match(/<tr/g) || []).length, 15);
  items.forEach(item => assert.ok(html.includes(item.label)));
  assert.doesNotMatch(html, /<progress|<svg/);
});

test('department overview retains zero and custom display values and has a table empty state', () => {
  const props = { title: 'Oddělení', items: [{ label: 'Bez výkonu', value: 0 }, { label: 'Přesný název', value: 2, display: '2 výkony' }], emptyText: 'Bez výkonů.' };
  const view = OverviewMetricList(props);
  assert.deepEqual(view.props.rows.map(row => row.cells), [['Bez výkonu', '0'], ['Přesný název', '2 výkony']]);
  const empty = renderToStaticMarkup(OverviewMetricList({ ...props, items: [] }));
  assert.match(empty, /colSpan="2"/i);
  assert.match(empty, /Bez výkonů\./);
});

test('shared tables escape names, identify row and column headings and retain detail actions', () => {
  let selected = null;
  const action = React.createElement('button', { onClick: () => { selected = 'room-a'; } }, 'Sál <A>');
  const tree = OverviewTable({ title: 'Provozní přehled', columns: [{ label: 'Sál' }, { label: 'Výkony', numeric: true }], rows: [{ id: 'room-a', cells: [action, 12345] }] });
  const html = renderToStaticMarkup(tree);
  assert.match(html, /scope="col"/);
  assert.match(html, /scope="row"/);
  assert.match(html, /Sál &lt;A&gt;/);
  assert.match(html, /12345/);
  action.props.onClick();
  assert.equal(selected, 'room-a');
});
