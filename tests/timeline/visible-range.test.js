import { LocalizedFunction } from '../helpers/localized-function.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
process.env.TZ = 'Europe/Prague';
function load(path, dependencies = {}) {
  const code = ts.transpileModule(readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  new LocalizedFunction('require', 'module', 'exports', code)(name => {
    assert.ok(name in dependencies, name); return dependencies[name];
  }, module, module.exports);
  return module.exports;
}
const { includeTimelineShiftEnds, liveTimelineRange, liveTimelineCycle, recordedTimelineRange, timelineRoomShiftEnd, timelineMarkers, timelinePosition, timelinePercent } = load('lib/timeline-visible-range.ts');
const at = (hour, minute = 0, day = 2) => new Date(2026, 10, day, hour, minute).getTime();
const iso = (...args) => new Date(at(...args)).toISOString();
const day = { startMs: at(7), endMs: at(7, 0, 3) };
const room = fields => ({ id: 'room', currentStepIndex: 0, ...fields });

test('the axis fits each enabled shift for its displayed date, including before the first case', () => {
  const shift = { enabled: true, startHour: 7, startMinute: 0, endHour: 15, endMinute: 30 };
  const early = room({ weeklySchedule: { monday: shift, tuesday: { ...shift, endHour: 14 } } });
  const late = room({ weeklySchedule: { monday: { ...shift, endHour: 17, endMinute: 5 } } });
  const closed = room({ weeklySchedule: { monday: { ...shift, enabled: false, endHour: 23 } } });
  const invalid = room({ weeklySchedule: { monday: { ...shift, endHour: 28 } } });
  const rooms = [early, late, closed, invalid, room({})];
  const live = liveTimelineRange(rooms, at(8), day);
  const recorded = recordedTimelineRange([{ startedAt: iso(8), observedUntil: iso(9) }], day);
  for (const range of [live, recorded]) {
    assert.deepEqual(includeTimelineShiftEnds(range, rooms), { startMs: at(7), endMs: at(17, 15) });
  }
  assert.equal(timelineRoomShiftEnd(early, at(7)), at(15, 30));
  assert.equal(timelineRoomShiftEnd(early, at(7, 0, 3)), at(14, 30, 3));
  for (const unscheduled of rooms.slice(2)) assert.equal(timelineRoomShiftEnd(unscheduled, day.startMs), null);
});

test('all rooms share a fixed 07:00 start with a dynamic quarter-hour end', () => {
  const rooms = [room({completedOperations:[{startedAt:iso(7,15), endedAt:iso(9)}]}),
    room({currentStepIndex:2,operationStartedAt:iso(10),estimatedEndTime:iso(13,30)}),
    room({currentStepIndex:1,operationStartedAt:iso(11),estimatedEndTime:iso(12)})];
  const range = liveTimelineRange(rooms, at(11,30), day);
  assert.deepEqual(range, {startMs:at(7),endMs:at(15,30)});
  assert.deepEqual(liveTimelineRange([...rooms].reverse(),at(11,30),day),range);
  assert.equal(timelinePercent(at(11,30), range), (4.5 / 8.5) * 100);
  const pos = timelinePosition(at(10),at(13,30),range);
  assert.equal(pos.left,timelinePercent(at(10),range));
  assert.equal(pos.width,timelinePercent(at(13,30),range)-pos.left);
  assert.equal(timelineMarkers(range)[1],1);
});

test('missing or elapsed estimates follow now, while durations and later forecasts extend the edge',()=>{
  const active=room({currentStepIndex:2,operationStartedAt:iso(8)});
  for(const estimatedEndTime of [undefined,'invalid',iso(10)]) {
    assert.equal(liveTimelineRange([{...active,estimatedEndTime}],at(12,2),day).endMs,at(14,15));
  }
  assert.equal(liveTimelineRange([{...active,currentProcedure:{estimatedDuration:360}}],at(12),day).endMs,at(16));
  assert.equal(liveTimelineRange([{...active,estimatedEndTime:iso(15,47)}],at(12),day).endMs,at(18));
});

test('empty and late-starting days keep 07:00 and include the current time',()=>{
  assert.deepEqual(liveTimelineRange([],at(7),day),{startMs:at(7),endMs:at(9)});
  assert.deepEqual(liveTimelineRange([],at(9),day),{startMs:at(7),endMs:at(11)});
  assert.equal(liveTimelineRange([room({currentStepIndex:2,operationStartedAt:iso(14)})],at(15),day).startMs,at(7));
  const idle=room({operationStartedAt:iso(5),estimatedEndTime:iso(23)});
  assert.equal(liveTimelineRange([idle],at(9),day).endMs,at(11));
});

test('continuing night cycles keep real data but clip to 07:00 instead of expanding today',()=>{
  const rooms=[room({currentStepIndex:2,operationStartedAt:iso(23,0,1),estimatedEndTime:iso(12)}),
    room({completedOperations:[{startedAt:iso(8,0,1),endedAt:iso(10,0,1)}]})];
  const range = liveTimelineRange(rooms,at(10),day);
  assert.deepEqual(range,{startMs:at(7),endMs:at(14)});
  assert.equal(rooms[0].operationStartedAt,iso(23,0,1));
  assert.deepEqual(timelinePosition(at(23,0,1),at(12),range),{left:0,width:5/7*100,isContinuing:true,exceedsBoundary:false});
  const overnight=liveTimelineCycle(room({currentStepIndex:2,currentProcedure:{startTime:'23:30'}}),at(1));
  assert.equal(overnight.startMs,at(23,30,1));
  assert.equal(overnight.endMs,at(1));
});

test('history uses recorded boundaries and empty history retains its own day',()=>{
  assert.deepEqual(recordedTimelineRange([{startedAt:iso(8,10),observedUntil:iso(13,20)}],day),{startMs:at(7),endMs:at(15,30)});
  assert.deepEqual(recordedTimelineRange([{startedAt:iso(23,0,1),observedUntil:iso(10)}],day),{startMs:at(7),endMs:at(12)});
  assert.deepEqual(recordedTimelineRange([{startedAt:iso(14),observedUntil:iso(16)}],day),{startMs:at(7),endMs:at(18)});
  assert.deepEqual(recordedTimelineRange([{startedAt:iso(23,0,1),observedUntil:iso(6)}],day),day);
  assert.deepEqual(recordedTimelineRange([],day),day);
});

test('07:00 rollover and DST preserve the selected local day',()=>{
  for (const [month,date] of [[2,29],[9,25],[10,2]]) {
    const start=new Date(2026,month,date,7).getTime();
    const end=new Date(2026,month,date+1,7).getTime();
    const before=new Date(2026,month,date,6,59).getTime();
    const previous=new Date(2026,month,date-1,7).getTime();
    assert.equal(liveTimelineRange([],before,{startMs:previous,endMs:start}).startMs,previous);
    assert.equal(liveTimelineRange([],start,{startMs:start,endMs:end}).startMs,start);
    assert.equal(new Date(recordedTimelineRange([{startedAt:new Date(before).toISOString(),observedUntil:new Date(start+3600000).toISOString()}],{startMs:start,endMs:end}).startMs).getHours(),7);
  }
});

test('cross-midnight and DST scales use elapsed timestamps; malformed huge forecasts cannot allocate endless ticks',()=>{
  const start=new Date(2026,9,25,0).getTime(),end=new Date(2026,9,25,6).getTime();
  assert.equal((end-start)/3600000,7);
  const range={startMs:start,endMs:end};
  assert.equal(timelineMarkers(range).length,8);
  assert.equal(timelinePosition(start,end,range).width,100);
  const huge=liveTimelineRange([room({currentStepIndex:2,operationStartedAt:iso(8),estimatedEndTime:'+275760-09-13T00:00:00.000Z'})],at(12),day);
  assert.ok(timelineMarkers(huge).length<=98);
  assert.doesNotThrow(()=>new Date(huge.endMs).toISOString());
});

test('range stabilization expands immediately, waits to shrink, freezes a detail, and resets across days',()=>{
  let state, effect, deps, cleanup, queued;
  const oldSet=globalThis.setTimeout,oldClear=globalThis.clearTimeout;
  globalThis.setTimeout=(fn,ms)=>{assert.equal(ms,30000); queued=fn;return 1;};
  globalThis.clearTimeout=()=>{queued=undefined;};
  const hook=load('hooks/useTimelineVisibleRange.ts',{react:{
    useState(initial){state??=initial;return [state,next=>{state=next;}];},
    useEffect(fn,next){if(!deps||next.some((x,i)=>!Object.is(x,deps[i]))){cleanup?.();deps=next;effect=fn;}},
  }}).useTimelineVisibleRange;
  const render=(target,key='day1',frozen=false)=>{effect=undefined;const value=hook(target,key,frozen);if(effect)cleanup=effect();return value;};
  try {
    assert.deepEqual(render({startMs:0,endMs:100}),{startMs:0,endMs:100});
    assert.deepEqual(render({startMs:-10,endMs:120}),{startMs:-10,endMs:120});
    render({startMs:-10,endMs:120});
    assert.deepEqual(render({startMs:0,endMs:100}),{startMs:-10,endMs:120});
    assert.ok(queued); queued();
    assert.deepEqual(render({startMs:0,endMs:100}),{startMs:0,endMs:100});
    assert.deepEqual(render({startMs:-20,endMs:150},'day1',true),{startMs:0,endMs:100});
    assert.deepEqual(render({startMs:-20,endMs:150}),{startMs:-20,endMs:150});
    assert.deepEqual(render({startMs:200,endMs:300},'day2',true),{startMs:200,endMs:300});
  } finally {cleanup?.();globalThis.setTimeout=oldSet;globalThis.clearTimeout=oldClear;}
});
