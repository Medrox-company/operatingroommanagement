'use client';
// i18n-presentation-enabled
import { tr } from '../../lib/i18n/translate';
import { getAppLocale, getAppLanguage } from '../../lib/i18n/language';
import { useAppLanguage } from '../../contexts/LanguageContext';

import React from 'react';
import { TimelineUtilizationCell } from './TimelineUtilizationCell';
import { TimelinePauseSegments } from './TimelinePauseSegments';
import { TimelineShiftEndMarker } from './TimelineShiftEndMarker';
import { timelineRoomShiftEnd } from '../../lib/timeline-visible-range';
import type { TimelinePauseInterval } from '../../lib/timeline-pauses';
import type { TimelineUtilization } from '../../lib/timeline-utilization';
import type { RoomDailyMetrics } from '../../lib/room-daily-metrics';
import type { OperatingRoom } from '../../types';
import type { WorkflowStatus } from '../../contexts/WorkflowStatusesContext';
import type { TimelineDayRecord, TimelineDayWindow } from '../../lib/timeline-day';
import { readableInk } from '../../lib/mobile-room-display';
import type { TimelineHoveredOp } from './TimelineRoomRow';
import { C, MIN_ROW_HEIGHT, ROOM_LABEL_WIDTH_CSS } from './constants';

interface Props {
  rooms: OperatingRoom[];
  pauseIntervalsByRoom?: ReadonlyMap<string, readonly TimelinePauseInterval[]>;
  utilizationRows?: (TimelineUtilization & { id: string; dailyMetrics?: RoomDailyMetrics })[];
  onStatistics?: (id: string) => void;
  records: Map<string, TimelineDayRecord[]>;
  window: TimelineDayWindow;
  statuses: WorkflowStatus[];
  density: 'auto' | 'compact' | 'comfort';
  rowHeight: number;
  future: boolean;
  loading: boolean;
  error?: Error;
  setHovered: React.Dispatch<React.SetStateAction<TimelineHoveredOp | null>>;
  onCompleted: (room: OperatingRoom, cycle: NonNullable<OperatingRoom['completedOperations']>[number]) => void;
}
const time = (value: string) => new Date(value).toLocaleTimeString(getAppLocale(), { hour: '2-digit', minute: '2-digit' });

