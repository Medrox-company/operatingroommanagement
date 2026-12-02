import { LocalizedFunction } from '../helpers/localized-function.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
process.env.TZ = 'Europe/Prague';
function load(path, dependencies = {}) {
  const source = readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true,
  } });
  const module = { exports: {} };
  new LocalizedFunction('require', 'module', 'exports', outputText)(name => {
    assert.ok(name in dependencies, `Unexpected dependency ${name}`); return dependencies[name];
  }, module, module.exports);
  return module.exports;
}
const { roomDailyMetrics } = load('lib/room-daily-metrics.ts');
const { timelineUtilization } = load('lib/timeline-utilization.ts', { '../types': { DEFAULT_DAILY_BREAK_MINUTES: 30 } });
const { dailyCycleStatistics } = load('lib/timeline-cycle-statistics.ts');
const { TimelineUtilizationCell } = load('components/timeline/TimelineUtilizationCell.tsx', { react: React });
const at = (h, m = 0) => new Date(2026, 10, 5, h, m);
const cycle = (start, end) => ({ startedAt: at(start).toISOString(), endedAt: at(end).toISOString(), statusHistory: [] });
const shift = { enabled: true, startHour: 7, startMinute: 0, endHour: 15, endMinute: 0, breakMinutes: 30 };
const room = (overrides = {}) => ({ id: 'room', currentStepIndex: 0, weeklySchedule: { thursday: shift }, completedOperations: [], ...overrides });

test('half a shift is 50%, with the same proportional break adjustment as the daily overview', () => {
  assert.deepEqual(timelineUtilization(room({ completedOperations: [cycle(7, 11)] }), at(7), at(16), true), {
    workingMinutes: 450, occupiedMinutes: 225, utilizationPct: 50, utilizationAvailable: true,
  });
});

test('overtime is excluded and overlapping/duplicate cycles count just once', () => {
  const result = timelineUtilization(room({ completedOperations: [cycle(6, 9), cycle(8, 10), cycle(8, 10), cycle(14, 17)] }), at(7), at(18), true);
  assert.equal(result.utilizationPct, 50);
  assert.equal(result.occupiedMinutes, 225);
});

test('live occupation stops at now and does not include the estimate', () => {
  const result = timelineUtilization(room({ currentStepIndex: 2, operationStartedAt: at(7).toISOString(), estimatedEndTime: at(19).toISOString() }), at(7), at(9), true);
  assert.equal(result.utilizationPct, 25);
  const paused = timelineUtilization(room({ currentStepIndex: 2, operationStartedAt: at(7).toISOString(), isPaused: true, pausedAt: at(9).toISOString() }), at(7), at(12), true);
  assert.equal(paused.utilizationPct, 25);
});

test('valid empty history is zero; missing shift, unavailable history and invalid measurements are unknown', () => {
  assert.equal(timelineUtilization(room(), at(7), at(12), true).utilizationAvailable, true);
  assert.equal(timelineUtilization(room(), at(7), at(12), true).utilizationPct, 0);
  for (const [r, ready] of [
    [room({ weeklySchedule: undefined }), true], [room({ weeklySchedule: { thursday: { ...shift, enabled: false } } }), true],
    [room(), false], [room({ currentStepIndex: 2 }), true],
    [room({ currentStepIndex: 2, operationStartedAt: at(8).toISOString(), isPaused: true, pausedAt: null }), true],
    [room({ completedOperations: [{ startedAt: 'invalid', endedAt: at(9).toISOString() }] }), true],
  ]) assert.equal(timelineUtilization(r, at(7), at(12), ready).utilizationAvailable, false);
});

test('selected historical shift is used, including before the next operational day begins', () => {
  const r = room({ completedOperations: [cycle(7, 11)], weeklySchedule: { thursday: shift, friday: { ...shift, enabled: false } } });
  assert.equal(timelineUtilization(r, at(7), new Date(2026, 10, 6, 6), true).utilizationPct, 50);
  assert.equal(timelineUtilization(r, new Date(2026, 10, 6, 7), new Date(2026, 10, 6, 12), true).utilizationAvailable, false);
});

test('local shift boundaries remain correct on a daylight-saving change', () => {
  const day = new Date(2026, 2, 29, 7);
  const r = room({ weeklySchedule: { sunday: shift }, completedOperations: [{
    startedAt: new Date(2026, 2, 29, 7).toISOString(), endedAt: new Date(2026, 2, 29, 11).toISOString(),
  }] });
  assert.equal(timelineUtilization(r, day, new Date(2026, 2, 29, 16), true).utilizationPct, 50);
});

test('daily detail keeps the selected operational window instead of switching at midnight', () => {
  const r = room({ completedOperations: [cycle(6, 8), cycle(9, 10)] });
  const stats = dailyCycleStatistics(r, new Date(2026, 10, 6, 6), { startMs: at(7).getTime(), endMs: new Date(2026, 10, 6, 7).getTime() });
  assert.equal(stats.operations, 2);
  assert.equal(stats.durationMs, 2 * 60 * 60_000);
});

