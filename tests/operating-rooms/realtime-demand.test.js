import { LocalizedFunction } from '../helpers/localized-function.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import React from 'react';
import ts from 'typescript';

const output = ts.transpileModule(readFileSync(new URL('../../contexts/RealtimeContext.tsx', import.meta.url), 'utf8'), {
  compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText;
const tick = () => new Promise(resolve => setImmediate(resolve));

async function harness(transport = 'operating_rooms') {
  let cursor = 0;
  let effects = [];
  let hospital = 'hospital-a';
  let revision = 1;
  const slots = [];
  const channels = [];
  const states = [];
  const removals = [];
  const refreshes = [];
  const same = (a, b) => a && b && a.length === b.length && a.every((value, i) => Object.is(value, b[i]));
  const client = {
    channel(name) {
      const channel = { name, bindings: new Map(), status: null,
        on(_type, filter, callback) { this.bindings.set(filter.table, { filter, callback }); return this; },
        subscribe(callback) { this.status = callback; return this; },
        ready() { this.status('SUBSCRIBED'); },
        emit(table, event) { this.bindings.get(table).callback(event); },
      };
      channels.push(channel); return channel;
    },
    removeChannel: async channel => { removals.push(channel); },
  };
  const imports = {
    react: { ...React,
      useRef: value => { const i = cursor++; return slots[i] ??= { current: value }; },
      useState: value => { cursor++; return [value, next => states.push(next)]; },
      useMemo: factory => factory(),
      useCallback: callback => callback,
      useEffect(callback, deps) {
        const i = cursor++;
        if (!same(slots[i]?.deps, deps)) {
          const cleanup = slots[i]?.cleanup;
          slots[i] = { deps };
          effects.push(() => { cleanup?.(); slots[i].cleanup = callback(); });
        }
      },
    },
    '../lib/room-live-transport': {
      resolveRoomLiveTable: async () => transport,
      normalizeRoomLiveRecord: (row, physicalTable) => !row ? null : physicalTable === 'operating_rooms' ? row
        : row.live_state ? { ...row.live_state, id: row.id, hospital_id: row.hospital_id, __archive_changed: row.archive_changed }
        : row.id ? { id: row.id, hospital_id: row.hospital_id } : null,
    },
    '../lib/logger': { logger: { debug() {}, warn() {} } },
    '../lib/supabase': { isSupabaseConfigured: true, getHospitalRealtimeClient: async () => client },
    './HospitalContext': { useHospital: () => ({ activeHospitalId: hospital, tokenRevision: revision }) },
  };
  const module = { exports: {} };
  new LocalizedFunction('require', 'module', 'exports', output)(name => {
    assert.ok(Object.hasOwn(imports, name), `Unexpected dependency ${name}`);
    return imports[name];
  }, module, module.exports);
  const render = () => {
    cursor = 0; effects = [];
    const tree = module.exports.RealtimeProvider({ children: null });
    for (const effect of effects) effect();
    return tree.props.value;
  };
  const originalWindow = globalThis.window;
  globalThis.window = { dispatchEvent: event => { refreshes.push(event.type); } };
  const value = render(); await tick();
  return { value, channels, removals, states, refreshes,
    async scope(nextHospital, nextRevision) { hospital = nextHospital; revision = nextRevision; render(); await tick(); },
    cleanup() {
      for (const slot of slots) slot?.cleanup?.();
      globalThis.window = originalWindow;
    },
  };
}
const event = (hospital = 'hospital-a') => ({ eventType: 'UPDATE', new: { id: 'synthetic', hospital_id: hospital }, old: {} });

test('only core clinical tables remain live without auxiliary consumers', async () => {
  const h = await harness();
  try {
    assert.equal(h.channels.length, 1);
    assert.deepEqual([...h.channels[0].bindings.keys()], ['operating_rooms', 'room_status_history', 'staff', 'workflow_statuses', 'app_settings']);
    h.channels[0].ready();
    assert.equal(h.states.at(-1), true);
  } finally { h.cleanup(); }
});

test('auxiliary subscriptions are reference counted without reconnecting core', async () => {
  const h = await harness();
  try {
    const received = [];
    const offA = h.value.subscribe('devices', payload => received.push(['A', payload]));
    const channel = h.channels[1];
    const offB = h.value.subscribe('devices', payload => received.push(['B', payload]));
    assert.equal(h.channels.length, 2);
    channel.emit('devices', event());
    assert.equal(received.length, 2);
    offA();
    assert.equal(h.removals.length, 0);
    channel.emit('devices', event());
    assert.equal(received.length, 3);
    offB();
    assert.deepEqual(h.removals, [channel]);
    channel.emit('devices', event());
    assert.equal(received.length, 3, 'Queued events after final unsubscribe are ignored');
    assert.ok(!h.removals.includes(h.channels[0]));
  } finally { h.cleanup(); }
});

test('auxiliary join, late consumers, reconnect and reopening each trigger authoritative catch-up', async () => {
  const h = await harness();
  try {
    let readyA = 0; let readyB = 0;
    const offA = h.value.subscribe('notifications_log', () => {}, () => { readyA++; });
    const channel = h.channels[1];
    assert.equal(readyA, 0);
    channel.ready();
    assert.equal(readyA, 1);
    const offB = h.value.subscribe('notifications_log', () => {}, () => { readyB++; });
    assert.equal(readyB, 1, 'A consumer mounting after join also catches up');
    channel.status('CHANNEL_ERROR'); channel.ready();
    assert.equal(readyA, 2); assert.equal(readyB, 2);
    assert.deepEqual(h.refreshes, ['hospitalAccessRefreshRequested']);
    offA(); offB();
    h.value.subscribe('notifications_log', () => {}, () => { readyA++; });
    const reopened = h.channels[2];
    assert.notEqual(reopened, channel);
    channel.ready(); assert.equal(readyA, 2, 'Disposed callbacks cannot refresh a reopened module');
    reopened.ready(); assert.equal(readyA, 3);
  } finally { h.cleanup(); }
});

test('hospital/token replacement retires every old channel and keeps tenant filtering', async () => {
  const h = await harness();
  try {
    const received = [];
    let ready = 0;
    h.value.subscribe('devices', payload => received.push(payload), () => { ready++; });
    const oldCore = h.channels[0]; const oldAux = h.channels[1];
    await h.scope('hospital-b', 2);
    assert.ok(h.removals.includes(oldCore)); assert.ok(h.removals.includes(oldAux));
    const nextAux = h.channels[3];
    assert.equal(nextAux.bindings.get('devices').filter.filter, 'hospital_id=eq.hospital-b');
    oldAux.emit('devices', event()); oldAux.ready();
    nextAux.emit('devices', event());
    assert.equal(received.length, 0); assert.equal(ready, 0);
    nextAux.emit('devices', event('hospital-b')); nextAux.ready();
    assert.equal(received.length, 1); assert.equal(ready, 1);
  } finally { h.cleanup(); }
});


test('a supported narrow room transport replaces the legacy binding and routes logical clinical events', async () => {
  const h = await harness('operating_room_live_state');
  try {
    const core = h.channels[0];
    assert.ok(core.bindings.has('operating_room_live_state'));
    assert.ok(!core.bindings.has('operating_rooms'), 'Never subscribe to both room transports');
    const received = [];
    h.value.subscribe('operating_rooms', payload => received.push(payload));
    core.emit('operating_room_live_state', { eventType: 'UPDATE', new: {
      id: 'room-a', hospital_id: 'hospital-a', archive_changed: true,
      live_state: { current_step_index: 3, is_emergency: true },
    }, old: {} });
    assert.equal(received[0].table, 'operating_rooms');
    assert.equal(received[0].new.is_emergency, true);
    assert.equal(received[0].new.__archive_changed, true);
    core.emit('operating_room_live_state', { eventType: 'UPDATE', new: { id: 'room-a', hospital_id: 'hospital-a' }, old: {} });
    assert.equal(received.length, 1, 'Malformed mirror updates must not become partial clinical state');
    core.emit('operating_room_live_state', { eventType: 'DELETE', new: {}, old: { id: 'room-a' } });
    assert.equal(received[1].old.id, 'room-a');
  } finally { h.cleanup(); }
});