export function TimelineDatedRows({ pauseIntervalsByRoom, utilizationRows = [], onStatistics, rooms, records, window, statuses, density, rowHeight, future, loading, error, setHovered, onCompleted }: Props) {
  useAppLanguage();
  return <>
    {tr((loading || error) && <div className="timeline-day-loading" role="status">{tr(error ? 'Data vybraného dne nejsou dostupná.' : 'Načítání vybraného dne…')}</div>)}
    {!loading && !error && rooms.map((room, index) => {
      const items = records.get(room.id) ?? [];
      return <div key={room.id} className={`timeline-room-row timeline-dated-row relative flex items-stretch overflow-hidden ${index % 2 ? 'timeline-room-row-alt' : ''}`}
        style={density === 'auto' ? { flex: '1 1 0%', minHeight: MIN_ROW_HEIGHT } : { height: rowHeight, flex: '0 0 auto' }}>
        <div className="timeline-room-label shrink-0 flex items-center gap-3 pl-4 pr-3 sticky left-0 z-20" style={{ width: ROOM_LABEL_WIDTH_CSS, minWidth: ROOM_LABEL_WIDTH_CSS }}>
          <div className="timeline-room-copy min-w-0"><p className="room-name-nobreak">{room.name}</p><p className="timeline-room-department">{tr(room.department)}</p></div>
        </div>
        <div className="timeline-room-track flex-1 relative min-w-0">
          {tr(items.length === 0 && <span className="timeline-day-empty">{tr(future ? 'Bez uloženého plánu' : 'Bez zaznamenaného průběhu')}</span>)}
          {items.map(record => {
            const isContinuing = !future && Date.parse(record.startedAt) < window.startMs;
            const start = Math.max(Date.parse(record.startedAt), window.startMs), end = Math.min(Date.parse(record.observedUntil), window.endMs);
            const phases = [...record.statusHistory].filter(phase => Number.isFinite(Date.parse(phase.startedAt))).sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
            const segments = phases.map((phase, i) => {
              const a = Math.max(start, Date.parse(phase.startedAt));
              const b = Math.min(end, phases[i + 1] ? Date.parse(phases[i + 1].startedAt) : end);
              if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return null;
              const status = statuses[phase.stepIndex];
              return { left: (a - start) / (end - start) * 100, width: (b - a) / (end - start) * 100,
                color: status?.accent_color || status?.color || phase.color || C.slate, name: phase.stepName || status?.name || 'Zaznamenaná fáze' };
            }).filter(segment => segment !== null);
            // Keep the range over a single phase so its foreground has a predictable contrast.
            const labelSegment = segments.reduce<(typeof segments)[number] | undefined>(
              (widest, segment) => !widest || segment.width > widest.width ? segment : widest, undefined,
            );
            const timeOnly = Boolean(record.cycle && !isContinuing);
            const accent = future ? C.blue : segments.at(-1)?.color || C.slate;
            const label = future ? 'Plánovaný výkon' : record.cycle ? 'Dokončený cyklus' : 'Zaznamenaná část cyklu';
            const duration = Math.round((end - start) / 60_000);
            const description = `${room.name} · ${label} · ${time(record.startedAt)}–${time(record.observedUntil)}${!record.startKnown ? ' · začátek cyklu není doložen' : ''}${!record.endedAt && !future ? ' · ukončení cyklu není doloženo' : ''}`;
            const hover = (x: number, y: number) => setHovered({ room, x, y, ...(record.cycle ? { completed: record.cycle } : {
              preview: { eyebrow: future ? 'Uložený plán' : 'Historický záznam', phase: label, accent, metrics: [
                { label: future ? 'Začátek plánu' : 'Začátek cyklu', value: record.startKnown ? time(record.startedAt) : 'Nedoložen' },
                { label: future ? 'Konec plánu' : record.endedAt ? 'Konec cyklu' : 'Záznam do', value: time(record.observedUntil) },
                { label: future ? 'Délka v okně' : 'Záznam v okně', value: `${duration} min` },
              ] },
            }) });
            const content = <>
              {tr(segments.map((segment, i) => <span key={i} className="timeline-dated-segment" title={tr(segment.name)} style={{
                left: `${segment.left}%`, width: `${segment.width}%`, '--phase': segment.color,
                background: record.cycle ? `color-mix(in srgb, ${segment.color} 38%, transparent)` : `${segment.color}99`,
                borderTop: record.cycle ? `2px solid color-mix(in srgb, ${segment.color} 45%, transparent)` : `2px solid ${segment.color}`,
              } as React.CSSProperties} />))}
              <span className="timeline-dated-block__label-lane" aria-hidden="true" style={labelSegment ? {
                left: `${labelSegment.left}%`,
                width: `${labelSegment.width}%`,
                '--dated-label-light': readableInk(labelSegment.color),
                '--dated-label-dark': readableInk(labelSegment.color, record.cycle ? .38 : .6, '#182448'),
              } as React.CSSProperties : undefined}>
                {timeOnly ? <span className="timeline-dated-block__time">{time(record.startedAt)}–{time(record.observedUntil)}</span>
                  : <span className="timeline-dated-block__label">{tr(isContinuing ? 'Pokračující výkon' : future ? 'Plán' : 'Záznam')}{tr(!isContinuing && record.width > 12 && <small>{tr(time(record.startedAt))}–{tr(time(record.observedUntil))}</small>)}</span>}
              </span>
            </>;
            const props = {
              className: `timeline-operation-block timeline-operation-completed timeline-dated-block ${future ? 'timeline-dated-block--plan' : ''}`,
              style: { left: `${record.left}%`, width: `${record.width}%`, '--dated-accent': accent,
                background: record.cycle && !segments.length
                  ? 'rgba(179,202,238,0.12)'
                  : undefined,
              } as React.CSSProperties,
              'aria-label': description,
              onMouseEnter: (event: React.MouseEvent<HTMLElement>) => hover(event.clientX, event.clientY),
              onMouseMove: (event: React.MouseEvent<HTMLElement>) => hover(event.clientX, event.clientY), onMouseLeave: () => setHovered(null),
              onFocus: (event: React.FocusEvent<HTMLElement>) => { const rect = event.currentTarget.getBoundingClientRect(); hover(rect.left, rect.bottom); },
              onBlur: () => setHovered(null),
            };
            return record.cycle
              ? <button key={record.id} type="button" {...props} onClick={() => { setHovered(null); onCompleted({ ...room,
                isEmergency: false, isLocked: false, isEnhancedHygiene: false, isPaused: false, pausedAt: null,
                patientCalledAt: null, patientArrivedAt: null, currentProcedure: undefined, staff: undefined,
                noticeMessage: null, noticeAt: null, noticeSender: null,
              }, record.cycle!); }}>{tr(content)}</button>
              : <div key={record.id} {...props} role="img" tabIndex={0}>{tr(content)}</div>;
          })}
          {!future && <TimelinePauseSegments intervals={pauseIntervalsByRoom?.get(room.id) ?? []}
            windowStartMs={window.startMs} windowEndMs={window.endMs} roomName={room.name} />}
          <TimelineShiftEndMarker endMs={timelineRoomShiftEnd(room, window.startMs)} range={window} />
        </div>
        <TimelineUtilizationCell roomName={room.name} dailyMetrics={utilizationRows.find(row => row.id === room.id)?.dailyMetrics} future={future}
          onOpen={!future && onStatistics ? () => { setHovered(null); onStatistics(room.id); } : undefined} />
      </div>;
    })}
  </>;
}
