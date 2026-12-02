import { LocalizedFunction } from '../helpers/localized-function.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// Řádek sálu byl vyjmut z TimelineModule do vlastní komponenty. Tento test ho
// skutečně vykreslí — neověřuje jen to, že projde typová kontrola. Zároveň
// hlídá dvě vlastnosti, na kterých ten refaktor stojí:
//   1. komponenta nemá vlastní stav ani hooky (čistá funkce props),
//   2. nepřitáhla si žádnou runtime závislost na databázi ani React kontextech.

const load = (path, requireStub) => {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    fileName: path.split('/').pop(),
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true },
  });
  const module = { exports: {} };
  new LocalizedFunction('require', 'exports', 'module', outputText)(requireStub, module.exports, module);
  return module.exports;
};

const DAY_KEYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const schedule = () => Object.fromEntries(DAY_KEYS.map(day => [day, {
  enabled: true, startHour: 7, startMinute: 0, endHour: 15, endMinute: 30, breakMinutes: 30,
}]));

// Atrapy propouštějí className, style a title — barvy a rozměry řádku jsou
// součástí toho, co se testuje.
const stubComponent = tag => ({ children, className, style, title }) =>
  React.createElement(tag === 'div' ? 'div' : 'span', { 'data-stub': tag, className, style, title }, children ?? null);
const constants = load('../../components/timeline/constants.ts', name => { throw new Error(`constants nemá mít závislost: ${name}`); });
const utils = load('../../components/timeline/utils.ts', name => {
  if (name === './constants') return constants;
  throw new Error(`utils nemá mít závislost: ${name}`);
});
const warningLabels = load('../../lib/timeline-operational-warnings.ts', name => {
  throw new Error(`Upozornění nemají mít runtime závislost: ${name}`);
});
const unusedMinutes = load('../../lib/timeline-unused-minutes.ts', name => {
  if (name === '../types') return { DEFAULT_DAILY_BREAK_MINUTES: 30 };
  throw new Error(`Výpočet nevyužitých minut nemá mít runtime závislost: ${name}`);
});

const utilizationCell = load('../../components/timeline/TimelineUtilizationCell.tsx', name => {
  if (name === 'react') return React;
  throw new Error(name);
});
const pauseSegments = load('../../components/timeline/TimelinePauseSegments.tsx', name => {
  if (name === 'react') return React;
  throw new Error(name);
});
const pauseHelpers = load('../../lib/timeline-pauses.ts', name => { throw new Error(name); });
const visibleRange = load('../../lib/timeline-visible-range.ts', name => { throw new Error(name); });
const shiftEndMarker = load('../../components/timeline/TimelineShiftEndMarker.tsx', name => {
  if (name === 'react') return React;
  if (name === '../../lib/timeline-visible-range') return visibleRange;
  throw new Error(name);
});
const allowed = {
  './TimelinePauseSegments': pauseSegments,
  './TimelineShiftEndMarker': shiftEndMarker,
  '../../lib/timeline-pauses': pauseHelpers,
  './TimelineUtilizationCell': utilizationCell,
  react: React,
  'framer-motion': {
    motion: new Proxy({}, { get: (_t, key) => stubComponent(String(key)) }),
    AnimatePresence: stubComponent('div'),
  },
  'lucide-react': new Proxy({}, { get: () => stubComponent('span') }),
  '../../types': { DEFAULT_WEEKLY_SCHEDULE: schedule(), DEFAULT_DAILY_BREAK_MINUTES: 30 },
  '../RoomSpecialtyBadge': { TimelineRoomSpecialtyStrip: stubComponent('span') },
  './constants': constants,
  './utils': utils,
  '../../lib/timeline-visible-range': visibleRange,
  '../../lib/timeline-operational-warnings': warningLabels,
  '../../lib/timeline-unused-minutes': unusedMinutes,
  '../../lib/acute-cycle-links': load('../../lib/acute-cycle-links.ts', name => {
    throw new Error(`Párování akutního cyklu nemá mít runtime závislost: ${name}`);
  }),
  './CompletedAcuteCycleLabel': {
    CompletedAcuteCycleLabel: stubComponent('span'), completedAcuteCycleDescription: () => '',
  },
};

