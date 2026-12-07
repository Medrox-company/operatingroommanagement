import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import ts from 'typescript';

const root = new URL('../../', import.meta.url);
const require = createRequire(import.meta.url);
const { NextRequest } = require('next/server');
const origin = 'https://operatingroom.example';
const tenantId = 'c0d0e0f0-04e7-437e-ad16-ea2a12ad435f';
const otherTenantId = 'a0b0c0d0-9092-45ef-b116-a86ca01e7704';
const appUserId = 'a8a913aa-4148-4cb8-9143-09b25d7dd892';
const objectId = 'e75ded79-8914-4643-bdf6-05559d3ff0b2';
const clientId = '3de7855e-2f53-4af9-ab78-93fb45f27000';
const clientSecret = 'test-client-secret';
const adfsIssuer = 'https://adfs.hospital.example/adfs';
const sessionSecret = 'synthetic-hospital-sso-test-secret-with-extra-bytes';
const hospitalId = 'hospital-a';
const otherHospitalId = 'hospital-b';
const ssoPath = '/api/auth/hospital-sso';
const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
const wrongSigningKey = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;

const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const hash = value => createHash('sha256').update(value).digest('base64url');

function providerFixture(t, provider) {
  const isEntra = provider === 'entra';
  const base = isEntra ? `https://login.microsoftonline.com/${tenantId}` : adfsIssuer;
  const issuer = isEntra ? `${base}/v2.0` : base;
  const authorize = isEntra ? `${base}/oauth2/v2.0/authorize` : `${base}/oauth2/authorize/`;
  const tokenUrl = isEntra ? `${base}/oauth2/v2.0/token` : `${base}/oauth2/token/`;
  const jwks = isEntra ? `${base}/discovery/v2.0/keys` : `${base}/discovery/keys`;
  const grants = new Map();
  const calls = [];
  const metadata = {
    issuer,
    authorization_endpoint: authorize,
    token_endpoint: tokenUrl,
    jwks_uri: jwks,
    response_types_supported: ['code'],
    response_modes_supported: ['query'],
    grant_types_supported: ['authorization_code'],
    subject_types_supported: ['pairwise', 'public'],
    id_token_signing_alg_values_supported: ['RS256'],
    token_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post'],
    code_challenge_methods_supported: ['S256'],
    scopes_supported: ['openid', 'profile', 'email'],
  };

  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    calls.push(url);
    if (new URL(url).pathname.includes('/.well-known/openid-configuration')) return Response.json(metadata);
    if (url === jwks) {
      return Response.json({ keys: [{ ...keys.publicKey.export({ format: 'jwk' }), alg: 'RS256', use: 'sig', kid: 'test-key' }] });
    }
    assert.equal(url, tokenUrl, 'the route must send tokens only to the fixture provider');
    const request = new Request(input, init);
    const form = new URLSearchParams(await request.text());
    const code = form.get('code');
    const grant = grants.get(code);
    const basic = 'Basic ' + Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    const clientMatches = request.headers.get('authorization') === basic
      || (form.get('client_id') === clientId && form.get('client_secret') === clientSecret);
    if (!clientMatches || form.get('grant_type') !== 'authorization_code'
      || !grant || grant.consumed || form.get('redirect_uri') !== grant.redirectUri
      || hash(form.get('code_verifier') ?? '') !== grant.challenge) {
      return Response.json({ error: 'invalid_grant' }, { status: 400 });
    }
    grant.consumed = true;

    const now = Math.floor(Date.now() / 1000);
    const payload = {
      iss: issuer,
      aud: clientId,
      sub: 'synthetic-subject',
      iat: now,
      exp: now + 600,
      nonce: grant.nonce,
      email: 'clinician@example.test',
      preferred_username: 'clinician@example.test',
      ...(isEntra ? { tid: tenantId, oid: objectId } : {}),
      ...grant.claims,
    };
    const signingInput = `${encode({ typ: 'JWT', alg: 'RS256', kid: 'test-key' })}.${encode(payload)}`;
    const signature = sign('RSA-SHA256', Buffer.from(signingInput), grant.signingKey).toString('base64url');
    return Response.json({
      token_type: 'Bearer',
      access_token: 'synthetic-access-token',
      expires_in: 600,
      id_token: `${signingInput}.${signature}`,
    });
  });

  return {
    calls,
    metadata,
    registerCode(authorizationUrl, { claims = {}, signingKey = keys.privateKey } = {}) {
      const { searchParams } = authorizationUrl;
      const code = `single-use-code-${grants.size + 1}`;
      assert.equal(searchParams.get('response_type'), 'code');
      assert.equal(searchParams.get('client_id'), clientId);
      assert.equal(searchParams.get('code_challenge_method'), 'S256');
      assert.match(searchParams.get('code_challenge'), /^[A-Za-z0-9_-]{43}$/);
      assert.ok(searchParams.get('state'));
      assert.ok(searchParams.get('nonce'));
      grants.set(code, {
        challenge: searchParams.get('code_challenge'),
        nonce: searchParams.get('nonce'),
        redirectUri: searchParams.get('redirect_uri'),
        claims,
        signingKey,
      });
      return code;
    },
  };
}

