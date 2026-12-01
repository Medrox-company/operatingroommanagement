import { LocalizedFunction } from '../helpers/localized-function.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import React from 'react';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
function load(path, imports) {
  const { outputText } = ts.transpileModule(read(path), {
    fileName: path,
    compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const module = { exports: {} };
  new LocalizedFunction('require', 'exports', 'module', outputText)(name => {
    assert.ok(Object.hasOwn(imports, name), `Unexpected dependency: ${name}`);
    return imports[name];
  }, module.exports, module);
  return module.exports;
}
const model = load('lib/dashboard-view.ts', {});
const Placeholder = () => null;
const props = {
  rooms: [{ id: 'real-room', name: 'Konfigurovaný sál' }], roomsLoaded: true,
  onSelectRoom: () => {}, onEmergency: () => {}, onLock: () => {},
};
function elements(node, predicate) {
  if (Array.isArray(node)) return node.flatMap(child => elements(child, predicate));
  if (!React.isValidElement(node)) return [];
  return [...(predicate(node) ? [node] : []), ...Object.values(node.props).flatMap(value => elements(value, predicate))];
}
function chosen(tree) {
  return elements(tree, element => element.type === 'button' && element.props['aria-pressed'] === true)
    .find(element => ['Karty', '3D dispozice'].includes(element.props['aria-label']))?.props['aria-label'];
}

// Execute the actual client component with bounded hooks: render first, then
// flush only layout effects before its simulated paint. No provider/backend IO.
function harness(storage, initialHospital = 'hospital-a', initialPermission = true, initialDesktop = true) {
  let hospital = initialHospital;
  let permission = initialPermission;
  let desktop = initialDesktop;
  let slots = [];
  let cursor = 0;
  let pending = [];
  let dirty = false;
  const gridEnabled = [];
  const same = (a, b) => a && b && a.length === b.length && a.every((value, index) => Object.is(value, b[index]));
  const hooks = {
    ...React, memo: component => component,
    useState: initial => {
      const index = cursor++;
      slots[index] ??= { value: typeof initial === 'function' ? initial() : initial };
      return [slots[index].value, next => {
        const value = typeof next === 'function' ? next(slots[index].value) : next;
        if (!Object.is(value, slots[index].value)) { slots[index].value = value; dirty = true; }
      }];
    },
    useMemo: (factory, deps) => {
      const index = cursor++;
      if (!same(slots[index]?.deps, deps)) slots[index] = { value: factory(), deps };
      return slots[index].value;
    },
    useCallback: (callback, deps) => hooks.useMemo(() => callback, deps),
    useEffect: () => {},
    useLayoutEffect: (effect, deps) => {
      const index = cursor++;
      if (!same(slots[index]?.deps, deps)) { slots[index] = { deps }; pending.push(effect); }
    },
  };
  const Dashboard = load('components/DashboardModule.tsx', {
    react: hooks, 'next/dynamic': () => Placeholder, 'lucide-react': require('lucide-react'),
    './LiveClock': Placeholder, './RoomCard': Placeholder, './mobile/MobileRoomOverview': Placeholder,
    './mobile/MobileShell': { MobileHeader: Placeholder }, './ModulePageHeading': Placeholder,
    '../contexts/HospitalContext': { useHospital: () => ({ activeHospitalId: hospital }) },
    '../contexts/AuthContext': { useAuth: () => ({ hasSubmoduleAccess: () => permission }) },
    '../hooks/useMediaQuery': { useMediaQuery: query => {
      assert.equal(query, '(min-width: 768px)');
      return desktop;
    } },
    '../hooks/useCurrentRoomSpecialties': { useCurrentRoomSpecialties: () => ({ currentByRoom: new Map() }) },
    '../hooks/useTimelineCompletedOperations': { useTimelineCompletedOperations: () => ({ completedOperationsByRoom: new Map() }) },
    '../lib/completed-operations': { mergeCompletedOperations: () => [] },
    '../hooks/useSpatialProject': { preloadSpatialProject: () => Promise.resolve() },
    './spatial/SpatialLoadingBar': Placeholder, './spatial/SpatialDashboardView': Placeholder,
    '../hooks/useDashboardGridLayout': { useDashboardGridLayout: (_, enabled) => { gridEnabled.push(enabled); return null; } },
    '../lib/dashboard-view': model,
    './tutorial/tutorial.css': {}, './dashboard/dashboard-ios.css': {},
  }).default;
  const render = () => { cursor = 0; pending = []; dirty = false; return Dashboard(props); };
  return {
    gridEnabled,
    render,
    paint: () => {
      let tree = render();
      for (let pass = 0; pass < 6; pass++) {
        for (const effect of pending) effect();
        if (!dirty) return tree;
        tree = render();
      }
      assert.fail('Layout restoration did not settle');
    },
    remount: () => { slots = []; return render(); },
    hospital: value => { hospital = value; },
    permission: value => { permission = value; },
    desktop: value => { desktop = value; },
    storage,
  };
}
function withStorage(values, run, failures = {}) {
  const previous = globalThis.window;
  const stored = new Map(Object.entries(values));
  const accesses = [];
  const storage = {
    getItem: key => { accesses.push(key); if (failures.read) throw new Error('Storage blocked'); return stored.get(key) ?? null; },
    setItem: (key, value) => { if (failures.write) throw new Error('Storage blocked'); stored.set(key, value); },
  };
  try {
    globalThis.window = { localStorage: storage };
    run({ storage, stored, accesses });
  } finally {
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  }
}

test('retired views open cards immediately and migrate only the active facility preference', () => {
  for (const retired of ['carousel', 'ios']) withStorage({ 'or-dashboard-view:hospital-a': retired, 'or-dashboard-view:hospital-b': 'ios' }, ({ storage, stored }) => {
    const app = harness(storage);
    for (const tree of [harness(storage).render(), app.paint(), app.remount()]) {
      assert.equal(chosen(tree), 'Karty');
      assert.equal(elements(tree, element => element.props.className?.split(' ').includes('dashboard-room-grid')).length, 1);
      assert.equal(elements(tree, element => element.props['aria-label'] === 'Carousel').length, 0);
      assert.equal(elements(tree, element => element.props['aria-label'] === 'iOS').length, 0);
    }
    assert.ok(app.gridEnabled.every(Boolean));
    assert.equal(stored.get('or-dashboard-view:hospital-a'), 'cards');
    assert.equal(stored.get('or-dashboard-view:hospital-b'), 'ios');
  });
});
test('missing/invalid preference keeps original Cards, and spatial remains permission-gated on first frame', () => {
  for (const [saved, permission, expected] of [[null, true, 'Karty'], ['unknown', true, 'Karty'], ['cards', true, 'Karty'], ['spatial', false, 'Karty'], ['spatial', true, '3D dispozice'], ['carousel', false, 'Karty'], ['ios', true, 'Karty']]) {
    withStorage(saved ? { 'or-dashboard-view:hospital-a': saved } : {}, ({ storage }) => {
      assert.equal(chosen(harness(storage, 'hospital-a', permission).render()), expected);
    });
  }
});
test('facility switch resolves its own preference before paint; neither selection overwrites the other', () => {
  withStorage({ 'or-dashboard-view:hospital-a': 'spatial', 'or-dashboard-view:hospital-b': 'cards' }, ({ storage, stored, accesses }) => {
    const app = harness(storage);
    assert.equal(chosen(app.paint()), '3D dispozice');
    app.hospital('hospital-b');
    assert.equal(chosen(app.paint()), 'Karty');
    app.hospital('hospital-a');
    assert.equal(chosen(app.paint()), '3D dispozice');
    app.hospital(null);
    assert.equal(chosen(app.paint()), 'Karty');
    assert.equal(stored.get('or-dashboard-view:hospital-a'), 'spatial');
    assert.equal(stored.get('or-dashboard-view:hospital-b'), 'cards');
    assert.ok(!accesses.includes('or-dashboard-view:null'));
  });
});
test('revoked spatial access falls back before paint without replacing the saved spatial preference', () => {
  withStorage({ 'or-dashboard-view:hospital-a': 'spatial' }, ({ storage, stored }) => {
    const app = harness(storage);
    assert.equal(chosen(app.render()), '3D dispozice');
    app.permission(false);
    assert.equal(chosen(app.paint()), 'Karty');
    assert.equal(stored.get('or-dashboard-view:hospital-a'), 'spatial');
  });
});
test('manual selection persists under the original facility key and restores on remount', () => {
  withStorage({}, ({ storage, stored }) => {
    const app = harness(storage);
    const button = elements(app.render(), element => element.type === 'button' && element.props['aria-label'] === '3D dispozice')[0];
    button.props.onClick();
    assert.equal(stored.get('or-dashboard-view:hospital-a'), 'spatial');
    assert.equal(chosen(app.remount()), '3D dispozice');
  });
});
test('mobile ignores saved 3D without mounting it or erasing the desktop preference', () => {
  withStorage({ 'or-dashboard-view:hospital-a': 'spatial' }, ({ storage, stored }) => {
    const app = harness(storage, 'hospital-a', true, false);
    const checkMobile = tree => {
      assert.equal(chosen(tree), 'Karty');
      assert.equal(elements(tree, element => element.props['aria-label']?.includes('3D')).length, 0);
      assert.equal(elements(tree, element => 'onCameraModeChange' in element.props).length, 0);
      assert.equal(elements(tree, element => 'viewControls' in element.props).length, 0);
    };
    checkMobile(app.render());
    checkMobile(app.paint());
    app.desktop(true);
    assert.equal(chosen(app.paint()), '3D dispozice');
    app.desktop(false);
    checkMobile(app.paint());
    assert.equal(stored.get('or-dashboard-view:hospital-a'), 'spatial');
  });
});

test('mobile settings remove the 3D entry and guard an already selected editor', () => {
  const source = read('components/SettingsPage.tsx');
  assert.match(source, /useMediaQuery\('\(min-width: 768px\)'\)/);
  assert.match(source, /canViewSpatial = isDesktop && hasSubmoduleAccess\('dashboard.spatial'\)/);
  assert.match(source, /if \(item.id === 'spatial'\) return canViewSpatial/);
  assert.match(source, /selectedModule === 'spatial' && canViewSpatial/);
});
test('blocked storage does not crash initial render or manual selection', () => {
  withStorage({}, ({ storage }) => {
    const app = harness(storage);
    assert.equal(chosen(app.paint()), 'Karty');
    const button = elements(app.render(), element => element.type === 'button' && element.props['aria-label'] === '3D dispozice')[0];
    assert.doesNotThrow(() => button.props.onClick());
    assert.equal(chosen(app.render()), '3D dispozice');
  }, { read: true, write: true });
});
test('non-browser render keeps a safe default without touching browser storage', () => {
  const previous = globalThis.window;
  try {
    delete globalThis.window;
    assert.equal(chosen(harness(null).render()), 'Karty');
    assert.match(read('App.tsx'), /DashboardModule = dynamic\([^\n]+ssr: false/);
  } finally {
    if (previous !== undefined) globalThis.window = previous;
  }
});


test('retired iOS restores Cards with the existing proportional card graphics and measured grid sizing', () => {
  withStorage({ 'or-dashboard-view:hospital-a': 'ios' }, ({ storage }) => {
    const app = harness(storage);
    for (const tree of [app.render(), app.remount()]) {
      assert.equal(chosen(tree), 'Karty');
      const grids = elements(tree, element => element.props.className?.split(' ').includes('dashboard-ios-grid'));
      assert.equal(grids.length, 1);
      const cards = elements(grids[0], element => Boolean(element.props.room));
      assert.equal(cards.length, 1);
    }
    assert.ok(app.gridEnabled.every(enabled => enabled === true));
  });
});

test('retired preferences still open cards when migration cannot be saved', () => {
  for (const retired of ['carousel', 'ios']) withStorage({ 'or-dashboard-view:hospital-a': retired }, ({ storage }) => {
    assert.equal(chosen(harness(storage).paint()), 'Karty');
  }, { write: true });
});
