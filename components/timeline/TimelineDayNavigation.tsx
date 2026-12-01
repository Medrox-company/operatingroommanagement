'use client';
// i18n-presentation-enabled
import { tr } from '../../lib/i18n/translate';
import { getAppLocale, getAppLanguage } from '../../lib/i18n/language';
import { useAppLanguage } from '../../contexts/LanguageContext';

import React from 'react';
import { ChevronLeft, ChevronRight, Maximize2, RefreshCw } from 'lucide-react';
import { shiftTimelineDay, timelineDateFromKey } from '../../lib/timeline-day';
import './timeline-day.css';

interface Props {
  dateKey: string;
  live: boolean;
  future: boolean;
  onChange: (key: string | null) => void;
  loading: boolean;
  error?: Error;
  onRefresh: () => void;
  onFullscreen: () => void;
  showTools?: boolean;
}
export function TimelineDayNavigation({ dateKey, live, future, onChange, loading, error, onRefresh, onFullscreen, showTools }: Props) {
  useAppLanguage();
  const label = timelineDateFromKey(dateKey)?.toLocaleDateString(getAppLocale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return <div className="timeline-day-navigation" aria-label={tr("Výběr dne časové osy")}>
    <div className="timeline-day-navigation__picker">
      <button type="button" aria-label={tr("Předchozí den")} title={tr("Předchozí den")} onClick={() => onChange(shiftTimelineDay(dateKey, -1))}><ChevronLeft size={18} aria-hidden="true" /></button>
      <label className="timeline-day-navigation__date"><span className="sr-only">{tr("Den časové osy")}</span>
        <input type="date" aria-label={tr("Den časové osy")} min="1900-01-01" max="9999-12-31" value={dateKey} onInput={event => {
          if (timelineDateFromKey(event.currentTarget.value)) onChange(event.currentTarget.value);
        }} onChange={event => {
          if (timelineDateFromKey(event.currentTarget.value)) onChange(event.currentTarget.value);
        }} />
      </label>
      <button type="button" aria-label={tr("Následující den")} title={tr("Následující den")} onClick={() => onChange(shiftTimelineDay(dateKey, 1))}><ChevronRight size={18} aria-hidden="true" /></button>
      <button type="button" className="timeline-day-navigation__today" aria-label={tr("Dnes — živá časová osa")} disabled={live} onClick={() => onChange(null)}>{tr("Dnes")}</button>
    </div>
    <div className="timeline-day-navigation__context" role={error ? 'alert' : 'status'} aria-live="polite">
      <span className="timeline-day-navigation__mode" data-live={live || undefined}>{tr(live ? 'Živě' : future ? 'Plán' : 'Záznam')}</span>
      <span>{tr(error ? error.message : loading ? 'Načítání…' : label)}</span>
      {tr(error && <button type="button" onClick={onRefresh}>{tr("Zkusit znovu")}</button>)}
    </div>
    {tr(showTools && <div className="timeline-day-navigation__tools">
      <button type="button" aria-label={tr("Obnovit vybraný den")} onClick={onRefresh}><RefreshCw size={17} aria-hidden="true" /></button>
      <button type="button" aria-label={tr("Režim celé obrazovky (TV)")} onClick={onFullscreen}><Maximize2 size={17} aria-hidden="true" /></button>
    </div>)}
  </div>;
}
