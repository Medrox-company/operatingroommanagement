'use client';

import * as React from 'react';
import { Toaster as SonnerToaster, toast as sonnerToast } from 'sonner';
import { useAppLanguage } from '../../contexts/LanguageContext';
import { tr } from '../../lib/i18n/translate';

function TranslatedMessage({ text }: { text: string }) {
  useAppLanguage();
  return <>{tr(text)}</>;
}
const message = (value: unknown): any => typeof value === 'string'
  ? <TranslatedMessage text={value} />
  : typeof value === 'function' ? (...args: unknown[]) => message(value(...args)) : value;
const options = (data: any) => !data ? data : ({ ...data,
  ...(data.description !== undefined ? { description: message(data.description) } : {}),
  ...Object.fromEntries(['action', 'cancel'].filter(key => data[key] && !React.isValidElement(data[key]) && typeof data[key] === 'object')
    .map(key => [key, { ...data[key], label: message(data[key].label) }])),
});
const methods = new Set(['success', 'error', 'warning', 'info', 'loading', 'message']);
/** Preserve Sonner's IDs, callbacks and promise data; translate presentation only. */
const toast = new Proxy(sonnerToast, {
  apply(target, thisArg, args) { return Reflect.apply(target, thisArg, [message(args[0]), options(args[1])]); },
  get(target, key, receiver) {
    const value = Reflect.get(target, key, receiver);
    if (methods.has(String(key))) return (text: unknown, data?: unknown) => value(message(text), options(data));
    if (key === 'promise') return (promise: unknown, data: any) => value(promise, { ...options(data),
      loading: message(data?.loading), success: message(data?.success), error: message(data?.error),
    });
    return value;
  },
}) as typeof sonnerToast;

/**
 * Toast notifikace (Sonner) sladěné s tmavým glass designem aplikace.
 *
 * Použití:
 *   1. Jednou vlož <AppToaster /> do kořene aplikace (App.tsx).
 *   2. Kdekoliv volej:
 *        import { toast } from '@/components/ui/toast';
 *        toast.success('Sál uložen');
 *        toast.error('Nepodařilo se uložit');
 */
export const AppToaster: React.FC = () => (
  <SonnerToaster
    position="top-center"
    theme="dark"
    richColors
    closeButton
    toastOptions={{
      style: {
        background: 'rgba(11,18,32,0.95)',
        border: '1px solid rgba(255,255,255,0.12)',
        color: '#fff',
        backdropFilter: 'blur(16px)',
      },
    }}
  />
);

export { toast };
