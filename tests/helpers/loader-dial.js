import { readFileSync } from 'node:fs';
import React from 'react';
import ts from 'typescript';

// Skutečný ciferník preloaderů, ne atrapa: testy kontrolují jeho procenta i geometrii.
const code = ts.transpileModule(readFileSync(new URL('../../components/statistics/loader-dial.tsx', import.meta.url), 'utf8'), {
  fileName: 'loader-dial.tsx',
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true },
}).outputText;
const module = { exports: {} };
new Function('require', 'exports', 'module', code)(name => {
  if (name !== 'react') throw new Error(`Unexpected dial dependency: ${name}`);
  return React;
}, module.exports, module);

export const loaderDialModule = module.exports;
