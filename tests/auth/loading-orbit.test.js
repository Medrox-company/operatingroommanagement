import { readCzechPresentationFile } from '../helpers/presentation-source.js';
import { LocalizedFunction } from '../helpers/localized-function.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
const read = p => readCzechPresentationFile(new URL(`../../${p}`, import.meta.url), 'utf8');
test('verification retains auth gating and accessible status with the accepted mobile backdrop', () => {
  const app = read('App.tsx');
  const css = read('components/mobile/mobile-auth-loading.css');
  assert.match(app, /if \(appAccessLoading\)/);
  assert.match(app, /aria-label="Ověřuji přihlášení"/);
  assert.match(app, /role="status"/);
  assert.match(css, /max-width: 767px/);
  assert.match(css, /#00000066/);
  assert.match(css, /mobile-orbit-background-v3\.png/);
  assert.match(css, /backdrop-filter: blur\(12px\)/);
  assert.match(css, /prefers-reduced-motion: reduce/);
});

test('module fallback waits for authenticated hospital permissions before choosing a view', () => {
  const app = read('App.tsx');
  const start = app.indexOf('    if (!isAuthenticated || authLoading || hospitalLoading || permissionsLoading) return;');
  assert.ok(start > 0);
  const body = app.slice(start, app.indexOf('\n  }, [currentView, defaultView', start));
  const run = state => {
    const changes = [];
    const names = ['isAuthenticated', 'authLoading', 'hospitalLoading', 'permissionsLoading', 'currentView', 'defaultView'];
    new LocalizedFunction(...names, 'isModuleEnabled', 'setSelectedRoomId', 'setSelectedAcuteRoom', 'setCurrentView', body)(
      ...names.map(key => state[key]), id => id === 'dashboard', () => {}, () => {}, view => changes.push(view));
    return changes;
  };
  const ready = { isAuthenticated: true, authLoading: false, hospitalLoading: false, permissionsLoading: false, currentView: 'no-access', defaultView: 'dashboard' };
  assert.deepEqual(run(ready), ['dashboard']);
  for (const field of ['authLoading', 'hospitalLoading', 'permissionsLoading']) assert.deepEqual(run({ ...ready, [field]: true }), []);
  assert.deepEqual(run({ ...ready, isAuthenticated: false }), []);
  assert.deepEqual(run({ ...ready, currentView: 'dashboard', defaultView: 'no-access' }), [], 'Do not override an actually permitted dashboard');
});
