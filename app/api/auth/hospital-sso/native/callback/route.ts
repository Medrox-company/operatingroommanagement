import type { NextRequest } from 'next/server';
import { getHospitalSsoSettings, isHospitalSsoState } from '@/lib/auth/hospital-sso-config';
import { hospitalSsoJson, hospitalSsoRedirect, readHospitalSsoCode } from '@/lib/auth/hospital-sso';

export const runtime = 'nodejs';

export function GET(request: NextRequest) {
  const settings = getHospitalSsoSettings();
  const query = request.nextUrl.searchParams;
  const state = query.get('state');
  if (!settings || request.nextUrl.origin !== settings.origin || !isHospitalSsoState(state)) {
    return hospitalSsoJson({ error: 'Neplatný návrat z přihlášení.' }, 400);
  }

  // The system browser cannot set the WebView's session cookie. Relay only the
  // provider's single-use code. The app must still prove possession of the
  // encrypted transaction containing the PKCE verifier to complete the login.
  const target = new URL('com.operatingroom.app://auth/callback');
  target.searchParams.set('provider', 'hospital-sso');
  target.searchParams.set('state', state);
  const code = readHospitalSsoCode(query.get('code'));
  if (code && !query.has('error')) {
    target.searchParams.set('code', code);
    const issuer = query.get('iss');
    if (issuer && issuer.length <= 2048) target.searchParams.set('iss', issuer);
  } else {
    target.searchParams.set('error', '1');
  }
  return hospitalSsoRedirect(target);
}
