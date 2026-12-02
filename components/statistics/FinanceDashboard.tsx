'use client';
import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Banknote, Clock3, Coins, DoorOpen, Gauge, X } from 'lucide-react';
import { t, tr } from '../../lib/i18n/translate';
import { getAppLocale } from '../../lib/i18n/language';
import { useAppLanguage } from '../../contexts/LanguageContext';
import { GlassCalendar } from './AppCharts';
import { inkOn, pattern, textWidth, useWidth } from './OverviewDayCourse';
import { OverviewMeasures, OverviewMeter, OverviewRoomBars, OverviewRoomTicks } from './OverviewDayMetrics';
import courseStyles from './overview-day-course.module.css';
import overviewStyles from './overview-calendar.module.css';
import tableStyles from './room-metrics-table.module.css';
import dialogStyles from './statistics-export-dialog.module.css';
import styles from './finance-dashboard.module.css';

export type FinanceSection = 'rooms' | 'phases' | 'losses' | 'departments' | 'days';
export const FINANCE_DELAY_COST_NOTE = 'Náklady na zpoždění nelze spolehlivě vyčíslit. Hlášení o pozdním příchodu neuvádí délku zpoždění. Plánovaný začátek lze porovnat se skutečností pouze u prvního výkonu dne s ranním rozpisem.';

/** Co ukazuje hlavička Statistik: vybraný den a počty v sekcích; bez načtených dat počty nejsou. */
export interface FinanceHeader {
  day: Date | null;
  counts: Record<FinanceSection, number> | null;
}

export interface FinanceRoomRow {
  id: string;
  name: string;
  department: string;
  rate: number | null;
  hours: number;
  capacityHours: number;
  cost: number | null;
  utilizationPct: number;
  opsCount: number;
  configured: boolean;
  downtimeMinutes: number;
  downtimeIntervals: number;
  downtimeCost: number | null;
  delayedStartMinutes: number;
  delayedStartDays: number;
  scheduledDaysWithOperation: number;
  lateSurgeon: number;
  lateAnesthesiologist: number;
  patientNotReady: number;
  surgeonSpecialties: { name: string; count: number }[];
}
export interface FinancePhaseCost { name: string; hours: number; cost: number }
export interface FinanceModel {
  rooms: FinanceRoomRow[];
  roomPhases: { id: string; name: string; cost: number; phases: FinancePhaseCost[] }[];
  phaseColumns: { name: string; color: string }[];
  departments: { label: string; value: number; hours: number; ops: number }[];
  days: { date: string; label: string; hours: number; cost: number }[];
  summary: { totalCost: number; totalHours: number; avgRate: number; costPerOperation: number; costPerHour: number; configuredCount: number; unconfiguredCount: number };
  operations: number;
  utilization: number | null;
  /** Roční výběr má denní řadu jen za posledních 30 dnů. */
  yearly: boolean;
  scopeNote: string;
}

