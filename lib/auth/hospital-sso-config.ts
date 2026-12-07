const HOSPITAL_ID = /^[a-zA-Z0-9_-]{1,100}$/;
const UUID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const HOSPITAL_ROLES = new Set(['admin', 'aro', 'cos', 'management', 'primar']);

interface HospitalSsoRegistration {
  hospitalId: string;
  provider: 'entra' | 'adfs';
  clientId: string;
  issuer: string;
  tenantId: string | null;
}

interface HospitalSsoConnection extends HospitalSsoRegistration {
  clientSecret: string;
  accounts: ReadonlyMap<string, string>;
  revision?: string;
}

interface HospitalSsoSettings {
  origin: string;
  transactionSecret: string;
  connections: ReadonlyMap<string, HospitalSsoConnection>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

export function isHospitalSsoHospitalId(value: unknown): value is string {
  return typeof value === 'string' && HOSPITAL_ID.test(value);
}

export function isHospitalSsoState(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{43}$/.test(value);
}

export function isHospitalSsoUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value);
}

export function isHospitalSsoRole(role: unknown): boolean {
  return typeof role === 'string' && HOSPITAL_ROLES.has(role);
}

export function isNamedHospitalSsoAccount(email: unknown): email is string {
  return typeof email === 'string' && Boolean(email)
    && !/^(?:admin|aro|cos|management|primar)@nemocnice\.cz$/i.test(email.trim());
}

export function parseHospitalSsoRegistration(value: Record<string, unknown>, hospitalId: string): HospitalSsoRegistration | null {
  const { provider, clientId } = value;
  if (typeof clientId !== 'string' || !clientId.trim() || clientId !== clientId.trim() || clientId.length > 255) {
    return null;
  }

  if (provider === 'entra' && isHospitalSsoUuid(value.tenantId) && isHospitalSsoUuid(clientId)) {
    const tenantId = value.tenantId.toLowerCase();
    return { hospitalId, provider, clientId: clientId.toLowerCase(), issuer: `https://login.microsoftonline.com/${tenantId}/v2.0`, tenantId };
  }
  if (provider !== 'adfs' || typeof value.issuer !== 'string' || value.issuer.length > 512) return null;
  try {
    const url = new URL(value.issuer);
    if (url.protocol !== 'https:' || !['/adfs', '/adfs/'].includes(url.pathname) ||
        url.username || url.password || url.search || url.hash) return null;
    return { hospitalId, provider, clientId, issuer: url.href, tenantId: null };
  } catch {
    return null;
  }
}

export function isApprovedHospitalSsoRegistration(registration: Pick<HospitalSsoRegistration, 'provider' | 'issuer'>): boolean {
  if (registration.provider === 'entra') return true;
  const allowed = (process.env.HOSPITAL_SSO_ADFS_ORIGINS ?? '').split(',').map(origin => origin.trim().replace(/\/$/, ''));
  return allowed.includes(new URL(registration.issuer).origin);
}

export function isHospitalSsoClientSecret(value: unknown): value is string {
  return typeof value === 'string' && Boolean(value.trim()) && value.length <= 2048;
}

export function parseHospitalSsoAccounts(entries: [string, unknown][], provider: HospitalSsoRegistration['provider']) {
  const bindings = new Map<string, string>();
  const users = new Set<string>();
  for (const [subject, userId] of entries) {
    if (!subject.trim() || subject !== subject.trim() || subject.length > 255 ||
        (provider === 'entra' && !isHospitalSsoUuid(subject)) || !isHospitalSsoUuid(userId)) {
      return null;
    }
    const externalId = provider === 'entra' ? subject.toLowerCase() : subject;
    const appUserId = userId.toLowerCase();
    if (bindings.has(externalId) || users.has(appUserId)) return null;
    bindings.set(externalId, appUserId);
    users.add(appUserId);
  }
  return bindings;
}

function parseConnection(value: unknown): HospitalSsoConnection | null {
  if (!isRecord(value) || !isHospitalSsoHospitalId(value.hospitalId) ||
      !isHospitalSsoClientSecret(value.clientSecret) || !isRecord(value.accounts)) return null;
  const registration = parseHospitalSsoRegistration(value, value.hospitalId);
  if (!registration) return null;
  const accounts = parseHospitalSsoAccounts(Object.entries(value.accounts), registration.provider);
  if (!accounts) return null;
  return { ...registration, clientSecret: value.clientSecret, accounts };
}

export function getHospitalSsoConfigKeyHex() {
  const key = process.env.HOSPITAL_SSO_CONFIG_KEY;
  return key && /^[0-9a-f]{64}$/i.test(key) ? key.toLowerCase() : null;
}

export function getHospitalSsoSettings(): HospitalSsoSettings | null {
  const { HOSPITAL_SSO_CONNECTIONS, HOSPITAL_SSO_ORIGIN, SESSION_SECRET } = process.env;
  const transactionSecret = getHospitalSsoConfigKeyHex() ?? SESSION_SECRET;
  if (!HOSPITAL_SSO_ORIGIN || !SESSION_SECRET || !transactionSecret || transactionSecret.length < 32) {
    return null;
  }

  try {
    const url = new URL(HOSPITAL_SSO_ORIGIN);
    const localHttp = url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
      && process.env.ALLOW_INSECURE_COOKIE === '1' && process.env.NODE_ENV !== 'production';
    if (url.href !== `${url.origin}/` || (url.protocol !== 'https:' && !localHttp)) return null;

    const connections = new Map<string, HospitalSsoConnection>();
    try {
      const values: unknown = JSON.parse(HOSPITAL_SSO_CONNECTIONS ?? '[]');
      if (Array.isArray(values)) {
        for (const value of values) {
          const connection = parseConnection(value);
          if (!connection || connections.has(connection.hospitalId)) {
            connections.clear();
            break;
          }
          connections.set(connection.hospitalId, connection);
        }
      }
    } catch {
      // The settings-managed connections remain available if legacy JSON is invalid.
    }

    return { origin: url.origin, transactionSecret, connections };
  } catch {
    return null;
  }
}

export function getHospitalSsoUserId(connection: HospitalSsoConnection, claims: Record<string, unknown>): string | undefined {
  if (connection.tenantId) {
    if (claims.tid !== connection.tenantId || !isHospitalSsoUuid(claims.oid)) return undefined;
    return connection.accounts.get(claims.oid.toLowerCase());
  }

  return typeof claims.sub === 'string' ? connection.accounts.get(claims.sub) : undefined;
}

export type { HospitalSsoConnection, HospitalSsoRegistration, HospitalSsoSettings };
