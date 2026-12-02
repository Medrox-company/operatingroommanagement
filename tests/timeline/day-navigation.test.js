import { LocalizedFunction } from '../helpers/localized-function.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
process.env.TZ = 'Europe/Prague';
function load(path, dependencies = {}) {
  const source = readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true } });
  const module = { exports: {} };
  new LocalizedFunction('require', 'module', 'exports', outputText)(name => {
    if (name.endsWith('.css')) return {};
    assert.ok(name in dependencies, `Unexpected import ${name}`); return dependencies[name];
  }, module, module.exports);
  return module.exports;
}
const model = load('lib/timeline-day.ts');
const { timelineDateFromKey, timelineDayWindow, shiftTimelineDay, timelineRecordedDay, timelinePlannedDay } = model;
const at = (day, hour, minute = 0) => new Date(2026, 9, day, hour, minute).toISOString();
const window = timelineDayWindow('2026-10-30');
const now = new Date(2026, 10, 1, 12).getTime();
const room = { id: 'room', name: 'Úplný název sálu', department: 'Obor', currentStepIndex: 2, isEmergency: true, isLocked: true, isEnhancedHygiene: true,
  patientCalledAt: at(31, 8), currentProcedure: { name: 'Dnešní výkon' }, staff: { doctor: { name: 'Dnešní lékař' } } };
const event = (id, type, stamp, step = null, name = null) => ({ id, operating_room_id: 'room', event_type: type, timestamp: stamp, step_index: step, step_name: name });
const cycle = { startedAt: at(30, 8), endedAt: at(30, 10), statusHistory: [{ stepIndex: 1, startedAt: at(30, 8), color: '#7C3AED' }] };

test('calendar navigation crosses months/years, validates dates and respects Prague DST', () => {
  assert.equal(shiftTimelineDay('2026-11-01', -1), '2026-10-31');
  assert.equal(shiftTimelineDay('2026-12-31', 1), '2027-01-01');
  assert.equal(shiftTimelineDay('2028-02-28', 1), '2028-02-29');
  assert.equal(shiftTimelineDay('1900-01-01', -1), '1900-01-01');
  assert.equal(shiftTimelineDay('9999-12-31', 1), '9999-12-31');
  for (const date of ['2026-02-30', '2026-13-01', '2026-1-1', 'invalid']) assert.equal(timelineDateFromKey(date), null);
  assert.equal(timelineDayWindow('2026-03-28').hours, 23);
  assert.equal(timelineDayWindow('2026-10-24').hours, 25);
  assert.equal(new Date(timelineDayWindow('2026-10-24').endMs).getHours(), 7);
});

test('recorded cycles deduplicate archive/log, retain actual phases and match explicit boundaries', () => {
  const events = [event('a', 'operation_start', at(30, 8), 1), event('b', 'step_change', at(30, 9), 2, 'Příjezd'),
    event('c', 'step_change', at(30, 10), 0, 'Výkon'), event('d', 'operation_end', at(30, 10))];
  const records = timelineRecordedDay([{ ...room, completedOperations: [cycle] }], [...events, events[0]], window, now).get('room');
  assert.equal(records.length, 1);
  assert.equal(records[0].cycle.endedAt, at(30, 10));
  assert.equal(records[0].statusHistory.length, 2);
  assert.equal(records[0].statusHistory[0].stepName, 'Příjezd');
  assert.equal(records[0].statusHistory[1].stepName, 'Výkon');
  assert.equal(records[0].statusHistory.some(phase => phase.stepIndex === 0), false);
  assert.ok(Math.abs(records[0].left - 100 / 24) < 1e-8);
  assert.deepEqual(cycle.statusHistory, [{ stepIndex: 1, startedAt: at(30, 8), color: '#7C3AED' }]);
});

