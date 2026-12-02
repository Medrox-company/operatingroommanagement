import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, '../..');
const modules = new Map();
function load(file) {
  file=path.resolve(root,file);
  if(modules.has(file)) return modules.get(file);
  if(file.endsWith('.json')) return JSON.parse(fs.readFileSync(file,'utf8'));
  const result={}; modules.set(file,result);
  const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;
  new Function('require','exports',code)(name=>name.startsWith('.')?load(path.relative(root,path.resolve(path.dirname(file),name+(path.extname(name)?'':'.ts')))):require(name),result);
  return result;
}
const language=load('lib/i18n/language.ts');
const {translateText,tr,t,translationCatalog,localizeFormatter}=load('lib/i18n/translate.ts');
const storage=new Map();
const target=new EventTarget();
target.localStorage={setItem:(k,v)=>storage.set(k,v),getItem:k=>storage.get(k)??null};
globalThis.window=target;

test('language choice persists, subscribes once, rejects unsupported values, and tolerates blocked storage',()=>{
  let calls=0;const stop=language.subscribeLanguage(()=>calls++);
  language.setAppLanguage('en'); assert.equal(language.getAppLocale(),'en-GB');assert.equal(storage.get('or-app-language'),'en');
  language.setAppLanguage('en');assert.equal(calls,1);
  language.setAppLanguage('fr');assert.equal(language.getAppLanguage(),'en');
  const setter=target.localStorage.setItem;target.localStorage.setItem=()=>{throw Error('blocked')};
  language.setAppLanguage('de');assert.equal(language.getAppLocale(),'de-DE');assert.equal(calls,2);
  target.localStorage.setItem=setter;stop();language.setAppLanguage('cs');assert.equal(calls,2);
  assert.equal(language.getServerLanguage(),'cs');
});
test('both catalogs have complete messages and identical interpolation placeholders',()=>{
  assert.ok(Object.keys(translationCatalog).length>5800);
  const tokens=s=>[...s.matchAll(/\{\d+\}/g)].map(m=>m[0]).sort();
  for(const[source,values]of Object.entries(translationCatalog)){
    assert.equal(values.length,2,source);for(const v of values){assert.ok(v.trim(),source);assert.deepEqual(tokens(v),tokens(source),source);}
  }
});
test('all extracted presentation messages have English and German entries',()=>{
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'orm-i18n-coverage-'));
  try {
    const target=path.join(folder,'messages.json');
    execFileSync(process.execPath,['scripts/i18n/extract-messages.mjs',target],{cwd:root,stdio:'pipe'});
    for(const {source} of JSON.parse(fs.readFileSync(target,'utf8'))) assert.ok(translationCatalog[source],source);
  } finally { fs.rmSync(folder,{recursive:true,force:true}); }
});
test('clinical terminology, brand, template values and whitespace are preserved correctly',()=>{
  assert.equal(translateText('Efektivita','en'),'Efficiency');
  assert.equal(translateText('Prostoje','de'),'Leerlaufzeiten');
  assert.equal(translateText('mřížka','de'),'Gitter');
  assert.equal(translateText('Chirurgický výkon','de'),'Operativer Eingriff');
  assert.equal(translateText('OPERAČNÍ','en'),'OPERATING');
  assert.equal(translateText('  Efektivita  ','en'),'  Efficiency  ');
  assert.equal(translateText('OperatingRoom','de'),'OperatingRoom');
  const own='MUDr. Jaroslav Jedlička · pacient X-123';
  assert.equal(translateText(own,'en'),own);assert.equal(translateText('  Unknown name','de'),'  Unknown name');assert.equal(translateText('Unknown name  ','de'),'Unknown name  ');
  assert.equal(translateText('Sál č. 5','de'),'Sál č. 5');
  assert.equal(translateText('Aktuální čas: 08:42:15','en'),'Current time: 08:42:15');
  const element=React.createElement('button',{onClick:()=>42},'data');
  assert.equal(tr(element),element);const object={id:'pending',name:own};assert.equal(tr(object),object);
});
test('localized rendering escapes dynamic text and chart callbacks retain numbers and identities',()=>{
  language.setAppLanguage('en');
  assert.equal(t('Otevřít detail sálu {0}', 'Sál č. 5'), 'Open room detail Sál č. 5');
  assert.equal(language.weekdayLabel('Ne'), 'Sun');
  assert.equal(language.formatFixed(12.5,1), '12.5');
  const name='<img src=x onerror=bad>';
  const html=renderToStaticMarkup(React.createElement('div',null,tr('Efektivita'),name));
  assert.match(html,/Efficiency/);assert.ok(!html.includes('<img'));assert.match(html,/&lt;img/);
  assert.deepEqual(localizeFormatter((value,name)=>[value,name])(72,'Prostoje'),[72,'Idle time']);
  assert.equal(new Intl.DateTimeFormat(language.getAppLocale(),{month:'long'}).format(new Date(2026,10,10)),'November');
  language.setAppLanguage('de');assert.equal(new Intl.NumberFormat(language.getAppLocale()).format(12.5),'12,5');
  assert.equal(language.weekdayLabel('NE'), 'SO');assert.equal(language.formatFixed(12.5,1), '12,5');
  language.setAppLanguage('cs');
});
test('planner translates its own presentation without changing draft data, typed input or node identity',()=>{
  const {plannerLanguageInstaller}=load('lib/i18n/frame.ts');
  const node={textContent:'Efektivita',parentElement:{closest:()=>null}};
  const own={textContent:'Operační sály',parentElement:{closest:()=>null}};
  const nodes=[node,own];
  const doc={documentElement:{lang:'cs'},createTreeWalker(){let i=0;return{nextNode:()=>nodes[i++]??null}},querySelectorAll:()=>[],addEventListener:()=>{}};
  const draft={rooms:[{name:'Operační sály',note:'Poznámka <test>'}]};const before=JSON.stringify(draft);
  const context={document:doc,host:{language:'en',data:draft},MutationObserver:class{observe(){}},queueMicrotask:()=>{}};
  const set=vm.runInNewContext(plannerLanguageInstaller()+';setPlannerLanguage;',context);
  assert.equal(node.textContent,'Efficiency');assert.equal(own.textContent,'Operační sály');assert.equal(doc.documentElement.lang,'en');
  set('de');assert.equal(node.textContent,'Effizienz');set('cs');assert.equal(node.textContent,'Efektivita');
  set('fr');assert.equal(doc.documentElement.lang,'cs');assert.equal(JSON.stringify(draft),before);assert.equal(nodes[0],node);
  node.textContent='Prostoje';set('en');assert.equal(node.textContent,'Idle time');
  assert.ok(!plannerLanguageInstaller().includes('</script>'));
});
