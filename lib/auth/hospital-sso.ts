import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import * as oidc from 'openid-client';
import { getSupabaseAdmin, isSupabaseAdminConfigured } from '../supabase-server';
import { requireHospitalIdAccess } from '../hospital/access';
import { getSessionCookieOptions, signSession, type SessionPayload } from './session';
import { getHospitalSsoConnection } from './hospital-sso-store';
import {
  getHospitalSsoUserId,
  isApprovedHospitalSsoRegistration,
  isHospitalSsoRole,
  isNamedHospitalSsoAccount,
  type HospitalSsoConnection,
  type HospitalSsoRegistration,
  type HospitalSsoSettings,
} from './hospital-sso-config';

const BASE_PATH = '/api/auth/hospital-sso';
const TRANSACTION_TTL_MS = 10 * 60 * 1000;
const SESSION_TTL_MS = 60 * 60 * 1000;
const PRIVATE_HEADERS = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };

type Channel = 'web' | 'native';

interface Transaction {
  channel: Channel;
  hospitalId: string;
  issuer: string;
  clientId: string;
  revision?: string;
  state: string;
  nonce: string;
  verifier: string;
  expiresAt: number;
}

export class HospitalSsoAccessDenied extends Error {}

function callbackUrl(origin: string, channel: Channel) {
  return new URL(channel === 'web' ? `${BASE_PATH}/callback` : `${BASE_PATH}/native/callback`, origin);
}

export function getHospitalSsoCallbackUrls(origin: string) {
  return { web: callbackUrl(origin, 'web').href, native: callbackUrl(origin, 'native').href };
}

export function getHospitalSsoCookieOptions(origin: string) {
  const secure = origin.startsWith('https:');
  return {
    name: secure ? '__Host-or_hospital_sso' : 'or_hospital_sso',
    httpOnly: true,
    sameSite: 'lax' as const,
    secure,
    path: '/',
    maxAge: TRANSACTION_TTL_MS / 1000,
  };
}

function encryptionKey(secret: string) {
  return createHash('sha256').update('operatingroom/hospital-sso/v1\0').update(secret).digest();
}

function encryptTransaction(transaction: Transaction, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(secret), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(transaction), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
}

export function readHospitalSsoTransaction(value: unknown, secret: string, channel: Channel, state: unknown): Transaction | null {
  if (typeof value !== 'string' || value.length > 3000 || !/^[a-zA-Z0-9_-]+$/.test(value) ||
      typeof state !== 'string') return null;
  try {
    const bytes = Buffer.from(value, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', encryptionKey(secret), bytes.subarray(0, 12));
    decipher.setAuthTag(bytes.subarray(12, 28));
    const body = Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
    // Only the server can create the authenticated transaction, and web and
    // native requests cannot redeem each other's transactions.
    const transaction = JSON.parse(body.toString('utf8')) as Transaction;
    return transaction.channel === channel && transaction.state === state && transaction.expiresAt > Date.now()
      ? transaction
      : null;
  } catch {
    return null;
  }
}

async function oidcConfiguration(registration: HospitalSsoRegistration, clientSecret?: string) {
  const issuer = new URL(registration.issuer);
  const configuration = await oidc.discovery(issuer, registration.clientId, clientSecret, undefined, {
    execute: [oidc.enableNonRepudiationChecks],
    timeout: 10,
  });
  const metadata = configuration.serverMetadata();
  for (const endpoint of [metadata.authorization_endpoint, metadata.token_endpoint, metadata.jwks_uri]) {
    const url = endpoint ? new URL(endpoint) : null;
    if (!url || url.origin !== issuer.origin || url.username || url.password || url.hash) {
      throw new Error('OIDC endpoints must belong to the configured issuer');
    }
  }
  return configuration;
}

export async function testHospitalSsoProvider(registration: HospitalSsoRegistration) {
  if (!isApprovedHospitalSsoRegistration(registration)) throw new Error('SSO_ORIGIN_NOT_APPROVED');
  const configuration = await oidcConfiguration(registration);
  const metadata = configuration.serverMetadata();
  if (!metadata.response_types_supported?.includes('code') ||
      (metadata.code_challenge_methods_supported && !metadata.supportsPKCE('S256'))) {
    throw new Error('SSO_AUTHORIZATION_CODE_UNAVAILABLE');
  }
  const response = await fetch(metadata.jwks_uri!, {
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10_000),
  });
  const jwks = response.ok ? await response.json() : null;
  if (!Array.isArray(jwks?.keys) || !jwks.keys.some(key => typeof key?.kty === 'string')) {
    throw new Error('SSO_SIGNING_KEYS_UNAVAILABLE');
  }
}