test('overnight cycles clip to the selected window; unknown boundaries are never completions', () => {
  const events = [event('a', 'operation_start', at(29, 22), 1), event('b', 'step_change', at(30, 8), 2, 'Příjezd')];
  const record = timelineRecordedDay([room], events, window, now).get('room')[0];
  assert.equal(record.left, 0); assert.equal(record.width, 100);
  assert.equal(record.endedAt, null); assert.equal(record.cycle, undefined);
  assert.equal(record.observedUntil, new Date(window.endMs).toISOString());
  const orphan = timelineRecordedDay([room], [event('x', 'step_change', at(30, 9), 2)], window, now).get('room')[0];
  assert.equal(orphan.startKnown, false); assert.equal(orphan.cycle, undefined);
  assert.equal(timelineRecordedDay([room], events, timelineDayWindow('2026-11-02'), now).size, 0);
});

test('short consecutive cycles and the following open cycle are not merged by their near start times', () => {
  const first = { ...cycle, startedAt: at(30, 8), endedAt: at(30, 8, 1) };
  const second = { ...cycle, startedAt: at(30, 8, 1), endedAt: at(30, 8, 2) };
  const records = timelineRecordedDay([{ ...room, completedOperations: [first, second], operationStartedAt: at(30, 8, 2),
    statusHistory: [{ stepIndex: 2, startedAt: at(30, 8, 2) }] }], [], window, now).get('room');
  assert.equal(records.length, 3); assert.equal(records.filter(record => record.cycle).length, 2);
});

test('future plans use exact local times, exclude cancellation/invalid dates and preserve input', () => {
  const base = { id: 'plan', operating_room_id: 'room', status: 'PLANNED', scheduled_date: '2026-10-30', scheduled_time: '08:00', duration_minutes: 90 };
  const records = timelinePlannedDay([base, { ...base, id: 'cancel', status: 'CANCELLED' }, { ...base, id: 'bad', scheduled_time: '26:00' },
    { ...base, id: 'overflow', duration_minutes: 1e20 }, { ...base, id: 'next-day', scheduled_date: '2026-11-01' }], window).get('room');
  assert.equal(records.length, 1); assert.equal(records[0].kind, 'planned');
  assert.equal(new Date(records[0].startedAt).getHours(), 8);
  assert.equal(records[0].width, 90 / (24 * 60) * 100);
  assert.equal(base.scheduled_time, '08:00');
});

const icons = new Proxy({}, { get: () => props => React.createElement('svg', props) });
const { TimelineDayNavigation } = load('components/timeline/TimelineDayNavigation.tsx', { react: React, 'lucide-react': icons, '../../lib/timeline-day': model });
const nodes = node => React.isValidElement(node) ? [node, ...React.Children.toArray(node.props.children).flatMap(nodes)] : [];
test('day controls navigate both ways, validate the date picker, and return to the live day', () => {
  const changes = [];
  const tree = TimelineDayNavigation({ dateKey: '2026-10-31', live: false, future: false, onChange: key => changes.push(key), loading: false, onRefresh() {}, onFullscreen() {} });
  const button = name => nodes(tree).find(node => node.props['aria-label'] === name);
  button('Předchozí den').props.onClick(); button('Následující den').props.onClick(); button('Dnes — živá časová osa').props.onClick();
  button('Den časové osy').props.onInput({ currentTarget: { value: '2026-02-30' } });
  button('Den časové osy').props.onInput({ currentTarget: { value: '2026-11-02' } });
  assert.deepEqual(changes, ['2026-10-30', '2026-11-01', null, '2026-11-02']);
  assert.match(renderToStaticMarkup(tree), /Záznam/);
});

