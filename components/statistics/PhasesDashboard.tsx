'use client';
import React from 'react';
import { DoorOpen, Hourglass, Layers, ListChecks, RefreshCw, Timer } from 'lucide-react';
import { t, tr } from '../../lib/i18n/translate';
import { useAppLanguage } from '../../contexts/LanguageContext';
import { GlassCalendar } from './AppCharts';
import { Cell, FinanceTable, Head, Meter, empty, financeDuration, number, share, sumOf, unit } from './FinanceDashboard';
import { inkOn, pattern, textWidth, useWidth } from './OverviewDayCourse';
import { OverviewMeasures, OverviewMeter, OverviewRoomBars } from './OverviewDayMetrics';
import courseStyles from './overview-day-course.module.css';
import financeStyles from './finance-dashboard.module.css';
import overviewStyles from './overview-calendar.module.css';
import tableStyles from './room-metrics-table.module.css';
import styles from './tab-dashboard.module.css';

export type PhasesSection = 'cycle' | 'rooms' | 'live' | 'reference';

export interface PhaseRow {
  title: string;
  color: string;
  /** Průměr v celých minutách, stejný jako v reportu; bez měření je nula a zobrazí se pomlčka. */
  duration: number;
  samples: number;
  medianSeconds: number | null;
  percent: number;
}
export interface PhasesModel {
  phases: PhaseRow[];
  cycle: number;
  longest: string | null;
  shortest: string | null;
  /** Průměrné délky fází jednotlivých sálů ve stejném pořadí jako fáze. */
  rooms: { id: string; name: string; samples: number; seconds: (number | null)[] }[];
  /** Živý stav: kde sály jsou právě teď. */
  live: { title: string; color: string; rooms: string[] }[];
  roomCount: number;
  scopeNote: string;
}

const measured = (phase: PhaseRow) => phase.samples > 0 || phase.duration > 0;
const minutesText = (minutes: number) => minutes > 0 && minutes < 1 ? '<1 min' : financeDuration(minutes);
const minutesCell = (minutes: number) => <>{minutes < 1 ? '<1' : number(minutes)}{unit('min')}</>;
const Phase = ({ title, color }: { title: string; color: string }) => <span className={styles.swatch}><i aria-hidden="true" style={{ backgroundColor: color }} />{tr(title)}</span>;

/** Osa minut od nuly po celý dílek za nejdelším cyklem. */
function minuteAxis(peak: number): number[] {
  if (!(peak > 0)) return [];
  const step = [1, 2, 5, 10, 15, 30, 60, 120, 240, 480].find(value => peak / value <= 8) ?? Math.ceil(peak / 8 / 480) * 480;
  return Array.from({ length: Math.max(1, Math.ceil(peak / step)) + 1 }, (_, index) => index * step);
}

