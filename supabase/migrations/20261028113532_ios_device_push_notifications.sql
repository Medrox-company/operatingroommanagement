-- Isolated, opt-in device delivery. Browser roles never read APNs tokens or queue rows.
create schema if not exists push_private;
revoke all on schema push_private from public, anon, authenticated;
grant usage on schema push_private to service_role;
create table public.push_devices (
  id uuid primary key default gen_random_uuid(),
  installation_id uuid not null,
  secret_hash text not null check (secret_hash ~ '^[a-f0-9]{64}$'),
  user_id uuid not null references public.app_users(id) on delete cascade,
  hospital_id text not null references public.hospitals(id) on delete cascade,
  role text not null,
  token text check (token is null or token ~ '^[a-fA-F0-9]{64,200}$'),
  enabled boolean not null default false,
  preferences jsonb not null default '{"version":1,"sound":true,"rules":[]}'::jsonb,
  session_expires_at timestamptz not null,
  session_issued_at timestamptz not null,
  updated_at timestamptz not null default now(),
  unique (installation_id,user_id,hospital_id)
);
create unique index push_devices_active_token on public.push_devices(token) where enabled and token is not null;
create index push_devices_hospital_active on public.push_devices(hospital_id,session_expires_at) where enabled;
create index push_devices_user on public.push_devices(user_id);
alter table public.push_devices enable row level security;
revoke all on public.push_devices from public, anon, authenticated;
grant all on public.push_devices to service_role;

create table public.push_events (
  id uuid primary key default gen_random_uuid(), hospital_id text not null,
  room_id text not null, room_name text not null, kind text not null, phase_id text,
  label text not null, dedupe_key text not null unique,
  created_at timestamptz not null default now()
);
create index push_events_recent on public.push_events(created_at);
alter table public.push_events enable row level security;
revoke all on public.push_events from public,anon,authenticated;
grant all on public.push_events to service_role;
create table public.push_deliveries (
  id uuid primary key default gen_random_uuid(), event_id uuid not null references public.push_events(id) on delete cascade,
  device_id uuid not null references public.push_devices(id) on delete cascade,
  state text not null default 'pending' check (state in ('pending','accepted','failed','cancelled')),
  attempts integer not null default 0, available_at timestamptz not null default now(), lease_id uuid,
  unique(event_id,device_id)
);
create index push_deliveries_pending on public.push_deliveries(available_at) where state='pending';
create index push_deliveries_device on public.push_deliveries(device_id);
alter table public.push_deliveries enable row level security;
revoke all on public.push_deliveries from public,anon,authenticated;
grant all on public.push_deliveries to service_role;

-- Atomically transfer this installation to its current account, retaining separate preferences.
create function public.register_ios_push_device(p_installation uuid,p_hash text,p_user uuid,p_hospital text,p_role text,p_token text,p_enabled boolean,p_preferences jsonb,p_expires timestamptz,p_issued timestamptz,p_refresh boolean default false)
returns uuid language plpgsql set search_path='' as $$
declare result uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_installation::text,0));
  if exists(select 1 from public.push_devices where installation_id=p_installation and secret_hash<>p_hash) then
    raise exception 'Installation proof mismatch' using errcode='42501';
  end if;
  if not exists(select 1 from public.push_devices where installation_id=p_installation and user_id=p_user and hospital_id=p_hospital) and (select count(*) from public.push_devices where user_id=p_user)>=20 then raise exception 'Device limit reached'; end if;
  update public.push_devices set enabled=false where (installation_id=p_installation or (p_token is not null and token=p_token)) and (user_id<>p_user or hospital_id<>p_hospital or installation_id<>p_installation);
  insert into public.push_devices(installation_id,secret_hash,user_id,hospital_id,role,token,enabled,preferences,session_expires_at,session_issued_at)
    values(p_installation,p_hash,p_user,p_hospital,p_role,p_token,p_enabled,p_preferences,p_expires,p_issued)
  on conflict(installation_id,user_id,hospital_id) do update set token=excluded.token,enabled=case when p_refresh then public.push_devices.enabled and excluded.enabled else excluded.enabled end,preferences=case when p_refresh then public.push_devices.preferences else excluded.preferences end,role=excluded.role,session_expires_at=excluded.session_expires_at,session_issued_at=excluded.session_issued_at,updated_at=now()
  returning id into result;
  return result;
