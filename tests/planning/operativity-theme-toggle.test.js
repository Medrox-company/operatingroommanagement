import { LocalizedFunction } from '../helpers/localized-function.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
test('planner applies the requested theme once and ignores invalid messages', () => {
  const source = readFileSync(new URL('../../lib/operativity-frame.ts', import.meta.url), 'utf8');
  const appearanceHandler = source.slice(source.indexOf("  if(message.type==='appearance')"), source.indexOf("  if(message.type==='publish-preview')"));
  const state = { theme: 'dark' };
  const applied = [];
  const rendered = [];
  const receive = new LocalizedFunction('S', 'applyTheme', 'render', `return message => {${appearanceHandler}}`)(
    state, () => applied.push(state.theme), () => rendered.push(state.theme),
  );
  for (const theme of ['light', 'light', 'invalid', 'dark']) receive({ type: 'appearance', theme });
  assert.deepEqual(applied, ['light', 'dark']);
  assert.deepEqual(rendered, applied);
  assert.match(source, /theme\(t\)\{medroxSend\(\{type:'appearance',theme:t\.dataset\.v\}\);\}/);
});
