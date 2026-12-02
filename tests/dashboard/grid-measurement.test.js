import { LocalizedFunction } from '../helpers/localized-function.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import { calculateDashboardGridLayout } from '../../lib/dashboard-grid-layout.js';

function loadHook(react) {
  const fileName = 'hooks/useDashboardGridLayout.ts';
  const { outputText } = ts.transpileModule(readFileSync(new URL(`../../${fileName}`, import.meta.url), 'utf8'), {
    fileName,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const module = { exports: {} };
  new LocalizedFunction('require', 'exports', 'module', outputText)(name => {
    if (name === 'react') return react;
    assert.equal(name, '../lib/dashboard-grid-layout');
    return { calculateDashboardGridLayout };
  }, module.exports, module);
  return module.exports.useDashboardGridLayout;
}

function eventTarget() {
  const listeners = new Map();
  return {
    addEventListener(type, callback) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(callback);
    },
    removeEventListener(type, callback) { listeners.get(type)?.delete(callback); },
    dispatch(type) { for (const callback of listeners.get(type) ?? []) callback(); },
    count(type) { return listeners.get(type)?.size ?? 0; },
  };
}

function withMeasuredGrid(run) {
  const names = ['window', 'ResizeObserver', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame'];
  const original = new Map(names.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  const styles = new Map();
  const frames = new Map();
  const observers = [];
  const desktop = { ...eventTarget(), matches: true };
  const windowTarget = { ...eventTarget(), matchMedia: () => desktop };
  const computed = { paddingBottom: '0px', paddingLeft: '0px', paddingRight: '0px' };
  const module = {
    clientHeight: 930, clientTop: 0, scrollTop: 0,
    computed: { ...computed, paddingBottom: '24px' },
    getBoundingClientRect: () => ({ top: 0 }),
    querySelector(selector) {
      if (selector === '.dashboard-page-header') return header;
      if (selector === '.dashboard-ios-footer') return footer;
      return null;
    },
  };
  const appContent = {
    // Cards content keeps its existing automatic height while the window grows.
    clientHeight: 821, clientTop: 0, scrollTop: 0, computed,
    getBoundingClientRect: () => ({ top: 40 - module.scrollTop }),
  };
  const cardContent = { clientWidth: 1730, computed: { ...computed, paddingBottom: '8px' },
    getBoundingClientRect: () => ({ top: gridOffset - module.scrollTop }),
  };
  const header = { name: 'Cards heading' };
  const footer = { height: 120, getBoundingClientRect() { return { height: this.height }; } };
  let gridOffset = 120;
  const grid = {
    parentElement: cardContent,
    dataset: {},
    style: {
      setProperty: (name, value) => styles.set(name, value),
      removeProperty: name => styles.delete(name),
    },
    closest(selector) {
      if (selector === '.dashboard-module') return module;
      if (selector === '.app-module-content') return appContent;
      return null;
    },
    getBoundingClientRect: () => ({ top: gridOffset - module.scrollTop }),
  };
  let frameId = 0;
  let deps;
  let cleanup;
  let pending;
  const ref = { current: null };
  const useGrid = loadHook({
    useRef: () => ref,
    useLayoutEffect(effect, nextDeps) {
      if (!deps || nextDeps.some((value, index) => !Object.is(value, deps[index]))) {
        deps = nextDeps;
        pending = effect;
      }
    },
  });
  const flush = () => {
    const callbacks = [...frames.values()];
    frames.clear();
    for (const callback of callbacks) callback();
  };
  const render = (enabled = true) => {
    pending = undefined;
    useGrid(15, enabled, 200, 'ios');
    ref.current = grid;
    if (pending) {
      cleanup?.();
      cleanup = pending();
    }
  };
  const layout = () => {
    const value = name => Number.parseFloat(styles.get(name));
    const columns = value('--dashboard-columns');
    const gap = value('--dashboard-grid-gap');
    const width = (value('--dashboard-grid-width') - (columns - 1) * gap) / columns;
    const height = value('--dashboard-card-height');
    assert.ok(width > 0 && height > 0, 'room cards have visible dimensions');
    const viewport = module;
    const availableHeight = viewport.clientHeight - gridOffset - parseFloat(viewport.computed.paddingBottom)
      - parseFloat(cardContent.computed.paddingBottom) - (footer?.height ?? 0);
    const rows = Math.ceil(15 / columns);
    assert.ok(rows * height + (rows - 1) * gap <= availableHeight + 1e-8, 'all rows fit above the footer');
    assert.ok(value('--dashboard-grid-width') <= cardContent.clientWidth, 'all columns fit beside the navigation');
    assert.ok(Math.abs(width / height - 1.25) < 1e-8, 'the measured composition retains 5:4');
    return { columns, width, height };
  };

  try {
    globalThis.window = windowTarget;
    globalThis.getComputedStyle = element => element.computed;
    globalThis.requestAnimationFrame = callback => { frames.set(++frameId, callback); return frameId; };
    globalThis.cancelAnimationFrame = id => frames.delete(id);
    globalThis.ResizeObserver = class {
      elements = new Set();
      disconnected = false;
      constructor(callback) { this.callback = callback; observers.push(this); }
      observe(element) { this.elements.add(element); }
      disconnect() { this.disconnected = true; }
      resize() { assert.equal(this.disconnected, false); this.callback(); }
    };
    run({
      render, layout, flush, styles, frames, grid, module, appContent, cardContent, observers, desktop, windowTarget, header, footer,
    });
  } finally {
    cleanup?.();
    for (const name of names) {
      const descriptor = original.get(name);
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
}

test('Cards resize from the available window height without feedback from the centered grid', () => {
  withMeasuredGrid(h => {
    h.render();
    const initial = h.layout();
    h.module.clientHeight = 1200;
    h.windowTarget.dispatch('resize');
    h.flush();
    const taller = h.layout();
    assert.ok(taller.height > initial.height, 'a taller window enlarges the same fifteen cards');
    h.grid.getBoundingClientRect = () => ({ top: 260 });
    h.observers[0].resize();
    h.flush();
    assert.deepEqual(h.layout(), taller, 'centering the grid does not reduce the measured space or trigger size feedback');
    assert.equal(h.appContent.clientHeight, 821, 'the auto content box did not supply the new viewport height');

    h.module.clientHeight = 870;
    h.observers[0].resize();
    h.flush();
    const shorter = h.layout();
    assert.ok(shorter.height < initial.height, 'a shorter fitting window reduces both card dimensions');
    h.module.clientHeight = 520;
    h.observers[0].resize();
    h.flush();
    const compact = h.layout();
    assert.ok(compact.height < shorter.height, 'small windows shrink the cards instead of requiring scrolling');
    h.module.scrollTop = 300;
    h.windowTarget.dispatch('resize');
    h.flush();
    assert.deepEqual(h.layout(), compact, 'an old scroll offset must not enlarge the available space');
  });
});

test('Cards reserve the footer and remeasure when it wraps without resizing from the content box', () => {
  withMeasuredGrid(h => {
    h.module.clientHeight = 1200;
    h.render();
    const cards = h.layout();
    const observer = h.observers[0];
    assert.ok(observer.elements.has(h.header), 'the heading is observed');
    assert.ok(observer.elements.has(h.footer), 'the footer is observed');

    h.footer.height = 220;
    observer.resize();
    h.flush();
    const tallerFooter = h.layout();
    assert.ok(tallerFooter.height < cards.height, 'footer wrapping leaves less space for the cards');
    h.appContent.clientHeight = 2000;
    observer.resize();
    h.flush();
    assert.deepEqual(h.layout(), tallerFooter, 'the auto-height content box cannot enlarge the available window');

    h.footer.height = 120;
    observer.resize();
    h.flush();
    assert.deepEqual(h.layout(), cards, 'unwrapping the footer restores the original usable window');
  });
});

test('mobile and disabled grids release desktop sizing and pending resize work', () => {
  withMeasuredGrid(h => {
    h.render();
    h.desktop.matches = false;
    h.desktop.dispatch('change');
    h.flush();
    assert.equal(h.styles.size, 0, 'mobile keeps its independent layout');
    assert.equal(h.grid.dataset.density, undefined);
    h.desktop.matches = true;
    h.desktop.dispatch('change');
    h.flush();
    h.layout();

    h.observers[0].resize();
    assert.equal(h.frames.size, 1);
    h.render(false);
    assert.equal(h.frames.size, 0, 'disabling the grid cancels the queued measurement');
    assert.equal(h.styles.size, 0);
    assert.equal(h.observers[0].disconnected, true);
    assert.equal(h.windowTarget.count('resize'), 0);
    assert.equal(h.desktop.count('change'), 0);
  });
});
