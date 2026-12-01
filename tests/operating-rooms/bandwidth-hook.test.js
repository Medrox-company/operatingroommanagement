import { LocalizedFunction } from '../helpers/localized-function.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const source = readFileSync(new URL('../../hooks/useOperatingRoomsData.ts', import.meta.url), 'utf8');
const output = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
} }).outputText;
const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};
const tick = () => new Promise(resolve => setImmediate(resolve));
const room = (revision = 1, overrides = {}) => ({
  id: 'room-a', name: 'Synthetic room', stateRevision: revision,
  staff: { doctor: { id: null }, nurse: { id: null } },
  completedOperations: [{ id: 'archived-cycle' }], statusHistory: [], ...overrides,
});

// Runs the actual hook with provider-scoped SWR cache and React's dependency
// lifecycle simulated locally. No network, clinical session or writes are used.
function harness({ snapshot, fallback = async () => null, detail = async () => null } = {}) {
  let hospital = 'hospital-a';
  let tokenRevision = 1;
  let cursor = 0;
  let effects = [];
  let result;
  let currentEntry;
  const slots = [];
  const entries = new Map();
  const realtime = new Map();
  const requests = [];
  const same = (a, b) => a && b && a.length === b.length && a.every((value, index) => Object.is(value, b[index]));
  const react = {
    useRef(value) { const index = cursor++; return slots[index] ??= { current: value }; },
    useCallback(callback, deps) {
      const index = cursor++;
      if (!same(slots[index]?.deps, deps)) slots[index] = { deps, callback };
      return slots[index].callback;
    },
    useEffect(callback, deps) {
      const index = cursor++;
      if (!same(slots[index]?.deps, deps)) {
        const cleanup = slots[index]?.cleanup;
        slots[index] = { deps };
        effects.push(() => { cleanup?.(); slots[index].cleanup = callback(); });
      }
    },
  };
  const useSWR = (key, fetcher, options) => {
    const id = JSON.stringify(key);
    if (!entries.has(id)) {
      const entry = { data: undefined };
      entry.mutate = async (...args) => {
        if (!args.length) {
          const value = await entry.fetcher();
          entry.data = value;
          return value;
        }
        entry.data = typeof args[0] === 'function' ? args[0](entry.data) : args[0];
        return entry.data;
      };
      entries.set(id, entry);
    }
    currentEntry = entries.get(id);
    currentEntry.fetcher = fetcher;
    currentEntry.options = options;
    return { data: currentEntry.data, isLoading: false, mutate: currentEntry.mutate };
  };
  const imports = {
    react, swr: { __esModule: true, default: useSWR },
    '../contexts/HospitalContext': { useHospital: () => ({ activeHospitalId: hospital, tokenRevision }) },
    '../contexts/RealtimeContext': {
      useRealtimeContext: () => ({ connected: false }),
      useHospitalRealtime: (table, listener) => realtime.set(table, listener),
    },
    '../lib/db': {
      fetchOperatingRoomsSnapshot: async (...args) => { requests.push(args); return snapshot(...args); },
      fetchOperatingRooms: fallback, fetchOperatingRoomById: detail,
      transformSingleRoom: raw => ({ stateRevision: raw.state_revision, name: raw.name }),
    },
  };
  const module = { exports: {} };
  new LocalizedFunction('require', 'module', 'exports', output)(name => {
    assert.ok(Object.hasOwn(imports, name), `Unexpected dependency ${name}`);
    return imports[name];
  }, module, module.exports);
  return {
    requests,
    render(loadAllDetails = false) {
      cursor = 0; effects = [];
      result = module.exports.useOperatingRoomsData({ enabled: true, loadAllDetails });
      for (const effect of effects) effect();
      return result;
    },
    fetch: () => currentEntry.mutate(),
    data: () => currentEntry.data,
    emit: payload => realtime.get('operating_rooms')(payload),
    scope(nextHospital, nextToken = tokenRevision) { hospital = nextHospital; tokenRevision = nextToken; },
  };
}

function localWindow(fn) {
  return async () => {
    const previous = globalThis.window;
    globalThis.window = { addEventListener() {}, removeEventListener() {} };
    try { await fn(); } finally { globalThis.window = previous; }
  };
}
const snapshotOf = (rooms, fullDetails = false) => ({ rooms, snapshot: { hospitalId: 'hospital-a', fullDetails, rows: [] } });

test('unchanged refreshes reuse the previous private snapshot and archive upgrade persists', localWindow(async () => {
  const calls = [];
  const h = harness({ snapshot: async (_hospital, full, previous) => {
    calls.push({ full, previous });
    return snapshotOf([room(1, { statusHistory: full ? [{ stepIndex: 1 }] : [] })], full);
  } });
  h.render(); await h.fetch(); h.render();
  await h.fetch(); h.render();
  assert.equal(calls[0].previous, null);
  assert.ok(calls[1].previous);
  h.render(true); await tick(); h.render(true);
  assert.equal(calls.at(-1).full, true);
  h.render(false); await h.fetch();
  assert.equal(calls.at(-1).full, true);
  assert.deepEqual(h.data()[0].completedOperations, [{ id: 'archived-cycle' }]);
  assert.deepEqual(h.data()[0].statusHistory, [{ stepIndex: 1 }]);
}));

