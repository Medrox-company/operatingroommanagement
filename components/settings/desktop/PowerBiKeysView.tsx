'use client';
import React, { useCallback, useEffect, useId, useState } from 'react';
import { BarChart3, Check, Copy, KeyRound, Loader2, RotateCcw, ShieldOff } from 'lucide-react';
import { t, tr } from '../../../lib/i18n/translate';
import { getAppLocale } from '../../../lib/i18n/language';
import { FinanceTable, number } from '../../statistics/FinanceDashboard';
import controls from '../../alerts/alerts-dashboard.module.css';
import financeStyles from '../../statistics/finance-dashboard.module.css';
import tableStyles from '../../statistics/room-metrics-table.module.css';
import rateStyles from '../../statistics/finance-rates.module.css';
import styles from './settings-desktop.module.css';

export interface PowerBiKeyItem {
  id: string; label: string; hint: string; createdAt: string; createdByName: string | null; revokedAt: string | null; lastUsedAt: string | null;
}
interface KeysState { configured: boolean; keys: PowerBiKeyItem[]; envKeys: number; maxActive: number }

const ENDPOINT_PATH = '/api/statistics/powerbi';
/** Adresa pro Power BI; v nativní aplikaci není origin webová adresa, proto produkční doména. */
export function powerBiEndpoint(): string {
  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  return `${/^https?:\/\//.test(origin) ? origin : 'https://operatingroom.eu'}${ENDPOINT_PATH}`;
}
const when = (value: string | null) => value ? new Date(value).toLocaleString(getAppLocale(), { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : null;

async function request(method: 'GET' | 'POST' | 'DELETE', hospitalId: string, body?: Record<string, unknown>) {
  const url = method === 'GET' ? `/api/admin/powerbi-keys?hospitalId=${encodeURIComponent(hospitalId)}` : '/api/admin/powerbi-keys';
  const response = await fetch(url, {
    method, credentials: 'include', cache: 'no-store',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify({ hospitalId, ...body }) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data?.error === 'string' ? data.error : 'Požadavek se nepodařilo dokončit.');
  return data;
}

/**
 * Klíče pro Power BI vybraného zařízení. Klíč se ukáže jen jednou po
 * vytvoření; aplikace pak zná jen jeho otisk a poslední 4 znaky.
 */
export function PowerBiKeysView({ hospitalId, hospitalName }: { hospitalId: string; hospitalName?: string | null }) {
  const labelId = useId();
  const [state, setState] = useState<KeysState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [created, setCreated] = useState<{ key: string; label: string } | null>(null);
  const [copied, setCopied] = useState<'key' | 'url' | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await request('GET', hospitalId);
      setState({ configured: data.configured === true, keys: Array.isArray(data.keys) ? data.keys : [], envKeys: Number(data.envKeys) || 0, maxActive: Number(data.maxActive) || 5 });
    } catch (cause) {
      setState(null);
      setError(cause instanceof Error ? cause.message : 'Klíče se nepodařilo načíst.');
    } finally {
      setLoading(false);
    }
  }, [hospitalId]);

  useEffect(() => { setCreated(null); setConfirmId(null); void load(); }, [load]);

  const active = state?.keys.filter(key => !key.revokedAt) ?? [];
  const cleanLabel = label.trim();
  const canCreate = Boolean(state?.configured) && !busy && cleanLabel.length > 0 && active.length < (state?.maxActive ?? 5);

  const create = async () => {
    if (!canCreate) return;
    setBusy('create');
    setError(null);
    try {
      const data = await request('POST', hospitalId, { label: cleanLabel });
      setCreated({ key: String(data.key), label: cleanLabel });
      setCopied(null);
      setLabel('');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Klíč se nepodařilo vytvořit.');
    } finally {
      setBusy(null);
    }
  };

  const revoke = async (id: string) => {
    setBusy(id);
    setError(null);
    try {
      await request('DELETE', hospitalId, { id });
      setConfirmId(null);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Klíč se nepodařilo zneplatnit.');
    } finally {
      setBusy(null);
    }
  };

  const copy = async (what: 'key' | 'url', value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(what);
    } catch {
      setError('Schránka není dostupná. Označte text a zkopírujte ho ručně.');
    }
  };

  const envNote = state && state.envKeys > 0 ? t('Další platné klíče ({0}) jsou v proměnné prostředí Vercelu a spravují se tam.', number(state.envKeys)) : undefined;

  return <section className={styles.block} aria-label={tr('Napojení na Power BI')}>
    {created && <div className={financeStyles.status} role="status">
      <p><strong>{t('Klíč „{0}“ je vytvořený.', created.label)}</strong> {tr('Zkopírujte ho teď a předejte správci Power BI. Po zavření tohoto okna ho už aplikace nezobrazí — zná jen jeho otisk.')}</p>
      <div className={styles.secretRow}>
        <input readOnly className={styles.secret} aria-label={tr('Klíč pro Power BI')} value={created.key} onFocus={event => event.currentTarget.select()} />
        <button type="button" className={controls.secondary} onClick={() => void copy('key', created.key)}>{copied === 'key' ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}{tr(copied === 'key' ? 'Zkopírováno' : 'Kopírovat klíč')}</button>
      </div>
      <div className={styles.secretRow}>
        <input readOnly className={styles.secret} aria-label={tr('Adresa pro Power BI')} value={powerBiEndpoint()} onFocus={event => event.currentTarget.select()} />
        <button type="button" className={controls.secondary} onClick={() => void copy('url', powerBiEndpoint())}>{copied === 'url' ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}{tr(copied === 'url' ? 'Zkopírováno' : 'Kopírovat adresu')}</button>
      </div>
      <p>{tr('V Power BI zvolte Získat data → Web, ověření Základní: uživatelské jméno libovolné, heslo = klíč.')}</p>
      <button type="button" onClick={() => setCreated(null)}>{tr('Hotovo, klíč mám uložený')}</button>
    </div>}

    {error && <div className={financeStyles.status}><p role="alert">{tr(error)}</p>{!state && <button type="button" onClick={() => void load()}>{tr('Zkusit znovu')}</button>}</div>}

    {loading && !state ? <div className={financeStyles.status} role="status"><p className={controls.loading}><Loader2 size={16} className={controls.spin} aria-hidden="true" />{tr('Načítám klíče…')}</p></div>
      : state && !state.configured ? <div className={financeStyles.status}>
        <p><strong>{tr('Správa klíčů v aplikaci zatím není aktivní.')}</strong> {tr('V databázi chybí tabulka klíčů. Spusťte scripts/24-powerbi-keys.sql.')}</p>
        {envNote && <p>{envNote}</p>}
      </div>
      : state && <>
        <div className={styles.secretRow}>
          <span className={styles.inputCell}><input id={labelId} type="text" maxLength={80} aria-label={tr('Název nového klíče')} placeholder={tr('Název klíče, např. Power BI – vedení')} value={label} disabled={Boolean(busy)}
            onChange={event => setLabel(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') void create(); }} /></span>
          <button type="button" className={controls.primary} disabled={!canCreate} onClick={() => void create()}>{busy === 'create' ? <Loader2 size={15} className={controls.spin} aria-hidden="true" /> : <KeyRound size={15} aria-hidden="true" />}{tr('Vytvořit klíč')}</button>
        </div>
        {active.length >= state.maxActive && <p className={controls.hint}>{t('Zařízení má {0} platných klíčů, víc jich mít nemůže. Nejdřív zneplatněte nepoužívaný klíč.', number(state.maxActive))}</p>}
        <div className={styles.table}><FinanceTable title="Klíče pro Power BI" colSpan={6} isEmpty={state.keys.length === 0} emptyText="Zařízení zatím nemá žádný klíč vytvořený v aplikaci."
          note={t('Klíč otevírá jen agregované statistiky zařízení {0}, bez osobních údajů. Aplikace uchovává pouze otisk klíče.', hospitalName || '')} extra={envNote}
          head={<><th scope="col" className={tableStyles.identity}>{tr('Název')}</th><th scope="col" className={rateStyles.text}>{tr('Klíč')}</th><th scope="col" className={rateStyles.text}>{tr('Vytvořeno')}</th><th scope="col" className={rateStyles.text}>{tr('Poslední použití')}</th><th scope="col" className={rateStyles.text}>{tr('Stav')}</th>
            <th scope="col" className={styles.keyAction}><span className={styles.actionHead}>{tr('Akce')}<button type="button" className={styles.refresh} aria-label={tr('Obnovit')} title={tr('Obnovit')} onClick={() => void load()}><RotateCcw size={13} aria-hidden="true" /></button></span></th></>}>
          {state.keys.map(key => <tr key={key.id} data-off={key.revokedAt ? true : undefined}>
            <th scope="row" className={tableStyles.identity}><span className={styles.name}>{key.label}</span></th>
            <td className={rateStyles.text}><code>…{key.hint}</code></td>
            <td className={rateStyles.text}>{when(key.createdAt)}{key.createdByName && <small>{key.createdByName}</small>}</td>
            <td className={rateStyles.text}>{when(key.lastUsedAt) ?? tr('Zatím nepoužit')}</td>
            <td className={rateStyles.text}>{key.revokedAt ? <>{tr('Zneplatněn')}<small>{when(key.revokedAt)}</small></> : <span className={rateStyles.state}>{tr('Platný')}</span>}</td>
            <td className={styles.keyAction}>{!key.revokedAt && (confirmId === key.id
              ? <span className={rateStyles.buttons}><button type="button" disabled={busy === key.id} onClick={() => void revoke(key.id)}>{busy === key.id ? <Loader2 size={13} className={controls.spin} aria-hidden="true" /> : <ShieldOff size={13} aria-hidden="true" />}{tr('Opravdu zneplatnit')}</button><button type="button" onClick={() => setConfirmId(null)}>{tr('Zrušit')}</button></span>
              : <span className={rateStyles.buttons}><button type="button" disabled={Boolean(busy)} onClick={() => setConfirmId(key.id)}><ShieldOff size={13} aria-hidden="true" />{tr('Zneplatnit')}</button></span>)}</td>
          </tr>)}
        </FinanceTable></div>
        <p className={controls.hint}><BarChart3 size={12} aria-hidden="true" />{t('Adresa pro Power BI: {0} · zneplatnění platí okamžitě.', powerBiEndpoint())}</p>
      </>}
  </section>;
}
