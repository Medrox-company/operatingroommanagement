import { LocalizedFunction } from '../helpers/localized-function.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import ts from 'typescript';

function compile(path, imports) {
  const source = readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const mod = { exports: {} };
  new LocalizedFunction('require', 'module', 'exports', code)(name => {
    if (name.endsWith('.css')) return {};
    assert.ok(Object.hasOwn(imports, name), name);
    return imports[name];
  }, mod, mod.exports);
  return mod.exports;
}
const preferencesModule = compile('lib/push-preferences.ts', {});
const initialPreferences = { version: 1, sound: true, rules: [
  { roomId: 'room-1', phaseIds: ['ready'], events: ['emergency_on'] },
  { roomId: 'room-2', phaseIds: ['arrival'], events: ['time_limit'] },
] };
function nodes(node, match) {
  if (Array.isArray(node)) return node.flatMap(child => nodes(child, match));
  if (!React.isValidElement(node)) return [];
  if (typeof node.type === 'function') return nodes(node.type(node.props), match);
  return [...(match(node) ? [node] : []), ...nodes(node.props.children, match)];
}
async function harness(mobile = true, nativeIos = false) {
  let cursor = 0;
  const state = [], effects = [], saves = [];
  const hooks = { ...React,
    useState(initial) { const index = cursor++; if (!(index in state)) state[index] = initial; return [state[index], next => { state[index] = typeof next === 'function' ? next(state[index]) : next; }]; },
    useMemo: fn => fn(), useRef: value => ({ current: value }), useEffect: fn => effects.push(fn),
  };
  const device = { enabled: false, configured: false, preferences: structuredClone(initialPreferences) };
  const Component = compile('components/PushNotificationSettings.tsx', {
    react: hooks,
    'lucide-react': new Proxy({}, { get: (_, name) => name === '__esModule' ? false : `icon-${String(name)}` }),
    './alerts/AlertsDashboard': { AlertsDashboard: 'alerts-dashboard' },
    '../hooks/useMediaQuery': { useMediaQuery: () => mobile },
    './mobile/MobileShell': { MobileHeader: () => null },
    './WatchPairingCard': { WatchPairingCard: 'watch-pairing-card' },
    '../contexts/AuthContext': { useAuth: () => ({ user: { id: 'user', name: 'Test', role: 'admin' } }), ROLE_LABELS: { admin: 'Admin' } },
    '../contexts/HospitalContext': { useHospital: () => ({ activeHospitalId: 'hospital' }) },
    '../contexts/WorkflowStatusesContext': { useWorkflowStatusesContext: () => ({ workflowStatuses: [{ id: 'ready', name: 'Ready', accent_color: '#aaa' }, { id: 'arrival', name: 'Arrival', accent_color: '#bbb' }] }) },
    '../lib/push-preferences': preferencesModule,
    '../lib/ios-push-client': { isNativeIosPush: () => nativeIos, readPushSettings: async () => device, savePushSettings: async prefs => { saves.push(structuredClone(prefs)); return { ...device, preferences: prefs }; } },
  }).default;
  const render = () => { cursor = 0; return Component({ rooms: [{ id: 'room-1', name: 'Room 1' }, { id: 'room-2', name: 'Room 2' }] }); };
  render(); effects[0]();
  await new Promise(setImmediate);
  return { render, saves, button(label) { return nodes(render(), n => n.type === 'button' && n.props['aria-label'] === label)[0]; } };
}

test('all four event groups expose independently labelled switches simultaneously', async () => {
  const app = await harness();
  const tree = app.render();
  assert.equal(nodes(tree, n => n.props.className === 'push-category-card').length, 4);
  assert.equal(nodes(tree, n => n.props.role === 'tab').length, 0);
  assert.equal(nodes(tree, n => n.type === 'input' && n.props.role === 'switch' && n.props['aria-label'] !== 'Zvuk oznámení').length, 22);
  assert.equal(app.button('Uložit nastavení').props.disabled, true);
});

test('iOS offers the system sound and the bundled tones and saves the chosen tone explicitly', async () => {
  const app = await harness(true, true);
  const select = () => nodes(app.render(), node => node.type === 'select')[0];
  assert.equal(select().props.value, 'default');
  assert.deepEqual(nodes(select(), node => node.type === 'option').map(node => node.props.value),
    ['default', 'chime', 'double', 'signal']);
  select().props.onChange({ target: { value: 'signal' } });
  assert.equal(select().props.value, 'signal');
  assert.equal(nodes(app.render(), node => node.type === 'audio')[0].props.src, '/notification-sounds/medrox-signal.wav');
  assert.equal(app.saves.length, 0);
  app.button('Uložit nastavení').props.onClick();
  await new Promise(setImmediate);
  assert.deepEqual(app.saves[0], { ...initialPreferences, tone: 'signal' });
  assert.equal(nodes((await harness()).render(), node => node.type === 'select').length, 0);
});

