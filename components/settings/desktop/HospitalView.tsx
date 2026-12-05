'use client';
import React from 'react';
import { Building2, Check, ClipboardList, Loader2, Plus, Save, Smartphone, Undo2 } from 'lucide-react';
import { tr } from '../../../lib/i18n/translate';
import { FinanceTable, number } from '../../statistics/FinanceDashboard';
import { OverviewMeasures, OverviewRoomTicks } from '../../statistics/OverviewDayMetrics';
import { SelectMenu } from '../../statistics/SelectMenu';
import type { HospitalPanelProps } from '../HospitalPanel';
import type { HospitalInfo } from '../settings-types';
import controls from '../../alerts/alerts-dashboard.module.css';
import financeStyles from '../../statistics/finance-dashboard.module.css';
import overviewStyles from '../../statistics/overview-calendar.module.css';
import tableStyles from '../../statistics/room-metrics-table.module.css';
import rateStyles from '../../statistics/finance-rates.module.css';
import { SettingsBar, SettingsBody, SideCard, SideNotes } from './SettingsShell';
import styles from './settings-desktop.module.css';

export const HOSPITAL_FIELDS: { key: keyof HospitalInfo; label: string; placeholder: string; use: string; type?: string }[] = [
  { key: 'hospital_name', label: 'Název nemocnice', placeholder: 'Např. Nemocnice Jihlava, p.o.', use: 'Identifikace' },
  { key: 'hospital_short_name', label: 'Zkrácený název', placeholder: 'Např. NJ', use: 'Identifikace' },
  { key: 'hospital_ico', label: 'IČO', placeholder: '00000000', use: 'Identifikace' },
  { key: 'hospital_address', label: 'Adresa', placeholder: 'Ulice a číslo popisné', use: 'Sídlo' },
  { key: 'hospital_city', label: 'Město', placeholder: 'Jihlava', use: 'Sídlo' },
  { key: 'hospital_zip', label: 'PSČ', placeholder: '586 01', use: 'Sídlo' },
  { key: 'hospital_contact_phone', label: 'Kontaktní telefon', placeholder: '+420 ...', use: 'Kontakt', type: 'tel' },
  { key: 'hospital_contact_email', label: 'Kontaktní e-mail', placeholder: 'info@nemocnice.cz', use: 'Kontakt', type: 'email' },
  { key: 'hospital_notes', label: 'Poznámky', placeholder: 'Interní poznámky ke konfiguraci zařízení...', use: 'Interní' },
];
const filled = (value: unknown) => Boolean(String(value ?? '').trim());

