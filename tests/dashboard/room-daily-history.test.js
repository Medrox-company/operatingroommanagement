import { LocalizedFunction } from '../helpers/localized-function.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const source=readFileSync(new URL('../../hooks/useTimelineCompletedOperations.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
const stamp=new Date(2026,9,30,12).getTime();
class FixedDate extends Date{constructor(...args){super(...(args.length?args:[stamp]));}static now(){return stamp;}}
const cycle=(day,hour)=>({startedAt:new Date(2026,9,day,hour).toISOString(),endedAt:new Date(2026,9,day,hour+1).toISOString(),statusHistory:[]});
const older=cycle(29,8),early=cycle(30,5),current=cycle(30,8);
function run(options={}){
 const data=Object.hasOwn(options,'data')?options.data:[older,early,current].map(operation=>({operating_room_id:'room-a',operation}));
 const {isLoading=false,error=null}=options;
 const exports={};const imports={
 react:{useEffect:()=>{},useMemo:fn=>fn(),useRef:()=>({current:false})},
 swr:{__esModule:true,default:(_key,fetcher)=>{options.onFetcher?.(fetcher);return {data,isLoading,error,mutate:()=>{}};}},
 '../contexts/HospitalContext':{useHospital:()=>({activeHospitalId:'hospital-a'})},
 '../contexts/RealtimeContext':{useRealtimeContext:()=>({connected:false}),useHospitalRealtime:()=>{}},
 '../lib/db':{buildCompletedOperationsFromEvents:events=>events.filter(event=>event.operation).map(event=>event.operation),fetchStatusHistory:query=>{options.onQuery?.(query);return Object.hasOwn(options,'historyResult')?options.historyResult:assert.fail('No database calls in this isolated hook test');}},
 };
 new LocalizedFunction('require','exports','Date',compiled)(name=>{assert.ok(name in imports,name);return imports[name];},exports,FixedDate);
 return exports.useTimelineCompletedOperations();
}
test('daily metrics retain early-shift records while the cycle count stays in its original operational window',()=>{
 const result=run();assert.equal(result.historyReady,true);
 assert.deepEqual(result.recordedOperationsByRoom.get('room-a'),[older,early,current]);
 assert.deepEqual(result.completedOperationsByRoom.get('room-a'),[current]);
});
test('loading, missing, failed or potentially truncated history cannot produce trusted performance numbers',()=>{
 for(const options of [{isLoading:true},{data:undefined},{error:Error('offline')},{data:Array.from({length:5000},()=>({operating_room_id:'room-a',operation:current}))}]){
  assert.equal(Boolean(run(options).historyReady),false);
 }
});

test('a failed history read stays an error instead of becoming a valid empty day', async()=>{
 let fetcher;
 run({historyResult:null,onFetcher:value=>{fetcher=value;}});
 await assert.rejects(fetcher(), /Historie cyklů není dostupná/);
 run({historyResult:[],onFetcher:value=>{fetcher=value;}});
 assert.deepEqual(await fetcher(),[]);
});

test('timeline reads persisted pause/resume events and retains room-scoped event histories', async()=>{
 const events=[{id:'p1',operating_room_id:'room-a',event_type:'pause',timestamp:new Date(stamp-60000).toISOString()},
 {id:'r1',operating_room_id:'room-a',event_type:'resume',timestamp:new Date(stamp).toISOString()},
 {id:'p2',operating_room_id:'room-b',event_type:'pause',timestamp:new Date(stamp).toISOString()}];
 let fetcher,query;
 const result=run({data:events,historyResult:events,onFetcher:value=>{fetcher=value;},onQuery:value=>{query=value;}});
 assert.deepEqual(result.eventsByRoom.get('room-a'),events.slice(0,2));
 assert.deepEqual(result.eventsByRoom.get('room-b'),events.slice(2));
 assert.deepEqual(await fetcher(),events);
 assert.ok(query.eventTypes.includes('pause'));assert.ok(query.eventTypes.includes('resume'));
});
