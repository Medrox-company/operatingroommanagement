-- Read-only operational counters. Compare timestamped snapshots over equivalent
-- periods/clinical activity. These counters are NOT billed GB/message totals.
select now() as measured_at, stats_reset
from pg_stat_database where datname = current_database();

select now() as measured_at, relname, n_tup_ins, n_tup_upd, n_tup_del
from pg_stat_user_tables where schemaname = 'public'
  and relname in ('operating_rooms','operating_room_live_state','room_status_history','devices','notifications_log')
order by relname;

select
  (select count(*) from public.operating_rooms) as source_rooms,
  (select count(*) from public.operating_room_live_state) as projected_rooms,
  (select count(*) from public.operating_rooms r join public.operating_room_live_state s using(id)
   where r.hospital_id is distinct from s.hospital_id or r.state_revision is distinct from s.state_revision
     or s.live_state ? 'completed_operations') as inconsistent_rooms;

-- Representation sizes only: no clinical content is returned.
select sum(octet_length(to_jsonb(r)::text)) as full_snapshot_bytes,
  sum(octet_length((to_jsonb(r)-'completed_operations')::text)) as active_snapshot_bytes
from public.operating_rooms r;
