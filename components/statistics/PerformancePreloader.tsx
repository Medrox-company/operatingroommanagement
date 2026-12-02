
// i18n-presentation-enabled
import { tr } from '../../lib/i18n/translate';
import { getAppLocale, getAppLanguage } from '../../lib/i18n/language';
import { useAppLanguage } from '../../contexts/LanguageContext';
import React from 'react';
import type { StatusHistoryProgress } from '../../lib/db';
import { loaderDial } from './loader-dial';

export interface PerformancePreloaderProps {
  progress?: StatusHistoryProgress;
  workflowLoading?: boolean;
  compact?: boolean;
}

const recordsFormatter = new Intl.NumberFormat(getAppLocale());

/** Observes the paginated history load; never advances by an elapsed-time estimate. */
export function PerformancePreloader({ progress, workflowLoading = false, compact = false }: PerformancePreloaderProps) {
  useAppLanguage();
  const loaded = progress && Number.isFinite(progress.loaded) ? Math.max(0, Math.floor(progress.loaded)) : 0;
  const total = progress?.total != null && Number.isFinite(progress.total) && progress.total >= 0
    ? Math.floor(progress.total) : null;
  const complete = progress?.complete === true;
  // A full last page can still require one more request. Only completion confirms 100%.
  const percent = complete ? 100 : total && total > 0
    ? Math.min(99, Math.max(0, Math.floor(loaded / total * 100))) : null;
  const phase = complete
    ? workflowLoading ? 'Historie načtena · čekám na nastavení fází…' : 'Historie načtena · připravuji statistiky…'
    : percent === null ? 'Zjišťuji počet záznamů…' : compact ? 'Obnovuji historii…' : 'Načítám data výkonnosti…';
  const recordLabel = total !== null && (total > 0 || complete)
    ? `${recordsFormatter.format(loaded)} z ${recordsFormatter.format(total)} záznamů`
    : loaded > 0 ? `${recordsFormatter.format(loaded)} načtených záznamů` : null;

  return (
    <div
      className={`stats-performance-loader${compact ? ' stats-performance-loader--compact' : ''}`}
      role="progressbar"
      aria-label={tr("Načítání historie výkonů")}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent ?? undefined}
      aria-valuetext={tr([percent !== null ? `${percent} %` : null, phase, recordLabel].filter(Boolean).join(' · '))}
    >
      {loaderDial(percent)}
      <div className="stats-performance-loader-copy">
        <p className="stats-performance-loader-phase">{tr(phase)}</p>
        {tr(recordLabel ? <p className="stats-performance-loader-records">{tr(recordLabel)}</p> : null)}
        {tr(!compact ? <p className="stats-performance-loader-hint">{tr("Historie událostí · posledních 12 kalendářních měsíců")}</p> : null)}
      </div>
    </div>
  );
}