test('bulk selection affects only its own category and room, and waits for explicit Save', async () => {
  const app = await harness();
  app.button('Vybrat vše: Provoz sálu').props.onClick();
  assert.equal(nodes(app.render(), n => n.type === 'input' && n.props.role === 'switch' && n.props.checked).length, 11); // sound, one phase, safety + eight operations
  assert.equal(app.saves.length, 0);
  app.button('Zrušit výběr: Provoz sálu').props.onClick();
  app.button('Vybrat vše: Čas a zpoždění').props.onClick();
  app.button('Uložit nastavení').props.onClick();
  await new Promise(setImmediate);
  assert.equal(app.saves.length, 1);
  const [room1, room2] = app.saves[0].rules;
  assert.deepEqual(room1.phaseIds, ['ready']);
  assert.equal(room1.events.length, 9);
  assert.ok(room1.events.includes('emergency_on'));
  assert.ok(room1.events.includes('time_limit'));
  assert.ok(!room1.events.includes('hygiene_on'));
  assert.deepEqual(room2, initialPreferences.rules[1]);
});

const dashboard = app => nodes(app.render(), n => n.type === 'alerts-dashboard')[0].props;

test('desktop renders the statistics-style dashboard with the saved selection of every room', async () => {
  const props = dashboard(await harness(false));
  assert.deepEqual(props.categories.map(item => item.id), ['phases', 'operations', 'timing', 'safety']);
  assert.equal(props.categories.reduce((sum, item) => sum + item.options.length, 0), 22);
  assert.equal(props.categories[0].options[0].color, '#aaa', 'barva fáze z nastavení nemocnice');
  assert.deepEqual(props.allRooms.map(room => [room.id, room.followed, room.selected.phases.join(), room.selected.timing.join(), room.selected.safety.join()]),
    [['room-1', true, 'ready', '', 'emergency_on'], ['room-2', true, 'arrival', 'time_limit', '']]);
  assert.equal(props.ready, true);
  assert.equal(props.dirty, false);
});

test('desktop table edits several rooms at once, can be reverted and saves only on request', async () => {
  const app = await harness(false);
  dashboard(app).onSelect(['room-1', 'room-2', 'foreign'], 'phases', ['ready'], true);
  assert.deepEqual(dashboard(app).allRooms.map(room => room.selected.phases), [['ready'], ['arrival', 'ready']]);
  assert.equal(dashboard(app).dirty, true);
  dashboard(app).onRevert();
  assert.equal(dashboard(app).dirty, false);
  assert.deepEqual(dashboard(app).allRooms[1].selected.phases, ['arrival']);

  dashboard(app).onSelect(['room-2'], 'phases', ['arrival'], false);
  dashboard(app).onSelect(['room-2'], 'timing', ['time_limit'], false);
  assert.equal(dashboard(app).allRooms[1].followed, false, 'sál bez události není sledovaný');
  dashboard(app).onRevert();
  dashboard(app).onUnfollow('room-1');
  dashboard(app).onSelect(['room-1'], 'safety', ['emergency_on'], false);
  assert.equal(dashboard(app).allRooms[0].followed, false, 'odebrání události nezaloží prázdné pravidlo');
  dashboard(app).onSelect(['room-1'], 'timing', ['time_limit'], true);
  assert.equal(app.saves.length, 0);
  dashboard(app).onSave();
  await new Promise(setImmediate);
  assert.deepEqual(app.saves[0].rules, [initialPreferences.rules[1], { roomId: 'room-1', phaseIds: [], events: ['time_limit'] }]);
});

function dashboardTree(overrides = {}) {
  const passthrough = props => React.createElement('div', null, props.head, props.foot, props.children);
  const { AlertsDashboard } = compile('components/alerts/AlertsDashboard.tsx', {
    react: { ...React, useState: value => [typeof value === 'function' ? value() : value, () => {}], useRef: value => ({ current: value }), useEffect: () => {} },
    'lucide-react': new Proxy({}, { get: (_, name) => name === '__esModule' ? false : `icon-${String(name)}` }),
    '../LiveClock': () => null,
    '../ModulePageHeading': () => null,
    '../statistics/AstraAppearance': { useAstraTone: () => ({ tone: 'dark', switchTone: () => {} }), AstraToneSwitch: props => React.createElement('tone-switch', props) },
    '../statistics/FinanceDashboard': { Cell: props => React.createElement('td', null, props.children), FinanceTable: passthrough, number: value => String(value) },
    '../statistics/OverviewDayMetrics': { OverviewMeasures: props => React.createElement('measures', { items: props.items }), OverviewMeter: () => null, OverviewRoomBars: () => null, OverviewRoomTicks: () => null },
    // Lišta, tělo a boční karty sdílené s Nastavením a Statistikami; atrapy vykreslí obsah.
    '../settings/desktop/SettingsShell': {
      SettingsBar: props => React.createElement('div', null, props.filters, props.actions),
      SettingsBody: props => React.createElement('div', null, props.children, props.side),
      SideCard: props => React.createElement('section', null, props.children),
      SideNotes: () => null, FilterGroup: () => null, SearchField: () => null, Switch: () => null,
    },
  });
  const rooms = [{ id: 'a', name: 'Sál A', department: '', available: true, followed: true, selected: { phases: ['ready'] } }, { id: 'b', name: 'Sál B', department: '', available: false, followed: true, selected: { phases: [] } }];
  return AlertsDashboard({ rooms, allRooms: rooms, categories: [{ id: 'phases', label: 'Fáze výkonu', description: '', options: [{ id: 'ready', label: 'Ready', color: '#aaa' }, { id: 'arrival', label: 'Arrival' }] }],
    ready: true, busy: false, saving: false, error: '', saved: '', dirty: false, search: '', followedOnly: false, activeRoomId: 'a', onSelect: () => {},
    delivery: { native: false, user: 'Test', role: '', status: 'Vypnuto', enabled: false, sound: true, note: '', canToggle: false }, ...overrides });
}

