import React from 'react';
import { createRoot } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { Keyboard } from '@capacitor/keyboard';
import { StatusBar, Style } from '@capacitor/status-bar';
import App from '../App';
import '../app/globals.css';
import { installNativeApiBridge } from './native-api';
import { captureNativeGoogleCallback } from '../lib/auth/native-google-client';
import { captureNativeHospitalSsoCallback } from '../lib/auth/native-hospital-sso';
import { syncStoredAppTheme } from '../lib/app-theme';

syncStoredAppTheme();

document.documentElement.dataset.appDesign='cliniq';

installNativeApiBridge();

if (Capacitor.isNativePlatform()) {
  const syncStatusBarStyle = () => {
    // Capacitor's enum describes the background: Dark renders light system
    // icons, while Light renders dark system icons.
    const darkMode = document.documentElement.classList.contains('m-dark');
    void StatusBar.setStyle({ style: darkMode ? Style.Dark : Style.Light });
  };

  syncStatusBarStyle();
  const themeObserver = new MutationObserver(syncStatusBarStyle);
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class'],
  });
  void Keyboard.setAccessoryBarVisible({ isVisible: true });
  void CapacitorApp.addListener('appStateChange', ({ isActive }) => {
    if (isActive) {
      syncStatusBarStyle();
      window.dispatchEvent(new Event('nativeAppResumed'));
    }
  });
  document.documentElement.classList.add('capacitor-native');

  const platform = Capacitor.getPlatform();
  document.documentElement.classList.add(`platform-${platform}`);

  // Capture browser returns before React mounts, including on a cold start.
  const captureAuthCallback = (url: string) => {
    if (captureNativeHospitalSsoCallback(url)) return;
    if (platform === 'ios') captureNativeGoogleCallback(url);
  };
  void CapacitorApp.addListener('appUrlOpen', ({ url }) => captureAuthCallback(url));
  void CapacitorApp.getLaunchUrl().then(launch => {
    if (launch?.url) captureAuthCallback(launch.url);
  });

  if (platform === 'android') {
    /* Hardwarové tlačítko Zpět: nejdřív zavře otevřený detail/overlay
       (komponenty na `nativeBackButton` reagují voláním preventDefault),
       teprve pak jde o krok zpět v historii; na kořeni aplikaci ukončí. */
    void CapacitorApp.addListener('backButton', ({ canGoBack }) => {
      const handled = !window.dispatchEvent(
        new CustomEvent('nativeBackButton', { cancelable: true }),
      );
      if (handled) return;
      if (canGoBack) window.history.back();
      else void CapacitorApp.exitApp();
    });
  }
}

const root = document.getElementById('root');
if (!root) throw new Error('Kořen aplikace nebyl nalezen');
createRoot(root).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
