'use client';
import React from 'react';
import { Building2, CalendarDays, CalendarRange, ChevronLeft, ChevronRight, Flag, Layers3, Loader2, RotateCcw } from 'lucide-react';
import { t, tr } from '../../../lib/i18n/translate';
import { getAppLocale, weekdayLabel } from '../../../lib/i18n/language';
import { useAppLanguage } from '../../../contexts/LanguageContext';
import type { OperatingRoom } from '../../../types';
import { number } from '../../statistics/FinanceDashboard';
import { OverviewMeasures, OverviewRoomTicks } from '../../statistics/OverviewDayMetrics';
import { SelectMenu } from '../../statistics/SelectMenu';
import controls from '../../alerts/alerts-dashboard.module.css';
import financeStyles from '../../statistics/finance-dashboard.module.css';
import overviewStyles from '../../statistics/overview-calendar.module.css';
import { SettingsBar, SettingsBody, SettingsShell, SideCard, SideNotes } from './SettingsShell';
import styles from './settings-desktop.module.css';

export interface CalendarSlot { name: string; code: string; color: string }
export interface CalendarDay { key: string; date: Date; holiday: string | null; rooms: { room: OperatingRoom; am: CalendarSlot | null; pm: CalendarSlot | null }[] }
const WEEKDAYS = ['PO', 'ÚT', 'ST', 'ČT', 'PÁ', 'SO', 'NE'];

function Slot({ slot, wide }: { slot: CalendarSlot | null; wide?: boolean }) {
  if (!slot) return <span className={styles.calEmpty} aria-hidden="true">—</span>;
  return <span className={styles.calSlot} data-wide={wide || undefined} style={{ '--code': slot.color } as React.CSSProperties} title={wide ? t('{0} · celý den', slot.name) : slot.name}>{slot.code}</span>;
}

