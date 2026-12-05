import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin, isSupabaseAdminConfigured } from '@/lib/supabase-server';
import { requireAdmin } from '@/lib/auth/server';
import { assertSameOrigin } from '@/lib/auth/csrf';
import { isSuperAdminRole } from '@/lib/auth/roles';
import { requireHospitalIdAccess, type HospitalAccess } from '@/lib/hospital/access';
import {
  countPowerBiEnvKeys, generatePowerBiKey, normalizePowerBiLabel, POWERBI_KEYS_ENV, POWERBI_LABEL_MAX, POWERBI_MAX_ACTIVE_KEYS,
} from '@/lib/powerbi-statistics';
import {
  isMissingPowerBiKeysTable, POWERBI_KEY_COLUMNS, POWERBI_KEYS_SCRIPT, POWERBI_KEYS_TABLE, toPowerBiKeyRecord,
} from '@/lib/powerbi-key-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Správa klíčů pro Power BI jednoho zařízení (jen superadministrátor).
 * GET ?hospitalId= vypíše klíče, POST vytvoří klíč a vrátí ho jedinkrát,
 * DELETE klíč okamžitě zneplatní. Databáze zná jen otisk klíče.
 */
const headers = { 'Cache-Control': 'private, no-store' };
const missingTable = () => NextResponse.json(
  { error: `Tabulka klíčů zatím není v databázi. Spusťte ${POWERBI_KEYS_SCRIPT}.` },
  { status: 409, headers },
);

async function authorize(hospitalId: unknown): Promise<HospitalAccess | NextResponse> {
  const auth = await requireAdmin();
  if (auth instanceof NextResponse) return auth;
  if (!isSuperAdminRole(auth.user.role)) {
    return NextResponse.json({ error: 'Klíče pro Power BI může spravovat pouze superadministrátor.' }, { status: 403, headers });
  }
  if (typeof hospitalId !== 'string' || !hospitalId.trim()) {
    return NextResponse.json({ error: 'Zdravotnické zařízení není vybráno.' }, { status: 400, headers });
  }
  if (!isSupabaseAdminConfigured()) {
    return NextResponse.json({ error: 'Supabase není nakonfigurován' }, { status: 500, headers });
  }
  return requireHospitalIdAccess(auth.user, hospitalId.trim());
}

async function readBody(request: NextRequest): Promise<Record<string, unknown> | null> {
  try {
    const body = await request.json();
    return body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  const access = await authorize(request.nextUrl.searchParams.get('hospitalId'));
  if (access instanceof NextResponse) return access;

  const envKeys = countPowerBiEnvKeys(process.env[POWERBI_KEYS_ENV], access.hospitalId);
  try {
    const { data, error } = await getSupabaseAdmin().from(POWERBI_KEYS_TABLE)
      .select(POWERBI_KEY_COLUMNS)
      .eq('hospital_id', access.hospitalId)
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) {
      if (isMissingPowerBiKeysTable(error)) return NextResponse.json({ configured: false, keys: [], envKeys }, { headers });
      throw error;
    }
    const keys = (data ?? []).map(row => toPowerBiKeyRecord(row as unknown as Record<string, unknown>));
    return NextResponse.json({ configured: true, keys, envKeys, maxActive: POWERBI_MAX_ACTIVE_KEYS }, { headers });
  } catch (error) {
    console.error('[Power BI] Klíče se nepodařilo načíst:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Klíče se nepodařilo načíst.' }, { status: 503, headers });
  }
}

export async function POST(request: NextRequest) {
  const csrf = assertSameOrigin(request);
  if (csrf) return csrf;
  const body = await readBody(request);
  if (!body) return NextResponse.json({ error: 'Neplatné tělo požadavku' }, { status: 400, headers });
  const access = await authorize(body.hospitalId);
  if (access instanceof NextResponse) return access;

  const label = normalizePowerBiLabel(body.label);
  if (!label) {
    return NextResponse.json({ error: `Název klíče musí mít 1 až ${POWERBI_LABEL_MAX} znaků.` }, { status: 400, headers });
  }

  try {
    const admin = getSupabaseAdmin();
    const { count, error: countError } = await admin.from(POWERBI_KEYS_TABLE)
      .select('id', { count: 'exact', head: true })
      .eq('hospital_id', access.hospitalId)
      .is('revoked_at', null);
    if (countError) {
      if (isMissingPowerBiKeysTable(countError)) return missingTable();
      throw countError;
    }
    if ((count ?? 0) >= POWERBI_MAX_ACTIVE_KEYS) {
      return NextResponse.json(
        { error: `Zařízení má už ${POWERBI_MAX_ACTIVE_KEYS} platných klíčů. Nejdřív zneplatněte nepoužívaný klíč.` },
        { status: 409, headers },
      );
    }

    const generated = generatePowerBiKey();
    const { data, error } = await admin.from(POWERBI_KEYS_TABLE).insert({
      hospital_id: access.hospitalId,
      label,
      key_hash: generated.hash,
      key_hint: generated.hint,
      created_by: access.user.sub,
      created_by_name: access.user.name || access.user.email || null,
    }).select(POWERBI_KEY_COLUMNS).single();
    if (error) {
      if (isMissingPowerBiKeysTable(error)) return missingTable();
      throw error;
    }
    // Klíč v čitelné podobě opouští server jen v této odpovědi.
    return NextResponse.json({ key: generated.key, record: toPowerBiKeyRecord(data as unknown as Record<string, unknown>) }, { status: 201, headers });
  } catch (error) {
    console.error('[Power BI] Klíč se nepodařilo vytvořit:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Klíč se nepodařilo vytvořit.' }, { status: 500, headers });
  }
}

export async function DELETE(request: NextRequest) {
  const csrf = assertSameOrigin(request);
  if (csrf) return csrf;
  const body = await readBody(request);
  if (!body) return NextResponse.json({ error: 'Neplatné tělo požadavku' }, { status: 400, headers });
  const access = await authorize(body.hospitalId);
  if (access instanceof NextResponse) return access;
  if (typeof body.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.id)) {
    return NextResponse.json({ error: 'Neplatný klíč.' }, { status: 400, headers });
  }

  try {
    // Záznam zůstává kvůli dohledatelnosti; neplatný je od této chvíle.
    const { data, error } = await getSupabaseAdmin().from(POWERBI_KEYS_TABLE)
      .update({ revoked_at: new Date().toISOString(), revoked_by: access.user.sub })
      .eq('id', body.id)
      .eq('hospital_id', access.hospitalId)
      .is('revoked_at', null)
      .select(POWERBI_KEY_COLUMNS)
      .maybeSingle();
    if (error) {
      if (isMissingPowerBiKeysTable(error)) return missingTable();
      throw error;
    }
    if (!data) return NextResponse.json({ error: 'Klíč nebyl nalezen nebo už je zneplatněný.' }, { status: 404, headers });
    return NextResponse.json({ record: toPowerBiKeyRecord(data as unknown as Record<string, unknown>) }, { headers });
  } catch (error) {
    console.error('[Power BI] Klíč se nepodařilo zneplatnit:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Klíč se nepodařilo zneplatnit.' }, { status: 500, headers });
  }
}
