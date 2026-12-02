'use client';
import React from 'react';
import { Activity, AlertTriangle, DoorOpen, HeartPulse, LayoutGrid, Loader2, UserPlus, Users, Wind } from 'lucide-react';
import { t, tr } from '../../../lib/i18n/translate';
import { useAppLanguage } from '../../../contexts/LanguageContext';
import { FinanceTable, number } from '../../statistics/FinanceDashboard';
import { OverviewMeasures, OverviewMeter, OverviewRoomTicks } from '../../statistics/OverviewDayMetrics';
import { SelectMenu } from '../../statistics/SelectMenu';
import controls from '../../alerts/alerts-dashboard.module.css';
import financeStyles from '../../statistics/finance-dashboard.module.css';
import overviewStyles from '../../statistics/overview-calendar.module.css';
import tableStyles from '../../statistics/room-metrics-table.module.css';
import rateStyles from '../../statistics/finance-rates.module.css';
import { SearchField, SettingsBar, SettingsBody, SettingsShell, SideCard, SideNotes } from './SettingsShell';
import styles from './settings-desktop.module.css';

export type OverviewFilter = 'all' | 'active' | 'gaps';
export type OverviewRole = 'anesthesiologist' | 'nurse';
export interface OverviewRoom {
  id: string;
  name: string;
  department: string | null;
  isActive: boolean;
  anesthesiologist: { id: string; name: string } | null;
  nurse: { id: string; name: string } | null;
  /** Stav podle workflow statusu sálu, zámku a pauzy. */
  state: { label: string; color: string };
}
export interface OverviewStats { activeRooms: number; activeStaff: number; available: number; missingSlots: number; coverage: number }

const ROLE_LABEL: Record<OverviewRole, string> = { anesthesiologist: 'Anesteziolog', nurse: 'Sestra' };

/** Přehled personálu na počítači ve vzhledu Statistik.
    Data, filtry a ukládání přes výběr personálu drží StaffOverviewModule. */
