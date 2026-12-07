import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import ts from 'typescript';

const root = new URL('../../', import.meta.url);
const require = createRequire(import.meta.url);
const { NextRequest } = require('next/server');
const origin = 'https://operatingroom.example';
const adfsOrigin = 'https://identity.hospital.example';
const otherAdfsOrigin = 'https://identity.other-hospital.example';
const hospitalId = 'pilot-hospital';
const otherHospitalId = 'different-hospital';
const tenantId = '10000000-0000-4000-8000-000000000001';
const clientId = '10000000-0000-4000-8000-000000000002';
const externalId = '10000000-0000-4000-8000-000000000003';
const userId = '10000000-0000-4000-8000-000000000004';
const superadminId = '10000000-0000-4000-8000-000000000005';
const clientSecret = 'synthetic-only-provider-credential';
const sessionSecret = 'synthetic-only-application-session-secret';
const adminApi = '/api/admin/hospital-sso';
const sessionApi = '/api/auth/hospital-sso';

const publicKey = generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey.export({ format: 'jwk' });
const user = { id: userId, email: 'pilot@example.test', name: 'Pilot Clinician', role: 'cos', is_active: true };
const registration = { provider: 'entra', tenantId, clientId, issuer: '' };
const configDraft = (values = {}) => ({
  ...registration,
  enabled: true,
  accounts: [{ externalId, userId }],
  clientSecret,
  revision: null,
  ...values,
});
const legacyConnection = {
  ...registration, hospitalId, clientSecret, accounts: { [externalId]: userId },
};

function fixtureDatabase({ membershipHospital, appUser, unavailable }) {
  const rows = {
    hospitals: [hospitalId, otherHospitalId].map(id => ({
      id, hospital_name: id, hospital_short_name: id,
    })),
    app_users: appUser ? [{ ...appUser }] : [],
    hospital_user_memberships: membershipHospital ? [{ hospital_id: membershipHospital, user_id: userId }] : [],
    hospital_sso_settings: [],
  };
  const operations = [];

  function from(table) {
    const filters = [];
    let writing = null;
    let payload;
    const selectColumns = new Set();
    const query = {
      select(columns) {
        columns?.split(',').forEach(column => selectColumns.add(column.trim()));
        return query;
      },
      eq(key, value) {
        filters.push(row => row[key] === value);
        return query;
      },
      in(key, values) {
        filters.push(row => values.includes(row[key]));
        return query;
      },
      order() { return query; },
      insert(value) {
        writing = 'insert';
        payload = value;
        return query;
      },
      update(value) {
        writing = 'update';
        payload = value;
        return query;
      },
      async maybeSingle() {
        const { data, error } = execute();
        return { data: data?.[0] ?? null, error };
      },
      async single() {
        const { data, error } = execute();
        if (error) return { data: null, error };
        if (data.length !== 1) return { data: null, error: { code: 'PGRST116' } };
        return { data: data[0], error: null };
      },
      then(resolve, reject) {
        return Promise.resolve().then(execute).then(resolve, reject);
      },
    };

    function execute() {
      assert.ok(rows[table], `Unexpected database table: ${table}`);
      operations.push({ table, writing, selectColumns: [...selectColumns] });
      if (table === 'hospital_sso_settings' && unavailable) return { data: null, error: { code: 'PGRST205' } };
      const selected = rows[table].filter(row => filters.every(filter => filter(row)));
      if (writing === 'insert') {
        const entries = Array.isArray(payload) ? payload : [payload];
        if (entries.some(item => rows[table].some(row => row.hospital_id === item.hospital_id))) {
          return { data: null, error: { code: '23505' } };
        }
        rows[table].push(...structuredClone(entries));
        return { data: structuredClone(entries), error: null };
      }
      if (writing === 'update') {
        for (const row of selected) Object.assign(row, structuredClone(payload));
      }
      return { data: structuredClone(selected), error: null };
    }

    return query;
  }

  return { from, rows, operations };
}

