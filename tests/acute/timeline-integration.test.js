import { LocalizedFunction } from '../helpers/localized-function.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import postcss from 'postcss';
import ts from 'typescript';

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const parse = path => ts.createSourceFile(path, read(path), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const timeline = parse('components/TimelineModule.tsx');
const app = parse('App.tsx');

function findAll(source, predicate) {
  const result = [];
  function visit(node) {
    if (predicate(node)) result.push(node);
    ts.forEachChild(node, visit);
  }
  visit(source);
  return result;
}

function find(source, predicate, description) {
  const result = findAll(source, predicate)[0];
  assert.ok(result, description);
  return result;
}

function evaluate(expression, dependencies = {}) {
  const module = { exports: null };
  const { outputText } = ts.transpileModule(`module.exports = (${expression});`, {
    fileName: 'timeline-test.tsx',
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React },
  });
  new LocalizedFunction('module', 'React', ...Object.keys(dependencies), outputText)(module, React, ...Object.values(dependencies));
  return module.exports;
}

function load(path, dependencies = {}) {
  const { outputText } = ts.transpileModule(read(path), {
    fileName: path,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true },
  });
  const module = { exports: {} };
  new LocalizedFunction('require', 'module', 'exports', outputText)(name => {
    assert.ok(Object.hasOwn(dependencies, name), `Unexpected dependency: ${name}`);
    return dependencies[name];
  }, module, module.exports);
  return module.exports;
}

const acute = load('lib/acute-requests.ts');
const constants = load('components/timeline/constants.ts');
const icon = () => React.createElement('span');
const proposals = load('components/timeline/AcuteProposalLane.tsx', {
  react: React, 'lucide-react': { AlertTriangle: icon, Siren: icon },
  '../../lib/acute-requests': acute, './constants': constants, './acute-proposal-lane.css': {},
});
const { AcuteTimelineStatusTile } = proposals;

function attribute(node, name) {
  const opening = ts.isJsxElement(node) ? node.openingElement : node;
  return opening.attributes.properties.find(value => ts.isJsxAttribute(value) && value.name.getText() === name)?.initializer;
}

function className(node) {
  const value = attribute(node, 'className');
  return value && ts.isStringLiteral(value) ? value.text : '';
}

const tileUses = findAll(timeline, node => ts.isJsxSelfClosingElement(node) && node.tagName.getText(timeline) === 'AcuteTimelineStatusTile');
const hasAttribute = (node, name) => node.attributes.properties.some(value => ts.isJsxAttribute(value) && value.name.getText() === name);
assert.equal(tileUses.length, 1, 'The desktop header mounts one acute status component');
assert.equal(tileUses.filter(node => hasAttribute(node, 'compact')).length, 1, 'The header uses the compact status icon');
let statusGroup = tileUses[0].parent;
while (statusGroup && !(ts.isJsxElement(statusGroup) && className(statusGroup).split(/\s+/).includes('timeline-ios-status-actions'))) {
  statusGroup = statusGroup.parent;
}
assert.ok(statusGroup, 'The shared acute icon belongs beside ARO in the operational status group');

const motionElement = tag => ({ children, animate, transition, initial, ...props }) => React.createElement(tag, props, children);
const headerDependencies = (overrides = {}) => {
  const dependencies = {
  aroOvertimeRooms: [], setShowAroPopup: () => assert.fail('Opening acute requests must not open the ARO popup'),
  acuteEnabled: true, acuteRequests: [{ id: 'first' }, { id: 'second' }], unassignedAcuteCount: 1,
  acute: { error: null, loading: false }, onOpenAcuteRequests: () => {},
  motion: { button: motionElement('button'), div: motionElement('div') },
  AlertTriangle: icon, CheckCircle: icon, C: constants.C, AcuteTimelineStatusTile,
  ...overrides,
  };
  dependencies.aroCountLabel = evaluate(initializer('aroCountLabel'), { aroOvertimeRooms: dependencies.aroOvertimeRooms });
  return dependencies;
};
const renderStatusGroup = overrides => evaluate(statusGroup.getText(timeline), headerDependencies(overrides));
const elementChildren = tree => React.Children.toArray(tree.props.children).filter(React.isValidElement);
const initializer = name => find(timeline, node => ts.isVariableDeclaration(node) && node.name.getText(timeline) === name, name).initializer.getText(timeline);

