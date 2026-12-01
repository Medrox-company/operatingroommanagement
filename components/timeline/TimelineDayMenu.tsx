'use client';
// i18n-presentation-enabled
import { tr } from '../../lib/i18n/translate';
import { getAppLocale, getAppLanguage } from '../../lib/i18n/language';
import { useAppLanguage } from '../../contexts/LanguageContext';


import React, { useMemo } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { GlassCalendar } from '../statistics/AppCharts';
import { shiftTimelineDay, timelineDateFromKey, timelineDateKey } from '../../lib/timeline-day';
import './timeline-day.css';

interface Props {
  dateKey: string;
  todayKey: string;
  live: boolean;
  future: boolean;
  loading: boolean;
  error?: Error;
  onChange: (key: string | null) => void;
  onRefresh: () => void;
}

// GlassCalendar compares dates at midnight. Keep these values stable while
// operational data refreshes so browsing an unselected month does not reset it.
const calendarDate = (key: string) => {
  const date = timelineDateFromKey(key)!;
  date.setHours(0, 0, 0, 0);
  return date;
};
const earliest = calendarDate('1900-01-01');

export function TimelineDayMenu({ dateKey, todayKey, live, future, loading, error, onChange, onRefresh }: Props) {
  useAppLanguage();
  const value = useMemo(() => calendarDate(dateKey), [dateKey, getAppLanguage()]);
  const today = useMemo(() => calendarDate(todayKey), [todayKey, getAppLanguage()]);
  const pickDay = (date: Date) => {
    const key = timelineDateKey(date);
    if (timelineDateFromKey(key)) onChange(key === todayKey ? null : key);
  };
  return <section className="timeline-day-menu" aria-label={tr("Výběr dne časové osy")}>
    <div className="timeline-day-menu__heading">
      <div><span>{tr("ČASOVÁ OSA")}</span><h2>{tr("Vybrat den")}</h2></div>
      <span className="timeline-day-menu__mode" data-live={live || undefined}>{tr(live ? 'Živě' : future ? 'Plán' : 'Záznam')}</span>
    </div>
    <div className="timeline-day-menu__selected">
      <button type="button" aria-label={tr("Předchozí den")} disabled={dateKey === '1900-01-01'} onClick={() => onChange(shiftTimelineDay(dateKey, -1))}><ChevronLeft size={18} aria-hidden="true" /></button>
      <p>{tr(value.toLocaleDateString(getAppLocale(), { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }))}</p>
      <button type="button" aria-label={tr("Následující den")} disabled={dateKey === '9999-12-31'} onClick={() => onChange(shiftTimelineDay(dateKey, 1))}><ChevronRight size={18} aria-hidden="true" /></button>
    </div>
    <GlassCalendar value={value} onChange={pickDay} today={today} minDate={earliest} noFuture={false} accent="#bed7ff" className="timeline-day-menu__calendar" />
    {tr((loading || error) && <div className="timeline-day-menu__feedback" role={error ? 'alert' : 'status'}>
      <span>{tr(error ? error.message : 'Načítání vybraného dne…')}</span>
      {tr(error && <button type="button" onClick={onRefresh}>{tr("Zkusit znovu")}</button>)}
    </div>)}
  </section>;
}