const { TimelineRoomRow } = load('../../components/timeline/TimelineRoomRow.tsx', name => {
  if (name in allowed) return allowed[name];
  assert.fail(`Řádek sálu si přitáhl neočekávanou runtime závislost: ${name}`);
});

const at = (hour, minute = 0) => new Date(2026, 8, 28, hour, minute);
const currentTime = at(11, 30);

const status = (name, order) => ({ id: `s${order}`, name, title: name, order_index: order, color: '#38BDF8', accent_color: '#38BDF8' });
const activeStatuses = [status('Sál připraven', 0), status('Příprava', 1), status('Výkon', 2), status('Úklid', 3)];

const room = (overrides = {}) => ({
  id: 'sal-1',
  name: 'PCHO SÁL Č.2',
  department: 'CHIR',
  currentStepIndex: 2,
  isEmergency: false,
  isLocked: false,
  isPaused: false,
  isSeptic: false,
  operationStartedAt: at(9).toISOString(),
  phaseStartedAt: at(10).toISOString(),
  estimatedEndTime: at(13).toISOString(),
  statusHistory: [],
  completedOperations: [],
  weeklySchedule: schedule(),
  staff: {},
  ...overrides,
});

test('a scheduled room displays its shift end in every row, including without a running cycle', () => {
  const markup = renderToStaticMarkup(React.createElement(TimelineRoomRow, props({
    roomIndex: 4, room: room({ currentStepIndex: 0 }),
  })));
  assert.match(markup, /class="timeline-work-end-chip"[^>]*aria-label="Konec směny 15:30"[^>]*>15:30<\/time>/);
});

const props = (overrides = {}) => ({
  room: room(),
  warnings: [],
  roomIndex: 0,
  currentTime,
  dayWindowStartMs: at(7).getTime(),
  TIMELINE_HOURS: 17,
  rowHeight: 48,
  density: 'auto',
  showSummary: false,
  activeStatuses,
  statusByOrderIndex: Object.fromEntries(activeStatuses.map(item => [item.order_index, item])),
  currentSpecialties: new Map(),
  roomUtilization: { rows: [{ id: 'sal-1', utilizationPct: 64, operations: 3, occupiedMinutes: 260 }] },
  getTimePercentForTimeline: (date, start) => (date.getTime() - start.getTime()) / (17 * 3600_000) * 100,
  getOperationPosition: () => ({ leftPct: 10, widthPct: 20, visible: true }),
  getRemainingTime: () => '1h 30m',
  getAroPosition: () => null,
  getOvertimeInfo: () => undefined,
  utilColor: () => '#34D399',
  openLiveRoom: () => {},
  openCompletedCycle: () => {},
  setStatsRoomId: () => {},
  setHoveredOp: () => {},
  ...overrides,
});

const elementPaths = (node, ancestors = []) => {
  if (!React.isValidElement(node)) return [];
  const path = [...ancestors, node];
  return [path, ...React.Children.toArray(node.props.children).flatMap(child => elementPaths(child, path))];
};
const clickPath = path => {
  let stopped = false;
  for (const node of [...path].reverse()) {
    node.props.onClick?.({ stopPropagation() { stopped = true; } });
    if (stopped) break;
  }
};
const testCycle = (hour = 8) => ({
  startedAt: at(hour).toISOString(), endedAt: at(hour + 1).toISOString(),
  statusHistory: [
    { stepIndex: 1, startedAt: at(hour).toISOString(), stepName: 'Příprava' },
    { stepIndex: 2, startedAt: at(hour, 10).toISOString(), stepName: 'Výkon' },
    { stepIndex: 3, startedAt: at(hour, 50).toISOString(), stepName: 'Úklid' },
  ],
});

