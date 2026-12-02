import { LocalizedFunction } from '../helpers/localized-function.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
const output = ts.transpileModule(readFileSync(new URL('../../lib/aro-reconcile-client.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const exports = {}; new LocalizedFunction('exports', output)(exports);
const { createAroReconciler } = exports;

test('600 clock/render ticks cannot repeat a successful request for an unchanged room state', async () => {
  let calls = 0;
  const reconcile = createAroReconciler(async () => { calls++; });
  for (let i = 0; i < 600; i++) await reconcile('room-1', 'revision-1:missing');
  assert.equal(calls, 1);
  await reconcile('room-1', 'revision-2:missing');
  assert.equal(calls, 2, 'Clinical change permits immediate reconciliation');
  await reconcile('room-2', 'revision-1:missing'); assert.equal(calls, 3);
});

test('parallel ticks share one write attempt; transient failures remain retryable after backoff', async () => {
  let calls = 0, now = 0, finish;
  const reconcile = createAroReconciler(() => { calls++; return new Promise((resolve, reject) => { finish = reject; }); }, () => now);
  const first = reconcile('room', 'one');
  await reconcile('room', 'one'); await reconcile('room', 'two');
  assert.equal(calls, 1);
  finish(new Error('offline')); await first;
  now = 59_999; await reconcile('room', 'one'); assert.equal(calls, 1);
  now = 60_000; const retry = reconcile('room', 'one'); assert.equal(calls, 2);
  finish(new Error('offline')); await retry;
});

test('a real clinical change is not delayed by a previous failure backoff', async () => {
  let calls = 0;
  const reconcile = createAroReconciler(async () => { calls++; throw new Error('offline'); }, () => 0);
  await reconcile('room', 'revision-1'); await reconcile('room', 'revision-2');
  assert.equal(calls, 2);
});
