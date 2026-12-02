import { LocalizedFunction } from '../helpers/localized-function.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const { outputText } = ts.transpileModule(readFileSync(new URL('../../components/timeline/TimelineAxisHeader.tsx', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true },
});
const deps = {
  react: React,
  '../LiveClock': () => React.createElement('time', { role: 'timer' }, '12:34:56'),
  './constants': { C: {}, ROOM_LABEL_WIDTH_CSS: '320px', TIMELINE_START_HOUR: 7 },
  './utils': { hourLabelCompact: value => String(value + 7) },
};
const module = { exports: {} };
new LocalizedFunction('require', 'module', 'exports', outputText)(name => {
  assert.ok(name in deps, name); return deps[name];
}, module, module.exports);
const { TimelineAxisHeader } = module.exports;
const elements = node => !React.isValidElement(node) ? [] : [node, ...React.Children.toArray(node.props.children).flatMap(elements)];
const props = { zoom: 1, TIME_MARKERS: [0, 1, 2], TIMELINE_HOURS: 2, axisWidth: 1000,
  statusFilter: 'all', setStatusFilter() {}, timelineRef: { current: null }, dayLabel: '5. 11. 2026' };

test('TV header places the date and live clock in the room column without an exit icon', () => {
  const tree = TimelineAxisHeader({ ...props, isFullscreen: true });
  const left = elements(tree).find(node => node.props.className?.includes('timeline-room-rail-header'));
  const clock = elements(left).find(node => node.props.className === 'timeline-tv-datetime');
  const markup = renderToStaticMarkup(clock);
  assert.match(markup, /5\. 11\. 2026/);
  assert.match(markup, /role="timer">12:34:56/);
  const rail = elements(tree).find(node => node.props.className === 'timeline-utilization-rail');
  assert.doesNotMatch(renderToStaticMarkup(rail), /12:34:56|timeline-tv-datetime/);
  assert.doesNotMatch(renderToStaticMarkup(tree), /Ukončit TV režim|timeline-tv-exit|Operační sály/);
});

test('ordinary timeline header has no fullscreen clock or exit and keeps both metric labels', () => {
  const tree = TimelineAxisHeader(props);
  const markup = renderToStaticMarkup(tree);
  assert.doesNotMatch(markup, /timeline-tv-datetime|timeline-tv-exit|12:34:56/);
  assert.match(markup, /Efektivita/);
  assert.match(markup, /Prostoje/);
});
