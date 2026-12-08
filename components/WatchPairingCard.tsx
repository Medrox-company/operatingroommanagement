'use client';

import { t, tr } from '../lib/i18n/translate';
import { getAppLocale } from '../lib/i18n/language';
import React, { useEffect, useState } from 'react';
import { ChevronDown, Info, Loader2, Watch } from 'lucide-react';
import { useHospital } from '../contexts/HospitalContext';

/**
 * Párování aplikace Apple Watch (Upozornění → Apple Watch).
 *
 * Hodinky ukážou šestimístný kód, uživatel ho zadá sem a hodinky dostanou
 * vlastní klíč k jeho účtu a k nemocnici, ve které je právě přihlášený
 * (app/api/watch). Seznam ukazuje spárované hodinky s možností odpojení.
 */

interface WatchDevice {
  id: string;
  label: string;
  createdAt: string;
  expiresAt: string;
  lastUsedAt: string | null;
}

type LoadState =
  | { kind: 'loading' }
  | { kind: 'ready'; devices: WatchDevice[] }
  | { kind: 'unavailable' }
  | { kind: 'error' };

async function readError(response: Response, fallback: string): Promise<string> {
  try {
    const body = await response.json() as { error?: unknown };
    return typeof body.error === 'string' && body.error ? body.error : fallback;
  } catch {
    return fallback;
  }
}

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleDateString(getAppLocale(), { day: 'numeric', month: 'numeric', year: 'numeric' });
}

export function WatchPairingCard() {
  const { activeHospitalId } = useHospital();
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!activeHospitalId) return;
    const controller = new AbortController();
    setState({ kind: 'loading' });
    fetch('/api/watch/devices', { credentials: 'include', cache: 'no-store', signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('load');
        const body = await response.json() as { available?: boolean; devices?: WatchDevice[] };
        setState(body.available === false ? { kind: 'unavailable' } : { kind: 'ready', devices: Array.isArray(body.devices) ? body.devices : [] });
      })
      .catch(() => { if (!controller.signal.aborted) setState({ kind: 'error' }); });
    return () => controller.abort();
  }, [activeHospitalId, reload]);

  const pair = async () => {
    const value = code.replace(/\s+/g, '');
    if (!/^\d{6}$/.test(value)) {
      setMessage({ tone: 'error', text: String(tr('Zadejte šestimístný kód z hodinek.')) });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch('/api/watch/pair/confirm', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: value, label: 'Apple Watch' }),
      });
      if (!response.ok) {
        setMessage({ tone: 'error', text: await readError(response, String(tr('Hodinky se nepodařilo spárovat.'))) });
        return;
      }
      setCode('');
      setMessage({ tone: 'success', text: String(tr('Kód potvrzen. Hodinky se za chvíli spárují.')) });
      // Hodinky si klíč vyzvednou během několika sekund; pak se objeví v seznamu.
      window.setTimeout(() => setReload(n => n + 1), 4000);
    } catch {
      setMessage({ tone: 'error', text: String(tr('Hodinky se nepodařilo spárovat.')) });
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async (device: WatchDevice) => {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/watch/devices?id=${encodeURIComponent(device.id)}`, { method: 'DELETE', credentials: 'include' });
      if (!response.ok && response.status !== 404) {
        setMessage({ tone: 'error', text: await readError(response, String(tr('Odpojení hodinek nelze potvrdit.'))) });
        return;
      }
      setMessage({ tone: 'success', text: String(tr('Hodinky jsou odpojené.')) });
      setReload(n => n + 1);
    } catch {
      setMessage({ tone: 'error', text: String(tr('Odpojení hodinek nelze potvrdit.')) });
    } finally {
      setBusy(false);
    }
  };

  const devices = state.kind === 'ready' ? state.devices : [];
  const status = state.kind === 'loading' ? tr('Načítám…')
    : state.kind === 'unavailable' ? tr('Zatím nedostupné')
      : state.kind === 'error' ? tr('Nelze načíst')
        : devices.length > 0 ? t('Spárováno: {0}', devices.length) : tr('Nespárováno');

  return <details className="push-delivery push-watch">
    <summary><Watch size={20} strokeWidth={1.6} aria-hidden="true" /><span>{tr('Apple Watch')}<small>{status}</small></span><ChevronDown size={17} aria-hidden="true" /></summary>
    <section className="push-device push-watch-card m-unified-card" aria-label={tr('Spárování Apple Watch')}>
      <div className="push-device-note"><Info size={15} aria-hidden="true" /><p>{tr('Na hodinkách otevřete Operatingroom a zadejte sem kód, který ukážou. Hodinky pak uvidí fáze sálů a mohou posunout sál na další fázi. Spárování platí 30 dní.')}</p></div>
      {state.kind === 'unavailable' && <p className="push-context-note" role="status">{tr('Ovládání z hodinek ještě není v databázi zapnuté.')}</p>}
      {state.kind === 'error' && <button type="button" className="push-button" onClick={() => setReload(n => n + 1)}>{tr('Zkusit znovu načíst')}</button>}
      {state.kind === 'ready' && <form className="push-watch-form" onSubmit={event => { event.preventDefault(); void pair(); }}>
        <label className="push-watch-code">
          <span>{tr('Kód z hodinek')}</span>
          <input type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]*" maxLength={7}
            placeholder="000000" value={code} disabled={busy}
            onChange={event => setCode(event.target.value.replace(/[^\d ]/g, ''))} />
        </label>
        <button type="submit" className="push-button push-button-primary" disabled={busy || code.replace(/\s+/g, '').length !== 6}>
          {busy ? <Loader2 size={16} className="push-loading" aria-hidden="true" /> : <Watch size={16} aria-hidden="true" />}{tr('Spárovat hodinky')}
        </button>
      </form>}
      {message && <p className={`push-watch-message${message.tone === 'error' ? ' push-error' : ''}`} role={message.tone === 'error' ? 'alert' : 'status'}>{tr(message.text)}</p>}
      {devices.length > 0 && <ul className="push-watch-list" aria-label={tr('Spárované hodinky')}>
        {devices.map(device => <li key={device.id}>
          <div><strong>{device.label}</strong><small>{t('Spárováno {0} · platí do {1}', formatDate(device.createdAt), formatDate(device.expiresAt))}</small></div>
          <button type="button" className="push-text-button push-remove" disabled={busy} aria-label={t('Odpojit: {0}', device.label)} onClick={() => void disconnect(device)}>{tr('Odpojit')}</button>
        </li>)}
      </ul>}
    </section>
  </details>;
}
