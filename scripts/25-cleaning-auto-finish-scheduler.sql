-- ════════════════════════════════════════════════════════════════════════
-- Automatické ukončení úklidu sálu — plánovač na serveru
--
-- Úklid delší než limit nemocnice (app_settings.threshold_cleaning_warning_minutes,
-- bez něj 30 minut) se ukončí, jako by ho personál odklikl v detailu sálu.
-- Rozhoduje a zapisuje server: GET /api/rooms/cleaning-auto-finish
-- (lib/cleaning-auto-finish-server.ts). Tento skript ho jen spouští každou
-- minutu z databáze, takže automatika běží i bez jediné otevřené obrazovky.
-- Zápis je podmíněný revizí sálu: úklid, který mezitím ukončil člověk, se
-- podruhé neukončí.
--
-- Bez tohoto skriptu automatika běží jen tehdy, když je aplikace někde
-- otevřená (pobídne server sama).
--
-- PŘEDPOKLADY (všechny splňuje běžící plánovač iOS oznámení, viz
-- supabase/operations/enable_ios_push_scheduler.sql):
--   • rozšíření pg_cron a pg_net,
--   • tajemství 'ios_push_dispatch_secret' ve Vault, shodné s proměnnou
--     PUSH_DISPATCH_SECRET na Vercelu (stejné tajemství autorizuje i tento
--     plánovač; samotné volání umí jen ukončit úklid, který je po limitu).
--
-- POŘADÍ: spustit AŽ PO NASAZENÍ verze s /api/rooms/cleaning-auto-finish.
-- Dřív by plánovač dostával HTTP 404 (neškodné, ale zbytečné).
--
-- SPUSTIT RUČNĚ v Supabase → SQL Editor. Skript je idempotentní.
--
-- Ověření (po minutě až dvou):
--   select jobname, schedule, active from cron.job
--     where jobname = 'medrox-cleaning-auto-finish';
--   select status, return_message, start_time from cron.job_run_details
--     where jobid = (select jobid from cron.job where jobname = 'medrox-cleaning-auto-finish')
--     order by start_time desc limit 5;
--   select status_code, content, created from net._http_response
--     order by created desc limit 5;   -- očekáváno 200 a {"checkedRooms":…}
--
-- Vypnutí: select cron.unschedule('medrox-cleaning-auto-finish');
-- ════════════════════════════════════════════════════════════════════════

BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    RAISE EXCEPTION 'Chybí rozšíření pg_cron (Database → Extensions).';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
    RAISE EXCEPTION 'Chybí rozšíření pg_net (Database → Extensions).';
  END IF;
  IF to_regclass('vault.secrets') IS NULL THEN
    RAISE EXCEPTION 'Chybí Supabase Vault.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'ios_push_dispatch_secret') THEN
    RAISE EXCEPTION 'Ve Vault chybí tajemství ios_push_dispatch_secret (plánovač iOS oznámení).';
  END IF;
END
$$;

CREATE SCHEMA IF NOT EXISTS cleaning_private;
REVOKE ALL ON SCHEMA cleaning_private FROM PUBLIC, anon, authenticated;

-- Pevná adresa a tajemství jen z Vault; prohlížeč funkci volat nemůže.
CREATE OR REPLACE FUNCTION cleaning_private.auto_finish_tick()
RETURNS bigint
LANGUAGE sql
SET search_path = ''
AS $$
  SELECT net.http_get(
    url := 'https://www.operatingroom.eu/api/rooms/cleaning-auto-finish',
    headers := jsonb_build_object(
      'Authorization',
      'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'ios_push_dispatch_secret')
    ),
    timeout_milliseconds := 55000
  );
$$;

REVOKE ALL ON FUNCTION cleaning_private.auto_finish_tick() FROM PUBLIC, anon, authenticated, service_role;

-- Stejný název úlohy znovu = aktualizace, ne druhá úloha.
SELECT cron.schedule(
  'medrox-cleaning-auto-finish',
  '* * * * *',
  'select cleaning_private.auto_finish_tick();'
);

COMMIT;
