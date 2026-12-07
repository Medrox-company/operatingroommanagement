import { randomUUID } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { assertSameOrigin } from '@/lib/auth/csrf';
import { getClientIdentifier, rateLimit } from '@/lib/auth/rate-limit';
import { requireAdmin } from '@/lib/auth/server';
import {
  getHospitalSsoSettings, isApprovedHospitalSsoRegistration, isHospitalSsoClientSecret,
  isHospitalSsoHospitalId, isHospitalSsoRole, isHospitalSsoUuid, isNamedHospitalSsoAccount,
  parseHospitalSsoAccounts, parseHospitalSsoRegistration,
  type HospitalSsoConnection, type HospitalSsoRegistration,
} from '@/lib/auth/hospital-sso-config';
import { getHospitalSsoCallbackUrls, hospitalSsoJson, readHospitalSsoJson, testHospitalSsoProvider } from '@/lib/auth/hospital-sso';
import {
  encryptHospitalSsoSecret, getHospitalSsoConfigKey, HOSPITAL_SSO_COLUMNS, HOSPITAL_SSO_TABLE,
  readStoredHospitalSso, type HospitalSsoRow,
} from '@/lib/auth/hospital-sso-store';
import { requireHospitalIdAccess } from '@/lib/hospital/access';
import { getSupabaseAdmin } from '@/lib/supabase-server';

export const runtime = 'nodejs';

const SETUP_REQUIRED = 'Správa nemocničního přihlášení vyžaduje nastavení serveru a databáze.';
const STORAGE_ERROR = 'Nastavení nemocničního přihlášení se nepodařilo načíst nebo uložit.';
const CONFLICT = 'Nastavení se mezitím změnilo. Načtěte ho znovu.';
const ADFS_APPROVAL_REQUIRED = 'Server AD FS musí nejdřív schválit správce nasazení.';
const INVALID_ACCOUNTS = 'Přiřaďte aktivní jmenné účty s přístupem k zařízení.';
const MAX_ACCOUNTS = 500;

async function getContext(request: NextRequest) {
  const auth = await requireAdmin();
  if (auth instanceof NextResponse) return auth;
  if (auth.user.role !== 'superadmin') {
    return hospitalSsoJson({ error: 'Přístup pouze pro superadministrátora' }, 403);
  }
  if (request.method !== 'GET') {
    const csrf = assertSameOrigin(request);
    if (csrf) return csrf;
  }
  const hospitalId = request.nextUrl.searchParams.get('hospitalId');
  if (!isHospitalSsoHospitalId(hospitalId)) return hospitalSsoJson({ error: 'Neplatná data' }, 400);
  const access = await requireHospitalIdAccess(auth.user, hospitalId);
  if (access instanceof NextResponse) return access;
  const settings = getHospitalSsoSettings();
  const key = getHospitalSsoConfigKey();
  if (!settings || !key) return hospitalSsoJson({ error: SETUP_REQUIRED }, 503);
  return { hospitalId, actor: auth.user.sub, settings, key };
}

function publicConfig(origin: string, row: HospitalSsoRow | null, legacy?: HospitalSsoConnection) {
  return hospitalSsoJson({
    config: {
      enabled: row?.enabled ?? Boolean(legacy),
      provider: row?.provider ?? legacy?.provider ?? 'entra',
      tenantId: row?.tenant_id ?? legacy?.tenantId ?? '',
      issuer: row?.issuer ?? legacy?.issuer ?? '',
      clientId: row?.client_id ?? legacy?.clientId ?? '',
      hasSecret: Boolean(row?.secret_ciphertext || legacy?.clientSecret),
      accounts: (row ? Object.entries(row.accounts) : Array.from(legacy?.accounts ?? []))
        .map(([externalId, userId]) => ({ externalId, userId })),
      revision: row?.revision ?? null,
      source: row ? 'settings' : legacy ? 'environment' : 'none',
    },
    callbackUrls: getHospitalSsoCallbackUrls(origin),
  });
}

export async function GET(request: NextRequest) {
  const context = await getContext(request);
  if (context instanceof NextResponse) return context;
  try {
    const { row, tableMissing } = await readStoredHospitalSso(context.hospitalId);
    if (tableMissing) return hospitalSsoJson({ error: SETUP_REQUIRED }, 503);
    return publicConfig(context.settings.origin, row, row ? undefined : context.settings.connections.get(context.hospitalId));
  } catch {
    return hospitalSsoJson({ error: STORAGE_ERROR }, 503);
  }
}

function readAccounts(value: unknown, provider: HospitalSsoRegistration['provider']) {
  if (!Array.isArray(value) || value.length > MAX_ACCOUNTS) return null;
  const entries: [string, unknown][] = [];
  for (const binding of value) {
    if (typeof binding?.externalId !== 'string') return null;
    entries.push([binding.externalId, binding.userId]);
  }
  return parseHospitalSsoAccounts(entries, provider);
}

async function accountsBelongToHospital(hospitalId: string, userIds: string[]) {
  const admin = getSupabaseAdmin();
  // Keep each request well within the database gateway's URL length limit.
  for (let offset = 0; offset < userIds.length; offset += 80) {
    const batch = userIds.slice(offset, offset + 80);
    const [users, memberships] = await Promise.all([
      admin.from('app_users').select('id,email,role').eq('is_active', true).in('id', batch),
      admin.from('hospital_user_memberships').select('user_id').eq('hospital_id', hospitalId).in('user_id', batch),
    ]);
    if (users.error || memberships.error) throw new Error('SSO_ACCOUNT_LOOKUP_FAILED');
    const allowed = new Set(memberships.data?.map(member => member.user_id));
    if (users.data?.length !== batch.length || users.data.some(user =>
      !allowed.has(user.id) || !isNamedHospitalSsoAccount(user.email) || !isHospitalSsoRole(user.role))) return false;
  }
  return true;
}

