-- Compatibility stream: existing mobile/TV versions retain operating_rooms.
-- New clients receive active state without repeatedly transmitting the archive.
begin;
set lock_timeout = '5s';

create schema if not exists room_live_internal;
revoke all on schema room_live_internal from public, anon, authenticated;

create table public.operating_room_live_state (
  id text primary key references public.operating_rooms(id) on delete cascade,
  hospital_id text not null,
  state_revision bigint not null,
  live_state jsonb not null,
  archive_changed boolean not null default false
);
create index operating_room_live_state_hospital_idx on public.operating_room_live_state(hospital_id);
alter table public.operating_room_live_state enable row level security;
alter table public.operating_room_live_state replica identity full;
revoke all on public.operating_room_live_state from public, anon, authenticated;
grant select on public.operating_room_live_state to authenticated, service_role;
create policy room_live_tenant_select on public.operating_room_live_state
  for select to authenticated
  using (hospital_id = (select auth.jwt() ->> 'hospital_id'));

-- Only the source-table trigger can write the projection. No callable RPC,
-- fixed search_path, no new write privileges for browser or mobile JWTs.
create function room_live_internal.sync_room_live_state()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
begin
  insert into public.operating_room_live_state(id,hospital_id,state_revision,live_state,archive_changed)
  values (new.id,new.hospital_id,new.state_revision,
    to_jsonb(new) - 'completed_operations',
    case when tg_op = 'INSERT' then true
      else new.completed_operations is distinct from old.completed_operations end)
  on conflict (id) do update set hospital_id=excluded.hospital_id,
    state_revision=excluded.state_revision,live_state=excluded.live_state,
    archive_changed=excluded.archive_changed;
  return new;
end;
$$;
revoke all on function room_live_internal.sync_room_live_state() from public,anon,authenticated;
create trigger operating_rooms_sync_live_state after insert or update on public.operating_rooms
  for each row execute function room_live_internal.sync_room_live_state();

-- Migration transaction holds the source relation lock through this snapshot,
-- so no write can fall between the backfill and trigger installation.
insert into public.operating_room_live_state(id,hospital_id,state_revision,live_state,archive_changed)
select id,hospital_id,state_revision,to_jsonb(r)-'completed_operations',false
from public.operating_rooms r;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime'
      and schemaname='public' and tablename='operating_room_live_state') then
    alter publication supabase_realtime add table public.operating_room_live_state;
  end if;
end $$;
commit;
