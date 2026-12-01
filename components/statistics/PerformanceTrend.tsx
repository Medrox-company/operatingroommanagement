'use client';
import React, { useState } from 'react';
import { t, tr } from '../../lib/i18n/translate';
import { getAppLocale } from '../../lib/i18n/language';
import { performanceTrendScale } from '../../lib/statistics-performance';
import { useAppLanguage } from '../../contexts/LanguageContext';
import { number } from './FinanceDashboard';
import styles from './performance-trend.module.css';

export interface TrendMonth {
  key: string;
  label: string;
  short: string;
  partial: boolean;
  values: { average: number | null; median: number | null; p90: number | null; count: number };
  short1: number;
}

/** Kladný čas pod půl minuty by se zaokrouhlil na nulu. */
const whole = (value: number) => value > 0 && value < .5 ? '<1' : number(value);
const minutesText = (value: number | null) => value === null ? '—' : `${whole(value)} min`;
const change = (value: number) => Math.round(value) === 0 ? tr('beze změny') : `${value > 0 ? '+' : '−'}${number(Math.abs(value))} min`;

/**
 * Měsíční vývoj ukazatele: sloupek průměru, značka mediánu a sahající čára k 90. percentilu, pod nimi počty měření.
 * Výběrem měsíce se na něj omezí ukazatele. Měsíc bez měření zůstane prázdný a počítač mu nedá nulu.
 */