export async function PUT(request: NextRequest) {
  const context = await getContext(request);
  if (context instanceof NextResponse) return context;
  const body = await readHospitalSsoJson(request);
  const registration = body && parseHospitalSsoRegistration(body, context.hospitalId);
  if (!registration || typeof body.enabled !== 'boolean' ||
      (body.revision !== null && !isHospitalSsoUuid(body.revision)) ||
      (body.clientSecret !== undefined && body.clientSecret !== '' && !isHospitalSsoClientSecret(body.clientSecret))) {
    return hospitalSsoJson({ error: 'Neplatná data' }, 400);
  }

  const accounts = readAccounts(body.accounts, registration.provider);
  if (!accounts || (body.enabled && !accounts.size)) return hospitalSsoJson({ error: INVALID_ACCOUNTS }, 400);

  try {
    const { row, tableMissing } = await readStoredHospitalSso(context.hospitalId);
    if (tableMissing) return hospitalSsoJson({ error: SETUP_REQUIRED }, 503);
    if ((row?.revision ?? null) !== body.revision) return hospitalSsoJson({ error: CONFLICT }, 409);

    const legacy = row ? undefined : context.settings.connections.get(context.hospitalId);
    const sameIssuer = (row?.issuer ?? legacy?.issuer) === registration.issuer &&
      (row?.provider ?? legacy?.provider) === registration.provider;
    const sameRegistration = sameIssuer && (row?.client_id ?? legacy?.clientId) === registration.clientId;
    const previousBindings = row ? new Map(Object.entries(row.accounts)) : legacy?.accounts;
    const sameBindingRealm = sameIssuer && (registration.provider === 'entra' || sameRegistration);
    if (!sameBindingRealm && previousBindings && Array.from(accounts.keys()).some(id => previousBindings.has(id))) {
      return hospitalSsoJson({ error: INVALID_ACCOUNTS }, 400);
    }
    if ((body.enabled || !sameRegistration) && !isApprovedHospitalSsoRegistration(registration)) {
      return hospitalSsoJson({ error: ADFS_APPROVAL_REQUIRED }, 400);
    }

    const newSecret = isHospitalSsoClientSecret(body.clientSecret) ? body.clientSecret : undefined;
    const secret = newSecret ?? (sameRegistration ? legacy?.clientSecret : undefined);
    const ciphertext = secret ? encryptHospitalSsoSecret(secret, registration, context.key)
      : sameRegistration ? row?.secret_ciphertext : undefined;
    if (!ciphertext) return hospitalSsoJson({ error: 'Zadejte tajný klíč aplikace.' }, 400);

    // Disabling an existing connection must work even after accounts were removed.
    const keepBindings = sameRegistration && !body.enabled && previousBindings?.size === accounts.size &&
      Array.from(accounts).every(([externalId, userId]) => previousBindings.get(externalId) === userId);
    if (!keepBindings && !await accountsBelongToHospital(context.hospitalId, Array.from(accounts.values()))) {
      return hospitalSsoJson({ error: INVALID_ACCOUNTS }, 400);
    }

    const values = {
      hospital_id: context.hospitalId,
      enabled: body.enabled,
      provider: registration.provider,
      tenant_id: registration.tenantId,
      issuer: registration.issuer,
      client_id: registration.clientId,
      secret_ciphertext: ciphertext,
      accounts: Object.fromEntries(accounts),
      revision: randomUUID(),
      updated_by: context.actor,
      updated_at: new Date().toISOString(),
    };
    const table = getSupabaseAdmin().from(HOSPITAL_SSO_TABLE);
    const write = row
      ? table.update(values).eq('hospital_id', context.hospitalId).eq('revision', row.revision)
      : table.insert(values);
    const { data: saved, error } = await write.select(HOSPITAL_SSO_COLUMNS).maybeSingle();
    if (error?.code === '23505' || (!error && !saved)) return hospitalSsoJson({ error: CONFLICT }, 409);
    if (error) return hospitalSsoJson({ error: STORAGE_ERROR }, 503);
    return publicConfig(context.settings.origin, saved);
  } catch {
    return hospitalSsoJson({ error: STORAGE_ERROR }, 503);
  }
}

export async function POST(request: NextRequest) {
  const context = await getContext(request);
  if (context instanceof NextResponse) return context;
  if (!rateLimit(`sso-probe:${getClientIdentifier(request.headers)}`, { limit: 15, windowMs: 60_000 }).success) {
    return hospitalSsoJson({ error: 'Příliš mnoho pokusů.' }, 429);
  }
  const body = await readHospitalSsoJson(request);
  const registration = body && parseHospitalSsoRegistration(body, context.hospitalId);
  if (!registration) return hospitalSsoJson({ error: 'Neplatná data' }, 400);
  if (!isApprovedHospitalSsoRegistration(registration)) {
    return hospitalSsoJson({ error: ADFS_APPROVAL_REQUIRED }, 400);
  }
  try {
    await testHospitalSsoProvider(registration);
    return hospitalSsoJson({ success: true });
  } catch {
    return hospitalSsoJson({ error: 'Spojení s poskytovatelem se nepodařilo ověřit.' }, 502);
  }
}