end $$;
revoke all on function public.register_ios_push_device(uuid,text,uuid,text,text,text,boolean,jsonb,timestamptz,timestamptz,boolean) from public,anon,authenticated;
grant execute on function public.register_ios_push_device(uuid,text,uuid,text,text,text,boolean,jsonb,timestamptz,timestamptz,boolean) to service_role;

create function push_private.enqueue(p_hospital text,p_room text,p_name text,p_kind text,p_label text,p_key text,p_phase text default null)
returns void language sql set search_path='' as $$
  insert into public.push_events(hospital_id,room_id,room_name,kind,label,dedupe_key,phase_id)
  select p_hospital,p_room,left(p_name,120),p_kind,left(p_label,180),p_hospital||':'||p_room||':'||p_key,p_phase
  where exists(select 1 from public.push_devices d where d.hospital_id=p_hospital and d.enabled and d.token is not null and d.session_expires_at>now())
  on conflict(dedupe_key) do nothing;
$$;

create function push_private.capture_room() returns trigger language plpgsql security definer set search_path='' as $$
declare phase record; item record; revision text;
begin
  if not exists(select 1 from public.push_devices where hospital_id=new.hospital_id and enabled and token is not null and session_expires_at>now()) then return new; end if;
  revision := new.state_revision::text;
  if new.current_step_index is distinct from old.current_step_index then
    select id,name into phase from public.workflow_statuses where hospital_id=new.hospital_id and is_active and not coalesce(is_special,false) order by sort_order,id offset greatest(0,new.current_step_index) limit 1;
    if phase.id is not null then perform push_private.enqueue(new.hospital_id,new.id,new.name,'phase',phase.name,'phase:'||revision,phase.id); end if;
  end if;
  for item in select * from (values
    ('hygiene',new.is_enhanced_hygiene,old.is_enhanced_hygiene,'hygiene_on','hygiene_off','Aktivace hygienického režimu','Ukončení hygienického režimu'),
    ('pause',new.is_paused,old.is_paused,'pause_on','pause_off','Začátek pauzy','Konec pauzy'),
    ('emergency',new.is_emergency,old.is_emergency,'emergency_on','emergency_off','Aktivace stavu nouze','Ukončení stavu nouze'),
    ('locked',new.is_locked,old.is_locked,'room_locked','room_unlocked','Sál uzamčen','Sál odemčen')
  ) as x(key,new_value,old_value,on_kind,off_kind,on_label,off_label) loop
    if coalesce(item.new_value,false) is distinct from coalesce(item.old_value,false) then
      perform push_private.enqueue(new.hospital_id,new.id,new.name,case when item.new_value then item.on_kind else item.off_kind end,case when item.new_value then item.on_label else item.off_label end,item.key||':'||revision);
    end if;
  end loop;
  if new.patient_called_at is not null and new.patient_called_at is distinct from old.patient_called_at then perform push_private.enqueue(new.hospital_id,new.id,new.name,'patient_called','Pacient byl zavolán','patient_called:'||revision); end if;
  if new.patient_arrived_at is not null and new.patient_arrived_at is distinct from old.patient_arrived_at then perform push_private.enqueue(new.hospital_id,new.id,new.name,'patient_arrived','Pacient přijel na sál','patient_arrived:'||revision); end if;
  if new.notice_at is not null and new.notice_at is distinct from old.notice_at then perform push_private.enqueue(new.hospital_id,new.id,new.name,'room_message','Nová zpráva na sál','message:'||revision); end if;
  return new;
exception when others then
  raise warning 'Push notification capture unavailable'; return new;
end $$;
revoke all on function push_private.capture_room() from public,anon,authenticated;
create trigger capture_ios_room_push after update on public.operating_rooms for each row execute function push_private.capture_room();

