import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const source = readFileSync(new URL('../../lib/app-theme.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;

function setup(values = {}, blocked = false) {
  const storage = new Map(Object.entries(values));
  const localStorage = {
    getItem(key) { if (blocked) throw new Error('Storage blocked'); return storage.get(key) ?? null; },
    setItem(key, value) { if (blocked) throw new Error('Storage blocked'); storage.set(key, value); },
  };
  const classes = new Set();
  const root = { dataset: {}, classList: { toggle: (name, enabled) => enabled ? classes.add(name) : classes.delete(name) } };
  const document = { documentElement: root };
  const window = Object.assign(new EventTarget(), { localStorage });
  const exports = {};
  new Function('exports', 'window', 'document', compiled)(exports, window, document);
  return { exports, storage, window, root, classes, boot: () => new Function('document', 'localStorage', exports.appThemeScript)(document, localStorage) };
}

test('web and native start in the same theme for current and legacy preferences', () => {
  for (const [values, expected] of [
    [{}, 'dark'],
    [{ 'or-mobile-theme': 'light' }, 'light'],
    [{ 'medrox-timeline-appearance:v1': 'light' }, 'light'],
    [{ 'medrox-operativity-appearance:v1': 'light' }, 'light'],
    [{ 'medrox-alerts-appearance:v1': 'light' }, 'light'],
    [{ 'or-app-theme': 'invalid', 'medrox-astra-appearance:v1': 'light' }, 'light'],
    [{ 'or-app-theme': 'dark', 'medrox-astra-appearance:v1': 'light' }, 'dark'],
  ]) {
    const web = setup(values);
    const native = setup(values);
    web.boot();
    native.exports.syncStoredAppTheme();
    for (const app of [web, native]) {
      assert.equal(app.root.dataset.appTheme, expected);
      assert.equal(app.classes.has('m-dark'), expected === 'dark');
    }
  }
});

test('switching updates the shared theme immediately, persists it and follows changes in another tab', () => {
  const app = setup({ 'medrox-astra-appearance:v1': 'dark' });
  app.boot();
  const unsubscribe = app.exports.syncAppThemeAcrossTabs();
  app.exports.toggleAppTheme();
  assert.equal(app.storage.get('or-app-theme'), 'light');
  assert.equal(app.exports.getAppTheme(), 'light');
  app.boot();
  assert.equal(app.exports.getAppTheme(), 'light');

  app.storage.set('or-app-theme', 'dark');
  app.window.dispatchEvent(Object.assign(new Event('storage'), { key: 'or-app-theme' }));
  assert.equal(app.exports.getAppTheme(), 'dark');
  assert.equal(app.classes.has('m-dark'), true);
  unsubscribe();
});

test('the current page still switches when storage is blocked', () => {
  const app = setup({}, true);
  app.boot();
  app.exports.toggleAppTheme();
  assert.equal(app.exports.getAppTheme(), 'light');
  assert.equal(app.classes.has('m-dark'), false);
});