export async function beginHospitalSso(
  settings: HospitalSsoSettings,
  connection: HospitalSsoConnection,
  channel: Channel,
) {
  if (!isSupabaseAdminConfigured()) throw new Error('Application database unavailable');
  const configuration = await oidcConfiguration(connection, connection.clientSecret);
  const transaction: Transaction = {
    channel,
    hospitalId: connection.hospitalId,
    issuer: connection.issuer,
    clientId: connection.clientId,
    revision: connection.revision,
    state: oidc.randomState(),
    nonce: oidc.randomNonce(),
    verifier: oidc.randomPKCECodeVerifier(),
    expiresAt: Date.now() + TRANSACTION_TTL_MS,
  };
  const authorizationUrl = oidc.buildAuthorizationUrl(configuration, {
    redirect_uri: callbackUrl(settings.origin, channel).href,
    scope: connection.tenantId ? 'openid profile' : 'openid',
    response_mode: 'query',
    state: transaction.state,
    nonce: transaction.nonce,
    code_challenge_method: 'S256',
    code_challenge: await oidc.calculatePKCECodeChallenge(transaction.verifier),
  });
  return {
    authorizationUrl: authorizationUrl.href,
    state: transaction.state,
    transaction: encryptTransaction(transaction, settings.transactionSecret),
  };
}

export function readHospitalSsoCode(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 && value.length <= 4096 ? value : null;
}

export async function completeHospitalSso(
  settings: HospitalSsoSettings,
  transaction: Transaction,
  code: string,
  responseIssuer?: string,
) {
  const connection = await getHospitalSsoConnection(settings, transaction.hospitalId);
  if (!connection || connection.issuer !== transaction.issuer || connection.clientId !== transaction.clientId ||
      connection.revision !== transaction.revision) {
    throw new HospitalSsoAccessDenied();
  }

  const configuration = await oidcConfiguration(connection, connection.clientSecret);
  const callback = callbackUrl(settings.origin, transaction.channel);
  callback.searchParams.set('code', code);
  callback.searchParams.set('state', transaction.state);
  if (responseIssuer !== undefined) callback.searchParams.set('iss', responseIssuer);

  const tokens = await oidc.authorizationCodeGrant(configuration, callback, {
    expectedState: transaction.state,
    expectedNonce: transaction.nonce,
    pkceCodeVerifier: transaction.verifier,
    idTokenExpected: true,
  });
  const claims = tokens.claims();
  const userId = claims && getHospitalSsoUserId(connection, claims);
  if (!userId || !claims) throw new HospitalSsoAccessDenied();

  const { data: user, error } = await getSupabaseAdmin()
    .from('app_users')
    .select('id,email,name,role')
    .eq('id', userId)
    .eq('is_active', true)
    .maybeSingle();
  if (error) throw new Error('Application user lookup failed');
  if (!user || !user.email || !isHospitalSsoRole(user.role) ||
      (connection.revision && !isNamedHospitalSsoAccount(user.email))) throw new HospitalSsoAccessDenied();

  const now = Date.now();
  const ttl = Math.min(SESSION_TTL_MS, claims.exp * 1000 - now);
  if (!Number.isFinite(ttl) || ttl < 1000) throw new HospitalSsoAccessDenied();
  const session: SessionPayload = {
    sub: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    hospitalId: connection.hospitalId,
    authMethod: 'hospital_sso',
    iat: now,
    exp: now + ttl,
  };
  const access = await requireHospitalIdAccess(session, connection.hospitalId);
  if (access instanceof NextResponse) {
    if (access.status === 403 || access.status === 404) throw new HospitalSsoAccessDenied();
    throw new Error('Application membership lookup failed');
  }
  return session;
}

export function setHospitalSsoSession(response: NextResponse, origin: string, session: SessionPayload) {
  const { iat: _issuedAt, exp, ...identity } = session;
  const ttl = exp - Date.now();
  if (ttl < 1000) throw new HospitalSsoAccessDenied();
  const { name, ...options } = getSessionCookieOptions(ttl);
  const secure = origin.startsWith('https:');
  response.cookies.set(name, signSession(identity, ttl), { ...options, secure });
  response.cookies.set('or_hospital', session.hospitalId, { ...options, secure, httpOnly: false });
  return response;
}

export function hospitalSsoRedirect(location: URL) {
  return new NextResponse(null, {
    status: 303,
    headers: { ...PRIVATE_HEADERS, Location: location.href },
  });
}

export function hospitalSsoJson(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: PRIVATE_HEADERS });
}

export async function readHospitalSsoJson(request: Request): Promise<Record<string, unknown> | null> {
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return null;
  }
  const body = await request.json().catch(() => null);
  return body && typeof body === 'object' && !Array.isArray(body) ? body : null;
}
