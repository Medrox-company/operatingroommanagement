import { LocalizedFunction } from '../helpers/localized-function.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { generateKeyPairSync, verify, randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import ts from 'typescript';
const native = createRequire(import.meta.url);
function compile(path, imports={}) {
  const source=readFileSync(new URL('../../'+path,import.meta.url),'utf8');
  const output=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const exports={}; new LocalizedFunction('require','exports',output)(name=>name in imports?imports[name]:native(name),exports);return exports;
}
const prefs=compile('lib/push-preferences.ts');
const event={id:randomUUID(),hospital_id:'hospital-a',room_id:'room-5',kind:'phase',phase_id:'end',label:'Ukončení výkonu',room_name:'Sál 5',created_at:new Date().toISOString()};
const preference={version:1,sound:true,rules:[{roomId:'room-5',phaseIds:['end'],events:['hygiene_on']}]};
test('room-specific preferences combine selected phases and selected operational events only',()=>{
  assert.equal(prefs.matchesPushPreference(preference,event),true);
  assert.equal(prefs.matchesPushPreference(preference,{...event,phase_id:'arrival'}),false);
  assert.equal(prefs.matchesPushPreference(preference,{...event,room_id:'room-6'}),false);
  assert.equal(prefs.matchesPushPreference(preference,{...event,kind:'hygiene_on'}),true);
  assert.equal(prefs.matchesPushPreference(preference,{...event,kind:'pause_on'}),false);
});
test('preferences reject foreign rooms/phases, unknown events, duplicates and malformed or oversized input',()=>{
  const rooms=new Set(['room-5']),phases=new Set(['end']);
  assert.deepEqual(prefs.validatePushPreferences(preference,rooms,phases),preference);
  for(const input of [null,{}, {...preference,version:2},{...preference,sound:'true'},{...preference,rules:[...preference.rules,...preference.rules]},
    {...preference,rules:[{...preference.rules[0],roomId:'other-hospital-room'}]}, {...preference,rules:[{...preference.rules[0],phaseIds:['other-hospital-phase']}]},
    {...preference,rules:[{...preference.rules[0],events:['forged-event']}]},{...preference,rules:Array(201).fill(preference.rules[0])}]) assert.throws(()=>prefs.validatePushPreferences(input,rooms,phases));
});
const originalEnv={...process.env};
const {privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
function configure(){Object.assign(process.env,{PUSH_NOTIFICATIONS_ENABLED:'true',APNS_KEY_ID:'ABCDEFGHIJ',APNS_TEAM_ID:'1234567890',APNS_BUNDLE_ID:'operatingroom.eu',APNS_ENVIRONMENT:'sandbox',APNS_PRIVATE_KEY:privateKey.export({type:'pkcs8',format:'pem'})});}
function apnsHarness(status=200){
  const requests=[];
  const api=compile('lib/apns.ts',{'server-only':{},'./push-preferences':prefs,'./mobile-room-phase-visual':compile('lib/mobile-room-phase-visual.ts'),'./phase-style':compile('lib/phase-style.ts'),'node:http2':{connect(host){const client=new EventEmitter();client.destroy=()=>{};client.request=headers=>{const req=new EventEmitter();req.end=body=>{requests.push({host,headers,body:JSON.parse(body)});queueMicrotask(()=>{req.emit('response',{':status':status});req.emit('end');});};return req;};return client;}}});
  return {...api,requests};
}
test('APNs stays off until explicitly configured and signs a correct ES256 provider JWT',()=>{
  configure();const api=apnsHarness();delete process.env.PUSH_NOTIFICATIONS_ENABLED;assert.equal(api.apnsConfigured(),false);assert.throws(()=>api.apnsAuthorization());
  configure();const now=Date.now(),jwt=api.apnsAuthorization(now),[h,p,s]=jwt.split('.');
  assert.equal(JSON.parse(Buffer.from(h,'base64url')).alg,'ES256');assert.equal(JSON.parse(Buffer.from(p,'base64url')).iss,'1234567890');
  assert.ok(verify('sha256',Buffer.from(h+'.'+p),{key:publicKey,dsaEncoding:'ieee-p1363'},Buffer.from(s,'base64url')));
  assert.equal(api.apnsAuthorization(now+10000),jwt);assert.notEqual(api.apnsAuthorization(now+46*60000),jwt);
  for(const [key,value] of [['APNS_BUNDLE_ID','foreign.app'],['APNS_ENVIRONMENT','unknown'],['APNS_KEY_ID','bad']]){configure();process.env[key]=value;assert.equal(api.apnsConfigured(),false);}
});
test('APNs payload contains only the room/event identifiers and a generic label, never clinical fields',()=>{
  const api=apnsHarness();const payload=api.apnsPayload({...event,patient:'Sensitive',custom_reason:'Sensitive',notice_message:'Sensitive'},false);
  assert.equal(payload.aps.alert.title,'Sál 5');assert.equal(payload.aps.alert.body,'Ukončení výkonu');assert.equal(payload.aps.sound,undefined);assert.ok(!JSON.stringify(payload).includes('Sensitive'));
});
test('hodinky dostanou kategorii vlastního vzhledu, druh události a jen ověřenou barvu fáze',()=>{
  const api=apnsHarness();
  const phase=api.apnsPayload(event,true,undefined,{color:'#22c55e',icon:'check'});
  assert.equal(phase.aps.category,'MEDROX_ROOM_EVENT');assert.equal(phase.aps.category,api.APNS_ROOM_EVENT_CATEGORY);
  assert.equal(phase.kind,'phase');assert.equal(phase.phaseColor,'#22C55E');assert.equal(phase.phaseKind,'surgery-end');assert.equal(phase.phaseIcon,'check');
  assert.equal(api.apnsPayload(event,true,undefined,{icon:' Phone-Call '}).phaseIcon,'phone-call');
  for(const invalid of [null,'','activity','<b>','phone call','a'.repeat(41),'-x'])assert.equal(api.apnsPayload(event,true,undefined,{icon:invalid}).phaseIcon,undefined,String(invalid));
  for(const [label,kind] of [['Úklid sálu','cleaning'],['Příjezd na sál','arrival'],['Chirurgický výkon','surgery'],['Sál připraven (po úklidu)','ready'],['Vlastní fáze nemocnice','unknown']])
    assert.equal(api.apnsPayload({...event,label},true).phaseKind,kind,label);
  assert.equal(api.apnsPayload(event,true,undefined,{color:'#0af'}).phaseColor,'#00AAFF');
  for(const invalid of [null,undefined,'','red','#12345','#1234567','url(#x)','#22c55e; color:red'])assert.equal(api.apnsPayload(event,true,undefined,{color:invalid}).phaseColor,undefined);
  const notice=api.apnsPayload({...event,kind:'emergency_on',label:'Aktivace stavu nouze'},true,undefined,{color:'#22c55e',icon:'check'});
  assert.equal(notice.aps.category,'MEDROX_ROOM_EVENT');assert.equal(notice.kind,'emergency_on');assert.equal(notice.phaseColor,undefined,'barva fáze patří jen k přechodu fáze');assert.equal(notice.phaseKind,undefined);assert.equal(notice.phaseIcon,undefined);
});
test('notification tones use bundled audio, preserve the legacy default and respect the sound switch', async () => {
  configure();
  const api = apnsHarness();
  assert.equal(api.apnsPayload(event, true).aps.sound, 'default');
  for (const { id, file } of prefs.PUSH_TONES) {
    assert.equal(prefs.validatePushPreferences({ ...preference, tone: id }).tone, id);
    if (file) assert.equal(readFileSync(new URL(`../../public/notification-sounds/${file}`, import.meta.url)).toString('ascii', 0, 4), 'RIFF');
    await api.sendApns('a'.repeat(64), event, true, id);
    assert.equal(api.requests.at(-1).body.aps.sound, file ?? 'default');
    assert.equal(api.apnsPayload(event, false, id).aps.sound, undefined);
  }
  assert.throws(() => prefs.validatePushPreferences({ ...preference, tone: 'unbundled.wav' }));
});
test('every phase and operational notification identifies its originating room in the visible title',async()=>{
  configure();const api=apnsHarness();
  const rooms=[{id:'room-5',name:'Operační sál č. 5'},{id:'trauma-1',name:'TRAUMATOLOGIE – 1'},{id:'neuro-1',name:'NEUROCHIRURGIE – 1'}];
  const kinds=[['phase','Ukončení výkonu'],...prefs.PUSH_EVENTS];
  for(const room of rooms)for(const [kind,label]of kinds){
    const source={...event,id:randomUUID(),room_id:room.id,room_name:room.name,kind,label};
    const result=await api.sendApns('a'.repeat(64),source,false,undefined,{color:'#22C55E'});
    assert.equal(result.accepted,true);
    const payload=api.requests.at(-1).body;
    assert.deepEqual(payload.aps.alert,{title:room.name,body:label});
    assert.equal(payload.roomId,room.id);
    assert.equal(payload.aps['thread-id'],`${event.hospital_id}:${room.id}`);
    assert.equal(payload.phaseColor,kind==='phase'?'#22C55E':undefined);
  }
});
test('APNs delivery distinguishes acceptance, invalid token, and retryable failures',async()=>{
  configure();for(const [status,accepted,invalidToken,retry] of [[200,true,false,false],[410,false,true,false],[429,false,false,true],[503,false,false,true],[400,false,false,false]]){
    const api=apnsHarness(status);assert.deepEqual(await api.sendApns('a'.repeat(64),event,true),{accepted,invalidToken,retry});
    assert.equal(api.requests[0].host,'https://api.sandbox.push.apple.com');assert.equal(api.requests[0].headers['apns-topic'],'operatingroom.eu');assert.equal(api.requests[0].headers['apns-collapse-id'],event.id);
  }
});
class ResponseMock extends Response{static json(data,opts={}){return new ResponseMock(JSON.stringify(data),{...opts,headers:{'Content-Type':'application/json',...opts.headers}});}}
function routeHarness(options={}){
  const calls=[];const id=randomUUID();const user={sub:'user-a',role:'cos',iat:Date.now()-1000,exp:Date.now()+3600000};
  const db={from(table){const filters=[];const query={select(){return query;},eq(k,v){filters.push([k,v]);return query;},update(v){calls.push(['update',table,v]);return query;},
    async maybeSingle(){calls.push(['read',table,filters]);if(table==='app_users')return{data:{is_active:!options.inactive,role:options.currentRole||'cos'},error:null};if(table==='app_modules')return{data:{is_enabled:!options.denied,allowed_roles:['cos']},error:null};return{data:options.stored?{preferences:preference,enabled:true,token:'a'.repeat(64)}:null,error:options.dbError?{}:null};},
    then(resolve){return Promise.resolve({data:table==='operating_rooms'?[{id:'room-5'}]:table==='workflow_statuses'?[{id:'end'}]:[],error:options.dbError?{}:null}).then(resolve);}};return query;},async rpc(name,args){calls.push(['rpc',name,args]);return{data:randomUUID(),error:options.rpcError?{code:'42501'}:null};}};
  const api=compile('app/api/notifications/push/device/route.ts',{'next/server':{NextResponse:ResponseMock},'@/lib/hospital/access':{requireHospitalAccess:async()=>options.unauthorized?ResponseMock.json({}, {status:401}):{user,hospitalId:'hospital-a'}},'@/lib/auth/csrf':{assertSameOrigin:()=>options.csrf?ResponseMock.json({}, {status:403}):null},'@/lib/supabase-server':{getSupabaseAdmin:()=>db},'@/lib/apns':{apnsConfigured:()=>false},'@/lib/push-preferences':prefs,'@/lib/email-policy':{readEmailRequest:r=>r.json()}});
  function request(method='GET',body,extra={}){return new Request('https://app.test/api/notifications/push/device',{method,headers:{'Content-Type':'application/json','X-Push-Installation':id,'X-Push-Proof':'b'.repeat(64),'X-Push-User':'user-a','X-Push-Hospital':'hospital-a',...extra},...(body?{body:JSON.stringify(body)}:{})});}
  return {api,request,calls,user};
}
test('device API enforces login, current role, module access, origin and captured account/hospital scope',async()=>{
  for(const options of [{unauthorized:true},{inactive:true},{currentRole:'admin'},{denied:true},{csrf:true}]){const h=routeHarness(options);const r=await h.api.PUT(h.request('PUT',{preferences:preference,enabled:false,token:null}));assert.ok([401,403].includes(r.status));assert.ok(!h.calls.some(c=>c[0]==='rpc'));}
  for(const extra of [{'X-Push-User':'victim'},{'X-Push-Hospital':'other-hospital'},{'X-Push-Proof':'invalid'}]){const h=routeHarness();const r=await h.api.PUT(h.request('PUT',{preferences:preference,enabled:false,token:null},extra));assert.ok([400,409].includes(r.status));assert.ok(!h.calls.some(c=>c[0]==='rpc'));}
});
test('device API stores only validated preferences under the session owner and hashes device proof',async()=>{
  const h=routeHarness();const r=await h.api.PUT(h.request('PUT',{preferences:{...preference,tone:'chime'},enabled:true,token:'a'.repeat(64),userId:'victim',hospitalId:'foreign'}));
  assert.equal(r.status,200);const args=h.calls.find(c=>c[0]==='rpc')[2];assert.equal(args.p_user,'user-a');assert.equal(args.p_hospital,'hospital-a');assert.equal(args.p_role,'cos');assert.notEqual(args.p_hash,'b'.repeat(64));assert.equal(args.p_expires,new Date(h.user.exp).toISOString());
  assert.equal(args.p_preferences.tone,'chime'); assert.equal((await r.json()).preferences.tone,'chime');
  const h2=routeHarness();assert.equal((await h2.api.PUT(h2.request('PUT',{preferences:{...preference,rules:[{...preference.rules[0],roomId:'foreign'}]},enabled:false,token:null}))).status,400);
});
test('device GET never returns a device token; read errors are not presented as a saved empty configuration',async()=>{
  const h=routeHarness({stored:true});const r=await h.api.GET(h.request());const body=await r.json();assert.equal(body.registered,true);assert.equal(body.configured,false);assert.equal(body.token,undefined);
  const h2=routeHarness({dbError:true});assert.equal((await h2.api.GET(h2.request())).status,503);
});
test('device proof conflict is rejected; device disconnection remains possible after losing alerts access',async()=>{
  const h=routeHarness({rpcError:true});assert.equal((await h.api.PUT(h.request('PUT',{preferences:preference,enabled:false,token:null}))).status,403);
  const h2=routeHarness({denied:true});assert.equal((await h2.api.DELETE(h2.request('DELETE'))).status,200);const update=h2.calls.find(c=>c[0]==='update');assert.deepEqual(update[2].enabled,false);
});
test('dispatch rejects missing or malformed authorization and cannot send when Apple is not configured',async()=>{
  const secret='x'.repeat(48);process.env.PUSH_DISPATCH_SECRET=secret;let touched=false;
  const api=compile('app/api/notifications/push/dispatch/route.ts',{'next/server':{NextResponse:ResponseMock},'@/lib/supabase-server':{getSupabaseAdmin:()=>{touched=true;throw Error('Unexpected database call');}},'@/lib/apns':{apnsConfigured:()=>false},'@/lib/push-preferences':prefs});
  for(const value of ['', 'Bearer wrong', 'Bearer '+'é'.repeat(48)])assert.equal((await api.GET(new Request('https://test/',{headers:{authorization:value}}))).status,401);
  assert.equal((await api.GET(new Request('https://test/',{headers:{authorization:'Bearer '+secret}}))).status,503);assert.equal(touched,false);
});
test.after(()=>{for(const key of Object.keys(process.env))if(!(key in originalEnv))delete process.env[key];Object.assign(process.env,originalEnv);});

test('native registration requires an explicit permission gesture, cleans listeners and persists a real Apple token', async()=>{
  const oldStorage=globalThis.localStorage;const values=new Map();globalThis.localStorage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};
  let prompted=0;let permission='prompt';const listeners=new Map();
  const push={checkPermissions:async()=>({receive:permission}),requestPermissions:async()=>{prompted++;permission='granted';return{receive:permission};},
    addListener:async(name,callback)=>{listeners.set(name,callback);return{remove:async()=>listeners.delete(name)};},register:async()=>listeners.get('registration')({value:'a'.repeat(64)})};
  try{
    const api=compile('lib/ios-push-client.ts',{'@capacitor/core':{Capacitor:{isNativePlatform:()=>true,getPlatform:()=> 'ios'}},'@capacitor/push-notifications':{PushNotifications:push},'./push-preferences':prefs});
    assert.equal(await api.registerIosPush(false),false);assert.equal(prompted,0);
    assert.equal(await api.registerIosPush(true),true);assert.equal(prompted,1);assert.equal(values.get('or-ios-push-token:v1'),'a'.repeat(64));assert.equal(listeners.size,0);
    push.register=async()=>{};const controller=new AbortController();const pending=api.registerIosPush(false,controller.signal);await new Promise(resolve=>setImmediate(resolve));controller.abort();await assert.rejects(pending,/Cancelled/);assert.equal(listeners.size,0);
  }finally{globalThis.localStorage=oldStorage;}
});
test('background registration marks refresh so the database preserves a newer selection and opt-out',async()=>{
  const h=routeHarness();const r=await h.api.PUT(h.request('PUT',{preferences:preference,enabled:true,token:'a'.repeat(64),refresh:true}));assert.equal(r.status,200);assert.equal(h.calls.find(c=>c[0]==='rpc')[2].p_refresh,true);
});
test('dispatcher uses current device preferences, cancels revoked selections, and records only Apple acceptance; phase colour comes from the event hospital', async()=>{
  const secret='x'.repeat(48);process.env.PUSH_DISPATCH_SECRET=secret;
  for(const mode of ['accepted','disabled','changed-rule','expired-token','retry']){
    let sent=0;const updates=[];const filters=[];
    const currentPreferences = { ...preference, tone: 'double', rules: mode === 'changed-rule' ? [] : preference.rules };
    const db={rpc:async name=>({error:null,data:name==='claim_ios_push_batch'?[{deliveryId:'job',leaseId:'lease',deviceId:'device',token:'a'.repeat(64),preferences:preference,event}]:null}),from(table){let mutation;const query={select(){return query;},eq(){return query;},update(v){mutation=v;return query;},in(column,values){assert.equal(table,'workflow_statuses');filters.push([column,values]);return query;},maybeSingle:async()=>({data:{enabled:mode!=='disabled',token:'a'.repeat(64),preferences:currentPreferences},error:null}),then(resolve){if(table==='workflow_statuses')return Promise.resolve({error:null,data:[{id:'end',hospital_id:'hospital-b',accent_color:'#ff0000',icon:'x'},{id:'end',hospital_id:'hospital-a',color:'#22c55e',accent_color:null,icon:'check'},{id:'end',hospital_id:'hospital-c',accent_color:'#0000ff',icon:'y'}]}).then(resolve);updates.push({table,...mutation});return Promise.resolve({error:null}).then(resolve);}};return query;}};
    const api=compile('app/api/notifications/push/dispatch/route.ts',{'next/server':{NextResponse:ResponseMock},'@/lib/supabase-server':{getSupabaseAdmin:()=>db},'@/lib/apns':{apnsConfigured:()=>true,apnsPhaseColor:value=>/^#[\da-f]{6}$/i.test(value??'')?value.toUpperCase():undefined,sendApns:async (_token,_event,sound,tone,phase)=>{sent++;assert.equal(sound,true);assert.equal(tone,'double');assert.deepEqual(phase,{color:'#22C55E',icon:'check'});return{accepted:mode==='accepted',retry:mode==='retry',invalidToken:mode==='expired-token'};}},'@/lib/push-preferences':prefs});
    const response=await api.GET(new Request('https://test/',{headers:{authorization:'Bearer '+secret}}));assert.equal(response.status,200);
    assert.equal(sent,['disabled','changed-rule'].includes(mode)?0:1);
    assert.deepEqual(filters,[['hospital_id',['hospital-a']],['id',['end']]]);
    assert.equal(updates[0].state,mode==='accepted'?'accepted':mode==='retry'?'pending':['disabled','changed-rule'].includes(mode)?'cancelled':'failed');
    if(mode==='expired-token')assert.ok(updates.some(x=>x.table==='push_devices'&&x.enabled===false&&x.token===null));
  }
});
test('když barvu a ikonu fáze nejde načíst, upozornění odejde bez nich',async()=>{
  const secret='x'.repeat(48);process.env.PUSH_DISPATCH_SECRET=secret;
  const colors=[];
  const db={rpc:async name=>({error:null,data:name==='claim_ios_push_batch'?[{deliveryId:'job',leaseId:'lease',deviceId:'device',token:'a'.repeat(64),preferences:preference,event}]:null}),from(){const query={select(){return query;},eq(){return query;},update(){return query;},in(){throw Error('Databáze barev nedostupná');},maybeSingle:async()=>({data:{enabled:true,token:'a'.repeat(64),preferences:preference},error:null}),then(resolve){return Promise.resolve({error:null}).then(resolve);}};return query;}};
  const api=compile('app/api/notifications/push/dispatch/route.ts',{'next/server':{NextResponse:ResponseMock},'@/lib/supabase-server':{getSupabaseAdmin:()=>db},'@/lib/apns':{apnsConfigured:()=>true,apnsPhaseColor:()=>undefined,sendApns:async(_t,_e,_s,_tone,phase)=>{colors.push(phase);return{accepted:true,retry:false,invalidToken:false};}},'@/lib/push-preferences':prefs});
  const response=await api.GET(new Request('https://test/',{headers:{authorization:'Bearer '+secret}}));
  assert.equal(response.status,200);assert.deepEqual(colors,[undefined]);
});
