import React from 'react';
import { tr } from '../../lib/i18n/translate';
import { getAppLocale } from '../../lib/i18n/language';
import { useAppLanguage } from '../../contexts/LanguageContext';
import { DAY_COURSE_METRICS, courseConcurrency, courseHours, coursePlace, courseRange, type CourseSpan, type DayCourseMetrics } from '../../lib/statistics-day-course';
import { PAUSE_LABEL, sumPhases, type PhaseColumn } from '../../lib/statistics-room-operations';
import type { RoomOperation } from './OverviewRoomOperations';
import styles from './overview-day-course.module.css';

export interface DayCourseRoom {
  id: string;
  name: string;
  /** Bez určené pracovní doby null. */
  working: CourseSpan | null;
  operations: RoomOperation[];
  metrics?: DayCourseMetrics;
}

type Timed = RoomOperation & CourseSpan;
const isTimed = (operation: RoomOperation): operation is Timed =>
  operation.startMs !== undefined && operation.endMs !== undefined && operation.endMs > operation.startMs;

const clock = (ms: number) => new Date(ms).toLocaleTimeString(getAppLocale(), { hour: '2-digit', minute: '2-digit' });
const minutes = (ms: number) => (ms > 0 && ms < 60_000 ? '<1' : Math.round(ms / 60_000));

/** Vzorek úseku: pauza svislé proužky, úklid (sál bez pacienta) šikmé, ostatní fáze plná barva nemocnice. */
const plain = (label: string) => label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const pattern = (label: string) => (label === PAUSE_LABEL ? 'pause' : plain(label).includes('uklid') ? 'clean' : undefined);

/** Popisek v úseku je bílý nebo tmavý podle toho, co je na barvě nemocnice čitelnější. */
export const inkOn = (color: string) => {
  const parts = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})/i.exec(color)?.slice(1).map(part => parseInt(part, 16) / 255);
  if (!parts) return '#fff';
  const [r, g, b] = parts.map(value => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#0f2233' : '#fff';
};

/** Odhad šířky textu v px: popisek se ukáže, jen když se do úseku opravdu vejde. */
export const textWidth = (text: string, size: number) => text.length * size * 0.6 + 8;

/** Skutečná šířka osy; do prvního změření se počítá s běžným monitorem. */
export function useWidth(ref: React.RefObject<HTMLElement | null>) {
  const [width, setWidth] = React.useState(800);
  React.useEffect(() => {
    if (!ref.current || typeof ResizeObserver !== 'function') return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width) || 800));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}

/**
 * Plán dne po sálech: každý sál má řádek, každý výkon stojí na svém skutečném čase
 * a je složený z fází v barvách nemocnice. Výkon jde vybrat pro tiskový report stejně jako v tabulce Sály.
 */
