import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const source = readFileSync(new URL('../../lib/auth/native-hospital-sso.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function loadNativeClient({ storage = new Map(), finishStatus = 200 } = {}) {
  const requests = [];
  const events = [];
  const browserCalls = [];
  const window = {
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: key => storage.delete(key),
    },
    dispatchEvent: event => events.push(event.type),
  };
  const fetch = async (url, options) => {
    requests.push({ url, options });
    if (url.endsWith('/start')) {
      return Response.json({
        authorizationUrl: 'https://identity.example/authorize',
        state: 'test-state',
        transaction: 'opaque-transaction',
      });
    }
    return Response.json({ success: finishStatus === 200 }, { status: finishStatus });
  };
  const dependencies = {
    '@capacitor/core': { Capacitor: { isNativePlatform: () => true } },
    '@capacitor/browser': {
      Browser: {
        open: async ({ url }) => { browserCalls.push(['open', url]); },
        close: async () => { browserCalls.push(['close']); },
      },
    },
  };
  const client = {};
  new Function('require', 'exports', 'window', 'fetch', compiled)(
    name => dependencies[name], client, window, fetch,
  );
  return { client, storage, requests, events, browserCalls };
}

const callbackBase = 'com.operatingroom.app://auth/callback?provider=hospital-sso';

test('native hospital sign-in survives a restart and exchanges only a matching callback once', async () => {
  const started = loadNativeClient();
  await started.client.startNativeHospitalSso('hospital-one');
  assert.deepEqual(started.browserCalls, [['open', 'https://identity.example/authorize']]);
  assert.deepEqual(JSON.parse(started.requests[0].options.body), { hospitalId: 'hospital-one' });

  const { client, events, requests, storage } = loadNativeClient({ storage: started.storage });
  assert.equal(client.captureNativeHospitalSsoCallback('com.operatingroom.app://auth/callback?code=google-code'), false);
  assert.equal(client.captureNativeHospitalSsoCallback(`${callbackBase}&state=wrong&code=foreign-code`), true);
  assert.equal(client.consumeNativeHospitalSsoCallback(), null);
  assert.deepEqual(events, []);

  const callbackUrl = `${callbackBase}&state=test-state&code=one-time-code&iss=https%3A%2F%2Fidentity.example`;
  assert.equal(client.captureNativeHospitalSsoCallback(callbackUrl), true);
  assert.deepEqual(events, [client.NATIVE_HOSPITAL_SSO_CALLBACK_EVENT]);
  const captured = client.consumeNativeHospitalSsoCallback();
  assert.equal(captured.attempt.hospitalId, 'hospital-one');
  assert.equal(await client.finishNativeHospitalSso(captured), 'success');
  assert.equal(requests[0].options.credentials, 'include');
  assert.deepEqual(JSON.parse(requests[0].options.body), {
    code: 'one-time-code',
    state: 'test-state',
    transaction: 'opaque-transaction',
    iss: 'https://identity.example',
  });
  assert.equal(storage.size, 0);
  assert.equal(client.captureNativeHospitalSsoCallback(callbackUrl), true);
  assert.equal(client.consumeNativeHospitalSsoCallback(), null);
});

test('a canceled sign-in clears the transaction without exchanging a code', async () => {
  const { client, requests, storage } = loadNativeClient();
  await client.startNativeHospitalSso('hospital-one');
  assert.equal(client.captureNativeHospitalSsoCallback(`${callbackBase}&state=test-state&error=1`), true);
  const captured = client.consumeNativeHospitalSsoCallback();
  assert.equal(await client.finishNativeHospitalSso(captured), 'failed');
  assert.equal(storage.size, 0);
  assert.equal(requests.length, 1);
});
