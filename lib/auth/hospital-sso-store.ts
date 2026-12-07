import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { getSupabaseAdmin } from '../supabase-server';
import {
  isApprovedHospitalSsoRegistration,
  isHospitalSsoClientSecret,
  parseHospitalSsoAccounts,
  parseHospitalSsoRegistration,
  type HospitalSsoConnection,
  type HospitalSsoRegistration,
  type HospitalSsoSettings,
} from './hospital-sso-config';

export const HOSPITAL_SSO_TABLE = 'hospital_sso_settings';
export const HOSPITAL_SSO_COLUMNS = 'hospital_id,enabled,provider,tenant_id,issuer,client_id,secret_ciphertext,accounts,revision';

export interface HospitalSsoRow {
  hospital_id: string;
  enabled: boolean;
  provider: HospitalSsoRegistration['provider'];
  tenant_id: string | null;
  issuer: string;
  client_id: string;
  secret_ciphertext: string;
  accounts: Record<string, string>;
  revision: string;
}

export function getHospitalSsoConfigKey() {
  const key = process.env.HOSPITAL_SSO_CONFIG_KEY;
  return key && /^[0-9a-f]{64}$/i.test(key) ? Buffer.from(key, 'hex') : null;
}

function isMissingTable(error: { code?: string } | null) {
  return error?.code === '42P01' || error?.code === 'PGRST205';
}

export async function readStoredHospitalSso(hospitalId: string): Promise<{ row: HospitalSsoRow | null; tableMissing: boolean }> {
  const { data, error } = await getSupabaseAdmin().from(HOSPITAL_SSO_TABLE)
    .select(HOSPITAL_SSO_COLUMNS).eq('hospital_id', hospitalId).maybeSingle();
  if (isMissingTable(error)) return { row: null, tableMissing: true };
  if (error) throw new Error('SSO_STORAGE_UNAVAILABLE');
  return { row: data, tableMissing: false };
}

function secretContext(registration: HospitalSsoRegistration) {
  return Buffer.from(JSON.stringify(['hospital-sso:v1', registration.hospitalId, registration.issuer, registration.clientId]));
}

export function encryptHospitalSsoSecret(secret: string, registration: HospitalSsoRegistration, key: Buffer) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce).setAAD(secretContext(registration));
  const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString('base64url');
}

function decryptHospitalSsoSecret(ciphertext: string, registration: HospitalSsoRegistration, key: Buffer): string | null {
  try {
    const bytes = Buffer.from(ciphertext, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12)).setAAD(secretContext(registration));
    decipher.setAuthTag(bytes.subarray(12, 28));
    const secret = Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8');
    return isHospitalSsoClientSecret(secret) ? secret : null;
  } catch {
    return null;
  }
}

export async function getHospitalSsoConnection(settings: HospitalSsoSettings, hospitalId: string): Promise<HospitalSsoConnection | undefined> {
  const { row } = await readStoredHospitalSso(hospitalId);
  if (!row) return settings.connections.get(hospitalId);

  const key = getHospitalSsoConfigKey();
  if (!row.enabled || !key) return undefined;
  const registration = parseHospitalSsoRegistration({
    provider: row.provider, tenantId: row.tenant_id, issuer: row.issuer, clientId: row.client_id,
  }, hospitalId);
  if (!registration || !isApprovedHospitalSsoRegistration(registration)) return undefined;
  const clientSecret = decryptHospitalSsoSecret(row.secret_ciphertext, registration, key);
  const accounts = parseHospitalSsoAccounts(Object.entries(row.accounts), row.provider);
  if (!clientSecret || !accounts?.size) return undefined;
  return { ...registration, clientSecret, accounts, revision: row.revision };
}

export async function getEnabledHospitalSsoIds(settings: HospitalSsoSettings): Promise<Set<string>> {
  const ids = new Set(settings.connections.keys());
  const { data, error } = await getSupabaseAdmin().from(HOSPITAL_SSO_TABLE)
    .select('hospital_id,enabled,provider,issuer');
  if (isMissingTable(error)) return ids;
  if (error) throw new Error('SSO_STORAGE_UNAVAILABLE');

  const keyConfigured = getHospitalSsoConfigKey() !== null;
  for (const row of data ?? []) {
    ids.delete(row.hospital_id);
    if (row.enabled && keyConfigured && isApprovedHospitalSsoRegistration(row)) ids.add(row.hospital_id);
  }
  return ids;
}
