import React from 'react';
import { tr } from '../../lib/i18n/translate';
import { getAppLocale } from '../../lib/i18n/language';
import { useAppLanguage } from '../../contexts/LanguageContext';
import styles from './overview-calendar.module.css';

/** Číslo je velké, jednotka nebo celek za lomítkem menší; text zůstává celý. */
function Figure({ value }: { value: React.ReactNode }) {
  const parts = /^(\d+(?:\s\d{3})*(?:[.,]\d+)?)(\s.+)$/.exec(String(value));
  return parts ? <>{parts[1]}<small>{parts[2]}</small></> : <>{value}</>;
}

export interface OverviewMeasure {
  label: string;
  value: number | string;
  color?: string;
  graphic?: React.ReactNode;
  /** Jen v kartách Přehledu: ikona, co číslo znamená, a patička s vyhodnocením. */
  icon?: React.ReactNode;
  hint?: string;
  foot?: { tone: 'good' | 'warn' | 'info'; label: string; text?: string };
}

export function OverviewMeasures({ items, inline = false, className }: {
  items: OverviewMeasure[];
  inline?: boolean;
  className?: string;
}) {
  useAppLanguage();
  return <dl className={`${inline ? styles.dayMeasures : styles.measures}${className ? ` ${className}` : ''}`}>
    {items.map(item => <div key={item.label}>
      <dt>{inline && item.icon && <span className={styles.tile} aria-hidden="true">{item.icon}</span>}
        {inline && item.hint ? <span>{tr(item.label)}<small>{tr(item.hint)}</small></span> : tr(item.label)}</dt>
      {/* Klíč podle hodnoty: nové číslo znovu najede. */}
      <dd key={item.value} style={{ color: item.color }}>{inline ? <Figure value={tr(item.value)} /> : tr(item.value)}</dd>
      {item.graphic && <dd className={styles.graphic}>{item.graphic}</dd>}
      {inline && item.foot && <dd className={styles.foot}><span data-tone={item.foot.tone}>{tr(item.foot.label)}</span>{item.foot.text && <em title={tr(item.foot.text)}>{tr(item.foot.text)}</em>}</dd>}
    </div>)}
  </dl>;
}

/** Same intensity encoding as the month calendar, with the measured value shown in each cell. */
export function OverviewDaySeries({ items }: { items: { label: string; value: number; fullLabel?: string }[] }) {
  useAppLanguage();
  if (!items.length) return <p className={styles.empty}>{tr('Pro zvolené období nejsou zaznamenané výkony.')}</p>;
  const peak = Math.max(1, ...items.map(item => item.value));
  return <ol className={styles.series}>
    {items.map(item => <li key={item.fullLabel ?? item.label}>
      <span title={item.fullLabel}>{item.label}</span>
      <strong aria-label={item.fullLabel ? `${item.fullLabel}: ${item.value}` : undefined}
        style={{ backgroundColor: item.value > 0
          ? `color-mix(in srgb, var(--color-primary) ${5 + 11 * item.value / peak}%, transparent)`
          : 'var(--stats-surface)' }}>
        {item.value.toLocaleString(getAppLocale())}
      </strong>
    </li>)}
  </ol>;
}

const HOUR = 3_600_000;

/** Kolik výkonů v které hodině začalo: od první do poslední hodiny se záznamem. */
export function OverviewStartHours({ starts }: { starts: number[] }) {
  useAppLanguage();
  if (!starts.length) return null;
  const hours = starts.map(start => Math.floor(start / HOUR));
  const first = Math.min(...hours);
  const bins = Array.from({ length: Math.max(...hours) - first + 1 }, (_, index) => hours.filter(hour => hour === first + index).length);
  const peak = Math.max(...bins);
  const clock = (index: number) => `${new Date((first + index) * HOUR).getHours()}:00`;
  return <span className={styles.hours} role="img" aria-label={tr('Začátky výkonů po hodinách')}>
    {bins.map((count, index) => <i key={index} title={`${clock(index)}–${clock(index + 1)} · ${tr('začátky výkonů')}: ${count}`}
      data-empty={count === 0 || undefined} data-peak={count === peak || undefined} style={{ height: count ? `${count / peak * 100}%` : undefined }} />)}
  </span>;
}

/** Podíl z celku jako jeden pruh. */
export function OverviewMeter({ percent, label }: { percent: number; label: string }) {
  useAppLanguage();
  return <span className={styles.gauge} role="img" aria-label={`${tr(label)} ${percent} %`} title={`${tr(label)} ${percent} %`}>
    <i style={{ width: `${Math.max(0, Math.min(100, percent))}%` }} />
  </span>;
}

/** Každý sál je jeden dílek; plný měl ve vybraném dni provoz. */
export function OverviewRoomTicks({ rooms, label = 'Sály s provozem', on = 's provozem', off = 'bez provozu' }: {
  rooms: { id: string; name: string; active: boolean }[]; label?: string; on?: string; off?: string;
}) {
  useAppLanguage();
  return <span className={styles.ticks} role="img" aria-label={tr(label)}>
    {rooms.map(room => <i key={room.id} data-active={room.active || undefined}
      title={`${room.name} · ${tr(room.active ? on : off)}`} />)}
  </span>;
}

/** Počet po sálech: každý sál je jeden sloupek, sál bez výskytu zůstane prázdný. */
export function OverviewRoomBars({ rooms, label, format = String }: {
  rooms: { id: string; name: string; count: number }[]; label: string; format?: (value: number) => string;
}) {
  useAppLanguage();
  const peak = Math.max(1, ...rooms.map(room => room.count));
  return <span className={styles.hours} role="img" aria-label={tr(label)}>
    {rooms.map(room => <i key={room.id} title={`${room.name}: ${format(room.count)}`}
      data-empty={room.count === 0 || undefined} data-peak={(room.count > 0 && room.count === peak) || undefined} style={{ height: room.count ? `${room.count / peak * 100}%` : undefined }} />)}
  </span>;
}
