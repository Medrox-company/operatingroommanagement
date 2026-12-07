import type { NextRequest } from 'next/server';
import { getHospitalSsoSettings, isHospitalSsoHospitalId } from '@/lib/auth/hospital-sso-config';
import { beginHospitalSso, getHospitalSsoCookieOptions, hospitalSsoRedirect } from '@/lib/auth/hospital-sso';
import { getHospitalSsoConnection } from '@/lib/auth/hospital-sso-store';
import { getClientIdentifier, rateLimit } from '@/lib/auth/rate-limit';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const hospitalId = request.nextUrl.searchParams.get('hospitalId');
  const settings = getHospitalSsoSettings();
  const failure = new URL('/', settings?.origin ?? request.nextUrl.origin);
  failure.searchParams.set('hospitalSso', 'failed');
  if (!settings || !isHospitalSsoHospitalId(hospitalId)) return hospitalSsoRedirect(failure);
  failure.searchParams.set('hospitalId', hospitalId);

  // The authorization provider always returns to the canonical host, so the
  // browser must open the OIDC transaction there before we set its cookie.
  if (request.nextUrl.origin !== settings.origin) {
    const start = new URL(request.nextUrl.pathname, settings.origin);
    start.searchParams.set('hospitalId', hospitalId);
    return hospitalSsoRedirect(start);
  }

  if (!rateLimit(`sso-start:${getClientIdentifier(request.headers)}`, { limit: 30, windowMs: 60_000 }).success) {
    return hospitalSsoRedirect(failure);
  }

  try {
    const connection = await getHospitalSsoConnection(settings, hospitalId);
    if (!connection) return hospitalSsoRedirect(failure);
    const { authorizationUrl, transaction } = await beginHospitalSso(settings, connection, 'web');
    const response = hospitalSsoRedirect(new URL(authorizationUrl));
    response.cookies.set({ ...getHospitalSsoCookieOptions(settings.origin), value: transaction });
    return response;
  } catch {
    return hospitalSsoRedirect(failure);
  }
}