create function push_private.capture_notice() returns trigger language plpgsql security definer set search_path='' as $$
declare kind text; label text; r record;
begin
  select id,name into r from public.operating_rooms where id=new.room_id and hospital_id=new.hospital_id;
  if r.id is null then return new; end if;
  kind := case new.notification_type when 'notify_late_surgeon' then 'late_surgeon' when 'notify_late_anesthesiologist' then 'late_anesthesiologist' when 'notify_late_arrival' then 'late_arrival' when 'notify_patient_not_ready' then 'patient_not_ready' when 'notify_other' then 'other' else null end;
  label := case kind when 'late_surgeon' then 'Pozdní příchod operatéra' when 'late_anesthesiologist' then 'Pozdní příchod ARO' when 'late_arrival' then 'Pozdní příjezd z oddělení' when 'patient_not_ready' then 'Nepřipravený pacient' else 'Nové provozní upozornění' end;
  if kind is not null then perform push_private.enqueue(new.hospital_id,r.id,r.name,kind,label,'notice:'||new.id::text); end if;
  return new;
exception when others then raise warning 'Push notification capture unavailable'; return new;
end $$;
revoke all on function push_private.capture_notice() from public,anon,authenticated;
create trigger capture_ios_notice_push after insert on public.notifications_log for each row execute function push_private.capture_notice();

-- Server clock, not an open phone, detects time-based events. Prague handles DST.
create function public.enqueue_timed_ios_push() returns void language plpgsql set search_path='' as $$
declare r record; phase record; hours jsonb; work_end timestamptz; work_start timestamptz; local_now timestamp; day_key text; shift_date date; cycle text;
begin
  local_now := now() at time zone 'Europe/Prague';
  for r in select * from public.operating_rooms room where room.current_step_index>0 and room.status='BUSY' and not coalesce(room.is_locked,false)
    and exists(select 1 from public.push_devices d where d.hospital_id=room.hospital_id and d.enabled and d.token is not null and d.session_expires_at>now()) loop
    select id,name,default_duration_minutes into phase from public.workflow_statuses where hospital_id=r.hospital_id and is_active and not coalesce(is_special,false) order by sort_order,id offset greatest(0,r.current_step_index) limit 1;
    -- Finished/cleaning phases must never raise stale operation-deadline alerts.
    if phase.name ~* '(ukon|konec|odjezd|úklid|připraven)' then continue; end if;
    cycle := coalesce(r.operation_started_at,r.phase_started_at,r.updated_at)::text;
    if r.estimated_end_time<now() and not coalesce(r.is_paused,false) then perform push_private.enqueue(r.hospital_id,r.id,r.name,'time_limit','Překročen předpokládaný konec výkonu','time_limit:'||r.estimated_end_time::text||':'||cycle); end if;
    if phase.default_duration_minutes>0 and r.phase_started_at+make_interval(mins=>phase.default_duration_minutes)<now() and not coalesce(r.is_paused,false) then perform push_private.enqueue(r.hospital_id,r.id,r.name,'phase_limit','Překročena délka fáze: '||phase.name,'phase_limit:'||r.phase_started_at::text||':'||phase.id); end if;
    shift_date := (coalesce(r.operation_started_at,r.phase_started_at,now()) at time zone 'Europe/Prague')::date;
    day_key := (array['sunday','monday','tuesday','wednesday','thursday','friday','saturday'])[extract(dow from shift_date)::int+1];
    hours := r.weekly_schedule->day_key;
    if hours is null then continue; end if;
    work_start := (shift_date::timestamp + make_interval(hours=>coalesce((hours->>'startHour')::int,7),mins=>coalesce((hours->>'startMinute')::int,0))) at time zone 'Europe/Prague';
    work_end := (shift_date::timestamp + make_interval(hours=>coalesce((hours->>'endHour')::int,15),mins=>coalesce((hours->>'endMinute')::int,30))) at time zone 'Europe/Prague';
    if work_end<=work_start then work_end:=work_end+interval '1 day'; end if;
    if coalesce((hours->>'enabled')::boolean,false)=false or now()>work_end or now()<work_start then perform push_private.enqueue(r.hospital_id,r.id,r.name,'working_hours','Sál je v provozu po pracovní době','working_hours:'||shift_date::text||':'||cycle); end if;
    if coalesce((hours->>'enabled')::boolean,false) and r.estimated_end_time>work_end then perform push_private.enqueue(r.hospital_id,r.id,r.name,'expected_overtime','Předpokládaný konec přesahuje pracovní dobu','expected_overtime:'||shift_date::text||':'||cycle); end if;
  end loop;
