'use client';
import React from 'react';
import { ArrowDown, ArrowUp, ClipboardList, Gauge, LayoutGrid, Timer } from 'lucide-react';
import { t, tr } from '../../lib/i18n/translate';
import { useAppLanguage } from '../../contexts/LanguageContext';
import { GlassCalendar } from './AppCharts';
import type { InsightItem } from './AppCharts';
import { Cell, FinanceTable, Head, Meter, Total, empty, financeDuration, number, share, sumOf, unit } from './FinanceDashboard';
import { inkOn } from './OverviewDayCourse';
import { OverviewMeasures, OverviewMeter, OverviewRoomBars, OverviewRoomTicks } from './OverviewDayMetrics';
import financeStyles from './finance-dashboard.module.css';
import overviewStyles from './overview-calendar.module.css';
import tableStyles from './room-metrics-table.module.css';
import styles from './tab-dashboard.module.css';

export type RoomsSection = 'rooms' | 'phases' | 'live';
export type RoomsSort = 'name' | 'utilization' | 'operations';

export interface RoomRow {
  id: string;
  name: string;
  department: string;
  septic: boolean;
  /** Bez známé kapacity se vytížení neodhaduje. */
  utilization: number | null;
  operations: number;
  avgMinutes: number | null;
  rate: number | null;
  /** Živý stav: co je v sále právě teď. */
  state: { label: string; color: string };
  phase: { title: string; color: string } | null;
  queue: number;
}
export interface RoomsModel {
  rooms: RoomRow[];
  utilization: number | null;
  operations: number;
  phases: { label: string; minutes: number; percent: number; color: string }[];
  insights: InsightItem[];
  scopeNote: string;
  /** Období Den: výkony a vytížení mají jiné okno. */
  dayNote: boolean;
}

const inUse = (room: RoomRow) => room.operations > 0 || (room.utilization ?? 0) > 0;
const Phase = ({ title, color }: { title: string; color: string }) => <span className={styles.swatch}><i aria-hidden="true" style={{ backgroundColor: color }} />{tr(title)}</span>;

function SortHead({ label, value, sort, onSort, first }: { label: string; value: RoomsSort; sort: RoomsSort; onSort: (sort: RoomsSort) => void; first?: boolean }) {
  const active = sort === value;
  const Icon = value === 'name' ? ArrowUp : ArrowDown;
  return <th scope="col" className={first ? tableStyles.identity : tableStyles.numeric} aria-sort={active ? value === 'name' ? 'ascending' : 'descending' : undefined}>
    <button type="button" className={styles.sort} data-first={first || undefined} data-active={active || undefined} onClick={() => onSort(value)} title={t('Seřadit podle sloupce {0}', tr(label))}>{tr(label)}<Icon size={12} aria-hidden="true" /></button>
  </th>;
}

function Rooms({ model, sort, onSort, onOpen }: { model: RoomsModel; sort: RoomsSort; onSort: (sort: RoomsSort) => void; onOpen: (id: string) => void }) {
  const { rooms } = model;
  return <FinanceTable title="Výkonnost operačních sálů" colSpan={6} isEmpty={rooms.length === 0} emptyText="Žádné sály k zobrazení."
    note="Vytížení a výkony v pracovní době sálu · průměrný výkon z fáze chirurgického výkonu · výběrem sálu otevřete jeho statistiky · „—“ údaj není změřený."
    extra={[model.scopeNote, model.dayNote ? tr('Počty výkonů používají posledních 24 hodin; využití se vztahuje k aktuálnímu provoznímu dni od 07:00.') : ''].filter(Boolean).map(text => tr(text)).join(' ')}
    head={<><SortHead first label="Operační sál" value="name" sort={sort} onSort={onSort} /><SortHead label="Vytížení" value="utilization" sort={sort} onSort={onSort} />
      <SortHead label="Výkony" value="operations" sort={sort} onSort={onSort} /><Head label="Podíl výkonů" /><Head label="Průměrný výkon" /><Head label="Sazba" /></>}
    foot={<><Total /><Cell>{model.utilization === null ? empty : <>{number(model.utilization)} %<small>{tr('průměr')}</small></>}</Cell>
      <Cell>{number(model.operations)}</Cell><Cell>{model.operations > 0 ? '100 %' : empty}</Cell><Cell>{empty}</Cell><Cell>{empty}</Cell></>}>
    {rooms.map(room => <tr key={room.id}>
      <th scope="row" className={tableStyles.identity}><button type="button" className={financeStyles.room} onClick={() => onOpen(room.id)}
        aria-label={t('Zobrazit statistiky sálu {0}', room.name)}>{room.name}{(room.department || room.septic) && <small>{[tr(room.department), room.septic ? tr('Septický') : ''].filter(Boolean).join(' · ')}</small>}</button></th>
      <td className={tableStyles.numeric}>{room.utilization === null ? empty : <Meter percent={room.utilization} label={`${number(room.utilization)} %`} />}</td>
      <Cell>{room.operations > 0 ? <b>{number(room.operations)}</b> : <span className={tableStyles.empty}>0</span>}</Cell>
      <Cell>{room.operations > 0 ? share(room.operations, model.operations) : empty}</Cell>
      <Cell>{room.avgMinutes === null ? empty : financeDuration(room.avgMinutes)}</Cell>
      <Cell>{room.rate === null ? empty : <>{number(room.rate)}{unit('Kč/h')}</>}</Cell>
    </tr>)}
  </FinanceTable>;
}

