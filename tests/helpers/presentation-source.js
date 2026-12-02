import { readFileSync } from 'node:fs';
import ts from 'typescript';

/** Structural UI tests compare Czech presentation, independently of the
 * transparent translation calls. Runtime locale tests load unmodified source. */
export function czechPresentationSource(source) {
  if (typeof source !== 'string' || !source.includes('// i18n-presentation-enabled')) return source;
  const sf=ts.createSourceFile('presentation.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  const edits=[];
  function visit(n) {
    if (ts.isCallExpression(n) && n.expression.getText(sf)==='t' && ts.isStringLiteral(n.arguments[0])) {
      const args=n.arguments.slice(1).map(arg=>arg.getText(sf).replace(/^tr\(([\s\S]*)\)$/, '$1'));
      const literal=n.arguments[0].text.replace(/[`\\]/g, '\\$&').replace(/\{(\d+)\}/g, (_, index) => '${'+args[Number(index)]+'}');
      edits.push([n.getStart(sf),n.end,'`'+literal+'`']); return;
    }
    if (ts.isCallExpression(n) && n.expression.getText(sf)==='tr' && n.arguments.length===1) {
      const arg=n.arguments[0];const parent=n.parent;
      if (ts.isJsxExpression(parent) && ts.isStringLiteral(arg)) {
        if (ts.isJsxAttribute(parent.parent)) edits.push([parent.getStart(sf),parent.end,JSON.stringify(arg.text)]);
        else edits.push([parent.getStart(sf),parent.end,arg.text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')]);
        return;
      }
      edits.push([n.getStart(sf),arg.getStart(sf),''],[arg.end,n.end,'']);
    }
    ts.forEachChild(n,visit);
  }
  visit(sf);
  for(const[start,end,value]of edits.sort((a,b)=>b[0]-a[0]))source=source.slice(0,start)+value+source.slice(end);
  return source;
}
export function readCzechPresentationFile(...args) {
  return czechPresentationSource(readFileSync(...args));
}
