import { LocalizedFunction } from '../helpers/localized-function.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import ts from 'typescript';

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
function compile(path, imports) {
  const code = ts.transpileModule(read(path), { compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const mod = { exports: {} };
  new LocalizedFunction('require', 'module', 'exports', code)(name => {
    if (name.endsWith('.css')) return {};
    assert.ok(Object.hasOwn(imports, name), name);
    return imports[name];
  }, mod, mod.exports);
  return mod.exports;
}
function nodes(node, match) {
  if (Array.isArray(node)) return node.flatMap(child => nodes(child, match));
  if (!React.isValidElement(node)) return [];
  if (typeof node.type === 'function') return nodes(node.type(node.props), match);
  return [...(match(node) ? [node] : []), ...nodes(node.props.children, match)];
}
const icons = new Proxy({}, { get: (_, name) => name === '__esModule' ? false : `icon-${String(name)}` });
const h = React.createElement;
const shell = {
  SettingsShell: p => h('shell', { sections: p.sections, section: p.section, onSection: p.onSection }, p.children),
  SettingsBar: p => h('div', null, p.filters, p.actions),
  SettingsBody: p => h('div', null, p.children, p.side),
  SettingsDialog: p => h('dialog', { onSubmit: p.onSubmit, onClose: p.onClose }, p.children, p.footer),
  SideCard: p => h('div', { title: p.title }, p.children),
  SideNotes: p => h('notes', { items: p.items }),
  Switch: p => h('switch', p),
  CheckCell: p => h('check', p),
};
const finance = { FinanceTable: p => h('table', { empty: p.isEmpty }, p.head, p.children, p.foot), number: String };
const day = { OverviewMeasures: p => h('measures', { items: p.items }), OverviewMeter: () => null, OverviewRoomBars: () => null, OverviewRoomTicks: () => null };
const measures = tree => nodes(tree, n => n.type === 'measures')[0].props.items.map(item => item.value);
const byText = (tree, text) => nodes(tree, n => n.type === 'button' && [].concat(n.props.children).includes(text))[0];
const states = values => { let cursor = 0; return { ...React, useState: initial => [cursor < values.length ? values[cursor++] : initial, () => {}] }; };

test('landing lists only accessible modules and opens the chosen one', () => {
  const { SettingsDashboard } = compile('components/settings/desktop/SettingsDashboard.tsx', {
    react: React, 'lucide-react': icons, './SettingsShell': shell,
    '../../../contexts/AuthContext': { ROLE_LABELS: { aro: 'ARO' }, useAuth: () => ({ user: { name: 'ARO', role: 'aro' }, modules: [] }) },
    '../../../contexts/HospitalContext': { useHospital: () => ({ activeHospital: null }) },
  });
  const items = [{ id: 'rooms', group: 'provoz', title: 'Operační sály', description: 'x', icon: 'i' }, { id: 'staff', group: 'personal', title: 'Personál', description: 'y', icon: 'i' }];
  const opened = [];
  const render = over => SettingsDashboard({ items, visible: items, group: 'all', query: '', onGroup: () => {}, onQuery: () => {}, onOpen: id => opened.push(id), onCarousel: () => opened.push('carousel'), ...over });
  const cards = nodes(render(), n => n.type === 'button' && !n.props['aria-label']);
  assert.equal(cards.length, 2);
  cards[1].props.onClick();
  nodes(render(), n => n.props['aria-label'] === 'Zobrazit jako karusel')[0].props.onClick();
  assert.deepEqual(opened, ['staff', 'carousel']);
  assert.ok(nodes(render(), n => n.type === 'dd' && n.props.children === '—').length > 0, 'bez zařízení je pomlčka');
  assert.equal(nodes(render(), n => n.type === 'notes').length, 0, 'bez načtených modulů se stav nevymýšlí');
  assert.equal(nodes(render({ visible: [] }), n => n.type === 'button' && !n.props['aria-label']).length, 0);
});

const { HospitalView, HOSPITAL_FIELDS } = compile('components/settings/desktop/HospitalView.tsx', {
  react: React, 'lucide-react': icons, './SettingsShell': shell, '../../statistics/FinanceDashboard': finance, '../../statistics/OverviewDayMetrics': day,
  '../../statistics/SelectMenu': { SelectMenu: p => h('select-menu', p) },
});
const saved = { id: 'a', hospital_name: 'Nemocnice', hospital_city: 'Liberec' };
const hospitalView = over => HospitalView({ hospital: saved, hospitals: [saved], activeHospitalId: 'a', loading: false, saving: false, message: null, isAdmin: true, onSelectHospital() {}, onNewHospital() {}, onChange() {}, onSave() {}, onRevert() {}, summary: null, ...over });

test('facility details save only a real change with a name and never before loading', () => {
  const disabled = over => byText(hospitalView(over), 'Uložit informace').props.disabled;
  assert.equal(disabled(), true, 'beze změny není co ukládat');
  assert.equal(disabled({ hospital: { ...saved, hospital_city: 'Praha' } }), false);
  assert.equal(disabled({ hospital: { ...saved, hospital_name: ' ' } }), true);
  assert.equal(disabled({ hospital: { ...saved, hospital_city: 'Praha' }, saving: true }), true);
  assert.equal(byText(hospitalView({ isAdmin: false }), 'Uložit informace'), undefined);
  assert.equal(nodes(hospitalView(), n => ['input', 'textarea'].includes(n.type)).length, HOSPITAL_FIELDS.length);
  assert.ok(nodes(hospitalView({ isAdmin: false }), n => n.type === 'input').every(n => n.props.disabled));
  assert.deepEqual(measures(hospitalView()).slice(0, 2), ['2 / 9', '1']);
  assert.deepEqual(measures(hospitalView({ loading: true })).slice(0, 2), ['—', '—']);
});

const ROLES = [{ id: 'admin', label: 'Administrátor' }, { id: 'aro', label: 'ARO' }];
function modulesView({ open = [], ...props } = {}) {
  const calls = [];
  const toggles = Object.fromEntries(['handleGlobalToggle', 'handleSubmoduleToggle', 'handleRoleToggle', 'handleSubmoduleRoleToggle'].map(name => [name, (...args) => calls.push([name, ...args])]));
  const { ModulesView } = compile('components/settings/desktop/ModulesView.tsx', {
    react: states(['all', '', open, false]), 'lucide-react': icons, './SettingsShell': shell, './DevicesTable': { DevicesTable: 'devices-table' },
    '../../statistics/FinanceDashboard': finance, '../../statistics/OverviewDayMetrics': day, '../../../lib/i18n/language': { getAppLocale: () => 'cs-CZ' },
    '../ModulesPanel': { ROLE_DEFS: ROLES, useModuleToggles: () => ({ pendingKey: null, toggleError: '', ...toggles }) },
    '../settings-tabs': { SETTINGS_TAB_SUBMODULE: { hospital: 'settings.hospital', modules: 'settings.modules' } },
  });
  const modules = [{ id: 'settings', name: 'Nastavení', is_enabled: true, allowed_roles: ['admin'] }, { id: 'acute-requests', name: 'Akutní výkony', is_enabled: false, allowed_roles: ['aro'] }];
  const submodules = ['hospital', 'modules', 'access'].map(id => ({ id: `settings.${id}`, module_id: 'settings', name: id, is_enabled: true, allowed_roles: ['admin'] }));
  return { tree: ModulesView({ isAdmin: true, canManageRoles: true, modules, submodules, summary: null, ...props }), calls };
}

test('role matrix keeps permissions, locked parts and disabled modules', () => {
  const { tree, calls } = modulesView({ open: ['settings'] });
  const checks = nodes(tree, n => n.type === 'check');
  assert.deepEqual(checks.filter(n => n.props.label.startsWith('hospital')), [], 'zařízení spravuje jen superadministrátor');
  checks.find(n => n.props.label === 'Nastavení: ARO').props.onChange();
  checks.find(n => n.props.label === 'access: Administrátor').props.onChange();
  assert.deepEqual(calls, [['handleRoleToggle', 'settings', 'aro', false], ['handleSubmoduleRoleToggle', 'settings.access', 'admin', true]]);
  assert.ok(checks.filter(n => n.props.label.startsWith('Akutní')).every(n => n.props.disabled), 'vypnutý modul nejde nastavovat');
  assert.equal(nodes(tree, n => n.type === 'switch' && n.props.label.endsWith('podmodul modules'))[0].props.disabled, true, 'řídicí podmodul zůstává zapnutý');
  const readonly = modulesView({ open: ['settings'], canManageRoles: false }).tree;
  assert.ok(nodes(readonly, n => ['check', 'switch'].includes(n.type)).every(n => n.props.disabled));
  assert.equal(nodes(modulesView({ isAdmin: false }).tree, n => n.type === 'table').length, 0);
  assert.deepEqual(measures(tree), ['1 / 2', '3 / 3', '1 / 2']);
  assert.deepEqual(measures(modulesView({ modules: [], submodules: [] }).tree), ['—', '—', '—']);
});

const { DatabaseView, ConfirmDataDialog } = compile('components/settings/desktop/DatabaseView.tsx', {
  react: React, 'lucide-react': icons, './SettingsShell': shell, '../../statistics/FinanceDashboard': finance, '../../../lib/i18n/language': { getAppLocale: () => 'cs-CZ' },
});

test('data operations only open a confirmation and restore needs a valid backup', () => {
  const resets = [];
  const view = over => DatabaseView({ isAdmin: true, onRequestReset: mode => resets.push(mode), lastResult: null, exportLoading: false, exportMessage: null, onExport() {}, importFile: null, importPreview: null, importError: null, onImportFile() {}, onRequestImport() {}, onClearImport() {}, summary: null, ...over });
  byText(view(), 'Smazat data').props.onClick();
  byText(view(), 'Kompletní reset').props.onClick();
  assert.deepEqual(resets, ['operational', 'full']);
  assert.equal(byText(view(), 'Obnovit data').props.disabled, true);
  assert.equal(byText(view({ importFile: { name: 'x.json' } }), 'Obnovit data').props.disabled, true);
  assert.equal(byText(view({ importFile: { name: 'x.json' }, importPreview: { totalRows: 1, tableCount: 1 } }), 'Obnovit data').props.disabled, false);
  assert.equal(nodes(view({ isAdmin: false }), n => n.type === 'button').length, 0);
});

test('destructive dialogs require the exact phrase', () => {
  let confirmed = 0;
  const dialog = over => ConfirmDataDialog({ kind: 'full', confirmText: '', onConfirmTextChange() {}, loading: false, result: null, onConfirm: () => { confirmed += 1; }, onClose() {}, ...over });
  const submit = over => { nodes(dialog(over), n => n.type === 'dialog')[0].props.onSubmit(); return nodes(dialog(over), n => n.props.type === 'submit')[0]?.props.disabled; };
  for (const over of [{}, { confirmText: 'smazat data' }, { confirmText: 'OBNOVIT DATA' }, { confirmText: 'SMAZAT DATA', loading: true }, { kind: 'import', confirmText: 'SMAZAT DATA' }]) assert.equal(submit(over), true);
  assert.equal(submit({ confirmText: 'SMAZAT DATA', result: { success: true, message: '' } }), undefined, 'po úspěchu nejde spustit znovu');
  assert.equal(confirmed, 0);
  assert.equal(submit({ confirmText: 'SMAZAT DATA' }), false);
  assert.equal(submit({ kind: 'import', confirmText: 'OBNOVIT DATA' }), false);
  assert.equal(confirmed, 2);
});

test('access table counts real accounts and protects global and superadmin accounts', () => {
  const users = [
    { id: '1', name: 'ARO', email: 'a', role: 'aro', is_active: true, has_access: true, access_is_global: false, has_password: false },
    { id: '2', name: 'Super', email: 's', role: 'superadmin', is_active: true, has_access: true, access_is_global: true, has_password: true },
  ];
  const render = (over = {}, props = {}) => compile('components/settings/desktop/AccessView.tsx', {
    react: states(['all', '']), 'lucide-react': icons, './SettingsShell': shell, '../../statistics/FinanceDashboard': finance, '../../statistics/OverviewDayMetrics': day,
    '../../../lib/i18n/language': { getAppLocale: () => 'cs-CZ' }, '../../../contexts/AuthContext': { ROLE_LABELS: { aro: 'ARO' } },
    '../../../hooks/useHospitalAccess': { useHospitalAccess: () => ({ accessUsers: users, accessLoading: false, accessSaving: null, accessError: null, passwordFor: null, passwordDone: null, canChangePasswordOf: role => role !== 'superadmin', ...over }) },
    '../HospitalSsoSettings': { HospitalSsoSettings: 'hospital-sso-settings' },
  }).AccessView({ user: null, isAdmin: true, isSuperAdmin: false, onLogout() {}, hospitalName: null, hospitalId: 'h', ...props });
  assert.deepEqual(measures(render()), ['2 / 2', '1 / 2', '2 / 2']);
  assert.deepEqual(measures(render({ accessUsers: [], accessLoading: true })), ['—', '—', '—']);
  assert.equal(nodes(render(), n => n.type === 'switch').length, 1, 'globální přístup nejde vypnout');
  assert.deepEqual(nodes(render(), n => n.type === 'button' && n.props['aria-label']?.startsWith('Heslo')).map(n => n.props.disabled), [false, true]);
  const sso = props => nodes(render({}, props), n => n.type === 'hospital-sso-settings');
  assert.equal(sso({}).length, 0);
  assert.equal(sso({ isSuperAdmin: true, hospitalId: null }).length, 0);
  assert.equal(sso({ isSuperAdmin: true })[0].props.hospitalId, 'h');
});

test('settings screens keep the statistics shell with the shared appearance switch', () => {
  const source = read('components/settings/desktop/SettingsShell.tsx');
  assert.match(source, /data-stats-design="astra" data-astra-tone=\{tone\}/);
  assert.match(source, /<AstraToneSwitch tone=\{tone\} onSwitch=\{switchTone\} \/>/);
  assert.match(read('components/SystemSettingsModule.tsx'), /if \(!isMobileViewport\) return \(\s*<SystemSettingsDashboard/, 'mobil má dál původní podobu');
});

test('carousel walks around, opens only the front card and stops without modules', () => {
  const items = ['rooms', 'staff', 'devices'].map(id => ({ id, title: id, description: id, icon: 'i', accentColor: '#22D3EE' }));
  const effects = [];
  let paused = false;
  const carouselLayout = compile('lib/carousel-layout.ts', {});
  const { SettingsCarousel } = compile('components/settings/desktop/SettingsCarousel.tsx', {
    react: { ...React, useState: initial => [initial === false ? paused : initial, () => {}], useRef: value => ({ current: value }), useEffect: run => effects.push(run) },
    'lucide-react': icons, './SettingsShell': shell, '../../../lib/i18n/language': { getAppLanguage: () => 'cs' },
    '../../../lib/carousel-layout': carouselLayout,
  });
  let index = 0; const opened = [];
  const render = over => SettingsCarousel({ items, activeIndex: index, onIndex: value => { index = typeof value === 'function' ? value(index) : value; }, onOpen: id => opened.push(id), viewToggle: null, ...over });
  const cards = over => nodes(render(over), n => n.type === 'button' && n.props.style);
  const stage = () => nodes(render(), n => Object.hasOwn(n.props, 'data-settings-carousel'))[0];
  assert.equal(nodes(stage(), n => n.type === 'button').length, items.length, 'karusel obsahuje pouze ovládací prvky karet');
  const lastCard = cards()[2].props.style;
  assert.equal(lastCard.transform, 'translate3d(calc(-1 * var(--carousel-step)), 9px, -118px) rotateY(11deg) scale(0.905)');
  assert.ok(Math.abs(lastCard.opacity - .82) < 1e-10);
  assert.equal(carouselLayout.carouselPlacement(5, 0, 12).style.pointerEvents, 'none');
  const frames = [];
  const previousFrame = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = run => frames.push(run);
  try {
    const focused = [];
    const targets = items.map(item => ({ focus: () => focused.push(item.id) }));
    const press = key => stage().props.onKeyDown({ key, preventDefault() {}, currentTarget: { querySelectorAll: () => targets } });
    press('ArrowLeft');
    assert.equal(index, 2);
    press('ArrowRight');
    assert.equal(index, 0);
    frames.forEach(run => run());
    assert.deepEqual(focused, ['devices', 'rooms']);
  } finally {
    globalThis.requestAnimationFrame = previousFrame;
  }
  cards()[1].props.onClick();
  assert.deepEqual([index, opened.length], [1, 0], 'boční karta se jen posune dopředu');
  cards()[1].props.onClick();
  assert.deepEqual(opened, ['staff']);
  assert.deepEqual(cards().map(n => n.props.tabIndex), [-1, 0, -1]);
  assert.equal(nodes(render({ items: [] }), n => n.type === 'button').length, 0);

  const timers = []; const previous = globalThis.window;
  globalThis.window = { matchMedia: () => ({ matches: false }), setInterval: run => timers.push(run), clearInterval() {} };
  try {
    effects.length = 0; render(); effects[0]();
    assert.equal(timers.length, 1);
    timers[0]();
    assert.equal(index, 2);
    paused = true; effects.length = 0; render(); effects[0]();
    assert.equal(timers.length, 1, 'pod myší a s fokusem karusel stojí');
  } finally { globalThis.window = previous; }
});

test('carousel cards have a light appearance driven by the shared switch', () => {
  const css = read('components/settings/desktop/settings-desktop.module.css');
  const shared = read('components/ui/carousel-layout.module.css');
  assert.match(css, /\[data-astra-tone='light'\] \.stage/);
  assert.match(shared, /\[data-astra-tone='light'\] \.stage \.motion:is\(\[aria-current='true'\], \[aria-pressed='true'\]\)/);
});
