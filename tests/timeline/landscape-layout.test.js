import { readCzechPresentationFile } from '../helpers/presentation-source.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import postcss from 'postcss';

// Časová osa na iPhonu na šířku: žádný text se nesmí překrývat a na počítači
// ani iPadu se rozvržení nemění.
const read = path => readCzechPresentationFile(new URL(`../../${path}`, import.meta.url), 'utf8');
const SHORT = '(min-width: 768px) and (max-height: 520px)';
const css = postcss.parse(read('components/timeline/timeline-landscape.css'));
const timeline = read('components/TimelineModule.tsx');
const row = read('components/timeline/TimelineRoomRow.tsx');

function rulesIn(media) {
  const rules = new Map();
  css.walkRules(rule => {
    if (rule.parent.type === 'atrule' && rule.parent.name === 'container') return;
    const parent = rule.parent.type === 'atrule' && rule.parent.name === 'media' ? rule.parent.params : null;
    if (parent !== media) return;
    const values = {};
    rule.walkDecls(declaration => { values[declaration.prop] = declaration.value + (declaration.important ? ' !important' : ''); });
    rules.set(rule.selectors.join(', '), values);
  });
  return rules;
}

test('sloupec sálů, osa, mřížka i čára „teď" sdílejí jednu šířku', () => {
  const constants = read('components/timeline/constants.ts');
  assert.match(constants, /export const ROOM_LABEL_WIDTH = 320;/);
  assert.match(constants, /export const ROOM_LABEL_WIDTH_CSS = `var\(--tl-label-w, \$\{ROOM_LABEL_WIDTH\}px\)`;/);
  for (const path of ['components/TimelineModule.tsx', 'components/timeline/TimelineRoomRow.tsx',
    'components/timeline/TimelineAxisHeader.tsx', 'components/timeline/AcuteProposalLane.tsx']) {
    const source = read(path).replace(/^\s*\/\/.*$/gm, '');
    assert.doesNotMatch(source, /\bROOM_LABEL_WIDTH\b(?!_CSS)/, `${path} nesmí počítat s pevnými 320 px`);
  }
  assert.match(timeline, /style=\{\{ left: ROOM_LABEL_WIDTH_CSS, right: UTILIZATION_WIDTH_CSS \}\}[\s\S]*?timeline-now-marker[\s\S]*?left: `\$\{nowPercent\}%`[\s\S]*?timeline-hour-grid absolute inset-0/);
  assert.match(timeline, /<time\s+className="timeline-now-chip absolute left-0 top-0 /);
  assert.match(read('app/globals.css'), /\.timeline-axis-header, \.timeline-scroll \{ scrollbar-gutter: stable; scrollbar-width: thin; \}/);
  assert.match(timeline, /import '\.\/timeline\/timeline-landscape\.css';/);
});

test('na nízké obrazovce je hlavička v jednom řádku a řádky mají výšku dotykového cíle', () => {
  const short = rulesIn(SHORT);
  assert.equal(short.get('.timeline-desktop-workspace')['--tl-label-w'], '304px');
  assert.equal(short.get('.timeline-desktop-workspace .timeline-commandbar')['grid-template-columns'], 'max-content minmax(0, 1fr) max-content');
  assert.equal(short.get('.timeline-desktop-workspace .timeline-commandbar .timeline-status-group:has(.timeline-status-tile)')['grid-column'], 'auto');
  const rowRule = short.get('.timeline-desktop-workspace .timeline-room-row');
  assert.equal(rowRule['min-height'], '60px !important');
  assert.equal(rowRule.flex, '1 0 auto !important', 'řádek nesmí být nižší než jeho obsah');
  assert.equal(short.get('.timeline-desktop-workspace .timeline-rows-canvas, .timeline-desktop-workspace .timeline-rows').height, 'auto !important');
  assert.equal(short.get('.timeline-desktop-workspace .timeline-room-filter')['font-size'], '11px');
  assert.match(timeline, /timeline-rows-canvas relative/);
  assert.match(timeline, /timeline-rows relative z-10 flex flex-col/);
});

test('stav sálu je pod názvem místo karty přes osu; popisky úseků jen tam, kam se vejdou', () => {
  assert.equal(rulesIn(null).get('.timeline-desktop-workspace .timeline-room-status-line').display, 'none',
    'doplňkový stav pod názvem je určen jen pro nízké zobrazení na šířku');
  const short = rulesIn(SHORT);
  for (const selector of ['.timeline-room-department', '.timeline-now-chip']) {
    assert.equal(short.get(`.timeline-desktop-workspace ${selector}`).display, 'none', selector);
  }
  assert.equal(short.get('.timeline-desktop-workspace .timeline-room-status-line').display, 'flex');
  assert.equal((row.match(/\{roomStatusLine\}/g) ?? []).length, 1, 'běžný, uzamčený i nouzový sál sdílejí stejný řádek');
  assert.match(row, /className="timeline-room-status-line[^"]*"[\s\S]*?\{availabilityStatus\.label\}/);
  assert.match(row, /className="timeline-remaining-pill /);
  assert.doesNotMatch(row, /className="timeline-overrun-label /, 'přesah nemá druhý popis přes stejný blok');
});

test('standardní hlavička si i v nízkém okně zachová okraje dashboardu', () => {
  const short = rulesIn(SHORT);
  assert.ok(!short.has('.app-module-fill:has(.timeline-desktop-workspace)'), 'zmenšení okrajů nesmí zasahovat všechny varianty');
  assert.ok(short.has('.app-module-fill:has(.timeline-desktop-workspace):not(:has(.timeline-standard-header))'));
  const standard = short.get('.app-module-fill:has(.timeline-standard-header)');
  for (const edge of ['padding-top', 'padding-left', 'padding-right']) assert.equal(standard[edge], undefined, 'hlavička dědí společné okraje');
  const header = postcss.parse(read('components/timeline/timeline-page-header.css'));
  header.walkRules(rule => {
    if (rule.parent.params !== SHORT) return;
    if (rule.selector.includes('.app-module-kicker-row')) assert.ok(!rule.nodes.some(node => node.prop === 'display' && node.value === 'none'));
    if (rule.selector.includes('.app-module-title')) assert.ok(!rule.nodes.some(node => node.prop === 'font-size'));
  });
});
