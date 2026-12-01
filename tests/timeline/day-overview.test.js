import { LocalizedFunction } from '../helpers/localized-function.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const source = readFileSync(new URL('../../components/timeline/TimelineDayOverview.tsx', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true },
});
const chart = ({ children }) => React.createElement('div', null, children);
const deps = {
  react: React,
  'lucide-react': { ChartNoAxesCombined: () => null },
  recharts: { PieChart: chart, Pie: chart, Cell: () => null },
};
const module = { exports: {} };
new LocalizedFunction('require', 'exports', 'module', outputText)(name => {
  assert.ok(name in deps, `Unexpected data or state dependency: ${name}`);
  return deps[name];
}, module.exports, module);
const { TimelineDayOverview } = module.exports;
const elements = node => !React.isValidElement(node) ? [] : [node, ...React.Children.toArray(node.props.children).flatMap(elements)];
const totals = { operations: 7, occupiedMinutes: 120, workingMinutes: 480, utilizationPct: 25 };
const row = overrides => ({ operations: 1, isRunning: false, isPaused: false, isEmergency: false, phases: [], ...overrides });

test('day overview sums measured phases with their configured colors and distinguishes active, paused and completed cycles', () => {
  const phase = (stepIndex, ms, color = '#a31252') => ({ stepIndex, name: `Fáze ${stepIndex}`, ms, color });
  const rows = [
    row({ phases: [phase(2, 60_000), phase(1, 180_000, '#3888aa')] }),
    row({ isRunning: true, phases: [phase(2, 120_000)] }),
    row({ isRunning: true, isPaused: true, isEmergency: true }),
    row({ phases: [phase(3, NaN), phase(4, -1), phase(5, 0)] }),
  ];
  const original = structuredClone(rows);
  const tree = TimelineDayOverview({ rows, totals });
  const markup = renderToStaticMarkup(tree);
  const pie = elements(tree).find(el => el.props.dataKey === 'ms');
  assert.deepEqual(pie.props.data.map(p => [p.stepIndex, p.ms, p.color]), [[1, 180_000, '#3888aa'], [2, 180_000, '#a31252']]);
  assert.match(markup, /<strong>6 min<\/strong>/);
  assert.match(markup, /<dt>Cyklů dnes<\/dt><dd>7<\/dd>/);
  assert.match(markup, /<dt>Probíhá<\/dt><dd>1<\/dd>/);
  assert.match(markup, /<dt>Pozastaveno<\/dt><dd>1<\/dd>/);
  assert.match(markup, /<dt>Stav nouze<\/dt><dd>1<\/dd>/);
  assert.match(markup, /Obsazeno ve směnách/);
  assert.deepEqual(rows, original, 'Presentation must not mutate room measurements');
});

test('missing measurements remain explicit and the retired statistics link is absent', () => {
  const tree = TimelineDayOverview({ rows: [], totals: { operations: 0, occupiedMinutes: 0, workingMinutes: 0, utilizationPct: 0 } });
  const markup = renderToStaticMarkup(tree);
  assert.match(markup, /timeline-overview-number">—<\/p>/);
  assert.match(markup, /Nenastavena/);
  assert.match(markup, /Zatím bez naměřených fází/);
  assert.doesNotMatch(markup, /NaN|Infinity/);
  assert.doesNotMatch(markup, /Podrobné statistiky|timeline-overview-link/);
  assert.equal(elements(tree).filter(el => el.type === 'button').length, 0);
});