test('dynamické měřítko zarovná začátek, konec a šrafování aktuálního cyklu', () => {
  const { timelinePercent, timelinePosition } = allowed['../../lib/timeline-visible-range'];
  const range = { startMs: at(6, 15).getTime(), endMs: at(15, 30).getTime() };
  const tree = TimelineRoomRow(props({
    dayWindowStartMs: range.startMs,
    TIMELINE_HOURS: 9.25,
    getTimePercentForTimeline: date => timelinePercent(date.getTime(), range),
    getOperationPosition: (start, end) => timelinePosition(start.getTime(), end.getTime(), range),
    room: room({ statusHistory: testCycle(9).statusHistory }),
  }));
  const nodes = elementPaths(tree).map(path => path.at(-1));
  const bar = nodes.find(node => node.props.className?.includes('timeline-operation-live'));
  const projection = nodes.find(node => node.props.className === 'timeline-operation-projection');
  const left = Number.parseFloat(bar.props.style.left), width = Number.parseFloat(bar.props.style.width);
  const projectedNow = left + width * Number.parseFloat(projection.props.style.left) / 100;
  assert.ok(Math.abs(left - timelinePercent(at(9).getTime(), range)) < 1e-8);
  assert.ok(Math.abs(left + width - timelinePercent(at(13).getTime(), range)) < 1e-8);
  assert.ok(Math.abs(projectedNow - timelinePercent(currentTime.getTime(), range)) < 1e-8);
});

test('popisky osy zachovají čtvrthodinu, půlnoc a mezery na úzké obrazovce', () => {
  const { TimelineAxisHeader } = load('../../components/timeline/TimelineAxisHeader.tsx', name => {
    if (name === 'react') return React;
    if (name === 'lucide-react') return { Minimize2: () => null };
    if (name === '../LiveClock') return () => null;
    if (name === './constants') return constants;
    if (name === './utils') return utils;
    throw new Error(name);
  });
  const { timelineMarkers } = allowed['../../lib/timeline-visible-range'];
  const labels = (startMs, endMs, axisWidth) => elementPaths(TimelineAxisHeader({
    windowStartMs: startMs, TIMELINE_HOURS: (endMs - startMs) / 3600000,
    TIME_MARKERS: timelineMarkers({ startMs, endMs }), axisWidth, zoom: 1,
    statusFilter: 'all', setStatusFilter: () => {}, timelineRef: { current: null },
  })).map(path => path.at(-1)).filter(node => node.props.className?.includes('timeline-hour-label'))
    .map(node => node.props.children);
  assert.deepEqual(labels(at(23, 30).getTime(), at(28).getTime(), 900), ['23:30', '0', '1', '2', '3']);
  const narrow = labels(at(6, 30).getTime(), at(14, 45).getTime(), 278);
  assert.equal(narrow[0], '6:30');
  assert.ok(!narrow.includes('8'), 'První delší popisek nesmí splývat se sousední hodinou');
  assert.ok(narrow.includes('10'));
});

test('projekce aktuálního cyklu používá předaný čas osy, nikoli systémové hodiny', t => {
  let wallClock = at(11, 30).getTime();
  t.mock.method(Date, 'now', () => wallClock);
  const input = props({ room: room({ statusHistory: testCycle(9).statusHistory }) });
  const render = () => renderToStaticMarkup(React.createElement(TimelineRoomRow, input));
  const reference = render();
  const forecast = elementPaths(TimelineRoomRow(input))
    .map(path => path.at(-1)).find(node => node.props.className === 'timeline-operation-projection');
  assert.ok(Math.abs(Number.parseFloat(forecast?.props.style.left) - 62.5) < 1e-9);
  assert.ok(Math.abs(Number.parseFloat(forecast?.props.style.width) - 37.5) < 1e-9);
  for (const clock of [at(7), at(14), new Date(2027, 0, 1)]) {
    wallClock = clock.getTime();
    assert.equal(render(), reference, 'Stejné props musí zachovat polohu fází i rozlišení skutečnosti od projekce');
  }
});

