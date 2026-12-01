import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { userInfo } from 'node:os';
import { spawnSync } from 'node:child_process';

/** Optional local-only fallback when macOS has exhausted SysV IPC slots.
 * No URLs/.env/application credentials. Each test owns a fresh database and
 * unique disposable roles on the local Unix socket, then removes only those.
 * Original isolated-cluster tests remain the default.
 */
export function localPostgresTestDatabase(pgBin, label) {
  if (process.env.ORM_TEST_LOCAL_SERVER !== '1') return null;
  const suffix = `${process.pid}_${randomBytes(6).toString('hex')}`;
  const database = `orm_test_${label}_${suffix}`;
  const roles = { anon: `orm_anon_${suffix}`, authenticated: `orm_auth_${suffix}`, service_role: `orm_service_${suffix}` };
  const admin = ['-h','/tmp','-p','5432','-U',userInfo().username,'-d','postgres','-X','-q','-t','-A','-w','-v','ON_ERROR_STOP=1','-v','VERBOSITY=verbose'];
  const run = sql => spawnSync(join(pgBin,'psql'),admin,{input:sql,encoding:'utf8',env:{...process.env,PGCONNECT_TIMEOUT:'5'}});
  const created = run(`CREATE DATABASE ${database}`);
  assert.equal(created.status,0,created.stderr);
  return {
    connection: admin.map((value,index) => admin[index-1] === '-d' ? database : value),
    sql: sql => sql.replace(/\b(anon|authenticated|service_role)\b/g,key=>roles[key]),
    close() {
      const dropped = run(`DROP DATABASE ${database} WITH (FORCE); DROP ROLE IF EXISTS ${roles.authenticated}; DROP ROLE IF EXISTS ${roles.anon}; DROP ROLE IF EXISTS ${roles.service_role};`);
      assert.equal(dropped.status,0,dropped.stderr);
    },
  };
}
