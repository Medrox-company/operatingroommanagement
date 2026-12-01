'use client';
import React from 'react';
import { ListChecks } from 'lucide-react';
import type { PerformanceMetricKind } from '../../lib/statistics-performance';
import { t, tr } from '../../lib/i18n/translate';
import { useAppLanguage } from '../../contexts/LanguageContext';
import { GlassCalendar } from './AppCharts';
import { Cell, FinanceTable, Head, Meter, empty, number, share, sumOf, unit } from './FinanceDashboard';
import { OverviewMeasures, OverviewRoomBars } from './OverviewDayMetrics';
import { PerformanceTrend } from './PerformanceTrend';
import financeStyles from './finance-dashboard.module.css';
import overviewStyles from './overview-calendar.module.css';
import tableStyles from './room-metrics-table.module.css';
import styles from './tab-dashboard.module.css';

export type PerformanceSection = 'trend' | 'rooms' | 'quality' | 'definitions';

/** Hodnoty jednoho ukazatele po použití filtru krátkých fází; bez měření je průměr null, ne nula. */
export interface PerformanceValues { average: number | null; median: number | null; p90: number | null; count: number }
export interface PerformanceModel {
  metrics: { key: PerformanceMetricKind; label: string; detail: string; explanation: string; values: PerformanceValues }[];
  /** Vybraný ukazatel po měsících, nebo jediný řádek vybraného dne. */
  months: { key: string; label: string; short: string; partial: boolean; values: PerformanceValues; observed: number; short1: number }[];
  /** Průměry všech ukazatelů po sálech za zvolené období. */
  rooms: { id: string; name: string; values: Record<PerformanceMetricKind, PerformanceValues> }[];
  /** Kontrola záznamů všech ukazatelů ve zvoleném rozsahu. */
  quality: { key: PerformanceMetricKind; label: string; observed: number; included: number; short: number; missing: number; nonPositive: number; unassigned: number | null }[];
  excludedSynthetic: number;
  periodLabel: string;
  /** Rozsah vývoje a kontroly: den, nebo 12 měsíců. */
  rangeLabel: string;
  roomLabel: string;
  shortExcluded: boolean;
}

/** Kladný čas pod půl minuty by se zaokrouhlil na nulu. */
const whole = (value: number) => value > 0 && value < .5 ? '<1' : number(value);
const minutes = (value: number | null) => value === null || !Number.isFinite(value) ? empty : <>{whole(value)}{unit('min')}</>;
const minutesText = (value: number | null) => value === null ? '—' : `${whole(value)} min`;
/** Nula je u počtů skutečný údaj, jen ustoupí do pozadí. */
const count = (value: number) => value > 0 ? number(value) : <span className={tableStyles.empty}>0</span>;

/** Jeden den nemá vývoj, proto jsou v něm všechny ukazatele vedle sebe. */
function Day({ model, metric }: { model: PerformanceModel; metric: PerformanceMetricKind }) {
  return <FinanceTable title="Přehled dne" colSpan={7} isEmpty={model.metrics.length === 0} emptyText="Pro toto období nejsou měření."
    note={`${model.rangeLabel} · ${model.roomLabel} · ${tr(model.shortExcluded ? 'jen měření ≥ 1 min' : 'všechna kladná měření')}.`} extra="Průměr = součet dob / počet měření · „—“ není nula, ale chybějící měření."
    head={<><Head first label="Ukazatel" /><Head label="Průměr" /><Head label="Medián" /><Head label="90. percentil" /><Head label="Ve výpočtu" /><Head label="Zaznamenáno" /><Head label="Pod 1 min" /></>}>
    {model.metrics.map(({ key, label, values }) => {
      const row = model.quality.find(item => item.key === key);
      return <tr key={key} data-selected={key === metric || undefined}>
        <th scope="row" className={tableStyles.identity}>{tr(label)}</th>
        <Cell>{values.average === null ? empty : <b>{minutes(values.average)}</b>}</Cell><Cell>{minutes(values.median)}</Cell><Cell>{minutes(values.p90)}</Cell>
        <Cell>{count(values.count)}</Cell><Cell>{row ? count(row.observed) : empty}</Cell><Cell>{row ? count(row.short) : empty}</Cell>
      </tr>;
    })}
  </FinanceTable>;
}