const Calendar = () => null;
const { TimelineDayMenu } = load('components/timeline/TimelineDayMenu.tsx', {
  react: { ...React, useMemo: calculate => calculate() }, 'lucide-react': icons,
  '../statistics/AppCharts': { GlassCalendar: Calendar }, '../../lib/timeline-day': model,
});
test('iOS glass calendar uses normalized dates, supports both directions and returns to the live operational day', () => {
  const changes = [];
  const tree = TimelineDayMenu({ dateKey: '2026-10-31', todayKey: '2026-11-01', live: false, future: false,
    loading: false, onChange: key => changes.push(key), onRefresh() {} });
  const elements = nodes(tree), calendar = elements.find(node => node.type === Calendar);
  assert.equal(calendar.props.noFuture, false);
  assert.equal(calendar.props.value.getHours(), 0, 'Selected date must match GlassCalendar midnight cells');
  assert.equal(calendar.props.today.getHours(), 0);
  assert.equal(model.timelineDateKey(calendar.props.minDate), '1900-01-01');
  elements.find(node => node.props['aria-label'] === 'Předchozí den').props.onClick();
  elements.find(node => node.props['aria-label'] === 'Následující den').props.onClick();
  calendar.props.onChange(new Date(2026, 10, 1));
  calendar.props.onChange(new Date(2026, 10, 2));
  assert.deepEqual(changes, ['2026-10-30', '2026-11-01', null, '2026-11-02']);
  assert.doesNotMatch(renderToStaticMarkup(tree), /type="date"/, 'iOS uses the application calendar rather than an unstyled native popup');
});

test('iOS day menu keeps errors actionable and respects the lower date bound', () => {
  let refreshed = 0;
  const tree = TimelineDayMenu({ dateKey: '1900-01-01', todayKey: '2026-11-01', live: false, future: false,
    loading: false, error: new Error('Data nejsou dostupná'), onChange() {}, onRefresh() { refreshed++; } });
  assert.equal(nodes(tree).find(node => node.props['aria-label'] === 'Předchozí den').props.disabled, true);
  const feedback = nodes(tree).find(node => node.props.role === 'alert');
  assert.match(renderToStaticMarkup(feedback), /Data nejsou dostupná/);
  nodes(feedback).find(node => node.type === 'button').props.onClick();
  assert.equal(refreshed, 1);
});

const constants = load('components/timeline/constants.ts');
const visibleRange = load('lib/timeline-visible-range.ts');
const { TimelineDatedRows } = load('components/timeline/TimelineDatedRows.tsx', { react: React,
  './TimelinePauseSegments': load('components/timeline/TimelinePauseSegments.tsx', { react: React }),
  './TimelineShiftEndMarker': load('components/timeline/TimelineShiftEndMarker.tsx', { react: React, '../../lib/timeline-visible-range': visibleRange }),
  './constants': constants,
  './TimelineUtilizationCell': load('components/timeline/TimelineUtilizationCell.tsx', { react: React }),
  '../../lib/mobile-room-display': load('lib/mobile-room-display.ts'),
  '../../lib/timeline-visible-range': visibleRange,
});

