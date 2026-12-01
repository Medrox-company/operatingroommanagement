import ts from 'typescript';
import fs from 'node:fs';
import path from 'node:path';
const apply = process.argv.includes('--apply');
const roots = ['components'];
const files = ['App.tsx'];
for (const root of roots) { const walk=d=>{for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name);if(e.isDirectory()){if(!p.includes('/i18n'))walk(p)}else if(/\.tsx$/.test(p))files.push(p)}};walk(root); }
const attributes = new Set(['title','placeholder','alt','aria-label','aria-description','aria-valuetext','label','description','subtitle','kicker','heading','emptyMessage','message','confirmLabel','cancelLabel','fallbackText','caption','text','actionLabel','buttonLabel','loadingText','emptyText','tooltip','data-caption','data-label','data-tooltip']);
const editsByFile=[];
const relative=(from,to)=>{const p=path.relative(path.dirname(from),to).replaceAll('\\','/');return p.startsWith('.')?p:'./'+p;};
const cleanText = raw => {
  const lines=raw.replaceAll('\r','').split('\n');let last=0;lines.forEach((l,i)=>{if(/[^ \t]/.test(l))last=i});let text='';
  lines.forEach((l,i)=>{let s=l.replaceAll('\t',' ');if(i)s=s.replace(/^ +/,'');if(i!==lines.length-1)s=s.replace(/ +$/,'');if(s)text+=s+(i!==last?' ':'')});
  return text.replace(/&(?:amp|lt|gt|quot|apos|nbsp);|&#(?:x[0-9a-f]+|\d+);/gi,s=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'",'&nbsp;':'\u00a0'}[s]??String.fromCodePoint(s[2].toLowerCase()==='x'?parseInt(s.slice(3,-1),16):parseInt(s.slice(2,-1),10))));
};
function hasOwnJsx(node){let found=false;const walk=n=>{if(n!==node&&ts.isFunctionLike(n))return;if(ts.isJsxElement(n)||ts.isJsxSelfClosingElement(n)||ts.isJsxFragment(n)){found=true;return}ts.forEachChild(n,walk)};walk(node);return found;}
function componentName(fn){if(fn.name&&/^[A-Z]/.test(fn.name.getText()))return fn.name.getText();let p=fn.parent;while(p&&(ts.isParenthesizedExpression(p)||ts.isAsExpression(p)||ts.isCallExpression(p)&&/^(?:React\.)?(memo|forwardRef)$/.test(p.expression.getText())))p=p.parent;return p&&ts.isVariableDeclaration(p)&&ts.isIdentifier(p.name)&&/^[A-Z]/.test(p.name.text)?p.name.text:null;}
const isClinicalValue = text => /\b(?:room|patient|staff|doctor|nurse|user|hospital|person|request|draft|formData|currentProcedure)(?:\?\.)?\.(?:name|email|procedureName|note|notes|noticeMessage|reason|message)\b/.test(text)||/\.(?:doctor|nurse|anesthesiologist)\??\.name\b/.test(text)||/\.(?:noticeMessage|patientName|procedureName|hospital_name|hospital_short_name|first_name|last_name|email)\b/.test(text);
for(const file of files){const source=fs.readFileSync(file,'utf8');if(source.includes('// i18n-presentation-enabled'))continue;
const sf=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true);const edits=[];let translated=false,locale=false,hooks=false;const components=[];
const insert=(at,value)=>edits.push({a:at,b:at,value});const replace=(a,b,value)=>edits.push({a,b,value});
const wrap=n=>{const raw=n.getText(sf);if(!raw||isClinicalValue(raw)||/^tr\(/.test(raw)||ts.isArrowFunction(n)||ts.isFunctionExpression(n))return;insert(n.getStart(sf),'tr(');insert(n.end,')');translated=true;};
const walk=n=>{
 if((ts.isFunctionDeclaration(n)||ts.isFunctionExpression(n)||ts.isArrowFunction(n))&&n.body&&componentName(n)&&hasOwnJsx(n.body))components.push(n);
 if(ts.isJsxText(n)){const text=cleanText(n.text);if(text.trim()&&/[A-Za-z\u00c0-\u024f]/.test(text)){replace(n.getStart(sf),n.end,'{tr('+JSON.stringify(text)+')}');translated=true;}}
 if(ts.isJsxExpression(n)&&n.expression){if(ts.isJsxAttribute(n.parent)){if(attributes.has(n.parent.name.text))wrap(n.expression);}else if(ts.isJsxElement(n.parent)||ts.isJsxFragment(n.parent))wrap(n.expression);}
 if(ts.isJsxAttribute(n)&&n.initializer&&ts.isStringLiteral(n.initializer)&&attributes.has(n.name.text)&&n.initializer.text){replace(n.initializer.getStart(sf),n.initializer.end,'{tr('+JSON.stringify(n.initializer.text)+')}');translated=true;}
 if(ts.isCallExpression(n)){
  const callee=n.expression.getText(sf);
  if(/^(?:toast\.(?:success|error|info|warning|loading|message)|(?:window\.)?(?:alert|confirm|prompt))$/.test(callee)&&n.arguments[0])wrap(n.arguments[0]);
  if(/\.(?:toLocaleDateString|toLocaleTimeString|toLocaleString|toLocaleUpperCase|toLocaleLowerCase|localeCompare)$/.test(callee)){
   const index=callee.endsWith('.localeCompare')?1:0;const arg=n.arguments[index];if(arg&&ts.isStringLiteral(arg)&&['cs-CZ','cs'].includes(arg.text)){replace(arg.getStart(sf),arg.end,'getAppLocale()');locale=true;}
  }
  if(/(?:^|\.)useMemo$/.test(callee)&&n.arguments[1]&&ts.isArrayLiteralExpression(n.arguments[1])&&hasOwnJsx(n.arguments[0])){const deps=n.arguments[1];insert(deps.end-1,(deps.elements.length?', ':'')+'getAppLanguage()');locale=true;}
 }
 if(ts.isNewExpression(n)&&n.expression.getText(sf).startsWith('Intl.')&&n.arguments?.[0]&&ts.isStringLiteral(n.arguments[0])&&['cs-CZ','cs'].includes(n.arguments[0].text)){replace(n.arguments[0].getStart(sf),n.arguments[0].end,'getAppLocale()');locale=true;}
 ts.forEachChild(n,walk);
};walk(sf);
if(!translated&&!locale)continue;
for(const fn of components){if(ts.isBlock(fn.body))insert(fn.body.getStart(sf)+1,'\n  useAppLanguage();');else{insert(fn.body.getStart(sf),'{ useAppLanguage(); return ');insert(fn.body.end,'; }');}hooks=true;}
const imports=[];if(translated)imports.push(`import { tr } from '${relative(file,'lib/i18n/translate')}';`);if(locale)imports.push(`import { getAppLocale, getAppLanguage } from '${relative(file,'lib/i18n/language')}';`);if(hooks)imports.push(`import { useAppLanguage } from '${relative(file,'contexts/LanguageContext')}';`);
const first=sf.statements[0];const start=first&&ts.isExpressionStatement(first)&&ts.isStringLiteral(first.expression)&&first.expression.text==='use client'?first.end:0;
insert(start,'\n// i18n-presentation-enabled\n'+imports.join('\n')+'\n');
let updated=source;for(const e of edits.sort((a,b)=>b.a-a.a||b.b-a.b))updated=updated.slice(0,e.a)+e.value+updated.slice(e.b);
const parsed=ts.createSourceFile(file,updated,ts.ScriptTarget.Latest,true);if(parsed.parseDiagnostics.length){console.error(file,parsed.parseDiagnostics.map(d=>ts.flattenDiagnosticMessageText(d.messageText,' ')));process.exitCode=1;continue;}
editsByFile.push({file,edits:edits.length,components:components.length});if(apply){const backup=path.join('/tmp/orm-i18n/before',file);fs.mkdirSync(path.dirname(backup),{recursive:true});fs.writeFileSync(backup,source);fs.writeFileSync(file,updated);}}
fs.writeFileSync('/tmp/orm-i18n/codemod-report.json',JSON.stringify(editsByFile,null,2));console.log({files:editsByFile.length,edits:editsByFile.reduce((s,x)=>s+x.edits,0),components:editsByFile.reduce((s,x)=>s+x.components,0),applied:apply});
