-- A background registration renews delivery credentials, not a user's subscription.
-- In particular, updated_at is the cutoff used to exclude events from before a
-- subscription change; moving it on resume would discard events awaiting dispatch.
create or replace function public.register_ios_push_device(p_installation uuid,p_hash text,p_user uuid,p_hospital text,p_role text,p_token text,p_enabled boolean,p_preferences jsonb,p_expires timestamptz,p_issued timestamptz,p_refresh boolean default false)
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
  on conflict(installation_id,user_id,hospital_id) do update set
    token=case when p_refresh then coalesce(excluded.token,public.push_devices.token) else excluded.token end,
    enabled=case when p_refresh then public.push_devices.enabled else excluded.enabled end,
    preferences=case when p_refresh then public.push_devices.preferences else excluded.preferences end,
    role=excluded.role,
    session_expires_at=excluded.session_expires_at,
    session_issued_at=excluded.session_issued_at,
    updated_at=case when p_refresh then public.push_devices.updated_at else now() end
  returning id into result;
  return result;
end $$;
revoke all on function public.register_ios_push_device(uuid,text,uuid,text,text,text,boolean,jsonb,timestamptz,timestamptz,boolean) from public,anon,authenticated;
grant execute on function public.register_ios_push_device(uuid,text,uuid,text,text,text,boolean,jsonb,timestamptz,timestamptz,boolean) to service_role;