export const number = (value: number, digits = 0) => value.toLocaleString(getAppLocale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const financeMoney = (value: number) => `${number(value)} Kč`;
/** Do karet a popisků: zkrácená částka, přesná je vždy v tabulce. */
export const financeMoneyShort = (value: number) => value >= 1_000_000 ? t('{0} mil. Kč', number(value / 1_000_000, 2))
  : value >= 100_000 ? t('{0} tis. Kč', number(value / 1_000)) : financeMoney(value);
export const financeDuration = (minutes: number) => {
  const rounded = Math.round(minutes);
  if (rounded < 60) return `${rounded} min`;
  return rounded % 60 ? `${Math.floor(rounded / 60)} h ${rounded % 60} min` : `${rounded / 60} h`;
};
export const share = (part: number, whole: number) => {
  const percent = part / whole * 100;
  return `${number(percent, percent > 0 && percent < 10 ? 1 : 0)} %`;
};
export const sumOf = <T,>(items: T[], value: (item: T) => number) => items.reduce((total, item) => total + value(item), 0);

export const empty = <span className={tableStyles.empty}>—</span>;
const missingRate = () => <span className={styles.missing}>{tr('Sazba chybí')}</span>;
export const unit = (text: string) => <span className={tableStyles.unit}> {tr(text)}</span>;
const hours = (value: number) => <>{number(value, 1)}{unit('h')}</>;
const money = (value: number | null) => value === null ? missingRate() : <>{number(value)}{unit('Kč')}</>;
const count = (value: number) => value === 0 ? <span className={tableStyles.empty}>0</span> : <>{number(value)}×</>;

export function Meter({ percent, label }: { percent: number; label: string }) {
  return <span className={styles.meter}><span className={tableStyles.track} data-meter="" aria-hidden="true">
    <span style={{ width: `${Math.max(0, Math.min(100, percent))}%` }} /></span><span className={styles.meterValue}>{label}</span></span>;
}

/** Tabulka v kartě se stejným rámem, nadpisem a úplnou mřížkou jako v Přehledu. */
export function FinanceTable({ title, note, extra, head, colSpan, isEmpty, emptyText, foot, children }: {
  title: string; note: string; extra?: string; head: React.ReactNode; colSpan: number; isEmpty: boolean; emptyText: string; foot?: React.ReactNode; children: React.ReactNode;
}) {
  return <div className={tableStyles.panel}>
    <div className={tableStyles.scroll} role="region" aria-label={tr(title)} tabIndex={0}
      onScroll={event => { event.currentTarget.toggleAttribute('data-scrolled', event.currentTarget.scrollLeft > 0); }}>
      <table className={`${tableStyles.table} ${styles.table}`}>
        <caption className={tableStyles.caption}><h3>{tr(title)}</h3>{tr(note)}{extra && <> {tr(extra)}</>}</caption>
        <thead><tr>{head}</tr></thead>
        <tbody>{children}{isEmpty && <tr><td colSpan={colSpan} className={tableStyles.emptyState}>{tr(emptyText)}</td></tr>}</tbody>
        {!isEmpty && foot && <tfoot><tr>{foot}</tr></tfoot>}
      </table>
    </div>
  </div>;
}
export const Head = ({ label, first }: { label: string; first?: boolean }) =>
  <th scope="col" className={first ? tableStyles.identity : tableStyles.numeric}>{tr(label)}</th>;
export const Cell = ({ children }: { children: React.ReactNode }) => <td className={tableStyles.numeric}>{children}</td>;
export const Total = () => <th scope="row" className={tableStyles.identity}>{tr('Celkem')}</th>;

function RoomCosts({ model, onOpen }: { model: FinanceModel; onOpen: (id: string) => void }) {
  const { rooms, summary } = model;
  const known = rooms.filter(room => room.capacityHours > 0);
  return <FinanceTable title="Náklady jednotlivých sálů" colSpan={8} isEmpty={rooms.length === 0} emptyText="Žádné sály k zobrazení."
    note="Naměřený čas × hodinová sazba, klidový stav se nezapočítává · součet hodin a podíl jen ze sálů se sazbou · výběrem sálu otevřete rozpad nákladů." extra={model.scopeNote}
    head={<><Head first label="Operační sál" /><Head label="Sazba" /><Head label="Provoz" /><Head label="Kapacita" /><Head label="Využití" /><Head label="Výkony" /><Head label="Náklady" /><Head label="Podíl" /></>}
    foot={<><Total /><Cell>{summary.configuredCount > 0 ? <>{number(summary.avgRate)}{unit('Kč/h')}<small>{tr('průměr')}</small></> : empty}</Cell>
      <Cell>{summary.configuredCount > 0 ? hours(summary.totalHours) : empty}</Cell>
      <Cell>{known.length > 0 ? hours(sumOf(known, room => room.capacityHours)) : empty}</Cell>
      <Cell>{model.utilization === null ? empty : <>{number(model.utilization)} %<small>{tr('průměr')}</small></>}</Cell>
      <Cell>{number(model.operations)}</Cell><Cell>{summary.configuredCount > 0 ? money(summary.totalCost) : empty}</Cell>
      <Cell>{summary.totalCost > 0 ? '100 %' : empty}</Cell></>}>
    {rooms.map(room => <tr key={room.id}>
      <th scope="row" className={tableStyles.identity}><button type="button" className={styles.room} onClick={() => onOpen(room.id)}
        aria-label={t('Zobrazit rozpad nákladů sálu {0}', room.name)}>{room.name}{room.department && <small>{tr(room.department)}</small>}</button></th>
      <Cell>{room.rate === null ? missingRate() : <>{number(room.rate)}{unit('Kč/h')}</>}</Cell>
      <Cell>{room.hours > 0 ? hours(room.hours) : empty}</Cell>
      <Cell>{room.capacityHours > 0 ? hours(room.capacityHours) : empty}</Cell>
      <td className={tableStyles.numeric}>{room.capacityHours > 0 ? <Meter percent={room.utilizationPct} label={`${number(room.utilizationPct)} %`} /> : empty}</td>
      <Cell>{number(room.opsCount)}</Cell>
      <Cell>{room.cost === null || room.hours <= 0 ? empty : <b>{money(room.cost)}</b>}</Cell>
      <Cell>{room.cost === null || room.hours <= 0 || summary.totalCost <= 0 ? empty : share(room.cost, summary.totalCost)}</Cell>
    </tr>)}
  </FinanceTable>;
}

/** Osa od nuly po celý dílek za nejdražším sálem; dílek je 1, 2 nebo 5 krát mocnina deseti. */
export function financeAxis(peak: number): number[] {
  if (!(peak > 0)) return [];
  const power = 10 ** Math.floor(Math.log10(peak / 8));
  const step = [1, 2, 5, 10].map(factor => factor * power).find(value => peak / value <= 8) ?? power * 10;
  return Array.from({ length: Math.ceil(peak / step) + 1 }, (_, index) => index * step);
}
/** Popisky osy v jedné jednotce podle jejího konce. */
const axisMoney = (value: number, step: number, end: number) => {
  if (value === 0) return t('{0} Kč', '0');
  const [size, text] = end >= 1_000_000 ? [1_000_000, '{0} mil. Kč'] : end >= 10_000 ? [1_000, '{0} tis. Kč'] : [1, '{0} Kč'];
  return t(text as string, number(value / (size as number), step % (size as number) ? (step * 10 % (size as number) ? 2 : 1) : 0));
};

/** Skladba nákladů ve vzhledu Průběhu dne: řádek sálu, pruh z fází v barvách nemocnice, místo hodin osa v Kč. */
function PhaseCourse({ model, onOpen }: { model: FinanceModel; onOpen: (id: string) => void }) {
  const { phaseColumns } = model;
  const plotRef = React.useRef<HTMLDivElement>(null);
  const width = useWidth(plotRef);
  const [pointer, setPointer] = React.useState<number | null>(null);
  const [hovered, setHovered] = React.useState<string | null>(null);
  const measured = model.roomPhases.filter(room => room.phases.length > 0).map(room => ({
    ...room, total: sumOf(room.phases, phase => phase.cost), hours: sumOf(room.phases, phase => phase.hours),
    phases: phaseColumns.flatMap(column => { const phase = room.phases.find(item => item.name === column.name); return phase ? [{ ...phase, color: column.color }] : []; }),
  })).sort((a, b) => b.total - a.total);
  const ticks = financeAxis(measured[0]?.total ?? 0);
  if (ticks.length === 0) return null;
  const end = ticks[ticks.length - 1];
  const idle = model.rooms.filter(room => room.configured && !measured.some(item => item.id === room.id));
  const rows = [...measured, ...idle.map(room => ({ id: room.id, name: room.name, total: 0, hours: 0, phases: [] as typeof measured[number]['phases'] }))];
  const unpriced = model.rooms.filter(room => !room.configured);
  const active = rows.findIndex(room => room.id === hovered);
  const centre = active < 0 ? 0 : rows[active].total / end * 50;
  return <figure className={courseStyles.course} aria-label={tr('Skladba nákladů po sálech')}>
    <figcaption>
      <h3>{tr('Skladba nákladů po sálech')} <small>{tr('náklady sálů · fáze v pořadí cyklu')}</small></h3>
      <ul className={courseStyles.legend}>
        {phaseColumns.map(phase => <li key={phase.name}><i aria-hidden="true" data-look={pattern(phase.name)} style={{ '--c': phase.color } as React.CSSProperties} />{tr(phase.name)}</li>)}
      </ul>
    </figcaption>
    <div className={[courseStyles.axis, styles.courseAxis].join(' ')} aria-hidden="true">{ticks.map(tick => <span key={tick} style={{ left: `${tick / end * 100}%` }}>{axisMoney(tick, ticks[1], end)}</span>)}</div>
    <div className={[courseStyles.body, styles.courseBody].join(' ')}
      onMouseMove={event => {
        const box = plotRef.current?.getBoundingClientRect();
        const part = box && box.width > 0 ? (event.clientX - box.left) / box.width : -1;
        setPointer(part >= 0 && part <= 1 ? part : null);
      }}
      onMouseLeave={() => { setPointer(null); setHovered(null); }}>
      <div className={courseStyles.plot} ref={plotRef} aria-hidden="true">
        {ticks.map(tick => <i key={tick} className={courseStyles.hour} style={{ left: `${tick / end * 100}%` }} />)}
      </div>
      {rows.map((room, row) => {
        const px = room.total / end * width;
        const rate = model.rooms.find(item => item.id === room.id)?.rate;
        const texts = [`${financeMoney(room.total)} · ${number(room.hours, 1)} h`, financeMoney(room.total)];
        const title = texts.find(text => px > textWidth(text, 11));
        return <div key={room.id} className={courseStyles.row} data-active={hovered === room.id || undefined}>
          <div className={courseStyles.head}>
            <span className={courseStyles.icon} aria-hidden="true"><DoorOpen size={14} /></span>
            <span><b>{room.name}</b><small>{rate == null ? tr('Sazba chybí') : `${number(rate)} Kč/h`}</small></span>
          </div>
          <div className={courseStyles.track}>
            {room.phases.length === 0 ? <span className={courseStyles.off}>{tr('Bez naměřeného provozu')}</span>
              : <button type="button" className={courseStyles.trip} aria-label={[t('Zobrazit rozpad nákladů sálu {0}', room.name), texts[0]].join(', ')}
                style={{ left: 0, width: `${room.total / end * 100}%`, '--c': room.phases[0].color, '--d': `${row * 45}ms` } as React.CSSProperties}
                onMouseEnter={() => setHovered(room.id)} onMouseLeave={() => setHovered(null)}
                onFocus={() => setHovered(room.id)} onBlur={() => setHovered(null)} onClick={() => onOpen(room.id)}>
                <span className={[courseStyles.title, styles.courseTitle].join(' ')}>{title ?? texts[0]}</span>
                <span className={courseStyles.segments}>{room.phases.map((phase, part) => {
                  const look = pattern(phase.name);
                  const before = sumOf(room.phases.slice(0, part), item => item.cost);
                  const text = [financeMoneyShort(phase.cost), share(phase.cost, room.total)].find(label => phase.cost / room.total * px > textWidth(label, 10));
                  return <i key={phase.name} data-look={look} style={{ left: `${before / room.total * 100}%`, width: `${phase.cost / room.total * 100}%`, '--c': phase.color, color: look ? undefined : inkOn(phase.color) } as React.CSSProperties}>
                    {text && <em>{text}</em>}
                  </i>;
                })}</span>
              </button>}
          </div>
        </div>;
      })}
      <div className={courseStyles.overlay} aria-hidden="true">
        {pointer !== null && <span className={courseStyles.pointer} style={{ left: `${pointer * 100}%` }}>
          <b style={{ transform: `translateX(-${pointer * 100}%)` }}>{financeMoney(pointer * end)}</b>
        </span>}
        {active >= 0 && <div className={[courseStyles.card, styles.courseCard].join(' ')} data-above={active > rows.length / 2 || undefined}
          style={{ left: `${centre}%`, transform: `translateX(-${centre}%)`, '--row': active } as React.CSSProperties}>
          <strong>{rows[active].name}</strong>
          <span>{financeMoney(rows[active].total)} · {number(rows[active].hours, 1)} h</span>
          <ul>{rows[active].phases.map(phase => <li key={phase.name}>
            <i style={{ backgroundColor: phase.color }} />{tr(phase.name)}<b>{financeMoney(phase.cost)}</b><small>{share(phase.cost, rows[active].total)}</small>
          </li>)}</ul>
        </div>}
      </div>
    </div>
    {unpriced.length > 0 && <p className={courseStyles.idle}>{tr('Sály bez sazby')}: {unpriced.map(room => room.name.trim()).join(' · ')}</p>}
  </figure>;
}

function PhaseCosts({ model, onOpen }: { model: FinanceModel; onOpen: (id: string) => void }) {
  const { roomPhases, phaseColumns } = model;
  const costOf = (room: FinanceModel['roomPhases'][number], phase: string) => room.phases.find(item => item.name === phase)?.cost;
  const total = sumOf(roomPhases, room => sumOf(room.phases, phase => phase.cost));
  const phaseTotal = (phase: string) => sumOf(roomPhases, room => costOf(room, phase) ?? 0);
  const emptyText = 'Pro vybraný rozsah nejsou dostupné fáze s kladným vypočteným nákladem.';
  return <>
    <PhaseCourse model={model} onOpen={onOpen} />
    <FinanceTable title="Náklady podle fází" colSpan={phaseColumns.length + 2} isEmpty={roomPhases.length === 0} emptyText={emptyText}
      note="Částky v Kč · sály se sazbou a naměřeným časem · „—“ fáze není zaznamenaná."
      head={<><Head first label="Operační sál" />{phaseColumns.map(phase => <th key={phase.name} scope="col" className={[tableStyles.numeric, styles.phaseHead].join(' ')}>
        <i aria-hidden="true" style={{ backgroundColor: phase.color }} />{tr(phase.name)}</th>)}<Head label="Celkem" /></>}
      foot={<><Total />{phaseColumns.map(phase => <Cell key={phase.name}>{number(phaseTotal(phase.name))}<small>{share(phaseTotal(phase.name), total)}</small></Cell>)}<Cell>{number(total)}</Cell></>}>
      {roomPhases.map(room => <tr key={room.id}>
        <th scope="row" className={tableStyles.identity}>{room.name}</th>
        {phaseColumns.map(phase => <Cell key={phase.name}>{costOf(room, phase.name) === undefined ? empty : number(costOf(room, phase.name) ?? 0)}</Cell>)}
        <Cell><b>{number(sumOf(room.phases, phase => phase.cost))}</b></Cell>
      </tr>)}
    </FinanceTable>
  </>;
}

function Losses({ model, onOpen }: { model: FinanceModel; onOpen: (id: string) => void }) {
  const { rooms } = model;
  const priced = rooms.some(room => room.configured);
  const planned = rooms.filter(room => room.scheduledDaysWithOperation > 0);
  return <FinanceTable title="Prostoje a zpoždění" colSpan={8} isEmpty={rooms.length === 0} emptyText="Žádné sály k zobrazení."
    note="Prostoj je doba od konce výkonu k dalšímu začátku téhož dne v pracovní době · pozdní začátek se počítá od 60 minut po plánu a jen ve dnech s ranním rozpisem · poslední tři sloupce jsou odeslaná hlášení."
    extra={FINANCE_DELAY_COST_NOTE}
    head={<><Head first label="Operační sál" /><Head label="Prostoj" /><Head label="Intervalů" /><Head label="Náklad prostoje" /><Head label="Pozdní začátek" /><Head label="Pozdní operatér" /><Head label="Pozdní anesteziolog" /><Head label="Nepřipravený pacient" /></>}
    foot={<><Total /><Cell>{financeDuration(sumOf(rooms, room => room.downtimeMinutes))}</Cell><Cell>{number(sumOf(rooms, room => room.downtimeIntervals))}</Cell>
      <Cell>{priced ? money(sumOf(rooms, room => room.downtimeCost ?? 0)) : empty}</Cell>
      <Cell>{planned.length > 0 ? <>{financeDuration(sumOf(planned, room => room.delayedStartMinutes))}<small>{t('{0} z {1} dnů', sumOf(planned, room => room.delayedStartDays), sumOf(planned, room => room.scheduledDaysWithOperation))}</small></> : empty}</Cell>
      <Cell>{count(sumOf(rooms, room => room.lateSurgeon))}</Cell><Cell>{count(sumOf(rooms, room => room.lateAnesthesiologist))}</Cell><Cell>{count(sumOf(rooms, room => room.patientNotReady))}</Cell></>}>
    {rooms.map(room => <tr key={room.id}>
      <th scope="row" className={tableStyles.identity}><button type="button" className={styles.room} onClick={() => onOpen(room.id)}
        aria-label={t('Zobrazit rozpad nákladů sálu {0}', room.name)}>{room.name}</button></th>
      <Cell>{room.downtimeIntervals > 0 ? financeDuration(room.downtimeMinutes) : empty}</Cell>
      <Cell>{room.downtimeIntervals > 0 ? number(room.downtimeIntervals) : empty}</Cell>
      <Cell>{room.downtimeIntervals > 0 ? money(room.downtimeCost) : empty}</Cell>
      <Cell>{room.scheduledDaysWithOperation === 0 ? <span className={tableStyles.empty}>{tr('Bez rozpisu')}</span>
        : room.delayedStartMinutes > 0 ? <>{financeDuration(room.delayedStartMinutes)}<small>{t('{0} z {1} dnů', room.delayedStartDays, room.scheduledDaysWithOperation)}</small></> : tr('Včas')}</Cell>
      <Cell>{count(room.lateSurgeon)}</Cell><Cell>{count(room.lateAnesthesiologist)}</Cell><Cell>{count(room.patientNotReady)}</Cell>
    </tr>)}
  </FinanceTable>;
}

function Departments({ model }: { model: FinanceModel }) {
  const { departments, summary } = model;
  return <FinanceTable title="Náklady podle oddělení" colSpan={6} isEmpty={departments.length === 0} emptyText="Žádná oddělení s nastavenými sazbami."
    note="Součty sálů s nastavenou sazbou podle oddělení sálu."
    head={<><Head first label="Oddělení" /><Head label="Provoz" /><Head label="Výkony" /><Head label="Náklad na výkon" /><Head label="Náklady" /><Head label="Podíl" /></>}
    foot={<><Total /><Cell>{hours(summary.totalHours)}</Cell><Cell>{number(sumOf(departments, item => item.ops))}</Cell>
      <Cell>{sumOf(departments, item => item.ops) > 0 ? money(summary.costPerOperation) : empty}</Cell><Cell>{money(summary.totalCost)}</Cell><Cell>{summary.totalCost > 0 ? '100 %' : empty}</Cell></>}>
    {departments.map(item => <tr key={item.label}>
      <th scope="row" className={tableStyles.identity}>{tr(item.label || 'Bez přiřazeného oddělení')}</th>
      <Cell>{item.hours > 0 ? hours(item.hours) : empty}</Cell><Cell>{number(item.ops)}</Cell>
      <Cell>{item.ops > 0 ? money(item.value / item.ops) : empty}</Cell><Cell><b>{money(item.value)}</b></Cell>
      <td className={tableStyles.numeric}>{summary.totalCost > 0 ? <Meter percent={item.value / summary.totalCost * 100} label={share(item.value, summary.totalCost)} /> : empty}</td>
    </tr>)}
  </FinanceTable>;
}

function Days({ model }: { model: FinanceModel }) {
  const { days } = model;
  const peak = Math.max(0, ...days.map(day => day.cost));
  const priced = model.summary.configuredCount > 0;
  const total = sumOf(days, day => day.cost);
  const longDate = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString(getAppLocale(), { weekday: 'long', day: 'numeric', month: 'numeric', year: 'numeric' });
  const note = model.yearly ? 'Posledních 30 kalendářních dnů, i při výběru roku · hodiny zahrnují i sály bez sazby, náklady jen sály se sazbou.'
    : 'Hodiny zahrnují i sály bez sazby, náklady jen sály se sazbou · „—“ den bez naměřeného provozu.';
  return <>
    {days.length > 0 && <section className={styles.chartCard} aria-label={tr('Náklady po dnech')}>
      <h3>{tr('Náklady po dnech')}</h3>
      <div className={styles.chart} aria-hidden="true">{days.map((day, index) => <div key={day.date} title={`${longDate(day.date)} · ${day.hours > 0 ? financeMoney(day.cost) : tr('bez provozu')}`}>
        <span>{day.cost > 0 && day.cost === peak ? financeMoneyShort(day.cost) : ''}</span>
        <i data-peak={(day.cost > 0 && day.cost === peak) || undefined} data-empty={day.cost <= 0 || undefined} style={{ height: day.cost > 0 ? `${day.cost / peak * 100}%` : undefined }} />
        <small>{days.length <= 10 || (days.length - 1 - index) % 5 === 0 ? day.label : ''}</small></div>)}</div>
    </section>}
    <FinanceTable title="Denní vývoj nákladů" colSpan={4} isEmpty={days.length === 0} emptyText="Denní vývoj ukazuje období týden, měsíc a rok." note={note}
      head={<><Head first label="Datum" /><Head label="Provoz" /><Head label="Náklady" /><Head label="Podíl" /></>}
      foot={<><Total /><Cell>{hours(sumOf(days, day => day.hours))}</Cell><Cell>{priced ? money(total) : empty}</Cell><Cell>{total > 0 ? '100 %' : empty}</Cell></>}>
      {[...days].reverse().map(day => <tr key={day.date}>
        <th scope="row" className={[tableStyles.identity, styles.day].join(' ')}>{longDate(day.date)}</th>
        <Cell>{day.hours > 0 ? hours(day.hours) : empty}</Cell><Cell>{day.hours > 0 && priced ? <b>{money(day.cost)}</b> : empty}</Cell>
        <td className={tableStyles.numeric}>{day.cost > 0 ? <Meter percent={peak > 0 ? day.cost / peak * 100 : 0} label={share(day.cost, total)} /> : empty}</td>
      </tr>)}
    </FinanceTable>
  </>;
}

/** Rozpad nákladů sálu: ve stejném okně jako Export období. */
function RoomDialog({ room, phases, colors, totalCost, scopeLabel, onClose }: {
  room: FinanceRoomRow | null; phases: FinancePhaseCost[]; colors: Map<string, string>; totalCost: number; scopeLabel: string; onClose: () => void;
}) {
  if (!room) return null;
  const phaseTotal = sumOf(phases, phase => phase.cost);
  const planned = room.scheduledDaysWithOperation > 0;
  const facts: [string, React.ReactNode, React.ReactNode?][] = [
    ['Náklady', room.cost === null ? tr('Sazba chybí') : financeMoney(room.cost), room.cost !== null && totalCost > 0 ? t('{0} celku', share(room.cost, totalCost)) : null],
    ['Sazba', room.rate === null ? tr('Nenastaveno') : `${number(room.rate)} Kč/h`],
    ['Provoz', room.hours > 0 ? `${number(room.hours, 1)} h` : '—', room.capacityHours > 0 ? t('z {0} h kapacity', number(room.capacityHours, 1)) : null],
    ['Využití', room.capacityHours > 0 ? `${number(room.utilizationPct)} %` : '—', t('{0} výkonů', number(room.opsCount))],
  ];
  const costText = (value: number | null) => value === null ? tr('Sazba chybí') : financeMoney(value);
  const losses: [string, string, string, string][] = [
    ['Prostoj mezi výkony', room.downtimeIntervals > 0 ? financeDuration(room.downtimeMinutes) : '—', room.downtimeIntervals > 0 ? t('{0} intervalů', number(room.downtimeIntervals)) : '—', room.downtimeIntervals > 0 ? costText(room.downtimeCost) : '—'],
    ['Pozdní začátek programu', !planned ? tr('Bez rozpisu') : room.delayedStartMinutes > 0 ? financeDuration(room.delayedStartMinutes) : tr('Včas'),
      planned ? t('{0} z {1} dnů', room.delayedStartDays, room.scheduledDaysWithOperation) : tr('Nelze porovnat s plánem'), '—'],
    ['Pozdní operatér', `${number(room.lateSurgeon)}×`, room.surgeonSpecialties.map(item => `${item.name} ${item.count}×`).join(', ') || '—', '—'],
    ['Pozdní anesteziolog', `${number(room.lateAnesthesiologist)}×`, '—', '—'],
    ['Nepřipravený pacient', `${number(room.patientNotReady)}×`, '—', '—'],
  ];
  return <Dialog.Root open onOpenChange={open => { if (!open) onClose(); }}><Dialog.Portal>
    <Dialog.Overlay className={['timeline-popup-overlay', dialogStyles.overlay].join(' ')} />
    <Dialog.Content className={['timeline-popup-panel', 'statistics-module', dialogStyles.dialog, styles.dialog].join(' ')} aria-describedby={undefined}>
      <header className={['app-dialog-header', dialogStyles.head].join(' ')}>
        <div className={dialogStyles.heading}>
          <p className={dialogStyles.crumb}>{tr('Finance')} <span aria-hidden="true">›</span> {scopeLabel}{room.department && <> <span aria-hidden="true">›</span> {tr(room.department)}</>}</p>
          <Dialog.Title className={dialogStyles.title}>{room.name}</Dialog.Title>
        </div>
        <span />
        <button type="button" className={['app-dialog-close', dialogStyles.close].join(' ')} onClick={onClose} aria-label={tr('Zavřít detail nákladů')}><X size={18} aria-hidden="true" /></button>
      </header>
      <div className={[dialogStyles.body, styles.dialogBody].join(' ')}>
        <dl className={dialogStyles.summary}>{facts.map(([label, value, detail]) => <div key={label}><dt>{tr(label)}</dt><dd>{value}</dd>{detail && <small>{detail}</small>}</div>)}</dl>
        <table className={[dialogStyles.outputs, styles.dialogTable].join(' ')}>
          <thead><tr><th scope="col">{tr('Fáze')}</th><th scope="col">{tr('Provoz')}</th><th scope="col">{tr('Náklady')}</th><th scope="col">{tr('Podíl')}</th></tr></thead>
          <tbody>{phases.map(phase => <tr key={phase.name}>
            <th scope="row"><i aria-hidden="true" style={{ backgroundColor: colors.get(phase.name) }} />{tr(phase.name)}</th>
            <td>{number(phase.hours, 1)} h</td><td>{financeMoney(phase.cost)}</td>
            <td><Meter percent={phase.cost / phaseTotal * 100} label={share(phase.cost, phaseTotal)} /></td>
          </tr>)}{phases.length === 0 && <tr><td colSpan={4}>{tr('Pro tento sál nejsou dostupná data fází.')}</td></tr>}</tbody>
        </table>
        <table className={[dialogStyles.outputs, styles.dialogTable].join(' ')}>
          <thead><tr><th scope="col">{tr('Prostoje a zpoždění')}</th><th scope="col">{tr('Hodnota')}</th><th scope="col">{tr('Podrobnosti')}</th><th scope="col">{tr('Náklad prostoje')}</th></tr></thead>
          <tbody>{losses.map(([label, value, detail, cost]) => <tr key={label}><th scope="row">{tr(label)}</th><td>{value}</td><td>{detail}</td><td>{cost}</td></tr>)}</tbody>
        </table>
        <p className={dialogStyles.notes}>{tr(FINANCE_DELAY_COST_NOTE)}</p>
      </div>
    </Dialog.Content>
  </Dialog.Portal></Dialog.Root>;
}

/** Doporučení stojí jen na tom, co je v tabulkách. */
function notes(model: FinanceModel): { tone: 'good' | 'warn' | 'info'; title: string; text: string }[] {
  const { rooms, departments, summary } = model;
  const downtime = sumOf(rooms, room => room.downtimeMinutes);
  const planned = rooms.filter(room => room.scheduledDaysWithOperation > 0);
  const lateDays = sumOf(planned, room => room.delayedStartDays);
  const reports = sumOf(rooms, room => room.lateSurgeon + room.lateAnesthesiologist + room.patientNotReady);
  const missing = rooms.filter(room => !room.configured);
  const priced = summary.configuredCount > 0;
  return [
    ...(missing.length > 0 ? [{ tone: 'warn' as const, title: 'Sály bez sazby', text: t('{0} – jejich náklady nelze vyčíslit.', missing.map(room => room.name).join(', ')) }] : []),
    ...(departments[0] && summary.totalCost > 0 ? [{ tone: 'info' as const, title: 'Nejdražší oddělení', text: t('{0} – {1} nákladů.', tr(departments[0].label || 'Bez přiřazeného oddělení'), share(departments[0].value, summary.totalCost)) }] : []),
    downtime > 0 ? { tone: 'info', title: 'Prostoje mezi výkony', text: priced ? t('{0} v nákladu {1}.', financeDuration(downtime), financeMoney(sumOf(rooms, room => room.downtimeCost ?? 0))) : financeDuration(downtime) }
      : { tone: 'info', title: 'Prostoje mezi výkony', text: 'Žádný interval mezi výkony není zaznamenaný.' },
    planned.length === 0 ? { tone: 'info', title: 'Pozdní začátek programu', text: 'Bez ranního rozpisu nelze porovnat s plánem.' }
      : lateDays > 0 ? { tone: 'warn', title: 'Pozdní začátek programu', text: t('{0} z {1} vyhodnocených dnů.', lateDays, sumOf(planned, room => room.scheduledDaysWithOperation)) }
        : { tone: 'good', title: 'Pozdní začátek programu', text: 'Všechny vyhodnocené dny začaly včas.' },
    { tone: reports > 0 ? 'warn' : 'good', title: 'Hlášení provozních příčin', text: reports > 0
      ? t('Operatér {0}×, anesteziolog {1}×, pacient {2}×.', sumOf(rooms, room => room.lateSurgeon), sumOf(rooms, room => room.lateAnesthesiologist), sumOf(rooms, room => room.patientNotReady))
      : 'Žádné odeslané hlášení.' },
  ];
}

/** Finance na počítači ve stejném rozvržení jako Přehled; čísla dodává FinanceTab. */
export function FinanceDashboard({ model, section, status, day, daySelected, onDayChange, heat, today, selectedRoomId, onSelectRoom, scopeLabel }: {
  /** Bez úplných dat se ukazatele nekreslí, jen kalendář a stav načítání. */
  model: FinanceModel | null;
  section: FinanceSection;
  status?: React.ReactNode;
  day: Date;
  daySelected: boolean;
  onDayChange: (day: Date) => void;
  heat: Record<string, number>;
  today: Date;
  selectedRoomId: string | null;
  onSelectRoom: (id: string | null) => void;
  scopeLabel: string;
}) {
  useAppLanguage();
  const summary = model?.summary;
  const priced = (summary?.configuredCount ?? 0) > 0;
  const topRoom = model?.rooms.find(room => (room.cost ?? 0) > 0);
  const missing = model?.rooms.filter(room => !room.configured) ?? [];
  const perOperation = summary && summary.costPerOperation > 0;
  return <div className={`${overviewStyles.overview} print-section`}>
    <div className={overviewStyles.dayLayout}>
      <section className={overviewStyles.dayPanel} aria-label={tr('Náklady provozu')}>
        <div className={overviewStyles.tableCard}>
          {model && summary ? <>
            <div className={overviewStyles.dayHeader}>
              <OverviewMeasures inline items={[
                { label: 'Náklady provozu', hint: 'Naměřený čas × hodinová sazba', icon: <Banknote size={17} />, value: priced ? financeMoneyShort(summary.totalCost) : '—',
                  graphic: priced && <OverviewRoomBars label="Náklady po sálech" rooms={model.rooms.map(room => ({ id: room.id, name: room.name, count: room.cost ?? 0 }))}
                    format={financeMoney} />,
                  foot: topRoom ? { tone: 'info', label: 'Nejvyšší náklady', text: topRoom.name } : { tone: 'info', label: 'Bez naměřených nákladů' } },
                { label: 'Provozní hodiny', hint: 'Sály s nastavenou sazbou', icon: <Clock3 size={17} />, value: priced ? `${number(summary.totalHours, 1)} h` : '—',
                  graphic: model.utilization !== null && <OverviewMeter percent={Math.round(model.utilization)} label="Vytížení sálů" />,
                  foot: { tone: 'info', label: model.utilization === null ? 'Kapacita není známá' : t('Vytížení {0} %', number(model.utilization)), text: t('{0} výkonů', number(model.operations)) } },
                { label: 'Náklad na výkon', hint: 'Plný dílek je sál se sazbou', icon: <Coins size={17} />, value: perOperation ? financeMoney(summary.costPerOperation) : '—',
                  graphic: model.rooms.length > 0 && <OverviewRoomTicks label="Sály se sazbou" on="se sazbou" off="bez sazby"
                    rooms={model.rooms.map(room => ({ id: room.id, name: room.name, active: room.configured }))} />,
                  foot: missing.length > 0 ? { tone: 'warn', label: 'Bez sazby', text: missing.map(room => room.name).join(', ') }
                    : priced ? { tone: 'good', label: 'Všechny sály mají sazbu' } : undefined },
              ]} />
            </div>
            {section === 'rooms' && <RoomCosts model={model} onOpen={onSelectRoom} />}
            {section === 'phases' && <PhaseCosts model={model} onOpen={onSelectRoom} />}
            {section === 'losses' && <Losses model={model} onOpen={onSelectRoom} />}
            {section === 'departments' && <Departments model={model} />}
            {section === 'days' && <Days model={model} />}
          </> : status}
        </div>
      </section>
      <aside className={overviewStyles.daySidebar} aria-label={tr('Vybraný den')}>
        <GlassCalendar className={`${overviewStyles.calendar} print-hide`} value={day} selected={daySelected} onChange={onDayChange}
          heat={heat} accent="#1c1c1e" today={today} browseFuture />
        {model && summary && <>
          <OverviewMeasures inline className={overviewStyles.sideMeasure} items={[{
            label: 'Průměrná sazba', hint: 'Hodinové sazby po sálech', icon: <Gauge size={17} />,
            value: priced ? `${number(summary.avgRate)} Kč/h` : '—',
            graphic: priced && <OverviewRoomBars label="Hodinové sazby po sálech" format={value => `${number(value)} Kč/h`}
              rooms={model.rooms.map(room => ({ id: room.id, name: room.name, count: room.rate ?? 0 }))} />,
            foot: { tone: 'info', label: 'Náklad na hodinu', text: summary.totalHours > 0 ? financeMoney(summary.costPerHour) : '—' },
          }]} />
          <section className={overviewStyles.insights}>
            <h3>{tr(daySelected ? 'Souhrn vybraného dne' : 'Souhrn období')}</h3>
            <ul>{notes(model).map(item => <li key={item.title} data-tone={item.tone}><div><strong>{tr(item.title)}</strong><p>{tr(item.text)}</p></div></li>)}</ul>
          </section>
        </>}
      </aside>
    </div>
    {model && <RoomDialog room={model.rooms.find(room => room.id === selectedRoomId) ?? null} scopeLabel={scopeLabel}
      phases={model.roomPhases.find(room => room.id === selectedRoomId)?.phases ?? []}
      colors={new Map(model.phaseColumns.map(phase => [phase.name, phase.color]))} totalCost={model.summary.totalCost} onClose={() => onSelectRoom(null)} />}
  </div>;
}
