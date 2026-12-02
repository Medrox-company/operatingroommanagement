import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { LocalizedFunction } from '../helpers/localized-function.js';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const code = ts.transpileModule(read('../../components/statistics/OverviewRoomCards.tsx'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true },
}).outputText;
const dependencies = {
  react: React,
  '../../lib/i18n/translate': { tr: value => value },
  '../../contexts/LanguageContext': { useAppLanguage() {} },
  './overview-room-cards.module.css': { __esModule: true, default: new Proxy({}, { get: (_, key) => key }) },
};
const module = { exports: {} };
new LocalizedFunction('require', 'module', 'exports', code)(name => {
  assert.ok(Object.hasOwn(dependencies, name), `Unexpected dependency: ${name}`);
  return dependencies[name];
}, module, module.exports);
const render = props => renderToStaticMarkup(React.createElement(module.exports.OverviewRoomCards, props));
const row = { id: 'a', name: 'Sál A', statusKind: 'free', statusLabel: 'Volné', statusColor: '#4fb477', flags: [], flagsColor: '', utilization: 63, utilizationColor: '',
  operations: 2, workingHours: '07:00–15:30', closed: false, pausedMinutes: 0, activeMinutes: 300, capacityMinutes: 480, overtimeMinutes: 0 };
const operation = (id, value) => ({ id, label: id, segments: [{ value }] });

test('karta sálu ukazuje jen hodnoty ze stejného řádku jako Časové metriky a poslední výkon zvýrazní', () => {
  const html = render({ rows: [row], operationsByRoom: new Map([['a', [operation('1', 40), operation('2', 80)]]]), showStatus: true });
  assert.match(html, /<b>2<\/b>výkony[\s\S]*<b>63 %<\/b>využití/);
  assert.match(html, /style="height:50%"><\/i><i title="2" data-last="true" style="height:100%">/);
  assert.match(html, /style="color:#4fb477"[\s\S]*Volné[\s\S]*Aktivní 300 min/);
});

test('stav je jen u dnešního dne, neznámé využití je pomlčka a přesah nahradí aktivní čas', () => {
  const html = render({ rows: [{ ...row, utilization: null, overtimeMinutes: 34 }], operationsByRoom: new Map(), showStatus: false });
  assert.doesNotMatch(html, /Volné|class="bars"|Aktivní/);
  assert.match(html, /<b>—<\/b>využití[\s\S]*Otevřeno[\s\S]*Přesah \+34 min/);
});

test('karty sálů jsou jen v novém vzhledu na obrazovce počítače', () => {
  const css = read('../../components/statistics/overview-room-cards.module.css');
  assert.match(css, /^\.cards \{ display: none; \}/m);
  assert.match(css, /@media screen \{\s*:global\(\[data-stats-design='astra'\]\) \.cards \{ display: grid;/);
});