/** Průměrný cyklus ve vzhledu Průběhu dne: řádek sálu, fáze v barvách nemocnice, místo hodin osa minut. */
function CycleCourse({ model }: { model: PhasesModel }) {
  const plotRef = React.useRef<HTMLDivElement>(null);
  const width = useWidth(plotRef);
  const [pointer, setPointer] = React.useState<number | null>(null);
  const [hovered, setHovered] = React.useState<string | null>(null);
  const cut = (minutes: (number | null)[]) => model.phases.flatMap((phase, index) => {
    const value = minutes[index];
    return value === null || !(value > 0) ? [] : [{ title: phase.title, color: phase.color, minutes: value }];
  });
  const rows = [
    { id: '', name: tr('Všechny sály'), samples: sumOf(model.phases, phase => phase.samples), phases: cut(model.phases.map(phase => phase.duration)) },
    ...model.rooms.map(room => ({ id: room.id, name: room.name, samples: room.samples, phases: cut(room.seconds.map(value => value === null ? null : value / 60)) })),
  ].map(row => ({ ...row, total: sumOf(row.phases, phase => phase.minutes) }));
  const ticks = minuteAxis(Math.max(...rows.map(row => row.total)));
  if (ticks.length === 0) return null;
  const end = ticks[ticks.length - 1];
  const active = rows.findIndex(row => row.id === hovered);
  const centre = active < 0 ? 0 : rows[active].total / end * 50;
  return <figure className={courseStyles.course} aria-label={tr('Průběh průměrného cyklu')}>
    <figcaption>
      <h3>{tr('Průběh průměrného cyklu')} <small>{tr('průměrné délky fází · v pořadí cyklu')}</small></h3>
      <ul className={courseStyles.legend}>
        {model.phases.filter(measured).map(phase => <li key={phase.title}><i aria-hidden="true" data-look={pattern(phase.title)} style={{ '--c': phase.color } as React.CSSProperties} />{tr(phase.title)}</li>)}
      </ul>
    </figcaption>
    <div className={[courseStyles.axis, financeStyles.courseAxis].join(' ')} aria-hidden="true">{ticks.map(tick => <span key={tick} style={{ left: `${tick / end * 100}%` }}>{financeDuration(tick)}</span>)}</div>
    <div className={[courseStyles.body, financeStyles.courseBody].join(' ')}
      onMouseMove={event => {
        const box = plotRef.current?.getBoundingClientRect();
        const part = box && box.width > 0 ? (event.clientX - box.left) / box.width : -1;
        setPointer(part >= 0 && part <= 1 ? part : null);
      }}
      onMouseLeave={() => { setPointer(null); setHovered(null); }}>
      <div className={courseStyles.plot} ref={plotRef} aria-hidden="true">
        {ticks.map(tick => <i key={tick} className={courseStyles.hour} style={{ left: `${tick / end * 100}%` }} />)}
      </div>
      {rows.map((row, index) => {
        const px = row.total / end * width;
        const texts = [`${minutesText(row.total)} · ${t('{0} měření', number(row.samples))}`, minutesText(row.total)];
        const title = texts.find(text => px > textWidth(text, 11)) ?? texts[1];
        return <div key={row.id} className={courseStyles.row} data-active={hovered === row.id || undefined}>
          <div className={courseStyles.head}>
            <span className={courseStyles.icon} aria-hidden="true">{row.id ? <DoorOpen size={14} /> : <Layers size={14} />}</span>
            <span><b>{row.name}</b><small>{t('{0} měření', number(row.samples))}</small></span>
          </div>
          <div className={courseStyles.track}>
            {row.phases.length === 0 ? <span className={courseStyles.off}>{tr('Bez naměřených fází')}</span>
              : <button type="button" className={courseStyles.trip} aria-label={[row.name, texts[0], ...row.phases.map(phase => `${tr(phase.title)} ${minutesText(phase.minutes)}`)].join(', ')}
                style={{ left: 0, width: `${row.total / end * 100}%`, '--c': row.phases[0].color, '--d': `${index * 45}ms` } as React.CSSProperties}
                onMouseEnter={() => setHovered(row.id)} onMouseLeave={() => setHovered(null)}
                onFocus={() => setHovered(row.id)} onBlur={() => setHovered(null)}>
                <span className={[courseStyles.title, financeStyles.courseTitle].join(' ')}>{title}</span>
                <span className={courseStyles.segments}>{row.phases.map((phase, part) => {
                  const look = pattern(phase.title);
                  const before = sumOf(row.phases.slice(0, part), item => item.minutes);
                  const text = [minutesText(phase.minutes), phase.minutes < 1 ? '' : number(phase.minutes)].find(label => label && phase.minutes / row.total * px > textWidth(label, 10));
                  return <i key={phase.title} data-look={look} style={{ left: `${before / row.total * 100}%`, width: `${phase.minutes / row.total * 100}%`, '--c': phase.color, color: look ? undefined : inkOn(phase.color) } as React.CSSProperties}>
                    {text && <em>{text}</em>}
                  </i>;
                })}</span>
              </button>}
          </div>
        </div>;
      })}
      <div className={courseStyles.overlay} aria-hidden="true">
        {pointer !== null && <span className={courseStyles.pointer} style={{ left: `${pointer * 100}%` }}>
          <b style={{ transform: `translateX(-${pointer * 100}%)` }}>{minutesText(pointer * end)}</b>
        </span>}
        {active >= 0 && <div className={[courseStyles.card, financeStyles.courseCard].join(' ')} data-above={active > rows.length / 2 || undefined}
          style={{ left: `${centre}%`, transform: `translateX(-${centre}%)`, '--row': active } as React.CSSProperties}>
          <strong>{rows[active].name}</strong>
          <span>{minutesText(rows[active].total)} · {t('{0} měření', number(rows[active].samples))}</span>
          <ul>{rows[active].phases.map(phase => <li key={phase.title}>
            <i style={{ backgroundColor: phase.color }} />{tr(phase.title)}<b>{minutesText(phase.minutes)}</b><small>{share(phase.minutes, rows[active].total)}</small>
          </li>)}</ul>
        </div>}
      </div>
    </div>
  </figure>;
}

