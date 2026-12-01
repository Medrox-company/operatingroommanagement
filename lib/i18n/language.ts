export const APP_LANGUAGES = ['cs', 'en', 'de'] as const;
export type AppLanguage = typeof APP_LANGUAGES[number];
export const LANGUAGE_STORAGE_KEY = 'or-app-language';
const locales = { cs: 'cs-CZ', en: 'en-GB', de: 'de-DE' } as const;
let language: AppLanguage = 'cs';
const listeners = new Set<() => void>();

export const isAppLanguage = (value: unknown): value is AppLanguage => APP_LANGUAGES.includes(value as AppLanguage);
export const getAppLanguage = () => language;
export const getAppLocale = () => locales[language];
export const formatFixed = (value: number, digits = 0) => language === 'cs' ? value.toFixed(digits)
  : value.toLocaleString(getAppLocale(), { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false });
export function weekdayLabel(value: string) {
  const index = ['po', 'út', 'st', 'čt', 'pá', 'so', 'ne'].indexOf(value.toLocaleLowerCase('cs'));
  if (index < 0 || language === 'cs') return value;
  const label = (language === 'en' ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] : ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'])[index];
  return value === value.toUpperCase() ? label.toUpperCase() : label;
}
export const getServerLanguage = (): AppLanguage => 'cs';
export function subscribeLanguage(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function setAppLanguage(next: AppLanguage, persist = true) {
  if (!isAppLanguage(next) || typeof window === 'undefined') return;
  if (persist) {
    try { window.localStorage.setItem(LANGUAGE_STORAGE_KEY, next); } catch { /* The choice still applies for this session. */ }
  }
  if (next === language) return;
  language = next;
  for (const listener of listeners) listener();
  window.dispatchEvent(new CustomEvent('or-language-change', { detail: next }));
}