test('recorded and future rows display the saved shift end even without procedures', () => {
  const scheduled = { ...room, weeklySchedule: { friday: { enabled: true, startHour: 7, startMinute: 0, endHour: 16, endMinute: 45 } } };
  for (const future of [false, true]) {
    const markup = renderToStaticMarkup(React.createElement(TimelineDatedRows, {
      rooms: [scheduled], records: new Map(), window, statuses: [], density: 'auto', rowHeight: 80,
      future, loading: false, setHovered() {}, onCompleted() {},
    }));
    assert.match(markup, /class="timeline-work-end-chip"[^>]*aria-label="Konec směny 16:45"[^>]*>16:45<\/time>/);
  }
});
test('historický pokračující výkon má jednoduchý popis a skutečné časy ponechá v detailu', () => {
  const overnight = { ...cycle, startedAt: at(29, 23) };
  let opened;
  const tree = TimelineDatedRows({ rooms: [room], records: timelineRecordedDay([{ ...room, completedOperations: [overnight] }], [], window, now),
    window, statuses: [{}, { name: 'Příjezd', color: '#7C3AED' }], density: 'auto', rowHeight: 80,
    future: false, loading: false, setHovered() {}, onCompleted: (_room, value) => { opened = value; } });
  const label = nodes(tree).find(node => node.props.className === 'timeline-dated-block__label');
  assert.equal(renderToStaticMarkup(label), '<span class="timeline-dated-block__label">Pokračující výkon</span>');
  nodes(tree).find(node => node.type === 'button').props.onClick();
  assert.deepEqual(opened, overnight);
});
test('historical rows preserve names/phases and clear today’s clinical flags before opening a confirmed cycle', () => {
  let opened;
  const records = timelineRecordedDay([{ ...room, completedOperations: [cycle] }], [], window, now);
  const tree = TimelineDatedRows({ rooms: [room], records, window, statuses: [{}, { name: 'Příjezd', color: '#7C3AED' }], density: 'auto', rowHeight: 80,
    future: false, loading: false, setHovered() {}, onCompleted: (...args) => { opened = args; } });
  const html = renderToStaticMarkup(tree);
  assert.match(html, /Úplný název sálu/); assert.match(html, /#7C3AED/);
  assert.doesNotMatch(html, /Dnešní výkon|Dnešní lékař|Stav nouze|Uzamčeno|data-team-role/);
  nodes(tree).find(node => node.type === 'button').props.onClick();
  assert.equal(opened[0].isEmergency, false); assert.equal(opened[0].isLocked, false);
  assert.equal(opened[0].isEnhancedHygiene, false); assert.equal(opened[0].currentProcedure, undefined);
  assert.deepEqual(opened[1], cycle);
});

test('finished cycle shows just its time range with contrast from the widest phase', () => {
  const operation = { ...cycle, statusHistory: [...cycle.statusHistory, { stepIndex: 2, startedAt: at(30, 8, 15) }] };
  const records = timelineRecordedDay([{ ...room, completedOperations: [operation] }], [], window, now);
  const tree = TimelineDatedRows({ rooms: [room], records, window, statuses: [{}, { color: '#111827' }, { color: '#FFC45B' }],
    density: 'auto', rowHeight: 80, future: false, loading: false, setHovered() {}, onCompleted() {} });
  const lane = nodes(tree).find(node => node.props.className === 'timeline-dated-block__label-lane');
  assert.equal(lane.props.style.left, '12.5%');
  assert.equal(lane.props.style['--dated-label-light'], '#05070F');
  assert.equal(renderToStaticMarkup(lane.props.children), '<span class="timeline-dated-block__time">08:00–10:00</span>');
  assert.match(nodes(tree).find(node => node.type === 'button').props['aria-label'], /Dokončený cyklus · 08:00–10:00/);
});

test('dated data is tenant/date keyed, clears previous-day data and uses full paginated history', async () => {
  let hospital = 'one', calls = [], last;
  const hook = load('hooks/useTimelineDayData.ts', {
    swr: { __esModule: true, default: (key, fetcher, options) => { last = { key, fetcher, options }; return {}; } },
    '../contexts/HospitalContext': { useHospital: () => ({ activeHospitalId: hospital, tokenRevision: 2, loading: false }) },
    '../lib/timeline-day': model,
    '../lib/db': { fetchStatusHistory: async options => { calls.push(options); return []; }, fetchTimelineSchedules: async options => { calls.push(options); return []; } },
  }).useTimelineDayData;
  hook(window, false); assert.equal(last.key[1], 'one'); assert.equal(last.options.keepPreviousData, false);
  await last.fetcher(); assert.equal(calls[0].all, true); assert.equal(calls[0].toDate.getTime(), window.endMs - 1);
  hospital = 'two'; hook(timelineDayWindow('2026-11-02'), true); assert.equal(last.key[1], 'two');
  await last.fetcher(); assert.equal(calls[1].hospitalId, 'two'); assert.equal(calls[1].fromDate, '2026-11-01');
  hook(null, false); assert.equal(last.key, null);
});

test('unavailable day data is a retriable error rather than a successful empty day', async () => {
  let fetcher;
  const hook = load('hooks/useTimelineDayData.ts', {
    swr: { __esModule: true, default: (_key, next) => { fetcher = next; return {}; } },
    '../contexts/HospitalContext': { useHospital: () => ({ activeHospitalId: 'one', tokenRevision: 1, loading: false }) },
    '../lib/timeline-day': model, '../lib/db': { fetchStatusHistory: async () => null, fetchTimelineSchedules: async () => null },
  }).useTimelineDayData;
  hook(window, false); await assert.rejects(fetcher(), /Záznamy.*nepodařilo/);
  hook(window, true); await assert.rejects(fetcher(), /Plán.*nepodařilo/);
});
