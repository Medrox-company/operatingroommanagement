import { LocalizedFunction } from '../helpers/localized-function.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const source = readFileSync(new URL('../../lib/room-daily-metrics.ts', import.meta.url), 'utf8');
const helper = source;
const compiled = ts.transpileModule(helper, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const exports = {};
new LocalizedFunction('exports', compiled)(exports);
const metrics = exports.roomDailyMetrics;
const plan = {enabled:true,startHour:7,startMinute:0,endHour:15,endMinute:30,breakMinutes:30};
const room = (changes = {}) => ({weeklySchedule:Object.fromEntries(['monday','tuesday','wednesday','thursday','friday','saturday','sunday'].map(day=>[day,{...plan}])),completedOperations:[],currentStepIndex:0,...changes});
const op = (startedAt,endedAt)=>({startedAt,endedAt,statusHistory:[]});
const now = Date.parse('2026-10-30T11:00:00Z'); // Noon Prague, 300 elapsed working minutes.
const records = [op('2026-10-30T06:00Z','2026-10-30T07:00Z'),op('2026-10-30T08:00Z','2026-10-30T09:00Z')];
test('only elapsed configured time counts; the remainder of a shift is never downtime',()=>{
 const result=metrics(room({completedOperations:records}),now);
 assert.equal(result.idleMinutes,180);assert.equal(result.efficiency,40);
 assert.match(result.shift,/07:00–15:30/);
 const before=metrics(room(),Date.parse('2026-10-30T05:00Z'));
 assert.equal(before.idleMinutes,0);assert.equal(before.efficiency,null);
 const after=metrics(room({completedOperations:records}),Date.parse('2026-10-30T20:00Z'));
 assert.equal(after.idleMinutes,390);assert.equal(after.efficiency,24);
});
test('ongoing cycles and overlapping/duplicate completed evidence merge without double counting',()=>{
 const r=room({completedOperations:[...records,records[0],op('2026-10-30T06:30Z','2026-10-30T07:00Z')],currentStepIndex:2,operationStartedAt:'2026-10-30T09:00Z'});
 assert.equal(metrics(r,now).idleMinutes,60);assert.equal(metrics(r,now).efficiency,80);
});
test('foreign-day activity and out-of-shift activity do not inflate utilization',()=>{
 const r=room({completedOperations:[op('2026-10-29T06:00Z','2026-10-29T14:30Z'),op('2026-10-30T04:00Z','2026-10-30T06:00Z')]});
 assert.equal(metrics(r,now).idleMinutes,300);assert.equal(metrics(r,now).efficiency,0);
});
test('missing, disabled and malformed plans or cycle evidence remain unavailable',()=>{
 for(const r of [room({weeklySchedule:undefined}),room({completedOperations:undefined}),room({completedOperations:[op('bad','bad')]}),room({weeklySchedule:{friday:{...plan,enabled:false}}}),room({weeklySchedule:{friday:{...plan,startHour:25}}})]){
  assert.equal(metrics(r,now).idleMinutes,null);assert.equal(metrics(r,now).efficiency,null);
 }
});
test('night shifts remain anchored to their start day and do not invent a positioned break',()=>{
 const r=room();r.weeklySchedule.thursday={...plan,startHour:22,endHour:6};
 r.completedOperations=[op('2026-10-29T21:00Z','2026-10-30T00:00Z')];
 const result=metrics(r,Date.parse('2026-10-30T02:00Z'));
 assert.equal(result.idleMinutes,120);assert.equal(result.efficiency,60);assert.match(result.shift,/29\. 10\./);
});
test('Prague DST and browser/server timezone do not change measured shift occupancy',()=>{
 const r=room();r.weeklySchedule.saturday={...plan,startHour:22,endHour:6};
 r.completedOperations=[op('2026-10-24T20:00Z','2026-10-25T05:00Z')];
 const previous=process.env.TZ;
 try{ for(const zone of ['UTC','America/New_York','Europe/Prague']){
  process.env.TZ=zone;const result=metrics(r,Date.parse('2026-10-25T04:59:59Z'));
  // A completed future interval must never masquerade as already recorded time.
  assert.equal(result.idleMinutes,null);
  const closed=metrics(r,Date.parse('2026-10-25T05:00:00Z'));
  assert.equal(closed.idleMinutes,0);assert.equal(closed.efficiency,100);
 }}finally{if(previous===undefined)delete process.env.TZ;else process.env.TZ=previous;}
});

test('enabled equal start/end times represent a continuous 24-hour shift',()=>{
 const r=room();r.weeklySchedule.friday={...plan,startHour:0,endHour:0};
 r.completedOperations=[op('2026-10-29T23:00Z','2026-10-30T11:00Z')];
 const result=metrics(r,now);assert.equal(result.idleMinutes,0);assert.equal(result.efficiency,100);
});
