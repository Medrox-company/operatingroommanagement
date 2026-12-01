import { readCzechPresentationFile } from '../helpers/presentation-source.js';
import { LocalizedFunction } from '../helpers/localized-function.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import React from 'react';
import postcss from 'postcss';
import ts from 'typescript';

// Presentation contracts only: no browser, sessions, database or room writes.
const read = path => readCzechPresentationFile(new URL(`../../${path}`, import.meta.url), 'utf8');
const globals = postcss.parse(read('app/globals.css'));
const compact = value => value.replace(/\s+/g, '');

function declarations(selector, media = null) {
  const values = {};
  globals.walkRules(rule => {
    if (!rule.selectors.includes(selector)) return;
    const parentMedia = rule.parent.type === 'atrule' && rule.parent.name === 'media' ? rule.parent.params : null;
    if (parentMedia !== media) return;
    rule.walkDecls(declaration => { values[declaration.prop] = declaration; });
  });
  return values;
}

function parseComponent(path) {
  return ts.createSourceFile(path, read(path), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
}

function openings(source, tagName) {
  const found = [];
  function visit(node) {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && (!tagName || node.tagName.getText(source) === tagName)) found.push(node);
    ts.forEachChild(node, visit);
  }
  visit(source);
  return found;
}

function attribute(node, name) {
  return node.attributes.properties.find(property => ts.isJsxAttribute(property) && property.name.getText() === name);
}

// Only invariant class tokens count: conditional/template expressions cannot
// accidentally make a shared shell appear to exist in just one view mode.
function staticClasses(node) {
  const initializer = attribute(node, 'className')?.initializer;
  if (!initializer) return [];
  if (ts.isStringLiteral(initializer)) return initializer.text.split(/\s+/);
  const expression = ts.isJsxExpression(initializer) ? initializer.expression : null;
  if (expression && ts.isNoSubstitutionTemplateLiteral(expression)) return expression.text.split(/\s+/);
  if (expression && ts.isTemplateExpression(expression)) return expression.head.text.split(/\s+/);
  return [];
}

function ancestorOpenings(node) {
  const ancestors = [];
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (ts.isJsxElement(parent) && parent.openingElement !== node) ancestors.push(parent.openingElement);
  }
  return ancestors;
}

const hasAncestorClass = (node, className) => ancestorOpenings(node).some(parent => staticClasses(parent).includes(className));

test('all desktop titles use the reduced shared dashboard scale, not local container widths', () => {
  const title = declarations('.app-module-title', '(min-width: 768px)');
  const kicker = declarations('.app-module-kicker', '(min-width: 768px)');
  assert.equal(compact(title['font-size'].value), 'clamp(23px,calc((100vw-168px)*0.036),64px)');
  assert.equal(compact(kicker['font-size'].value), 'clamp(8px,calc((100vw-168px)*0.007),11px)');
  assert.equal(kicker['letter-spacing'].value, '0.22em');
  assert.equal(declarations('.app-module-kicker-row', '(min-width: 768px)').gap.value, '8px');
  globals.walkRules(rule => {
    if (!rule.selectors.some(selector => /dashboard/.test(selector) && /\.app-module-(?:title|kicker)(?:\b|-)/.test(selector))) return;
    assert.match(rule.parent.params ?? '', /max-width/, 'Only compact viewport overrides may specialize the shared heading');
  });
});

