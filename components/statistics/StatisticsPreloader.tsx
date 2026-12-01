
// i18n-presentation-enabled
import { tr } from '../../lib/i18n/translate';
import { getAppLocale, getAppLanguage } from '../../lib/i18n/language';
import { useAppLanguage } from '../../contexts/LanguageContext';
import React from 'react';
import type { StatusHistoryProgress } from '../../lib/db';
import { loaderDial } from './loader-dial';
import { statisticsProgressPercent } from '../../lib/statistics-loading-progress';
import './performance-preloader.css';
import './statistics-preloader.css';

export interface StatisticsPreloaderProps {
  progress?: StatusHistoryProgress;
  label?: string;
  compact?: boolean;
  hint?: string;
  unitName?: string;
}

const formatter = new Intl.NumberFormat(getAppLocale());

/** Record-based progress shared by statistics tabs and explicit report loading. */
export function StatisticsPreloader({ progress, label = 'Načítám statistiky…', compact = false, hint, unitName = 'záznamů' }: StatisticsPreloaderProps) {
  useAppLanguage();
  const loaded = progress && Number.isFinite(progress.loaded) ? Math.max(0, Math.floor(progress.loaded)) : 0;
  const total = progress?.total !== null && progress?.total !== undefined && Number.isFinite(progress.total) && progress.total >= 0
    ? Math.floor(progress.total) : null;
  const percent = statisticsProgressPercent(progress);
  const phase = progress?.complete ? 'Data načtena.' : label;
  const records = total !== null && (total > 0 || progress?.complete)
    ? `${formatter.format(loaded)} z ${formatter.format(total)} ${unitName}`
    : loaded > 0 ? `${formatter.format(loaded)} načtených ${unitName}` : `Zjišťuji počet ${unitName}…`;
  return <div className={`stats-performance-loader stats-statistics-loader${compact ? ' stats-performance-loader--compact' : ''}`}
    role="progressbar" aria-label={tr(label)} aria-valuemin={0} aria-valuemax={100}
    aria-valuenow={percent ?? undefined} aria-valuetext={tr([percent !== null ? `${percent} %` : null, phase, records].filter(Boolean).join(' · '))}>
    {loaderDial(percent)}
    <div className="stats-performance-loader-copy">
      <p className="stats-performance-loader-phase">{tr(phase)}</p>
      <p className="stats-performance-loader-records">{tr(records)}</p>
      {tr(hint ? <p className="stats-performance-loader-hint">{tr(hint)}</p> : null)}
    </div>
  </div>;
}
