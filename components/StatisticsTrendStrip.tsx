'use client';
// i18n-presentation-enabled
import { tr } from '../lib/i18n/translate';
import { useAppLanguage } from '../contexts/LanguageContext';


import React from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { percentChange, useStatisticsComparison } from '../hooks/useStatisticsComparison';
import type { StatisticsPeriod } from '../hooks/useStatisticsData';

/**
 * Srovnání období.
 *
 * Číslo za měsíc nic neříká, dokud není proti čemu ho položit. Pruh ukazuje
 * tři klíčové ukazatele proti bezprostředně předchozímu stejně dlouhému oknu
 * a proti témuž oknu loni — sezónní výkyv tak nevypadá jako zlepšení.
 */
const PERIOD_LABEL: Record<StatisticsPeriod, { previous: string; lastYear: string }> = {
  'den': { previous: 'proti předchozímu dni', lastYear: 'proti témuž dni loni' },
  'týden': { previous: 'proti minulému týdnu', lastYear: 'proti témuž týdnu loni' },
  'měsíc': { previous: 'proti minulému měsíci', lastYear: 'proti témuž měsíci loni' },
  'rok': { previous: 'proti předchozímu roku', lastYear: 'proti předloňskému roku' },
};

/** Zkrácené popisky pro úzký řádek vedle data; celý text zůstává čtečce. */
const SHORT_LABEL = { previous: 'předchozí den', lastYear: 'loni' };

function Label({ full, short }: { full: string; short?: string }) {
  return short
    ? <><span className="stats-long">{tr(full)}</span><span className="stats-short" aria-hidden="true">{tr(short)}</span></>
    : <>{tr(full)}</>;
}

interface Palette {
  accent: string;
  green: string;
  red: string;
  muted: string;
  faint: string;
  text: string;
  border: string;
  surface: string;
}

interface Metric {
  label: string;
  value: number;
  suffix?: string;
  /** U některých metrik je pokles dobrá zpráva (nouzové režimy). */
  lowerIsBetter?: boolean;
}

function Delta({ change, palette, lowerIsBetter, compact }: { change: number | null; palette: Palette; lowerIsBetter?: boolean; compact?: boolean }) {
  useAppLanguage();
  if (change === null) {
    return <span className="text-[10px]" style={{ color: palette.faint }}><Label full="bez srovnání" short={compact ? '—' : undefined} /></span>;
  }
  if (change === 0) {
    return (
      <span className="inline-flex items-center gap-1 text-[10px]" style={{ color: palette.muted }}>
        <Minus className="h-3 w-3" strokeWidth={2} aria-hidden /> {tr(" beze změny")}</span>
    );
  }
  const rising = change > 0;
  const good = lowerIsBetter ? !rising : rising;
  const Icon = rising ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className="inline-flex items-center gap-1 text-[10px] font-semibold tabular-nums"
      style={{ color: good ? palette.green : palette.red }}
    >
      <Icon className="h-3 w-3" strokeWidth={2.2} aria-hidden />
      {tr(rising ? '+' : '')}{tr(change)} %
    </span>
  );
}

export default function StatisticsTrendStrip({ period, palette, windowLabel }: {
  period: StatisticsPeriod;
  palette: Palette;
  /** Vedle ukazatelů vybraného dne: srovnání platí pro poslední hodiny, ne pro vybraný den. */
  windowLabel?: string;
}) {
  useAppLanguage();
  const { comparison, isLoading } = useStatisticsComparison(period);

  // Než data dorazí — a když srovnání selže — pruh se prostě neukáže.
  // Hlavní statistiky na něm nestojí.
  if (isLoading || !comparison) return null;

  const { current, previous, lastYear } = comparison;

  const metrics: Metric[] = [
    { label: 'Dokončené výkony', value: current.operations },
    { label: 'Průměrná délka výkonu', value: Math.round(current.averageOperationMinutes), suffix: ' min', lowerIsBetter: true },
    // V řádku vedle data se nouzové režimy neukazují; ostatní pruhy je mají dál.
    ...(windowLabel ? [] : [{ label: 'Nouzové režimy', value: current.emergencies, lowerIsBetter: true }]),
  ];

  const baselines: Array<[keyof typeof previous, number]> = [
    ['operations', previous.operations],
    ['averageOperationMinutes', previous.averageOperationMinutes],
    ['emergencies', previous.emergencies],
  ];

  const labels = PERIOD_LABEL[period];

  return (
    <section
      className="stats-trend-strip grid gap-1 rounded-xl p-1 sm:grid-cols-3"
      style={{ border: `1px solid ${palette.border}`, background: palette.surface }}
      aria-label={tr(`Srovnání období — ${labels.previous}`)}
    >
      {tr(metrics.map((metric, index) => {
        const previousValue = baselines[index][1];
        const lastYearValue = lastYear
          ? [lastYear.operations, lastYear.averageOperationMinutes, lastYear.emergencies][index]
          : null;
        const lastYearChange = lastYearValue === null ? null : percentChange(metric.value, lastYearValue);
        return (
          <div key={metric.label} className="flex flex-col gap-1 rounded-lg px-3 py-2" style={{ background: palette.surface }}>
            <p className="text-xs" style={{ color: palette.muted }}>
              {tr(metric.label)}
            </p>
            <p className="text-base font-semibold leading-tight tabular-nums" style={{ color: palette.text }}>
              {tr(metric.value)}{metric.suffix && windowLabel ? <span className="stats-unit">{tr(metric.suffix)}</span> : tr(metric.suffix ?? '')}{windowLabel && <small> {tr(windowLabel)}</small>}
            </p>
            <div className="flex flex-col gap-1">
              <span className="flex items-baseline gap-1.5">
                <Delta change={percentChange(metric.value, previousValue)} palette={palette} lowerIsBetter={metric.lowerIsBetter} compact={Boolean(windowLabel)} />
                <span className="text-[9.5px]" style={{ color: palette.faint }}><Label full={labels.previous} short={windowLabel && SHORT_LABEL.previous} /></span>
              </span>
              {/* Vedle ukazatelů dne se loňsko bez dat neukazuje; jinde je vidět, že srovnání chybí. */}
              {!(windowLabel && lastYearChange === null) && <span className="flex items-baseline gap-1.5">
                <Delta
                  change={lastYearChange}
                  palette={palette}
                  lowerIsBetter={metric.lowerIsBetter}
                  compact={Boolean(windowLabel)}
                />
                <span className="text-[9.5px]" style={{ color: palette.faint }}><Label full={labels.lastYear} short={windowLabel && SHORT_LABEL.lastYear} /></span>
              </span>}
            </div>
          </div>
        );
      }))}
    </section>
  );
}
