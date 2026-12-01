import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
const PG_BIN = process.env.HISTORY_TEST_PG_BIN || '/opt/homebrew/bin';
const available = ['initdb','pg_ctl','psql'].every(name => existsSync(join(PG_BIN,name)));
const migration = readFileSync(new URL('../../supabase/migrations/20261107210115_room_live_state_projection.sql',import.meta.url),'utf8');

test('slim room stream preserves tenant isolation and every source clinical update in isolated PostgreSQL', {skip:!available,timeout:90_000}, async t => {
  const directory=mkdtempSync(join(tmpdir(),'orm-live-postgres-'));
  const cluster=join(directory,'cluster');
  const shared=process.env.ROOM_LIVE_TEST_LOCAL_SERVER==='1';
  const suffix=`${process.pid}_${Date.now()}`;
  const database=`orm_live_${suffix}`;
  const roles={anon:`orm_live_anon_${suffix}`,authenticated:`orm_live_auth_${suffix}`,service_role:`orm_live_svc_${suffix}`};
  // Bez platného LC_ALL se PostgreSQL na macOS nespustí (postmaster became multithreaded).
  const run=(name,args,options={})=>spawnSync(join(PG_BIN,name),args,{encoding:'utf8',env: { ...process.env, LC_ALL: 'C' }, ...options});
  const admin=['-h','/tmp','-p','5432','-U',userInfo().username,'-d','postgres','-X','-q','-t','-A','-w','-v','ON_ERROR_STOP=1'];
  const connection=shared?admin.map((value,index)=>admin[index-1]==='-d'?database:value):['-h',directory,'-p','55590','-U','live_test_owner','-d','postgres','-X','-q','-t','-A','-v','ON_ERROR_STOP=1'];
  const mapRoles=sql=>shared?sql.replace(/\b(anon|authenticated|service_role)\b/g,key=>roles[key]):sql;
  const query=(sql,expectedError)=>{const result=run('psql',connection,{input:mapRoles(sql)});if(expectedError){assert.notEqual(result.status,0);assert.match(result.stderr,expectedError);return '';}assert.equal(result.status,0,result.stderr);return result.stdout.trim();};
  let started=false,created=false;
  try {
    if(shared){const result=run('psql',admin,{input:`CREATE DATABASE ${database}`});assert.equal(result.status,0,result.stderr);created=true;}
    else {let result=run('initdb',['-D',cluster,'-U','live_test_owner','--auth=trust','--no-locale']);assert.equal(result.status,0,result.stderr);result=run('pg_ctl',['-D',cluster,'-l',join(directory,'postgres.log'),'-o',`-k ${directory} -p 55590 -h ''`,'-w','start']);assert.equal(result.status,0,result.stderr);started=true;}
    query(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
      CREATE SCHEMA auth; CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT current_setting('request.jwt.claims',true)::jsonb $$;
      GRANT USAGE ON SCHEMA auth TO authenticated;
      CREATE TABLE public.operating_rooms(id text PRIMARY KEY,hospital_id text NOT NULL,state_revision bigint NOT NULL DEFAULT 0,
        name text,doctor_id text,current_step_index integer,status_history jsonb,completed_operations jsonb,updated_at timestamptz);
      ALTER TABLE public.operating_rooms ENABLE ROW LEVEL SECURITY;
      CREATE POLICY source_tenant_select ON public.operating_rooms FOR SELECT TO authenticated USING (hospital_id=(SELECT auth.jwt()->>'hospital_id'));
      CREATE POLICY source_tenant_update ON public.operating_rooms FOR UPDATE TO authenticated USING (hospital_id=(SELECT auth.jwt()->>'hospital_id')) WITH CHECK (hospital_id=(SELECT auth.jwt()->>'hospital_id'));
      GRANT SELECT,UPDATE ON public.operating_rooms TO authenticated;
      CREATE FUNCTION public.bump_operating_room_state_revision() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.state_revision:=OLD.state_revision+1;NEW.updated_at:=clock_timestamp();RETURN NEW;END;$$;
      CREATE TRIGGER operating_rooms_bump_state_revision BEFORE UPDATE ON public.operating_rooms FOR EACH ROW EXECUTE FUNCTION public.bump_operating_room_state_revision();
      INSERT INTO public.operating_rooms VALUES('a','hospital-a',4,'Room A',NULL,1,'[{"stepIndex":1}]',jsonb_build_array(jsonb_build_object('largeArchive',repeat('x',50000))),now()),
        ('b','hospital-b',9,'Room B',NULL,2,'[{"stepIndex":2}]','[]',now());
      CREATE PUBLICATION supabase_realtime FOR TABLE public.operating_rooms;
    `);
    query(migration);
    await t.test('backfill retains live phases while excluding the archive and original source publication remains',()=>{
      assert.equal(query('SELECT count(*) FROM public.operating_room_live_state'),'2');
      assert.equal(query("SELECT live_state ? 'completed_operations' FROM public.operating_room_live_state WHERE id='a'"),'f');
      assert.equal(query("SELECT live_state->'status_history' FROM public.operating_room_live_state WHERE id='a'"),'[{"stepIndex": 1}]');
      assert.equal(query("SELECT (SELECT octet_length(live_state::text) FROM public.operating_room_live_state WHERE id='a') < (SELECT octet_length(to_jsonb(r)::text)/50 FROM public.operating_rooms r WHERE id='a')"),'t');
      assert.equal(query("SELECT archive_changed FROM public.operating_room_live_state WHERE id='a'"),'f');
      assert.equal(query("SELECT count(*) FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename IN ('operating_rooms','operating_room_live_state')"),'2');
      assert.equal(query("SELECT relreplident FROM pg_class WHERE oid='public.operating_room_live_state'::regclass"),'f');
    });
    await t.test('RLS delivers only the authorized hospital and anonymous clients have no access',()=>{
      assert.equal(query(`SET ROLE authenticated;SET request.jwt.claims='{"hospital_id":"hospital-a"}';SELECT id FROM public.operating_room_live_state;RESET ROLE`),'a');
      assert.equal(query(`SET ROLE authenticated;SET request.jwt.claims='{"hospital_id":"hospital-b"}';SELECT id FROM public.operating_room_live_state;RESET ROLE`),'b');
      assert.equal(query(`SET ROLE authenticated;SET request.jwt.claims='{}';SELECT count(*) FROM public.operating_room_live_state;RESET ROLE`),'0');
      query('SET ROLE anon;SELECT * FROM public.operating_room_live_state',/permission denied/);
      query("SET ROLE authenticated;UPDATE public.operating_room_live_state SET live_state='{}' WHERE id='a'",/permission denied/);
      query("SET ROLE authenticated;INSERT INTO public.operating_room_live_state VALUES('fake','hospital-a',0,'{}',false)",/permission denied/);
      query("SET ROLE authenticated;DELETE FROM public.operating_room_live_state WHERE id='a'",/permission denied/);
      assert.equal(query("SELECT has_function_privilege('authenticated','room_live_internal.sync_room_live_state()','EXECUTE')"),'f');
    });
    await t.test('source clinical changes synchronize revision and active history exactly without copying archives',()=>{
      query(`SET ROLE authenticated;SET request.jwt.claims='{"hospital_id":"hospital-a"}';UPDATE public.operating_rooms SET current_step_index=3,doctor_id='doctor',status_history='[{"stepIndex":3}]' WHERE id='a';RESET ROLE`);
      assert.equal(query("SELECT state_revision||':'||(live_state->>'current_step_index')||':'||(live_state->>'doctor_id')||':'||archive_changed::text FROM public.operating_room_live_state WHERE id='a'"),'5:3:doctor:false');
      assert.equal(query("SELECT live_state->'status_history' FROM public.operating_room_live_state WHERE id='a'"),'[{"stepIndex": 3}]');
      assert.equal(query("SELECT state_revision FROM public.operating_room_live_state WHERE id='b'"),'9');
      assert.equal(query("SELECT jsonb_array_length(completed_operations) FROM public.operating_rooms WHERE id='a'"),'1');
    });
    await t.test('archive changes emit an explicit invalidation marker; next clinical update clears marker',()=>{
      query("UPDATE public.operating_rooms SET completed_operations=completed_operations||'[\"new-cycle\"]'::jsonb WHERE id='a'");
      assert.equal(query("SELECT state_revision||':'||archive_changed::text||':'||(live_state ? 'completed_operations')::text FROM public.operating_room_live_state WHERE id='a'"),'6:true:false');
      query("UPDATE public.operating_rooms SET current_step_index=4 WHERE id='a'");
      assert.equal(query("SELECT state_revision||':'||archive_changed::text FROM public.operating_room_live_state WHERE id='a'"),'7:false');
    });
    await t.test('new rooms project automatically and source deletes cascade without touching another hospital',()=>{
      query("INSERT INTO public.operating_rooms(id,hospital_id,name,current_step_index) VALUES('new','hospital-a','New room',0)");
      assert.equal(query("SELECT archive_changed FROM public.operating_room_live_state WHERE id='new'"),'t');
      query("DELETE FROM public.operating_rooms WHERE id='new'");
      assert.equal(query("SELECT count(*) FROM public.operating_room_live_state WHERE id='new'"),'0');
      assert.equal(query("SELECT count(*) FROM public.operating_room_live_state WHERE id='b'"),'1');
    });
  } finally {
    if(started)run('pg_ctl',['-D',cluster,'-m','immediate','-w','stop']);
    if(created){const drop=run('psql',admin,{input:`DROP DATABASE ${database} WITH (FORCE);DROP ROLE IF EXISTS ${roles.authenticated};DROP ROLE IF EXISTS ${roles.anon};DROP ROLE IF EXISTS ${roles.service_role};`});assert.equal(drop.status,0,drop.stderr);}
    rmSync(directory,{recursive:true,force:true});
  }
});
