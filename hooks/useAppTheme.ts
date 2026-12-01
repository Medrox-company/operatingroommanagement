'use client';

import { useSyncExternalStore } from 'react';
import { getAppTheme, type AppTheme } from '../lib/app-theme';

function subscribe(notify: () => void) {
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-app-theme'] });
  return () => observer.disconnect();
}

const serverTheme = (): AppTheme => 'dark';

export function useAppTheme() {
  return useSyncExternalStore(subscribe, getAppTheme, serverTheme);
}
