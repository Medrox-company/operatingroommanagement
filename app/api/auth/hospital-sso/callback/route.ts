import type { NextRequest } from 'next/server';
import { getHospitalSsoSettings } from '@/lib/auth/hospital-sso-config';
import {
  completeHospitalSso,
  getHospitalSsoCookieOptions,
  HospitalSsoAccessDenied,
  hospitalSsoRedirect,
  readHospitalSsoCode,
  readHospitalSsoTransaction,
  setHospitalSsoSession,
} from '@/lib/auth/hospital-sso';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const settings = getHospitalSsoSettings();
  const home = new URL('/', settings?.origin ?? request.nextUrl.origin);
  const failure = new URL(home);
  failure.searchParams.set('hospitalSso', 'failed');
  if (!settings || request.nextUrl.origin !== settings.origin) return hospitalSsoRedirect(failure);

  const options = getHospitalSsoCookieOptions(settings.origin);
  const query = request.nextUrl.searchParams;
  const transaction = readHospitalSsoTransaction(
    request.cookies.get(options.name)?.value, settings.transactionSecret, 'web', query.get('state'),
  );
  if (!transaction) return hospitalSsoRedirect(failure);
  failure.searchParams.set('hospitalId', transaction.hospitalId);

  let response = hospitalSsoRedirect(failure);
  const code = readHospitalSsoCode(query.get('code'));
  if (code && !query.has('error')) {
    try {
      const session = await completeHospitalSso(settings, transaction, code, query.get('iss') ?? undefined);
      response = setHospitalSsoSession(hospitalSsoRedirect(home), settings.origin, session);
    } catch (error) {
      if (error instanceof HospitalSsoAccessDenied) {
        failure.searchParams.set('hospitalSso', 'denied');
        response = hospitalSsoRedirect(failure);
      }
    }
  }
  response.cookies.set({ ...options, value: '', maxAge: 0 });
  return response;
}