function fixtureDatabase({ user, member }) {
  const reads = [];
  const rows = {
    hospitals: [hospitalId, otherHospitalId].map(id => ({
      id, hospital_name: id, hospital_short_name: id,
    })),
    app_users: user ? [user] : [],
    hospital_user_memberships: member ? [{ hospital_id: hospitalId, user_id: appUserId }] : [],
  };
  return {
    reads,
    from(table) {
      const filters = {};
      function result() {
        reads.push([table, { ...filters }]);
        if (table === 'hospital_sso_settings') return { data: [], error: { code: 'PGRST205' } };
        const selected = rows[table].filter(row => Object.entries(filters).every(([key, value]) => row[key] === value));
        return { data: selected, error: null };
      }
      const query = {
        select: () => query,
        eq: (key, value) => { filters[key] = value; return query; },
        order: async () => result(),
        then: (resolve, reject) => Promise.resolve().then(result).then(resolve, reject),
        maybeSingle: async () => {
          const { data, error } = result();
          return { data: data[0] ?? null, error };
        },
      };
      return query;
    },
  };
}

function loadAppModules({ env, db }) {
  const cache = new Map();
  function load(path) {
    const url = new URL(path, root);
    if (url.href === new URL('lib/supabase-server.ts', root).href) {
      return { getSupabaseAdmin: () => db, isSupabaseAdminConfigured: () => true };
    }
    if (cache.has(url.href)) return cache.get(url.href);
    const source = readFileSync(url, 'utf8');
    const compiled = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
      },
    }).outputText;
    const exports = {};
    cache.set(url.href, exports);
    new Function('require', 'exports', 'process', compiled)(name => {
      if (name === 'server-only') return {};
      if (name.startsWith('@/')) return load(`${name.slice(2)}.ts`);
      if (name.startsWith('.')) return load(new URL(`${name}.ts`, url));
      return require(name);
    }, exports, { ...process, env });
    return exports;
  }
  return load;
}

function harness(t, {
  provider = 'entra',
  connections,
  configureSecondHospital = false,
  member = true,
  account = {},
  applicationSessionSecret = sessionSecret,
  configKey,
} = {}) {
  const connection = {
    hospitalId,
    provider,
    clientId,
    clientSecret,
    ...(provider === 'entra' ? { tenantId } : { issuer: adfsIssuer }),
    accounts: { [provider === 'entra' ? objectId : 'synthetic-subject']: appUserId },
  };
  const db = fixtureDatabase({
    member,
    user: account && { id: appUserId, email: 'clinician@example.test', name: 'Test Clinician', role: 'cos', is_active: true, ...account },
  });
  const identityProvider = providerFixture(t, provider);
  const defaultConnections = [connection];
  if (configureSecondHospital) {
    defaultConnections.push({ ...connection, hospitalId: otherHospitalId });
  }
  const load = loadAppModules({
    db,
    env: {
      NODE_ENV: 'production',
      HOSPITAL_SSO_ORIGIN: origin,
      HOSPITAL_SSO_CONNECTIONS: JSON.stringify(connections ?? defaultConnections),
      HOSPITAL_SSO_CONFIG_KEY: configKey,
      SESSION_SECRET: applicationSessionSecret,
    },
  });

  async function get(path, query, cookie) {
    const url = new URL(`${ssoPath}/${path}`, origin);
    url.search = new URLSearchParams(query);
    const route = load(`app${ssoPath}/${path}/route.ts`);
    return route.GET(new NextRequest(url, { headers: cookie ? { cookie } : undefined }));
  }
  async function post(path, body) {
    const route = load(`app${ssoPath}/${path}/route.ts`);
    return route.POST(new NextRequest(origin + ssoPath + '/' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', origin },
      body: JSON.stringify(body),
    }));
  }
  async function startWeb(requestedHospital = hospitalId) {
    const response = await get('start', { hospitalId: requestedHospital });
    const authorizationUrl = redirect(response);
    assert.equal(authorizationUrl.searchParams.get('redirect_uri'), origin + ssoPath + '/callback');
    const cookie = response.cookies.getAll().map(({ name, value }) => `${name}=${value}`).join('; ');
    assert.ok(cookie.length > 0);
    return { authorizationUrl, cookie, state: authorizationUrl.searchParams.get('state') };
  }

  return {
    load, get, post, startWeb, db, identityProvider,
    readSession: response => load('lib/auth/session.ts').verifySession(response.cookies.get('or_session')?.value),
  };
}

