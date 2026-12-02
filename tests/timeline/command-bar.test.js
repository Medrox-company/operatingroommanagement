import { LocalizedFunction } from '../helpers/localized-function.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const load = (path, requireStub) => {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.React, esModuleInterop: true,
  } });
  const module = { exports: {} };
  new LocalizedFunction('require', 'module', 'exports', outputText)(requireStub, module, module.exports);
  return module.exports;
};
const constants = load('../../components/timeline/constants.ts', name => { throw Error(name); });
const { TimelineCommandBar } = load('../../components/timeline/TimelineCommandBar.tsx', name => {
  if (name === 'react') return React;
  if (name === './constants') return constants;
  if (name === 'lucide-react') return new Proxy({}, { get: () => props => React.createElement('svg', props) });
  if (name === 'framer-motion') return {
    AnimatePresence: ({ children }) => React.createElement(React.Fragment, {}, children),
    motion: new Proxy({}, { get: () => ({ children, initial, animate, exit, transition, ...props }) => React.createElement('div', props, children) }),
  };
  throw Error(`Unexpected runtime dependency: ${name}`);
});
const elements = node => {
  if (!React.isValidElement(node)) return [];
  return [node, ...React.Children.toArray(node.props.children).flatMap(elements)];
};
const props = overrides => {
  const state = { sortMode: 'default', showSortMenu: true, showToolsMenu: true, showLegend: true, showSummary: false, density: 'auto', scrubActive: false };
  const events = [];
  const setters = Object.fromEntries(['SortMode', 'ShowSortMenu', 'ShowToolsMenu', 'ShowLegend', 'ShowSummary', 'Density', 'ScrubActive', 'ShowHistory', 'ShowAttention', 'ShowSimulator', 'ShowForecast', 'ShowPhaseOptimizer', 'ShowFingerprint', 'ShowStats'].map(name => {
    const key = name[0].toLowerCase() + name.slice(1);
    return ['set' + name, value => { state[key] = typeof value === 'function' ? value(state[key]) : value; events.push(key); }];
  }));
  return { state, events, input: { ...state, ...setters, activeStatuses: [],
    exitScrub: () => events.push('exitScrub'), isFullscreen: false,
    toggleFullscreen: () => events.push('fullscreen'), attentionCount: 2,
    lastUpdated: new Date('2026-10-31T12:00:00Z'), isRefreshing: false,
    handleRefresh: () => events.push('refresh'), onRefresh: () => {}, ...overrides,
  } };
};
const getButton = (tree, label) => elements(tree).find(e => e.type === 'button' && e.props['aria-label'] === label);

test('retired controls are absent and the responsive toolbar keeps its operational actions', () => {
  const { input } = props();
  const tree = TimelineCommandBar(input);
  for (const label of ['Hustota řádků', 'Legenda časové osy', 'Časová lupa — stav sálů v čase']) assert.equal(getButton(tree, label), undefined);
  const html = renderToStaticMarkup(tree);
  assert.doesNotMatch(html, /Časová lupa|Obnovit data|Hustota řádků|Legenda časové osy|Zobrazit denní souhrn|Řadit sály|Řazení sálů|Podle názvu|Podle stavu|timeline-toolbar--ios/);
  for (const label of ['Historie', 'Triáž pozornosti', 'Pokročilé nástroje', 'Režim celé obrazovky (TV)']) assert.ok(getButton(tree, label));
  assert.ok(elements(tree).some(element => element.props.role === 'menuitem' && element.props.children?.some?.(child => child?.props?.children === 'Celá obrazovka')), 'the tablet tools retain fullscreen access');
});

test('header actions preserve history, attention and fullscreen handlers', () => {
  const { input, state, events } = props();
  const tree = TimelineCommandBar(input);
  for (const label of ['Historie', 'Triáž pozornosti', 'Režim celé obrazovky (TV)']) getButton(tree, label).props.onClick();
  assert.equal(state.showHistory, true);
  assert.equal(state.showAttention, true);
  assert.ok(events.includes('fullscreen'));
});

test('tools still run their action and close the menu', () => {
  const { input, state } = props();
  const tree = TimelineCommandBar(input);
  const all = elements(tree);
  const tool = all.find(e => e.props['data-tour'] === 'tl-tool-forecast');
  tool.props.onClick();
  assert.equal(state.showForecast, true);
  assert.equal(state.showToolsMenu, false);

});
