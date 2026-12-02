-- Operator-only. Execute AFTER deploying the push API and configuring its server secrets.
-- psql -X -v ON_ERROR_STOP=1 -f supabase/operations/enable_ios_push_scheduler.sql
-- Connection via standard PG* environment; PUSH_DISPATCH_SECRET must match the server.
-- This file contains no key. Never paste the .p8 into SQL or the browser.
\set ON_ERROR_STOP on
\getenv push_secret PUSH_DISPATCH_SECRET
\if :{?push_secret}
select length(:'push_secret') >= 32 as valid_push_secret \gset
\else
\echo 'PUSH_DISPATCH_SECRET is missing'
\quit 1
\endif
\if :valid_push_secret
begin;
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;
-- Supabase Vault is installed on the target project. Refuse to store plaintext in cron.
do $$ begin if to_regclass('vault.secrets') is null then raise exception 'Supabase Vault is required'; end if; end $$;
select exists(select 1 from vault.secrets where name='ios_push_dispatch_secret') as has_push_secret \gset
\if :has_push_secret
select vault.update_secret((select id from vault.secrets where name='ios_push_dispatch_secret'), :'push_secret');
\else
select vault.create_secret(:'push_secret','ios_push_dispatch_secret','iOS push scheduler authorization');
\endif
create or replace function push_private.dispatch_tick() returns bigint language sql set search_path='' as $$
  select net.http_get(
    url := 'https://www.operatingroom.eu/api/notifications/push/dispatch',
    headers := jsonb_build_object('Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='ios_push_dispatch_secret')),
    timeout_milliseconds := 55000
  );
$$;
revoke all on function push_private.dispatch_tick() from public,anon,authenticated,service_role;
select cron.schedule('medrox-ios-push-dispatch','* * * * *','select push_private.dispatch_tick();');
commit;
\else
\echo 'PUSH_DISPATCH_SECRET must contain at least 32 characters'
\quit 1
\endif