export function OverviewDayCourse({ rooms, phases, day, isCurrentDay, selectedId, onSelect, roomIcon }: {
  rooms: DayCourseRoom[];
  phases: PhaseColumn[];
  day: CourseSpan;
  isCurrentDay: boolean;
  selectedId: string | null;
  onSelect: (roomId: string, operationId: string) => void;
  roomIcon?: React.ReactNode;
}) {
  useAppLanguage();
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    if (!isCurrentDay) return;
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, [isCurrentDay]);
  const [pointer, setPointer] = React.useState<number | null>(null);
  const [hovered, setHovered] = React.useState<{ room: number; operation: Timed } | null>(null);
  const plotRef = React.useRef<HTMLDivElement>(null);
  const width = useWidth(plotRef);

  const spans = React.useMemo(() => rooms.flatMap(room => room.operations).filter(isTimed), [rooms]);
  const range = React.useMemo(
    () => courseRange([...spans, ...rooms.flatMap(room => room.working ?? [])], day),
    [rooms, spans, day.startMs, day.endMs],
  );
  // Zavřený sál bez výkonu nemá co kreslit; je vypsaný pod grafem.
  const shown = React.useMemo(() => rooms.filter(room => room.working || room.operations.some(isTimed)), [rooms]);
  const closed = rooms.filter(room => !shown.includes(room));

  const tracks = React.useMemo(() => range && shown.map((room, row) => {
    const operations = room.operations.filter(isTimed);
    return <div key={room.id} className={styles.track}>
      {operations.length === 0 && <span className={styles.off}>{tr('Bez výkonu')}</span>}
      {operations.map((operation, order) => {
        const place = coursePlace(operation, range);
        if (!place) return null;
        const px = place.width / 100 * width;
        const total = `${minutes((operation.segments ?? []).reduce((sum, segment) => sum + segment.value, 0))} min`;
        const title = [`${tr(operation.label)} · ${total}`, clock(operation.startMs)].find(text => px > textWidth(text, 11));
        return <button key={operation.id} type="button" className={styles.trip} aria-pressed={selectedId === operation.id}
          data-open={operation.dimmed || undefined} data-running={operation.running || undefined}
          aria-label={`${room.name}, ${tr(operation.label)}, ${total}`}
          style={{ left: `${place.left}%`, width: `${place.width}%`, '--c': operation.color, '--d': `${(row * 3 + order) * 45}ms` } as React.CSSProperties}
          onMouseEnter={() => setHovered({ room: row, operation })} onMouseLeave={() => setHovered(null)}
          onFocus={() => setHovered({ room: row, operation })} onBlur={() => setHovered(null)}
          onClick={() => onSelect(room.id, operation.id)}>
          {title && <span className={styles.title}>{title}</span>}
          <span className={styles.segments}>
            {(operation.segments ?? []).map((segment, part) => {
              // Fáze mají vlastní čas; mezera mezi nimi zůstane viditelná jako neobarvený úsek výkonu.
              const phase = segment.startMs === undefined ? null
                : coursePlace({ startMs: segment.startMs, endMs: segment.startMs + segment.value }, operation);
              if (!phase) return null;
              const look = pattern((segment.label ?? '').split(' · ')[0]);
              const text = [`${minutes(segment.value)} min`, `${minutes(segment.value)}′`].find(label => phase.width / 100 * px > textWidth(label, 10));
              return <i key={part} data-look={look} style={{ left: `${phase.left}%`, width: `${phase.width}%`, '--c': segment.color, color: look ? undefined : inkOn(segment.color) } as React.CSSProperties}>
                {text && <em>{text}</em>}
              </i>;
            })}
          </span>
        </button>;
      })}
    </div>;
  }), [shown, range, width, selectedId, onSelect]);

  if (!range || !tracks) return null;
  const at = (ms: number) => (ms - range.startMs) / (range.endMs - range.startMs) * 100;
  const nowInside = isCurrentDay && now > range.startMs && now < range.endMs;
  const place = hovered && coursePlace(hovered.operation, range);
  const centre = place ? place.left + place.width / 2 : 0;
  const hours = courseHours(range);

  return <figure className={styles.course} aria-label={tr('Průběh dne')}>
    <figcaption>
      <h3>{tr('Průběh dne')} <small>{tr('skutečné časy výkonů · fáze · pauzy · úklid')}</small></h3>
      <ul className={styles.legend}>
        {phases.map(phase => <li key={phase.key}><i aria-hidden="true" data-look={pattern(phase.label)} style={{ '--c': phase.color } as React.CSSProperties} />{tr(phase.label)}</li>)}
      </ul>
    </figcaption>
    <div className={styles.scroll} role="region" aria-label={tr('Průběh dne')} tabIndex={0}>
    <div className={styles.graph}>
    <div className={styles.axisRow}>
      <div className={styles.axis} aria-hidden="true">{hours.map(hour => <span key={hour} style={{ left: `${at(hour)}%` }}>{String(new Date(hour).getHours()).padStart(2, '0')}</span>)}</div>
      {DAY_COURSE_METRICS.map(({ key, label, unit }) => <div className={styles.metricHeading} key={key}>
        {tr(label)}<small>{tr(unit)}</small>
      </div>)}
    </div>
    <div className={styles.body}
      onMouseMove={event => {
        const box = plotRef.current?.getBoundingClientRect();
        const share = box && box.width > 0 ? (event.clientX - box.left) / box.width : -1;
        setPointer(share >= 0 && share <= 1 ? share : null);
      }}
      onMouseLeave={() => { setPointer(null); setHovered(null); }}>
      <div className={styles.plot} ref={plotRef} aria-hidden="true">
        {hours.map(hour => <i key={hour} className={styles.hour} style={{ left: `${at(hour)}%` }} />)}
      </div>
      {shown.map((room, row) => <div key={room.id} className={styles.row} data-alt={row % 2 === 1 || undefined} data-active={hovered?.room === row || undefined}>
        <div className={styles.head}>
          {/* Tečka místo opakované ikony: svítí jen u sálu, kde právě běží výkon. */}
          <span className={styles.mark} aria-hidden="true" data-live={(isCurrentDay && room.operations.some(operation => operation.running)) || undefined} />
          <span><b>{room.name}</b><small>{room.working ? `${clock(room.working.startMs)}–${clock(room.working.endMs)}` : tr('Zavřeno')}</small></span>
          {room.operations.some(isTimed) && <em title={tr('Výkony')}>{room.operations.filter(isTimed).length}</em>}
        </div>
        {tracks[row]}
        {DAY_COURSE_METRICS.map(({ key, label, unit }) => {
          const value = room.metrics?.[key]?.toLocaleString(getAppLocale());
          return <span key={key} className={styles.metric} data-missing={value === undefined || undefined}>
            <span className="sr-only">{tr(label)} </span>{value ?? '—'}{value !== undefined && <span className="sr-only"> {tr(unit)}</span>}
          </span>;
        })}
      </div>)}
      <div className={styles.overlay} aria-hidden="true">
        {pointer !== null && <span className={styles.pointer} style={{ left: `${pointer * 100}%` }}>
          <b style={{ transform: `translateX(-${pointer * 100}%)` }}>
            {clock(range.startMs + pointer * (range.endMs - range.startMs))}
            <small>{tr('Souběžné výkony')} {courseConcurrency(spans, range.startMs + pointer * (range.endMs - range.startMs))}</small>
          </b>
        </span>}
        {nowInside && <span className={styles.now} style={{ left: `${at(now)}%` }}><b>{clock(now)}</b></span>}
        {hovered && place && <div className={styles.card} data-above={hovered.room > shown.length / 2 || undefined}
          style={{ left: `${centre}%`, transform: `translateX(-${centre}%)`, '--row': hovered.room } as React.CSSProperties}>
          <strong>{shown[hovered.room]?.name}</strong>
          <span>{tr(hovered.operation.label)}{hovered.operation.note && ` · ${tr(hovered.operation.note)}`}</span>
          <ul>{sumPhases(hovered.operation.segments ?? []).map(phase => <li key={phase.label}>
            <i style={{ backgroundColor: phase.color }} />{tr(phase.label)}<b>{minutes(phase.ms)} min</b>
          </li>)}</ul>
        </div>}
      </div>
    </div>
    </div>
    </div>
    {closed.length > 0 && <p className={styles.idle}>{tr('Zavřené sály bez výkonu')}: {closed.map(room => room.name.trim()).join(' · ')}</p>}
  </figure>;
}