test('chybějící začátek cyklu se odvozuje od času osy i při odlišných systémových hodinách', t => {
  let wallClock = at(11, 30).getTime();
  t.mock.method(Date, 'now', () => wallClock);
  for (const estimatedEndTime of [at(13).toISOString(), null]) {
    const input = props({ room: room({
      operationStartedAt: null, phaseStartedAt: null, estimatedEndTime,
      statusHistory: [{ stepIndex: 2, startedAt: at(11).toISOString(), stepName: 'Výkon' }],
    }) });
    const render = () => renderToStaticMarkup(React.createElement(TimelineRoomRow, input));
    const reference = render();
    const forecast = elementPaths(TimelineRoomRow(input))
      .map(path => path.at(-1)).find(node => node.props.className === 'timeline-operation-projection');
    if (estimatedEndTime) {
      assert.ok(Math.abs(Number.parseFloat(forecast?.props.style.left) - 25) < 1e-9, 'Výchozí začátek je 30 minut před časem osy');
    } else {
      assert.equal(forecast, undefined, 'Bez uloženého odhadu se projekce nevymýšlí');
    }
    for (const clock of [at(7), at(14)]) {
      wallClock = clock.getTime();
      assert.equal(render(), reference);
    }
  }
});

test('šrafování začíná v aktuálním čase i při oříznutí cyklu na začátek dne', () => {
  for (const statusHistory of [[], testCycle(6).statusHistory]) {
    const tree = TimelineRoomRow(props({ room: room({
      operationStartedAt: at(6).toISOString(), estimatedEndTime: at(13).toISOString(), statusHistory,
    }) }));
    const projections = elementPaths(tree).map(path => path.at(-1))
      .filter(node => node.props.className === 'timeline-operation-projection');
    assert.equal(projections.length, 1, 'Historie i fallback mají jedinou projekci');
    assert.equal(projections[0].props.style.left, '75%');
    assert.equal(projections[0].props.style.width, '25%');
  }
});

test('cyklus před 07:00 má jen popis Pokračující výkon a zachová otevření skutečného detailu', () => {
  for (const hour of [-2, 6, 7]) {
    const calls = [];
    const tree = TimelineRoomRow(props({ room: room({ operationStartedAt: at(hour).toISOString() }),
      openLiveRoom: id => calls.push(id),
    }));
    const path = elementPaths(tree).find(path => path.at(-1).props.className?.includes('timeline-operation-live'));
    const blockNodes = elementPaths(path.at(-1)).map(path => path.at(-1));
    const label = blockNodes.find(node => node.props.className === 'timeline-operation-label');
    assert.equal(label.props.children, hour < 7 ? 'Pokračující výkon' : 'Výkon');
    assert.equal(blockNodes.some(node => node.props.className?.includes('timeline-remaining-pill')), hour >= 7);
    if (hour < 7) assert.equal(path.at(-1).props.style.left, '0%');
    clickPath(path);
    assert.deepEqual(calls, ['sal-1']);
  }
});

test('dokončený noční cyklus ořízne fáze na 07:00 a zachová jejich skutečné proporce', () => {
  const { timelinePosition } = allowed['../../lib/timeline-visible-range'];
  const range = { startMs: at(7).getTime(), endMs: at(15).getTime() };
  const cycle = { startedAt: at(5).toISOString(), endedAt: at(9).toISOString(), statusHistory: [
    { stepIndex: 1, startedAt: at(5).toISOString(), stepName: 'Před hranicí dne' },
    { stepIndex: 2, startedAt: at(6).toISOString(), stepName: 'Výkon' },
    { stepIndex: 3, startedAt: at(8).toISOString(), stepName: 'Úklid' },
  ] };
  const tree = TimelineRoomRow(props({ room: room({ currentStepIndex: 0, completedOperations: [cycle] }),
    TIMELINE_HOURS: 8,
    getOperationPosition: (start,end) => timelinePosition(start.getTime(),end.getTime(),range),
  }));
  const block = elementPaths(tree).map(path => path.at(-1)).find(node => node.props.className?.includes('timeline-operation-completed'));
  assert.equal(block.props.style.left,'0%');
  assert.equal(block.props.style.width,'25%');
  const segments = elementPaths(block).map(path => path.at(-1)).filter(node => node.props.className?.includes('timeline-phase-segment'));
  assert.deepEqual(segments.map(node => [node.props.title,node.props.style.left,node.props.style.width]),[['Výkon','0%','50%'],['Úklid','50%','50%']]);
  assert.match(renderToStaticMarkup(block),/Pokračující výkon/);
  assert.equal(cycle.startedAt,at(5).toISOString());
});