test('desktop headings shrink gently on tablet, laptop and wide screens without moving copy or changing the mobile base scale', () => {
  const title = declarations('.app-module-title', '(min-width: 768px)');
  const formula = compact(title['font-size'].value).match(/^clamp\(([\d.]+)px,calc\(\(100vw-([\d.]+)px\)\*([\d.]+)\),([\d.]+)px\)$/);
  assert.ok(formula, 'Desktop type must remain one fluid viewport-based clamp');
  const [minimum, gutters, factor, maximum] = formula.slice(1).map(Number);
  for (const width of [768, 1280, 1920, 3840]) {
    const size = Math.min(maximum, Math.max(minimum, (width - gutters) * factor));
    const originalSize = Math.min(72, Math.max(25, (width - 168) * 0.04));
    const ratio = size / originalSize;
    assert.ok(ratio >= 0.88 && ratio <= 0.93, `${width}px headings should be approximately 8–11% smaller than the previous scale, not compressed`);
  }
  assert.deepEqual(Object.keys(title), ['font-size'], 'The desktop adjustment must not move the title with margins, padding or offsets');
  const base = declarations('.app-module-title');
  assert.equal(compact(base['font-size'].value), 'clamp(2.25rem,4.35vw,4.5rem)', 'Phone/base title typography must remain unchanged');
  assert.equal(base['letter-spacing'].value, '-0.055em');
  assert.equal(base['line-height'].value, '0.96');
});

test('shared desktop shell keeps the dashboard 128px / 40px gutters and 40px top inset', () => {
  const shell = declarations('.app-module-shell', '(min-width: 768px)');
  // Bezpečná oblast je na počítači nulová; na iPhonu na šířku a iPadu se přičte.
  assert.equal(shell['padding-left'].value, 'calc(128px + var(--safe-left))');
  assert.equal(shell['padding-right'].value, 'calc(40px + var(--safe-right))');
  assert.equal(shell['padding-top'].value, 'calc(40px + var(--safe-top))');
  assert.ok(shell['padding-top'].important, 'The canonical top inset must win over legacy safe-top/module rules');
  const content = declarations('.app-module-content');
  assert.equal(content.width.value, '100%');
  assert.equal(content['min-width'].value, '0');
  assert.equal(content['max-width'].value, '2400px');
  assert.equal(content['margin-inline'].value, 'auto');
});

test('card and spatial dashboard modes keep the same invariant shell, content and heading', () => {
  const dashboard = parseComponent('components/DashboardModule.tsx');
  const headings = openings(dashboard, 'ModulePageHeading');
  assert.equal(headings.length, 1, 'Switching dashboard view must not mount a differently styled page heading');
  const heading = headings[0];
  assert.ok(hasAncestorClass(heading, 'app-module-shell'));
  assert.ok(hasAncestorClass(heading, 'app-module-content'));
  const conditionalAncestor = ancestorOpenings(heading).some(parent => attribute(parent, 'className')?.initializer?.getText(dashboard).includes('spatialMode'));
  assert.ok(conditionalAncestor, 'The same containing layout serves both dashboard modes');
});

test('Settings grid and carousel reuse shared shell and content geometry', () => {
  const settings = parseComponent('components/SettingsPage.tsx');
  assert.equal(openings(settings, 'ModulePageHeading').length, 0, 'Both desktop views have the canonical heading in SettingsShell');
  const carousel = openings(parseComponent('components/settings/desktop/SettingsCarousel.tsx'), 'SettingsShell')[0];
  assert.ok(hasAncestorClass(carousel, 'app-module-content'));
  const dashboard = openings(settings, 'SettingsDashboard')[0];
  assert.ok(ancestorOpenings(dashboard).some(node => node.tagName.getText(settings) === 'ModuleWrapper'));
  assert.equal(openings(parseComponent('components/settings/desktop/SettingsShell.tsx'), 'ModulePageHeading').length, 1);

  // The grid and every selected Settings module are rendered through this
  // wrapper, rather than duplicating geometry in each view's heading markup.
  const wrapper = settings.statements.flatMap(function find(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(settings) === 'ModuleWrapper') return [node];
    const children = [];
    ts.forEachChild(node, child => { children.push(...find(child)); });
    return children;
  })[0];
  assert.ok(wrapper);
  const wrapperOpenings = [];
  function visit(node) {
    if (ts.isJsxOpeningElement(node)) wrapperOpenings.push(node);
    ts.forEachChild(node, visit);
  }
  visit(wrapper);
  assert.ok(wrapperOpenings.some(node => staticClasses(node).includes('app-module-shell')));
  assert.ok(wrapperOpenings.some(node => staticClasses(node).includes('app-module-content')));
});