test('desktop acute status sits immediately beside ARO in both normal and overtime states without a separate summary strip', () => {
  const desktop = find(timeline, node => ts.isJsxElement(node) && className(node).includes('app-module-content'), 'Desktop Timeline');
  assert.equal(findAll(desktop, node => (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node))
    && node.tagName.getText(timeline) === 'AcuteTimelineSummary').length, 0);
  for (const aroOvertimeRooms of [[], [{ id: 'overtime' }]]) {
    const tree = renderStatusGroup({ aroOvertimeRooms });
    const [aro, tile, ...extra] = elementChildren(tree);
    assert.ok(aro);
    assert.equal(tile.type, AcuteTimelineStatusTile);
    assert.deepEqual(extra, [], 'No other control separates ARO and acute requests');
    assert.ok(aro.props.className.split(/\s+/).includes('timeline-ios-status-button'));
    const nativeTile = AcuteTimelineStatusTile(tile.props);
    assert.ok(nativeTile.props.className.split(/\s+/).includes('timeline-ios-status-button'), 'Both operational statuses share the labelled icon geometry');
    assert.equal(tile.props.count, 2);
    assert.equal(tile.props.unassignedCount, 1);
    const html = renderToStaticMarkup(tree);
    assert.ok(html.indexOf('ARO STATUS') >= 0 && html.indexOf('ARO STATUS') < html.indexOf('AKUTNÍ POŽADAVKY'));
    assert.doesNotMatch(html, /acute-timeline-summary|Bloky odhadu[^<]*<\/small>|Otevřít <span/);
  }
});

test('compact acute status preserves the true count and unassigned information for assistive technology', () => {
  for (const [count, visible] of [[0, '0 čekajících'], [1, '1 čekající'], [2, '2 čekající'], [4, '4 čekající'], [5, '5 čekajících']]) {
    const tile = AcuteTimelineStatusTile({ count, unassignedCount: 2, onOpen: () => {} });
    const html = renderToStaticMarkup(tile);
    assert.match(html, /Akutní požadavky/);
    assert.ok(html.includes(visible), visible);
    assert.ok(tile.props['aria-label'].includes(visible));
    assert.match(tile.props['aria-label'], /bez přiřazeného sálu 2/);
    assert.match(tile.props.title, /rezervací sálu/);
  }
});

test('ARO and acute icons share height and captions with responsive space for the longer acute label', () => {
  const css = postcss.parse(read('components/timeline/timeline-page-header.css'));
  const rules = selector => {
    const result = [];
    css.walkRules(rule => { if (rule.selector === selector) result.push(rule); });
    assert.ok(result.length, selector); return result;
  };
  const declarations = rule => Object.fromEntries(rule.nodes.filter(node => node.type === 'decl').map(node => [node.prop, node.value]));
  const group = declarations(rules('.timeline-standard-header .timeline-ios-status-actions')[0]);
  assert.equal(group.display, 'flex');
  assert.equal(group['align-items'], 'center');
  const shared = rules('.timeline-module-root .timeline-ios-status-button:is(.timeline-aro-status, .timeline-acute-status)');
  assert.equal(declarations(shared[0]).height, '60px');
  const compact = shared.find(rule => rule.parent.type === 'atrule' && rule.parent.params === '(max-width: 1439px)');
  assert.ok(compact, 'Both statuses get the compact height at narrower widths');
  assert.equal(declarations(compact).height, '44px');
  const acute = declarations(rules('.timeline-module-root .timeline-ios-status-button.timeline-acute-status')[0]);
  assert.equal(acute.width, '126px', 'The longer caption needs dedicated horizontal space');
  const captions = declarations(rules(':is(.timeline-aro-status__label, .timeline-acute-status__label)')[0]);
  assert.equal(captions['white-space'], 'nowrap');
  assert.equal(captions['text-align'], 'center');
});

test('loading and failure remain explicit in the compact status and never appear as an empty queue', () => {
  for (const [state, visible, accessible] of [
    [{ loading: true }, 'Načítání…', /Načítání akutních požadavků/],
    [{ error: 'Offline' }, 'Nelze načíst', /Akutní požadavky se nepodařilo načíst/],
    [{ loading: true, error: 'Offline' }, 'Nelze načíst', /Akutní požadavky se nepodařilo načíst/],
  ]) {
    const tile = AcuteTimelineStatusTile({ count: 0, unassignedCount: 0, onOpen: () => {}, ...state });
    assert.ok(renderToStaticMarkup(tile).includes(visible));
    assert.match(tile.props['aria-label'], accessible);
    assert.doesNotMatch(tile.props['aria-label'], /požadavky: 0/);
    assert.doesNotMatch(renderToStaticMarkup(tile), /0 čekajících/);
  }
});

