import { LocalizedFunction } from '../helpers/localized-function.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

function load(path, deps = {}) {
  const source = readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true,
  } });
  const module = { exports: {} };
  new LocalizedFunction('require', 'exports', 'module', outputText)(name => {
    assert.ok(name in deps, name); return deps[name];
  }, module.exports, module);
  return module.exports;
}
const { timelinePauseIntervals, timelinePausesByRoom } = load('lib/timeline-pauses.ts');
const { TimelinePauseSegments } = load('components/timeline/TimelinePauseSegments.tsx', { react: React });
const at = (hour, minute = 0) => Date.parse(`2026-11-05T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+01:00`);
const event = (type, hour, minute = 0, room = 'a', extra = {}) => ({ id: `${room}:${type}:${hour}:${minute}`,
  operating_room_id: room, event_type: type, timestamp: new Date(at(hour, minute)).toISOString(), ...extra });
const pause = (startMs, endMs, ongoing = false) => ({ startMs, endMs, ongoing });

test('recorded pauses survive resume, further phase changes, cycle completion and a fresh history read', () => {
  const events = [event('operation_start', 8), event('pause', 9), event('resume', 9, 15),
    event('step_change', 10, 0, 'a', { step_index: 3 }), event('pause', 10, 15), event('resume', 10, 30), event('operation_end', 11)];
  const expected = [pause(at(9), at(9, 15)), pause(at(10, 15), at(10, 30))];
  assert.deepEqual(timelinePauseIntervals(events, at(12), { isPaused: false }), expected);
  assert.deepEqual(timelinePauseIntervals(structuredClone(events), at(18)), expected);
});

test('repeated realtime events, reversed delivery and duplicate pause/resume actions do not duplicate time', () => {
  const events = [event('resume', 9, 15), event('pause', 9, 2), event('pause', 9), event('pause', 9), event('resume', 9, 16)];
  const copy = structuredClone(events);
  assert.deepEqual(timelinePauseIntervals(events, at(12)), [pause(at(9), at(9, 15))]);
  assert.deepEqual(events, copy);
});

test('live pausedAt fills the realtime delay and grows only as far as now', () => {
  const room = { isPaused: true, pausedAt: new Date(at(9)).toISOString() };
  assert.deepEqual(timelinePauseIntervals([], at(9, 15), room), [pause(at(9), at(9, 15), true)]);
  assert.deepEqual(timelinePauseIntervals([event('pause', 9)], at(9, 30), room), [pause(at(9), at(9, 30), true)]);
  assert.deepEqual(timelinePauseIntervals([event('pause', 9)], at(9, 30), { isPaused: false }), [], 'a resume snapshot must not leave a stale open pause');
});

test('cycle termination closes an open pause, and a stale paused snapshot cannot reopen it', () => {
  for (const stop of [event('operation_end', 10), event('operation_completed', 10), event('step_change', 10, 0, 'a', { step_index: 0 })]) {
    assert.deepEqual(timelinePauseIntervals([event('pause', 9), stop], at(12), { isPaused: true, pausedAt: new Date(at(9)).toISOString() }), [pause(at(9), at(10))]);
  }
});

test('missing/invalid starts, unmatched resumes and future events never invent pause time', () => {
  assert.deepEqual(timelinePauseIntervals([event('resume', 9), event('pause', 13), { ...event('pause', 8), timestamp: 'invalid' }], at(12)), []);
  assert.deepEqual(timelinePauseIntervals([], at(12), { isPaused: true }), []);
  assert.deepEqual(timelinePauseIntervals([], at(12), { isPaused: true, pausedAt: new Date(at(13)).toISOString() }), []);
  assert.deepEqual(timelinePauseIntervals([event('pause', 9)], NaN), []);
});

test('room grouping keeps independent intervals and includes a new live pause before any history arrives', () => {
  const grouped = new Map([['a', [event('pause', 9), event('resume', 10)]], ['b', [event('pause', 10, 0, 'b'), event('resume', 11, 0, 'b')]]]);
  const result = timelinePausesByRoom(grouped, at(12), [{ id: 'c', isPaused: true, pausedAt: new Date(at(11)).toISOString() }]);
  assert.deepEqual(result.get('a'), [pause(at(9), at(10))]);
  assert.deepEqual(result.get('b'), [pause(at(10), at(11))]);
  assert.deepEqual(result.get('c'), [pause(at(11), at(12), true)]);
});

test('rendered pause is clipped at 07:00 and the visible right edge, keeping its actual recorded time', () => {
  const intervals = [pause(at(6, 30), at(7, 30)), pause(at(8, 30), at(10)), pause(at(12), at(13))];
  const markup = renderToStaticMarkup(React.createElement(TimelinePauseSegments, { intervals, windowStartMs: at(7), windowEndMs: at(9), roomName: 'Sál A' }));
  assert.equal((markup.match(/class="timeline-operation-block timeline-pause-block"/g) ?? []).length, 2);
  assert.match(markup, /left:0%;width:25%/);
  assert.match(markup, /left:75%;width:25%/);
  assert.match(markup, /Pauza · 06:30–07:30 · 60 min/);
  assert.doesNotMatch(markup, /NaN|Infinity|12:00/);
});

test('an ongoing pause has a distinct label and never fills the estimated future part of the timeline', () => {
  const markup = renderToStaticMarkup(React.createElement(TimelinePauseSegments, {
    intervals: [pause(at(8), at(9), true)], windowStartMs: at(7), windowEndMs: at(11), roomName: 'Sál A', live: true,
  }));
  assert.match(markup, /left:25%;width:25%/);
  assert.match(markup, /data-pause-ongoing="true"/);
  assert.match(markup, /08:00–nyní · 60 min/);
});