export function HospitalView({ hospital, hospitals, activeHospitalId, onSelectHospital, onNewHospital, loading, saving, message, onChange, onSave, onRevert, isAdmin, isInstallable, isInstalled, onPWAInstall, pwInstallLoading, summary, children }: HospitalPanelProps & { onRevert: () => void; summary: React.ReactNode; children?: React.ReactNode }) {
  const saved = hospitals.find(item => item.id === hospital.id) as HospitalInfo | undefined;
  const isNew = !loading && !hospital.id;
  const changed = (key: keyof HospitalInfo) => (hospital[key] ?? '') !== (saved?.[key] ?? '');
  const dirty = !loading && HOSPITAL_FIELDS.some(({ key }) => changed(key));
  const missing = HOSPITAL_FIELDS.filter(({ key }) => !filled(hospital[key]));
  const canSave = isAdmin && !saving && !loading && dirty && filled(hospital.hospital_name);
  return <>
    <SettingsBar crumb="Zdravotnické zařízení" title={isNew ? 'Nové zařízení' : 'Informace o zdravotnickém zařízení'}
      actions={isAdmin ? <>
        <p aria-live="polite" data-dirty={dirty || undefined}>{loading || saving ? <Loader2 size={14} className={controls.spin} aria-hidden="true" /> : dirty ? <i aria-hidden="true" /> : <Check size={14} aria-hidden="true" />}{tr(loading ? 'Načítám nastavení…' : saving ? 'Ukládám nastavení…' : dirty ? 'Neuložené změny' : 'Vše je aktuální')}</p>
        {(dirty || isNew) && <button type="button" className={controls.secondary} disabled={saving} onClick={onRevert}><Undo2 size={14} aria-hidden="true" />{tr('Vrátit změny')}</button>}
        {!isNew && !dirty && <button type="button" className={controls.secondary} disabled={loading} onClick={onNewHospital}><Plus size={15} aria-hidden="true" />{tr('Přidat zařízení')}</button>}
        <button type="button" className={controls.primary} disabled={!canSave} onClick={onSave}><Save size={15} aria-hidden="true" />{tr(isNew ? 'Vytvořit zařízení' : 'Uložit informace')}</button>
      </> : undefined} />
    <SettingsBody section="hospital" label="Zdravotnické zařízení" sideLabel="Souhrn zařízení" side={<>
      <SideCard icon={Building2} title="Aktivní zařízení" text="Přepne data celé aplikace">
        {isNew ? <p className={controls.hint}>{tr('Vyplňte údaje a vytvořte nové zařízení.')}</p>
          : <SelectMenu label={tr('Aktivní nemocniční zařízení')} value={hospital.id || activeHospitalId || ''} options={hospitals.map(item => ({ value: item.id, label: item.hospital_name }))} onChange={onSelectHospital} />}
      </SideCard>
      {summary}
      {isInstallable && !isInstalled && <SideCard icon={Smartphone} title="Nainstalovat jako aplikaci" text="Android, iOS, Mac">
        <p className={controls.hint}>{tr('Nainstalujte aplikaci přímo na domovskou obrazovku vašeho zařízení. Aplikace bude fungovat bez prohlížeče a podpoří offline režim.')}</p>
        <button type="button" className={controls.primary} disabled={pwInstallLoading} onClick={onPWAInstall}>{pwInstallLoading ? <Loader2 size={15} className={controls.spin} aria-hidden="true" /> : <Smartphone size={15} aria-hidden="true" />}{tr('Nainstalovat aplikaci')}</button>
      </SideCard>}
      <SideNotes title="Souhrn zařízení" items={[
        ...(loading ? [] : [missing.length > 0 ? { tone: 'warn' as const, title: 'Nevyplněné údaje', text: missing.map(item => tr(item.label)).join(', ') } : { tone: 'good' as const, title: 'Údaje zařízení', text: 'Všechny údaje jsou vyplněné.' }]),
        { tone: 'info', title: 'Kde se údaje používají', text: 'Identifikují instanci aplikace v reportech a notifikacích.' },
      ]} />
    </>}>
      <div className={overviewStyles.dayHeader}><OverviewMeasures inline items={[
        { label: 'Vyplněné údaje', hint: 'Plný dílek je vyplněný údaj', icon: <ClipboardList size={17} />, value: loading ? '—' : `${HOSPITAL_FIELDS.length - missing.length} / ${HOSPITAL_FIELDS.length}`,
          graphic: !loading && <OverviewRoomTicks label="Vyplněné údaje" on="vyplněno" off="nevyplněno" rooms={HOSPITAL_FIELDS.map(({ key, label }) => ({ id: key, name: tr(label), active: filled(hospital[key]) }))} />,
          foot: loading ? undefined : missing.length > 0 ? { tone: 'warn', label: 'Chybí', text: missing.map(item => tr(item.label)).join(', ') } : { tone: 'good', label: 'Vše vyplněno' } },
        { label: 'Zařízení v systému', hint: 'Dostupná pro vaše přihlášení', icon: <Building2 size={17} />, value: loading ? '—' : number(hospitals.length),
          foot: loading || !saved ? undefined : { tone: 'info', label: 'Aktivní', text: saved.hospital_name ?? '' } },
        { label: 'Instalace PWA', hint: 'Jak je aplikace spuštěná', icon: <Smartphone size={17} />, value: tr(isInstalled ? 'Aplikace' : 'Prohlížeč'),
          foot: isInstalled ? { tone: 'good', label: 'Nainstalováno' } : { tone: 'info', label: isInstallable ? 'Lze nainstalovat' : 'Otevřeno v prohlížeči' } },
      ]} /></div>
      {message && <div className={financeStyles.status}><p role={message.type === 'error' ? 'alert' : 'status'}>{tr(message.text)}</p></div>}
      {!isAdmin && <div className={financeStyles.status}><p>{tr('Úpravy může provádět pouze administrátor.')}</p></div>}
      {loading ? <div className={financeStyles.status} role="status"><p className={controls.loading}><Loader2 size={16} className={controls.spin} aria-hidden="true" />{tr('Načítám nastavení…')}</p></div>
        : <div className={styles.table}><FinanceTable title="Údaje zařízení" note="Tyto údaje identifikují instanci aplikace a zobrazují se v reportech a notifikacích." colSpan={4} isEmpty={false} emptyText=""
          head={<><th scope="col" className={tableStyles.identity}>{tr('Údaj')}</th><th scope="col" className={rateStyles.text}>{tr('Hodnota')}</th><th scope="col" className={rateStyles.text}>{tr('Použití')}</th><th scope="col" className={rateStyles.text}>{tr('Stav')}</th></>}>
          {HOSPITAL_FIELDS.map(({ key, label, placeholder, use, type }) => <tr key={key} className={changed(key) ? rateStyles.editing : undefined}>
            <th scope="row" className={tableStyles.identity}>{tr(label)}</th>
            <td className={[rateStyles.text, styles.inputCell].join(' ')}>{key === 'hospital_notes'
              ? <textarea rows={3} aria-label={tr(label)} value={hospital[key] ?? ''} placeholder={tr(placeholder)} disabled={!isAdmin} onChange={event => onChange(key, event.target.value)} />
              : <input type={type ?? 'text'} aria-label={tr(label)} value={hospital[key] ?? ''} placeholder={tr(placeholder)} disabled={!isAdmin} onChange={event => onChange(key, event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && canSave) onSave(); }} />}</td>
            <td className={rateStyles.text}>{tr(use)}</td>
            <td className={rateStyles.text}><span className={rateStyles.state} data-missing={!filled(hospital[key]) || undefined}>{tr(changed(key) ? 'Změněno' : filled(hospital[key]) ? 'Vyplněno' : 'Nevyplněno')}</span></td>
          </tr>)}
        </FinanceTable></div>}
      {!loading && !isNew && children}
    </SettingsBody>
  </>;
}