/** Kalendář sálů na počítači ve vzhledu Statistik; jen čte rozpis, změny se dělají v Rozpisu sálů. */
export function CalendarDashboard({ monthLabel, cells, todayKey, selected, onSelect, onMove, onToday, rooms, roomId, onRoom, selectedDay, stats, loading, error, onReload }: {
  monthLabel: string;
  /** Buňky měsíce od pondělí; null je den mimo měsíc. */
  cells: (CalendarDay | null)[];
  todayKey: string;
  selected: { key: string; label: string; holiday: string | null };
  onSelect: (key: string) => void;
  onMove: (direction: number) => void;
  onToday: () => void;
  rooms: OperatingRoom[];
  roomId: string;
  onRoom: (id: string) => void;
  /** Rozpis vybraného dne pro všechny sály. */
  selectedDay: { room: OperatingRoom; am: CalendarSlot | null; pm: CalendarSlot | null }[];
  stats: { plannedRooms: Set<string>; blocks: number; specialties: number };
  loading: boolean;
  error: string | null;
  onReload: () => void;
}) {
  useAppLanguage();
  const ready = !loading;
  const planned = selectedDay.filter(row => row.am || row.pm).length;
  const same = (row: { am: CalendarSlot | null; pm: CalendarSlot | null }) => Boolean(row.am && row.pm && row.am.name === row.pm.name && row.am.code === row.pm.code);
  return <SettingsShell kicker="OR CALENDAR" icon={CalendarRange} title="KALENDÁŘ" mutedTitle="SÁLŮ" sections={[]} section="" onSection={() => {}} label="Kalendář sálů">
    <SettingsBar crumb="Kalendář" title={monthLabel} filters={<div role="group" aria-label={tr('Měsíc')}>
      <button type="button" aria-label={tr('Předchozí měsíc')} onClick={() => onMove(-1)}><ChevronLeft size={16} aria-hidden="true" /></button>
      <button type="button" onClick={onToday}>{tr('Dnes')}</button>
      <button type="button" aria-label={tr('Následující měsíc')} onClick={() => onMove(1)}><ChevronRight size={16} aria-hidden="true" /></button>
    </div>} actions={<span className={styles.select}><SelectMenu label={tr('Filtrovat podle operačního sálu')} value={roomId} onChange={onRoom} options={[{ value: 'all', label: tr('Všechny operační sály') }, ...rooms.map(room => ({ value: room.id, label: room.name }))]} /></span>} />
    <SettingsBody section="" label="Měsíční provozní kalendář" sideLabel="Vybraný den" side={<>
      <section className={controls.card} aria-label={tr('Vybraný den')}>
        <header><span className={controls.tile} aria-hidden="true"><CalendarDays size={17} /></span><div><h3 className={styles.capital}>{selected.label}</h3><p>{selected.holiday ?? t('{0} z {1} sálů v rozpisu', number(planned), number(rooms.length))}</p></div></header>
        {rooms.length === 0 ? <p className={controls.hint}>{tr('Nejsou vytvořené žádné operační sály.')}</p>
          : <table className={styles.dayTable}><thead><tr><th scope="col">{tr('Sál')}</th><th scope="col">{tr('DOP')}</th><th scope="col">{tr('ODP')}</th></tr></thead>
            <tbody>{selectedDay.map(row => <tr key={row.room.id}><th scope="row">{row.room.name}</th>
              {same(row) ? <td colSpan={2}><Slot slot={row.am} wide /></td> : <><td><Slot slot={row.am} /></td><td><Slot slot={row.pm} /></td></>}</tr>)}</tbody></table>}
      </section>
      <SideNotes title="Kalendář" items={[
        ...(selected.holiday ? [{ tone: 'warn' as const, title: 'Státní svátek', text: selected.holiday }] : []),
        { tone: 'info', title: 'Úpravy rozpisu', text: 'Změny se provádějí v modulu Rozpis sálů a zde se automaticky aktualizují.' },
      ]} />
    </>}>
      <div className={overviewStyles.dayHeader}><OverviewMeasures inline items={[
        { label: 'Sály v plánu', hint: 'Mají v měsíci alespoň jeden blok', icon: <Building2 size={17} />, value: ready ? `${number(stats.plannedRooms.size)} / ${number(rooms.length)}` : '—',
          graphic: ready && rooms.length > 0 && <OverviewRoomTicks label="Sály v plánu" on="v plánu" off="bez rozpisu" rooms={rooms.map(room => ({ id: room.id, name: room.name, active: stats.plannedRooms.has(room.id) }))} /> },
        { label: 'Přiřazené bloky', hint: 'Dopoledne a odpoledne v měsíci', icon: <CalendarDays size={17} />, value: ready ? number(stats.blocks) : '—' },
        { label: 'Použité obory', hint: 'Obory s blokem v měsíci', icon: <Layers3 size={17} />, value: ready ? number(stats.specialties) : '—' },
      ]} /></div>
      {error && <div className={financeStyles.status}><p role="alert">{tr(error)}</p><button type="button" onClick={onReload}>{tr('Zkusit znovu')}</button></div>}
      {loading && cells.every(cell => !cell || cell.rooms.length === 0) ? <div className={financeStyles.status} role="status"><p className={controls.loading}><Loader2 size={16} className={controls.spin} aria-hidden="true" />{tr('Načítám kalendář…')}</p></div>
        : <div className={styles.monthPanel}>
          <div className={styles.monthCaption}><h3>{tr('Měsíční provozní kalendář')}</h3><span>{tr('Každý sál má samostatný rozpis dopoledne a odpoledne · výběrem dne zobrazíte jeho rozpis.')}</span>
            <button type="button" className={styles.refresh} aria-label={tr('Obnovit kalendář')} title={tr('Obnovit')} disabled={loading} onClick={onReload}><RotateCcw size={13} aria-hidden="true" /></button></div>
          <div className={styles.monthScroll}><table className={styles.month}>
            <thead><tr>{WEEKDAYS.map(day => <th key={day} scope="col">{weekdayLabel(day)}</th>)}</tr></thead>
            <tbody>{Array.from({ length: cells.length / 7 }, (_, week) => <tr key={week}>{cells.slice(week * 7, week * 7 + 7).map((day, index) => !day ? <td key={`empty-${index}`} data-out="" />
              : <td key={day.key} data-holiday={day.holiday ? '' : undefined}>
                <button type="button" aria-pressed={day.key === selected.key} aria-label={t('{0}, {1} naplánovaných sálů', day.date.toLocaleDateString(getAppLocale(), { weekday: 'long', day: 'numeric', month: 'long' }), number(day.rooms.length))} onClick={() => onSelect(day.key)}>
                  <span className={styles.dayHead}><b data-today={day.key === todayKey || undefined}>{day.date.getDate()}</b>{day.holiday ? <Flag size={12} aria-hidden="true" /> : day.rooms.length > 0 && <small>{t('{0} sálů', number(day.rooms.length))}</small>}</span>
                  {day.holiday && <span className={styles.holiday} title={day.holiday}>{day.holiday}</span>}
                  {day.rooms.slice(0, 4).map(row => <span key={row.room.id} className={styles.dayRow}><i title={row.room.name}>{row.room.name}</i>{same(row) ? <Slot slot={row.am} wide /> : <><Slot slot={row.am} /><Slot slot={row.pm} /></>}</span>)}
                  {day.rooms.length > 4 && <small className={styles.more}>{t('+ {0} další sály', number(day.rooms.length - 4))}</small>}
                </button>
              </td>)}</tr>)}</tbody>
          </table></div>
        </div>}
    </SettingsBody>
  </SettingsShell>;
}