function redirect(response) {
  assert.ok(response.status >= 300 && response.status < 400);
  const location = response.headers.get('location');
  assert.ok(location);
  return new URL(location, origin);
}

const assertNoSession = response => {
  assert.equal(response.cookies.get('or_session')?.value ?? '', '');
  assert.equal(response.cookies.get('or_hospital')?.value ?? '', '');
};

function assertHospitalSession(app, response) {
  const cookie = response.cookies.get('or_session');
  assert.equal(cookie.httpOnly, true);
  assert.equal(cookie.secure, true);
  assert.equal(response.cookies.get('or_hospital')?.value, hospitalId);
  const { sub, email, role, hospitalId: verifiedHospital, exp } = app.readSession(response);
  assert.deepEqual({ sub, email, role, verifiedHospital },
    { sub: appUserId, email: 'clinician@example.test', role: 'cos', verifiedHospital: hospitalId });
  assert.ok(exp <= Date.now() + 600_000, 'the application session should not outlive the ID token');
}

test('only configured hospitals advertise SSO and public responses contain no provider credentials', async t => {
  const app = harness(t);
  const response = await app.load('app/api/hospitals/route.ts').GET();
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.hospitals.find(hospital => hospital.id === hospitalId).hospital_sso_enabled, true);
  assert.notEqual(payload.hospitals.find(hospital => hospital.id === otherHospitalId).hospital_sso_enabled, true);
  for (const secret of [clientSecret, tenantId, appUserId, objectId]) {
    assert.ok(!JSON.stringify(payload).includes(secret));
  }
});

for (const provider of ['entra', 'adfs']) {
  test(`${provider} exchanges OIDC authorization code and grants only the role of the local member`, async t => {
    const app = harness(t, { provider });
    const flow = await app.startWeb();
    assert.equal(flow.authorizationUrl.origin, new URL(app.identityProvider.metadata.issuer).origin);
    const code = app.identityProvider.registerCode(flow.authorizationUrl, { claims: { roles: ['superadmin'] } });
    const response = await app.get('callback', { code, state: flow.state }, flow.cookie);
    assert.deepEqual([redirect(response).origin, redirect(response).pathname, redirect(response).search], [origin, '/', '']);
    assertHospitalSession(app, response);
    assert.ok(app.db.reads.some(([table, filters]) => table === 'hospital_user_memberships'
      && filters.user_id === appUserId && filters.hospital_id === hospitalId));
  });
}

test('a dedicated SSO key protects web transactions with an existing short application session key', async t => {
  const applicationSessionSecret = 'existing-short-test-key';
  const app = harness(t, { applicationSessionSecret, configKey: '8A'.repeat(32) });
  const flow = await app.startWeb();
  const code = app.identityProvider.registerCode(flow.authorizationUrl);
  const success = await app.get('callback', { code, state: flow.state }, flow.cookie);
  assertHospitalSession(app, success);

  const unconfigured = harness(t, { applicationSessionSecret, configKey: 'invalid' });
  const response = await unconfigured.get('start', { hospitalId });
  assert.equal(redirect(response).searchParams.get('hospitalSso'), 'failed');
  assertNoSession(response);
});

test('an unconfigured hospital cannot initiate authentication or pick an external redirect target', async t => {
  const app = harness(t);
  const response = await app.get('start', { hospitalId: otherHospitalId, next: 'https://example.test/other' });
  assert.equal(redirect(response).origin, origin);
  assert.equal(app.identityProvider.calls.length, 0);
  assertNoSession(response);
});

test('a configured second hospital still requires membership there', async t => {
  const app = harness(t, { configureSecondHospital: true });
  const flow = await app.startWeb(otherHospitalId);
  const code = app.identityProvider.registerCode(flow.authorizationUrl);
  const response = await app.get('callback', { code, state: flow.state, hospitalId }, flow.cookie);
  assertNoSession(response);
  assert.equal(redirect(response).searchParams.get('hospitalSso'), 'denied');
  assert.ok(app.db.reads.some(([table, filters]) => table === 'hospital_user_memberships'
    && filters.user_id === appUserId && filters.hospital_id === otherHospitalId));
});

