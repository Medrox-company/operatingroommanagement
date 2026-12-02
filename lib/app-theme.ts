export type AppTheme = 'dark' | 'light';

const storageKey = 'or-app-theme';
// Legacy preferences have no timestamps. Prefer the previously shared desktop choice.
const themeKeys = [
  storageKey,
  'medrox-astra-appearance:v1',
  'medrox-timeline-appearance:v1',
  'medrox-operativity-appearance:v1',
  'medrox-alerts-appearance:v1',
  'or-mobile-theme',
];

export function isAppTheme(value: unknown): value is AppTheme {
  return value === 'dark' || value === 'light';
}

function applyAppTheme(theme: AppTheme) {
  const root = document.documentElement;
  root.dataset.appTheme = theme;
  root.classList.toggle('m-dark', theme === 'dark');
}

export function getAppTheme(): AppTheme {
  return document.documentElement.dataset.appTheme === 'light' ? 'light' : 'dark';
}

export function syncStoredAppTheme() {
  try {
    for (const key of themeKeys) {
      const stored = window.localStorage.getItem(key);
      if (isAppTheme(stored)) {
        applyAppTheme(stored);
        return;
      }
    }
    applyAppTheme('dark');
  } catch { applyAppTheme(getAppTheme()); }
}

export function syncAppThemeAcrossTabs() {
  const onStorage = (event: StorageEvent) => {
    if (event.key === storageKey || event.key === null) syncStoredAppTheme();
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}

export function setAppTheme(theme: AppTheme) {
  applyAppTheme(theme);
  try { window.localStorage.setItem(storageKey, theme); } catch { /* The active document retains the choice. */ }
}

export function toggleAppTheme() {
  setAppTheme(getAppTheme() === 'light' ? 'dark' : 'light');
}

// Web entrypoint applies the same precedence before the app first paints.
export const appThemeScript = `(()=>{let theme='dark';try{for(const key of ${JSON.stringify(themeKeys)}){const value=localStorage.getItem(key);if(value==='light'||value==='dark'){theme=value;break}}}catch{}const root=document.documentElement;root.dataset.appTheme=theme;root.classList.toggle('m-dark',theme==='dark')})();`;
