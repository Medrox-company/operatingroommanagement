'use client';
import React, { useState } from 'react';
import { AlertCircle, ArrowDown, ArrowUp, CalendarCheck, CalendarDays, Check, Clock, DoorOpen, LayoutGrid, Loader2, Lock, Pencil, Plus, Trash2 } from 'lucide-react';
import { t, tr } from '../../../lib/i18n/translate';
import { useAppLanguage } from '../../../contexts/LanguageContext';
import type { DayWorkingHours, OperatingRoom, WeeklySchedule } from '../../../types';
import { FinanceTable, number } from '../../statistics/FinanceDashboard';
import { OverviewMeasures, OverviewMeter, OverviewRoomTicks } from '../../statistics/OverviewDayMetrics';
import controls from '../../alerts/alerts-dashboard.module.css';
import overviewStyles from '../../statistics/overview-calendar.module.css';
import tableStyles from '../../statistics/room-metrics-table.module.css';
import rateStyles from '../../statistics/finance-rates.module.css';
import { SearchField, SettingsBar, SettingsBody, SettingsDialog, SettingsShell, SideCard, SideNotes } from './SettingsShell';
import styles from './settings-desktop.module.css';

export type RoomsFilter = 'all' | 'today' | 'locked';
export interface RoomsDay { key: keyof WeeklySchedule; label: string; short: string }
export interface RoomsStats { total: number; todayOpen: number; activeOperations: number; locked: number; coverage: number }

const pad = (value: number) => String(value).padStart(2, '0');
const clock = (hour: number, minute: number) => `${hour}:${pad(minute)}`;
const toInput = (hour: number, minute: number) => `${pad(hour)}:${pad(minute)}`;
const fromInput = (value: string) => {
  const [hour, minute] = value.split(':').map(part => parseInt(part, 10));
  return { hour: Number.isFinite(hour) ? hour : 0, minute: Number.isFinite(minute) ? minute : 0 };
};
const breakOf = (day: DayWorkingHours) => typeof day.breakMinutes === 'number' && day.breakMinutes >= 0 ? day.breakMinutes : 30;
/** Čistý provozní čas dne v minutách: rozsah mínus přestávka. */
const netMinutes = (day: DayWorkingHours) => {
  const gross = Math.max(0, day.endHour * 60 + day.endMinute - (day.startHour * 60 + day.startMinute));
  return Math.max(0, gross - Math.min(breakOf(day), gross));
};
const duration = (minutes: number) => `${Math.floor(minutes / 60)}:${pad(minutes % 60)} h`;

/** Týdenní provozní doba sálu; ukládá se až tlačítkem. */
function ScheduleDialog({ room, schedule, days, saving, error, onClose, onSave }: {
  room: OperatingRoom; schedule: WeeklySchedule; days: RoomsDay[]; saving: boolean; error: string | null; onClose: () => void; onSave: (schedule: WeeklySchedule) => void;
}) {
  const [draft, setDraft] = useState<WeeklySchedule>(() => JSON.parse(JSON.stringify(schedule)) as WeeklySchedule);
  const set = (key: keyof WeeklySchedule, patch: Partial<DayWorkingHours>) => setDraft(current => ({ ...current, [key]: { ...current[key], ...patch } }));
  return <SettingsDialog crumb="Operační sály" title={t('Provozní doba · {0}', room.name)} busy={saving} onClose={onClose} onSubmit={() => { if (!saving) onSave(draft); }} footer={<>
    <button type="button" className={styles.dialogSecondary} disabled={saving} onClick={onClose}>{tr('Zrušit')}</button>
    <button type="submit" className={styles.dialogPrimary} disabled={saving}>{saving ? <Loader2 size={15} className={controls.spin} aria-hidden="true" /> : <Check size={15} aria-hidden="true" />}{tr(saving ? 'Ukládání…' : 'Uložit změny')}</button>
  </>}>
    <p className={styles.lead}>{tr('Provoz jednotlivých dnů zapněte zaškrtnutím. Přestávka se odečítá od pracovní kapacity sálu.')}</p>
    <fieldset disabled={saving} className={styles.week}>
      <legend className="sr-only">{tr('Provozní doba jednotlivých dnů')}</legend>
      <table className={styles.dayTable}>
        <thead><tr><th scope="col">{tr('Den')}</th><th scope="col">{tr('Provoz')}</th><th scope="col">{tr('Od')}</th><th scope="col">{tr('Do')}</th><th scope="col">{tr('Přestávka')}</th><th scope="col">{tr('Čistý čas')}</th></tr></thead>
        <tbody>{days.map(day => {
          const value = draft[day.key];
          return <tr key={day.key} data-off={!value.enabled || undefined}>
            <th scope="row">{tr(day.label)}</th>
            <td><input type="checkbox" checked={value.enabled} aria-label={t('{0}: {1}', tr(day.label), tr('Provoz'))} onChange={event => set(day.key, { enabled: event.target.checked })} /></td>
            <td><input type="time" step={300} value={toInput(value.startHour, value.startMinute)} disabled={!value.enabled} aria-label={t('{0}: {1}', tr(day.label), tr('Začátek'))}
              onChange={event => { const next = fromInput(event.target.value); set(day.key, { startHour: next.hour, startMinute: next.minute }); }} /></td>
            <td><input type="time" step={300} value={toInput(value.endHour, value.endMinute)} disabled={!value.enabled} aria-label={t('{0}: {1}', tr(day.label), tr('Konec'))}
              onChange={event => { const next = fromInput(event.target.value); set(day.key, { endHour: next.hour, endMinute: next.minute }); }} /></td>
            <td><input type="number" min={0} max={240} step={5} value={breakOf(value)} disabled={!value.enabled} aria-label={t('{0}: {1}', tr(day.label), tr('Přestávka v minutách'))}
              onChange={event => set(day.key, { breakMinutes: Math.max(0, parseInt(event.target.value, 10) || 0) })} /></td>
            <td>{value.enabled ? duration(netMinutes(value)) : <span className={tableStyles.empty}>{tr('Zavřeno')}</span>}</td>
          </tr>;
        })}</tbody>
      </table>
    </fieldset>
    {error && <p className={[styles.result, styles.alertLine].join(' ')} data-error role="alert"><AlertCircle size={14} aria-hidden="true" />{tr(error)} {tr('Zadaný rozvrh zůstal zachován.')}</p>}
  </SettingsDialog>;
}

