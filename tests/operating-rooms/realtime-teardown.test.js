import { LocalizedFunction } from '../helpers/localized-function.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import React from 'react';
import ts from 'typescript';

// Exercise queued websocket callbacks without a real connection or clinical IO.
async function harness() {
  const effects = [];
  const bindings = new Map();
  let removed = 0;
  const channel = {
    on: (_event, filter, callback) => { bindings.set(filter.table, { filter, callback }); return channel; },
    subscribe: () => channel,
  };
  const dependencies = {
    react: { ...React, useRef: value => ({ current: value }), useState: value => [value, () => {}],
      useCallback: callback => callback, useMemo: callback => callback(), useEffect: callback => effects.push(callback) },
    '../lib/room-live-transport': { resolveRoomLiveTable: async () => 'operating_rooms', normalizeRoomLiveRecord: row => row },
    '../lib/logger': { logger: { debug() {}, warn() {} } },
    '../lib/supabase': { isSupabaseConfigured: true, getHospitalRealtimeClient: async () => ({
      channel: () => channel, removeChannel: async () => { removed++; },
    }) },
    './HospitalContext': { useHospital: () => ({ activeHospitalId: 'hospital-a', tokenRevision: 1 }) },
  };
  const source = readFileSync(new URL('../../contexts/RealtimeContext.tsx', import.meta.url), 'utf8');
  const output = ts.transpileModule(source, { compilerOptions: {
    jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
  } }).outputText;
  const module = { exports: {} };
  new LocalizedFunction('require', 'module', 'exports', output)(name => {
    assert.ok(Object.hasOwn(dependencies, name), `Unexpected runtime dependency: ${name}`);
    return dependencies[name];
  }, module, module.exports);
  const tree = module.exports.RealtimeProvider({ children: null });
  const cleanups = effects.map(callback => callback());
  await Promise.resolve();
  await Promise.resolve();
  return { value: tree.props.value, bindings, removed: () => removed,
    cleanup: () => cleanups.forEach(cleanup => cleanup?.()) };
}

test('queued messages from a disposed channel cannot invalidate current consumers', async () => {
  const app = await harness();
  const received = [];
  app.value.subscribe('operating_rooms', payload => received.push(payload));
  const binding = app.bindings.get('operating_rooms');
  assert.equal(binding.filter.filter, 'hospital_id=eq.hospital-a');
  const event = { eventType: 'UPDATE', new: { id: 'room-a', hospital_id: 'hospital-a' }, old: {} };
  binding.callback(event);
  assert.equal(received.length, 1);
  binding.callback({ ...event, new: { id: 'foreign', hospital_id: 'hospital-b' } });
  assert.equal(received.length, 1);
  app.cleanup();
  assert.equal(app.removed(), 1);
  binding.callback(event);
  assert.equal(received.length, 1, 'Late events must not cause reads or cache mutation after cleanup');
});
