'use client';
import React from 'react';
import { Bell, BellRing, Check, CircleCheck, CircleOff, LayoutGrid, Loader2, Mail, Plus, Radio, Send, Trash2 } from 'lucide-react';
import { t, tr } from '../../../lib/i18n/translate';
import { useAppLanguage } from '../../../contexts/LanguageContext';
import { FinanceTable, number } from '../../statistics/FinanceDashboard';
import { OverviewMeasures, OverviewRoomTicks } from '../../statistics/OverviewDayMetrics';
import controls from '../../alerts/alerts-dashboard.module.css';
import overviewStyles from '../../statistics/overview-calendar.module.css';
import tableStyles from '../../statistics/room-metrics-table.module.css';
import rateStyles from '../../statistics/finance-rates.module.css';
import { FilterGroup, SearchField, SettingsBar, SettingsBody, SettingsDialog, SettingsShell, SideCard, SideNotes, Switch } from './SettingsShell';
import styles from './settings-desktop.module.css';

type Channel = 'email' | 'sms' | 'push' | 'sound';
type Filter = 'all' | 'active' | 'inactive';
export interface NotificationChannel { id: string; type: Channel; title: string; description: string; enabled: boolean; recipientEmail?: string }
export interface ChannelDraft { type: Channel; title: string; description: string; recipientEmail: string }
export interface ChannelMeta { label: string; delivers: boolean }
const TITLES: Record<Filter, string> = { all: 'Notifikační kanály', active: 'Aktivní kanály', inactive: 'Neaktivní kanály' };