end $$;
revoke all on function public.enqueue_timed_ios_push() from public,anon,authenticated;
grant execute on function public.enqueue_timed_ios_push() to service_role;

create function public.claim_ios_push_batch() returns jsonb language plpgsql set search_path='' as $$
declare result jsonb;
begin
  insert into public.push_deliveries(event_id,device_id)
  select e.id,d.id from public.push_events e join public.push_devices d on d.hospital_id=e.hospital_id
    join public.app_users u on u.id=d.user_id and u.is_active and u.role=d.role
  where e.created_at>now()-interval '5 minutes' and d.enabled and d.token is not null and d.session_expires_at>now() and (u.password_changed_at is null or u.password_changed_at<=d.session_issued_at) and d.updated_at<=e.created_at
    and (u.role='superadmin' or exists(select 1 from public.hospital_user_memberships m where m.user_id=u.id::text and m.hospital_id=d.hospital_id and (m.password_changed_at is null or m.password_changed_at<=d.session_issued_at)))
    and (u.role='superadmin' or exists(select 1 from public.app_modules a where a.hospital_id=d.hospital_id and a.id='alerts' and a.is_enabled and u.role=any(a.allowed_roles)))
    and exists(select 1 from jsonb_array_elements(d.preferences->'rules') rule where rule->>'roomId'=e.room_id and ((e.kind='phase' and (rule->'phaseIds') ? e.phase_id) or (e.kind<>'phase' and (rule->'events') ? e.kind)))
  on conflict(event_id,device_id) do nothing;
  with candidates as (
    select q.id from public.push_deliveries q join public.push_events e on e.id=q.event_id
      join public.push_devices d on d.id=q.device_id join public.app_users u on u.id=d.user_id and u.is_active and u.role=d.role
    where q.state='pending' and q.attempts<5 and q.available_at<=now() and e.created_at>now()-interval '5 minutes' and d.enabled and d.session_expires_at>now() and (u.password_changed_at is null or u.password_changed_at<=d.session_issued_at)
      and (u.role='superadmin' or exists(select 1 from public.hospital_user_memberships m where m.user_id=u.id::text and m.hospital_id=d.hospital_id and (m.password_changed_at is null or m.password_changed_at<=d.session_issued_at)))
      and (u.role='superadmin' or exists(select 1 from public.app_modules a where a.hospital_id=d.hospital_id and a.id='alerts' and a.is_enabled and u.role=any(a.allowed_roles)))
      and exists(select 1 from jsonb_array_elements(d.preferences->'rules') rule where rule->>'roomId'=e.room_id and ((e.kind='phase' and (rule->'phaseIds') ? e.phase_id) or (e.kind<>'phase' and (rule->'events') ? e.kind)))
    order by q.available_at limit 30 for update of q skip locked
  ), claimed as (
    update public.push_deliveries q set lease_id=gen_random_uuid(),attempts=q.attempts+1,available_at=now()+interval '2 minutes' from candidates c where q.id=c.id returning q.*
  ) select coalesce(jsonb_agg(jsonb_build_object('deliveryId',c.id,'leaseId',c.lease_id,'deviceId',d.id,'token',d.token,'preferences',d.preferences,'event',to_jsonb(e))),'[]'::jsonb)
    into result from claimed c join public.push_devices d on d.id=c.device_id join public.push_events e on e.id=c.event_id;
  delete from public.push_events where created_at<now()-interval '7 days';
  return result;
end $$;
revoke all on function public.claim_ios_push_batch() from public,anon,authenticated;
grant execute on function public.claim_ios_push_batch() to service_role;

revoke all on function push_private.enqueue(text,text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function push_private.enqueue(text,text,text,text,text,text,text) to service_role;
