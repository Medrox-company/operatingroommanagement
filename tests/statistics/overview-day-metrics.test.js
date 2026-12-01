import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { LocalizedFunction } from '../helpers/localized-function.js';

const code = ts.transpileModule(readFileSync(new URL('../../components/statistics/OverviewDayMetrics.tsx', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true },
}).outputText;
const dependencies = {
  react: React,
  '../../lib/i18n/translate': { tr: value => value },
  '../../lib/i18n/language': { getAppLocale: () => 'cs-CZ' },
  '../../contexts/LanguageContext': { useAppLanguage() {} },
  './overview-calendar.module.css': { __esModule: true, default: new Proxy({}, { get: (_, key) => key }) },
};
const module = { exports: {} };
new LocalizedFunction('require', 'module', 'exports', code)(name => {
  assert.ok(Object.hasOwn(dependencies, name), `Unexpected dependency: ${name}`);
  return dependencies[name];
}, module, module.exports);
const { OverviewMeasures, OverviewMeter, OverviewRoomBars, OverviewRoomTicks, OverviewStartHours } = module.exports;
const render = (component, props) => renderToStaticMarkup(React.createElement(component, props));

test('začátky výkonů se sčítají po hodinách, hodina bez výkonu zůstane prázdná', () => {
  const at = (hour, minute) => new Date(2026, 10, 24, hour, minute).getTime();
  const html = render(OverviewStartHours, { starts: [at(7, 5), at(7, 59), at(9, 0)] });
  assert.deepEqual([...html.matchAll(/<i title="([^"]*)"/g)].map(match => match[1]),
    ['7:00–8:00 · začátky výkonů: 2', '8:00–9:00 · začátky výkonů: 0', '9:00–10:00 · začátky výkonů: 1']);
  assert.equal((html.match(/data-empty/g) ?? []).length, 1);
  assert.equal(render(OverviewStartHours, { starts: [] }), '');
});

test('dílek sálu je plný jen s provozem a pruh nepřeteče', () => {
  const html = render(OverviewRoomTicks, { rooms: [{ id: 'a', name: 'Sál A', active: true }, { id: 'b', name: 'Sál B', active: false }] });
  assert.equal((html.match(/data-active/g) ?? []).length, 1);
  assert.match(html, /Sál B · bez provozu/);
  assert.match(render(OverviewMeter, { percent: 130, label: 'Vytížení sálů' }), /130 %[\s\S]*width:100%/);
});

test('chybná zadání po sálech: sál bez chyby má prázdný sloupek', () => {
  const html = render(OverviewRoomBars, { label: 'Chybná zadání po sálech', rooms: [{ id: 'a', name: 'Sál A', count: 4 }, { id: 'b', name: 'Sál B', count: 0 }] });
  assert.match(html, /<i title="Sál A: 4" data-peak="true" style="height:100%">/);
  assert.equal((html.match(/data-empty/g) ?? []).length, 1);
});

test('karta ukazatele má ikonu, vysvětlení a patičku; bez nich zůstává jen číslo', () => {
  const full = render(OverviewMeasures, { inline: true, items: [{ label: 'Výkony', value: 40, icon: 'ikona', hint: 'Začátky po hodinách', foot: { tone: 'info', label: 'Nejvíc začátků', text: '11:00–12:00 · 8' } }] });
  assert.match(full, /class="tile" aria-hidden="true">ikona<\/span><span>Výkony<small>Začátky po hodinách<\/small>/);
  assert.match(full, /class="foot"><span data-tone="info">Nejvíc začátků<\/span><em title="11:00–12:00 · 8">11:00–12:00 · 8<\/em>/);
  const plain = render(OverviewMeasures, { inline: true, items: [{ label: 'Výkony', value: '—' }] });
  assert.equal(plain, '<dl class="dayMeasures"><div><dt>Výkony</dt><dd>—</dd></div></dl>');
});