test('top-level Statistics and Personnel share the same shell and centered content as Settings', () => {
  const app = parseComponent('App.tsx');
  for (const tag of ['StatisticsModule', 'StaffOverviewModule']) {
    const node = openings(app, tag)[0];
    assert.ok(node, `${tag} must be mounted`);
    assert.ok(hasAncestorClass(node, 'app-module-shell'), `${tag} needs shared page gutters`);
    assert.ok(hasAncestorClass(node, 'app-module-content'), `${tag} needs shared ultrawide placement`);
  }
});

test('desktop Patient Flow uses the shared heading without changing its mobile header', () => {
  // Desktop Toku pacienta je postavený ze stavebnic Statistik/Nastavení: hlavičku (ModulePageHeading)
  // vykresluje sdílený SettingsShell, modul jen připojí FlowDashboard do skrytého mobilního obalu.
  const source = parseComponent('components/FlowMonitorModule.tsx');
  const [dashboard] = openings(source, 'FlowDashboard');
  assert.ok(dashboard, 'Patient Flow needs its desktop dashboard');
  assert.ok(hasAncestorClass(dashboard, 'app-module-content'));
  assert.ok(ancestorOpenings(dashboard).some(node => staticClasses(node).includes('hidden') && staticClasses(node).some(token => token.startsWith('md:'))));
  const flow = parseComponent('components/flow/FlowDashboard.tsx');
  const [shell] = openings(flow, 'SettingsShell');
  assert.ok(shell, 'Patient Flow uses the shared statistics shell');
  assert.equal(attribute(shell, 'title').initializer.text, 'TOK');
  assert.equal(attribute(shell, 'mutedTitle').initializer.text, 'PACIENTA');
  const sections = attribute(shell, 'sections').initializer.expression;
  assert.ok(ts.isArrayLiteralExpression(sections));
  assert.equal(sections.elements.length, 1, 'Patient Flow has only the overview tab');
  const [overview] = sections.elements;
  assert.ok(ts.isObjectLiteralExpression(overview));
  const overviewId = overview.properties.find(property => ts.isPropertyAssignment(property) && property.name.getText(flow) === 'id');
  assert.equal(overviewId?.initializer.text, 'map');
  assert.equal(attribute(shell, 'section').initializer.text, 'map');
  assert.equal(openings(flow, 'FlowLiveView').length, 1, 'The live overview is available directly');
  const settings = parseComponent('components/settings/desktop/SettingsShell.tsx');
  assert.ok(openings(settings, 'ModulePageHeading').length, 'The shared shell renders the module heading');
  assert.ok(openings(source, 'MobileFlowView').length, 'Existing mobile component must stay mounted');
});

test('Timeline retains its shared desktop title, commandbar and mobile view', () => {
  const source = parseComponent('components/TimelineModule.tsx');
  assert.equal(openings(source, 'ModulePageHeading').length, 1, 'Timeline uses the shared module heading');
  assert.ok(openings(source).some(node => staticClasses(node).includes('timeline-commandbar')), 'Timeline commands must remain available');
  assert.ok(openings(source, 'MobileTimelineView').length, 'Existing mobile view must stay mounted');
});

test('Timeline schedule table and commandbar share both content edges without extra side margins', () => {
  const source = parseComponent('components/TimelineModule.tsx');
  const nodes = openings(source);
  const commandbar = nodes.find(node => staticClasses(node).includes('timeline-commandbar'));
  const scheduler = nodes.find(node => staticClasses(node).includes('timeline-scheduler-shell'));
  assert.ok(commandbar, 'Timeline must retain its commandbar');
  assert.ok(scheduler, 'Timeline must retain its schedule table');
  const contentAncestor = node => ancestorOpenings(node).find(parent => staticClasses(parent).includes('app-module-content'));
  const content = contentAncestor(commandbar);
  assert.ok(content, 'Commandbar needs the shared content boundary');
  assert.equal(contentAncestor(scheduler), content, 'Table and commandbar must use the same content boundary');
  assert.ok(!staticClasses(scheduler).some(token => /^(?:[\w-]+:)*m(?:x|l|r|s|e)-/.test(token)), 'Side-margin utilities must not inset the table relative to its controls');
});