test('native acute button passes the existing App navigation callback through without a clinical action', () => {
  const appTimeline = find(app, node => ts.isJsxSelfClosingElement(node) && node.tagName.getText(app) === 'TimelineModule', 'App Timeline');
  const open = attribute(appTimeline, 'onOpenAcuteRequests');
  assert.ok(open && ts.isJsxExpression(open));
  const calls = [];
  const callback = evaluate(open.expression.getText(app), { handleNavigate: view => calls.push(view) });
  const tile = elementChildren(renderStatusGroup({ onOpenAcuteRequests: callback }))[1];
  const button = AcuteTimelineStatusTile(tile.props);
  assert.equal(button.type, 'button');
  assert.equal(button.props.type, 'button');
  assert.equal(button.props.onClick, callback);
  assert.equal(button.props.onKeyDown, undefined, 'Native button handles Enter and Space');
  button.props.onClick();
  assert.deepEqual(calls, ['acute-requests']);
  const passive = AcuteTimelineStatusTile({ count: 2, unassignedCount: 1 });
  assert.equal(passive.type, 'div');
  assert.equal(passive.props.onClick, undefined);
});

test('disabled or unavailable acute module removes only its tile and retains ARO status', () => {
  const enabled = { hospitalLoading: false, permissionsLoading: false,
    modules: [{ id: 'acute-requests', is_enabled: true }], hasModuleAccess: () => true };
  const expression = initializer('acuteEnabled');
  assert.equal(evaluate(expression, enabled), true);
  for (const overrides of [{ hospitalLoading: true }, { permissionsLoading: true }, { modules: [] },
    { modules: [{ id: 'acute-requests', is_enabled: false }] }, { hasModuleAccess: () => false }]) {
    const acuteEnabled = evaluate(expression, { ...enabled, ...overrides });
    assert.equal(acuteEnabled, false);
    const tree = renderStatusGroup({ acuteEnabled });
    assert.equal(elementChildren(tree).length, 1);
    const html = renderToStaticMarkup(tree);
    assert.match(html, /ARO STATUS/);
    assert.doesNotMatch(html, /Akutní požadavky/);
  }
  for (const hook of ['useAcuteRequests', 'useAcuteCycleLinks']) {
    const call = find(timeline, node => ts.isCallExpression(node) && node.expression.getText(timeline) === hook, hook);
    assert.equal(call.arguments[0].getText(timeline), 'acuteEnabled');
  }
});

test('status uses the existing active unlinked request projection without changing its source data', () => {
  const requests = Object.freeze([
    Object.freeze({ id: 'assigned', status: 'pending', proposedRoomId: 'room-1' }),
    Object.freeze({ id: 'unassigned', status: 'acknowledged', proposedRoomId: null }),
    Object.freeze({ id: 'linked', status: 'pending', proposedRoomId: 'room-1' }),
    Object.freeze({ id: 'completed', status: 'completed', proposedRoomId: 'room-1' }),
    Object.freeze({ id: 'cancelled', status: 'cancelled', proposedRoomId: null }),
  ]);
  const before = structuredClone(requests);
  const state = { acuteEnabled: true, acute: { error: null, requests }, linkedRequestIds: new Set(['linked']),
    useMemo: callback => callback(), isActiveAcuteRequest: acute.isActiveAcuteRequest };
  const acuteRequests = evaluate(initializer('acuteRequests'), state);
  assert.deepEqual(acuteRequests.map(request => request.id), ['assigned', 'unassigned']);
  const unassignedAcuteCount = evaluate(initializer('unassignedAcuteCount'), { acuteRequests, useMemo: callback => callback() });
  assert.equal(unassignedAcuteCount, 1);
  const tile = elementChildren(renderStatusGroup({ acuteRequests, unassignedAcuteCount }))[1];
  assert.equal(tile.props.count, acuteRequests.length);
  assert.equal(tile.props.unassignedCount, unassignedAcuteCount);
  assert.deepEqual(requests, before);
  for (const overrides of [{ acuteEnabled: false }, { acute: { error: 'Offline', requests } }]) {
    assert.deepEqual(evaluate(initializer('acuteRequests'), { ...state, ...overrides }), []);
  }
});

