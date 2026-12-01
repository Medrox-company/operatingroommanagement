'use client';
import React from 'react';
import { Check, Loader2, Pencil, RotateCcw, Trash2, X } from 'lucide-react';
import { t, tr } from '../../../lib/i18n/translate';
import { getAppLocale } from '../../../lib/i18n/language';
import { FinanceTable, number } from '../../statistics/FinanceDashboard';
import { formatLastSeen, isDeviceOnline, useDevices } from '../DevicesSettingsPanel';
import controls from '../../alerts/alerts-dashboard.module.css';
import financeStyles from '../../statistics/finance-dashboard.module.css';
import tableStyles from '../../statistics/room-metrics-table.module.css';
import rateStyles from '../../statistics/finance-rates.module.css';
import { Switch } from './SettingsShell';
import styles from './settings-desktop.module.css';

type DevicesModel = ReturnType<typeof useDevices>;

/** Registrovaná zařízení s vlastním načtením dat (Nastavení systému). */
export function DevicesTable() {
  return <DevicesTableView model={useDevices()} />;
}

/** Tabulka zařízení nad sdílenými daty; filtr nemění souhrn v patičce. */
export function DevicesTableView({ model, filter }: { model: DevicesModel; filter?: (device: DevicesModel['devices'][number]) => boolean }) {
  const { devices: all, loading, error, currentDeviceId, editingId, editName, stats, setEditingId, setEditName, fetchDevices, handleToggleActive, handleRename, handleDelete } = model;
  const devices = filter ? all.filter(filter) : all;
  const cancel = () => { setEditingId(null); setEditName(''); };
  return <section className={styles.block} aria-label={tr('Správa zařízení')}>
    {error && <div className={financeStyles.status}><p role="alert">{tr(error)}</p><button type="button" onClick={() => void fetchDevices()}>{tr('Zkusit znovu')}</button></div>}
    {loading ? <div className={financeStyles.status} role="status"><p className={controls.loading}><Loader2 size={16} className={controls.spin} aria-hidden="true" />{tr('Načítám zařízení…')}</p></div>
      : <div className={styles.table}><FinanceTable title="Správa zařízení" note="Online zařízení byla aktivní v posledních 5 minutách · zařízení se zaregistruje při prvním přístupu do aplikace." colSpan={6} isEmpty={devices.length === 0} emptyText={all.length === 0 ? 'Zatím nebyla registrována žádná zařízení' : 'Žádné zařízení neodpovídá filtru.'}
        head={<><th scope="col" className={tableStyles.identity}>{tr('Zařízení')}</th><th scope="col" className={rateStyles.text}>{tr('Platforma')}</th><th scope="col" className={rateStyles.text}>{tr('Naposledy')}</th><th scope="col" className={rateStyles.text}>{tr('Registrace')}</th><th scope="col" className={styles.center}>{tr('Aktivní')}</th><th scope="col" className={styles.action}><span className={styles.actionHead}>{tr('Úprava')}<button type="button" className={styles.refresh} aria-label={tr('Obnovit')} title={tr('Obnovit')} onClick={() => void fetchDevices()}><RotateCcw size={13} aria-hidden="true" /></button></span></th></>}
        foot={<><th scope="row" className={tableStyles.identity}>{tr('Celkem')}</th><td className={rateStyles.text}>{t('{0} zařízení', number(stats.total))}</td><td className={rateStyles.text}>{tr('Online')}: {number(stats.online)}</td><td className={rateStyles.text}>{tr('PWA')}: {number(stats.pwa)}</td><td className={styles.center}>{number(stats.active)}</td><td /></>}>
        {devices.map(device => <tr key={device.id} data-off={!device.is_active || undefined}>
          <th scope="row" className={tableStyles.identity}>{editingId === device.id
            ? <span className={styles.inputCell}><input type="text" autoFocus aria-label={tr('Název zařízení')} value={editName} onChange={event => setEditName(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') void handleRename(device.id); if (event.key === 'Escape') cancel(); }} /></span>
            : <span className={styles.name}>{device.device_name || tr('Neznámé zařízení')}{device.device_id === currentDeviceId && <small>{tr('Toto zařízení')}</small>}</span>}</th>
          <td className={rateStyles.text}>{device.platform}<small>{device.browser}{device.is_pwa_installed && ' · PWA'}</small></td>
          <td className={rateStyles.text}><span className={isDeviceOnline(device.last_seen_at) ? rateStyles.state : undefined}>{tr(isDeviceOnline(device.last_seen_at) ? 'Online' : formatLastSeen(device.last_seen_at))}</span>{device.ip_address && <small>{device.ip_address}</small>}</td>
          <td className={rateStyles.text}>{new Date(device.created_at).toLocaleDateString(getAppLocale())}<small>{tr('ID: ')}{device.device_id.slice(0, 12)}…</small></td>
          <td className={styles.center}><Switch checked={device.is_active} label={t('{0}: {1}', device.device_name || tr('Neznámé zařízení'), tr('Aktivní'))} onChange={() => void handleToggleActive(device.id, !device.is_active)} /></td>
          <td className={styles.action}><span className={[rateStyles.buttons, styles.icons].join(' ')}>{editingId === device.id
            ? <><button type="button" aria-label={tr('Uložit')} title={tr('Uložit')} onClick={() => void handleRename(device.id)}><Check size={14} aria-hidden="true" /></button><button type="button" aria-label={tr('Zrušit')} title={tr('Zrušit')} onClick={cancel}><X size={14} aria-hidden="true" /></button></>
            : <><button type="button" aria-label={tr('Přejmenovat')} title={tr('Přejmenovat')} onClick={() => { setEditingId(device.id); setEditName(device.device_name || ''); }}><Pencil size={13} aria-hidden="true" /></button>
              {device.device_id !== currentDeviceId && <button type="button" aria-label={tr('Smazat')} title={tr('Smazat')} onClick={() => void handleDelete(device.id)}><Trash2 size={13} aria-hidden="true" /></button>}</>}</span></td>
        </tr>)}
      </FinanceTable></div>}
  </section>;
}