export function StaffOverviewDashboard({ rooms, visible, free, stats, departments, department, onDepartment, filter, onFilter, query, onQuery, loading, onAssign }: {
  rooms: OverviewRoom[];
  /** Sály po filtru, oddělení a hledání. */
  visible: OverviewRoom[];
  free: { id: string; name: string; role: OverviewRole }[];
  stats: OverviewStats;
  departments: string[];
  department: string;
  onDepartment: (value: string) => void;
  filter: OverviewFilter;
  onFilter: (value: OverviewFilter) => void;
  query: string;
  onQuery: (value: string) => void;
  loading: boolean;
  /** Bez oprávnění k úpravě zůstává přehled jen ke čtení. */
  onAssign?: (roomId: string, role: OverviewRole) => void;
}) {
  useAppLanguage();
  const ready = !loading;
  const gaps = rooms.filter(room => !room.anesthesiologist || !room.nurse);
  const freeDoctors = free.filter(person => person.role === 'anesthesiologist');
  const freeNurses = free.filter(person => person.role === 'nurse');
  const label = filter === 'active' ? 'Sály v provozu' : filter === 'gaps' ? 'Neobsazené pozice' : 'Všechny sály';

  const cell = (room: OverviewRoom, role: OverviewRole) => {
    const person = room[role];
    const content = person ? person.name : <span className={rateStyles.missing}>{tr('Neobsazeno')}</span>;
    if (!onAssign) return content;
    return <button type="button" className={styles.assign} aria-label={t('{0} – {1}: {2}', room.name, tr(ROLE_LABEL[role]), person ? person.name : tr('Neobsazeno'))}
      title={tr(person ? 'Změnit přiřazení' : 'Přiřadit pracovníka')} onClick={() => onAssign(room.id, role)}>
      {content}{!person && <UserPlus size={13} aria-hidden="true" />}
    </button>;
  };

  return <SettingsShell kicker="STAFF OVERVIEW" icon={Users} title="PŘEHLED" mutedTitle="PERSONÁLU" label="Výběr sálů" section={filter} onSection={id => onFilter(id as OverviewFilter)}
    sections={[{ id: 'all', label: 'Všechny sály', icon: LayoutGrid }, { id: 'active', label: 'V provozu', icon: Activity }, { id: 'gaps', label: 'Neobsazené', icon: AlertTriangle }]}>
    <SettingsBar crumb="Přehled personálu" title={label}
      filters={<SearchField label="Hledat sál nebo pracovníka" placeholder="Hledat sál nebo jméno" value={query} onChange={onQuery} />}
      actions={departments.length > 0 ? <span className={styles.select}><SelectMenu label={tr('Filtrovat podle oddělení')} value={department} onChange={onDepartment}
        options={[{ value: 'all', label: tr('Všechna oddělení') }, ...departments.map(item => ({ value: item, label: item }))]} /></span> : undefined} />
    <SettingsBody section={filter} label={label} sideLabel="Volní pracovníci" side={<>
      <SideCard icon={Wind} title="Volní anesteziologové" text="Aktivní, bez přiřazeného sálu">
        <dl>{!ready ? <div><dt>{tr('Načítám…')}</dt><dd>—</dd></div>
          : freeDoctors.length === 0 ? <div><dt>{tr('Nikdo volný')}</dt><dd>0</dd></div>
          : freeDoctors.map(person => <div key={person.id}><dt>{person.name}</dt><dd>{tr('volný')}</dd></div>)}</dl>
      </SideCard>
      <SideCard icon={HeartPulse} title="Volné sestry" text="Aktivní, bez přiřazeného sálu">
        <dl>{!ready ? <div><dt>{tr('Načítám…')}</dt><dd>—</dd></div>
          : freeNurses.length === 0 ? <div><dt>{tr('Nikdo volný')}</dt><dd>0</dd></div>
          : freeNurses.map(person => <div key={person.id}><dt>{person.name}</dt><dd>{tr('volná')}</dd></div>)}</dl>
      </SideCard>
      <SideNotes title="Obsazení sálů" items={[
        ...(ready && gaps.length > 0 ? [{ tone: 'warn' as const, title: 'Neobsazené sály', text: gaps.map(room => room.name).join(', ') }] : []),
        ...(ready && rooms.length > 0 && gaps.length === 0 ? [{ tone: 'good' as const, title: 'Obsazení', text: 'Všechny sály mají lékaře i sestru.' }] : []),
        { tone: 'info', title: 'Přiřazení', text: onAssign ? 'Kliknutím na jméno nebo prázdnou pozici otevřete výběr; uloží se jako v detailu sálu.' : 'Přiřazení je jen ke čtení.' },
      ]} />
    </>}>
      <div className={overviewStyles.dayHeader}><OverviewMeasures inline className={styles.four} items={[
        { label: 'Sály v provozu', hint: 'Plný dílek je sál na workflow kroku', icon: <Activity size={17} />, value: ready ? `${number(stats.activeRooms)} / ${number(rooms.length)}` : '—',
          graphic: ready && rooms.length > 0 && <OverviewRoomTicks label="Sály v provozu" on="v provozu" off="mimo provoz" rooms={rooms.map(room => ({ id: room.id, name: room.name, active: room.isActive }))} /> },
        { label: 'Obsazenost pozic', hint: 'Lékař a sestra na každém sále', icon: <Users size={17} />, value: ready && rooms.length > 0 ? `${number(stats.coverage)} %` : '—',
          graphic: ready && rooms.length > 0 && <OverviewMeter percent={stats.coverage} label="Obsazenost pozic" /> },
        { label: 'Na sálech v provozu', hint: 'Pracovníci přiřazení k běžícím sálům', icon: <DoorOpen size={17} />, value: ready ? number(stats.activeStaff) : '—' },
        { label: 'Chybějící pozice', hint: 'Neobsazená místa lékaře nebo sestry', icon: <AlertTriangle size={17} />, value: ready ? number(stats.missingSlots) : '—',
          foot: !ready || rooms.length === 0 ? undefined : stats.missingSlots > 0 ? { tone: 'warn', label: 'Doplnit', text: t('{0} volných', number(stats.available)) } : { tone: 'good', label: 'Plně obsazeno' } },
      ]} /></div>
      {!ready ? <div className={financeStyles.status} role="status"><p className={controls.loading}><Loader2 size={16} className={controls.spin} aria-hidden="true" />{tr('Načítám personál…')}</p></div>
        : <div className={styles.table}><FinanceTable title={label} note="Přiřazení se čte z databáze · stav podle workflow sálu." colSpan={5}
          isEmpty={visible.length === 0} emptyText={rooms.length === 0 ? 'Nemocnice zatím nemá operační sály.' : 'Filtru neodpovídá žádný sál.'}
          head={<><th scope="col" className={tableStyles.identity}>{tr('Sál')}</th><th scope="col" className={rateStyles.text}>{tr('Oddělení')}</th><th scope="col" className={rateStyles.text}>{tr('Stav')}</th><th scope="col" className={rateStyles.text}>{tr('Anesteziolog')}</th><th scope="col" className={rateStyles.text}>{tr('Sestra')}</th></>}
          foot={<><th scope="row" className={tableStyles.identity}>{tr('Celkem')}</th><td className={rateStyles.text}>{t('{0} sálů', number(visible.length))}</td><td className={rateStyles.text}>{t('{0} v provozu', number(visible.filter(room => room.isActive).length))}</td>
            <td className={rateStyles.text}>{t('{0} obsazeno', number(visible.filter(room => room.anesthesiologist).length))}</td><td className={rateStyles.text}>{t('{0} obsazeno', number(visible.filter(room => room.nurse).length))}</td></>}>
          {visible.map(room => <tr key={room.id} data-off={!room.isActive || undefined}>
            <th scope="row" className={tableStyles.identity}><span className={styles.name}>{room.name}</span></th>
            <td className={rateStyles.text}>{room.department ?? <span className={tableStyles.empty}>—</span>}</td>
            <td className={rateStyles.text}><span className={styles.calSlot} style={{ '--code': room.state.color } as React.CSSProperties}>{tr(room.state.label)}</span></td>
            <td className={rateStyles.text}>{cell(room, 'anesthesiologist')}</td>
            <td className={rateStyles.text}>{cell(room, 'nurse')}</td>
          </tr>)}
        </FinanceTable></div>}
    </SettingsBody>
  </SettingsShell>;
}
