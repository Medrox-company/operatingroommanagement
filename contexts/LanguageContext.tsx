'use client';
import React, { useEffect, useLayoutEffect, useSyncExternalStore } from 'react';
import { getAppLanguage, getServerLanguage, isAppLanguage, LANGUAGE_STORAGE_KEY, setAppLanguage, subscribeLanguage } from '../lib/i18n/language';
import { translateText } from '../lib/i18n/translate';

export function useAppLanguage() {
  return useSyncExternalStore(subscribeLanguage, getAppLanguage, getServerLanguage);
}

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const language = useAppLanguage();
  useLayoutEffect(() => {
    try {
      const stored = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
      if (isAppLanguage(stored)) setAppLanguage(stored, false);
    } catch { /* Czech remains the default when storage is unavailable. */ }
    const changed = (event: StorageEvent) => {
      if (event.key === LANGUAGE_STORAGE_KEY) setAppLanguage(isAppLanguage(event.newValue) ? event.newValue : 'cs', false);
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, []);
  useLayoutEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dataset.language = language;
  }, [language]);
  useEffect(() => {
    document.title = `${translateText('Operační sály', language)} · OperatingRoom`;
  }, [language]);
  return <>{children}</>;
}
