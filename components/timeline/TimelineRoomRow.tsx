'use client';
// i18n-presentation-enabled
import { t, tr } from '../../lib/i18n/translate';
import { getAppLocale, getAppLanguage } from '../../lib/i18n/language';
import { useAppLanguage } from '../../contexts/LanguageContext';


import React from 'react';
import { TimelineUtilizationCell } from './TimelineUtilizationCell';
import { TimelinePauseSegments } from './TimelinePauseSegments';
import { timelinePauseIntervals, type TimelinePauseInterval } from '../../lib/timeline-pauses';
import type { TimelineUtilization } from '../../lib/timeline-utilization';
import type { RoomDailyMetrics } from '../../lib/room-daily-metrics';
import { motion } from 'framer-motion';
import type { OperatingRoom } from '../../types';
import { Lock, AlertTriangle, Pause, Phone, BedDouble, Biohazard } from 'lucide-react';
import { C, TIMELINE_START_HOUR, ROOM_LABEL_WIDTH_CSS, MIN_ROW_HEIGHT } from './constants';
import { isOperationInWindow, exceedsT24Hours, getOperationPosition as getOperationPositionRaw } from './utils';
import { liveTimelineCycle, timelineRoomShiftEnd } from '../../lib/timeline-visible-range';
import { TimelineShiftEndMarker } from './TimelineShiftEndMarker';
import type { WorkflowStatus } from '../../contexts/WorkflowStatusesContext';
import type { CurrentRoomSpecialty } from '../../lib/room-specialty';
import { describeTimelineOperationalWarning, type TimelineOperationalWarning } from '../../lib/timeline-operational-warnings';
import { calculateUnusedOperatingMinutes } from '../../lib/timeline-unused-minutes';
import { TimelineRoomSpecialtyStrip } from '../RoomSpecialtyBadge';
import { findAcuteCycleLink, type AcuteCycleLink } from '../../lib/acute-cycle-links';
import { CompletedAcuteCycleLabel, completedAcuteCycleDescription } from './CompletedAcuteCycleLabel';
/** Najetí myší na výkon — sdílený tvar mezi řádkem a bublinou v rodiči. */
export interface TimelineHoveredOp {
  room: OperatingRoom;
  x: number;
  y: number;
  preview?: { eyebrow: string; phase: string; accent: string; metrics: Array<{ label: string; value: string }> };
  /** Pokud je vyplněno, jde o najetí na již DOKONČENOU operaci (jinak živý výkon). */
  completed?: {
    startedAt: string;
    endedAt: string;
    statusHistory?: Array<{ stepIndex: number; startedAt: string; stepName?: string; color?: string }>;
  };
}

export interface TimelineRoomRowProps {
  room: OperatingRoom;
  pauseIntervals?: readonly TimelinePauseInterval[];
  acuteCycleLinks?: readonly AcuteCycleLink[];
  warnings: readonly TimelineOperationalWarning[];
  roomIndex: number;
  currentTime: Date;
  dayWindowStartMs: number;
  TIMELINE_HOURS: number;
  rowHeight: number;
  density: 'auto' | 'compact' | 'comfort';
  showSummary: boolean;
  activeStatuses: WorkflowStatus[];
  statusByOrderIndex: Record<number, WorkflowStatus>;
  currentSpecialties: Map<string, CurrentRoomSpecialty[]>;
  /** Z celého objektu využití potřebuje řádek jen svoji vlastní míru vytížení. */
  roomUtilization: { rows: Array<TimelineUtilization & { id: string; operations: number; dailyMetrics?: RoomDailyMetrics }> };
  getTimePercentForTimeline: (date: Date, referenceStart: Date) => number;
  getOperationPosition: (startDate: Date, endDate: Date, currentTime: Date) => ReturnType<typeof getOperationPositionRaw>;
  getRemainingTime: (room: OperatingRoom) => string;
  utilColor: (pct: number) => string;
  openLiveRoom: (roomOrId: OperatingRoom | string) => void;
  openCompletedCycle: (room: OperatingRoom, cycle: NonNullable<OperatingRoom['completedOperations']>[number]) => void;
  setStatsRoomId: React.Dispatch<React.SetStateAction<string | null>>;
  setHoveredOp: React.Dispatch<React.SetStateAction<TimelineHoveredOp | null>>;
}

/**
 * Jeden řádek rozvrhu — jeden sál.
 *
 * Vyjmuto z TimelineModule beze změny značkování i chování: komponenta nemá
 * vlastní stav ani hooky, takže se překresluje přesně tak často jako dřív,
 * když byla tělem callbacku v .map().
 */