function Cycle({ model }: { model: PhasesModel }) {
  const { phases } = model;
  let sum = 0;
  const known = phases.some(measured);
  return <>
    <CycleCourse model={model} />
    <FinanceTable title="Fáze operačního cyklu" colSpan={7} isEmpty={phases.length === 0} emptyText="Nejsou nastavené žádné fáze operačního cyklu."
      note="Pořadí podle nastavení nemocnice, klidový stav Sál připraven se nezapočítává · podíl je z celkového naměřeného času · „—“ fáze není změřená." extra={model.scopeNote}
      head={<><Head first label="Fáze" /><Head label="Měření" /><Head label="Průměr" /><Head label="Medián" /><Head label="Podíl" /><Head label="Kumulativně" /><Head label="Vyhodnocení" /></>}
      foot={<><th scope="row" className={tableStyles.identity}>{tr('Průměrný cyklus')}</th><Cell>{known ? number(sumOf(phases, phase => phase.samples)) : empty}</Cell>
        <Cell>{known ? minutesCell(model.cycle) : empty}</Cell><Cell>{empty}</Cell><Cell>{empty}</Cell><Cell>{known ? minutesCell(model.cycle) : empty}</Cell><Cell>{empty}</Cell></>}>
      {phases.map(phase => {
        sum += phase.duration;
        return <tr key={phase.title}>
          <th scope="row" className={tableStyles.identity}><Phase title={phase.title} color={phase.color} /></th>
          <Cell>{phase.samples > 0 ? number(phase.samples) : empty}</Cell>
          <Cell>{measured(phase) ? <b>{minutesCell(phase.duration)}</b> : empty}</Cell>
          <Cell>{phase.medianSeconds === null ? empty : minutesCell(phase.medianSeconds / 60)}</Cell>
          <td className={tableStyles.numeric}>{measured(phase) ? <Meter percent={phase.percent} label={`${number(phase.percent)} %`} /> : empty}</td>
          <Cell>{measured(phase) ? minutesCell(sum) : empty}</Cell>
          <Cell>{phase.title === model.longest ? <span className={styles.tag} data-tone="warn">{tr('Nejdelší fáze')}</span>
            : phase.title === model.shortest ? <span className={styles.tag}>{tr('Nejkratší fáze')}</span> : empty}</Cell>
        </tr>;
      })}
    </FinanceTable>
  </>;
}

function Rooms({ model }: { model: PhasesModel }) {
  const { phases, rooms } = model;
  const total = (seconds: (number | null)[]) => sumOf(seconds, value => value ?? 0) / 60;
  return <FinanceTable title="Průměrné délky fází po sálech" colSpan={phases.length + 3} isEmpty={rooms.length === 0} emptyText="Žádné sály k zobrazení."
    note="Průměr v minutách z ukončených fází sálu · „—“ fáze není v sále změřená."
    head={<><Head first label="Operační sál" /><Head label="Měření" />{phases.map(phase => <th key={phase.title} scope="col" className={[tableStyles.numeric, financeStyles.phaseHead].join(' ')}>
      <i aria-hidden="true" style={{ backgroundColor: phase.color }} />{tr(phase.title)}</th>)}<Head label="Cyklus" /></>}
    foot={<><th scope="row" className={tableStyles.identity}>{tr('Všechny sály')}</th><Cell>{number(sumOf(rooms, room => room.samples))}</Cell>
      {phases.map(phase => <Cell key={phase.title}>{measured(phase) ? minutesCell(phase.duration) : empty}</Cell>)}<Cell>{model.cycle > 0 ? minutesCell(model.cycle) : empty}</Cell></>}>
    {rooms.map(room => <tr key={room.id}>
      <th scope="row" className={tableStyles.identity}>{room.name}</th>
      <Cell>{room.samples > 0 ? number(room.samples) : empty}</Cell>
      {phases.map((phase, index) => <Cell key={phase.title}>{room.seconds[index] === null ? empty : minutesCell((room.seconds[index] ?? 0) / 60)}</Cell>)}
      <Cell>{room.samples > 0 ? <b>{minutesCell(total(room.seconds))}</b> : empty}</Cell>
    </tr>)}
  </FinanceTable>;
}