test('web authentication rejects missing or mismatched state, missing cookie and repeated code', async t => {
  const app = harness(t);
  const flow = await app.startWeb();
  const code = app.identityProvider.registerCode(flow.authorizationUrl);
  const numberOfDiscoveryCalls = app.identityProvider.calls.length;
  for (const [query, cookie] of [
    [{ code }, flow.cookie],
    [{ code, state: 'unrelated-state' }, flow.cookie],
    [{ code, state: flow.state }, undefined],
    [{ state: flow.state }, flow.cookie],
  ]) {
    const result = await app.get('callback', query, cookie);
    assertNoSession(result);
    assert.equal(redirect(result).searchParams.get('hospitalSso'), 'failed');
  }
  assert.equal(app.identityProvider.calls.length, numberOfDiscoveryCalls);

  const successful = await app.get('callback', { code, state: flow.state }, flow.cookie);
  assertHospitalSession(app, successful);
  const clearedCookies = successful.cookies.getAll()
    .filter(({ name }) => name !== 'or_hospital' && name !== 'or_session');
  assert.ok(clearedCookies.length > 0 && clearedCookies.every(({ value }) => !value));
  const replay = await app.get('callback', { code, state: flow.state }, flow.cookie);
  assertNoSession(replay);
  assert.equal(redirect(replay).searchParams.get('hospitalSso'), 'failed');
});

test('valid OIDC proof does not grant access without the exact identity, an active account and local membership', async t => {
  for (const [name, options, claims] of [
    ['unmapped identity with a matching email', {}, { oid: 'dddddddd-4444-4444-8444-dddddddddddd' }],
    ['no active membership at the selected hospital', { member: false }, {}],
    ['missing account', { account: null }, {}],
    ['inactive account', { account: { is_active: false } }, {}],
    ['superadmin account', { account: { role: 'superadmin' } }, {}],
  ]) {
    await t.test(name, async subtest => {
      const app = harness(subtest, options);
      const flow = await app.startWeb();
      const code = app.identityProvider.registerCode(flow.authorizationUrl, { claims });
      const result = await app.get('callback', { code, state: flow.state }, flow.cookie);
      assertNoSession(result);
      assert.equal(redirect(result).searchParams.get('hospitalSso'), 'denied');
    });
  }
});

test('wrong Entra tenant, nonce, issuer, audience, expiry or signature never reaches the account lookup', async t => {
  const app = harness(t);
  for (const [name, values] of [
    ['wrong tenant', { claims: { tid: otherTenantId } }],
    ['wrong nonce', { claims: { nonce: 'unrelated-nonce' } }],
    ['wrong issuer', { claims: { iss: 'https://issuer.example' } }],
    ['wrong audience', { claims: { aud: 'wrong-audience' } }],
    ['expired token', { claims: { exp: Math.floor(Date.now() / 1000) - 300 } }],
    ['bad signature', { signingKey: wrongSigningKey }],
  ]) {
    await t.test(name, async () => {
      const flow = await app.startWeb();
      const code = app.identityProvider.registerCode(flow.authorizationUrl, values);
      app.db.reads.length = 0;
      const response = await app.get('callback', { code, state: flow.state }, flow.cookie);
      assertNoSession(response);
      assert.ok(!app.db.reads.some(([table]) => table === 'app_users'));
    });
  }
});

test('native authentication bridges only the code and state and installs the session during finish', async t => {
  const app = harness(t, { applicationSessionSecret: 'existing-short-test-key', configKey: '8a'.repeat(32) });
  const initial = await app.post('native/start', { hospitalId });
  assert.equal(initial.status, 200);
  const { authorizationUrl, state, transaction } = await initial.json();
  assertNoSession(initial);
  const providerUrl = new URL(authorizationUrl);
  assert.equal(providerUrl.searchParams.get('redirect_uri'), origin + ssoPath + '/native/callback');
  assert.equal(providerUrl.searchParams.get('state'), state);
  const code = app.identityProvider.registerCode(providerUrl);

  const callback = await app.get('native/callback', { code, state, redirect: 'https://example.test/other' });
  assertNoSession(callback);
  const deepLink = redirect(callback);
  assert.equal(`${deepLink.protocol}//${deepLink.host}${deepLink.pathname}`, 'com.operatingroom.app://auth/callback');
  assert.deepEqual(Object.fromEntries(deepLink.searchParams), { provider: 'hospital-sso', code, state });

  for (const invalid of [{ code, state }, { code, state: 'wrong-state', transaction }, { code, state, transaction: 'unrelated-transaction' }]) {
    const response = await app.post('native/finish', invalid);
    assert.ok(response.status >= 400);
    assertNoSession(response);
  }

  const success = await app.post('native/finish', { code, state, transaction, hospitalId: otherHospitalId });
  assert.equal(success.status, 200);
  assertHospitalSession(app, success);
  const replay = await app.post('native/finish', { code, state, transaction });
  assert.ok(replay.status >= 400);
  assertNoSession(replay);
});
