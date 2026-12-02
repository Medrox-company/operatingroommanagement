import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

// Klasický mobilní vzhled byl odstraněn (2026-12-01): Cliniq je jediný vzhled.
// Atribut je v serverovém HTML, takže první vykreslení nikdy neukáže jiný vzhled.
const root = new URL('../../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');

test('the document always carries the Cliniq design attribute from the first paint', () => {
  const layout = read('app/layout.tsx');
  assert.match(layout, /<html[^>]*\sdata-app-design="cliniq"/);
  assert.doesNotMatch(layout, /'classic'|getItem\('or-app-design'\)/, 'No stored choice may switch the phone back to the removed Classic design');
});

test('no source still offers or reads a design choice', () => {
  assert.equal(existsSync(new URL('hooks/useAppDesign.ts', root)), false);
  const offenders = [];
  const walk = dir => {
    for (const name of readdirSync(dir)) {
      if (name === 'node_modules' || name.startsWith('.')) continue;
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(tsx?|jsx?)$/.test(name) && /useAppDesign|chooseDesign/.test(readFileSync(path, 'utf8'))) offenders.push(path);
    }
  };
  for (const dir of ['app', 'components', 'hooks', 'contexts', 'lib']) walk(new URL(dir, root).pathname);
  assert.deepEqual(offenders, []);
});