function fixtureProvider(t, { wrongKeyHost = false } = {}) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    calls.push(url.href);
    const identityHost = url.origin === 'https://login.microsoftonline.com' || url.origin === adfsOrigin;
    assert.ok(identityHost, `Unexpected identity-service request to ${url.origin}`);
    const request = new Request(input, init);
    assert.equal(request.method, 'GET', 'testing metadata must not attempt a token exchange');
    assert.equal(request.headers.get('authorization'), null);
    assert.equal(request.headers.get('cookie'), null);
    if (url.pathname.endsWith('/.well-known/openid-configuration')) {
      const issuer = url.href.replace('/.well-known/openid-configuration', '');
      return Response.json({
        issuer,
        authorization_endpoint: `${issuer}/authorize`,
        token_endpoint: `${issuer}/token`,
        jwks_uri: wrongKeyHost ? 'https://unchanged.example/keys' : `${issuer}/keys`,
        response_types_supported: ['code'],
        response_modes_supported: ['query'],
        grant_types_supported: ['authorization_code'],
        subject_types_supported: ['public'],
        id_token_signing_alg_values_supported: ['RS256'],
        token_endpoint_auth_methods_supported: ['client_secret_post'],
        code_challenge_methods_supported: ['S256'],
      });
    }
    assert.match(url.pathname, /\/keys$/);
    return Response.json({ keys: [{ ...publicKey, alg: 'RS256', use: 'sig', kid: 'pilot-key' }] });
  });
  return calls;
}

function harness(t, {
  role = 'superadmin',
  appUser = user,
  membershipHospital = hospitalId,
  legacy = [],
  key = '8a'.repeat(32),
  applicationSessionSecret = sessionSecret,
  unavailable = false,
  wrongKeyHost = false,
} = {}) {
  const env = {
    NODE_ENV: 'production',
    HOSPITAL_SSO_ORIGIN: origin,
    HOSPITAL_SSO_CONFIG_KEY: key,
    HOSPITAL_SSO_ADFS_ORIGINS: `${adfsOrigin},${otherAdfsOrigin}`,
    HOSPITAL_SSO_CONNECTIONS: JSON.stringify(legacy),
    SESSION_SECRET: applicationSessionSecret,
  };
  const db = fixtureDatabase({ membershipHospital, appUser, unavailable });
  const providerCalls = fixtureProvider(t, { wrongKeyHost });
  const cache = new Map();
  function load(path) {
    const url = new URL(path, root);
    if (url.pathname.endsWith('/lib/supabase-server.ts')) {
      return { getSupabaseAdmin: () => db, isSupabaseAdminConfigured: () => true };
    }
    if (cache.has(url.href)) return cache.get(url.href);
    const source = readFileSync(url, 'utf8');
    const compiled = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText;
    const exports = {};
    cache.set(url.href, exports);
    new Function('require', 'exports', 'process', compiled)(name => {
      if (name === 'server-only') return {};
      if (name === 'next/headers') return {
        cookies: async () => ({ get: name => name === 'or_session' && session ? { value: session } : undefined }),
      };
      if (name.startsWith('@/')) return load(`${name.slice(2)}.ts`);
      if (name.startsWith('.')) return load(new URL(`${name}.ts`, url));
      return require(name);
    }, exports, { ...process, env });
    return exports;
  }

  const session = role && load('lib/auth/session.ts').signSession({
    sub: superadminId, email: 'superadmin@example.test', name: 'Test Admin', role, hospitalId,
  });

  function call(method, body, { hospital = hospitalId, requestOrigin = origin } = {}) {
    const url = new URL(adminApi, origin);
    url.searchParams.set('hospitalId', hospital);
    return load(`app${adminApi}/route.ts`)[method](new NextRequest(url, {
      method,
      headers: { 'Content-Type': 'application/json', origin: requestOrigin, host: url.host },
      body: body === undefined ? undefined : JSON.stringify(body),
    }));
  }
  function getLogin() {
    const url = new URL(`${sessionApi}/start`, origin);
    url.searchParams.set('hospitalId', hospitalId);
    return load(`app${sessionApi}/start/route.ts`).GET(new NextRequest(url));
  }
  function getCallback(state, cookie) {
    const url = new URL(`${sessionApi}/callback`, origin);
    url.search = new URLSearchParams({ code: 'synthetic-only-code', state });
    return load(`app${sessionApi}/callback/route.ts`).GET(new NextRequest(url, { headers: { cookie } }));
  }
  function listHospitals() {
    return load('app/api/hospitals/route.ts').GET();
  }
  return { call, getLogin, getCallback, listHospitals, db, providerCalls };
}

