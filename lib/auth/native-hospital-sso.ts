'use client';

import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';

export const NATIVE_HOSPITAL_SSO_CALLBACK_EVENT = 'ormNativeHospitalSsoCallback';

const TRANSACTION_KEY = 'orm-native-hospital-sso';
const TRANSACTION_TTL_MS = 10 * 60 * 1000;

interface Transaction {
  state: string;
  transaction: string;
  hospitalId: string;
  expiresAt: number;
}

interface HospitalSsoCallback {
  attempt: Transaction;
  code: string | null;
  iss?: string;
}

let activeTransaction: Transaction | null = null;
let pendingCallback: HospitalSsoCallback | null = null;

export function isNativeHospitalSsoPlatform(): boolean {
  return Capacitor.isNativePlatform();
}

function isBoundedString(value: unknown, length: number): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= length;
}

function saveTransaction(value: Transaction | null) {
  activeTransaction = value;
  try {
    if (value) window.localStorage.setItem(TRANSACTION_KEY, JSON.stringify(value));
    else window.localStorage.removeItem(TRANSACTION_KEY);
  } catch {
    // The in-memory copy lets this WebView complete the flow without storage.
  }
}

function readTransaction(): Transaction | null {
  let value = activeTransaction;
  if (!value) {
    try {
      value = JSON.parse(window.localStorage.getItem(TRANSACTION_KEY) ?? 'null') as Transaction | null;
    } catch {
      return null;
    }
  }
  if (!value) return null;
  if (
    !isBoundedString(value.state, 256)
    || !isBoundedString(value.transaction, 8192)
    || !isBoundedString(value.hospitalId, 100)
    || !Number.isFinite(value.expiresAt)
    || value.expiresAt <= Date.now()
  ) {
    saveTransaction(null);
    return null;
  }
  return value;
}

/** Returns true for hospital callbacks even when rejected, so Google never handles them. */
export function captureNativeHospitalSsoCallback(rawUrl: string): boolean {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return false;
  }
  const params = url.searchParams;
  if (
    url.protocol !== 'com.operatingroom.app:'
    || url.hostname !== 'auth'
    || !['/callback', '/callback/'].includes(url.pathname)
    || !params.getAll('provider').includes('hospital-sso')
  ) {
    return false;
  }

  if (pendingCallback || url.username || url.password || url.port || url.hash) return true;
  if (['provider', 'state', 'code', 'error', 'iss'].some(key => params.getAll(key).length > 1)) return true;
  const attempt = readTransaction();
  if (!attempt || params.get('state') !== attempt.state) return true;
  const code = params.get('code');
  const error = params.get('error');
  const iss = params.get('iss');
  const canceled = error === '1' && code === null;
  const authorized = error === null && isBoundedString(code, 8192);
  if (!canceled && !authorized) return true;
  if (iss !== null && !isBoundedString(iss, 2048)) return true;

  pendingCallback = { attempt, code, ...(iss === null ? {} : { iss }) };
  window.dispatchEvent(new Event(NATIVE_HOSPITAL_SSO_CALLBACK_EVENT));
  void Browser.close().catch(() => undefined);
  return true;
}

export function consumeNativeHospitalSsoCallback(): HospitalSsoCallback | null {
  const callback = pendingCallback;
  if (!callback) return null;
  pendingCallback = null;
  const attempt = readTransaction();
  if (!attempt || attempt.state !== callback.attempt.state) return null;
  saveTransaction(null);
  return callback;
}

export async function startNativeHospitalSso(hospitalId: string) {
  pendingCallback = null;
  saveTransaction(null);
  const response = await fetch('/api/auth/hospital-sso/native/start', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hospitalId }),
  });
  if (!response.ok) throw new Error('Hospital sign-in could not be started.');

  const result = await response.json();
  if (
    !isBoundedString(result?.authorizationUrl, 8192)
    || !isBoundedString(result?.state, 256)
    || !isBoundedString(result?.transaction, 8192)
  ) {
    throw new Error('Invalid hospital sign-in response.');
  }
  const url = new URL(result.authorizationUrl);
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) {
    throw new Error('Invalid hospital sign-in URL.');
  }

  saveTransaction({
    state: result.state,
    transaction: result.transaction,
    hospitalId,
    expiresAt: Date.now() + TRANSACTION_TTL_MS,
  });
  try {
    await Browser.open({ url: url.href, presentationStyle: 'fullscreen', toolbarColor: '#07162B' });
  } catch (error) {
    saveTransaction(null);
    throw error;
  }
}

export async function finishNativeHospitalSso(callback: HospitalSsoCallback): Promise<'success' | 'failed' | 'denied'> {
  if (!callback.code) return 'failed';
  const { state, transaction } = callback.attempt;
  try {
    const response = await fetch('/api/auth/hospital-sso/native/finish', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: callback.code, state, transaction, iss: callback.iss }),
    });
    if (response.status === 403) return 'denied';
    if (!response.ok) return 'failed';
    const result = await response.json();
    return result?.success === true ? 'success' : 'failed';
  } catch {
    return 'failed';
  }
}
