
// i18n-presentation-enabled
import { tr } from '../../lib/i18n/translate';
import { getAppLocale, getAppLanguage } from '../../lib/i18n/language';
import { useAppLanguage } from '../../contexts/LanguageContext';
import React from 'react';
import type { TimelinePauseInterval } from '../../lib/timeline-pauses';

interface Props {
  intervals: readonly TimelinePauseInterval[];
  windowStartMs: number;
  windowEndMs: number;
  roomName: string;
  live?: boolean;
}
const time = (ms: number) => new Date(ms).toLocaleTimeString(getAppLocale(), { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Prague' });

/** A room-wide measured layer keeps pauses visible across phase changes and
 * cycle completion, while leaving the clinical blocks and their actions intact.
 */
export function TimelinePauseSegments({ intervals, windowStartMs, windowEndMs, roomName, live }: Props) {
  useAppLanguage();
  const span = windowEndMs - windowStartMs;
  if (!Number.isFinite(span) || span <= 0) return null;
  return <>{tr(intervals.map(interval => {
    const start = Math.max(interval.startMs, windowStartMs), end = Math.min(interval.endMs, windowEndMs);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
    const minutes = Math.floor((interval.endMs - interval.startMs) / 60_000);
    const finish = interval.ongoing ? live ? 'nyní' : `${time(interval.endMs)} (konec nezaznamenán)` : time(interval.endMs);
    const description = `${roomName} · Pauza · ${time(interval.startMs)}–${finish} · ${minutes} min`;
    return <div key={interval.startMs} className="timeline-operation-block timeline-pause-block" role="img"
      aria-label={tr(description)} title={tr(description)} data-pause-ongoing={interval.ongoing}
      style={{ left: `${(start - windowStartMs) / span * 100}%`, width: `${(end - start) / span * 100}%` }}>
      <span className="timeline-pause-label" aria-hidden="true">Ⅱ<span>{tr("Pauza")}</span></span>
    </div>;
  }))}</>;
}
