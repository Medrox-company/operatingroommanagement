'use client';
import React, { useState } from 'react';
import { BellRing, BriefcaseBusiness, Check, CircleCheck, CircleOff, FileText, LayoutGrid, Loader2, Mail, Pencil, Phone, Plus, ShieldCheck, Trash2, UserRoundCheck, Users } from 'lucide-react';
import { t, tr } from '../../../lib/i18n/translate';
import { useAppLanguage } from '../../../contexts/LanguageContext';
import { FinanceTable, number } from '../../statistics/FinanceDashboard';
import { OverviewMeasures, OverviewRoomBars, OverviewRoomTicks } from '../../statistics/OverviewDayMetrics';
import controls from '../../alerts/alerts-dashboard.module.css';
import financeStyles from '../../statistics/finance-dashboard.module.css';
import overviewStyles from '../../statistics/overview-calendar.module.css';
import tableStyles from '../../statistics/room-metrics-table.module.css';
import rateStyles from '../../statistics/finance-rates.module.css';
import { FilterGroup, SearchField, SettingsBar, SettingsBody, SettingsDialog, SettingsShell, SideCard, SideNotes } from './SettingsShell';
import styles from './settings-desktop.module.css';

export interface Contact {
  id: string; name: string; position: string; email: string; phone?: string; notes?: string; is_active: boolean; sort_order: number;
  [key: `notify_${string}`]: boolean;
}
export interface NotificationType { key: `notify_${string}`; label: string; short: string }
type Filter = 'all' | 'active' | 'inactive';
const TITLES: Record<Filter, string> = { all: 'Kontakty vedení', active: 'Aktivní kontakty', inactive: 'Neaktivní kontakty' };

/** Odběry kontaktu jako zaškrtávací políčka; ukládá se až tlačítkem. */
function ContactDialog({ contact, types, saving, onClose, onSave, onDelete }: { contact: Contact; types: NotificationType[]; saving: boolean; onClose: () => void; onSave: (contact: Contact) => void; onDelete: () => void }) {
  const [draft, setDraft] = useState<Contact>({ ...contact });
  const isNew = contact.id.startsWith('new-');
  const set = (patch: Partial<Contact>) => setDraft(current => ({ ...current, ...patch }) as Contact);
  const valid = Boolean(draft.position.trim() && draft.email.trim());
  return <SettingsDialog crumb="Management" title={isNew ? tr('Přidat člena managementu') : draft.name || draft.position} busy={saving} onClose={onClose} onSubmit={() => { if (valid && !saving) onSave(draft); }} footer={<>
    <button type="button" className={styles.dialogSecondary} disabled={saving} onClick={isNew ? onClose : onDelete}>{isNew ? tr('Zrušit') : <><Trash2 size={14} aria-hidden="true" />{tr('Odstranit kontakt')}</>}</button>
    <button type="submit" className={styles.dialogPrimary} disabled={saving || !valid}>{saving ? <Loader2 size={15} className={controls.spin} aria-hidden="true" /> : <Check size={15} aria-hidden="true" />}{tr(saving ? 'Ukládání…' : 'Uložit kontakt')}</button>
  </>}>
    <div className={styles.formGrid}>
      {([['position', 'Pozice *', 'Vedoucí operací', 'text'], ['name', 'Jméno', 'Jméno a příjmení', 'text'], ['email', 'E-mail *', 'email@nemocnice.cz', 'email'], ['phone', 'Telefon', '+420 123 456 789', 'tel']] as const).map(([key, label, placeholder, type]) =>
        <label key={key} className={styles.formField}><span>{tr(label)}</span><input type={type} value={draft[key] || ''} placeholder={tr(placeholder)} onChange={event => { const value = event.target.value; setDraft(current => ({ ...current, [key]: value })); }} /></label>)}
    </div>
    <fieldset className={styles.formField}><legend><span>{t('Odběr notifikací · {0} / {1}', number(types.filter(type => draft[type.key]).length), number(types.length))}</span></legend>
      <div className={styles.checks}>{types.map(type => <label key={type.key}><input type="checkbox" checked={Boolean(draft[type.key])} onChange={event => set({ [type.key]: event.target.checked })} />{tr(type.label)}</label>)}</div>
    </fieldset>
    <label className={styles.formField}><span>{tr('Poznámky')}</span><textarea rows={2} value={draft.notes || ''} placeholder={tr('Doplňující informace ke kontaktu…')} onChange={event => set({ notes: event.target.value })} /></label>
    <label className={styles.toggleRow}><span><b>{tr('Aktivní kontakt')}</b><small>{tr(draft.is_active ? 'Je zahrnutý do komunikačních scénářů' : 'Notifikace se tomuto kontaktu neposílají')}</small></span><input type="checkbox" checked={draft.is_active} onChange={event => set({ is_active: event.target.checked })} /></label>
  </SettingsDialog>;
}

