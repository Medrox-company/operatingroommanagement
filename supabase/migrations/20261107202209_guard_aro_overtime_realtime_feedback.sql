-- Protect the existing clinical room stream from old Timeline clients that
-- repeatedly disagree about ARO overtime. This does NOT alter RLS/grants or
-- clinical fields. New clients reconcile through the canonical server endpoint.
-- The deployed facility timezone is Europe/Prague, matching DEFAULT_ARO_TIMEZONE.
-- If that deployment default changes, update both this function and the client.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.guard_aro_overtime_realtime_feedback()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := statement_timestamp();
  v_zone constant text := 'Europe/Prague';
  v_anchor timestamptz;
  v_day date;
  v_local timestamp;
  v_hours jsonb;
  v_previous_hours jsonb;
  v_start_hour numeric;
  v_start_minute numeric;
  v_end_hour numeric;
  v_end_minute numeric;
  v_previous_start numeric;
  v_previous_end numeric;
  v_end timestamptz;
  v_overtime boolean := false;
  v_from_record boolean;
  v_keys constant text[] := ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
BEGIN
  -- ARO-only maintenance is the proven feedback source. Never suppress or
  -- rewrite a clinical update, even if it includes the ARO field as well.
  -- state_revision/updated_at are derived metadata set by the existing next
  -- BEFORE trigger; they do not make an otherwise identical row meaningful.
  IF (to_jsonb(NEW) - ARRAY['aro_overtime_since','updated_at','state_revision'])
    IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['aro_overtime_since','updated_at','state_revision']) THEN
    RETURN NEW;
  END IF;

  IF COALESCE(NEW.current_step_index,0) < 6
    AND NOT COALESCE(NEW.is_emergency,false)
    AND NEW.estimated_end_time IS NOT NULL AND isfinite(NEW.estimated_end_time) THEN
    v_from_record := NEW.operation_started_at IS NOT NULL
      AND isfinite(NEW.operation_started_at) AND NEW.operation_started_at <= v_now;
    v_anchor := CASE WHEN v_from_record THEN NEW.operation_started_at ELSE v_now END;
    v_local := v_anchor AT TIME ZONE v_zone;
    v_day := v_local::date;
    IF NEW.weekly_schedule IS NULL THEN
      v_hours := jsonb_build_object('enabled',extract(dow FROM v_day) BETWEEN 1 AND 5,
        'startHour',7,'startMinute',0,'endHour',15,'endMinute',30);
    ELSE
      v_hours := NEW.weekly_schedule -> v_keys[extract(dow FROM v_day)::integer+1];
    END IF;
    -- Match the canonical endpoint's early-morning overnight-shift fallback.
    IF NOT v_from_record AND NEW.weekly_schedule IS NOT NULL THEN
      v_previous_hours := NEW.weekly_schedule -> v_keys[extract(dow FROM v_day-1)::integer+1];
      IF v_previous_hours->'enabled' = 'true'::jsonb
        AND jsonb_typeof(v_previous_hours->'startHour') = 'number'
        AND jsonb_typeof(v_previous_hours->'startMinute') = 'number'
        AND jsonb_typeof(v_previous_hours->'endHour') = 'number'
        AND jsonb_typeof(v_previous_hours->'endMinute') = 'number' THEN
        v_previous_start := (v_previous_hours->>'startHour')::numeric*60 + (v_previous_hours->>'startMinute')::numeric;
        v_previous_end := (v_previous_hours->>'endHour')::numeric*60 + (v_previous_hours->>'endMinute')::numeric;
        IF v_previous_end <= v_previous_start
          AND extract(hour FROM v_local)*60+extract(minute FROM v_local) < v_previous_end THEN
          v_day := v_day-1;
          v_hours := v_previous_hours;
        END IF;
      END IF;
    END IF;
    IF v_hours->'enabled' = 'true'::jsonb
      AND jsonb_typeof(v_hours->'startHour') = 'number' AND jsonb_typeof(v_hours->'startMinute') = 'number'
      AND jsonb_typeof(v_hours->'endHour') = 'number' AND jsonb_typeof(v_hours->'endMinute') = 'number' THEN
      v_start_hour := (v_hours->>'startHour')::numeric;
      v_start_minute := (v_hours->>'startMinute')::numeric;
      v_end_hour := (v_hours->>'endHour')::numeric;
      v_end_minute := (v_hours->>'endMinute')::numeric;
      IF v_start_hour BETWEEN 0 AND 23 AND v_end_hour BETWEEN 0 AND 23
        AND v_start_minute BETWEEN 0 AND 59 AND v_end_minute BETWEEN 0 AND 59 THEN
        IF v_end_hour*60+v_end_minute <= v_start_hour*60+v_start_minute THEN v_day := v_day+1; END IF;
        v_end := (v_day + make_time(trunc(v_end_hour)::integer,trunc(v_end_minute)::integer,0)) AT TIME ZONE v_zone;
        v_overtime := NEW.estimated_end_time > v_end;
      END IF;
    END IF;
  END IF;

  -- Retain the first recorded activation while the same condition persists.
  -- Ignore an old client's clear, replacement timestamp, future date or clock.
  NEW.aro_overtime_since := CASE WHEN v_overtime THEN COALESCE(OLD.aro_overtime_since,v_now) ELSE NULL END;
  IF NEW.aro_overtime_since IS NOT DISTINCT FROM OLD.aro_overtime_since THEN
    -- Skipped row: no revision bump, WAL row update, Realtime or AFTER trigger.
    RETURN NULL;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_aro_overtime_realtime_feedback() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS operating_rooms_00_guard_aro_overtime ON public.operating_rooms;
CREATE TRIGGER operating_rooms_00_guard_aro_overtime
BEFORE UPDATE OF aro_overtime_since ON public.operating_rooms
FOR EACH ROW EXECUTE FUNCTION public.guard_aro_overtime_realtime_feedback();

COMMENT ON FUNCTION public.guard_aro_overtime_realtime_feedback() IS
  'Canonical ARO-only maintenance guard: suppresses old-client feedback before state revision and Realtime; never suppresses meaningful clinical field updates.';
COMMIT;
