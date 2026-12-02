'use client';
// i18n-presentation-enabled
import { tr } from '../../lib/i18n/translate';
import { getAppLocale, weekdayLabel } from '../../lib/i18n/language';
import { useAppLanguage } from '../../contexts/LanguageContext';
import React, { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { StatisticsExportPreset } from '../../lib/statistics-export';
import styles from './statistics-export-dialog.module.css';

const YEARS_ON_PAGE = 12;
const WEEKDAYS = ['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne'];
const iso = (date: Date) => date.toISOString().slice(0, 10);
const utc = (year: number, month: number, day = 1) => new Date(Date.UTC(year, month, day, 12));
const format = (date: Date, options: Intl.DateTimeFormatOptions) => date.toLocaleDateString(getAppLocale(), { ...options, timeZone: 'UTC' });
const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

/** Vlastní období: první výběr je začátek, druhý konec; den před začátkem začne výběr znovu. */
export function pickCustomRange(start: string | null, day: string): { from: string; to: string; start: string | null } {
  return start !== null && day >= start ? { from: start, to: day, start: null } : { from: day, to: day, start: day };
}

/** Pondělky až neděle, šest týdnů; dny sousedních měsíců mřížku doplní. */
export function exportMonthDays(year: number, month: number): string[] {
  const lead = (utc(year, month).getUTCDay() + 6) % 7;
  return Array.from({ length: 42 }, (_, index) => iso(utc(year, month, 1 - lead + index)));
}

export interface ExportRangeCalendarProps {
  preset: StatisticsExportPreset;
  /** Den, podle kterého se vybírá období; u vlastního období jeho začátek. */
  anchor: string;
  range: { from: string; to: string } | null;
  today: string;
  onPick: (day: string) => void;
}

/** Dny, měsíce nebo roky podle zvoleného rozsahu; vybrané období je vyznačené. */
export function ExportRangeCalendar({ preset, anchor, range, today, onPick }: ExportRangeCalendarProps) {
  useAppLanguage();
  const start = validDate(anchor) ? anchor : today;
  const shown = `${preset} ${start.slice(0, 7)}`;
  const monthOf = (day: string) => ({ year: Number(day.slice(0, 4)), month: Number(day.slice(5, 7)) - 1 });
  const [view, setView] = useState(() => monthOf(start));
  const [seen, setSeen] = useState(shown);
  // Jiné období (i z datového pole) nalistuje svůj měsíc; tlačítka zůstávají, takže se neztratí zaměření klávesnice.
  if (seen !== shown) { setSeen(shown); setView(monthOf(start)); }
  const kind = preset === 'year' ? 'years' : preset === 'month' ? 'months' : 'days';
  const lastYear = Number(today.slice(0, 4));
  const firstYear = view.year - ((view.year - lastYear - 1) % YEARS_ON_PAGE + YEARS_ON_PAGE) % YEARS_ON_PAGE;
  const shift = (direction: 1 | -1) => setView(current => {
    if (kind === 'years') return { ...current, year: firstYear + direction * YEARS_ON_PAGE };
    if (kind === 'months') return { ...current, year: current.year + direction };
    const next = utc(current.year, current.month + direction);
    return { year: next.getUTCFullYear(), month: next.getUTCMonth() };
  });
  const title = kind === 'years' ? `${firstYear} – ${firstYear + YEARS_ON_PAGE - 1}`
    : kind === 'months' ? String(view.year) : format(utc(view.year, view.month), { month: 'long', year: 'numeric' });
  const [previous, next] = kind === 'years' ? [tr("Předchozí roky"), tr("Následující roky")]
    : kind === 'months' ? [tr("Předchozí rok"), tr("Následující rok")] : [tr("Předchozí měsíc"), tr("Následující měsíc")];
  const inRange = (from: string, to: string) => !!range && from <= range.to && to >= range.from;

  return <div className={styles.calendar}>
    <div className={styles.calendarHead}>
      <button type="button" onClick={() => shift(-1)} aria-label={previous}><ChevronLeft size={16} aria-hidden /></button>
      <p aria-live="polite">{title}</p>
      <button type="button" onClick={() => shift(1)} aria-label={next}><ChevronRight size={16} aria-hidden /></button>
    </div>
    {kind === 'days' ? <>
      <div className={styles.weekdays} aria-hidden>{WEEKDAYS.map(day => <span key={day}>{weekdayLabel(day)}</span>)}</div>
      <div className={styles.days}>{exportMonthDays(view.year, view.month).map(day => {
        const date = new Date(`${day}T12:00:00Z`);
        const selected = inRange(day, day);
        return <button key={day} type="button" onClick={() => onPick(day)} aria-pressed={selected}
          aria-label={format(date, { day: 'numeric', month: 'long', year: 'numeric' })}
          data-outside={date.getUTCMonth() !== view.month || undefined} data-future={day > today || undefined}
          data-today={day === today || undefined} data-from={day === range?.from || undefined} data-to={day === range?.to || undefined}>
          {date.getUTCDate()}</button>;
      })}</div>
    </> : <div className={styles.periods}>{Array.from({ length: 12 }, (_, index) => {
      const year = kind === 'years' ? firstYear + index : view.year;
      const from = kind === 'years' ? `${year}-01-01` : iso(utc(year, index));
      const to = kind === 'years' ? `${year}-12-31` : iso(utc(year, index + 1, 0));
      return <button key={from} type="button" onClick={() => onPick(from)} aria-pressed={inRange(from, to)}
        data-future={from > today || undefined} data-today={(from <= today && to >= today) || undefined}>
        {kind === 'years' ? year : format(utc(year, index), { month: 'long' })}</button>;
    })}</div>}
  </div>;
}