/** Název a oddělení sálu — pro nový i upravovaný sál. */
function RoomDialog({ title, initial, saving, onClose, onSave }: { title: string; initial: { name: string; department: string }; saving?: boolean; onClose: () => void; onSave: (value: { name: string; department: string }) => void }) {
  const [draft, setDraft] = useState(initial);
  const valid = draft.name.trim() !== '' && draft.department.trim() !== '';
  return <SettingsDialog crumb="Operační sály" title={title} busy={saving} onClose={onClose} onSubmit={() => { if (valid) onSave(draft); }} footer={<>
    <button type="button" className={styles.dialogSecondary} onClick={onClose}>{tr('Zrušit')}</button>
    <button type="submit" className={styles.dialogPrimary} disabled={!valid}><Check size={15} aria-hidden="true" />{tr('Uložit')}</button>
  </>}>
    <div className={styles.formGrid}>
      <label className={styles.formField}><span>{tr('Název')}</span><input autoFocus value={draft.name} placeholder={tr('např. Sál č. 1')} onChange={event => setDraft(current => ({ ...current, name: event.target.value }))} /></label>
      <label className={styles.formField}><span>{tr('Oddělení')}</span><input value={draft.department} placeholder={tr('např. Chirurgie')} onChange={event => setDraft(current => ({ ...current, department: event.target.value }))} /></label>
    </div>
    <p className={styles.lead}>{tr('Pořadí zobrazení změníte šipkami ve sloupci Pořadí.')}</p>
  </SettingsDialog>;
}

/** Operační sály na počítači ve vzhledu Statistik.
    Data a ukládání (API sálů, pořadí, provozní doba) drží OperatingRoomsManager. */