test('pauza pokračujícího cyklu je zarovnaná k oříznutému začátku osy', () => {
  const tree = TimelineRoomRow(props({ room: room({ operationStartedAt: at(6).toISOString(),
    isPaused: true, pausedAt: at(10).toISOString(), estimatedEndTime: at(13).toISOString(),
  }) }));
  const layer = elementPaths(tree).map(path => path.at(-1)).find(node => node.type === pauseSegments.TimelinePauseSegments);
  const pause = elementPaths(pauseSegments.TimelinePauseSegments(layer.props)).map(path => path.at(-1)).find(node => node.props.className?.includes('timeline-pause-block'));
  assert.ok(Math.abs(parseFloat(pause.props.style.left) - 3 / 17 * 100) < 1e-8);
  assert.ok(Math.abs(parseFloat(pause.props.style.width) - 1.5 / 17 * 100) < 1e-8);
  assert.match(pause.props['aria-label'], /Pauza.*90 min/);
});

test('projekce nepokračuje po odhadu, do minulosti ani za konec viditelného dne', () => {
  for (const estimatedEndTime of [at(10).toISOString(), currentTime.toISOString(), 'invalid', null]) {
    const tree = TimelineRoomRow(props({ room: room({ estimatedEndTime }) }));
    assert.equal(elementPaths(tree).filter(path => path.at(-1).props.className === 'timeline-operation-projection').length, 0);
  }
  const tree = TimelineRoomRow(props({ room: room({ operationStartedAt: at(6).toISOString(), estimatedEndTime: at(34).toISOString() }),
    TIMELINE_HOURS: 24,
    getTimePercentForTimeline: (date, start) => (date.getTime() - start.getTime()) / (24 * 3600_000) * 100,
  }));
  const projection = elementPaths(tree).map(path => path.at(-1))
    .find(node => node.props.className === 'timeline-operation-projection');
  assert.equal(projection.props.style.left, '18.75%');
  assert.equal(projection.props.style.width, '81.25%');
});

test('název sálu otevře pouze denní souhrn v běžném, souhrnném i nouzovém řádku', () => {
  for (const mode of [{}, { showSummary: true }, { room: room({ isEmergency: true }) }]) {
    const calls = [];
    const tree = TimelineRoomRow(props({ ...mode,
      setStatsRoomId: id => calls.push(['day', id]), openLiveRoom: id => calls.push(['live', id]),
    }));
    const label = elementPaths(tree).find(path => path.at(-1).props['aria-label']?.startsWith('Celodenní souhrn sálu'));
    clickPath(label);
    assert.deepEqual(calls, [['day', 'sal-1']]);
  }
});

test('libovolná fáze, okraj i prázdná plocha dokončeného bloku otevře tentýž celý cyklus', () => {
  const cycles = [testCycle(8), testCycle(10)];
  const calls = [];
  const tree = TimelineRoomRow(props({ room: room({ currentStepIndex: 0, completedOperations: cycles }),
    getOperationPosition: () => ({ left: 10, width: 20 }),
    openCompletedCycle: (selectedRoom, cycle) => calls.push([selectedRoom.id, cycle]),
    openLiveRoom: () => assert.fail('Dokončený cyklus nesmí otevřít aktuální sál'),
    setStatsRoomId: () => assert.fail('Kliknutí na cyklus nesmí probublat na denní souhrn'),
  }));
  const paths = elementPaths(tree);
  const blocks = paths.filter(path => path.at(-1).props.className?.includes('timeline-operation-completed'));
  assert.equal(blocks.length, 2);
  blocks.forEach((block, index) => {
    const allParts = paths.filter(path => path.includes(block.at(-1)));
    for (const part of allParts) {
      calls.length = 0;
      clickPath(part);
      assert.deepEqual(calls, [['sal-1', cycles[index]]]);
    }
    for (const key of ['Enter', ' ']) {
      calls.length = 0;
      let stopped = false;
      let prevented = false;
      block.at(-1).props.onKeyDown({ key, stopPropagation() { stopped = true; }, preventDefault() { prevented = true; } });
      assert.equal(stopped && prevented, true);
      assert.deepEqual(calls, [['sal-1', cycles[index]]]);
    }
    assert.equal(allParts.filter(path => path.at(-1).props.role === 'button').length, 1,
      'Jeden cyklus má jediný focusovatelný vstup; fáze nejsou samostatná tlačítka');
  });
});