async function assertStatus(response, expected) {
  const body = await response.json();
  assert.equal(response.status, expected, JSON.stringify(body));
  return body;
}

test('settings require a superadministrator and validate the selected hospital', async t => {
  for (const [role, status] of [[null, 401], ['admin', 403], ['cos', 403]]) {
    const app = harness(t, { role });
    for (const method of ['GET', 'PUT', 'POST']) {
      const body = method === 'GET' ? undefined : configDraft();
      await assertStatus(await app.call(method, body), status);
    }
    assert.equal(app.db.operations.length, 0);
    assert.equal(app.providerCalls.length, 0);
  }
  const app = harness(t);
  await assertStatus(await app.call('GET', undefined, { hospital: 'does-not-exist' }), 404);
  for (const method of ['POST', 'PUT']) {
    await assertStatus(await app.call(method, configDraft(), { requestOrigin: 'https://different.example' }), 403);
  }
  assert.equal(app.db.rows.hospital_sso_settings.length, 0);
  assert.equal(app.providerCalls.length, 0);
});

test('superadministrator can save, reload, rotate and disable a facility connection without exposing the secret', async t => {
  const app = harness(t, { applicationSessionSecret: 'existing-short-test-key' });
  const initial = await assertStatus(await app.call('GET'), 200);
  assert.equal(initial.config.source, 'none');
  assert.equal(initial.config.hasSecret, false);
  assert.equal(initial.config.revision, null);
  assert.deepEqual(initial.callbackUrls, { web: origin + sessionApi + '/callback', native: origin + sessionApi + '/native/callback' });

  const saved = await assertStatus(await app.call('PUT', configDraft()), 200);
  assert.equal(saved.config.source, 'settings');
  assert.equal(saved.config.enabled, true);
  assert.equal(saved.config.hasSecret, true);
  assert.equal(saved.config.tenantId, tenantId);
  assert.deepEqual(saved.config.accounts, [{ externalId, userId }]);
  assert.ok(saved.config.revision);
  const [stored] = app.db.rows.hospital_sso_settings;
  assert.equal(stored.hospital_id, hospitalId);
  assert.equal(stored.updated_by, superadminId);
  assert.ok(stored.secret_ciphertext);
  assert.ok(!JSON.stringify(stored).includes(clientSecret));
  const firstCiphertext = stored.secret_ciphertext;

  const loaded = await assertStatus(await app.call('GET'), 200);
  assert.deepEqual(loaded, saved);
  const rotatedSecret = 'synthetic-only-new-secret';
  const rotated = await assertStatus(await app.call('PUT', configDraft({
    revision: saved.config.revision,
    clientSecret: rotatedSecret,
  })), 200);
  assert.notEqual(rotated.config.revision, saved.config.revision);
  assert.notEqual(app.db.rows.hospital_sso_settings[0].secret_ciphertext, firstCiphertext);

  const disabled = await assertStatus(await app.call('PUT', configDraft({
    enabled: false,
    clientSecret: undefined,
    revision: rotated.config.revision,
  })), 200);
  assert.equal(disabled.config.enabled, false);
  assert.equal(disabled.config.hasSecret, true);
  for (const payload of [saved, loaded, rotated, disabled]) {
    assert.ok(!JSON.stringify(payload).includes(clientSecret));
    assert.ok(!JSON.stringify(payload).includes(rotatedSecret));
    assert.ok(!JSON.stringify(payload).includes('secret_ciphertext'));
  }
  const otherFacility = await assertStatus(await app.call('GET', undefined, { hospital: otherHospitalId }), 200);
  assert.equal(otherFacility.config.source, 'none');
});