function Months({ model, metric, monthKey, onMonthChange }: { model: PerformanceModel; metric: PerformanceModel['metrics'][number]; monthKey: string | null; onMonthChange: (key: string | null) => void }) {
  const known = model.months.some(month => month.values.count > 0);
  return <>
    <PerformanceTrend months={model.months} label={metric.label} detail={metric.detail} selectedKey={monthKey} onSelect={onMonthChange} />
    {!known && <div className={financeStyles.status} role="status"><b>{tr('Měření zatím není dostupné')}</b><p>{tr(metric.explanation)}</p></div>}
    <FinanceTable title="Přehled po měsících" colSpan={7} isEmpty={model.months.length === 0} emptyText="Pro toto období nejsou měření."
      note={`${tr(metric.label)} · ${model.roomLabel} · ${tr(model.shortExcluded ? 'jen měření ≥ 1 min' : 'všechna kladná měření')}.`} extra="Průměr = součet dob / počet měření · „—“ není nula, ale chybějící měření."
      head={<><Head first label="Měsíc" /><Head label="Průměr" /><Head label="Medián" /><Head label="90. percentil" /><Head label="Ve výpočtu" /><Head label="Zaznamenáno" /><Head label="Pod 1 min" /></>}
      foot={<><th scope="row" className={tableStyles.identity}>{tr('Celkem')}</th><Cell>{empty}</Cell><Cell>{empty}</Cell><Cell>{empty}</Cell>
        <Cell>{number(sumOf(model.months, month => month.values.count))}</Cell><Cell>{number(sumOf(model.months, month => month.observed))}</Cell><Cell>{number(sumOf(model.months, month => month.short1))}</Cell></>}>
      {[...model.months].reverse().map(month => <tr key={month.key} data-selected={month.key === monthKey || undefined}>
        <th scope="row" className={[tableStyles.identity, financeStyles.day].join(' ')}>{month.label}{month.partial && <small className={styles.partial}>{tr('průběžně')}</small>}</th>
        <Cell>{month.values.average === null ? empty : <b>{minutes(month.values.average)}</b>}</Cell><Cell>{minutes(month.values.median)}</Cell><Cell>{minutes(month.values.p90)}</Cell>
        <Cell>{count(month.values.count)}</Cell><Cell>{count(month.observed)}</Cell><Cell>{count(month.short1)}</Cell>
      </tr>)}
    </FinanceTable>
  </>;
}

function Rooms({ model, selectedRoomId, onRoomChange }: { model: PerformanceModel; selectedRoomId: string; onRoomChange: (id: string) => void }) {
  const value = ({ average, count: samples }: PerformanceValues) => average === null ? empty : <>{minutes(average)}<small>{t('{0} měření', number(samples))}</small></>;
  return <FinanceTable title="Průměrné doby po sálech" colSpan={model.metrics.length + 1} isEmpty={model.rooms.length === 0} emptyText="Žádné sály k zobrazení."
    note={`${model.periodLabel}.`} extra="Výběrem sálu omezíte ukazatele i vývoj jen na něj, druhým výběrem se vrátíte na všechny sály · „—“ chybějící měření."
    head={<><Head first label="Operační sál" />{model.metrics.map(metric => <Head key={metric.key} label={metric.label} />)}</>}
    foot={<><th scope="row" className={tableStyles.identity}>{model.roomLabel}</th>{model.metrics.map(metric => <Cell key={metric.key}>{value(metric.values)}</Cell>)}</>}>
    {model.rooms.map(room => <tr key={room.id} data-selected={selectedRoomId === room.id || undefined}>
      <th scope="row" className={tableStyles.identity}><button type="button" className={financeStyles.room} aria-pressed={selectedRoomId === room.id}
        onClick={() => onRoomChange(selectedRoomId === room.id ? 'all' : room.id)}>{room.name}</button></th>
      {model.metrics.map(metric => <Cell key={metric.key}>{value(room.values[metric.key])}</Cell>)}
    </tr>)}
  </FinanceTable>;
}