test('iOS operation icons retain ARO opening, acute navigation and permission gating', () => {
  const calls = [];
  const render = overrides => evaluate(initializer('iosStatusControls'), headerDependencies({
    setShowAroPopup: value => calls.push(['aro', value]),
    onOpenAcuteRequests: () => calls.push(['acute']), ...overrides,
  }));
  for (const [count, expectedCountLabel] of [[0, null], [1, '1 sál'], [2, '2 sály'], [5, '5 sálů']]) {
    const aroOvertimeRooms = Array.from({ length: count }, (_, id) => ({ id: `late-${id}` }));
    const [aro, acuteTile] = elementChildren(render({ aroOvertimeRooms }));
    assert.equal(aro.type, 'button');
    assert.equal(aro.props.type, 'button');
    assert.equal(aro.props['data-state'], aroOvertimeRooms.length ? 'warning' : 'ready');
    assert.equal(aro.props['aria-label'], expectedCountLabel ? `ARO přesah: ${expectedCountLabel}. Otevřít přehled.` : 'ARO status: v pořádku. Otevřít přehled.');
    assert.equal(aro.props.title, expectedCountLabel ? `ARO přesah · ${expectedCountLabel}` : 'ARO status · V pořádku');
    aro.props.onClick();
    assert.equal(acuteTile.props.compact, true);
    assert.equal(acuteTile.props.count, 2);
    assert.equal(acuteTile.props.unassignedCount, 1);
    AcuteTimelineStatusTile(acuteTile.props).props.onClick();
  }
  assert.deepEqual(calls, Array.from({ length: 4 }, () => [['aro', true], ['acute']]).flat());
  assert.equal(elementChildren(render({ acuteEnabled: false })).length, 1);
  const passive = AcuteTimelineStatusTile(elementChildren(render({ onOpenAcuteRequests: undefined }))[1].props);
  assert.equal(passive.type, 'div');
  assert.equal(passive.props.onClick, undefined);
});

test('iOS acute badges distinguish loading and failure from a true zero count', () => {
  for (const [state, expectedState, badge, label] of [
    [{ error: null, loading: false }, 'ready', 0, /0 čekajících/],
    [{ error: null, loading: true }, 'loading', '…', /Načítání akutních požadavků/],
    [{ error: 'Offline', loading: false }, 'error', '!', /nepodařilo načíst/],
    [{ error: 'Offline', loading: true }, 'error', '!', /nepodařilo načíst/],
  ]) {
    const [, usage] = elementChildren(evaluate(initializer('iosStatusControls'), headerDependencies({ acuteRequests: [], acute: state })));
    assert.equal(usage.props.error, state.error);
    assert.equal(usage.props.loading, state.loading);
    const native = AcuteTimelineStatusTile(usage.props);
    assert.equal(native.props['data-state'], expectedState);
    assert.match(native.props['aria-label'], label);
    const content = elementChildren(native)[0];
    const badgeElement = elementChildren(content).find(node => node.props.className === 'timeline-ios-status-count');
    assert.equal(badgeElement.props.children, badge);
    if (expectedState !== 'ready') assert.doesNotMatch(native.props['aria-label'], /0 čekajících/);
  }
});

test('the standard header keeps one live ARO/acute group and omits live status on dated views', () => {
  const header = find(timeline, node => ts.isJsxElement(node) && className(node).includes('timeline-standard-header'), 'Standard header');
  for (const isLiveDay of [false, true]) {
    const dependencies = headerDependencies({ isLiveDay, isFutureDay: false, datedTools: null, datedHeadingLabel: '',
      timelineControls: null, ModulePageHeading: () => React.createElement('h1', {}, 'Časová osa'), GanttChart: icon, LiveClock: () => React.createElement('span', {}, '12:00'),
    });
    dependencies.iosStatusControls = evaluate(initializer('iosStatusControls'), dependencies);
    const html = renderToStaticMarkup(evaluate(header.getText(timeline), dependencies));
    assert.equal((html.match(/timeline-acute-control/g) ?? []).length, isLiveDay ? 1 : 0, 'Dated views never present today’s acute state as historical');
    assert.equal((html.match(/timeline-ios-status-button/g) ?? []).length, isLiveDay ? 2 : 0);
  }
});