test('i dokončený blok bez historie otevře vybraný cyklus, ne aktuální sál', () => {
  const cycle = { ...testCycle(), statusHistory: [] };
  const calls = [];
  const tree = TimelineRoomRow(props({ room: room({ completedOperations: [cycle] }),
    getOperationPosition: () => ({ left: 10, width: 20 }),
    openCompletedCycle: (_room, selected) => calls.push(selected),
  }));
  clickPath(elementPaths(tree).find(path => path.at(-1).props.className?.includes('timeline-operation-completed')));
  assert.deepEqual(calls, [cycle]);
});

test('minulé i aktuální fáze živého bloku otevřou stejný živý cyklus', () => {
  const calls = [];
  const tree = TimelineRoomRow(props({ room: room({ statusHistory: testCycle(9).statusHistory }),
    getOperationPosition: () => ({ left: 10, width: 20 }),
    openLiveRoom: id => calls.push(id), openCompletedCycle: () => assert.fail('Živý cyklus není archivní snímek'),
  }));
  const paths = elementPaths(tree);
  const block = paths.find(path => path.at(-1).props['aria-label']?.startsWith('Statistiky celého probíhajícího cyklu'));
  assert.ok(block, 'Živý blok musí být interaktivní jako celek');
  for (const part of paths.filter(path => path.includes(block.at(-1)))) {
    calls.length = 0;
    clickPath(part);
    assert.deepEqual(calls, ['sal-1']);
  }
});

test('souhrnné zobrazení rovněž otevírá celý cyklus z každé jeho fáze', () => {
  const cycle = testCycle();
  const calls = [];
  const tree = TimelineRoomRow(props({ room: room({ completedOperations: [cycle], statusHistory: cycle.statusHistory }),
    showSummary: true,
    getTimePercentForTimeline: (date, start) => (date.getTime() - start.getTime()) / 60_000,
    openCompletedCycle: (_room, selected) => calls.push(selected),
    openLiveRoom: id => calls.push(id),
  }));
  const segments = elementPaths(tree).filter(path => String(path.at(-1).key).includes('sum-'));
  assert.ok(segments.length > 1);
  for (const segment of segments) {
    calls.length = 0;
    clickPath(segment);
    assert.equal(calls.length, 1);
    assert.ok(calls[0] === cycle || calls[0] === 'sal-1');
  }
});

test('řádek sálu se vykreslí z reálných props a ukáže název sálu i aktuální fázi', () => {
  const markup = renderToStaticMarkup(React.createElement(TimelineRoomRow, props()));
  assert.match(markup, /PCHO SÁL Č\.2/, 'Název sálu musí zůstat v značkování');
  assert.ok(markup.length > 500, 'Řádek nesmí skončit jako prázdný fragment');
});

test('vykreslení je deterministické — řádek si nedrží ani nemění žádný stav', () => {
  const first = renderToStaticMarkup(React.createElement(TimelineRoomRow, props()));
  const second = renderToStaticMarkup(React.createElement(TimelineRoomRow, props()));
  assert.equal(first, second, 'Dvě vykreslení se stejnými props musí dát shodné značkování');
});

test('volný, uzamčený a nouzový sál se vykreslí bez výjimky', () => {
  for (const overrides of [
    { currentStepIndex: 0, roomNumber: 0 },
    { isLocked: true, roomNumber: 0 },
    { isEmergency: true, roomNumber: 0 },
    { isPaused: true, pausedAt: at(11).toISOString() },
    { currentStepIndex: 3 },
  ]) {
    const markup = renderToStaticMarkup(React.createElement(TimelineRoomRow, props({ room: room(overrides) })));
    assert.match(markup, /PCHO SÁL Č\.2/, `Stav ${JSON.stringify(overrides)} musí zůstat vykreslitelný`);
  }
});