/** Notifikační centrum na počítači ve vzhledu Statistik; stav a odesílání drží NotificationsManager. */
export function NotificationsDashboard({ notifications, visible, meta, filter, onFilter, query, onQuery, onToggle,
  adding, draft, onDraft, onAdd, onOpenAdd, onCloseAdd, deleting, onRequestDelete, onCancelDelete, onDelete,
  testing, testEmail, onTestEmail, testState, onSendTest, onOpenTest, onCloseTest }: {
  notifications: NotificationChannel[];
  visible: NotificationChannel[];
  meta: Record<Channel, ChannelMeta>;
  filter: Filter;
  onFilter: (filter: Filter) => void;
  query: string;
  onQuery: (query: string) => void;
  onToggle: (id: string) => void;
  adding: boolean;
  draft: ChannelDraft;
  onDraft: (draft: ChannelDraft) => void;
  onAdd: () => void;
  onOpenAdd: () => void;
  onCloseAdd: () => void;
  deleting: string | null;
  onRequestDelete: (id: string) => void;
  onCancelDelete: () => void;
  onDelete: (id: string) => void;
  testing: boolean;
  testEmail: string;
  onTestEmail: (email: string) => void;
  testState: { isLoading: boolean; message: string; isError: boolean };
  onSendTest: () => void;
  onOpenTest: () => void;
  onCloseTest: () => void;
}) {
  useAppLanguage();
  const active = notifications.filter(item => item.enabled);
  const silent = active.filter(item => !meta[item.type].delivers);
  const target = notifications.find(item => item.id === deleting);
  const delivery = (item: NotificationChannel) => !meta[item.type].delivers ? 'Zatím nedoručuje'
    : item.type === 'email' ? item.recipientEmail || 'Výchozí distribuční seznam' : item.enabled ? 'Povoleno v systému' : 'Doručování vypnuto';
  return <SettingsShell kicker="NOTIFICATION CONTROL" icon={BellRing} title="NOTIFIKAČNÍ" mutedTitle="CENTRUM" sections={[]} section="" onSection={() => {}} label="Notifikace">
    <SettingsBar crumb="Notifikace" title={TITLES[filter]} filters={<>
      <FilterGroup<Filter> label="Filtrovat kanály" value={filter} onChange={onFilter} options={[
        { id: 'all', label: 'Všechny', icon: LayoutGrid, count: notifications.length },
        { id: 'active', label: 'Aktivní', icon: CircleCheck, count: active.length },
        { id: 'inactive', label: 'Neaktivní', icon: CircleOff, count: notifications.length - active.length },
      ]} />
      <SearchField label="Hledat notifikační kanál" placeholder="Hledat kanál" value={query} onChange={onQuery} />
    </>} actions={<>
      <button type="button" className={controls.secondary} onClick={onOpenTest}><Send size={15} aria-hidden="true" />{tr('Testovací e-mail')}</button>
      <button type="button" className={controls.primary} onClick={onOpenAdd}><Plus size={15} aria-hidden="true" />{tr('Přidat kanál')}</button>
    </>} />
    <SettingsBody section="" label="Notifikační kanály" sideLabel="Souhrn notifikací" side={<>
      <SideCard icon={Bell} title="Doručovací cesty" text="Aktivní kanály podle typu">
        <dl>{(Object.keys(meta) as Channel[]).map(type => <div key={type}><dt>{tr(meta[type].label)}</dt><dd>{number(active.filter(item => item.type === type).length)}</dd></div>)}</dl>
      </SideCard>
      <SideNotes title="Souhrn notifikací" items={[
        { tone: 'warn', title: 'Nastavení se neukládá', text: 'Kanály zatím nejsou uložené v databázi; po obnovení stránky se vrátí výchozí stav.' },
        ...(silent.length > 0 ? [{ tone: 'warn' as const, title: 'Kanál bez doručení', text: t('{0} je zapnutý, ale zprávy zatím neodesílá.', silent.map(item => tr(item.title)).join(', ')) }] : []),
        { tone: 'info', title: 'Testovací e-mail', text: 'Ověří, že e-mailová služba zprávu přijme.' },
      ]} />
    </>}>
      <div className={overviewStyles.dayHeader}><OverviewMeasures inline items={[
        { label: 'Aktivní kanály', hint: 'Plný dílek je zapnutý kanál', icon: <CircleCheck size={17} />, value: `${number(active.length)} / ${number(notifications.length)}`,
          graphic: notifications.length > 0 && <OverviewRoomTicks label="Aktivní kanály" on="zapnuto" off="vypnuto" rooms={notifications.map(item => ({ id: item.id, name: tr(item.title), active: item.enabled }))} /> },
        { label: 'E-mail a SMS', hint: 'Zapnuté zprávy mimo aplikaci', icon: <Mail size={17} />, value: number(active.filter(item => item.type === 'email' || item.type === 'sms').length) },
        { label: 'Okamžitá odezva', hint: 'Zapnuté oznámení a zvuk v aplikaci', icon: <Radio size={17} />, value: number(active.filter(item => item.type === 'push' || item.type === 'sound').length),
          foot: silent.length > 0 ? { tone: 'warn', label: 'Nedoručuje', text: number(silent.length) } : undefined },
      ]} /></div>
      <div className={styles.table}><FinanceTable title="Notifikační kanály" note="Vypnutý kanál zprávy nedoručuje · SMS zatím nemá doručovací bránu." colSpan={5}
        isEmpty={visible.length === 0} emptyText={notifications.length === 0 ? 'Zatím nejsou nastavené žádné kanály.' : 'Filtru neodpovídá žádný kanál.'}
        head={<><th scope="col" className={tableStyles.identity}>{tr('Kanál')}</th><th scope="col" className={rateStyles.text}>{tr('Typ')}</th><th scope="col" className={rateStyles.text}>{tr('Doručení')}</th><th scope="col" className={styles.center}>{tr('Aktivní')}</th><th scope="col" className={styles.center}>{tr('Úprava')}</th></>}
        foot={<><th scope="row" className={tableStyles.identity}>{tr('Celkem')}</th><td className={rateStyles.text}>{t('{0} kanálů', number(visible.length))}</td><td /><td className={styles.center}>{number(visible.filter(item => item.enabled).length)}</td><td /></>}>
        {visible.map(item => <tr key={item.id} data-off={!item.enabled || undefined}>
          <th scope="row" className={tableStyles.identity}><span className={styles.name}>{tr(item.title)}<small>{tr(item.description)}</small></span></th>
          <td className={rateStyles.text}>{tr(meta[item.type].label)}</td>
          <td className={rateStyles.text}><span className={meta[item.type].delivers ? undefined : rateStyles.missing}>{tr(delivery(item))}</span></td>
          <td className={styles.center}><Switch checked={item.enabled} label={t('{0}: {1}', tr(item.title), tr('Aktivní'))} onChange={() => onToggle(item.id)} /></td>
          <td className={styles.center}><span className={[rateStyles.buttons, styles.icons].join(' ')}><button type="button" aria-label={t('Odstranit {0}', tr(item.title))} title={tr('Odstranit kanál')} onClick={() => onRequestDelete(item.id)}><Trash2 size={13} aria-hidden="true" /></button></span></td>
        </tr>)}
      </FinanceTable></div>
    </SettingsBody>
    {adding && <SettingsDialog crumb="Notifikace" title={tr('Nový notifikační kanál')} onClose={onCloseAdd} onSubmit={() => { if (draft.title.trim() && draft.description.trim()) onAdd(); }} footer={<>
      <button type="button" className={styles.dialogSecondary} onClick={onCloseAdd}>{tr('Zrušit')}</button>
      <button type="submit" className={styles.dialogPrimary} disabled={!draft.title.trim() || !draft.description.trim()}><Check size={15} aria-hidden="true" />{tr('Přidat kanál')}</button>
    </>}>
      <fieldset className={styles.formField}><legend><span>{tr('Typ kanálu')}</span></legend><div className={styles.checks}>
        {(Object.keys(meta) as Channel[]).map(type => <label key={type}><input type="radio" name="channel-type" checked={draft.type === type} onChange={() => onDraft({ ...draft, type })} />{tr(meta[type].label)}{!meta[type].delivers && <small>{tr(' · zatím nedoručuje')}</small>}</label>)}
      </div></fieldset>
      <div className={styles.formGrid}>
        <label className={styles.formField}><span>{tr('Název')}</span><input value={draft.title} placeholder={tr('Např. Noční služba')} onChange={event => onDraft({ ...draft, title: event.target.value })} /></label>
        {draft.type === 'email' && <label className={styles.formField}><span>{tr('Příjemce')}</span><input type="email" value={draft.recipientEmail} placeholder={tr('Výchozí distribuční seznam')} onChange={event => onDraft({ ...draft, recipientEmail: event.target.value })} /></label>}
        <label className={[styles.formField, styles.full].join(' ')}><span>{tr('Popis')}</span><textarea rows={2} value={draft.description} onChange={event => onDraft({ ...draft, description: event.target.value })} /></label>
      </div>
    </SettingsDialog>}
    {target && <SettingsDialog crumb="Notifikace" title={t('Odstranit „{0}“?', tr(target.title))} onClose={onCancelDelete} onSubmit={() => onDelete(target.id)} footer={<>
      <button type="button" className={styles.dialogSecondary} onClick={onCancelDelete}>{tr('Zrušit')}</button>
      <button type="submit" className={styles.dialogDanger}><Trash2 size={15} aria-hidden="true" />{tr('Odstranit')}</button>
    </>}><p className={styles.lead}>{tr('Tuto notifikační cestu nebude možné obnovit.')}</p></SettingsDialog>}
    {testing && <SettingsDialog crumb="Notifikace" title={tr('Testovací e-mail')} busy={testState.isLoading} onClose={onCloseTest} onSubmit={() => { if (!testState.isLoading) onSendTest(); }} footer={<>
      <button type="button" className={styles.dialogSecondary} disabled={testState.isLoading} onClick={onCloseTest}>{tr('Zavřít')}</button>
      <button type="submit" className={styles.dialogPrimary} disabled={testState.isLoading || !testEmail.trim()}>{testState.isLoading ? <Loader2 size={15} className={controls.spin} aria-hidden="true" /> : <Send size={15} aria-hidden="true" />}{tr('Odeslat test')}</button>
    </>}>
      <p className={styles.lead}>{tr('Odešle zkušební zprávu přes e-mailovou službu aplikace.')}</p>
      <label className={styles.formField}><span>{tr('E-mail příjemce')}</span><input type="email" value={testEmail} placeholder="email@nemocnice.cz" onChange={event => onTestEmail(event.target.value)} /></label>
      {testState.message && <p className={styles.result} role={testState.isError ? 'alert' : 'status'} data-error={testState.isError ? '' : undefined}>{tr(testState.message)}</p>}
    </SettingsDialog>}
  </SettingsShell>;
}
