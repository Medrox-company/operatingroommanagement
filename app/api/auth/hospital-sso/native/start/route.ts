import type { NextRequest } from 'next/server';
import { getHospitalSsoSettings, isHospitalSsoHospitalId } from '@/lib/auth/hospital-sso-config';
import { beginHospitalSso, hospitalSsoJson, readHospitalSsoJson } from '@/lib/auth/hospital-sso';
import { getHospitalSsoConnection } from '@/lib/auth/hospital-sso-store';
import { getClientIdentifier, rateLimit } from '@/lib/auth/rate-limit';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  if (!rateLimit(`sso-start:${getClientIdentifier(request.headers)}`, { limit: 30, windowMs: 60_000 }).success) {
    return hospitalSsoJson({ error: 'Příliš mnoho pokusů.' }, 429);
  }

  const body = await readHospitalSsoJson(request);
  if (!isHospitalSsoHospitalId(body?.hospitalId)) {
    return hospitalSsoJson({ error: 'Neplatné zařízení.' }, 400);
  }
  const settings = getHospitalSsoSettings();
  if (!settings) {
    return hospitalSsoJson({ error: 'Přihlášení účtem nemocnice není dostupné.' }, 404);
  }
  try {
    const connection = await getHospitalSsoConnection(settings, body.hospitalId);
    if (!connection) return hospitalSsoJson({ error: 'Přihlášení účtem nemocnice není dostupné.' }, 404);
    return hospitalSsoJson(await beginHospitalSso(settings, connection, 'native'));
  } catch {
    return hospitalSsoJson({ error: 'Přihlášení účtem nemocnice není dostupné.' }, 503);
  }
}