function Phases({ model }: { model: RoomsModel }) {
  const { phases } = model;
  const total = sumOf(phases, phase => phase.minutes);
  let sum = 0;
  return <>
    {phases.length > 0 && <section className={financeStyles.chartCard} aria-label={tr('Složení naměřeného času')}>
      <h3>{tr('Složení naměřeného času')}</h3>
      <div className={styles.strip} aria-hidden="true">{phases.map(phase => <i key={phase.label} title={`${tr(phase.label)} · ${financeDuration(phase.minutes)} · ${number(phase.percent, 1)} %`}
        style={{ flexGrow: phase.percent, backgroundColor: phase.color, color: inkOn(phase.color) }}>{phase.percent >= 6 && <em>{number(phase.percent)} %</em>}</i>)}</div>
    </section>}
    <FinanceTable title="Čas naměřených provozních fází" colSpan={4} isEmpty={phases.length === 0} emptyText="Pro vybraný rozsah nejsou k dispozici naměřené fáze."
      note="Intervaly jsou omezené na pracovní dobu sálů · pauzy se odečítají z běžných fází a vykazují samostatně · Sál připraven se nezapočítává." extra={model.scopeNote}
      head={<><Head first label="Fáze" /><Head label="Doba" /><Head label="Podíl" /><Head label="Kumulativně" /></>}
      foot={<><Total /><Cell>{financeDuration(total)}</Cell><Cell>100 %</Cell><Cell>{empty}</Cell></>}>
      {phases.map(phase => {
        sum += phase.percent;
        return <tr key={phase.label}>
          <th scope="row" className={tableStyles.identity}><Phase title={phase.label} color={phase.color} /></th>
          <Cell><b>{phase.minutes < 1 ? '<1 min' : financeDuration(phase.minutes)}</b></Cell>
          <td className={tableStyles.numeric}><Meter percent={phase.percent} label={`${number(phase.percent, 1)} %`} /></td>
          <Cell>{number(sum, 1)} %</Cell>
        </tr>;
      })}
    </FinanceTable>
  </>;
}

function Live({ model }: { model: RoomsModel }) {
  return <div className="print-hide"><FinanceTable title="Sály právě teď" colSpan={4} isEmpty={model.rooms.length === 0} emptyText="Žádné sály k zobrazení."
    note="Živý stav sálů v okamžiku zobrazení."
    head={<><Head first label="Operační sál" /><th scope="col" className={styles.text}>{tr('Aktuální stav')}</th><th scope="col" className={styles.text}>{tr('Aktuální fáze')}</th><Head label="Pacienti ve frontě" /></>}>
    {model.rooms.map(room => <tr key={room.id}>
      <th scope="row" className={tableStyles.identity}>{room.name}</th>
      <td className={styles.text}><span className={tableStyles.status} style={{ color: room.state.color }}><span className={tableStyles.stateIcon} aria-hidden="true" /><span className={tableStyles.stateLabel}>{tr(room.state.label)}</span></span></td>
      <td className={styles.text}>{room.phase ? <Phase title={room.phase.title} color={room.phase.color} /> : empty}</td>
      <Cell>{number(room.queue)}</Cell>
    </tr>)}
  </FinanceTable></div>;
}

