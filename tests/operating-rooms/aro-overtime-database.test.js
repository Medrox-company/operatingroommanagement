import { LocalizedFunction } from '../helpers/localized-function.js';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import ts from 'typescript';
const PG_BIN = process.env.HISTORY_TEST_PG_BIN || '/opt/homebrew/bin';
const available = ['initdb', 'pg_ctl', 'psql'].every(name => existsSync(join(PG_BIN, name)));
const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const quote = value => `'${String(value).replaceAll("'", "''")}'`;
function load(path, imports = {}) {
  const output = ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {}; new LocalizedFunction('require','exports',output)(name => imports[name], exports); return exports;
}
const types = load('types.ts');
const { evaluateAroOvertime } = load('lib/aro-overtime.ts', { '../types': types });
const schedule = Object.fromEntries(Object.keys(types.DEFAULT_WEEKLY_SCHEDULE).map(day => [day, { enabled: true, startHour: 7, startMinute: 0, endHour: 15, endMinute: 30 }]));
const migration = read('supabase/migrations/20261107202209_guard_aro_overtime_realtime_feedback.sql');

test('ARO guard suppresses feedback in isolated PostgreSQL and preserves clinical updates', { skip: !available, timeout: 90_000 }, async t => {
  // Isolated disposable socket-only cluster, no application credentials/data.
  const directory = mkdtempSync(join(tmpdir(), 'orm-aro-postgres-'));
  const cluster = join(directory, 'cluster');
  // Bez platného LC_ALL se PostgreSQL na macOS nespustí (postmaster became multithreaded).
  const run = (name, args, options = {}) => spawnSync(join(PG_BIN,name), args, { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' }, ...options });
  const sharedLocalServer = process.env.ARO_TEST_LOCAL_SERVER === '1';
  const suffix = `${process.pid}_${Date.now()}`;
  const database = `orm_aro_guard_${suffix}`;
  const authRole = `orm_aro_auth_${suffix}`;
  const anonRole = `orm_aro_anon_${suffix}`;
  const adminConnection = ['-h','/tmp','-p','5432','-U',userInfo().username,'-d','postgres','-X','-q','-t','-A','-w','-v','ON_ERROR_STOP=1'];
  const connection = sharedLocalServer
    ? adminConnection.map((value,index) => adminConnection[index-1]==='-d' ? database : value)
    : ['-h',directory,'-p','55589','-U','aro_test_owner','-d','postgres','-X','-q','-t','-A','-v','ON_ERROR_STOP=1'];
  // Roles are cluster-wide. A shared local server gets unique disposable role
  // names rather than touching any existing application's anon/authenticated.
  const mapRoles = sql => sharedLocalServer ? sql.replace(/\bauthenticated\b/g,authRole).replace(/\banon\b/g,anonRole) : sql;
  const query = sql => { const result = run('psql', connection, { input: mapRoles(sql) }); assert.equal(result.status, 0, result.stderr); return result.stdout.trim(); };
  let started = false;
  let databaseCreated = false;
  try {
    if (sharedLocalServer) {
      const create = run('psql',adminConnection,{input:`CREATE DATABASE ${database}`}); assert.equal(create.status,0,create.stderr); databaseCreated=true;
    } else {
    const init = run('initdb', ['-D',cluster,'-U','aro_test_owner','--auth=trust','--no-locale']); assert.equal(init.status,0,init.stderr);
    const start = run('pg_ctl', ['-D',cluster,'-l',join(directory,'postgres.log'),'-o',`-k ${directory} -p 55589 -h ''`,'-w','start']); assert.equal(start.status,0,start.stderr); started = true;
    }
    query(`CREATE ROLE anon; CREATE ROLE authenticated;
      CREATE TABLE public.operating_rooms (
        id text PRIMARY KEY, hospital_id text NOT NULL, state_revision bigint NOT NULL DEFAULT 0,
        current_step_index integer DEFAULT 0, is_emergency boolean DEFAULT false,
        estimated_end_time timestamptz, weekly_schedule jsonb, aro_overtime_since timestamptz,
        operation_started_at timestamptz, phase_started_at timestamptz, updated_at timestamptz,
        is_paused boolean DEFAULT false, is_locked boolean DEFAULT false,
        patient_called_at timestamptz, patient_arrived_at timestamptz, notice_message text,
        doctor_id text, nurse_id text, status_history jsonb, completed_operations jsonb
      );
      CREATE TABLE public.test_after_events (room_id text, revision bigint, phase integer);
      CREATE FUNCTION public.bump_operating_room_state_revision() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN NEW.state_revision:=OLD.state_revision+1; NEW.updated_at:=clock_timestamp(); RETURN NEW; END; $$;
      CREATE TRIGGER operating_rooms_bump_state_revision BEFORE UPDATE ON public.operating_rooms
        FOR EACH ROW EXECUTE FUNCTION public.bump_operating_room_state_revision();
      CREATE FUNCTION public.test_after_capture() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN INSERT INTO public.test_after_events VALUES(NEW.id,NEW.state_revision,NEW.current_step_index); RETURN NEW; END; $$;
      CREATE TRIGGER test_after_capture AFTER UPDATE ON public.operating_rooms FOR EACH ROW EXECUTE FUNCTION public.test_after_capture();
      ALTER TABLE public.operating_rooms ENABLE ROW LEVEL SECURITY;
      CREATE POLICY tenant_select ON public.operating_rooms FOR SELECT TO authenticated USING (hospital_id=current_setting('request.hospital',true));
      CREATE POLICY tenant_update ON public.operating_rooms FOR UPDATE TO authenticated USING (hospital_id=current_setting('request.hospital',true)) WITH CHECK (hospital_id=current_setting('request.hospital',true));
      GRANT USAGE ON SCHEMA public TO authenticated;
      GRANT SELECT,UPDATE ON public.operating_rooms TO authenticated;
      GRANT INSERT ON public.test_after_events TO authenticated;
      INSERT INTO public.operating_rooms(id,hospital_id,current_step_index,estimated_end_time,weekly_schedule,operation_started_at,status_history,completed_operations)
        VALUES('room-a','a',2,'2026-11-06T20:00:00Z',${quote(JSON.stringify(schedule))}::jsonb,'2026-11-06T08:00:00Z','[{"clinical":"keep"}]','[{"archive":"keep"}]'),
        ('room-b','b',2,'2026-11-06T20:00:00Z',${quote(JSON.stringify(schedule))}::jsonb,'2026-11-06T08:00:00Z','[]','[]');`);
    query(migration);
    await t.test('trigger executes before revision and is invoker-only without new client privileges', () => {
      assert.equal(query("SELECT tgname FROM pg_trigger WHERE tgrelid='public.operating_rooms'::regclass AND NOT tgisinternal AND (tgtype & 2)=2 ORDER BY tgname LIMIT 1"),'operating_rooms_00_guard_aro_overtime');
      assert.equal(query("SELECT prosecdef FROM pg_proc WHERE oid='public.guard_aro_overtime_realtime_feedback()'::regprocedure"),'f');
      assert.equal(query("SELECT has_function_privilege('authenticated','public.guard_aro_overtime_realtime_feedback()','EXECUTE')"),'f');
    });
    await t.test('first activation uses database time; 400 opposite old-client writes cause no more row or AFTER events', () => {
      const before = query("SELECT clock_timestamp()::text");
      query("SET ROLE authenticated; SET request.hospital='a'; UPDATE public.operating_rooms SET aro_overtime_since='2099-01-01',updated_at=now() WHERE id='room-a' AND hospital_id='a'; RESET ROLE;");
      assert.equal(query(`SELECT (aro_overtime_since>=${quote(before)}::timestamptz AND aro_overtime_since<=clock_timestamp())::text FROM public.operating_rooms WHERE id='room-a'`),'true');
      const original = query("SELECT aro_overtime_since::text FROM public.operating_rooms WHERE id='room-a'");
      query(`DO $$ BEGIN FOR i IN 1..200 LOOP
        UPDATE public.operating_rooms SET aro_overtime_since=NULL,updated_at=clock_timestamp() WHERE id='room-a';
        UPDATE public.operating_rooms SET aro_overtime_since='2100-01-01',state_revision=999999,updated_at=clock_timestamp() WHERE id='room-a';
      END LOOP; END; $$;`);
      assert.equal(query("SELECT state_revision FROM public.operating_rooms WHERE id='room-a'"),'1');
      assert.equal(query("SELECT count(*) FROM public.test_after_events WHERE room_id='room-a'"),'1');
      assert.equal(query("SELECT aro_overtime_since::text FROM public.operating_rooms WHERE id='room-a'"),original);
    });
    await t.test('clinical phase, pause, lock, patient calls, team, notices and JSON histories remain writable and audited', () => {
      const clinicalUpdates = ["current_step_index=3", "is_paused=true", "is_locked=true", "patient_called_at=clock_timestamp()", "patient_arrived_at=clock_timestamp()", "doctor_id='doctor-a',nurse_id='nurse-a'", "notice_message='Message'", "status_history='[{\"new\":1}]'::jsonb", "completed_operations='[{\"newArchive\":1}]'::jsonb"];
      for (const update of clinicalUpdates) query(`UPDATE public.operating_rooms SET ${update},aro_overtime_since=aro_overtime_since WHERE id='room-a';`);
      assert.equal(query("SELECT state_revision FROM public.operating_rooms WHERE id='room-a'"),String(1+clinicalUpdates.length));
      assert.equal(query("SELECT count(*) FROM public.test_after_events WHERE room_id='room-a'"),String(1+clinicalUpdates.length));
      assert.equal(query("SELECT notice_message||':'||doctor_id||':'||nurse_id FROM public.operating_rooms WHERE id='room-a'"),'Message:doctor-a:nurse-a');
      assert.equal(query("SELECT status_history::text||':'||completed_operations::text FROM public.operating_rooms WHERE id='room-a'"), '[{"new": 1}]:[{"newArchive": 1}]');
    });
    await t.test('tenant restrictions and revision CAS remain effective', () => {
      const revision = query("SELECT state_revision FROM public.operating_rooms WHERE id='room-a'");
      query("UPDATE public.operating_rooms SET current_step_index=4 WHERE id='room-a'");
      assert.equal(query(`WITH changed AS (UPDATE public.operating_rooms SET aro_overtime_since=NULL WHERE id='room-a' AND hospital_id='a' AND state_revision=${revision} RETURNING id) SELECT count(*) FROM changed`),'0');
      assert.equal(query("SET ROLE authenticated; SET request.hospital='a'; WITH changed AS (UPDATE public.operating_rooms SET aro_overtime_since=now() WHERE id='room-b' RETURNING id) SELECT count(*) FROM changed; RESET ROLE"),'0');
      assert.equal(query("SELECT state_revision FROM public.operating_rooms WHERE id='room-b'"),'0');
    });
    await t.test('genuine exit clears once; old attempts cannot recreate the flag', () => {
      query("UPDATE public.operating_rooms SET estimated_end_time=NULL WHERE id='room-a'");
      const before = +query("SELECT state_revision FROM public.operating_rooms WHERE id='room-a'");
      query("UPDATE public.operating_rooms SET aro_overtime_since=now() WHERE id='room-a'");
      assert.equal(query("SELECT aro_overtime_since IS NULL FROM public.operating_rooms WHERE id='room-a'"),'t');
      for (let i=0;i<10;i++) query("UPDATE public.operating_rooms SET aro_overtime_since=now(),updated_at=now() WHERE id='room-a'");
      assert.equal(+query("SELECT state_revision FROM public.operating_rooms WHERE id='room-a'"),before+1);
    });
    await t.test('database result matches canonical TypeScript across summer, DST overnight, disabled, missing and malformed schedules', () => {
      const overnight = Object.fromEntries(Object.keys(schedule).map(day => [day, { enabled: true,startHour:20,startMinute:0,endHour:7,endMinute:0 }]));
      const cases = [
        { currentStepIndex:2,operationStartedAt:'2026-07-06T08:00:00Z',estimatedEndTime:'2026-07-06T14:00:00Z',weeklySchedule:schedule },
        { currentStepIndex:2,operationStartedAt:'2026-10-24T19:00:00Z',estimatedEndTime:'2026-10-25T07:00:00Z',weeklySchedule:overnight },
        { currentStepIndex:2,operationStartedAt:'2026-10-24T19:00:00Z',estimatedEndTime:'2026-10-25T05:59:00Z',weeklySchedule:overnight },
        { currentStepIndex:2,operationStartedAt:'2026-11-06T08:00:00Z',estimatedEndTime:'2026-11-06T14:30:00Z',weeklySchedule:schedule },
        { currentStepIndex:2,operationStartedAt:'2026-11-06T08:00:00Z',estimatedEndTime:'2026-11-06T20:00:00Z',weeklySchedule:null },
        { currentStepIndex:2,operationStartedAt:'2026-11-06T08:00:00Z',estimatedEndTime:'2026-11-06T20:00:00Z',weeklySchedule:{} },
        { currentStepIndex:2,operationStartedAt:'2026-11-06T08:00:00Z',estimatedEndTime:'2026-11-06T20:00:00Z',weeklySchedule:{...schedule,friday:{enabled:true,endHour:'oops'}} },
        { currentStepIndex:6,operationStartedAt:'2026-11-06T08:00:00Z',estimatedEndTime:'2026-11-06T20:00:00Z',weeklySchedule:schedule },
        { currentStepIndex:2,isEmergency:true,operationStartedAt:'2026-11-06T08:00:00Z',estimatedEndTime:'2026-11-06T20:00:00Z',weeklySchedule:schedule },
      ];
      for (const [index,room] of cases.entries()) {
        query(`INSERT INTO public.operating_rooms(id,hospital_id,current_step_index,is_emergency,estimated_end_time,weekly_schedule,operation_started_at) VALUES(${quote('case-'+index)},'a',${room.currentStepIndex},${Boolean(room.isEmergency)},${quote(room.estimatedEndTime)},${room.weeklySchedule===null?'NULL':quote(JSON.stringify(room.weeklySchedule))+'::jsonb'},${quote(room.operationStartedAt)});
          UPDATE public.operating_rooms SET aro_overtime_since=now() WHERE id=${quote('case-'+index)};`);
        assert.equal(query(`SELECT aro_overtime_since IS NOT NULL FROM public.operating_rooms WHERE id=${quote('case-'+index)}`),evaluateAroOvertime(room,new Date())?'t':'f',`Case ${index}`);
      }
    });
  } finally {
    if (started) run('pg_ctl',['-D',cluster,'-m','immediate','-w','stop']);
    if (databaseCreated) {
      const drop = run('psql',adminConnection,{input:`DROP DATABASE ${database} WITH (FORCE); DROP ROLE IF EXISTS ${authRole}; DROP ROLE IF EXISTS ${anonRole};`});
      assert.equal(drop.status,0,drop.stderr);
    }
    rmSync(directory,{recursive:true,force:true});
  }
});
