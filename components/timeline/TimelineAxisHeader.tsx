'use client';
// i18n-presentation-enabled
import { tr } from '../../lib/i18n/translate';
import { useAppLanguage } from '../../contexts/LanguageContext';


import React from 'react';
import LiveClock from '../LiveClock';
import { C, ROOM_LABEL_WIDTH_CSS, TIMELINE_START_HOUR } from './constants';
import { hourLabelCompact } from './utils';
import type { StatusFilter } from './row-types';

export interface TimelineAxisHeaderProps {
  zoom: number;
  TIME_MARKERS: number[];
  TIMELINE_HOURS: number;
  axisWidth: number;
  nowMs?: number;
  statusFilter: StatusFilter;
  setStatusFilter: React.Dispatch<React.SetStateAction<StatusFilter>>;
  timelineRef: React.RefObject<HTMLDivElement | null>;
  windowStartMs?: number;
  datedMode?: 'recorded' | 'planned';
  dayLabel?: string;
  isFullscreen?: boolean;
}

/**
 * Hodinová osa nad rozvrhem, včetně filtru sálů v levém sloupci.
 *
 * Vyjmuto z TimelineModule bez změny značkování; komponenta nemá vlastní stav,
 * takže se překresluje stejně často jako dřív.
 */
export function TimelineAxisHeader({
  zoom,
  TIME_MARKERS,
  TIMELINE_HOURS,
  axisWidth,
  nowMs,
  statusFilter,
  setStatusFilter,
  timelineRef,
  windowStartMs,
  datedMode,
  dayLabel,
  isFullscreen,
}: TimelineAxisHeaderProps) {
  useAppLanguage();
  const cellPx = axisWidth > 0 ? (axisWidth * zoom) / TIMELINE_HOURS : 999;
  const labelStep = Math.max(1, Math.ceil(34 / cellPx));
  const labelFont = cellPx >= 34 ? 13 : cellPx >= 26 ? 12 : 10;
  const nowOffsetHours = nowMs === undefined || windowStartMs === undefined
    ? NaN : (nowMs - windowStartMs) / 3600_000;
  let previousLabelRight = -Infinity;
  return (
  <div
    className="timeline-axis-header flex flex-shrink-0 relative overflow-hidden"
  >
    {/* Jemná cyan hrana jako na časové liště modulu Tok pacienta. */}
    <div className="absolute top-0 left-12 right-12 h-px" style={{ background: 'linear-gradient(90deg, transparent, rgba(54,217,236,0.42), transparent)' }} />
    
    {/* Room label header — filtr stavu přes celou šířku sloupce */}
    <div 
      className="timeline-room-rail-header flex-shrink-0 flex items-center px-4 py-1.5"
      style={{ 
        width: ROOM_LABEL_WIDTH_CSS,
        minWidth: ROOM_LABEL_WIDTH_CSS,
      }}
    >
      {tr(isFullscreen ? <div className="timeline-tv-datetime">
        <span className="timeline-tv-date">{tr(dayLabel)}{tr(datedMode ? ` · ${datedMode === 'planned' ? 'Plán' : 'Záznam'}` : '')}</span>
        <div className="timeline-tv-clock"><LiveClock appearance="tv" /></div>
      </div> : dayLabel && <span className="timeline-tv-day-label">{tr(dayLabel)}{tr(datedMode ? ` · ${datedMode === 'planned' ? 'Plán' : 'Záznam'}` : '')}</span>)}
      <div className="timeline-room-filters-container flex w-full items-center">
        <div
          role="group"
          aria-label={tr("Filtrovat sály")}
          className="timeline-field-soft timeline-room-filters flex h-9 w-full items-center rounded-lg p-0.5"
        >
          {tr(([
            { key: 'all', label: 'Vše', description: 'Všechny sály' },
            { key: 'active', label: 'Aktivní', description: 'Aktivní sály' },
            { key: 'free', label: 'Volné', description: 'Volné sály' },
            { key: 'attention', label: 'Pozor', description: 'Sály vyžadující pozornost' },
          ] as const).filter(({ key }) => datedMode || key !== 'attention') // Živý den filtr „Pozor" nemá (27. 11. 2026); záznam a plán si „Neúplné"/„Kolize" ponechávají.
            .map(({ key, label: liveLabel, description: liveDescription }) => {
            const labels = datedMode ? {
              all: ['Vše', 'Všechny sály'], active: datedMode === 'planned' ? ['Plán', 'Sály s uloženým plánem'] : ['Záznam', 'Sály se záznamem'],
              free: datedMode === 'planned' ? ['Bez plánu', 'Sály bez uloženého plánu'] : ['Bez záznamu', 'Sály bez záznamu'],
              attention: datedMode === 'planned' ? ['Kolize', 'Sály s kolizí plánů'] : ['Neúplné', 'Sály s neúplným záznamem'],
            } : null;
            const [label, description] = labels?.[key] ?? [liveLabel, liveDescription];
            const active = statusFilter === key;
            return (
              <button
                key={key}
                onClick={() => setStatusFilter(key)}
                type="button"
                aria-label={tr(description)}
                aria-pressed={active}
                title={tr(description)}
                className="timeline-room-filter h-8 min-w-0 flex-1 rounded-md px-1 text-[10px] font-semibold transition-colors"
                style={active ? {
                  background: `${key === 'attention' ? C.orange : C.cyan}20`,
                  color: key === 'attention' ? C.orange : C.cyan,
                  boxShadow: `inset 0 0 0 1px ${key === 'attention' ? C.orange : C.cyan}40`,
                } : { color: 'rgba(255,255,255,0.45)' }}
              >
                {tr(label)}
              </button>
            );
          }))}
        </div>
      </div>
    </div>
    
    {/* Time markers - Premium style with elegant grid.
        Na úzké ose (tablet na výšku) by se popisky slily do „101112",
        proto se podle šířky buňky zmenší písmo a vypisuje se jen
        každá druhá / třetí hodina. */}
    <div className="flex-1 min-w-0 overflow-hidden" ref={timelineRef}>
      <div className="timeline-axis-track flex items-center h-[58px] relative" style={{ width: `${zoom * 100}%`, transition: 'width 0.25s ease' }}>
        {/* Pásy RÁNO/DEN/VEČER/NOC odstraněny — jednotný vzhled celé osy */}
        {tr(TIME_MARKERS.map((hour, i) => {
          const isLast = i === TIME_MARKERS.length - 1;
          const widthPct = (isLast ? 0 : TIME_MARKERS[i + 1] - hour) * 100 / TIMELINE_HOURS;
          const leftPct = hour * 100 / TIMELINE_HOURS;
          const actualHour = windowStartMs === undefined ? TIMELINE_START_HOUR + hour : new Date(windowStartMs + hour * 3600_000).getHours();
          const displayHour = actualHour % 24;
          const isNextDay = windowStartMs === undefined ? actualHour >= 24 : new Date(windowStartMs + hour * 3600_000).getDate() !== new Date(windowStartMs).getDate();
          const isCurrentHour = !isLast && nowOffsetHours >= hour && nowOffsetHours < TIME_MARKERS[i + 1];
          const isMajorHour = displayHour % 3 === 0; // Every 3 hours is major

          /* Kolik pixelů připadá na hodinu → podle toho krok popisků
             a velikost písma. Aktuální hodina se vypíše vždy. */
          const markerDate = windowStartMs === undefined ? null : new Date(windowStartMs + hour * 3600_000);
          const markerLabel = markerDate ? `${displayHour}${markerDate.getMinutes() ? ':' + String(markerDate.getMinutes()).padStart(2, '0') : ''}` : hourLabelCompact(hour);
          // A fractional first tick needs more room than a one-digit hour.
          const labelWidth = markerLabel.length * labelFont * 0.62 + 8;
          const labelLeft = hour * cellPx + (i === 0 ? 4 : -labelWidth / 2);
          const showLabel = !isLast && (i === 0 || isCurrentHour || displayHour % labelStep === 0)
            && labelLeft >= previousLabelRight + 8;
          if (showLabel) previousLabelRight = labelLeft + labelWidth;

          return (
            <div
              key={`h-${hour}-${i}`}
              className="absolute top-0 h-full flex items-center justify-center pt-3"
              aria-current={isCurrentHour ? 'time' : undefined}
              style={{
                left: `${leftPct}%`,
                width: isLast ? 0 : `${widthPct}%`,
                // Plocha zůstává bez výplně; aktuální čas vyznačuje svislá linka.
                background: 'transparent',
              }}
            >
              {/* Svislá hodinová značka */}
              <div
                className="absolute left-0 top-0 bottom-0 w-px"
                style={{
                  background: isMajorHour
                    ? 'rgba(148,180,196,0.13)'
                    : 'rgba(148,180,196,0.05)',
                }}
              />
              {tr(!isLast && (
                <span
                  className="absolute top-0 left-0 w-px"
                  style={{
                    height: isMajorHour ? 8 : 5,
                  background: isCurrentHour ? C.now : isMajorHour ? 'rgba(255,255,255,0.38)' : 'rgba(255,255,255,0.16)',
                  }}
                />
              ))}
              {tr(!isLast && showLabel && (
                <div className={`absolute flex flex-col items-center gap-0.5 ${i === 0 ? 'left-1' : 'left-0 -translate-x-1/2'}`}>
                  <span
                    className={`timeline-hour-label rounded-lg px-1 py-0.5 font-mono tabular-nums leading-none transition-colors ${
                      isCurrentHour ? 'font-semibold text-cyan-100 bg-cyan-300/10' : isMajorHour ? 'font-semibold text-white/75' : 'font-medium text-white/40'
                    }`}
                    data-current={isCurrentHour}
                    data-major={isMajorHour}
                    style={{ fontSize: labelFont }}
                  >
                    {tr(markerLabel)}
                  </span>
                  {tr(isNextDay && displayHour === 0 && cellPx >= 34 && (
                    <span className="text-[7px] font-bold uppercase tracking-[0.16em] text-white/28">{tr("další den")}</span>
                  ))}
                </div>
              ))}
            </div>
          );
        }))}
      </div>
    </div>
    <div className="timeline-utilization-rail">
      <div className="timeline-utilization-heading" title={tr("Efektivita: podíl cyklů v uplynulé pracovní době")}>
        <span className="timeline-utilization-heading-copy"><span>{tr("Efektivita")}</span><span className="timeline-utilization-unit">%</span></span>
      </div>
      <div className="timeline-utilization-heading" title={tr("Minuty uplynulé pracovní doby bez aktivního statusu")}>
        <span>{tr("Prostoje")}</span><span className="timeline-utilization-unit">{tr("min.")}</span>
      </div>
    </div>
  </div>
  );
}
