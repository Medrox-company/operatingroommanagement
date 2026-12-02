-- Run with ON_ERROR_STOP, inside BEGIN/ROLLBACK. Synthetic tenant only; never sends APNs.
do $$
declare h text := '__push_qa_'||gen_random_uuid(); h2 text:=h||'_other';
  u uuid:=gen_random_uuid(); u2 uuid:=gen_random_uuid(); install uuid:=gen_random_uuid();
  d uuid; other_device uuid; second_install uuid:=gen_random_uuid(); second_device uuid;
  jobs jsonb; n int; phase_end text:=gen_random_uuid()::text;
  queued_event uuid; subscription_changed_at timestamptz;
  r text:=h||'_room'; r2 text:=h||'_room2'; prefs jsonb; second_prefs jsonb; edited_prefs jsonb;
begin
  if has_table_privilege('anon','public.push_devices','SELECT') or has_table_privilege('authenticated','public.push_devices','SELECT') then raise exception 'Device tokens exposed'; end if;
  if has_function_privilege('anon','public.claim_ios_push_batch()','EXECUTE') or has_function_privilege('authenticated','public.enqueue_timed_ios_push()','EXECUTE') then raise exception 'Dispatcher exposed'; end if;
  if exists(select 1 from pg_class where oid in ('public.push_devices'::regclass,'public.push_events'::regclass,'public.push_deliveries'::regclass) and not relrowsecurity) then raise exception 'RLS missing'; end if;
  insert into public.hospitals(id,hospital_name) values(h,'iOS push verification'),(h2,'iOS push isolation');
  insert into public.app_users(id,email,password_hash,name,role,is_active) values(u,h||'@invalid.test','not-a-login','Push QA','cos',true),(u2,h2||'@invalid.test','not-a-login','Push QA other','cos',true);
  insert into public.hospital_user_memberships(hospital_id,user_id) values(h,u::text),(h,u2::text),(h2,u::text);
  insert into public.app_modules(id,name,hospital_id,is_enabled,allowed_roles) values('alerts','Upozornění',h,true,array['cos']),('alerts','Upozornění',h2,true,array['cos']);
  insert into public.workflow_statuses(id,name,hospital_id,sort_order,is_active,is_special,default_duration_minutes)
    values(h||'_ready','Sál připraven',h,0,true,false,0),(h||'_surgery','Chirurgický výkon',h,1,true,false,10),(phase_end,'Ukončení výkonu',h,2,true,false,0);
  insert into public.operating_rooms(id,name,hospital_id,current_step_index,status) values(r,'QA sál 5',h,0,'FREE'),(r2,'QA sál 6',h,0,'FREE');
  prefs:=jsonb_build_object('version',1,'sound',true,'rules',jsonb_build_array(jsonb_build_object('roomId',r,'phaseIds',jsonb_build_array(phase_end),'events',jsonb_build_array('hygiene_on','late_surgeon','time_limit','phase_limit','working_hours','expected_overtime'))));
  d:=public.register_ios_push_device(install,repeat('a',64),u,h,'cos',repeat('a',64),true,prefs,now()+interval '1 day',now(),false);
  other_device:=public.register_ios_push_device(gen_random_uuid(),repeat('b',64),u,h2,'cos',repeat('b',64),true,prefs,now()+interval '1 day',now(),false);
  second_prefs:=jsonb_build_object('version',1,'sound',false,'rules',jsonb_build_array(
    jsonb_build_object('roomId',r2,'phaseIds','[]'::jsonb,'events',jsonb_build_array('hygiene_on','pause_on','patient_called'))
  ));
  second_device:=public.register_ios_push_device(second_install,repeat('d',64),u,h,'cos',repeat('d',64),true,second_prefs,now()+interval '1 day',now(),false);
  update public.operating_rooms set is_enhanced_hygiene=true where id=r;
  update public.operating_rooms set current_step_index=2 where id=r;
  update public.operating_rooms set is_enhanced_hygiene=true where id=r2;
  jobs:=public.claim_ios_push_batch();
  if jsonb_array_length(jobs)<>3
    or (select count(distinct j->'event'->>'kind') from jsonb_array_elements(jobs) j where j->>'deviceId'=d::text and j->'event'->>'room_id'=r and j->'event'->>'hospital_id'=h and j->'event'->>'kind' in ('hygiene_on','phase'))<>2
    or not exists(select 1 from jsonb_array_elements(jobs) j where j->>'deviceId'=second_device::text and j->'event'->>'room_id'=r2 and j->'event'->>'hospital_id'=h and j->'event'->>'kind'='hygiene_on' and j->'preferences'=second_prefs)
  then raise exception 'Devices on the same account did not receive their own room, phase or event selection'; end if;
  if jsonb_array_length(public.claim_ios_push_batch())<>0 then raise exception 'Duplicate delivery lease'; end if;

  -- Changing and disabling the first installation must leave the second alone.
  edited_prefs:=jsonb_build_object('version',1,'sound',true,'rules',jsonb_build_array(
    jsonb_build_object('roomId',r,'phaseIds','[]'::jsonb,'events',jsonb_build_array('pause_on','patient_called'))
  ));
  perform public.register_ios_push_device(install,repeat('a',64),u,h,'cos',repeat('a',64),true,edited_prefs,now()+interval '1 day',now(),false);
  update public.operating_rooms set is_paused=true where id in (r,r2);
  jobs:=public.claim_ios_push_batch();
  if jsonb_array_length(jobs)<>2
    or not exists(select 1 from jsonb_array_elements(jobs) j where j->>'deviceId'=d::text and j->'event'->>'room_id'=r and j->'event'->>'kind'='pause_on')
    or not exists(select 1 from jsonb_array_elements(jobs) j where j->>'deviceId'=second_device::text and j->'event'->>'room_id'=r2 and j->'event'->>'kind'='pause_on' and j->'preferences'=second_prefs)
  then raise exception 'Editing one installation changed delivery on another installation'; end if;
  perform public.register_ios_push_device(install,repeat('a',64),u,h,'cos',null,false,edited_prefs,now()+interval '1 day',now(),false);
  update public.operating_rooms set patient_called_at=now() where id in (r,r2);
  jobs:=public.claim_ios_push_batch();
  if jsonb_array_length(jobs)<>1 or not exists(
    select 1 from jsonb_array_elements(jobs) j where j->>'deviceId'=second_device::text
      and j->'event'->>'room_id'=r2 and j->'event'->>'kind'='patient_called' and j->>'token'=repeat('d',64)
  ) then raise exception 'Disabling one installation affected the other installation'; end if;
  update public.operating_rooms set is_paused=false where id in (r,r2);
  perform public.register_ios_push_device(install,repeat('a',64),u,h,'cos',repeat('a',64),true,prefs,now()+interval '1 day',now(),false);

  -- Simulate an event arriving after an explicit enable, before the next tick,
  -- followed by a delayed refresh that still carries the old disabled settings.
  -- Backdated rows distinguish these instants even inside one transaction.
  update public.push_devices set updated_at=now()-interval '20 seconds' where id=d returning updated_at into subscription_changed_at;
  perform push_private.enqueue(h,r,'QA sál 5','hygiene_on','Aktivace hygienického režimu','before-refresh');
  update public.push_events set created_at=now()-interval '10 seconds'
    where dedupe_key=h||':'||r||':before-refresh' returning id into queued_event;
  if queued_event is null then raise exception 'Refresh test event was not queued'; end if;
  perform public.register_ios_push_device(install,repeat('a',64),u,h,'cos',null,false,'{"version":1,"sound":false,"rules":[]}',now()+interval '2 days',now(),true);
  if not exists(select 1 from public.push_devices where id=d and enabled and preferences=prefs and token=repeat('a',64)
    and updated_at=subscription_changed_at and session_expires_at=now()+interval '2 days') then raise exception 'Stale background refresh overwrote explicit enable, rules, token or subscription time'; end if;
  jobs:=public.claim_ios_push_batch();
  if jsonb_array_length(jobs)<>1 or jobs->0->'event'->>'id'<>queued_event::text then raise exception 'Background refresh discarded an already queued event'; end if;
  select count(*) into n from public.push_events where hospital_id=h;
  update public.operating_rooms set name=name where id=r;
  if (select count(*) from public.push_events where hospital_id=h)<>n then raise exception 'Unrelated update generated push'; end if;
  begin
    perform public.register_ios_push_device(install,repeat('c',64),u2,h,'cos',repeat('c',64),true,prefs,now()+interval '1 day',now(),false);
    raise exception 'Conflicting proof accepted';
  exception when insufficient_privilege then null; end;
  perform public.register_ios_push_device(install,repeat('a',64),u2,h,'cos',repeat('a',64),true,prefs,now()+interval '1 day',now(),false);
  if (select enabled from public.push_devices where id=d) then raise exception 'Account switch retained previous recipient'; end if;
  perform public.register_ios_push_device(install,repeat('a',64),u2,h,'cos',repeat('a',64),false,prefs,now()+interval '1 day',now(),false);
  perform public.register_ios_push_device(install,repeat('a',64),u2,h,'cos',repeat('a',64),true,'{"version":1,"sound":false,"rules":[]}',now()+interval '1 day',now(),true);
  if exists(select 1 from public.push_devices where installation_id=install and enabled) or (select preferences from public.push_devices where installation_id=install and user_id=u2)<>prefs then raise exception 'Background refresh overwrote preference/opt-out'; end if;
  perform public.register_ios_push_device(install,repeat('a',64),u,h,'cos',repeat('a',64),true,prefs,now()+interval '1 day',now(),false);
  insert into public.notifications_log(room_id,room_name,notification_type,hospital_id) values(r,'QA sál 5','notify_late_surgeon',h);
  if not exists(select 1 from public.push_events where hospital_id=h and kind='late_surgeon') then raise exception 'Late report not captured'; end if;
  update public.operating_rooms set current_step_index=1,status='BUSY',phase_started_at=now()-interval '20 minutes',operation_started_at=now()-interval '1 hour',estimated_end_time=now()-interval '1 minute',weekly_schedule=jsonb_build_object((array['sunday','monday','tuesday','wednesday','thursday','friday','saturday'])[extract(dow from now() at time zone 'Europe/Prague')::int+1],jsonb_build_object('enabled',false,'startHour',7,'endHour',15)) where id=r;
  perform public.enqueue_timed_ios_push();
  if (select count(distinct kind) from public.push_events where hospital_id=h and kind in ('time_limit','phase_limit','working_hours'))<>3 then raise exception 'Server-side time detection failed'; end if;
  select count(*) into n from public.push_events where hospital_id=h;
  perform public.enqueue_timed_ios_push();
  if (select count(*) from public.push_events where hospital_id=h)<>n then raise exception 'Timed event deduplication failed'; end if;
  jobs:=public.claim_ios_push_batch(); if jsonb_array_length(jobs)<4 then raise exception 'Selected reported/timed events not delivered'; end if;
  update public.push_deliveries set available_at=now() where device_id=d;
  update public.app_modules set is_enabled=false where hospital_id=h and id='alerts';
  if jsonb_array_length(public.claim_ios_push_batch())<>0 then raise exception 'Module revocation bypass'; end if;
  update public.app_modules set is_enabled=true where hospital_id=h and id='alerts';
  update public.app_users set password_changed_at=now()+interval '1 second' where id=u;
  if jsonb_array_length(public.claim_ios_push_batch())<>0 then raise exception 'Revoked session received push'; end if;
  update public.app_users set password_changed_at=null where id=u;
  update public.push_devices set session_expires_at=now()-interval '1 second' where id=d;
  if jsonb_array_length(public.claim_ios_push_batch())<>0 then raise exception 'Expired session received push'; end if;
  update public.push_devices set session_expires_at=now()+interval '1 day',updated_at=now()+interval '1 minute' where id=d;
  delete from public.push_deliveries where device_id=d;
  if jsonb_array_length(public.claim_ios_push_batch())<>0 then raise exception 'New subscriber received historical events'; end if;
  raise notice 'Push integration checks passed: RLS, grants, tenant/room/phase matching, same-account installation isolation, lease, dedupe, proof, account transfer, refresh enable/opt-out races, queued-event preservation, reported and timed events, revocation, expiry, historical isolation.';
end $$;