test('an old hospital request is discarded after scope changes', localWindow(async () => {
  const pending = deferred();
  const h = harness({ snapshot: () => pending.promise });
  h.render(); const request = h.fetch(); await tick();
  h.scope('hospital-b', 2); h.render();
  pending.resolve(snapshotOf([room()]));
  await assert.rejects(request, /zařízení se změnilo/);
  assert.equal(h.data(), undefined);
}));

test('failed snapshot and fallback keep the existing rooms instead of publishing an empty list', localWindow(async () => {
  let failed = false;
  const h = harness({ snapshot: async () => failed ? null : snapshotOf([room()]) });
  h.render(); await h.fetch(); h.render();
  const existing = h.data(); failed = true;
  await assert.rejects(h.fetch(), /nepodařilo načíst/);
  assert.equal(h.data(), existing);
}));

test('late detail from the previous login cannot populate the new auth scope', localWindow(async () => {
  const pending = deferred();
  const h = harness({ snapshot: async () => snapshotOf([room()]), detail: () => pending.promise });
  const api = h.render(); await h.fetch(); h.render();
  const read = api.ensureRoomDetails('room-a');
  h.scope('hospital-a', 2); h.render();
  pending.resolve(room(9, { statusHistory: [{ stepIndex: 2 }] }));
  await read;
  assert.equal(h.data(), undefined);
  await h.fetch();
  assert.equal(h.requests.at(-1)[2], null, 'A fresh auth scope must not reuse another login snapshot');
  assert.equal(h.requests.at(-1)[4].size, 0, 'Late detail must not seed the new scope detail set');
}));

test('a concurrent full-history upgrade waits for a light poll and remains the final state', localWindow(async () => {
  const pending = deferred();
  let count = 0;
  const h = harness({ snapshot: async (_hospital, full) => {
    count++;
    if (count === 1) return pending.promise;
    assert.equal(full, true);
    return snapshotOf([room(2, { statusHistory: [{ stepIndex: 1 }] })], true);
  } });
  h.render(); const light = h.fetch(); await tick();
  h.render(true); await tick();
  assert.equal(count, 1, 'The upgrade must not race ahead of the light snapshot');
  pending.resolve(snapshotOf([room()])); await light; await tick();
  assert.equal(count, 2);
  assert.deepEqual(h.data()[0].statusHistory, [{ stepIndex: 1 }]);
}));

test('a newer realtime revision survives an in-flight older poll', localWindow(async () => {
  let pending;
  const h = harness({ snapshot: async () => pending ? pending.promise : snapshotOf([room()]) });
  h.render(); await h.fetch(); h.render();
  pending = deferred(); const read = h.fetch(); await tick();
  h.emit({ eventType: 'UPDATE', new: { id: 'room-a', state_revision: 2, name: 'New state' } });
  h.render();
  pending.resolve(snapshotOf([room(1, { name: 'Old state' })]));
  await read;
  assert.equal(h.data()[0].stateRevision, 2);
  assert.equal(h.data()[0].name, 'New state');
}));

test('realtime deletion during a poll cannot resurrect a cached room', localWindow(async () => {
  let pending;
  const h = harness({ snapshot: async () => pending ? pending.promise : snapshotOf([room()]) });
  h.render(); await h.fetch(); h.render();
  pending = deferred(); const read = h.fetch(); await tick();
  h.emit({ eventType: 'DELETE', old: { id: 'room-a' } }); h.render();
  pending.resolve(snapshotOf([room()])); await read;
  assert.deepEqual(h.data(), []);
}));

test('compact events read archives only when changed, preserving cached cycles otherwise', localWindow(async () => {
  let detailReads = 0;
  const h = harness({ snapshot: async () => snapshotOf([room()]), detail: async () => {
    detailReads++;
    return room(3, { completedOperations: [{ id: 'archived-cycle' }, { id: 'new-cycle' }] });
  } });
  h.render(); await h.fetch(); h.render();
  h.emit({ eventType: 'UPDATE', new: { id: 'room-a', state_revision: 2, name: 'Live phase', __archive_changed: false } });
  await tick(); h.render();
  assert.equal(detailReads, 0);
  assert.deepEqual(h.data()[0].completedOperations, [{ id: 'archived-cycle' }]);
  h.emit({ eventType: 'UPDATE', new: { id: 'room-a', state_revision: 3, __archive_changed: true } });
  await tick();
  assert.equal(detailReads, 1);
  assert.equal(h.data()[0].completedOperations.length, 2);
}));

test('late archive response cannot overwrite a newer live state or resurrect a deleted room', localWindow(async () => {
  let pending = deferred();
  const h = harness({ snapshot: async () => snapshotOf([room()]), detail: () => pending.promise });
  h.render(); await h.fetch(); h.render();
  h.emit({ eventType: 'UPDATE', new: { id: 'room-a', state_revision: 2, __archive_changed: true } });
  h.emit({ eventType: 'UPDATE', new: { id: 'room-a', state_revision: 3, name: 'Newer phase' } }); h.render();
  pending.resolve(room(2, { name: 'Old phase' })); await tick(); h.render();
  assert.equal(h.data()[0].stateRevision, 3);
  assert.equal(h.data()[0].name, 'Newer phase');
  pending = deferred();
  h.emit({ eventType: 'UPDATE', new: { id: 'room-a', state_revision: 4, __archive_changed: true } });
  h.emit({ eventType: 'DELETE', old: { id: 'room-a' } }); h.render();
  pending.resolve(room(4)); await tick();
  assert.deepEqual(h.data(), []);
}));