test('legacy environment connection is masked, can be overridden and does not reappear after disabling', async t => {
  const app = harness(t, { legacy: [legacyConnection] });
  const initial = await assertStatus(await app.call('GET'), 200);
  assert.equal(initial.config.source, 'environment');
  assert.equal(initial.config.hasSecret, true);
  assert.ok(!JSON.stringify(initial).includes(clientSecret));

  const enabled = await assertStatus(await app.call('PUT', configDraft({ clientSecret: undefined })), 200);
  assert.equal(enabled.config.source, 'settings');
  assert.equal((await assertStatus(await app.listHospitals(), 200)).hospitals
    .find(hospital => hospital.id === hospitalId).hospital_sso_enabled, true);
  const login = await app.getLogin();
  const authorization = new URL(login.headers.get('location'));
  assert.equal(authorization.host, 'login.microsoftonline.com');

  await assertStatus(await app.call('PUT', configDraft({
    revision: enabled.config.revision, enabled: false, clientSecret: undefined,
  })), 200);
  const hospitals = await assertStatus(await app.listHospitals(), 200);
  assert.notEqual(hospitals.hospitals.find(hospital => hospital.id === hospitalId).hospital_sso_enabled, true);
  assert.ok(!JSON.stringify(hospitals).includes(clientSecret));
  const closed = await app.getLogin();
  assert.equal(new URL(closed.headers.get('location')).origin, origin);
  const stateCookie = login.cookies.getAll().map(({ name, value }) => `${name}=${value}`).join('; ');
  assert.ok(stateCookie);
  const callback = await app.getCallback(authorization.searchParams.get('state'), stateCookie);
  assert.ok(!callback.cookies.get('or_session')?.value);
  assert.equal(new URL(callback.headers.get('location')).origin, origin);
});

test('concurrent stale edits cannot overwrite an accepted settings change', async t => {
  const app = harness(t);
  const responses = await Promise.all([
    app.call('PUT', configDraft()),
    app.call('PUT', configDraft({ clientSecret: 'synthetic-concurrent-secret' })),
  ]);
  assert.deepEqual(responses.map(response => response.status).sort(), [200, 409]);
  const saved = await responses.find(response => response.ok).json();
  const update = await assertStatus(await app.call('PUT', configDraft({
    revision: saved.config.revision, enabled: false, clientSecret: undefined,
  })), 200);
  await assertStatus(await app.call('PUT', configDraft({ revision: saved.config.revision })), 409);
  assert.deepEqual(await assertStatus(await app.call('GET'), 200), update);
});

test('a different Entra app in the same tenant keeps its assignments and requires a new client secret', async t => {
  const app = harness(t);
  const saved = await assertStatus(await app.call('PUT', configDraft()), 200);
  const changeRegistration = {
    revision: saved.config.revision,
    clientId: '20000000-0000-4000-8000-000000000001',
    clientSecret: undefined,
  };
  const rejected = await app.call('PUT', configDraft(changeRegistration));
  assert.ok([400, 422].includes(rejected.status), await rejected.text());
  assert.deepEqual(await assertStatus(await app.call('GET'), 200), saved);

  const updated = await assertStatus(await app.call('PUT', configDraft({
    ...changeRegistration, clientSecret: 'synthetic-new-app-secret',
  })), 200);
  assert.equal(updated.config.clientId, changeRegistration.clientId);
  assert.deepEqual(updated.config.accounts, [{ externalId, userId }]);
});