test('kolize je viditelná v řádku i ve správném úseku osy a má přístupný popis', () => {
  const markup = renderToStaticMarkup(React.createElement(TimelineRoomRow, props({
    warnings: [{ type: 'schedule_collision', roomId: 'sal-1', scheduleIds: ['a', 'b'],
      overlapStartMs: at(10).getTime(), overlapEndMs: at(10, 30).getTime(), overlapMinutes: 30 }],
  })));
  assert.match(markup, /Kolize/);
  assert.match(markup, /Kolize plánovaných výkonů 10:00–10:30/);
  assert.match(markup, /background:#FBBF24/);
});

test('obsazení ARO lékaře a sestry ukazují dvě tečky bez textového štítku Chybí tým', () => {
  const currentRoom = room({ staff: { doctor: { name: 'MUDr. Novák' }, nurse: { name: '' } } });
  const missingTeam = [{ type: 'missing_staff', roomId: currentRoom.id, missingRoles: ['nurse'] }];
  for (const isEmergency of [false, true]) {
    const markup = renderToStaticMarkup(React.createElement(TimelineRoomRow, props({
      room: { ...currentRoom, isEmergency }, warnings: missingTeam,
    })));
    assert.match(markup, /data-team-role="doctor" data-team-assigned="true"/);
    assert.match(markup, /data-team-role="nurse" data-team-assigned="false"/);
    assert.match(markup, /ARO lékař: vyplněno; ARO sestra: nevyplněno/);
    assert.doesNotMatch(markup, />Chybí tým(?:<|\s)/);
  }
});

test('řádek zachová údaje o směně bez upozornění na přesah', () => {
  const overdue = [{ type: 'overdue', roomId: 'sal-1', estimatedEndMs: at(10).getTime(), minutesOverdue: 90 }];
  const markup = renderToStaticMarkup(React.createElement(TimelineRoomRow, props({
    room: room({ estimatedEndTime: at(10).toISOString() }), warnings: overdue,
  })));
  assert.doesNotMatch(markup, />Nevyužito/);
  assert.match(markup, /113 nevyužitých minut/);
  assert.doesNotMatch(markup, />Skluz(?:<|\s)/);
  assert.doesNotMatch(markup, /Překročený odhad konce/);
});

test('pravé stavové karty se nezobrazují v žádném stavu sálu ani bez rozvrhu', () => {
  for (const overrides of [
    { currentStepIndex: 0, operationStartedAt: null }, {},
    { isLocked: true }, { isPaused: true }, { isEmergency: true },
    { weeklySchedule: undefined },
  ]) {
    const markup = renderToStaticMarkup(React.createElement(TimelineRoomRow, props({ room: room(overrides) })));
    assert.doesNotMatch(markup, /timeline-room-availability-summary|data-room-availability|timeline-unused-caption|data-unused-severity|>Nevyužito/);
    assert.match(markup, /timeline-room-label/);
    assert.match(markup, /ARO lékař:/);
  }
});

test('uzamčení neskryje fáze, dokončený cyklus nebo otevření jeho detailu', () => {
  const cycle = testCycle(8);
  const position = { left: 10, width: 12 };
  for (const flags of [{ isLocked: true }]) {
    const calls = [];
    const input = props({
      room: room({ ...flags, completedOperations: [cycle], statusHistory: testCycle(9).statusHistory }),
      getOperationPosition: () => position,
      getTimePercentForTimeline: (date, start) => (date.getTime() - start.getTime()) / (17 * 3600_000) * 100,
      openCompletedCycle: (_room, selected) => calls.push(['completed', selected]),
      openLiveRoom: id => calls.push(['live', id]),
    });
    const tree = TimelineRoomRow(input);
    const paths = elementPaths(tree);
    const completed = paths.find(path => path.at(-1).props.className?.includes('timeline-operation-completed'));
    const live = paths.find(path => path.at(-1).props.className?.includes('timeline-operation-live'));
    assert.ok(completed && live, 'Oba skutečné cykly musí zůstat na ose');
    assert.equal(completed.at(-1).props.style.left, '10%');
    assert.equal(completed.at(-1).props.style.width, '12%');
    assert.equal(live.at(-1).props.style.left, '11.76470588235294%');
    assert.equal(tree.props['data-room-state'], flags.isEmergency ? 'emergency' : 'locked');
    clickPath(completed);
    clickPath(live);
    assert.deepEqual(calls, [['completed', cycle], ['live', 'sal-1']]);
    const markup = renderToStaticMarkup(React.createElement(TimelineRoomRow, input));
    assert.match(markup, /Výkon/);
    assert.match(markup, flags.isEmergency ? /Stav nouze/ : /Sál uzavřen/);
    assert.doesNotMatch(markup, /locked-room-glow|locked-room-stripes|animate-pulse|tl-shimmer/);
    assert.ok(paths.every(path => !path.at(-1).props.animate), 'Stav ani údaj o čase nesmí pulzovat');
  }
});

test('i uzavřený připravený sál zachová historii a souhrnný režim', () => {
  const cycle = testCycle(8);
  for (const flags of [{ isLocked: true }]) {
    const input = props({
      room: room({ ...flags, currentStepIndex: 0, operationStartedAt: null, completedOperations: [cycle] }),
      getOperationPosition: () => ({ left: 10, width: 12 }),
      getTimePercentForTimeline: (date, start) => (date.getTime() - start.getTime()) / (17 * 3600_000) * 100,
    });
    const liveMarkup = renderToStaticMarkup(React.createElement(TimelineRoomRow, input));
    assert.match(liveMarkup, /timeline-operation-completed/);
    const tree = TimelineRoomRow({ ...input, showSummary: true });
    const paths = elementPaths(tree);
    assert.equal(paths.filter(path => String(path.at(-1).key).includes('sum-')).length, 3);
  }
});

test('nouze přebírá celou živou osu, má přednost před zámkem a pauzou a zachová otevření detailu', () => {
  for (const step of [0, 2]) {
    const calls = [];
    const input = props({ room: room({ isEmergency: true, isLocked: true, isPaused: true,
      currentStepIndex: step, completedOperations: [testCycle(8)] }),
      openLiveRoom: id => calls.push(id), setStatsRoomId: id => calls.push(`stats:${id}`) });
    const tree = TimelineRoomRow(input);
    const paths = elementPaths(tree);
    const banner = paths.find(path => path.at(-1).props.className === 'timeline-emergency-banner');
    assert.ok(banner);
    clickPath(banner);
    assert.deepEqual(calls, ['sal-1']);
    const markup = renderToStaticMarkup(tree);
    assert.match(markup, /EMERGENCY/);
    assert.doesNotMatch(markup, /timeline-operation-(live|completed)/);
    const label = paths.find(path => path.at(-1).props.className?.includes('timeline-room-label'));
    clickPath(label);
    assert.deepEqual(calls, ['sal-1', 'stats:sal-1']);
    const resolved = renderToStaticMarkup(React.createElement(TimelineRoomRow, {
      ...input, room: { ...input.room, isEmergency: false },
    }));
    assert.doesNotMatch(resolved, /timeline-emergency-banner|EMERGENCY/);
    assert.match(resolved, /timeline-operation-completed/);
  }
});

test('řádek nezobrazuje přesah textově ani graficky', () => {
  const input = props({
    room: room({ estimatedEndTime: at(10).toISOString() }),
    warnings: [{ type: 'overdue', roomId: 'sal-1', estimatedEndMs: at(10).getTime(), minutesOverdue: 90 }],
    getTimePercentForTimeline: (date, start) => (date.getTime() - start.getTime()) / (17 * 3600_000) * 100,
    getRemainingTime: () => '-119h 30m',
  });
  const paths = elementPaths(TimelineRoomRow(input));
  const pills = paths.filter(path => path.at(-1).props.className?.includes('timeline-remaining-pill'));
  assert.equal(pills.length, 0);
  assert.ok(!paths.some(path => String(path.at(-1).props.title).includes('Překročený odhad konce')));
  const markup = renderToStaticMarkup(React.createElement(TimelineRoomRow, input));
  assert.doesNotMatch(markup, /119h 30m|Přesah|přesah|data-overrun|ARO pozice/);
  assert.doesNotMatch(markup, /timeline-overrun-label/);
});
