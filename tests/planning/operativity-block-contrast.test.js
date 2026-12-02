import { LocalizedFunction } from '../helpers/localized-function.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('colored blocks choose readable text for blue, magenta, teal and light fills', () => {
 const source=readFileSync(new URL('../../lib/operativity-frame.ts',import.meta.url),'utf8');
 const fn=source.slice(source.indexOf('function medroxBlockContrast(){'),source.indexOf('// Timeline rows are also rebuilt'));
 for(const [color,expected] of [['rgb(0, 0, 255)','#ffffff'],['color(srgb 0 0 1)','#ffffff'],['color(srgb 0.9 0.9 1)','#000000'],['rgb(196, 0, 104)','#ffffff'],['rgb(124, 58, 237)','#ffffff'],['rgb(85, 158, 147)','#000000'],['rgb(0, 255, 180)','#000000']]) {
  let ink; const el={style:{setProperty:(_,v)=>ink=v}};
  new LocalizedFunction('document','getComputedStyle',fn+'medroxBlockContrast();')({querySelectorAll:()=>[el]},()=>({backgroundColor:color}));
  assert.equal(ink,expected);
 }
});

test('timeline redraws refresh contrast outside the main render lifecycle', () => {
 const source=readFileSync(new URL('../../lib/operativity-frame.ts',import.meta.url),'utf8');
 const wrapper=source.slice(source.indexOf('const medroxDrawTimeline=drawTimeline;'),source.indexOf('// Landscape presentation'));
 const calls=[];
 const redraw=new LocalizedFunction('drawTimeline','medroxBlockContrast',wrapper+'return drawTimeline;')(
  left=>{calls.push(['draw',left]);return 42;},()=>calls.push(['contrast']));
 assert.equal(redraw(120),42);
 assert.deepEqual(calls,[['draw',120],['contrast']]);
});
