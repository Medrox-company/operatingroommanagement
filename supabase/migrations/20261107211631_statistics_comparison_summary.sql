begin;

-- The HTTP endpoint authorizes hospital membership and Statistics access before
-- calling this service-role-only function. No client can supply another tenant
-- directly. SECURITY INVOKER retains normal privileges; it is not an RLS bypass.
create or replace function public.statistics_period_summary(
  p_hospital_id text, p_from timestamptz, p_to timestamptz
) returns jsonb
language plpgsql
stable
security invoker
set search_path = pg_catalog
as $$
declare
  event record;
  previous_room text := null;
  cycle_start timestamptz := null;
  operations bigint := 0;
  emergencies bigint := 0;
  row_count bigint := 0;
  duration_ms numeric := 0;
begin
  if p_hospital_id is null or length(p_hospital_id) = 0 or p_from is null or p_to is null
     or not isfinite(p_from) or not isfinite(p_to) or p_to < p_from
     or p_to - p_from > interval '370 days' then
    raise exception 'Invalid statistics range' using errcode = '22023';
  end if;

  -- Same inclusive range and stable timestamp/id ordering as fetchStatusHistory
  -- followed by buildCompletedOperationsFromEvents. In particular, an incomplete
  -- cycle at either edge must never be counted as a completed operation.
  -- JS Date truncates PostgreSQL microseconds; equal JS milliseconds retain
  -- the original descending timestamp/id order from the paginated response.
  for event in
    select operating_room_id, event_type, date_trunc('milliseconds', timestamp) as timestamp
    from public.room_status_history
    where hospital_id = p_hospital_id and timestamp >= p_from and timestamp <= p_to
    order by operating_room_id, date_trunc('milliseconds', room_status_history.timestamp) asc, room_status_history.timestamp desc, id desc
  loop
    row_count := row_count + 1;
    if previous_room is distinct from event.operating_room_id then
      previous_room := event.operating_room_id;
      cycle_start := null;
    end if;
    if event.event_type = 'emergency_on' then emergencies := emergencies + 1; end if;
    if event.event_type = 'operation_start' then
      -- Multiple stations may log the same start within two minutes. A start
      -- after that threshold replaces the unfinished cycle, matching the UI.
      if cycle_start is null or event.timestamp - cycle_start > interval '120 seconds' then
        cycle_start := event.timestamp;
      end if;
    elsif event.event_type in ('operation_end', 'operation_completed') then
      if cycle_start is not null and event.timestamp > cycle_start then
        operations := operations + 1;
        duration_ms := duration_ms + extract(epoch from (event.timestamp - cycle_start)) * 1000;
      end if;
      cycle_start := null;
    end if;
  end loop;

  return jsonb_build_object(
    'operations', operations,
    'emergencies', emergencies,
    'averageOperationMinutes', case when operations = 0 then 0 else floor(duration_ms / operations / 60000 + 0.5) end,
    'hasData', row_count > 0
  );
end;
$$;

revoke all on function public.statistics_period_summary(text, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.statistics_period_summary(text, timestamptz, timestamptz) to service_role;

comment on function public.statistics_period_summary(text, timestamptz, timestamptz) is
'Exact comparison metrics matching explicit start/end UI cycles; service role only after HTTP hospital/module authorization. Reads live rows on every call, including historical edits/deletes.';

commit;
