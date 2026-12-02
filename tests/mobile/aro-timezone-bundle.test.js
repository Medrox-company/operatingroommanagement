import { LocalizedFunction } from '../helpers/localized-function.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import ts from 'typescript';
import { build } from 'vite';

function mobileDefines(timeZone) {
  const source = readFileSync(new URL('../../vite.mobile.config.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
    .replaceAll('import.meta.url', JSON.stringify(new URL('../../vite.mobile.config.ts', import.meta.url).href));
  const module = { exports: {} };
  new LocalizedFunction('require','module','exports',compiled)(name => {
    if (name === 'vite') return { defineConfig: value => value, loadEnv: () => ({ NEXT_PUBLIC_OPERATINGROOM_TIMEZONE: timeZone }) };
    if (name === '@vitejs/plugin-react') return { __esModule: true, default: () => ({ name: 'test-react' }) };
    if (name === 'node:url') return { fileURLToPath, URL };
    throw new Error(`Unexpected build configuration dependency: ${name}`);
  },module,module.exports);
  return module.exports.default({ mode: 'production' }).define;
}

test('production mobile ARO bundle imports without Node process and uses configured hospital timezone', async () => {
  for (const configured of [undefined, 'Europe/Prague', 'America/Toronto']) {
    // Bundle the actual shared helper through Vite, using the actual mobile
    // defines. No .env, Supabase connection, native app or UI fixture involved.
    const result = await build({ configFile: false, logLevel: 'silent', define: mobileDefines(configured),
      build: { write: false, minify: false, target: 'es2022',
        lib: { entry: fileURLToPath(new URL('../../lib/aro-overtime.ts',import.meta.url)), formats: ['es'] } } });
    const outputs = Array.isArray(result) ? result.flatMap(bundle => bundle.output) : result.output;
    const code = outputs.find(item => item.type === 'chunk' && item.isEntry).code;
    assert.doesNotMatch(code, /process\.env/, 'A native browser has no Node process global');
    const commonjs = ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const exported = {};
    new LocalizedFunction('exports','process',commonjs)(exported,undefined);
    assert.equal(exported.DEFAULT_ARO_TIMEZONE,configured || 'Europe/Prague');
    const resultAro = exported.evaluateAroOvertime({ currentStepIndex: 2, estimatedEndTime: '2026-11-06T21:00:00Z' },new Date('2026-11-06T12:00:00Z'));
    assert.ok(resultAro);
    assert.equal(resultAro.workingEndTime.toISOString(),configured === 'America/Toronto' ? '2026-11-06T20:30:00.000Z' : '2026-11-06T14:30:00.000Z');
  }
});