/** Sály na počítači ve stejném rozvržení jako Přehled; čísla dodává RoomsTab. */
export function RoomsDashboard({ model, section, sort, onSort, onOpen, day, daySelected, onDayChange, minDate, heat, today }: {
  model: RoomsModel;
  section: RoomsSection;
  sort: RoomsSort;
  onSort: (sort: RoomsSort) => void;
  onOpen: (id: string) => void;
  day: Date;
  daySelected: boolean;
  onDayChange: (day: Date) => void;
  minDate: Date;
  heat: Record<string, number>;
  today: Date;
}) {
  useAppLanguage();
  const { rooms, phases, utilization, operations } = model;
  const byName = [...rooms].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const idle = byName.filter(room => !inUse(room));
  const busiest = [...byName].sort((a, b) => b.operations - a.operations)[0];
  const known = rooms.filter(room => room.utilization !== null);
  const measured = sumOf(phases, phase => phase.minutes);
  return <div className={`${overviewStyles.overview} print-section`}>
    <div className={overviewStyles.dayLayout}>
      <section className={overviewStyles.dayPanel} aria-label={tr('Operační sály')}>
        <div className={overviewStyles.tableCard}>
          <div className={overviewStyles.dayHeader}>
            <OverviewMeasures inline items={[
              { label: 'Vytížení sálů', hint: 'Průměr sálů se známou kapacitou', icon: <Gauge size={17} />, value: utilization === null ? '—' : `${number(utilization)} %`,
                graphic: utilization !== null && <OverviewMeter percent={Math.round(utilization)} label="Vytížení sálů" />,
                foot: { tone: known.length < rooms.length ? 'warn' : 'info', label: t('{0} z {1} sálů', known.length, rooms.length), text: tr('se známou kapacitou') } },
              { label: 'Výkony', hint: 'Po sálech v pracovní době', icon: <ClipboardList size={17} />, value: number(operations),
                graphic: rooms.length > 0 && <OverviewRoomBars label="Výkony po sálech" rooms={byName.map(room => ({ id: room.id, name: room.name, count: room.operations }))} />,
                foot: busiest && busiest.operations > 0 ? { tone: 'info', label: 'Nejvíc výkonů', text: busiest.name } : { tone: 'info', label: 'Bez výkonu' } },
              { label: 'Sály s provozem', hint: 'Plný dílek je sál s provozem', icon: <LayoutGrid size={17} />, value: `${rooms.length - idle.length} / ${rooms.length}`,
                graphic: rooms.length > 0 && <OverviewRoomTicks rooms={byName.map(room => ({ id: room.id, name: room.name, active: inUse(room) }))} />,
                foot: rooms.length === 0 ? { tone: 'info', label: 'Žádné sály k zobrazení.' } : idle.length > 0 ? { tone: 'warn', label: 'Bez provozu', text: idle.map(room => room.name).join(', ') } : { tone: 'good', label: 'Všechny sály v provozu' } },
            ]} />
          </div>
          {section === 'rooms' && <Rooms model={model} sort={sort} onSort={onSort} onOpen={onOpen} />}
          {section === 'phases' && <Phases model={model} />}
          {section === 'live' && <Live model={model} />}
        </div>
      </section>
      <aside className={overviewStyles.daySidebar} aria-label={tr('Vybraný den')}>
        <GlassCalendar className={`${overviewStyles.calendar} print-hide`} value={day} selected={daySelected} onChange={onDayChange} minDate={minDate} heat={heat} accent="#1c1c1e" today={today} browseFuture />
        <OverviewMeasures inline className={overviewStyles.sideMeasure} items={[{
          label: 'Naměřený čas', hint: 'Provozní fáze v pracovní době', icon: <Timer size={17} />, value: measured > 0 ? financeDuration(measured) : '—',
          graphic: measured > 0 && <OverviewRoomBars label="Doba po fázích" rooms={phases.map(phase => ({ id: phase.label, name: tr(phase.label), count: phase.minutes }))} format={financeDuration} />,
          foot: phases.length > 0 ? { tone: 'info', label: t('{0} času', share(phases[0].minutes, measured)), text: tr(phases[0].label) } : { tone: 'info', label: 'Bez naměřených fází' },
        }]} />
        <section className={overviewStyles.insights}>
          <h3>{tr('Co zlepšit a urychlit')}</h3>
          <ul>{model.insights.length > 0 ? model.insights.map(item => <li key={item.title} data-tone={item.tone}><div><strong>{tr(item.title)}</strong><p>{tr(item.text)}</p></div></li>)
            : <li data-tone="info"><div><p>{tr('Pro zobrazení doporučení nejsou k dispozici data sálů.')}</p></div></li>}</ul>
        </section>
      </aside>
    </div>
  </div>;
}