test('shared heading pins copy to the row top even when actions are taller than the title', () => {
  const { outputText } = ts.transpileModule(read('components/ModulePageHeading.tsx'), {
    fileName: 'ModulePageHeading.tsx',
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true },
  });
  const module = { exports: {} };
  new LocalizedFunction('require', 'exports', 'module', outputText)(name => {
    if (name.endsWith('.css')) return {};
    if (name === './LiveClock') return () => null;
    assert.equal(name, 'react');
    return React;
  }, module.exports, module);
  const heading = module.exports.default({
    icon: 'Icon', kicker: 'SYSTEM CONTROL', title: 'NASTAVENÍ', mutedTitle: 'SYSTÉMU',
    actions: React.createElement('button', { style: { height: 120 } }, 'Akce'),
  });
  assert.equal(React.Children.toArray(heading.props.children).length, 2, 'Module headings include one shared clock by default');
  const externalClockHeading = module.exports.default({ icon: 'Icon', kicker: 'QA', title: 'QA', showClock: false });
  assert.equal(React.Children.toArray(externalClockHeading.props.children).length, 1, 'Headers that position their own clock do not duplicate it');
  const row = React.Children.toArray(heading.props.children)[0];
  assert.ok(row.props.className.split(/\s+/).includes('items-start'));
  assert.ok(!row.props.className.split(/\s+/).includes('items-end'));
  const [copy, actions] = React.Children.toArray(row.props.children);
  assert.equal(copy.props.className, 'min-w-0');
  assert.equal(React.Children.toArray(actions.props.children)[0].props.style.height, 120);
  const [, plainTitle] = React.Children.toArray(copy.props.children);
  assert.equal(plainTitle.type, 'h1');
  assert.ok(!plainTitle.props.className.split(/\s+/).includes('self-start'), 'Plain titles keep their existing structure');

  const withTitleAfter = module.exports.default({
    icon: 'Icon', kicker: 'APLIKACE PRO ŘÍZENÍ OPERAČNÍCH SÁLŮ', title: 'OPERAČNÍ', mutedTitle: 'SÁLY',
    titleAfter: React.createElement('button', { style: { height: 36 }, 'aria-label': 'Nápověda' }),
  });
  const afterRow = React.Children.toArray(withTitleAfter.props.children)[0];
  const [afterCopy] = React.Children.toArray(afterRow.props.children);
  const [, titleRow] = React.Children.toArray(afterCopy.props.children);
  const [title, help] = React.Children.toArray(titleRow.props.children);
  assert.equal(title.type, 'h1');
  assert.ok(title.props.className.split(/\s+/).includes('self-start'), 'A taller inline help button must not vertically center and shift the title');
  assert.equal(help.props.style.height, 36);
});

test('desktop unification preserves the phone-only hidden kicker rule', () => {
  const displayRules = [];
  globals.walkRules(rule => {
    if (!rule.selectors.includes('.app-module-kicker-row')) return;
    rule.walkDecls('display', declaration => displayRules.push({ value: declaration.value, parent: rule.parent }));
  });
  assert.ok(displayRules.some(rule => rule.value === 'flex' && rule.parent.type === 'root'));
  const hidden = displayRules.filter(rule => rule.value === 'none');
  assert.equal(hidden.length, 1);
  assert.equal(hidden[0].parent.name, 'media');
  assert.equal(hidden[0].parent.params, '(max-width: 767px)');
});
