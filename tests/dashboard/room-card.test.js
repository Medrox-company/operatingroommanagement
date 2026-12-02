import { LocalizedFunction } from '../helpers/localized-function.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import React from 'react';
import ts from 'typescript';

// These bounded tests inspect the component's returned element props and invoke
// its handlers. Hooks are synchronous stubs: this is not a React lifecycle,
// browser event-dispatch, accessibility-tree, or responsive-layout test.
// Contexts are mocked so no live data, browser APIs, or database is accessed.
const require = createRequire(import.meta.url);
const source = readFileSync(new URL('../../components/RoomCard.tsx', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  fileName: 'RoomCard.tsx',
  compilerOptions: {
    jsx: ts.JsxEmit.React,
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
    esModuleInterop: true,
  },
});

const dayStart = Date.parse('2026-09-14T05:00:00Z');
const dayEnd = Date.parse('2026-09-15T04:59:59.999Z');
let nextId = 0;
const reactStub = {
  ...React,
  memo: (component) => component,
  useMemo: (factory) => factory(),
  useId: () => `room-card-test-${++nextId}`,
};
const moduleStub = { exports: {} };
const metricsSource = readFileSync(new URL('../../lib/room-daily-metrics.ts', import.meta.url), 'utf8');
const metricsOutput = ts.transpileModule(metricsSource, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const metricsExports = {};
new LocalizedFunction('exports', metricsOutput)(metricsExports);
let requestedClockGranularity;
const imports = {
  '../lib/room-daily-metrics': metricsExports,
  '../types': { DEFAULT_WEEKLY_SCHEDULE: Object.fromEntries(['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].map(day => [day, { enabled: true, startHour: 7, startMinute: 0, endHour: 15, endMinute: 30 }])) },
  '../hooks/useSharedClock': { useNowMsAtGranularity: (granularity) => { requestedClockGranularity = granularity; return new Date(2026, 9, 22, 15, 0, 0).getTime(); } },
  react: reactStub,
  'lucide-react': require('lucide-react'),
  '../contexts/WorkflowStatusesContext': {
    useWorkflowStatusesContext: () => ({
      workflowStatuses: [
        { name: 'Sál připraven', title: 'Sál připraven', accent_color: '#6B7280' },
        { name: 'Začátek chirurgického výkonu', title: 'Chirurgický výkon', accent_color: '#EF4444' },
      ],
    }),
  },
  '../hooks/useOperationalDayWindow': {
    useOperationalDayWindow: () => ({ start: dayStart, end: dayEnd }),
  },
  '../lib/acute-dashboard': { acuteDashboardDescription: () => '' },
  './room/AcuteDashboardBadge': { __esModule: true, default: () => null },
  './room/acute-dashboard-badge.module.css': { __esModule: true, default: { cardWithAcute: 'cardWithAcute' } },
};
new LocalizedFunction('require', 'exports', 'module', outputText)(
  (name) => {
    assert.ok(Object.hasOwn(imports, name), `Unexpected component dependency: ${name}`);
    return imports[name];
  },
  moduleStub.exports,
  moduleStub,
);
const RoomCard = moduleStub.exports.default;


const baseRoom = {
  id: 'room-1',
  name: 'Operační sál 1',
  department: 'Chirurgie',
  currentStepIndex: 1,
  isEmergency: false,
  isLocked: false,
  isPaused: false,
  staff: { doctor: { name: 'Jan Novák' }, nurse: { name: 'Eva Malá' } },
  completedOperations: [
    { endedAt: '2026-09-14T10:00:00Z' },
    { endedAt: '2026-09-14T04:59:59Z' },
    { endedAt: '2026-09-15T05:00:00Z' },
    {},
  ],
};

function elements(node, predicate) {
  if (Array.isArray(node)) return node.flatMap((child) => elements(child, predicate));
  if (!React.isValidElement(node)) return [];
  return [
    ...(predicate(node) ? [node] : []),
    ...elements(node.props.children, predicate),
  ];
}

function textContent(node) {
  if (Array.isArray(node)) return node.map(textContent).join('');
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  return React.isValidElement(node) ? textContent(node.props.children) : '';
}

function render(overrides = {}) {
  const tree = RoomCard({ room: baseRoom, ...overrides });
  const cards = elements(tree, (node) => node.props.role === 'button');
  assert.equal(cards.length, 1, 'The dashboard has exactly one card design');
  return { tree, cards };
}



function keyEvent(key, currentTarget, target = currentTarget) {
  return {
    key,
    currentTarget,
    target,
    prevented: 0,
    preventDefault() { this.prevented += 1; },
  };
}

test('the card opens detail using Enter or Space only when the card owns focus', () => {
  let details = 0;
  const { cards } = render({ onClick: () => { details += 1; } });
  for (const card of cards) {
    assert.equal(card.props.tabIndex, 0);
    for (const key of ['Enter', ' ']) {
      const event = keyEvent(key, card);
      const before = details;
      card.props.onKeyDown(event);
      assert.equal(details, before + 1);
      assert.equal(event.prevented, 1);
    }
    const unrelated = keyEvent('Escape', card);
    const before = details;
    card.props.onKeyDown(unrelated);
    assert.equal(details, before);
    assert.equal(unrelated.prevented, 0);
  }
});

test('nested emergency and lock actions keep keyboard events and stop click propagation', () => {
  let details = 0;
  const emergencies = [];
  const locks = [];
  const { cards } = render({
    onClick: () => { details += 1; },
    onEmergency: (event) => emergencies.push(event),
    onLock: (event) => locks.push(event),
  });
  for (const card of cards) {
    const buttons = elements(card, (node) => node.type === 'button');
    assert.equal(buttons.length, 2);
    for (const [index, button] of buttons.entries()) {
      assert.equal(button.props.type, 'button');
      assert.equal(button.props['aria-pressed'], false);
      for (const key of ['Enter', ' ']) {
        const event = keyEvent(key, card, button);
        card.props.onKeyDown(event);
        assert.equal(details, 0);
        assert.equal(event.prevented, 0, 'The nested button must retain native keyboard handling');
      }
      const click = { stopped: 0, stopPropagation() { this.stopped += 1; } };
      const calls = index === 0 ? emergencies : locks;
      const before = calls.length;
      button.props.onClick(click);
      assert.equal(click.stopped, 1);
      assert.equal(calls.length, before + 1);
      assert.equal(calls.at(-1), click);
      assert.equal(details, 0);
    }
  }
  assert.equal(emergencies.length, 1);
  assert.equal(locks.length, 1);
});

test('the card references an accessible description with operational information', () => {
  const { tree, cards } = render({ specialties: [
    { departmentId: 'surgery', name: 'Chirurgie', dayPart: 'AM' },
    { departmentId: 'urology', name: 'Urologie', dayPart: 'PM' },
  ] });
  const descriptionId = cards[0].props['aria-describedby'];
  assert.ok(descriptionId);
  const descriptions = elements(tree, (node) => node.props.id === descriptionId);
  assert.equal(descriptions.length, 1);
  const description = descriptions[0];
  assert.equal(description.props.className, 'sr-only');
  for (const card of cards) {
    assert.equal(card.props['aria-label'], 'Otevřít detail sálu Operační sál 1');
    assert.equal(card.props['aria-describedby'], descriptionId);
  }
  const text = textContent(description).replace(/\s+/g, ' ');
  for (const expected of [
    'Chirurgický výkon. Dokončené cykly: 1.',
    'Dopoledne: Chirurgie.', 'Odpoledne: Urologie.',
    'Lékař: Jan Novák.', 'Sestra: Eva Malá.',
  ]) assert.ok(text.includes(expected), `Missing description content: ${expected}`);

  const another = render().cards[0].props['aria-describedby'];
  assert.notEqual(another, descriptionId, 'Different cards must not share description IDs');
});

test('accessible descriptions prioritize emergency, lock, and pause states', () => {
  for (const [overrides, expected] of [
    [{ isEmergency: true, isLocked: true, isPaused: true }, 'Nouzový stav.'],
    [{ isLocked: true, isPaused: true }, 'Sál uzamčen.'],
    [{ isPaused: true }, 'Pauza.'],
  ]) {
    const { tree, cards } = render({ room: { ...baseRoom, ...overrides } });
    const [description] = elements(tree, (node) => node.props.id === cards[0].props['aria-describedby']);
    assert.ok(textContent(description).startsWith(expected));
    for (const card of cards) {
      const [emergency, lock] = elements(card, (node) => node.type === 'button');
      assert.equal(emergency.props['aria-pressed'], Boolean(overrides.isEmergency));
      assert.equal(lock.props['aria-pressed'], Boolean(overrides.isLocked));
    }
  }
});



test('AM and PM assignments render in their corresponding visible specialty fields', () => {
  const { cards } = render({ specialties: [
    { departmentId: 'urology', name: 'Urologie', dayPart: 'PM' },
    { departmentId: 'orthopedics', name: 'Ortopedická chirurgie', dayPart: 'AM' },
  ] });
  for (const card of cards) {
    const slots = elements(card, (node) => node.props.className === 'dashboard-specialty-slot');
    assert.deepEqual(slots.map(textContent), ['Dopol.Ortopedie', 'Odpol.Urologie']);
    assert.deepEqual(slots.map((slot) => slot.props.title), ['Ortopedie · dopoledne', 'Urologie · odpoledne']);
  }
});

test('a full-day specialty occupies both fields and both accessible day-part descriptions', () => {
  const { tree, cards } = render({ specialties: [
    { departmentId: 'urology', name: 'Urologie', dayPart: 'AM' },
    { departmentId: 'surgery', name: 'Chirurgie', dayPart: 'FULL_DAY' },
    { departmentId: 'orthopedics', name: 'Ortopedie', dayPart: 'PM' },
  ] });
  for (const card of cards) {
    const slots = elements(card, (node) => node.props.className === 'dashboard-specialty-slot');
    assert.deepEqual(slots.map(textContent), ['Dopol.Chirurgie', 'Odpol.Chirurgie']);
  }
  const [description] = elements(tree, (node) => node.props.id === cards[0].props['aria-describedby']);
  const text = textContent(description);
  assert.ok(text.includes('Dopoledne: Chirurgie.'));
  assert.ok(text.includes('Odpoledne: Chirurgie.'));
});

test('missing specialty and personnel data retains readable fallback descriptions', () => {
  const { tree, cards } = render({ room: { ...baseRoom, staff: {} } });
  const [people] = elements(tree, (node) => node.props.className === 'ios-room-card__people');
  assert.equal(textContent(people), 'PersonálPřiřadit tým');
  for (const card of cards) {
    const slots = elements(card, (node) => node.props.className === 'dashboard-specialty-slot');
    assert.deepEqual(slots.map(textContent), ['Dopol.Bez oboru', 'Odpol.Bez oboru']);
  }
  const [description] = elements(tree, (node) => node.props.id === cards[0].props['aria-describedby']);
  const text = textContent(description);
  for (const expected of ['Dopoledne: bez oboru.', 'Odpoledne: bez oboru.', 'Lékař: neurčen.', 'Sestra: neurčena.']) {
    assert.ok(text.includes(expected), `Missing fallback description: ${expected}`);
  }
});

test('daily efficiency is shown only from complete history and never as zero', () => {
  const efficiency = tree => textContent(elements(tree, node => node.props.className === 'ios-room-card__efficiency')[0]);
  assert.equal(efficiency(render().tree), '—', 'Cards outside the dashboard (tutorial) have no daily history');
  const { tree, cards } = render({ showDailyMetrics: true, dailyHistoryReady: false });
  assert.equal(efficiency(tree), '—', 'Pending history is not shown as zero utilization');
  const [description] = elements(tree, node => node.props.id === cards[0].props['aria-describedby']);
  assert.ok(textContent(description).includes('Prostoje: nezjištěno minut. Dopoledne'));
});

test('iOS reference cards use real assignments and preserve isolated clinical actions', () => {
  let opened = 0, emergencies = 0, locks = 0, stopped = 0;
  const tree = RoomCard({ room: { ...baseRoom, staff: { doctor: { name: 'MUDr. Testovací lékař' }, nurse: { name: 'Testovací sestra' } } }, showDailyMetrics: true, dailyHistoryReady: false,
    specialties: [{ departmentId: 'surgery', name: 'Chirurgie', dayPart: 'FULL_DAY' }],
    onClick: () => opened++, onEmergency: () => emergencies++, onLock: () => locks++,
  });
  const [card] = elements(tree, node => node.props.role === 'button');
  assert.ok(card.props.className.includes('ios-room-card'));
  assert.ok(textContent(card).includes('MUDr. Testovací lékař'));
  assert.ok(textContent(card).includes('Testovací sestra'));
  assert.equal(elements(tree, node => node.props.className === 'dashboard-specialty-slot').length, 2);
  const [efficiency] = elements(tree, node => node.props.className === 'ios-room-card__efficiency');
  assert.equal(textContent(efficiency), '—', 'unloaded history must not invent a percentage');
  const buttons = elements(tree, node => node.type === 'button');
  buttons[0].props.onClick({ stopPropagation: () => stopped++ });
  buttons[1].props.onClick({ stopPropagation: () => stopped++ });
  assert.deepEqual([opened, emergencies, locks, stopped], [0, 1, 1, 2]);
  card.props.onClick();
  card.props.onKeyDown({ key: 'Enter', target: card, currentTarget: card, preventDefault() {} });
  assert.equal(opened, 2);
});

test('iOS cards use one status area for infection, room messages, and patient movement', () => {
  const called = '2026-09-14T09:00:00Z';
  const arrived = '2026-09-14T09:10:00Z';
  for (const [room, expected] of [
    [{ isEnhancedHygiene: true }, [['hygiene', 'Infekční režim']]],
    [{ noticeMessage: 'Provozní zpráva' }, [['notice', 'Zpráva pro sál']]],
    [{ patientCalledAt: called, noticeMessage: '   ' }, [['calling', 'Pacient přivolán']]],
    [{ isEnhancedHygiene: true, noticeMessage: 'Provozní zpráva', patientCalledAt: called, patientArrivedAt: arrived },
      [['hygiene', 'Infekční režim'], ['notice', 'Zpráva pro sál'], ['arrived', 'Pacient na sále']]],
  ]) {
    const tree = RoomCard({ room: { ...baseRoom, ...room } });
    const [team] = elements(tree, node => node.props.className === 'ios-room-card__team');
    const readSignals = node => elements(node, item => item.props['data-room-signal']).map(item => [item.props['data-room-signal'], item.props['aria-label']]);
    assert.deepEqual(readSignals(team), expected);
    assert.deepEqual(readSignals(tree), expected, 'No duplicate indicators elsewhere in the card');
  }
});

test('personal dashboard tints never replace locked or emergency room colors and emergency keeps priority', () => {
  for (const [state, color, label] of [
    [{ isLocked: true }, '#F59A45', 'Uzamčeno'],
    [{ isLocked: true, isEmergency: true }, '#CF4B74', 'Nouzový stav'],
  ]) {
    const tree = RoomCard({ room: { ...baseRoom, ...state } });
    const stops = elements(tree, node => node.type === 'stop');
    assert.deepEqual(stops.map(stop => stop.props.stopColor), [color, color, color]);
    const [cycle] = elements(tree, node => node.props.className === 'ios-room-card__cycle');
    assert.ok(elements(cycle, node => node.props['aria-label'] === label).length);
  }
  const normal = RoomCard({ room: baseRoom });
  assert.ok(elements(normal, node => node.type === 'stop').every(stop => stop.props.stopColor.startsWith('var(--dashboard-card-')));
});


test('the card only needs a minute clock because it shows no second countdown', () => {
  for (const state of [{ estimatedEndTime: null }, { estimatedEndTime: '2026-10-22T16:30:00Z' }, { estimatedEndTime: '2026-10-22T16:30:00Z', isPaused: true }]) {
    render({ room: { ...baseRoom, ...state } });
    assert.equal(requestedClockGranularity, 60_000);
  }
  assert.doesNotMatch(source, /dashboard-workspace|iosAppearance|overtimeCountdown/, 'The retired workspace card must not return');
});

test('memo re-renders when schedule loading or daily history changes for the same room', () => {
  const comparator = source.slice(source.indexOf('}, (prev, next) => {'));
  for (const prop of ['dailyRoom', 'dailyHistoryReady', 'showDailyMetrics', 'scheduleLoading', 'scheduleUnavailable']) {
    assert.match(comparator, new RegExp(`prev\.${prop} === next\.${prop}`), prop);
  }
});
