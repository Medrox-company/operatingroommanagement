import { LocalizedFunction } from '../helpers/localized-function.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import React from 'react';
import ts from 'typescript';

// Exercise the real inventory and component handlers. Radix focus trapping,
// dismissal, clipping and visual contrast are verified in the browser.
const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const compilerOptions = { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true };
const inventory = {};
new LocalizedFunction('exports', ts.transpileModule(read('lib/operativity-navigation.ts'), { compilerOptions }).outputText)(inventory);
const compiled = ts.transpileModule(read('components/planning/OperativityNavigation.tsx'), { compilerOptions }).outputText;

function nodes(node, predicate) {
  if (Array.isArray(node)) return node.flatMap(child => nodes(child, predicate));
  if (!React.isValidElement(node)) return [];
  return [...(predicate(node) ? [node] : []), ...nodes(node.props.children, predicate)];
}
function text(node) {
  if (Array.isArray(node)) return node.map(text).join('');
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  return React.isValidElement(node) ? text(node.props.children) : '';
}
const buttons = tree => nodes(tree, node => node.type === 'button');
const oldSections = tree => nodes(tree, node => node.type === 'nav' && typeof node.props['aria-label'] === 'string' && /^(Sekce:|Výsledky hledání sekcí)/.test(node.props['aria-label']))[0];

function harness({ isAdmin = false, allowedViews = inventory.OPERATIVITY_NAVIGATION.flatMap(group => group.items.map(item => item.id)), currentView = 'home', counts = {} } = {}) {
  const state = [], effects = [], calls = [];
  let cursor = 0;
  const imports = {
    react: { ...React, useState(initial) {
      const index = cursor++;
      if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial;
      return [state[index], value => { state[index] = typeof value === 'function' ? value(state[index]) : value; }];
    }, useEffect: (effect, dependencies) => effects.push({ effect, dependencies }), useRef: current => ({ current }) },
    'react-dom': { createPortal: children => React.createElement('portal', null, children) },
    '@radix-ui/react-dialog': { Root: 'dialog-root', Trigger: 'dialog-trigger', Portal: 'dialog-portal', Overlay: 'dialog-overlay', Content: 'dialog-content', Title: 'dialog-title', Close: 'dialog-close' },
    'lucide-react': new Proxy({}, { get: (_, key) => key === '__esModule' ? false : `icon-${String(key)}` }),
    '../LiveClock': { __esModule: true, default: () => null },
    '../../contexts/AuthContext': { useAuth: () => ({ isAdmin }) },
    '../../lib/operativity-navigation': inventory,
    './operativity-workspace.module.css': {}, './operativity-radial-navigation.css': {},
  };
  const mod = { exports: {} };
  new LocalizedFunction('require', 'module', 'exports', compiled)(name => {
    assert.ok(Object.hasOwn(imports, name), name);
    return imports[name];
  }, mod, mod.exports);
  const props = { navigationRef: { current: null }, currentView, allowedViews, counts, onNavigate: view => calls.push(['navigate', view]), onAction: action => calls.push(['action', action]), onOpenShared: () => calls.push(['shared']) };
  return {
    calls, props,
    render() { cursor = 0; return mod.exports.default(props); },
    open() { nodes(this.render(), node => node.type === 'dialog-root')[0].props.onOpenChange(true); return this.render(); },
  };
}



const menus = tree => nodes(tree, node => node.type === 'details');
test('dropdown groups and subsections expose only permitted destinations', () => {
 const app = harness({allowedViews:['map','free'], currentView:'map'});
 const tree = app.render();
 assert.equal(menus(tree).length, 2);
 assert.deepEqual(buttons(tree).map(text), ['Operační sály 3D','Společný rozpis sálů','Volné kapacity']);
 assert.equal(buttons(tree)[0].props['aria-current'], 'page');
 app.props.allowedViews = [];
 assert.deepEqual(buttons(app.render()).map(text), ['Společný rozpis sálů']);
});
test('shared schedule opens the saved editor even without a loaded draft', () => {
 const app = harness({allowedViews: []});
 const [button] = buttons(app.render());
 button.props.onClick({ currentTarget: { closest: () => null } });
 assert.deepEqual(app.calls, [['shared']]);
});
test('selecting a subsection closes the menu, restores focus and navigates', () => {
 const app = harness({allowedViews:['map']});
 let closed = false, focused = false;
 buttons(app.render())[0].props.onClick({currentTarget:{closest: () => ({removeAttribute: key => { closed = key === 'open'; }, querySelector: () => ({focus: () => { focused = true; }})})}});
 assert.equal(closed, true);
 assert.equal(focused, true);
 assert.deepEqual(app.calls, [['navigate','map']]);
});
test('Escape dismisses a group without navigating; removed toolbar stays absent', () => {
 const app = harness(); let closed = false;
 menus(app.render())[0].props.onKeyDown({key:'Escape', preventDefault(){}, target:{closest: () => ({removeAttribute(){closed=true;},querySelector: () => ({focus(){}})})}});
 assert.equal(closed,true); assert.deepEqual(app.calls,[]);
 assert.equal(buttons(app.render()).some(b => text(b) === 'Hromadná úprava'), false);
 const admin = harness({isAdmin:true});
 assert.equal(buttons(admin.render()).some(b => text(b) === 'Nový požadavek'), false);
});