function Live({ model }: { model: PhasesModel }) {
  return <div className="print-hide"><FinanceTable title="Sály ve fázích právě teď" colSpan={4} isEmpty={model.live.length === 0} emptyText="Nejsou nastavené žádné fáze operačního cyklu."
    note="Živý stav sálů v okamžiku zobrazení."
    head={<><Head first label="Fáze" /><Head label="Sály" /><Head label="Podíl" /><th scope="col" className={styles.text}>{tr('Operační sály')}</th></>}
    foot={<><th scope="row" className={tableStyles.identity}>{tr('Celkem')}</th><Cell>{number(sumOf(model.live, phase => phase.rooms.length))}</Cell><Cell>{empty}</Cell><td className={styles.text}>{empty}</td></>}>
    {model.live.map(phase => <tr key={phase.title}>
      <th scope="row" className={tableStyles.identity}><Phase title={phase.title} color={phase.color} /></th>
      <Cell>{phase.rooms.length > 0 ? <b>{number(phase.rooms.length)}</b> : <span className={tableStyles.empty}>0</span>}</Cell>
      <td className={tableStyles.numeric}>{phase.rooms.length > 0 ? <Meter percent={phase.rooms.length / model.roomCount * 100} label={share(phase.rooms.length, model.roomCount)} /> : empty}</td>
      <td className={styles.text}>{phase.rooms.length > 0 ? phase.rooms.join(', ') : empty}</td>
    </tr>)}
  </FinanceTable></div>;
}

export const PHASE_REFERENCE: [string, string, string][] = [
  ['Příprava dalšího pacienta', '−20 až 0 min', 'Probíhá souběžně před uvolněním sálu'],
  ['Převzetí pacienta', 'čekání max. 5–10 min', 'Pacient nemá čekat zbytečně v anesteziologickém prostoru'],
  ['Anesteziologický přechod', 'kritická cesta ≈ 10 min', 'Další pacient je připraven při návratu anesteziologa'],
  ['Operační výkon', 'dle výkonu a oboru', 'Klinickou délku nelze bezpečně stanovit jedním limitem'],
];
function Reference() {
  return <>
    <FinanceTable title="Optimální timeline operačního cyklu" colSpan={3} isEmpty={false} emptyText=""
      note="Procesní benchmark pro elektivní provoz; délka samotného výkonu zůstává závislá na typu operace."
      head={<><Head first label="Krok" /><th scope="col" className={styles.text}>{tr('Doporučená doba')}</th><th scope="col" className={styles.text}>{tr('Poznámka')}</th></>}>
      {PHASE_REFERENCE.map(([title, time, note]) => <tr key={title}>
        <th scope="row" className={tableStyles.identity}>{tr(title)}</th><td className={styles.text}><b>{tr(time)}</b></td><td className={styles.text}>{tr(note)}</td>
      </tr>)}
    </FinanceTable>
    <p className={styles.foot}><span>{tr('Evropská referenční praxe')} · {tr('NHS England 2025')} · {tr('Cíl touch-time využití ≥ 85 %')} · {tr('První pacient bez pozdního startu')}</span>
      <a href="https://www.england.nhs.uk/long-read/theatres-surgery-and-perioperative-care/" target="_blank" rel="noreferrer">{tr('Zdroj a metodika')}</a></p>
  </>;
}

/** Souhrn stojí jen na tom, co je v tabulkách. */
function notes(model: PhasesModel): { tone: 'good' | 'warn' | 'info'; title: string; text: string }[] {
  const known = model.phases.filter(measured);
  const missing = model.phases.filter(phase => !measured(phase));
  const idle = model.rooms.filter(room => room.samples === 0);
  const longest = known.find(phase => phase.title === model.longest);
  const cycles = model.rooms.filter(room => room.samples > 0).map(room => ({ name: room.name, minutes: sumOf(room.seconds, value => value ?? 0) / 60 })).sort((a, b) => b.minutes - a.minutes);
  if (known.length === 0) return [{ tone: 'info', title: 'Bez naměřených fází', text: 'Ve vybraném rozsahu není ukončená žádná fáze cyklu.' }];
  return [
    ...(longest && model.cycle > 0 ? [{ tone: 'info' as const, title: 'Nejdelší fáze', text: t('{0} – {1} průměrného cyklu.', tr(longest.title), share(longest.duration, model.cycle)) }] : []),
    ...(cycles.length > 1 ? [{ tone: 'info' as const, title: 'Rozdíl mezi sály', text: t('Nejdelší cyklus {0} ({1}), nejkratší {2} ({3}).', cycles[0].name, minutesText(cycles[0].minutes), cycles[cycles.length - 1].name, minutesText(cycles[cycles.length - 1].minutes)) }] : []),
    missing.length > 0 ? { tone: 'warn', title: 'Fáze bez měření', text: missing.map(phase => tr(phase.title)).join(', ') }
      : { tone: 'good', title: 'Fáze bez měření', text: 'Všechny fáze cyklu jsou změřené.' },
    ...(idle.length > 0 ? [{ tone: 'info' as const, title: 'Sály bez měření', text: idle.map(room => room.name).join(', ') }] : []),
  ];
}

