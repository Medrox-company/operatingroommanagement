import 'server-only';
import { createPrivateKey, sign } from 'node:crypto';
import { connect, type ClientHttp2Session } from 'node:http2';
import { PUSH_TONES, type PushEvent, type PushTone } from './push-preferences';
import { mobileRoomPhaseVisual } from './mobile-room-phase-visual';

export function apnsConfigured() {
  return process.env.PUSH_NOTIFICATIONS_ENABLED === 'true' && /^[A-Z0-9]{10}$/.test(process.env.APNS_KEY_ID || '')
    && /^[A-Z0-9]{10}$/.test(process.env.APNS_TEAM_ID || '') && validSigningKey()
    && process.env.APNS_BUNDLE_ID === 'operatingroom.eu' && ['production', 'sandbox'].includes(process.env.APNS_ENVIRONMENT || '');
}
function validSigningKey() {
  try {
    const key = createPrivateKey((process.env.APNS_PRIVATE_KEY || '').replace(/\\n/g, '\n'));
    return key.asymmetricKeyType === 'ec' && key.asymmetricKeyDetails?.namedCurve === 'prime256v1';
  } catch { return false; }
}
let cached: { jwt: string; at: number; key: string } | undefined;
export function apnsAuthorization(now = Date.now()): string {
  if (!apnsConfigured()) throw new Error('Služba Apple Push Notifications ještě není aktivovaná.');
  const key = [process.env.APNS_KEY_ID, process.env.APNS_TEAM_ID, process.env.APNS_PRIVATE_KEY].join(':');
  if (cached && cached.key === key && now >= cached.at && now - cached.at < 45 * 60_000) return cached.jwt;
  const header = Buffer.from(JSON.stringify({ alg: 'ES256', kid: process.env.APNS_KEY_ID })).toString('base64url');
  const body = Buffer.from(JSON.stringify({ iss: process.env.APNS_TEAM_ID, iat: Math.floor(now / 1000) })).toString('base64url');
  const content = `${header}.${body}`;
  const signature = sign('sha256', Buffer.from(content), { key: createPrivateKey(process.env.APNS_PRIVATE_KEY!.replace(/\\n/g, '\n')), dsaEncoding: 'ieee-p1363' }).toString('base64url');
  cached = { jwt: `${content}.${signature}`, at: now, key };
  return cached.jwt;
}
/** Kategorie, podle které aplikace pro hodinky (ios/App/Watch) vykreslí vlastní vzhled upozornění.
 * Musí se shodovat s `RoomNotificationContent.category` ve Swiftu. */
export const APNS_ROOM_EVENT_CATEGORY = 'MEDROX_ROOM_EVENT';
/** Barva fáze z nastavení nemocnice jako #RRGGBB; cokoli jiného se do zprávy nepošle. */
export function apnsPhaseColor(value: string | null | undefined): string | undefined {
  const color = value?.trim() ?? '';
  if (/^#[\da-f]{6}$/i.test(color)) return color.toUpperCase();
  if (/^#[\da-f]{3}$/i.test(color)) return `#${[...color.slice(1)].map(digit => digit + digit).join('')}`.toUpperCase();
  return undefined;
}
/** Ikona statusu z nastavení nemocnice (název ikony Lucide). Výchozí „activity“ nenese význam, proto se neposílá. */
export function apnsPhaseIcon(value: string | null | undefined): string | undefined {
  const icon = value?.trim().toLowerCase() ?? '';
  return icon.length <= 40 && icon !== 'activity' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(icon) ? icon : undefined;
}
/** Vzhled fáze z nastavení nemocnice pro upozornění na hodinkách. */
export interface ApnsPhaseStyle { color?: string | null; icon?: string | null }
/** No patient names, custom messages or clinical payloads on a locked phone. */
export function apnsPayload(event: PushEvent, sound: boolean, tone?: PushTone, phase?: ApnsPhaseStyle) {
  const soundFile = PUSH_TONES.find(option => option.id === tone)?.file ?? 'default';
  const isPhase = event.kind === 'phase';
  const color = isPhase ? apnsPhaseColor(phase?.color) : undefined;
  const icon = isPhase ? apnsPhaseIcon(phase?.icon) : undefined;
  // Druh fáze podle názvu, stejně jako ikona na kartě sálu v mobilní aplikaci; hodinky podle něj volí ikonu.
  const phaseKind = isPhase ? mobileRoomPhaseVisual({ name: event.label }).kind : undefined;
  return { aps: { alert: { title: event.room_name.slice(0, 120), body: event.label.slice(0, 180) }, ...(sound ? { sound: soundFile } : {}), 'thread-id': `${event.hospital_id}:${event.room_id}`, category: APNS_ROOM_EVENT_CATEGORY },
    roomId: event.room_id, hospitalId: event.hospital_id, eventId: event.id, kind: event.kind, ...(color ? { phaseColor: color } : {}), ...(phaseKind ? { phaseKind } : {}), ...(icon ? { phaseIcon: icon } : {}) };
}
export async function sendApns(token: string, event: PushEvent, sound: boolean, tone?: PushTone, phase?: ApnsPhaseStyle): Promise<{ accepted: boolean; invalidToken: boolean; retry: boolean }> {
  if (!/^[a-f0-9]{64,200}$/i.test(token)) return { accepted: false, invalidToken: true, retry: false };
  const authorization = apnsAuthorization();
  return new Promise(resolve => {
    let client: ClientHttp2Session;
    let done = false;
    const finish = (accepted = false, invalidToken = false, retry = true) => {
      if (done) return; done = true; clearTimeout(timeout); client?.destroy(); resolve({ accepted, invalidToken, retry });
    };
    const timeout = setTimeout(() => finish(), 8000);
    client = connect(process.env.APNS_ENVIRONMENT === 'sandbox' ? 'https://api.sandbox.push.apple.com' : 'https://api.push.apple.com');
    client.on('error', () => finish());
    const req = client.request({ ':method': 'POST', ':path': `/3/device/${token}`, authorization: `bearer ${authorization}`, 'apns-topic': process.env.APNS_BUNDLE_ID!,
      'apns-push-type': 'alert', 'apns-priority': '10', 'apns-expiration': String(Math.floor(Date.now() / 1000) + 300), 'apns-collapse-id': event.id });
    let status = 0;
    req.on('response', headers => { status = Number(headers[':status']); });
    req.on('data', () => {});
    req.on('error', () => finish());
    req.on('end', () => finish(status === 200, status === 410, status === 429 || status >= 500));
    req.end(JSON.stringify(apnsPayload(event, sound, tone, phase)));
  });
}