test('a different identity realm requires new account assignments', async t => {
  const adfs = { provider: 'adfs', tenantId: '', issuer: `${adfsOrigin}/adfs`, clientId };
  const newExternalId = '20000000-0000-4000-8000-000000000003';
  for (const [label, before, change] of [
    ['Entra tenant', registration, { tenantId: '20000000-0000-4000-8000-000000000002' }],
    ['identity provider', registration, adfs],
    ['AD FS issuer', adfs, { issuer: `${otherAdfsOrigin}/adfs` }],
    ['AD FS application', adfs, { clientId: 'other-registered-application' }],
  ]) {
    await t.test(label, async subtest => {
      const app = harness(subtest);
      const saved = await assertStatus(await app.call('PUT', configDraft(before)), 200);
      const switched = configDraft({
        ...before, ...change, revision: saved.config.revision, clientSecret: 'synthetic-new-realm-secret',
      });
      const rejected = await app.call('PUT', switched);
      assert.equal(rejected.status, 400, await rejected.text());
      assert.deepEqual(await assertStatus(await app.call('GET'), 200), saved);

      const accounts = [{ externalId: newExternalId, userId }];
      const updated = await assertStatus(await app.call('PUT', { ...switched, accounts }), 200);
      assert.deepEqual(updated.config.accounts, accounts);
    });
  }
});

test('assignments require active, named, non-superadmin accounts at the selected facility', async t => {
  for (const [label, options] of [
    ['another facility', { membershipHospital: otherHospitalId }],
    ['inactive account', { appUser: { ...user, is_active: false } }],
    ['superadmin account', { appUser: { ...user, role: 'superadmin' } }],
    ['shared login', { appUser: { ...user, email: 'cos@nemocnice.cz' } }],
  ]) {
    await t.test(label, async subtest => {
      const app = harness(subtest, options);
      const rejected = await app.call('PUT', configDraft());
      assert.ok([400, 403, 422].includes(rejected.status), await rejected.text());
      assert.equal(app.db.rows.hospital_sso_settings.length, 0);
    });
  }
});

test('ambiguous assignments cannot bind two external identities to the same named account', async t => {
  const app = harness(t);
  const rejected = await app.call('PUT', configDraft({ accounts: [
    { externalId, userId },
    { externalId: '20000000-0000-4000-8000-000000000003', userId },
  ] }));
  assert.ok([400, 422].includes(rejected.status), await rejected.text());
  assert.equal(app.db.rows.hospital_sso_settings.length, 0);
});

test('connectivity test only reads approved OIDC metadata and signing keys', async t => {
  const app = harness(t);
  await assertStatus(await app.call('POST', registration), 200);
  assert.ok(app.providerCalls.some(url => url.endsWith('/.well-known/openid-configuration')));
  assert.ok(app.providerCalls.some(url => url.endsWith('/keys')));
  assert.equal(app.db.rows.hospital_sso_settings.length, 0);

  const approved = { provider: 'adfs', tenantId: '', issuer: `${adfsOrigin}/adfs`, clientId };
  await assertStatus(await app.call('POST', approved), 200);
  const callCount = app.providerCalls.length;
  const unapproved = { ...approved, issuer: 'https://unapproved.example/adfs' };
  for (const method of ['POST', 'PUT']) {
    const rejected = await app.call(method, method === 'POST' ? unapproved : configDraft(unapproved));
    assert.ok([400, 403, 422].includes(rejected.status), await rejected.text());
  }
  assert.equal(app.providerCalls.length, callCount);
  assert.equal(app.db.rows.hospital_sso_settings.length, 0);
});

test('a provider cannot point discovery to signing keys on an unapproved host', async t => {
  const app = harness(t, { wrongKeyHost: true });
  const rejected = await app.call('POST', registration);
  assert.ok(rejected.status >= 400, await rejected.text());
  assert.equal(app.providerCalls.length, 1);
});

test('admin settings fail closed when secure storage is unavailable', async t => {
  for (const options of [{ key: '' }, { unavailable: true }]) {
    const app = harness(t, options);
    await assertStatus(await app.call('GET'), 503);
    await assertStatus(await app.call('PUT', configDraft()), 503);
    assert.equal(app.db.rows.hospital_sso_settings.length, 0);
  }
});