/** Fáze na počítači ve stejném rozvržení jako Přehled; čísla dodává PhasesTab. */
export function PhasesDashboard({ model, section, day, daySelected, onDayChange, heat, today }: {
  model: PhasesModel;
  section: PhasesSection;
  day: Date;
  daySelected: boolean;
  onDayChange: (day: Date) => void;
  heat: Record<string, number>;
  today: Date;
}) {
  useAppLanguage();
  const { phases, cycle } = model;
  const known = phases.filter(measured);
  const longest = known.find(phase => phase.title === model.longest);
  const shortest = known.find(phase => phase.title === model.shortest);
  const samples = sumOf(phases, phase => phase.samples);
  const extreme = (phase: PhaseRow | undefined, label: string, icon: React.ReactNode, hint: string) => ({
    label, hint, icon, value: phase ? phase.duration < 1 ? '<1 min' : financeDuration(phase.duration) : '—',
    graphic: phase && cycle > 0 && <OverviewMeter percent={Math.round(phase.duration / cycle * 100)} label="Podíl cyklu" />,
    foot: phase ? { tone: 'info' as const, label: cycle > 0 ? t('{0} cyklu', share(phase.duration, cycle)) : tr('Fáze'), text: tr(phase.title) } : { tone: 'info' as const, label: 'Bez naměřených fází' },
  });
  return <div className={`${overviewStyles.overview} print-section`}>
    <div className={overviewStyles.dayLayout}>
      <section className={overviewStyles.dayPanel} aria-label={tr('Průběh operačního cyklu')}>
        <div className={overviewStyles.tableCard}>
          <div className={overviewStyles.dayHeader}>
            <OverviewMeasures inline items={[
              { label: 'Průměrný cyklus', hint: 'Součet průměrných délek fází', icon: <RefreshCw size={17} />, value: cycle > 0 ? financeDuration(cycle) : '—',
                graphic: cycle > 0 && <OverviewRoomBars label="Průměrné délky fází" rooms={phases.map(phase => ({ id: phase.title, name: tr(phase.title), count: phase.duration }))} format={value => `${number(value)} min`} />,
                foot: { tone: known.length < phases.length ? 'warn' : 'info', label: t('{0} z {1} fází', known.length, phases.length), text: tr('se změřenou délkou') } },
              extreme(longest, 'Nejdelší fáze', <Hourglass size={17} />, 'Podle průměrné délky'),
              extreme(shortest, 'Nejkratší fáze', <Timer size={17} />, 'Jen ze změřených fází'),
            ]} />
          </div>
          {section === 'cycle' && <Cycle model={model} />}
          {section === 'rooms' && <Rooms model={model} />}
          {section === 'live' && <Live model={model} />}
          {section === 'reference' && <Reference />}
        </div>
      </section>
      <aside className={overviewStyles.daySidebar} aria-label={tr('Vybraný den')}>
        <GlassCalendar className={`${overviewStyles.calendar} print-hide`} value={day} selected={daySelected} onChange={onDayChange} heat={heat} accent="#1c1c1e" today={today} browseFuture />
        <OverviewMeasures inline className={overviewStyles.sideMeasure} items={[{
          label: 'Měření fází', hint: 'Ukončené fáze po sálech', icon: <ListChecks size={17} />, value: samples > 0 ? number(samples) : '—',
          graphic: samples > 0 && <OverviewRoomBars label="Měření fází po sálech" rooms={model.rooms.map(room => ({ id: room.id, name: room.name, count: room.samples }))} />,
          foot: { tone: 'info', label: t('{0} z {1} sálů', model.rooms.filter(room => room.samples > 0).length, model.rooms.length), text: tr('s měřením') },
        }]} />
        <section className={overviewStyles.insights}>
          <h3>{tr(daySelected ? 'Souhrn vybraného dne' : 'Souhrn období')}</h3>
          <ul>{notes(model).map(item => <li key={item.title} data-tone={item.tone}><div><strong>{tr(item.title)}</strong><p>{tr(item.text)}</p></div></li>)}</ul>
        </section>
      </aside>
    </div>
  </div>;
}