export function RoomsDashboard({ rooms, visible, days, todayKey, stats, statusOf, filter, onFilter, query, onQuery, reorderEnabled, onMove, error, success,
  adding, onAdding, onAdd, editing, onEditing, onUpdate, scheduleRoom, onScheduleRoom, scheduleSaving, scheduleError, onSchedule, deleting, onDeleting, onDelete }: {
  rooms: OperatingRoom[];
  visible: OperatingRoom[];
  days: RoomsDay[];
  todayKey: keyof WeeklySchedule;
  stats: RoomsStats;
  statusOf: (room: OperatingRoom) => { label: string; color: string };
  filter: RoomsFilter;
  onFilter: (filter: RoomsFilter) => void;
  query: string;
  onQuery: (query: string) => void;
  /** Pořadí jde měnit jen v úplném seznamu bez hledání. */
  reorderEnabled: boolean;
  onMove: (id: string, direction: 'up' | 'down') => void;
  error: string | null;
  success: string | null;
  adding: boolean;
  onAdding: (adding: boolean) => void;
  onAdd: (value: { name: string; department: string }) => void;
  editing: OperatingRoom | null;
  onEditing: (room: OperatingRoom | null) => void;
  onUpdate: (room: OperatingRoom) => void;
  scheduleRoom: OperatingRoom | null;
  onScheduleRoom: (room: OperatingRoom | null) => void;
  scheduleSaving: boolean;
  scheduleError: string | null;
  onSchedule: (roomId: string, schedule: WeeklySchedule) => void;
  deleting: OperatingRoom | null;
  onDeleting: (id: string | null) => void;
  onDelete: (id: string) => void;
}) {
  useAppLanguage();
  const scheduleOf = (room: OperatingRoom) => room.weeklySchedule as WeeklySchedule;
  const label = filter === 'today' ? 'Otevřené dnes' : filter === 'locked' ? 'Uzamčené sály' : 'Všechny sály';
  const weeklyMinutes = (room: OperatingRoom) => days.reduce((sum, day) => sum + (scheduleOf(room)[day.key].enabled ? netMinutes(scheduleOf(room)[day.key]) : 0), 0);
  return <SettingsShell kicker="OPERATING ROOMS" icon={DoorOpen} title="OPERAČNÍ" mutedTitle="SÁLY" label="Výběr sálů" section={filter} onSection={id => onFilter(id as RoomsFilter)}
    sections={[{ id: 'all', label: 'Všechny sály', icon: LayoutGrid }, { id: 'today', label: 'Otevřené dnes', icon: CalendarCheck }, { id: 'locked', label: 'Uzamčené', icon: Lock }]}>
    <SettingsBar crumb="Operační sály" title={label}
      filters={<div className={styles.searchRow}><SearchField label="Hledat sál" placeholder="Hledat sál nebo oddělení" value={query} onChange={onQuery} />
        <button type="button" className={[controls.primary, styles.add].join(' ')} onClick={() => onAdding(true)}><Plus size={15} aria-hidden="true" />{tr('Přidat sál')}</button></div>} />
    <SettingsBody section={filter} label={label} sideLabel="Týdenní provoz" side={<>
      <SideCard icon={CalendarDays} title="Sály v provozu podle dne" text="Podle uložené provozní doby">
        <dl>{days.map(day => <div key={day.key}><dt>{tr(day.label)}{day.key === todayKey ? ` · ${tr('dnes')}` : ''}</dt><dd>{t('{0} / {1}', number(rooms.filter(room => scheduleOf(room)[day.key].enabled).length), number(rooms.length))}</dd></div>)}</dl>
      </SideCard>
      <SideNotes title="Stav úprav" items={[
        ...(error ? [{ tone: 'warn' as const, title: 'Chyba', text: tr(error) }] : []),
        ...(success ? [{ tone: 'good' as const, title: 'Uloženo', text: tr(success) }] : []),
        { tone: 'info', title: 'Pořadí sálů', text: reorderEnabled ? 'Šipky ve sloupci Pořadí mění pořadí na všech obrazovkách.' : 'Pořadí lze měnit jen ve všech sálech bez hledání.' },
      ]} />
    </>}>
      <div className={overviewStyles.dayHeader}><OverviewMeasures inline className={styles.four} items={[
        { label: 'Operační sály', hint: 'Plný dílek je sál otevřený dnes', icon: <DoorOpen size={17} />, value: number(stats.total),
          graphic: rooms.length > 0 && <OverviewRoomTicks label="Otevřené dnes" on="otevřeno" off="zavřeno" rooms={rooms.map(room => ({ id: room.id, name: room.name, active: scheduleOf(room)[todayKey].enabled }))} /> },
        { label: 'Otevřeno dnes', hint: 'Podle provozní doby dne', icon: <CalendarCheck size={17} />, value: `${number(stats.todayOpen)} / ${number(stats.total)}` },
        { label: 'Pokrytí týdne', hint: 'Podíl provozních dnů sálů', icon: <Clock size={17} />, value: rooms.length > 0 ? `${number(stats.coverage)} %` : '—',
          graphic: rooms.length > 0 && <OverviewMeter percent={stats.coverage} label="Pokrytí týdne" /> },
        { label: 'Uzamčeno', hint: 'Sály mimo plánování', icon: <Lock size={17} />, value: number(stats.locked),
          foot: rooms.length === 0 ? undefined : stats.locked > 0 ? { tone: 'warn', label: 'Uzamčeno', text: rooms.filter(room => room.isLocked).map(room => room.name).join(', ') } : { tone: 'good', label: 'Vše odemčeno' } },
      ]} /></div>
      <div className={styles.table}><FinanceTable title={label} note="Provozní doba od–do · stav podle workflow sálu." colSpan={days.length + 6}
        isEmpty={visible.length === 0} emptyText={rooms.length === 0 ? 'Nemocnice zatím nemá operační sály.' : 'Filtru neodpovídá žádný sál.'}
        head={<><th scope="col" className={styles.center}>{tr('Pořadí')}</th><th scope="col" className={tableStyles.identity}>{tr('Sál')}</th><th scope="col" className={rateStyles.text}>{tr('Stav')}</th>
          {days.map(day => <th key={day.key} scope="col" className={styles.center} data-today={day.key === todayKey || undefined}><abbr title={tr(day.label)}>{tr(day.short)}</abbr></th>)}
          <th scope="col" className={styles.center}>{tr('Týdně')}</th><th scope="col" className={styles.center}>{tr('Úprava')}</th></>}
        foot={<><td /><th scope="row" className={tableStyles.identity}>{tr('Celkem')}</th><td className={rateStyles.text}>{t('{0} sálů', number(visible.length))}</td>
          {days.map(day => <td key={day.key} className={styles.center}>{number(visible.filter(room => scheduleOf(room)[day.key].enabled).length)}</td>)}
          <td className={styles.center}>{duration(visible.reduce((sum, room) => sum + weeklyMinutes(room), 0))}</td><td /></>}>
        {visible.map((room, index) => {
          const status = statusOf(room);
          return <tr key={room.id} data-off={room.isLocked || undefined}>
            <td className={styles.center}><span className={[rateStyles.buttons, styles.icons].join(' ')}>
              <button type="button" disabled={!reorderEnabled || index === 0} aria-label={t('Posunout {0} výš', room.name)} title={tr('Posunout výš')} onClick={() => onMove(room.id, 'up')}><ArrowUp size={13} aria-hidden="true" /></button>
              <button type="button" disabled={!reorderEnabled || index === visible.length - 1} aria-label={t('Posunout {0} níž', room.name)} title={tr('Posunout níž')} onClick={() => onMove(room.id, 'down')}><ArrowDown size={13} aria-hidden="true" /></button>
            </span></td>
            <th scope="row" className={tableStyles.identity}><span className={styles.name}>{room.name}<small>{room.department || '—'}</small></span></th>
            <td className={rateStyles.text}><span className={styles.calSlot} style={{ '--code': status.color } as React.CSSProperties}>{tr(status.label)}</span></td>
            {days.map(day => {
              const value = scheduleOf(room)[day.key];
              return <td key={day.key} className={[styles.center, styles.hours].join(' ')} data-today={day.key === todayKey || undefined}>
                {value.enabled ? <span>{clock(value.startHour, value.startMinute)}<small>{clock(value.endHour, value.endMinute)}</small></span> : <span className={tableStyles.empty}>—</span>}
              </td>;
            })}
            <td className={styles.center}>{duration(weeklyMinutes(room))}</td>
            <td className={styles.center}><span className={[rateStyles.buttons, styles.icons].join(' ')}>
              <button type="button" aria-label={t('Upravit {0}', room.name)} title={tr('Upravit název a oddělení')} onClick={() => onEditing(room)}><Pencil size={13} aria-hidden="true" /></button>
              <button type="button" aria-label={t('Provozní doba {0}', room.name)} title={tr('Upravit provozní dobu')} onClick={() => onScheduleRoom(room)}><Clock size={13} aria-hidden="true" /></button>
              <button type="button" className={styles.danger} aria-label={t('Smazat {0}', room.name)} title={tr('Smazat sál')} onClick={() => onDeleting(room.id)}><Trash2 size={13} aria-hidden="true" /></button>
            </span></td>
          </tr>;
        })}
      </FinanceTable></div>
    </SettingsBody>
    {adding && <RoomDialog title={tr('Nový operační sál')} initial={{ name: '', department: '' }} onClose={() => onAdding(false)} onSave={onAdd} />}
    {editing && <RoomDialog key={editing.id} title={editing.name || tr('Upravit sál')} initial={{ name: editing.name, department: editing.department }} onClose={() => onEditing(null)} onSave={value => onUpdate({ ...editing, ...value })} />}
    {scheduleRoom && <ScheduleDialog key={scheduleRoom.id} room={scheduleRoom} schedule={scheduleOf(scheduleRoom)} days={days} saving={scheduleSaving} error={scheduleError} onClose={() => onScheduleRoom(null)} onSave={schedule => onSchedule(scheduleRoom.id, schedule)} />}
    {deleting && <SettingsDialog crumb="Operační sály" title={t('Smazat {0}?', deleting.name)} onClose={() => onDeleting(null)} onSubmit={() => onDelete(deleting.id)} footer={<>
      <button type="button" className={styles.dialogSecondary} onClick={() => onDeleting(null)}>{tr('Zrušit')}</button>
      <button type="submit" className={[styles.dialogSecondary, styles.danger].join(' ')}><Trash2 size={14} aria-hidden="true" />{tr('Smazat')}</button>
    </>}>
      <p className={styles.lead}>{tr('Opravdu chcete smazat tento operační sál? Tato akce je nevratná.')}</p>
    </SettingsDialog>}
  </SettingsShell>;
}
