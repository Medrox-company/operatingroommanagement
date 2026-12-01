import { LocalizedFunction } from '../helpers/localized-function.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

function load(path, dependencies = {}) {
  const source = readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true,
  } });
  const module = { exports: {} };
  new LocalizedFunction('require', 'module', 'exports', outputText)(name => {
    assert.ok(name in dependencies, `Unexpected runtime dependency: ${name}`);
    return dependencies[name];
  }, module, module.exports);
  return module.exports;
}
const constants = load('components/timeline/constants.ts');
const { TimelineOperationTooltip, timelineTooltipPosition } = load('components/timeline/TimelineOperationTooltip.tsx', {
  react: React, './constants': constants,
  'framer-motion': { motion: { div: ({ children, initial, animate, exit, transition, ...props }) => React.createElement('div', props, children) } },
});
const at = (hour, minute = 0) => new Date(2026, 10, 1, hour, minute).toISOString();
const room = { id: 'room', name: 'NEUROCHIRURGIE — dlouhý úplný název sálu', department: 'Hlavní sál', currentStepIndex: 1,
  operationStartedAt: at(9), estimatedEndTime: at(13), currentProcedure: { name: 'Plánovaný výkon' } };
const statuses = [{ name: 'Připraven', color: '#00ff00' }, { name: 'Chirurgický výkon', accent_color: '#7C3AED' }];
const render = (overrides = {}) => renderToStaticMarkup(React.createElement(TimelineOperationTooltip, {
  hovered: { room, x: 500, y: 400 }, activeStatuses: statuses, statusByOrderIndex: {}, remainingTime: '+1h 30m', ...overrides,
}));

test('živý náhled zachová celý název, skutečnou fázi a oddělené časové údaje', () => {
  const html = render();
  assert.match(html, /role="tooltip"/);
  for (const value of [room.name, room.department, 'Plánovaný výkon', 'Chirurgický výkon', 'Odhad konce', '1h 30m']) assert.ok(html.includes(value));
  assert.match(html, /--timeline-hover-accent:#7C3AED/);
  assert.doesNotMatch(html, /data-overdue="true"/);
});

test('překročený odhad se jmenuje Přesah a ne Zbývá se zápornou hodnotou', () => {
  const html = render({ remainingTime: '-19h 45m' });
  assert.match(html, /data-overdue="true"/);
  assert.match(html, /<dt>Přesah<\/dt>/);
  assert.match(html, /19h 45m/);
  assert.doesNotMatch(html, /<dt>Zbývá<\/dt>|-19h/);
});

test('historický náhled používá vybraný ukončený cyklus a ne živý odhad sálu', () => {
  const html = render({ hovered: { room, x: 20, y: 20, completed: { startedAt: at(7), endedAt: at(8, 15), statusHistory: [{ stepIndex: 1 }] } } });
  assert.match(html, /Dokončený cyklus/);
  assert.match(html, /1h 15m/);
  assert.match(html, /<dt>Konec<\/dt>/);
  assert.doesNotMatch(html, /Odhad konce|Plánovaný výkon|1h 30m/);
});

test('pauza a chybějící odhad nevytvářejí nepravdivý čas ani NaN', () => {
  const html = render({ hovered: { room: { ...room, isPaused: true, estimatedEndTime: 'invalid' }, x: 20, y: 20 }, remainingTime: '-1h 00m' });
  assert.match(html, /Pauza/);
  assert.doesNotMatch(html, /NaN|Invalid Date|Přesah|1h 00m/);
  assert.match(html, /—/);
});

test('náhled se u spodního okraje otočí nad kurzor a zůstává uvnitř okna', () => {
  assert.deepEqual(timelineTooltipPosition(1000, 740, 304, 200, 1024, 768), { left: 708, top: 524 });
  for (const [x, y] of [[0, 0], [1000, 30], [1000, 740], [-20, 400]]) {
    const point = timelineTooltipPosition(x, y, 304, 200, 1024, 768);
    assert.ok(point.left >= 12 && point.left + 304 <= 1012);
    assert.ok(point.top >= 12 && point.top + 200 <= 756);
  }
  const tablet = timelineTooltipPosition(1000, 700, 280, 340, 320, 390);
  assert.ok(tablet.left + 280 <= 308 && tablet.top + 340 <= 378);
});

test('dated preview never leaks today’s procedure, estimate or overdue state', () => {
  const html = render({ hovered: { room, x: 20, y: 20, preview: { eyebrow: 'Historický záznam', phase: 'Zaznamenaná část cyklu', accent: '#7C3AED',
    metrics: [{ label: 'Začátek cyklu', value: 'Nedoložen' }, { label: 'Záznam do', value: '07:00' }, { label: 'Záznam v okně', value: '90 min' }] } }, remainingTime: '-19h 45m' });
  assert.match(html, /Historický záznam/); assert.match(html, /Nedoložen/); assert.match(html, /Záznam do/);
  assert.doesNotMatch(html, /Plánovaný výkon|Odhad konce|Přesah|19h 45m/);
});