test('both plain-number columns open statistics without triggering the clinical row', () => {
  let opened = 0, stopped = 0;
  const rail = TimelineUtilizationCell({ roomName: 'Sál A', dailyMetrics: roomDailyMetrics(room(), at(12).getTime()), onOpen: () => opened++ });
  for (const button of rail.props.children) {
    button.props.onClick({ stopPropagation: () => stopped++ });
    button.props.onKeyDown({ key: 'Enter', stopPropagation: () => stopped++ });
  }
  assert.equal(opened, 2); assert.equal(stopped, 4);
  const html = renderToStaticMarkup(rail);
  assert.match(html, /Sál A · efektivita 0 % · otevřít denní přehled/);
  assert.match(html, /Sál A · prostoje 300 minut · otevřít denní přehled/);
  assert.match(html, /aria-hidden="true">0<\/span>/);
  assert.match(html, /aria-hidden="true">300<\/span>/);
  assert.doesNotMatch(html, /<svg|<circle|timeline-utilization-ring/, 'numbers are not enclosed in a chart or ring');
});

test('future and missing measurements display unknown values in both columns, not invented zeroes', () => {
  for (const props of [{}, { future: true, dailyMetrics: { efficiency: 80, idleMinutes: 60 } }]) {
    const rail = TimelineUtilizationCell({ roomName: 'Sál A', ...props });
    assert.ok(rail.props.children.every(button => button.props.disabled));
    const html = renderToStaticMarkup(rail);
    assert.match(html, /efektivita nedostupná/);
    assert.match(html, /prostoje nedostupné/);
    assert.equal((html.match(/>—<\/span>/g) ?? []).length, 2);
  }
});

test('an earlier configured shift counts measured work before the visible 07:00 axis', () => {
  const r = room({ weeklySchedule: { thursday: { ...shift, startHour: 6, endHour: 14 } }, completedOperations: [cycle(6, 8)] });
  assert.equal(timelineUtilization(r, at(7), at(12), true).utilizationPct, 25);
});


test('the right rail uses dashboard efficiency over elapsed time, not whole-shift capacity', () => {
  const r = room({ completedOperations: [cycle(7, 9), cycle(9, 11)] });
  const dailyMetrics = roomDailyMetrics(r, at(12).getTime());
  assert.equal(dailyMetrics.efficiency, 80);
  assert.equal(timelineUtilization(r, at(7), at(12), true).utilizationPct, 50);
  const html = renderToStaticMarkup(TimelineUtilizationCell({ roomName: 'Sál A', dailyMetrics }));
  assert.match(html, /efektivita 80 %/);
  assert.match(html, /podíl cyklů v uplynulé pracovní době/);
  assert.doesNotMatch(html, /50%/);
});

test('historical efficiency stays on the selected shift instead of today', () => {
  const r = room({ completedOperations: [cycle(7, 11)] });
  assert.equal(roomDailyMetrics(r, new Date(2026, 10, 6, 12).getTime()).efficiency, null);
  assert.equal(roomDailyMetrics(r, new Date(2026, 10, 6, 12).getTime(), '2026-11-05').efficiency, 50);
});

test('idle time is elapsed shift time without an active cycle, including gaps between completed cycles', () => {
  const r = room({ completedOperations: [cycle(7, 9)], operationStartedAt: at(9).toISOString(), currentStepIndex: 0 });
  assert.equal(roomDailyMetrics(r, at(12).getTime()).idleMinutes, 180, 'a leftover start timestamp without an active status must not occupy the room');
  const running = { ...r, currentStepIndex: 2, operationStartedAt: at(11).toISOString() };
  assert.equal(roomDailyMetrics(running, at(12).getTime()).idleMinutes, 120, 'a running status occupies time only since its actual start');
  assert.equal(roomDailyMetrics(running, at(16).getTime()).idleMinutes, 120, 'time after the working shift cannot increase idle minutes');
  const complete = { ...r, completedOperations: [cycle(7, 12)] };
  const html = renderToStaticMarkup(TimelineUtilizationCell({ roomName: 'Sál A', dailyMetrics: roomDailyMetrics(complete, at(12).getTime()) }));
  assert.match(html, /prostoje 0 minut/, 'a measured zero remains distinguishable from unavailable data');
});

test('the full two-column rail width is used by responsive timeline geometry', () => {
  const { utilizationWidthPx, UTILIZATION_WIDTH_CSS } = load('components/timeline/constants.ts');
  const original = Object.getOwnPropertyDescriptor(globalThis, 'getComputedStyle');
  try {
    assert.equal(utilizationWidthPx(null), 152);
    assert.equal(UTILIZATION_WIDTH_CSS, 'var(--tl-util-w, 152px)');
    for (const width of ['152px', '116px']) {
      globalThis.getComputedStyle = () => ({ getPropertyValue: () => width });
      assert.equal(utilizationWidthPx({}), parseFloat(width), 'both metrics are reserved beside the time axis');
    }
    globalThis.getComputedStyle = () => ({ getPropertyValue: () => '' });
    assert.equal(utilizationWidthPx({}), 152);
  } finally {
    if (original) Object.defineProperty(globalThis, 'getComputedStyle', original);
    else delete globalThis.getComputedStyle;
  }
});