function Quality({ model }: { model: PerformanceModel }) {
  const { quality } = model;
  const observed = sumOf(quality, row => row.observed);
  const included = sumOf(quality, row => row.included);
  return <FinanceTable title="Kontrola záznamů a kvality měření" colSpan={7} isEmpty={quality.length === 0} emptyText="Pro toto období nejsou měření."
    note={`${model.rangeLabel} · ${model.roomLabel} · ${tr(model.shortExcluded ? 'jen měření ≥ 1 min' : 'všechna kladná měření')}.`}
    extra={model.excludedSynthetic > 0 ? t('Vyloučené ukázkové události v načtené historii: {0}.', number(model.excludedSynthetic)) : 'Zdroj: historie fází v databázi; uložené údaje se nemění.'}
    head={<><Head first label="Ukazatel" /><Head label="Posuzované intervaly" /><Head label="Ve výpočtu" /><Head label="Podíl" /><Head label="Pod 1 min" /><Head label="Neúplné, nejednoznačné nebo ≤ 0" /><Head label="Bez přiřaditelného času" /></>}
    foot={<><th scope="row" className={tableStyles.identity}>{tr('Celkem')}</th><Cell>{number(observed)}</Cell><Cell>{number(included)}</Cell><Cell>{observed > 0 ? share(included, observed) : empty}</Cell>
      <Cell>{number(sumOf(quality, row => row.short))}</Cell><Cell>{number(sumOf(quality, row => row.missing + row.nonPositive))}</Cell><Cell>{quality.some(row => row.unassigned === null) ? empty : number(sumOf(quality, row => row.unassigned ?? 0))}</Cell></>}>
    {quality.map(row => <tr key={row.key}>
      <th scope="row" className={tableStyles.identity}>{tr(row.label)}</th>
      <Cell>{count(row.observed)}</Cell><Cell>{row.included > 0 ? <b>{number(row.included)}</b> : count(0)}</Cell>
      <td className={tableStyles.numeric}>{row.observed > 0 ? <Meter percent={row.included / row.observed * 100} label={share(row.included, row.observed)} /> : empty}</td>
      <Cell>{count(row.short)}</Cell><Cell>{count(row.missing + row.nonPositive)}</Cell><Cell>{row.unassigned === null ? empty : count(row.unassigned)}</Cell>
    </tr>)}
  </FinanceTable>;
}

function Definitions({ model }: { model: PerformanceModel }) {
  return <FinanceTable title="Definice a zdroj měření" colSpan={4} isEmpty={model.metrics.length === 0} emptyText=""
    note="Pouze doložené události z databáze; chybějící povinná hranice intervalu se nenahrazuje." extra="Interval patří do měsíce svého konce podle Europe/Prague. ARO, výkon a úklid měří skutečný uplynulý čas včetně pauz."
    head={<><Head first label="Ukazatel" /><th scope="col" className={styles.text}>{tr('Měřený interval')}</th><th scope="col" className={styles.text}>{tr('Kdy měření nevznikne')}</th><Head label="Měření" /></>}>
    {model.metrics.map(metric => <tr key={metric.key}>
      <th scope="row" className={tableStyles.identity}>{tr(metric.label)}</th>
      <td className={styles.text}>{tr(metric.detail)}</td><td className={styles.text}>{tr(metric.key === 'turnover' ? metric.explanation : 'Bez jednoznačně doloženého začátku a konce intervalu. Chybějící záznam zapnuté anesteziologické fáze se nenahrazuje příjezdem ani odjezdem.')}</td>
      <Cell>{count(metric.values.count)}</Cell>
    </tr>)}
  </FinanceTable>;
}

/** Souhrn stojí jen na tom, co je v tabulkách. */
function notes(model: PerformanceModel, metric: PerformanceModel['metrics'][number], daySelected: boolean): { tone: 'good' | 'warn' | 'info'; title: string; text: string }[] {
  const missing = model.metrics.filter(item => item.values.count === 0);
  const measured = model.months.filter(month => month.values.count > 0);
  const row = model.quality.find(item => item.key === metric.key);
  const rooms = model.rooms.map(room => ({ name: room.name, ...room.values[metric.key] })).filter(room => room.average !== null).sort((a, b) => (b.average ?? 0) - (a.average ?? 0));
  const last = rooms[rooms.length - 1];
  return [
    ...(rooms.length > 1 ? [{ tone: 'info' as const, title: 'Rozdíl mezi sály', text: t('Nejdéle {0} ({1}), nejkratší dobu má {2} ({3}).', rooms[0].name, minutesText(rooms[0].average), last.name, minutesText(last.average)) }] : []),
    ...(!daySelected && measured.length < 4 ? [{ tone: 'info' as const, title: 'Vývoj', text: 'Měření jsou dostupná jen v několika měsících; graf zatím neprokazuje trend.' }] : []),
    missing.length > 0 ? { tone: 'warn', title: 'Ukazatele bez měření', text: missing.map(item => tr(item.label)).join(', ') }
      : { tone: 'good', title: 'Ukazatele bez měření', text: 'Všechny ukazatele mají platné měření.' },
    ...(row && row.short > 0 ? [{ tone: 'warn' as const, title: 'Časy kratší než 1 min', text: t('{0} z {1} zaznamenaných intervalů; jde spíš o zadání než o skutečnou dobu.', number(row.short), number(row.observed)) }] : []),
  ];
}

