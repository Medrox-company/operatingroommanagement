import type { NextRequest } from 'next/server';
import { getHospitalSsoSettings } from '@/lib/auth/hospital-sso-config';
import {
  completeHospitalSso,
  HospitalSsoAccessDenied,
  hospitalSsoJson,
  readHospitalSsoCode,
  readHospitalSsoJson,
  readHospitalSsoTransaction,
  setHospitalSsoSession,
} from '@/lib/auth/hospital-sso';
import { getClientIdentifier, rateLimit } from '@/lib/auth/rate-limit';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  if (!rateLimit(`sso-finish:${getClientIdentifier(request.headers)}`, { limit: 40, windowMs: 60_000 }).success) {
    return hospitalSsoJson({ error: 'Příliš mnoho pokusů.' }, 429);
  }

  const settings = getHospitalSsoSettings();
  if (!settings) return hospitalSsoJson({ error: 'Přihlášení účtem nemocnice není dostupné.' }, 404);
  const body = await readHospitalSsoJson(request);
  const code = readHospitalSsoCode(body?.code);
  const transaction = readHospitalSsoTransaction(body?.transaction, settings.transactionSecret, 'native', body?.state);
  if (!code || !transaction) return hospitalSsoJson({ error: 'Přihlášení vypršelo nebo je neplatné.' }, 400);

  const issuer = typeof body?.iss === 'string' && body.iss.length <= 2048 ? body.iss : undefined;
  try {
    const session = await completeHospitalSso(settings, transaction, code, issuer);
    return setHospitalSsoSession(hospitalSsoJson({ success: true }), settings.origin, session);
  } catch (error) {
    if (error instanceof HospitalSsoAccessDenied) {
      return hospitalSsoJson({ error: 'Tento účet nemá přístup k vybranému zařízení.' }, 403);
    }
    return hospitalSsoJson({ error: 'Přihlášení účtem nemocnice se nezdařilo.' }, 401);
  }
}
