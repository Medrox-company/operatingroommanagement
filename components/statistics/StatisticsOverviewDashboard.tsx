'use client';

import React from 'react';
import { Activity, Building2, ChartColumnIncreasing, Clock3, Layers, TrendingUp, TriangleAlert, CircleCheck } from 'lucide-react';
import { tr } from '../../lib/i18n/translate';
import { useAppLanguage } from '../../contexts/LanguageContext';
import { getAppLocale } from '../../lib/i18n/language';
import { ColumnChart, DayNavigator, GaugeRing, type InsightItem } from './AppCharts';
import { OverviewTable } from './OverviewTable';
import { C } from './statistics-theme';
import styles from './statistics-overview-dashboard.module.css';

interface RoomRow {
  id: string; name: string; operations: number; utilization: number | null; color: string;
}
interface Props {
  day: Date; onDayChange: (date: Date) => void; today: Date;
  operations: number; utilization: number | null; activeRooms: number; totalRooms: number;
  capacityLabel: string; trend: { t: string; v: number }[]; trendLabel: string;
  insights: InsightItem[]; rooms: RoomRow[]; onSelectRoom: (id: string) => void;
  phases: { label: string; color: string; milliseconds: number; percent: number }[];
  phaseNote: string;
}

/** Presentation only: the existing scoped statistics remain authoritative. */
export function StatisticsOverviewDashboard(props: Props) {
  useAppLanguage();
  const number = (value: number) => value.toLocaleString(getAppLocale());
  const cards = [
    { label: 'Výkony', value: number(props.operations), note: 'Ve vybraném provozním dni', icon: Activity },
    { label: 'Vytížení sálů', value: props.utilization === null ? '—' : `${number(props.utilization)} %`, note: 'Vůči nastavené pracovní době', icon: TrendingUp },
    { label: 'Sály s provozem', value: `${number(props.activeRooms)} / ${number(props.totalRooms)}`, note: 'S doloženým provozem ve vybraném dni', icon: Building2 },
    { label: 'Plánovaná kapacita', value: props.capacityLabel, note: 'Součet pracovní doby vybraných sálů', icon: Clock3 },
  ];
  const ranked = [...props.rooms].sort((a, b) => (b.utilization ?? -1) - (a.utilization ?? -1));
  const phaseMax = Math.max(1, ...props.phases.map(phase => phase.milliseconds));
  return <section className={styles.overview} aria-label={tr('Provozní přehled statistik')}>
    <header className={styles.header}>
      <div><h2>{tr('Provozní přehled')}</h2><p>{tr(props.day.toLocaleDateString(getAppLocale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}</p></div>
      <DayNavigator value={props.day} onChange={props.onDayChange} today={props.today} />
    </header>
    <div className={styles.metrics}>
      {cards.map(({ label, value, note, icon: Icon }) => <article key={label} className={styles.metric}>
        <div className={styles.metricIcon}><Icon size={20} strokeWidth={1.5} aria-hidden="true" /></div>
        <div><h3>{tr(label)}</h3><strong>{value}</strong><p>{tr(note)}</p></div>
      </article>)}
    </div>
    <div className={styles.charts}>
      <section className={`${styles.panel} ${styles.trend}`} aria-label={tr('Trend výkonů')}>
        <div className={styles.panelHeading}><h3>{tr('Trend výkonů')}</h3><ChartColumnIncreasing size={18} aria-hidden="true" /></div>
        <p className={styles.caption}>{tr(props.trendLabel)}</p>
        <ColumnChart items={props.trend.map((point, index) => ({ label: point.t, value: point.v, color: C.accent, highlight: index === props.trend.length - 1 }))} height={210} emptyText={tr('Pro zvolené období nejsou zaznamenané výkony.')} />
      </section>
      <section className={`${styles.panel} ${styles.utilization}`} aria-label={tr('Vytížení provozu')}>
        <div className={styles.panelHeading}><h3>{tr('Vytížení provozu')}</h3></div>
        <div className={styles.gauge}><GaugeRing value={props.utilization ?? 0} valueLabel={props.utilization === null ? '—' : undefined}
          size={215} color={C.accent} dotted={false} kicker={tr('Vybraný den')} /></div>
        <p className={styles.caption}>{tr(props.utilization === null ? 'Bez určené pracovní kapacity' : 'Průměrné vytížení sálů se známou pracovní dobou.')}</p>
      </section>
      <section className={`${styles.panel} ${styles.insights}`} aria-label={tr('Provozní zjištění')}>
        <div className={styles.panelHeading}><h3>{tr('Provozní zjištění')}</h3></div>
        <ul>{props.insights.map(insight => {
          const Icon = insight.tone === 'warn' ? TriangleAlert : insight.tone === 'good' ? CircleCheck : TrendingUp;
          return <li key={insight.title}><Icon size={18} strokeWidth={1.6} aria-hidden="true" style={{ color: insight.tone === 'warn' ? C.yellow : insight.tone === 'good' ? C.green : C.accent }} /><div><h4>{tr(insight.title)}</h4><p>{tr(insight.text)}</p></div></li>;
        })}</ul>
      </section>
    </div>
    <div className={styles.breakdowns}>
      <div className={styles.ranking}>
        <OverviewTable title={tr('Sály podle vytížení')}
          headingIcon={<span className={styles.metricIcon}><Building2 size={20} strokeWidth={1.5} aria-hidden="true" /></span>}
          columns={[{ label: 'Sál' }, { label: 'Výkony', numeric: true }, { label: 'Vytížení', numeric: true }]}
          rows={ranked.map(room => ({ id: room.id, cells: [
            <button type="button" onClick={() => props.onSelectRoom(room.id)}>{room.name}</button>, number(room.operations), room.utilization === null ? '—' : `${number(room.utilization)} %`,
          ], chart: room.utilization === null ? undefined : { value: room.utilization, max: 100, color: room.color } }))}
          note={tr('Vybraný provozní den · kliknutím na sál otevřete podrobnosti.')} />
      </div>
      <section className={`${styles.panel} ${styles.phases}`} aria-label={tr('Čas jednotlivých fází')}>
        <div className={styles.breakdownHeading}><span className={styles.metricIcon}><Layers size={20} strokeWidth={1.5} aria-hidden="true" /></span><h3>{tr('Čas jednotlivých fází')}</h3></div>
        <p className={styles.caption}>{tr('Doložené dokončené fáze ve vybraném dni')}</p>
        {props.phases.length ? <ul>{props.phases.map(phase => <li key={phase.label}>
          <div><span>{tr(phase.label)}</span><strong>{number(Math.round(phase.milliseconds / 60_000))} {tr('min')}</strong></div>
          <progress max={phaseMax} value={phase.milliseconds} aria-label={tr(phase.label)} style={{ '--phase-accent': phase.color } as React.CSSProperties} />
        </li>)}</ul> : <p className={styles.empty}>{tr('Pro vybraný den nejsou zaznamenané fáze.')}</p>}
        <details className={styles.method}><summary>{tr('Jak se počítá čas fází')}</summary><p>{tr(props.phaseNote)}</p></details>
      </section>
    </div>
  </section>;
}
