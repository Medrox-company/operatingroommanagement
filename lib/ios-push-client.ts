import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { EMPTY_PUSH_PREFERENCES, type PushPreferences } from './push-preferences';

const INSTALLATION_KEY = 'or-ios-push-installation:v1';
const TOKEN_KEY = 'or-ios-push-token:v1';
export function isNativeIosPush() { return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios'; }
export function pushInstallation() {
  const raw = localStorage.getItem(INSTALLATION_KEY);
  if (raw) {
    const value = JSON.parse(raw);
    if (typeof value.id === 'string' && /^[0-9a-f-]{36}$/i.test(value.id) && /^[a-f0-9]{64}$/.test(value.secret)) return value as { id: string; secret: string };
    throw new Error('Identitu tohoto zařízení se nepodařilo načíst.');
  }
  const value = { id: crypto.randomUUID(), secret: Array.from(crypto.getRandomValues(new Uint8Array(32)), n => n.toString(16).padStart(2, '0')).join('') };
  localStorage.setItem(INSTALLATION_KEY, JSON.stringify(value));
  return value;
}
export interface PushScope { userId: string; hospitalId: string }
function headers(scope?: PushScope) {
  const device = pushInstallation();
  return { 'Content-Type': 'application/json', 'X-Push-Installation': device.id, 'X-Push-Proof': device.secret, ...(scope ? { 'X-Push-User': scope.userId, 'X-Push-Hospital': scope.hospitalId } : {}) };
}
export interface PushDeviceSettings { preferences: PushPreferences; enabled: boolean; registered: boolean; configured: boolean }
export async function readPushSettings(signal: AbortSignal | undefined, scope: PushScope): Promise<PushDeviceSettings> {
  const response = await fetch('/api/notifications/push/device', { headers: headers(scope), credentials: 'include', cache: 'no-store', signal });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || 'Nastavení nelze načíst.');
  return body;
}
export async function savePushSettings(preferences: PushPreferences, enabled: boolean, signal: AbortSignal | undefined, scope: PushScope, refresh = false): Promise<PushDeviceSettings> {
  const token = isNativeIosPush() ? localStorage.getItem(TOKEN_KEY) : null;
  const response = await fetch('/api/notifications/push/device', { method: 'PUT', headers: headers(scope), credentials: 'include', signal,
    body: JSON.stringify({ preferences, enabled, token, refresh }) });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || 'Nastavení nelze uložit.');
  return body;
}
/** Register only after a contextual user gesture, or with already granted permission. */
export async function registerIosPush(prompt: boolean, signal?: AbortSignal): Promise<boolean> {
  if (!isNativeIosPush()) return false;
  let permission = await PushNotifications.checkPermissions();
  if (permission.receive === 'prompt' && prompt) permission = await PushNotifications.requestPermissions();
  if (permission.receive !== 'granted' || signal?.aborted) return false;
  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const listeners: Array<{ remove: () => Promise<void> }> = [];
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true; clearTimeout(timer); signal?.removeEventListener('abort', aborted);
      for (const listener of listeners) void listener.remove();
      error ? reject(error) : resolve();
    };
    const aborted = () => finish(new DOMException('Cancelled', 'AbortError'));
    const timer = setTimeout(() => finish(new Error('Registrace iPhonu trvá příliš dlouho. Zkontrolujte připojení a zkuste to znovu.')), 15_000);
    signal?.addEventListener('abort', aborted, { once: true });
    const retain = async (listener: { remove: () => Promise<void> }) => {
      if (settled) await listener.remove(); else listeners.push(listener);
    };
    void (async () => {
      try {
        await retain(await PushNotifications.addListener('registration', ({ value }) => {
          if (settled) return;
          if (signal?.aborted || !/^[a-f0-9]{64,200}$/i.test(value)) { finish(new Error('Registraci zařízení nelze ověřit.')); return; }
          localStorage.setItem(TOKEN_KEY, value); finish();
        }));
        if (settled) return;
        await retain(await PushNotifications.addListener('registrationError', () => finish(new Error('iPhone nelze zaregistrovat u Apple. Zkontrolujte oprávnění aplikace.'))));
        if (signal?.aborted) aborted(); else if (!settled) await PushNotifications.register();
      } catch { finish(new Error('Registrace iOS notifikací se nezdařila.')); }
    })();
  });
  return !signal?.aborted;
}
export async function disconnectIosPush(stopSession = false) {
  if (!isNativeIosPush()) return;
  if (stopSession) window.dispatchEvent(new Event('iosPushDisconnecting'));
  else window.dispatchEvent(new Event('iosPushRegistrationCancelled'));
  try { await fetch('/api/notifications/push/device', { method: 'DELETE', headers: headers(), credentials: 'include', signal: AbortSignal.timeout(5000) }); } catch { /* APNs unregister also stops this installation locally. */ }
  try { await PushNotifications.unregister(); await PushNotifications.removeAllDeliveredNotifications(); } catch { /* The next authenticated bootstrap retries device binding. */ }
  localStorage.removeItem(TOKEN_KEY);
}
export { EMPTY_PUSH_PREFERENCES };