/** Kontakty managementu na počítači ve vzhledu Statistik; data a ukládání drží ManagementManager. */
export function ManagementDashboard({ contacts, visible, types, loading, saving, filter, onFilter, query, onQuery, selected, onSelect, onCreate, onSave, onDelete }: {
  contacts: Contact[];
  visible: Contact[];
  types: NotificationType[];
  loading: boolean;
  saving: boolean;
  filter: Filter;
  onFilter: (filter: Filter) => void;
  query: string;
  onQuery: (query: string) => void;
  selected: Contact | null;
  onSelect: (contact: Contact | null) => void;
  onCreate: () => void;
  onSave: (contact: Contact) => void;
  onDelete: (contact: Contact) => void;
}) {
  useAppLanguage();
  const ready = !loading;
  const active = contacts.filter(item => item.is_active);
  const emergency = active.filter(item => item.notify_emergencies);
  const reports = active.filter(item => item.notify_daily_reports || item.notify_statistics);
  const share = (count: number) => ready ? `${number(count)} / ${number(contacts.length)}` : '—';
  const uncovered = types.filter(type => !active.some(item => item[type.key]));
  return <SettingsShell kicker="MANAGEMENT DIRECTORY" icon={BriefcaseBusiness} title="MANAGEMENT" mutedTitle="KONTAKTY" sections={[]} section="" onSection={() => {}} label="Management">
    <SettingsBar crumb="Management" title={TITLES[filter]} filters={<>
      <FilterGroup<Filter> label="Filtrovat kontakty" value={filter} onChange={onFilter} options={[
        { id: 'all', label: 'Všechny', icon: LayoutGrid, count: ready ? contacts.length : null },
        { id: 'active', label: 'Aktivní', icon: CircleCheck, count: ready ? active.length : null },
        { id: 'inactive', label: 'Neaktivní', icon: CircleOff, count: ready ? contacts.length - active.length : null },
      ]} />
      <SearchField label="Hledat v management kontaktech" placeholder="Hledat kontakt" value={query} onChange={onQuery} />
    </>} actions={<button type="button" className={controls.primary} onClick={onCreate}><Plus size={15} aria-hidden="true" />{tr('Přidat kontakt')}</button>} />
    <SettingsBody section="" label="Kontakty managementu" sideLabel="Souhrn kontaktů" side={<>
      <SideCard icon={Users} title="Distribuce zpráv" text="Aktivní příjemci podle typu">
        <dl>{types.map(type => <div key={type.key}><dt>{tr(type.label)}</dt><dd>{ready ? number(active.filter(item => item[type.key]).length) : '—'}</dd></div>)}</dl>
      </SideCard>
      <SideNotes title="Souhrn kontaktů" items={[
        ...(ready && contacts.length > 0 && uncovered.length > 0 ? [{ tone: 'warn' as const, title: 'Bez příjemce', text: uncovered.map(type => tr(type.label)).join(', ') }] : []),
        ...(ready && contacts.length > 0 && uncovered.length === 0 ? [{ tone: 'good' as const, title: 'Pokrytí notifikací', text: 'Každý typ notifikace má aktivního příjemce.' }] : []),
        { tone: 'info', title: 'Neaktivní kontakt', text: 'Notifikace se mu neposílají, údaje zůstávají uložené.' },
      ]} />
    </>}>
      <div className={overviewStyles.dayHeader}><OverviewMeasures inline className={styles.four} items={[
        { label: 'Aktivní kontakty', hint: 'Dostávají notifikace', icon: <UserRoundCheck size={17} />, value: share(active.length),
          graphic: ready && contacts.length > 0 && <OverviewRoomTicks label="Aktivní kontakty" on="aktivní" off="neaktivní" rooms={contacts.map(item => ({ id: item.id, name: item.name || item.position, active: item.is_active }))} /> },
        { label: 'Krizová linka', hint: 'Aktivní příjemci urgentních notifikací', icon: <ShieldCheck size={17} />, value: ready ? number(emergency.length) : '—',
          foot: !ready || contacts.length === 0 ? undefined : emergency.length > 0 ? { tone: 'good', label: 'Pokryto' } : { tone: 'warn', label: 'Bez příjemce' } },
        { label: 'Reporty', hint: 'Denní reporty nebo statistiky', icon: <FileText size={17} />, value: ready ? number(reports.length) : '—' },
        { label: 'Aktivní odběry', hint: 'Odběry aktivních kontaktů podle typu', icon: <BellRing size={17} />, value: ready ? number(active.reduce((sum, item) => sum + types.filter(type => item[type.key]).length, 0)) : '—',
          graphic: ready && active.length > 0 && <OverviewRoomBars label="Aktivní odběry" rooms={types.map(type => ({ id: type.key, name: tr(type.short), count: active.filter(item => item[type.key]).length }))} /> },
      ]} /></div>
      {!ready ? <div className={financeStyles.status} role="status"><p className={controls.loading}><Loader2 size={16} className={controls.spin} aria-hidden="true" />{tr('Načítám management kontakty…')}</p></div>
        : <div className={styles.table}><FinanceTable title="Odběr notifikací" note="Zaškrtnuté typy se kontaktu doručují · úpravy v detailu kontaktu." colSpan={types.length + 4}
          isEmpty={visible.length === 0} emptyText={contacts.length === 0 ? 'Zatím nejsou uložené žádné kontakty.' : 'Filtru neodpovídá žádný kontakt.'}
          head={<><th scope="col" className={tableStyles.identity}>{tr('Kontakt')}</th><th scope="col" className={rateStyles.text}>{tr('Spojení')}</th>
            {types.map(type => <th key={type.key} scope="col" className={styles.center} title={tr(type.label)}>{tr(type.short)}</th>)}
            <th scope="col" className={styles.center}>{tr('Aktivní')}</th><th scope="col" className={styles.center}>{tr('Úprava')}</th></>}
          foot={<><th scope="row" className={tableStyles.identity}>{tr('Aktivní příjemci')}</th><td className={rateStyles.text}>{t('{0} kontaktů', number(visible.length))}</td>
            {types.map(type => <td key={type.key} className={styles.center}>{number(visible.filter(item => item.is_active && item[type.key]).length)}</td>)}
            <td className={styles.center}>{number(visible.filter(item => item.is_active).length)}</td><td /></>}>
          {visible.map(item => <tr key={item.id} data-off={!item.is_active || undefined}>
            <th scope="row" className={tableStyles.identity}><span className={styles.name}>{item.name || item.position}{item.name && <small>{item.position}</small>}</span></th>
            <td className={rateStyles.text}><a className={styles.link} href={`mailto:${item.email}`}><Mail size={12} aria-hidden="true" />{item.email || '—'}</a>{item.phone && <a className={styles.link} href={`tel:${item.phone}`}><Phone size={12} aria-hidden="true" />{item.phone}</a>}</td>
            {types.map(type => <td key={type.key} className={styles.center}>{item[type.key] ? <span className={styles.yes} role="img" aria-label={t('{0}: odebírá', tr(type.label))}><Check size={14} strokeWidth={2.6} /></span> : <span className={tableStyles.empty} aria-label={t('{0}: neodebírá', tr(type.label))}>—</span>}</td>)}
            <td className={styles.center}>{tr(item.is_active ? 'Ano' : 'Ne')}</td>
            <td className={styles.center}><span className={[rateStyles.buttons, styles.icons].join(' ')}><button type="button" aria-label={t('Upravit {0}', item.name || item.position)} title={tr('Upravit kontakt')} onClick={() => onSelect(item)}><Pencil size={13} aria-hidden="true" /></button></span></td>
          </tr>)}
        </FinanceTable></div>}
    </SettingsBody>
    {selected && <ContactDialog key={selected.id} contact={selected} types={types} saving={saving} onClose={() => onSelect(null)} onSave={onSave} onDelete={() => onDelete(selected)} />}
  </SettingsShell>;
}
