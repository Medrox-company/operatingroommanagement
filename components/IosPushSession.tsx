'use client';
import { useEffect, useRef } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { PushNotifications } from '@capacitor/push-notifications';
import { isNativeIosPush, readPushSettings, registerIosPush, savePushSettings } from '../lib/ios-push-client';

/** Mounted only inside an authenticated, authorized hospital workspace. */
export default function IosPushSession({ userId, hospitalId, onOpenRoom }: { userId: string; hospitalId: string; onOpenRoom: (roomId: string) => void }) {
  const open = useRef(onOpenRoom); open.current = onOpenRoom;
  useEffect(() => {
    if (!isNativeIosPush()) return;
    let disposed = false;
    let controller: AbortController | undefined;
    const refresh = async () => {
      controller?.abort(); controller = new AbortController(); const signal = controller.signal;
      try {
        const settings = await readPushSettings(signal, { userId, hospitalId });
        const enabled = settings.enabled && await registerIosPush(false, signal);
        if (!disposed && !signal.aborted) await savePushSettings(settings.preferences, enabled, signal, { userId, hospitalId }, true);
      } catch { /* Settings screen reports unavailable delivery. No fake fallback alerts. */ }
    };
    const disconnecting = () => { disposed = true; controller?.abort(); };
    const cancelRegistration = () => controller?.abort();
    window.addEventListener('iosPushDisconnecting', disconnecting);
    window.addEventListener('iosPushRegistrationCancelled', cancelRegistration);
    const action = PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
      const data = notification.data;
      if (!disposed && data?.hospitalId === hospitalId && typeof data.roomId === 'string' && data.roomId.length <= 200) open.current(data.roomId);
    });
    const resume = CapacitorApp.addListener('appStateChange', ({ isActive }) => { if (isActive) void refresh(); });
    void refresh();
    return () => { window.removeEventListener('iosPushDisconnecting', disconnecting); window.removeEventListener('iosPushRegistrationCancelled', cancelRegistration); disposed = true; controller?.abort(); void action.then(h => h.remove()); void resume.then(h => h.remove()); };
  }, [userId, hospitalId]);
  return null;
}