test('desktop dashboard labels every cell, locks unavailable rooms and does not show zeros before loading', () => {
  const calls = [];
  const tree = dashboardTree({ onSelect: (...args) => calls.push(args) });
  const cells = nodes(tree, n => n.type === 'input' && n.props.role === 'switch' && n.props['aria-label']);
  assert.deepEqual(cells.map(n => [n.props['aria-label'], n.props.checked, n.props.disabled]), [
    ['Sál A · Ready', true, false], ['Sál A · Arrival', false, false], ['Sál B · Ready', false, true], ['Sál B · Arrival', false, true]]);
  nodes(tree, n => n.type === 'button' && n.props.title === 'Vybrat u zobrazených sálů')[0].props.onClick();
  assert.deepEqual(calls, [[['a'], 'phases', ['arrival'], true]], 'hromadná volba vynechá nedostupný sál');
  // Souhrnná čísla jsou v kartách ukazatelů jako ve Statistikách (sály, sledované, události, pokrytí); před načtením jen „—“.
  const values = overrides => nodes(dashboardTree(overrides), n => n.type === 'measures')[0].props.items.map(item => item.value);
  assert.deepEqual(values({}), ['2', '2 / 2', '1 / 4', '50 %']);
  assert.deepEqual(values({ ready: false, busy: true }), ['—', '—', '—', '—']);
});

test('appearance defaults to the dashboard colours, keeps the app background and offers the light one', () => {
  const root = tree => nodes(tree, n => n.props['data-stats-design'] === 'astra')[0].props['data-astra-tone'];
  const tree = dashboardTree();
  assert.equal(root(tree), 'dark');
  assert.equal(nodes(tree, n => n.type === 'tone-switch' && n.props.tone === 'dark' && n.props.onSwitch).length, 1);
  const appearance = readFileSync(new URL('../../components/statistics/AstraAppearance.tsx', import.meta.url), 'utf8');
  assert.match(appearance, /tone: useAppTheme\(\), switchTone: toggleAppTheme/);
  assert.match(appearance, /Přepnout na světlý vzhled/);
  const module = readFileSync(new URL('../../components/StatisticsModule.tsx', import.meta.url), 'utf8');
  assert.match(module, /data-astra-tone=\{tone\}/);
  assert.match(module, /<AstraToneSwitch tone=\{tone\} onSwitch=\{switchTone\} \/>/);
  const statistics = readFileSync(new URL('../../components/statistics/statistics-astra.css', import.meta.url), 'utf8');
  assert.doesNotMatch(statistics, /html:has\(\.statistics-desktop\[data-stats-design='astra'\]\)/, 'světlé pozadí a menu v tmavém vzhledu neplatí');
});

test('dark appearance keeps 4.5:1 text contrast on the brightest and darkest dashboard background', () => {
  const css = readFileSync(new URL('../../components/statistics/statistics-astra-dark.css', import.meta.url), 'utf8');
  const dark = css.slice(css.indexOf('color-scheme: dark'));
  const token = name => dark.match(new RegExp(`${name}: ([^;]+);`))[1];
  const hex = value => [1, 3, 5].map(index => parseInt(value.slice(index, index + 2), 16));
  const luminance = rgb => { const [r, g, b] = rgb.map(part => part / 255).map(part => part <= .04045 ? part / 12.92 : ((part + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
  const contrast = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + .05) / (lo + .05); };
  for (const name of ['--astra-card', '--astra-tint']) assert.equal(token(name), 'transparent', 'boxy jsou průhledné podle přání uživatele');
  // Záře pozadí má střed nad obrazovkou; #3d55ad je její nejsvětlejší viditelné místo.
  for (const surface of ['#3d55ad', '#172452', '#090d23'].map(hex)) {
    for (const name of ['--stats-text', '--stats-text-strong', '--stats-muted', '--astra-on-background', '--module-tool-muted', '--astra-danger']) assert.ok(contrast(hex(token(name)), surface) >= 4.5, `${name} ${contrast(hex(token(name)), surface).toFixed(2)}`);
  }
  for (const name of ['--astra-brand', '--astra-brand-hover']) assert.ok(contrast([255, 255, 255], hex(token(name))) >= 4.5, name);
});