export function TimelineRoomRow({
  room,
  pauseIntervals,
  acuteCycleLinks = [],
  warnings,
  roomIndex,
  currentTime,
  dayWindowStartMs,
  TIMELINE_HOURS,
  rowHeight,
  density,
  showSummary,
  activeStatuses,
  statusByOrderIndex,
  currentSpecialties,
  roomUtilization,
  getTimePercentForTimeline,
  getOperationPosition,
  getRemainingTime,
  utilColor,
  openLiveRoom,
  openCompletedCycle,
  setStatsRoomId,
  setHoveredOp,
}: TimelineRoomRowProps) {
  useAppLanguage();
  const currentSpecialty = currentSpecialties.get(room.id);
  // Get current workflow step info from database context
  const totalSteps = activeStatuses.length > 0 ? activeStatuses.length : 1;
  const stepIndex = Math.min(room.currentStepIndex, totalSteps - 1);
  const isActive = stepIndex > 0; // index 0 = "Sál připraven"
  const isFree = stepIndex === 0;
  const timeUntilEstimate = getRemainingTime(room);
  const remainingTime = timeUntilEstimate.startsWith('-') ? '' : timeUntilEstimate;
  const pausedAtMs = room.pausedAt ? new Date(room.pausedAt).getTime() : NaN;
  const pausedForMinutes = room.isPaused && Number.isFinite(pausedAtMs)
    ? Math.max(0, Math.round((currentTime.getTime() - pausedAtMs) / 60_000))
    : null;
  const visibleWarnings = warnings.filter(warning => warning.type === 'schedule_collision');
  const warningSummary = visibleWarnings.map(describeTimelineOperationalWarning).join('; ');
  const unusedMinutes = calculateUnusedOperatingMinutes(room, currentTime);
  const unusedDescription = unusedMinutes === null
    ? 'Nevyužité minuty nelze určit: pro dnešek není nastavena platná pracovní doba sálu.'
    : `${unusedMinutes} nevyužitých minut v dosud uplynulé nastavené pracovní době sálu, po zohlednění přestávky. Zahrnuje čas bez zaznamenaného operačního cyklu.`;
  const teamRoles = [
    { role: 'doctor', label: 'ARO lékař', assigned: Boolean(room.staff?.doctor?.name?.trim()) },
    { role: 'nurse', label: 'ARO sestra', assigned: Boolean(room.staff?.nurse?.name?.trim()) },
  ] as const;
  const teamSummary = teamRoles.map(({ label, assigned }) => `${label}: ${assigned ? 'vyplněno' : 'nevyplněno'}`).join('; ');
  const teamDots = (
    <span className="flex flex-shrink-0 flex-col items-center justify-center gap-[6px] px-[3px]"
      title={tr(teamSummary)} aria-hidden="true">
      {tr(teamRoles.map(({ role, assigned }) => (
        <span key={role} data-team-role={role} data-team-assigned={assigned}
          className="block h-[7px] w-[7px] rounded-full"
          style={{ backgroundColor: assigned ? C.green : C.red }} />
      )))}
    </span>
  );
  
  // Get status from database context.
  // FIX: room.currentStepIndex je pozice v POLI activeStatuses (0-based), NIKOLI
  // db `order_index`. Lookup přes statusByOrderIndex selhával, pokud měla DB
  // jiné číslování (1-based nebo s mezerami) — text statusu se pak nezobrazil.
  // Sjednoceno s logikou v RoomCard.tsx (přímá indexace pole).
  const safeStepIndex = Math.max(0, Math.min(room.currentStepIndex, activeStatuses.length - 1));
  const currentStep = activeStatuses[safeStepIndex] || statusByOrderIndex[room.currentStepIndex] || null;
  // If paused, override color to pause color (cyan)
  const PAUSE_COLOR = '#22D3EE';
  const stepColor = room.isPaused 
    ? PAUSE_COLOR 
    : (currentStep?.accent_color || currentStep?.color || '#6B7280');
  const stepName = room.isPaused
      ? 'Pauza' 
      : (currentStep?.title || currentStep?.name || 'Status');
  const roomNotice = room.isEmergency
    ? { state: 'emergency', label: 'Stav nouze', color: C.red, textColor: '#FDA4AF' }
    : room.isLocked
      ? { state: 'locked', label: 'Sál uzavřen', color: C.orange, textColor: '#FDBA74' }
      : null;
  const availabilityStatus = room.isEmergency
    ? { label: 'Stav nouze', color: C.red }
    : room.isLocked
      ? { label: 'Sál uzavřen', color: C.orange }
      : room.isPaused
        ? { label: 'Pauza', color: C.cyan }
        : isFree
          ? { label: stepName, color: C.green }
          : { label: 'Sál v provozu', color: C.blue };
  // Nouze má přednost v živé ose; skutečný průběh zůstává dostupný v detailu.
  const roomStatusLine = (
    <p className="timeline-room-status-line items-center gap-1.5 text-[10px] font-semibold leading-[12px]"
      data-room-notice={roomNotice?.state}
      style={{ color: roomNotice?.textColor || (isFree ? C.textHi : availabilityStatus.color) }} aria-hidden="true">
      {tr(room.isEmergency && <AlertTriangle className="h-3 w-3 flex-shrink-0" strokeWidth={1.8} />)}
      {tr(!roomNotice && <span className="h-1.5 w-1.5 flex-shrink-0 rounded-full" style={{ background: availabilityStatus.color }} />)}
      <span className="shrink-0">{tr(availabilityStatus.label)}</span>
      {tr(roomNotice && room.department && <span className="timeline-room-status-department min-w-0 truncate">· {tr(room.department)}</span>)}
    </p>
  );

  // Calculate operation bar position
  // Use currentProcedure if available, otherwise use phaseStartedAt or current time as fallback
  let boxLeftPct = 0;
  let boxWidthPct = 0;
  let progressPct = 0;
  let projection: { left: number; width: number } | null = null;
  let startDate: Date = new Date();
  let endDate: Date = new Date();
  // Prostoj (turnover) před aktuálním výkonem a pauza — pro živý řádek
  let gapLeftPct = 0, gapWidthPct = 0, gapMins = 0;

  // Show status bar if active - use operationStartedAt (arrival to OR) as the fixed start point
  const shouldShowBar = isActive; // Always show for active rooms

  if (isActive) {
    const cycle = liveTimelineCycle(room, currentTime.getTime())!;
    startDate = new Date(cycle.startMs);
    endDate = new Date(cycle.endMs);

    // Calculate window start: 7:00 today (or yesterday if before 7:00)
    const activeWindowStart = new Date(currentTime);
    activeWindowStart.setHours(TIMELINE_START_HOUR, 0, 0, 0);
    if (currentTime.getHours() < TIMELINE_START_HOUR) {
      activeWindowStart.setDate(activeWindowStart.getDate() - 1);
    }

    // Use date-aware percent calculation
    const rawLeftPct = getTimePercentForTimeline(startDate, activeWindowStart);
    // If operation started before window (continuing), clamp to 0
    boxLeftPct = Math.max(0, rawLeftPct);

    // Prostoj před aktuálním výkonem: od konce předchozí operace do
    // začátku té současné (kolik minut sál stál).
    const gapWindowStart = new Date(currentTime);
    gapWindowStart.setHours(TIMELINE_START_HOUR, 0, 0, 0);
    if (currentTime.getHours() < TIMELINE_START_HOUR) gapWindowStart.setDate(gapWindowStart.getDate() - 1);
    const prevEnd = (room.completedOperations || [])
      .map((op) => new Date(op.endedAt).getTime())
      // Prostoje zobrazujeme jen mezi výkony ve stejném provozním dni.
      // Předchozí den se nesmí natáhnout od začátku osy k prvnímu výkonu.
      .filter((t) => Number.isFinite(t) && t >= gapWindowStart.getTime() && t <= startDate.getTime())
      .sort((a, b) => b - a)[0];
    if (prevEnd) {
      const mins = Math.round((startDate.getTime() - prevEnd) / 60000);
      if (mins >= 2) {
        const gl = getTimePercentForTimeline(new Date(prevEnd), activeWindowStart);
        const gr = getTimePercentForTimeline(startDate, activeWindowStart);
        const gw = Math.min(100, gr) - Math.max(0, gl);
        if (gw > 0) { gapLeftPct = Math.max(0, gl); gapWidthPct = gw; gapMins = mins; }
      }
    }

    const rawRightPct = getTimePercentForTimeline(endDate, activeWindowStart);
    // Clamp right to 100 (timeline boundary)
    const boxRightPct = Math.min(100, rawRightPct);
    boxWidthPct = Math.max(2, boxRightPct - boxLeftPct);
    // nowWindowPct for progress calculation
    const nowWindowPct = getTimePercentForTimeline(currentTime, activeWindowStart);
    progressPct = Math.max(0, Math.min(100, ((nowWindowPct - boxLeftPct) / boxWidthPct) * 100));
    // Projekce patří pouze za „teď“, k uloženému odhadu a do viditelného okna.
    // Přepočet z osy zůstává správný i u cyklu začínajícího před 7:00.
    if ((room.estimatedEndTime || room.currentProcedure?.estimatedDuration)
      && endDate.getTime() > currentTime.getTime() && boxRightPct > nowWindowPct) {
      const right = Math.min(100, ((boxRightPct - boxLeftPct) / boxWidthPct) * 100);
      if (right > progressPct) projection = { left: progressPct, width: right - progressPct };
    }
  }

  const isContinuingCycle = isActive && startDate.getTime() < dayWindowStartMs;
  const liveCycleLabel = isContinuingCycle ? 'Pokračující výkon' : stepName;

  /* Dostupnost a nouze sdílejí stejnou osu s živým i dokončeným průběhem. */
  /* Active / Free / Locked row - Premium glass card design */
  return (
    <div
      key={room.id}
      role="button"
      tabIndex={0}
      aria-label={t("{0} — {1}{2}; {3}; {4}{5}", room.name, tr(roomNotice ? `${roomNotice.label}; ` : ''), tr(stepName), tr(unusedDescription), tr(teamSummary), tr(warningSummary ? `; ${warningSummary}` : ''))}
      data-room-state={roomNotice?.state}
        className={`timeline-room-row ${roomIndex % 2 === 1 ? 'timeline-room-row-alt' : ''} relative flex items-stretch group cursor-pointer overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-300/65`}
        style={{
          ...(density === 'auto'
            ? { flex: '1 1 0%', minHeight: 0 }
            : { height: rowHeight, flex: '0 0 auto' }),
      }}
      onClick={() => (showSummary ? setStatsRoomId(room.id) : openLiveRoom(room.id))}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          if (showSummary) setStatsRoomId(room.id);
          else openLiveRoom(room.id);
        }
      }}
    >
      {/* Diagonální lesk řádku při najetí myší — jemné oživení interakce */}
      <div className="tl-row-sheen" />

      {/* Colored left accent bar - Premium enhanced */}
      <div
        className="timeline-room-accent absolute left-0 top-2 bottom-2 w-[3px] rounded-full transition-shadow duration-300 z-30"
        style={{ 
          background: roomNotice ? roomNotice.color : isActive
            ? `linear-gradient(to bottom, ${stepColor}, ${stepColor}cc)`
            : `linear-gradient(to bottom, ${C.slate}50, ${C.slate}20)`,
          boxShadow: 'none',
        }}
      />
      
      {/* Room Label - Premium glass panel (sticky při zoomu, aby zůstal vlevo) */}
      <div
        role="button"
        tabIndex={0}
        aria-label={t("Celodenní souhrn sálu {0}; {1}; {2}{3}", room.name, tr(unusedDescription), tr(teamSummary), tr(warningSummary ? `; ${warningSummary}` : ''))}
        className="timeline-room-label flex-shrink-0 flex items-center gap-3 pl-4 pr-3 min-h-0 overflow-hidden sticky left-0 z-20"
        style={{
          width: ROOM_LABEL_WIDTH_CSS,
          minWidth: ROOM_LABEL_WIDTH_CSS,
        }}
        onClick={(event) => {
          event.stopPropagation();
          setStatsRoomId(room.id);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            event.stopPropagation();
            setStatsRoomId(room.id);
          }
        }}
      >
        {/* Patient Called Badge - Premium */}
        {tr(room.patientCalledAt && !room.patientArrivedAt && (
          /* Bez nekonečného pulzování — smyčka běžela pořád na monitoru,
             který se nikdy nevypíná. */
          <div className="flex flex-shrink-0 items-center" title={tr("Pacient volán")}>
            <Phone className="h-[15px] w-[15px]" style={{ color: C.blue }} strokeWidth={1.8} />
          </div>
        ))}

        {/* Patient Arrived Badge - Premium */}
        {tr(room.patientArrivedAt && (
          <div className="flex flex-shrink-0 items-center" title={tr("Pacient v operačním traktu")}>
            <BedDouble className="h-[15px] w-[15px]" style={{ color: C.green }} strokeWidth={1.8} />
          </div>
        ))}

        
        {/* Room info card - Premium glass */}
        <div className="min-w-0 flex-1 flex items-center gap-3">
          {/* Název se zkratkami v prvním řádku, subtilní popis sálu pod ním. */}
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <div className="timeline-room-copy min-w-0 flex-1 self-center">
              {/* Název se NIKDY nezkracuje. Zalomí se přednostně mezi slovy;
                  break-words je až poslední záchrana pro jediné dlouhé
                  slovo, aby přeteklý text nezmizel za okrajem sloupce. */}
              <p className="room-name-nobreak whitespace-normal text-[14px] font-semibold leading-[17px] tracking-[-0.01em] text-white" title={room.name}>{room.name}</p>
              {tr(room.department && (
                <p className="timeline-room-department mt-1 truncate text-[7.5px] font-medium uppercase leading-[9px] tracking-[0.18em] text-white/26" title={tr(room.department)}>
                  {tr(room.department)}
                </p>
              ))}
              {tr(roomStatusLine)}
            </div>
            <TimelineRoomSpecialtyStrip specialties={currentSpecialty} className="timeline-room-specialty-strip" />
          </div>
          <div className="flex items-center gap-1.5 flex-shrink-0">
            {tr(room.isEnhancedHygiene && (
              <span
                className="flex items-center gap-1 text-[8px] font-semibold uppercase tracking-[0.1em]"
                style={{ color: '#FB923C' }}
                title={tr("Infekční pacient — zvýšený hygienický režim")}
              >
                <Biohazard className="h-3 w-3" strokeWidth={1.8} />
                {tr("Infekční")}</span>
            ))}
            {tr(room.isSeptic && (
              <span
                className="text-[8px] font-bold px-2 py-0.5 rounded-md uppercase"
                style={{
                  background: `${C.purple}20`,
                  color: C.purple,
                  border: `1px solid ${C.purple}40`,
                }}
              >
                {tr("SEPTIKA")}</span>
            ))}
            {tr(room.isPaused && !room.isEmergency && !room.isLocked && (
              <span 
                className="text-[8px] font-bold px-2 py-0.5 rounded-md uppercase flex items-center gap-1"
                style={{ 
                  background: `${C.cyan}20`,
                  color: C.cyan,
                  border: `1px solid ${C.cyan}40`,
                }}
              >
                <Pause className="w-2.5 h-2.5" />
                {tr("PAUZA")}</span>
            ))}
          </div>
        </div>
        {tr(visibleWarnings.length > 0 && (
          <span className="flex flex-shrink-0 items-center gap-1 rounded-md px-1.5 py-1 text-[9px] font-semibold"
            style={{ color: C.yellow, background: `${C.yellow}16`, border: `1px solid ${C.yellow}55` }}
            title={tr(warningSummary)} aria-hidden="true">
            <AlertTriangle className="h-3 w-3" />{tr("Kolize")}{tr(visibleWarnings.length > 1 ? ` +${visibleWarnings.length - 1}` : '')}
          </span>
        ))}
        <span className="flex shrink-0 items-center gap-2">
          {tr(room.isLocked && (
            <span className="timeline-room-lock flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
              title={tr("Sál uzavřen")} aria-label={tr("Sál uzavřen")} role="img"
              style={{ color: C.orange, border: `1px solid ${C.orange}66`, background: `${C.orange}0d` }}>
              <Lock className="h-3.5 w-3.5" strokeWidth={1.65} aria-hidden="true" />
            </span>
          ))}
          {tr(teamDots)}
        </span>
      </div>

      {/* Timeline section - Premium glass with grid */}
      <div
        className="timeline-room-track relative min-w-0 flex-1 overflow-hidden"
      >
        {room.isEmergency ? (
          <div className="timeline-emergency-banner" aria-hidden="true">
            <div className="timeline-emergency-marquee">
              {tr([0, 1].map(copy => (
                <div className="timeline-emergency-repeat" key={copy}>
                  {tr(Array.from({ length: 6 }, (_, index) => (
                    <span key={index}>{tr('EMERGENCY   -   ')}</span>
                  )))}
                </div>
              )))}
            </div>
          </div>
        ) : <>
        {tr(warnings.filter(warning => warning.type === 'schedule_collision').map(warning => {
          if (warning.type !== 'schedule_collision') return null;
          const visibleHours = TIMELINE_HOURS * 3600_000;
          const left = Math.max(0, (warning.overlapStartMs - dayWindowStartMs) / visibleHours * 100);
          const right = Math.min(100, (warning.overlapEndMs - dayWindowStartMs) / visibleHours * 100);
          if (right <= left) return null;
          return <span key={warning.scheduleIds.join(':')}
            className="absolute top-0 z-[12] h-[3px] rounded-full pointer-events-none"
            style={{ left: `${left}%`, width: `${right - left}%`, minWidth: 3, background: C.yellow, boxShadow: `0 0 6px ${C.yellow}99` }}
            aria-hidden="true" />;
        }))}
        {/* Marker aktivace hygienického režimu (infekční pacient) — ikona
            v čase, kdy byl režim vyhlášen. Bod zůstává i po vypnutí režimu
            (bez pulzování nebo záře). */}
        {tr(room.enhancedHygieneAt && (() => {
          const ws = new Date(currentTime);
          ws.setHours(TIMELINE_START_HOUR, 0, 0, 0);
          if (currentTime.getHours() < TIMELINE_START_HOUR) ws.setDate(ws.getDate() - 1);
          const pct = getTimePercentForTimeline(new Date(room.enhancedHygieneAt), ws);
          if (!Number.isFinite(pct) || pct < 0 || pct > 100) return null;
          const active = !!room.isEnhancedHygiene;
          return (
            <div
              className="absolute top-0 bottom-0 z-[25] pointer-events-none flex items-center"
              style={{ left: `${pct}%` }}
              title={t("Vyhlášen hygienický režim · {0}", tr(new Date(room.enhancedHygieneAt).toLocaleTimeString(getAppLocale(), { hour: '2-digit', minute: '2-digit' })))}
            >
              <div
                className="-translate-x-1/2 w-6 h-6 rounded-full flex items-center justify-center"
                style={{
                  background: active ? 'rgba(249,115,22,0.95)' : 'rgba(249,115,22,0.55)',
                  boxShadow: 'none',
                  border: '1.5px solid #fff',
                }}
              >
                <Biohazard className="w-3.5 h-3.5 text-white" />
              </div>
            </div>
          );
        })())}

        {/* Marker pauzy — ikona v čase, kdy byla pauza aktivována (pausedAt).
            Stejný princip jako marker hygienického režimu. */}
        {tr(room.isPaused && room.pausedAt && (() => {
          const ws = new Date(currentTime);
          ws.setHours(TIMELINE_START_HOUR, 0, 0, 0);
          if (currentTime.getHours() < TIMELINE_START_HOUR) ws.setDate(ws.getDate() - 1);
          const pct = getTimePercentForTimeline(new Date(room.pausedAt), ws);
          if (!Number.isFinite(pct) || pct < 0 || pct > 100) return null;
          return (
            <div
              className="absolute top-0 bottom-0 z-[26] pointer-events-none flex items-center"
              style={{ left: `${pct}%` }}
              title={t("Pauza · {0}", tr(new Date(room.pausedAt).toLocaleTimeString(getAppLocale(), { hour: '2-digit', minute: '2-digit' })))}
            >
              <div
                className="-translate-x-1/2 w-6 h-6 rounded-full flex items-center justify-center"
                style={{
                  background: `${C.cyan}f0`,
                  boxShadow: 'none',
                  border: '1.5px solid #fff',
                }}
              >
                <Pause className="w-3 h-3 text-white" fill="#fff" />
              </div>
            </div>
          );
        })())}

        {/* Hodinová mřížka se kreslí globálně přes všechny řádky
            (viz „Hour grid overlay" výše), proto ji zde záměrně
            NEopakujeme — eliminuje duplicitní DOM a nekonzistentní
            noční výpo��et. */}

        {/* ── Souhrnný (statistický) režim: STEJNÁ časová osa, jen místo živé
            operace zobrazuje všechny dnešní operace po fázích + statistiky řádku ── */}
        {showSummary && (() => {
          const summaryWindowStart = new Date(currentTime);
          summaryWindowStart.setHours(TIMELINE_START_HOUR, 0, 0, 0);
          if (currentTime.getHours() < TIMELINE_START_HOUR) {
            summaryWindowStart.setDate(summaryWindowStart.getDate() - 1);
          }
          const stepColorMap: Record<number, string> = {};
          activeStatuses.forEach((s, idx) => {
            stepColorMap[idx] = s.accent_color || s.color || '#6b7280';
          });
          type Seg = { l: number; w: number; color: string; name: string; openCycle: () => void };
          const segs: Seg[] = [];
          const addHistory = (
            history: Array<{ stepIndex: number; startedAt: string; color?: string; stepName?: string }> | undefined,
            fallbackStart: number,
            opEnd: number,
            openCycle: () => void,
          ) => {
            const hist = history && history.length > 0
              ? history
              : [{ stepIndex: 1, startedAt: new Date(fallbackStart).toISOString() }];
            hist.forEach((entry, idx) => {
              const s = new Date(entry.startedAt).getTime();
              const e = idx + 1 < hist.length ? new Date(hist[idx + 1].startedAt).getTime() : opEnd;
              if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) return;
              const l = getTimePercentForTimeline(new Date(s), summaryWindowStart);
              const r = getTimePercentForTimeline(new Date(e), summaryWindowStart);
              const w = Math.min(100, r) - Math.max(0, l);
              if (w <= 0) return;
              segs.push({
                l: Math.max(0, l),
                w,
                color: stepColorMap[entry.stepIndex] || entry.color || C.slate,
                name: entry.stepName || activeStatuses[entry.stepIndex]?.name || 'Fáze',
                openCycle,
              });
            });
          };
          (room.completedOperations || []).forEach((op) => {
            const s = new Date(op.startedAt).getTime();
            const e = new Date(op.endedAt).getTime();
            if (Number.isFinite(s) && Number.isFinite(e) && e > s) addHistory(op.statusHistory, s, e, () => openCompletedCycle(room, op));
          });
          if (room.operationStartedAt && room.currentStepIndex > 0) {
            addHistory(room.statusHistory, new Date(room.operationStartedAt).getTime(), currentTime.getTime(), () => openLiveRoom(room.id));
          }

          // ── Turnover / prostoje: mezery mezi po sobě jdoucími výkony ──
          // Seřadíme dnešní operace dle času a spočítáme prázdné mezery
          // (kolik minut sál stál mezi koncem jednoho a začátkem dalšího).
          const opsList: { s: number; e: number }[] = [];
          (room.completedOperations || []).forEach((op) => {
            const s = new Date(op.startedAt).getTime();
            const e = new Date(op.endedAt).getTime();
            if (Number.isFinite(s) && Number.isFinite(e) && e > s) opsList.push({ s, e });
          });
          if (room.operationStartedAt && room.currentStepIndex > 0) {
            const s = new Date(room.operationStartedAt).getTime();
            if (Number.isFinite(s)) opsList.push({ s, e: currentTime.getTime() });
          }
          opsList.sort((a, b) => a.s - b.s);
          const gaps: { l: number; w: number; mins: number }[] = [];
          for (let i = 1; i < opsList.length; i++) {
            const gs = opsList[i - 1].e;
            const ge = opsList[i].s;
            const mins = Math.round((ge - gs) / 60000);
            if (mins < 2) continue; // drobné mezery ignorujeme
            const l = getTimePercentForTimeline(new Date(gs), summaryWindowStart);
            const r = getTimePercentForTimeline(new Date(ge), summaryWindowStart);
            const w = Math.min(100, r) - Math.max(0, l);
            if (w <= 0) continue;
            gaps.push({ l: Math.max(0, l), w, mins });
          }

          const u = roomUtilization.rows.find((x) => x.id === room.id);
          const uc = u ? utilColor(u.utilizationPct) : C.slate;
          return (
            <>
              {/* Prostoje (turnover) mezi výkony — šrafovaný pruh + minuty */}
              {tr(gaps.map((g, i) => (
                <div
                  key={`gap-${i}`}
                  className="absolute top-[30%] bottom-[30%] rounded-[3px] flex items-center justify-center pointer-events-none overflow-hidden"
                  title={t("Prostoj mezi výkony · {0} min", tr(g.mins))}
                  style={{
                    left: `${g.l}%`,
                    width: `${Math.max(0.3, g.w)}%`,
                    // Prostoj: jen tón, bez rámečku a bez oblého tvaru — stejná
              // pravidla jako karty výkonů.
              background: 'rgba(245,158,11,0.065)',
              borderRadius: '3px',
                    border: 'none',
                  }}
                >
                  {tr(g.w > 2.6 && (
                    <span className="text-[9px] font-bold tabular-nums whitespace-nowrap px-0.5" style={{ color: '#FBBF24' }}>{tr(g.mins)}{tr("m")}</span>
                  ))}
                </div>
              )))}
              {segs.map((sg, i) => (
                <div
                  key={`sum-${i}`}
                  className="absolute top-[20%] bottom-[20%] rounded-[4px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/80"
                  role="button"
                  tabIndex={0}
                  aria-label={t("{0} — statistiky celého cyklu sálu {1}", tr(sg.name), room.name)}
                  onClick={(event) => { event.stopPropagation(); sg.openCycle(); }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      event.stopPropagation();
                      sg.openCycle();
                    }
                  }}
                  title={tr(sg.name)}
                  style={{
                    left: `${sg.l}%`,
                    width: `${Math.max(0.35, sg.w)}%`,
                    background: `linear-gradient(180deg, ${sg.color}55 0%, ${sg.color}28 100%)`,
                    boxShadow: `inset 0 2px 0 ${sg.color}cc`,
                  }}
                />
              ))}
              {tr(segs.length === 0 && (
                <div className="absolute inset-0 flex items-center pl-4 pointer-events-none">
                  <span className="text-[10px] text-white/25">{tr("Dnes zatím žádné operace")}</span>
                </div>
              ))}
              {tr(u && (
                <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1.5 pointer-events-none z-10">
                  <span
                    className="px-2 py-0.5 rounded-md text-[10px] font-bold tabular-nums"
                    style={{ background: `${uc}1f`, color: uc, border: `1px solid ${uc}40` }}
                    title={tr("Vytížení provozní doby")}
                  >
                    {tr(u.utilizationPct)}%
                  </span>
                  <span
                    className="px-2 py-0.5 rounded-md text-[10px] font-semibold tabular-nums text-white/70"
                    style={{ background: 'rgba(255,255,255,0.06)', border: `1px solid ${C.border}` }}
                    title={tr("Počet dnešních operací")}
                  >
                    {tr(u.operations)}{tr(" op")}</span>
                  <span
                    className="px-2 py-0.5 rounded-md text-[10px] font-semibold tabular-nums text-white/70"
                    style={{ background: 'rgba(255,255,255,0.06)', border: `1px solid ${C.border}` }}
                    title={tr("Obsazený operační čas")}
                  >
                    {tr(Math.floor(u.occupiedMinutes / 60))}{tr("h ")}{tr(String(u.occupiedMinutes % 60).padStart(2, '0'))}{tr("m")}</span>
                </div>
              ))}
            </>
          );
        })()}

        {/* Waiting bar — Shows patient waiting in operating tract before operation starts */}
        {tr(!showSummary && room.patientArrivedAt && (() => {
          const arrivedTime = new Date(room.patientArrivedAt).getTime();
          
          // Určit konec čekání - buď start operace, nebo aktuální čas pokud operace běží
          let endTime = currentTime.getTime();
          if (room.operationStartedAt) {
            endTime = new Date(room.operationStartedAt).getTime();
          } else if (room.currentProcedure?.startTime) {
            const startParts = room.currentProcedure.startTime.split(':');
            if (startParts.length === 2) {
              const plannedStart = new Date();
              plannedStart.setHours(parseInt(startParts[0]), parseInt(startParts[1]), 0, 0);
              endTime = plannedStart.getTime();
            }
          }
          
          // Pokud pacient přijel později než operace začala, nezobrazovat
          if (arrivedTime > endTime) return null;
          
          // Zjistit pozici baru
          const position = getOperationPosition(
            new Date(arrivedTime),
            new Date(endTime),
            currentTime
          );
          
          if (position.width <= 0) return null;
          
          return (
            <div
              key="patient-waiting"
              className="absolute bottom-1 overflow-hidden"
              style={{
                left: `${position.left}%`,
                width: `${Math.max(0.5, position.width)}%`,
                height: '3px',
                zIndex: 3,
              }}
            >
              {/* Tyrkysový waiting bar - pacient je v traktu a čeká */}
              <div
                className="absolute inset-0"
                style={{
                  background: 'rgba(6, 182, 212, 0.9)',
                  boxShadow: '0 0 6px rgba(6, 182, 212, 0.7)',
                }}
                title={tr("Pacient v operačním traktu - čeká na operaci")}
              />
            </div>
          );
        })())}
        
        {/* Dokončené cykly zůstávají přístupné i u uzavřeného sálu a při nouzi. */}
        {(() => {
          const opsToRender = room.completedOperations || [];
          
          if (opsToRender.length === 0) return null;
          
          const filteredOps = opsToRender.filter(operation => {
            const opStartDate = new Date(operation.startedAt);
            const opEndDate = new Date(operation.endedAt);
            const inWindow = isOperationInWindow(opStartDate, opEndDate, currentTime);
            return inWindow;
          });
          
          if (filteredOps.length === 0) return null;
          
          return filteredOps.map((operation, opIdx) => {
            const opStartDate = new Date(operation.startedAt);
            const opEndDate = new Date(operation.endedAt);
            const acuteCycleLink = findAcuteCycleLink(acuteCycleLinks, room.id, operation.startedAt, operation.endedAt);
            const exceedsDay = exceedsT24Hours(opStartDate, opEndDate);
            
            const position = getOperationPosition(opStartDate, opEndDate, currentTime);
            
            if (position.width <= 0) return null;
            
            const isContinuingOp = position.isContinuing;
            const isRoomReady = (room.statusHistory && room.statusHistory.length > 0);


            return (
              <div
                key={`completed-${opIdx}`}
                role="button"
                tabIndex={0}
                aria-label={t("Statistiky celého cyklu sálu {0}, {1} – {2}{3}", room.name, tr(opStartDate.toLocaleString(getAppLocale())), tr(opEndDate.toLocaleString(getAppLocale())), tr(acuteCycleLink ? `. ${completedAcuteCycleDescription(acuteCycleLink)}` : ''))}
                onClick={(event) => {
                  event.stopPropagation();
                  setHoveredOp(null);
                  openCompletedCycle(room, operation);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    event.stopPropagation();
                    setHoveredOp(null);
                    openCompletedCycle(room, operation);
                  }
                }}
                /* Ukončené cykly mají tlumenou výplň v původních barvách fází. */
                className="timeline-operation-block timeline-operation-completed absolute top-1 bottom-1 overflow-hidden group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/80"
                style={{
                  left: `${position.left}%`,
                  width: `${Math.max(0.5, position.width)}%`,
                  // Stejný neutrální základ; skutečné barvy nesou segmenty fází.
                  background: operation.statusHistory?.length
                    ? 'rgba(179,202,238,0.035)'
                    : 'rgba(179,202,238,0.12)',
                  border: 'none',
                  boxShadow: 'none',
                  containerType: acuteCycleLink ? 'inline-size' : undefined,
                  containerName: acuteCycleLink ? 'acute-cycle' : undefined,
                }}
                onMouseEnter={(e) => setHoveredOp({ room, x: e.clientX, y: e.clientY, completed: { startedAt: operation.startedAt, endedAt: operation.endedAt, statusHistory: operation.statusHistory } })}
                onMouseMove={(e) => setHoveredOp({ room, x: e.clientX, y: e.clientY, completed: { startedAt: operation.startedAt, endedAt: operation.endedAt, statusHistory: operation.statusHistory } })}
                onMouseLeave={() => setHoveredOp(null)}
              >
                  {tr(acuteCycleLink && <div className="absolute inset-0 z-20 flex items-center px-1 pointer-events-none">
                    <CompletedAcuteCycleLabel link={acuteCycleLink} />
                  </div>)}
                  {/* Completed operation segments with colors from database context */}
                  {tr(operation.statusHistory && operation.statusHistory.length > 0 && (
                    <div className="absolute inset-0 flex overflow-hidden">
                      {tr((() => {
                        // KLÍČOVÉ: `stepIndex` v room_status_history se ukládá jako
                        // POZICE v poli `activeDbStatuses` (kompaktní 0..N po vyfiltrování
                        // neaktivních statusů) — viz RoomDetail.changeStep ��� App.updateRoomStep.
                        // DB `sort_order` má mezery (např. neaktivní "Začátek anestezie" má
                        // sort_order=2, takže "Chirurgický výkon" je sort_order=3 ale POZICE 2).
                        // Proto MUSÍME indexovat podle pozice v poli, NE podle order_index,
                        // jinak se barvy posunou a Ukončení výkonu se vykreslí barvou
                        // Chirurgického výkonu apod.
                        const stepColorMap: Record<number, string> = {};
                        activeStatuses.forEach((s, idx) => {
                          stepColorMap[idx] = s.accent_color || s.color || '#6b7280';
                        });

                        const opStart = Math.max(new Date(operation.startedAt).getTime(), dayWindowStartMs);
                        const opEnd = Math.min(new Date(operation.endedAt).getTime(), dayWindowStartMs + TIMELINE_HOURS * 3600_000);
                        const opDuration = Math.max(1, opEnd - opStart);

                        return operation.statusHistory.map((entry, idx) => {
                          const segStart = Math.max(opStart, new Date(entry.startedAt).getTime());
                          const nextEntry = operation.statusHistory[idx + 1];
                          const segEnd = nextEntry
                            ? Math.min(opEnd, new Date(nextEntry.startedAt).getTime())
                            : opEnd;
                          const segDuration = Math.max(0, segEnd - segStart);
                          const segWidthPct = (segDuration / opDuration) * 100;
                          const segLeftPct = ((segStart - opStart) / opDuration) * 100;
                          if (segWidthPct <= 0) return undefined;
                          // AKTUÁLNÍ barva z DB má VŽDY přednost (live z "Správa statusů").
                          // entry.color je jen fallback pro stavy, jejichž status už v DB
                          // neexistuje (např. byl smazán). STEP_INDEX_COLORS NEPOUŽÍVÁME —
                          // hardkódovaná paleta by mohla zase posunout barvy mimo realitu DB.
                          const phaseColor = stepColorMap[entry.stepIndex] || entry.color || '#6b7280';

                          return (
                            <div
                              key={`seg-${idx}`}
                              /* hover:brightness() je filtr a vytlačil by každý segment
                                 do vlastní offscreen textury. Inset stín překreslí jen
                                 ten jeden segment. */
                              className="timeline-phase-segment absolute top-0 bottom-0 cursor-pointer transition-shadow duration-150 hover:shadow-[inset_0_0_0_999px_rgba(255,255,255,0.10)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/80"
                              style={{
                                left: `${Math.max(0, segLeftPct)}%`,
                                width: `${Math.max(0.5, segWidthPct)}%`,
                                background: `color-mix(in srgb, ${phaseColor} 38%, transparent)`,
                                borderRight: idx < operation.statusHistory.length - 1 ? '1px solid rgba(185,205,225,0.14)' : 'none',
                                boxShadow: `inset 0 2px 0 color-mix(in srgb, ${phaseColor} 45%, transparent)`,
                                // Barva fáze pro světlý vzhled (pastelová výplň v CSS).
                                ...({ '--phase': phaseColor } as React.CSSProperties),
                              }}
                              title={tr(entry.stepName || statusByOrderIndex[entry.stepIndex]?.title || '')}
                            >
                              {tr(!acuteCycleLink && !isContinuingOp && <span className="timeline-calendar-phase-name">{tr(entry.stepName || statusByOrderIndex[entry.stepIndex]?.title || '')}</span>)}
                            </div>
                          );
                        }).filter(Boolean);
                      })())}
                    </div>
                  ))}
                  
                  {/* Dokončený blok zůstává bez textového času. Přesné údaje jsou
                      dostupné v detailu po najetí, samotná osa tak zůstává čistá. */}
                  <div className="absolute inset-0 z-10 flex items-center justify-end pr-2 pl-3 pointer-events-none">
                    {tr(isContinuingOp && position.width > 6 && (
                      <span className="timeline-operation-label text-[10px] font-bold truncate uppercase tracking-wide">
                        {tr("Pokračující výkon")}</span>
                    ))}
                    {tr(!isContinuingOp && isRoomReady && position.width > 4 && (
                      /* Hidden: Room ready pill */
                      <></>
                    ))}
                  </div>
              </div>
            );
          })
        })()}

        {/* Jediný živý blok zahrnuje i cyklus pokračující z předchozího dne. */}
        {/* Pre-operation timeline bar — Shows patient call → arrival in tract → start of operation */}
        {tr(room.patientCalledAt && (() => {
          // Pokud je pacient volán, zobrazit pre-operation timeline
          const calledTime = new Date(room.patientCalledAt).getTime();
          const arrivedTime = room.patientArrivedAt ? new Date(room.patientArrivedAt).getTime() : null;
          
          // Použít operationStartedAt pokud existuje (operace již začala), jinak plánovaný čas
          let operationStartTime = null;
          if (room.operationStartedAt) {
            operationStartTime = new Date(room.operationStartedAt).getTime();
          } else if (room.currentProcedure?.startTime) {
            // Plánovaný čas - převést HH:MM na timestamp dnes
            const startParts = room.currentProcedure.startTime.split(':');
            if (startParts.length === 2) {
              const plannedStart = new Date();
              plannedStart.setHours(parseInt(startParts[0]), parseInt(startParts[1]), 0, 0);
              operationStartTime = plannedStart.getTime();
            }
          }
          
          if (!operationStartTime) return null;
          if (calledTime > operationStartTime) return null; // Volání je v budoucnosti za operací
          
          const totalDuration = operationStartTime - calledTime;
          const arrivedPct = arrivedTime && arrivedTime >= calledTime && arrivedTime <= operationStartTime
            ? ((arrivedTime - calledTime) / totalDuration) * 100 
            : null;
          
          const position = getOperationPosition(
            new Date(calledTime),
            new Date(operationStartTime),
            currentTime
          );
          
          if (position.width <= 0) return null;
          
          return (
            <div
              key="pre-operation-timeline"
              className="absolute bottom-1 overflow-hidden"
              style={{
                left: `${position.left}%`,
                width: `${Math.max(0.5, position.width)}%`,
                height: '3px',
                zIndex: 2,
              }}
            >
              {/* Background track */}
              <div className="absolute inset-0" style={{ background: 'rgba(100,100,120,0.2)' }} />
              
              {/* Called to Arrived segment (zelená) */}
              {tr(arrivedPct !== null && (
                <div
                  className="absolute top-0 bottom-0"
                  style={{
                    left: '0%',
                    width: `${arrivedPct}%`,
                    background: 'rgba(34, 197, 94, 0.6)',
                    boxShadow: '0 0 4px rgba(34, 197, 94, 0.5)',
                  }}
                  title={tr("Pacient volán → v operačním traktu")}
                />
              ))}
              
              {/* Arrived to Operation Start segment (tyrkysová) */}
              {tr(arrivedPct !== null && (
                <div
                  className="absolute top-0 bottom-0"
                  style={{
                    left: `${arrivedPct}%`,
                    width: `${100 - arrivedPct}%`,
                    background: 'rgba(6, 182, 212, 0.6)',
                    boxShadow: '0 0 4px rgba(6, 182, 212, 0.5)',
                  }}
                  title={tr("Pacient v operačním traktu → začátek operace")}
                />
              ))}
              
              {/* Fallback: bez arrivedTime, jen volání -> operace */}
              {tr(!arrivedPct && (
                <div
                  className="absolute inset-0"
                  style={{
                    background: 'rgba(34, 197, 94, 0.5)',
                    boxShadow: '0 0 4px rgba(34, 197, 94, 0.4)',
                  }}
                  title={tr("Pacient volán → začátek operace")}
                />
              ))}
            </div>
          );
        })())}
        
        {/* Prostoj (turnover) před aktuálním výkonem — živý režim */}
        {tr(!showSummary && isActive && gapWidthPct > 0 && (
          <div
            className="absolute top-[41%] bottom-[41%] flex items-center justify-center pointer-events-none overflow-hidden z-[5]"
            title={t("Prostoj mezi výkony · {0} min", tr(gapMins))}
            style={{
              left: `${gapLeftPct}%`,
              width: `${Math.max(0.3, gapWidthPct)}%`,
              // Prostoj je kapsle s plně zaoblenými konci, ne šrafovaná plocha.
              // Šrafování bylo nejhlasitější prvek osy a u sálu, který stojí
              // přes noc, přebilo i samotné výkony.
              background: 'rgba(245,158,11,0.10)',
              borderRadius: '999px',
              border: '1px solid rgba(245,158,11,0.22)',
            }}
          >
            {tr(gapWidthPct > 2.6 && (
              <span className="text-[9px] font-bold tabular-nums whitespace-nowrap px-0.5" style={{ color: '#FBBF24' }}>{tr(gapMins)}{tr("m")}</span>
            ))}
          </div>
        ))}

        {!showSummary && isActive && shouldShowBar && boxWidthPct > 0 && (
          <motion.div
            className="timeline-operation-block timeline-operation-live absolute top-1 bottom-1 overflow-hidden rounded-[5px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/80"
            role="button"
            tabIndex={0}
            aria-label={t("Statistiky celého probíhajícího cyklu sálu {0}; {1}{2}{3}", room.name, tr(isContinuingCycle ? 'Pokračující výkon; ' : ''), tr(stepName), tr(!room.isPaused && remainingTime ? `; Zbývá ${remainingTime.replace(/^[+-]/, '')}` : ''))}
            onClick={(event) => {
              event.stopPropagation();
              setHoveredOp(null);
              openLiveRoom(room.id);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                event.stopPropagation();
                setHoveredOp(null);
                openLiveRoom(room.id);
              }
            }}
            style={{
              left: `${Math.max(0, boxLeftPct)}%`,
              width: `${boxWidthPct}%`,
              background: `${stepColor}14`,
              boxShadow: 'none',
              border: '1px solid rgba(208,225,255,0.14)',
              ...({ '--phase': stepColor } as React.CSSProperties),
            }}
            initial={false}
            onMouseEnter={(e) => setHoveredOp({ room, x: e.clientX, y: e.clientY })}
            onMouseMove={(e) => setHoveredOp({ room, x: e.clientX, y: e.clientY })}
            onMouseLeave={() => setHoveredOp(null)}
          >
            {/* Svítící bod na živém konci lišty — ukazuje, kde operace „roste" */}
            <div
              className="timeline-live-end absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 w-1.5 h-1.5 rounded-full z-20 pointer-events-none"
              style={{ background: stepColor, border: '1.5px solid rgba(255,255,255,0.85)' }}
            />

            {/* Tenký barevný začátek, bez záře do okolí. */}
            <div
              className="timeline-live-accent absolute left-0 top-0 bottom-0 w-[3px]"
              style={{
                background: `linear-gradient(to bottom, ${stepColor}, ${stepColor}cc)`,
                boxShadow: 'none',
              }}
            />

            {/* Premium progress bar with gradient */}
            <div className="absolute left-[3px] right-0 top-0 bottom-0 overflow-hidden">
              {tr((() => {
                const history = room.statusHistory || [];
                const operationStart = Math.max(startDate.getTime(), dayWindowStartMs);
                const now = currentTime.getTime();
                const estimatedEndTime = Math.min(endDate.getTime(), dayWindowStartMs + TIMELINE_HOURS * 3600_000);
                const totalDuration = Math.max(1, estimatedEndTime - operationStart);

                const stepColorMap: Record<number, string> = {};
                activeStatuses.forEach((s, idx) => {
                  stepColorMap[idx] = s.accent_color || s.color || '#6b7280';
                });

                // If we have status history, render colored segments
                if (history.length > 0) {
                  return (
                    <div className="h-full w-full flex relative">
                      {tr(history.map((entry, idx) => {
                        const segStart = Math.max(operationStart, new Date(entry.startedAt).getTime());
                        const nextEntry = history[idx + 1];
                        const segEnd = nextEntry
                          ? Math.min(estimatedEndTime, new Date(nextEntry.startedAt).getTime())
                          : estimatedEndTime; // Current segment extends to estimated end
                        const segDuration = Math.max(0, segEnd - segStart);
                        const segWidthPct = (segDuration / totalDuration) * 100;
                        const segLeftPct = ((segStart - operationStart) / totalDuration) * 100;

                        if (segWidthPct <= 0) return null;

                        // Get color from stepColorMap using entry.stepIndex, or use entry.color as fallback
                        const phaseColor = stepColorMap[entry.stepIndex] || entry.color || '#6b7280';
                        const isCurrentSegment = !nextEntry;

                        return (
                          <div
                            key={`active-seg-${idx}`}
                            className="timeline-phase-segment cursor-pointer transition-shadow hover:shadow-[inset_0_0_0_999px_rgba(255,255,255,0.10)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/80"
                            style={{
                              position: 'absolute',
                              top: 0,
                              bottom: 0,
                              left: `${Math.max(0, segLeftPct)}%`,
                              width: `${Math.max(0.5, segWidthPct)}%`,
                              // Proběhlé i aktuální fáze stejnou plnou barvou statusu (bez šrafování).
                              background: `${phaseColor}b3`,
                              borderRight: !isCurrentSegment ? '1px solid rgba(208,225,255,0.14)' : 'none',
                              boxShadow: `inset 0 2px 0 ${phaseColor}cc`,
                              ...({ '--phase': phaseColor } as React.CSSProperties),
                            }}
                            data-current={isCurrentSegment || undefined}
                            title={tr(entry.stepName || statusByOrderIndex[entry.stepIndex]?.title || '')}
                          >
                          </div>
                        );
                      }))}
                      {/* Tichá hrana průběhu bez záře. */}
                      <div
                        className="absolute right-0 top-0 bottom-0 w-px z-10"
                        style={{
                          background: `linear-gradient(to bottom, ${stepColor}80, ${stepColor}30)`,
                          boxShadow: 'none',
                        }}
                      />

                      {/* Patient called and arrived timeline markers */}
                      {tr(room.patientCalledAt && (() => {
                        const calledTime = new Date(room.patientCalledAt).getTime();
                        const calledPct = ((calledTime - operationStart) / totalDuration) * 100;
                        if (calledPct < 0 || calledPct > 100) return null;
                        return (
                          <div
                            key="patient-called"
                            className="absolute bottom-0 h-1 w-px"
                            style={{
                              left: `${Math.max(0, calledPct)}%`,
                              background: 'rgba(34, 197, 94, 0.7)',
                              boxShadow: '0 0 4px rgba(34, 197, 94, 0.8)',
                            }}
                            title={tr("Pacient volán")}
                          />
                        );
                      })())}

                      {tr(room.patientArrivedAt && (() => {
                        const arrivedTime = new Date(room.patientArrivedAt).getTime();
                        const arrivedPct = ((arrivedTime - operationStart) / totalDuration) * 100;
                        if (arrivedPct < 0 || arrivedPct > 100) return null;
                        return (
                          <div
                            key="patient-arrived"
                            className="absolute bottom-0 h-1 w-px"
                            style={{
                              left: `${Math.max(0, arrivedPct)}%`,
                              background: 'rgba(6, 182, 212, 0.7)',
                              boxShadow: '0 0 4px rgba(6, 182, 212, 0.8)',
                            }}
                            title={tr("Pacient v operačním traktu")}
                          />
                        );
                      })())}
                    </div>
                  );
                }

                // Fallback: single color progress if no history
                const estimatedEndTimeFallback = estimatedEndTime;
                const effectiveEndTime = Math.max(estimatedEndTimeFallback, now);
                const totalDurationFallback = Math.max(1, effectiveEndTime - operationStart);
                const elapsed = now - operationStart;
                const progressPct = Math.min(100, Math.max(0, (elapsed / totalDurationFallback) * 100));

                return (
                  <div
                    className="timeline-phase-fill h-full relative w-full"
                    style={{
                      background: `${stepColor}b3`,
                      boxShadow: `inset 0 2px 0 ${stepColor}cc`,
                    }}
                  >
                    <div
                      className="h-full relative"
                      style={{
                        width: `${progressPct}%`,
                        background: 'inherit',
                      }}
                    >
                      {/* Hrana měřeného úseku */}
                      <div
                        className="absolute right-0 top-0 bottom-0 w-px"
                        style={{
                          background: `linear-gradient(to bottom, ${stepColor}80, ${stepColor}30)`,
                          boxShadow: 'none',
                        }}
                      />
                    </div>

                    {/* Patient called and arrived timeline markers - fallback */}
                    {tr(room.patientCalledAt && (() => {
                      const calledTime = new Date(room.patientCalledAt).getTime();
                      const calledPct = ((calledTime - operationStart) / totalDurationFallback) * 100;
                      if (calledPct < 0 || calledPct > 100) return null;
                      return (
                        <div
                          key="patient-called-fb"
                          className="absolute bottom-0 h-1 w-px"
                          style={{
                            left: `${Math.max(0, calledPct)}%`,
                            background: 'rgba(34, 197, 94, 0.7)',
                            boxShadow: '0 0 4px rgba(34, 197, 94, 0.8)',
                          }}
                          title={tr("Pacient volán")}
                        />
                      );
                    })())}

                    {tr(room.patientArrivedAt && (() => {
                      const arrivedTime = new Date(room.patientArrivedAt).getTime();
                      const arrivedPct = ((arrivedTime - operationStart) / totalDurationFallback) * 100;
                      if (arrivedPct < 0 || arrivedPct > 100) return null;
                      return (
                        <div
                          key="patient-arrived-fb"
                          className="absolute bottom-0 h-1 w-px"
                          style={{
                            left: `${Math.max(0, arrivedPct)}%`,
                            background: 'rgba(6, 182, 212, 0.7)',
                            boxShadow: '0 0 4px rgba(6, 182, 212, 0.8)',
                          }}
                          title={tr("Pacient v operačním traktu")}
                        />
                      );
                    })())}
                  </div>
                );
              })())}
            </div>

            {tr(projection && (
              <div className="timeline-operation-projection"
                style={{ left: `${projection.left}%`, width: `${projection.width}%` }}
                title={tr("Odhadovaný průběh do předpokládaného konce")}
                aria-hidden="true" />
            ))}

            {/* Jediný popis fáze a času ve společném rozložení podle šířky bloku. */}
            <div className="timeline-operation-content">
              <p className="timeline-operation-label" title={tr(liveCycleLabel)}>{tr(liveCycleLabel)}</p>
              {tr(!isContinuingCycle && pausedForMinutes !== null && (
                <span className="timeline-remaining-pill tabular-nums">
                  {tr(pausedForMinutes)}{tr(" min")}</span>
              ))}
              {tr(!isContinuingCycle && !room.isPaused && remainingTime && stepIndex !== 0 && (
                <span
                  className="timeline-remaining-pill tabular-nums"
                  title={t("Do odhadovaného konce · {0}", tr(remainingTime.replace(/^[+-]/, '')))}
                >
                  <span className="timeline-remaining-caption">{tr("Zbývá")}</span>
                  <span>{tr(remainingTime.replace(/^[+-]/, ''))}</span>
                </span>
              ))}
            </div>
          </motion.div>
        )}
        </>}
        {!room.isEmergency && <TimelinePauseSegments
          intervals={pauseIntervals ?? timelinePauseIntervals([], currentTime.getTime(), room)}
          windowStartMs={dayWindowStartMs} windowEndMs={dayWindowStartMs + TIMELINE_HOURS * 3600_000}
          roomName={room.name} live />}
        <TimelineShiftEndMarker endMs={timelineRoomShiftEnd(room, dayWindowStartMs)}
          range={{ startMs: dayWindowStartMs, endMs: dayWindowStartMs + TIMELINE_HOURS * 3600_000 }} />
      </div>
      <TimelineUtilizationCell roomName={room.name} dailyMetrics={roomUtilization.rows.find(row => row.id === room.id)?.dailyMetrics}
        onOpen={() => { setHoveredOp(null); setStatsRoomId(room.id); }} />
    </div>
  );
}