/** Výkonnost na počítači ve stejném rozvržení jako Přehled; čísla a načítání dodává PerformanceTab. */
export function PerformanceDashboard({ model, section, metric, onMetricChange, status, loader, filters, selectedRoomId, onRoomChange, monthKey, onMonthChange, day, daySelected, onDayChange, minDate }: {
  /** Bez načtených dat je null a místo tabulek se ukáže stav. */
  model: PerformanceModel | null;
  section: PerformanceSection;
  metric: PerformanceMetricKind;
  onMetricChange: (metric: PerformanceMetricKind) => void;
  /** Chyba nebo první načítání místo obsahu. */
  status: React.ReactNode;
  /** Obnovování už zobrazených dat. */
  loader: React.ReactNode;
  filters: React.ReactNode;
  selectedRoomId: string;
  onRoomChange: (id: string) => void;
  /** Měsíc, za který jsou ukazatele; null = celých 12 měsíců. */
  monthKey: string | null;
  onMonthChange: (key: string | null) => void;
  day: Date;
  daySelected: boolean;
  onDayChange: (day: Date) => void;
  minDate: Date;
}) {
  useAppLanguage();
  const selected = model?.metrics.find(item => item.key === metric);
  const quality = model?.quality.find(item => item.key === metric);
  return <div className={`${overviewStyles.overview} print-section`}>
    <div className={overviewStyles.dayLayout}>
      <section className={overviewStyles.dayPanel} aria-label={tr('Výkonnost provozu')}>
        <div className={overviewStyles.tableCard}>
          {model && selected ? <>
            <div className={overviewStyles.dayHeader}>
              <fieldset className={styles.metrics} aria-label={tr('Ukazatel výkonnosti')}>
                {model.metrics.map(item => <button key={item.key} type="button" aria-pressed={item.key === metric} title={tr(item.detail)} onClick={() => onMetricChange(item.key)}>
                  <b>{tr(item.label)}</b>
                  <strong>{item.values.average === null ? '—' : <>{whole(item.values.average)}<small> min</small></>}</strong>
                  <em>{item.values.count > 0 ? t('{0} měření', number(item.values.count)) : tr('Bez platného měření')}</em>
                </button>)}
              </fieldset>
            </div>
            {loader}
            {section === 'trend' && (daySelected ? <Day model={model} metric={metric} /> : <Months model={model} metric={selected} monthKey={monthKey} onMonthChange={onMonthChange} />)}
            {section === 'rooms' && <Rooms model={model} selectedRoomId={selectedRoomId} onRoomChange={onRoomChange} />}
            {section === 'quality' && <Quality model={model} />}
            {section === 'definitions' && <Definitions model={model} />}
          </> : <div className={financeStyles.status}>{status}</div>}
        </div>
      </section>
      <aside className={overviewStyles.daySidebar} aria-label={tr('Souhrn výkonnosti')}>
        <GlassCalendar className={`${overviewStyles.calendar} print-hide`} value={day} selected={daySelected} onChange={onDayChange} minDate={minDate} accent="#1c1c1e" browseFuture />
        {filters}
        {model && selected && <>
          <OverviewMeasures inline className={overviewStyles.sideMeasure} items={[{
            label: 'Měření ve výpočtu', hint: selected.label, icon: <ListChecks size={17} />, value: quality && quality.observed > 0 ? number(quality.included) : '—',
            graphic: !daySelected && quality && quality.included > 0 && <OverviewRoomBars label="Měření po měsících" rooms={model.months.map(month => ({ id: month.key, name: month.label, count: month.values.count }))} />,
            foot: quality && quality.observed > 0 ? { tone: 'info', label: share(quality.included, quality.observed), text: t('z {0} zaznamenaných', number(quality.observed)) } : { tone: 'info', label: 'Bez platného měření' },
          }]} />
          <section className={overviewStyles.insights}>
            <h3>{tr('Souhrn ukazatele')}</h3>
            <ul>{notes(model, selected, daySelected).map(item => <li key={item.title} data-tone={item.tone}><div><strong>{tr(item.title)}</strong><p>{tr(item.text)}</p></div></li>)}</ul>
          </section>
        </>}
      </aside>
    </div>
  </div>;
}
