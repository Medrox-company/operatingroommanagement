'use client';
// i18n-presentation-enabled
import { tr } from '../../lib/i18n/translate';
import { getAppLocale, getAppLanguage } from '../../lib/i18n/language';
import { useAppLanguage } from '../../contexts/LanguageContext';


import React, { useLayoutEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import type { WorkflowStatus } from '../../contexts/WorkflowStatusesContext';
import type { TimelineHoveredOp } from './TimelineRoomRow';
import { C } from './constants';

interface Props {
  hovered: TimelineHoveredOp;
  activeStatuses: WorkflowStatus[];
  statusByOrderIndex: Record<number, WorkflowStatus>;
  remainingTime: string;
}

export function timelineTooltipPosition(x: number, y: number, width: number, height: number, viewportWidth: number, viewportHeight: number) {
  const margin = 12;
  const left = Math.max(margin, Math.min(x + 16, viewportWidth - width - margin));
  const below = y + 16;
  const preferredTop = below + height <= viewportHeight - margin ? below : y - height - 16;
  return { left, top: Math.max(margin, Math.min(preferredTop, viewportHeight - height - margin)) };
}

const formatTime = (value: string | undefined) => {
  const ms = value ? new Date(value).getTime() : NaN;
  return Number.isFinite(ms) ? new Date(ms).toLocaleTimeString(getAppLocale(), { hour: '2-digit', minute: '2-digit' }) : '—';
};

export function TimelineOperationTooltip({ hovered, activeStatuses, statusByOrderIndex, remainingTime }: Props) {
  useAppLanguage();
  const panelRef = useRef<HTMLDivElement>(null);
  const room = hovered.room;
  const completed = hovered.completed;
  const stepIndex = Math.max(0, Math.min(room.currentStepIndex, activeStatuses.length - 1));
  const step = activeStatuses[stepIndex] || statusByOrderIndex[room.currentStepIndex];
  const accent = hovered.preview?.accent || (completed ? C.slate : room.isPaused ? '#22D3EE' : step?.accent_color || step?.color || C.cyan);
  const phase = hovered.preview?.phase || (completed ? 'Dokončený cyklus' : room.isPaused ? 'Pauza' : step?.title || step?.name || 'Probíhá');
  const overdue = !completed && !room.isPaused && remainingTime.startsWith('-');
  const durationMs = completed ? new Date(completed.endedAt).getTime() - new Date(completed.startedAt).getTime() : NaN;
  const minutes = Number.isFinite(durationMs) && durationMs >= 0 ? Math.round(durationMs / 60000) : null;
  const duration = minutes === null ? '—' : minutes >= 60 ? `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m` : `${minutes} min`;
  const metrics = hovered.preview?.metrics || (completed ? [
    { label: 'Začátek', value: formatTime(completed.startedAt) },
    { label: 'Konec', value: formatTime(completed.endedAt) },
    { label: 'Trvání', value: duration },
  ] : [
    { label: 'Začátek', value: room.operationStartedAt ? formatTime(room.operationStartedAt) : room.currentProcedure?.startTime || '—' },
    { label: 'Odhad konce', value: formatTime(room.estimatedEndTime) },
    { label: overdue ? 'Přesah' : 'Zbývá', value: room.isPaused ? '—' : remainingTime.replace(/^[+-]/, '') || '—', overdue },
  ]);

  // Measure this small panel only; stay inside the viewport even near its bottom.
  useLayoutEffect(() => {
    const node = panelRef.current;
    if (!node) return;
    const position = () => {
      const rect = node.getBoundingClientRect();
      const point = timelineTooltipPosition(hovered.x, hovered.y, rect.width, rect.height, window.innerWidth, window.innerHeight);
      node.style.left = `${point.left}px`;
      node.style.top = `${point.top}px`;
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(node);
    window.addEventListener('resize', position);
    return () => { observer.disconnect(); window.removeEventListener('resize', position); };
  }, [hovered.x, hovered.y]);

  return (
    <motion.div ref={panelRef} role="tooltip" className="timeline-hover-card"
      style={{ '--timeline-hover-accent': accent } as React.CSSProperties}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: .1 }}>
      <div className="timeline-hover-card__header">
        <p className="timeline-hover-card__eyebrow">{tr(hovered.preview?.eyebrow || (completed ? 'Dokončený výkon' : 'Probíhající výkon'))}</p>
        <h3>{room.name}</h3>
        {tr(room.department && <p className="timeline-hover-card__department">{tr(room.department)}</p>)}
      </div>
      {!completed && !hovered.preview && room.currentProcedure?.name && <p className="timeline-hover-card__procedure">{room.currentProcedure.name}</p>}
      <div className="timeline-hover-card__phase">
        <span className="timeline-hover-card__dot" aria-hidden="true" />
        <span>{tr(phase)}</span>
        {tr(completed && !!completed.statusHistory?.length && <span className="timeline-hover-card__phase-count">{tr(completed.statusHistory.length)} {tr(completed.statusHistory.length < 5 ? 'fáze' : 'fází')}</span>)}
      </div>
      <dl className="timeline-hover-card__metrics">
        {tr(metrics.map(metric => <div key={metric.label} data-overdue={'overdue' in metric && metric.overdue || undefined}>
          <dt>{tr(metric.label)}</dt><dd>{tr(metric.value)}</dd>
        </div>))}
      </dl>
    </motion.div>
  );
}