export function PerformanceTrend({ months, label, detail, selectedKey, onSelect }: {
  months: TrendMonth[];
  label: string;
  detail: string;
  /** Měsíc, za který jsou ukazatele; null = celé období. */
  selectedKey: string | null;
  onSelect: (key: string | null) => void;
}) {
  useAppLanguage();
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const scale = performanceTrendScale(months);
  if (!scale) return null;
  const measured = months.filter((month): month is TrendMonth & { values: { average: number } } => month.values.average !== null && month.values.count > 0);
  const samples = measured.reduce((sum, month) => sum + month.values.count, 0);
  const mean = measured.reduce((sum, month) => sum + month.values.average * month.values.count, 0) / samples;
  const ranked = [...measured].sort((a, b) => a.values.average - b.values.average);
  const peakCount = Math.max(...months.map(month => month.values.count));
  const height = (value: number | null) => `${Math.min(100, Math.max(0, (value ?? 0) / scale.top * 100))}%`;
  const clipped = (month: TrendMonth) => month.values.p90 !== null && month.values.p90 > scale.top;
  // Měsíce bez měření jsou užší, aby místo dostala data.
  const weights = months.map(month => month.values.count > 0 ? 1 : .55);
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const center = (index: number) => (weights.slice(0, index).reduce((sum, weight) => sum + weight, 0) + weights[index] / 2) / total * 100;
  const activeIndex = months.findIndex(month => month.key === activeKey);
  const active = activeIndex < 0 ? null : months[activeIndex];
  const previous = active && measured.filter(month => month.key < active.key).pop();
  const describe = (month: TrendMonth) => [month.label, month.partial ? tr('neuzavřený měsíc') : '', month.values.count > 0
    ? `${tr('Průměr')} ${minutesText(month.values.average)} · ${tr('Medián')} ${minutesText(month.values.median)} · ${tr('90. percentil')} ${minutesText(month.values.p90)} · ${t('{0} měření', number(month.values.count))}`
    : tr('Bez platného měření')].filter(Boolean).join(' · ');
  const tabStop = selectedKey !== null && months.some(month => month.key === selectedKey) ? selectedKey : months[months.length - 1]?.key;
  const move = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = months.length - 1;
    const next = event.key === 'ArrowLeft' ? index - 1 : event.key === 'ArrowRight' ? index + 1 : event.key === 'Home' ? 0 : event.key === 'End' ? last : null;
    if (event.key === 'Escape') setActiveKey(null);
    if (next === null) return;
    event.preventDefault();
    event.currentTarget.closest('ol')?.querySelectorAll('button')[Math.min(last, Math.max(0, next))]?.focus();
  };
  const fact = (title: string, month: typeof ranked[number]) => <div><dt>{tr(title)}</dt>
    <dd><b>{minutesText(month.values.average)}</b>{month.label} · {t('{0} měření', number(month.values.count))}</dd></div>;

  return <section className={styles.card} aria-label={t('{0} · měsíční trend', tr(label))}>
    <header className={styles.head}>
      <div><h3>{t('{0} · měsíční trend', tr(label))}</h3><p>{tr(detail)}</p></div>
      <ul className={styles.legend}>
        <li><i data-mark="average" aria-hidden="true" />{tr('Průměr')}</li>
        <li><i data-mark="median" aria-hidden="true" />{tr('Medián')}</li>
        <li><i data-mark="p90" aria-hidden="true" />{tr('90. percentil')}</li>
        <li><i data-mark="mean" aria-hidden="true" />{tr('Průměr 12 měsíců')}</li>
      </ul>
    </header>
    <dl className={styles.facts}>
      <div><dt>{tr('Průměr 12 měsíců')}</dt><dd><b>{minutesText(mean)}</b>{t('{0} měření', number(samples))}</dd></div>
      {ranked.length > 1 && <>{fact('Nejkratší měsíc', ranked[0])}{fact('Nejdelší měsíc', ranked[ranked.length - 1])}</>}
    </dl>
    <div className={styles.chart} data-active={active ? '' : undefined} onPointerLeave={() => setActiveKey(null)}>
      <div className={styles.axis} aria-hidden="true">{scale.ticks.map(tick => <span key={tick} style={{ bottom: height(tick) }}>{tick.toLocaleString(getAppLocale())}{tick === scale.top && <small> min</small>}</span>)}</div>
      <span className={styles.trackLabel} aria-hidden="true">{tr('Měření')}</span>
      <div className={styles.body}>
        <div className={styles.grid} aria-hidden="true">
          {scale.ticks.map(tick => <i key={tick} style={{ bottom: height(tick) }} />)}
        </div>
        <ol className={styles.columns} style={{ gridTemplateColumns: weights.map(weight => `minmax(0, ${weight}fr)`).join(' ') }}>
          {months.map((month, index) => <li key={month.key} style={{ '--i': index } as React.CSSProperties}>
            <button type="button" className={styles.column} aria-label={describe(month)} aria-pressed={month.key === selectedKey} tabIndex={month.key === tabStop ? 0 : -1}
              data-empty={month.values.count === 0 || undefined} data-partial={month.partial || undefined} data-hover={month.key === activeKey || undefined}
              onClick={() => onSelect(month.key === selectedKey ? null : month.key)} onKeyDown={event => move(event, index)}
              onPointerEnter={() => setActiveKey(month.key)} onFocus={() => setActiveKey(month.key)} onBlur={() => setActiveKey(null)}>
              <span className={styles.plot}>
                <i className={styles.stem} style={{ bottom: height(month.values.average), height: `calc(${height(month.values.p90)} - ${height(month.values.average)})` }} data-none={month.values.p90 === null || undefined} />
                <i className={styles.bar} style={{ height: height(month.values.average) }} />
                <i className={styles.median} style={{ bottom: height(month.values.median) }} data-none={month.values.median === null || undefined} />
                <i className={styles.p90} style={{ bottom: height(month.values.p90) }} data-none={month.values.p90 === null || clipped(month) || undefined} />
                {clipped(month) && <em className={styles.over}>▲ {whole(month.values.p90!)}</em>}
                {month.values.count === 0 && <s className={styles.none}>—</s>}
              </span>
              <span className={styles.tick}><b>{month.values.average === null ? ' ' : whole(month.values.average)}</b><small>{month.short}</small></span>
              <span className={styles.track}>{month.values.count > 0 && <><small>{number(month.values.count)}</small><i style={{ height: `${Math.max(1, month.values.count / peakCount * 16)}px` }} /></>}</span>
            </button>
          </li>)}
        </ol>
        <div className={styles.mean} aria-hidden="true"><i style={{ bottom: height(mean) }} /></div>
        {active && <div className={styles.tip} aria-hidden="true" style={{ left: `${center(activeIndex)}%` }} data-side={center(activeIndex) > 55 ? 'left' : 'right'}>
          <strong>{active.label}{active.partial && <em>{tr('průběžně')}</em>}</strong>
          {active.values.count === 0 ? <p>{tr('Bez platného měření')}</p> : <dl>
            <div><dt><i data-mark="average" />{tr('Průměr')}</dt><dd>{minutesText(active.values.average)}</dd></div>
            <div><dt><i data-mark="median" />{tr('Medián')}</dt><dd>{minutesText(active.values.median)}</dd></div>
            <div><dt><i data-mark="p90" />{tr('90. percentil')}</dt><dd>{minutesText(active.values.p90)}</dd></div>
            <div data-line=""><dt>{tr('Měření')}</dt><dd>{number(active.values.count)}</dd></div>
            {active.short1 > 0 && <div><dt>{tr('Pod 1 min')}</dt><dd>{number(active.short1)}</dd></div>}
            {previous && active.values.average !== null && <div><dt>{t('Proti {0}', previous.short)}</dt><dd>{change(active.values.average - previous.values.average)}</dd></div>}
          </dl>}
        </div>}
      </div>
    </div>
    <p className={styles.note}>{tr('Výběrem měsíce omezíte ukazatele na něj, druhým výběrem se vrátíte na celé období.')}{months.some(clipped) && ` ${tr('▲ 90. percentil nad měřítkem grafu.')}`}</p>
  </section>;
}
