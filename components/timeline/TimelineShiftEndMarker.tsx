import React from 'react';
import { getAppLocale } from '../../lib/i18n/language';
import { t } from '../../lib/i18n/translate';
import { timelinePercent, type TimelineVisibleRange } from '../../lib/timeline-visible-range';

function shiftEndTime(ms: number) {
  return new Date(ms).toLocaleTimeString(getAppLocale(), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}

export function describeTimelineShiftEnd(ms: number) {
  return t('Konec směny {0}', shiftEndTime(ms));
}

export function TimelineShiftEndMarker({ endMs, range }: { endMs: number | null; range: TimelineVisibleRange }) {
  if (endMs === null || endMs < range.startMs || endMs > range.endMs) return null;
  const left = timelinePercent(endMs, range);
  const time = shiftEndTime(endMs);
  const label = t('Konec směny {0}', time);

  return <span className="timeline-work-end" style={{ left: `${left}%` }}
    data-edge={left < 12 ? 'start' : left > 88 ? 'end' : undefined}>
    <span className="timeline-work-end-line" aria-hidden="true" />
    <time className="timeline-work-end-chip" dateTime={new Date(endMs).toISOString()} aria-label={label} title={label}>
      {time}
    </time>
  </span>;
}
