import { formatFixed } from '../lib/i18n/language';

// i18n-presentation-enabled
import { t, tr } from '../lib/i18n/translate';
import { getAppLocale, getAppLanguage } from '../lib/i18n/language';
import { useAppLanguage } from '../contexts/LanguageContext';
import React, { useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback, useDeferredValue } from 'react';
import useSWR from 'swr';
import { motion, AnimatePresence } from 'framer-motion';
import { OperatingRoom, DEFAULT_WEEKLY_SCHEDULE } from '../types';
import { useWorkflowStatusesContext } from '../contexts/WorkflowStatusesContext';
import { useHospital } from '../contexts/HospitalContext';
import { useAuth } from '../contexts/AuthContext';
import { useAcuteRequests } from '../hooks/useAcuteRequests';
import { useAcuteCycleLinks } from '../hooks/useAcuteCycleLinks';
import { isActiveAcuteRequest, type AcuteRequest } from '../lib/acute-requests';
import { AcuteProposalLane, AcuteTimelineStatusTile, acuteProposalsForWindow } from './timeline/AcuteProposalLane';
import MobileTimelineView from './mobile/MobileTimelineView';
import MobileTimelineRoomDetail from './mobile/MobileTimelineRoomDetail';
import { useMediaQuery } from '../hooks/useMediaQuery';
import ModulePageHeading from './ModulePageHeading';
import LiveClock from './LiveClock';
import { useAppTheme } from '../hooks/useAppTheme';
import { toggleAppTheme } from '../lib/app-theme';
import { evaluateAroOvertime } from '../lib/aro-overtime';
import { createAroReconciler } from '../lib/aro-reconcile-client';
import AroOvertimePopup from './AroOvertimePopup';
import CapacityForecast from './timeline/CapacityForecast';
import DayStatistics from './timeline/DayStatistics';
import DelaySimulator from './timeline/DelaySimulator';
import PhaseFingerprint from './timeline/PhaseFingerprint';
import AttentionFeed from './timeline/AttentionFeed';
import PhaseOptimizer from './timeline/PhaseOptimizer';
import * as Dialog from '@radix-ui/react-dialog';
import { TimelineRoomRow, type TimelineHoveredOp } from './timeline/TimelineRoomRow';
import { TimelineAxisHeader } from './timeline/TimelineAxisHeader';
import { TimelineCommandBar } from './timeline/TimelineCommandBar';
import { TimelineOperationTooltip } from './timeline/TimelineOperationTooltip';
import { TimelineDayMenu } from './timeline/TimelineDayMenu';
import { TimelineDatedRows } from './timeline/TimelineDatedRows';
import { TimelineDayOverview } from './timeline/TimelineDayOverview';
import { TimelineLevels } from './timeline/TimelineLevels';
import { useTimelineDayData } from '../hooks/useTimelineDayData';
import { timelineDateFromKey, timelineDayWindow, timelineRecordedDay, timelinePlannedDay, type TimelineDayRecord } from '../lib/timeline-day';
import './timeline/timeline-refinement.css';
import './timeline/timeline-landscape.css';
import './timeline/timeline-typography.css';
import './timeline/timeline-room-row.css';
import './timeline/timeline-hover-card.css';
import './timeline/timeline-page-header.css';
import './timeline/timeline-popup-layout.css';
import './timeline/timeline-light-popups.css';
import './timeline/timeline-detail-sheet.css';
import './timeline/timeline-tv.css';
import './timeline/timeline-calendar.css';
import './timeline/timeline-utilization.css';
import './timeline/timeline-pauses.css';
import './timeline/timeline-light.css';
import { timelinePausesByRoom, type TimelinePauseEvent } from '../lib/timeline-pauses';
import { timelineUtilization } from '../lib/timeline-utilization';
import { roomDailyMetrics } from '../lib/room-daily-metrics';
import { AlertTriangle, X, CheckCircle, Search, Crosshair, Maximize2, CalendarDays, GanttChart, Moon, Sun } from 'lucide-react';

// ========== DESIGN TOKENS, CONSTANTS & HELPERS (extrahováno do ./timeline) ==========
import { C, TIMELINE_START_HOUR, ROOM_LABEL_WIDTH_CSS, roomLabelWidthPx, UTILIZATION_WIDTH_CSS, utilizationWidthPx, MIN_ROW_HEIGHT, MAX_ROW_HEIGHT } from './timeline/constants';
import { getReadableTextColor, parseTimeToDate } from './timeline/utils';
import { liveTimelineRange, recordedTimelineRange, timelineMarkers, timelinePercent, timelinePosition } from '../lib/timeline-visible-range';
import { useTimelineVisibleRange } from '../hooks/useTimelineVisibleRange';
import RoomDetailPopup from './timeline/RoomDetailPopup';
import { useCurrentRoomSpecialties } from '../hooks/useCurrentRoomSpecialties';
import { fetchTimelineSchedules, type TimelineScheduleRow } from '../lib/db';
import { deriveTimelineOperationalWarnings } from '../lib/timeline-operational-warnings';
import { useTimelineCompletedOperations } from '../hooks/useTimelineCompletedOperations';
import { mergeCompletedOperations } from '../lib/completed-operations';
import { completedCycleSnapshot, dailyCycleStatistics, type CompletedTimelineCycle } from '../lib/timeline-cycle-statistics';
import { useNowMsAtGranularity } from '../hooks/useSharedClock';
import { useOperationalThresholds } from '../hooks/useOperationalThresholds';
import { toast } from './ui/toast';

interface TimelineModuleProps {
  rooms: OperatingRoom[];
  onNavigate?: (view: string) => void;
  /** Volitelný callback pro ruční obnovení dat (refetch). Pokud chybí, tlačítko se neukáže. */
  onRefresh?: () => Promise<void> | void;
  /** Opens the separate intake module; no clinical room state is changed. */
  onOpenAcuteRequests?: () => void;
  /** Opens the standard clinical detail with the selected request as context. */
  onOpenAcuteRoom?: (request: AcuteRequest) => void;
}

const TIMELINE_OPERATIONAL_TICK_MS = 10_000;
const localDateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/* ════════ Minimapa dne — komprimovaný přehled obsazenosti s navigací ════════
   Zobrazuje se při zoomu > 1: každý sál je tenká „lane", operace jsou barevné
   segmenty, rámeček ukazuje aktuální výřez. Kliknutím se přesune pohled. */
interface MinimapLane {
  id: string;
  segs: Array<{ l: number; w: number; color: string; active?: boolean }>;
  emergency: boolean;
}
interface TimelineMinimapProps {
  lanes: MinimapLane[];
  nowPct: number;
  containerRef: React.RefObject<HTMLDivElement | null>;
  axisRef: React.RefObject<HTMLDivElement | null>;
  zoom: number;
}
const TimelineMinimap: React.FC<TimelineMinimapProps> = ({ lanes, nowPct, containerRef, axisRef, zoom }) => {
  useAppLanguage();
  const [viewport, setViewport] = useState({ left: 0, width: 1 });
  const trackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let raf = 0;
    const update = () => {
      const labelWidth = roomLabelWidthPx(el) + utilizationWidthPx(el);
      const fullWidth = Math.max(1, el.scrollWidth - labelWidth);
      const visible = Math.max(0, el.clientWidth - labelWidth);
      setViewport({ left: el.scrollLeft / fullWidth, width: Math.min(1, visible / fullWidth) });
    };
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(update);
    };
    update();
    // Po animaci šířky (zoom transition 250 ms) přepočítej výřez
    const t = window.setTimeout(update, 320);
    el.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      el.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      cancelAnimationFrame(raf);
      window.clearTimeout(t);
    };
  }, [containerRef, zoom]);

  const navigate = (clientX: number) => {
    const track = trackRef.current;
    const el = containerRef.current;
    if (!track || !el) return;
    const rect = track.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const labelWidth = roomLabelWidthPx(el) + utilizationWidthPx(el);
    const fullWidth = el.scrollWidth - labelWidth;
    const visible = el.clientWidth - labelWidth;
    const target = Math.max(0, ratio * fullWidth - visible / 2);
    el.scrollTo({ left: target, behavior: 'smooth' });
    if (axisRef.current) axisRef.current.scrollTo({ left: target, behavior: 'smooth' });
  };

  const laneH = lanes.length > 0 ? 100 / lanes.length : 100;

  return (
    <div
      ref={trackRef}
      className="relative flex-1 h-9 rounded-lg overflow-hidden cursor-pointer select-none"
      style={{ background: 'rgba(2, 6, 23, 0.55)', border: `1px solid ${C.border}` }}
      onClick={(e) => navigate(e.clientX)}
      onMouseMove={(e) => { if (e.buttons === 1) navigate(e.clientX); }}
      role="scrollbar"
      aria-label={tr("Minimapa dne — navigace po časové ose")}
      data-tour="tl-minimap"
      aria-valuenow={Math.round(viewport.left * 100)}
    >
      {/* Lanes s operacemi */}
      {tr(lanes.map((lane, i) => (
        <div
          key={lane.id}
          className="absolute left-0 right-0"
          style={{ top: `${i * laneH}%`, height: `${laneH}%`, padding: '1px 0' }}
        >
          {tr(lane.emergency && (
            <div className="absolute inset-0" style={{ background: `${C.red}28` }} />
          ))}
          {tr(lane.segs.map((s, j) => (
            <div
              key={j}
              className={`absolute top-[15%] bottom-[15%] rounded-sm ${s.active ? 'animate-pulse' : ''}`}
              style={{ left: `${s.l}%`, width: `${Math.max(0.4, s.w)}%`, background: s.color, opacity: s.active ? 0.95 : 0.55 }}
            />
          )))}
        </div>
      )))}
      {/* Značka teď */}
      <div
        className="absolute top-0 bottom-0 w-px z-10 pointer-events-none"
        style={{ left: `${nowPct}%`, background: C.cyan, boxShadow: `0 0 6px ${C.cyan}` }}
      />
      {/* Aktuální výřez */}
      <motion.div
        className="absolute top-0 bottom-0 z-20 rounded-md pointer-events-none"
        animate={{ left: `${viewport.left * 100}%`, width: `${viewport.width * 100}%` }}
        transition={{ type: 'spring', stiffness: 260, damping: 30 }}
        style={{ background: `${C.cyan}10`, border: `1.5px solid ${C.cyan}70`, boxShadow: `inset 0 0 12px ${C.cyan}15` }}
      />
    </div>
  );
};

import type { StatusFilter } from './timeline/row-types';

function TimelineModuleImpl({ rooms: sourceRooms, onRefresh, onOpenAcuteRequests, onOpenAcuteRoom, onNavigate }: TimelineModuleProps) {
  useAppLanguage();
  const phoneViewport = useMediaQuery('(max-width: 767px)');
  const mobilePhaseDetail = phoneViewport;
  const { activeHospitalId, tokenRevision, loading: hospitalLoading } = useHospital();
  const { modules, hasModuleAccess, permissionsLoading } = useAuth();
  // Superadmin may configure a disabled module, but that is not authority to
  // load or display clinical requests in other modules while it is switched off.
  const acuteEnabled = !permissionsLoading && !hospitalLoading
    && modules.some(module => module.id === 'acute-requests' && module.is_enabled)
    && hasModuleAccess('acute-requests');
  const acute = useAcuteRequests(acuteEnabled);
  const acuteCycles = useAcuteCycleLinks(acuteEnabled);
  const linkedRequestIds = useMemo(() => new Set(acuteCycles.links.map(link => link.requestId)), [acuteCycles.links, getAppLanguage()]);
  const acuteRequests = useMemo(() => acuteEnabled && !acute.error
    ? acute.requests.filter(request => isActiveAcuteRequest(request) && !linkedRequestIds.has(request.id)) : [],
  [acuteEnabled, acute.error, acute.requests, linkedRequestIds, getAppLanguage()]);
  const unassignedAcuteCount = useMemo(() => acuteRequests.filter(request => !request.proposedRoomId).length, [acuteRequests, getAppLanguage()]);
  // Tolerance pozdního startu prvního výkonu dne — z nastavení zařízení.
  const { thresholds } = useOperationalThresholds();
  const firstCaseGraceMinutes = thresholds.firstCaseGraceMinutes;
  const {
    completedOperationsByRoom, recordedOperationsByRoom, eventsByRoom, historyReady,
  } = useTimelineCompletedOperations();
  const mergedRooms = useMemo(() => sourceRooms.map((room) => {
    const eventOperations = completedOperationsByRoom.get(room.id) ?? [];
    if (eventOperations.length === 0) return room;
    return {
      ...room,
      completedOperations: mergeCompletedOperations(
        room.completedOperations ?? [],
        eventOperations,
      ),
    };
  }), [completedOperationsByRoom, sourceRooms, getAppLanguage()]);
  // Historie může přidat desítky bloků v jediném okamžiku. Odložená hodnota
  // nechá React dokončit interaktivní přepnutí modulu a těžkou grafiku
  // připraví mimo kritickou cestu prvního vykreslení.
  const rooms = useDeferredValue(mergedRooms);
  const { currentByRoom: currentSpecialties } = useCurrentRoomSpecialties();
  // Get workflow statuses from database context - already filtered and sorted
  const { workflowStatuses } = useWorkflowStatusesContext();
  
  // workflowStatuses is already filtered (active, non-special) and sorted by context
  const activeStatuses = workflowStatuses;
  
  // Lookup mapa pro rychlý přístup k statusu podle order_index (room.currentStepIndex)
  const statusByOrderIndex = useMemo(() => {
    const map: Record<number, typeof activeStatuses[number]> = {};
    activeStatuses.forEach((s) => {
      map[s.order_index] = s;
    });
    return map;
  }, [activeStatuses, getAppLanguage()]);
  
  const operationalTimeMs = useNowMsAtGranularity(TIMELINE_OPERATIONAL_TICK_MS);
  const currentTime = useMemo(() => new Date(operationalTimeMs), [operationalTimeMs, getAppLanguage()]);
  const operationalWindow = useMemo(() => {
    const start = new Date(currentTime);
    if (start.getHours() < TIMELINE_START_HOUR) start.setDate(start.getDate() - 1);
    start.setHours(TIMELINE_START_HOUR, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    end.setHours(TIMELINE_START_HOUR, 0, 0, 0);
    return { startMs: start.getTime(), endMs: end.getTime(), fromDate: localDateKey(start), toDate: localDateKey(end) };
  }, [currentTime, getAppLanguage()]);
  // Null follows the live operational day across 07:00; dated views are
  // independent read-only records, never a simulated current room state.
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);
  const isLiveDay = phoneViewport || !selectedDayKey || selectedDayKey === operationalWindow.fromDate;
  const viewDayKey = isLiveDay ? operationalWindow.fromDate : selectedDayKey!;
  const viewDayWindow = useMemo(() => timelineDayWindow(viewDayKey), [viewDayKey, getAppLanguage()]);
  const isFutureDay = !isLiveDay && viewDayKey > operationalWindow.fromDate;
  const datedData = useTimelineDayData(isLiveDay ? null : viewDayWindow, isFutureDay);
  const pauseIntervalsByRoom = useMemo(() => {
    if (isLiveDay) return timelinePausesByRoom(eventsByRoom, operationalTimeMs, sourceRooms);
    const grouped = new Map<string, TimelinePauseEvent[]>();
    if (isFutureDay || !datedData.data || datedData.loading || datedData.error) return timelinePausesByRoom(grouped, operationalTimeMs);
    for (const event of datedData.data.events) {
      const events = grouped.get(event.operating_room_id) ?? [];
      events.push(event);
      grouped.set(event.operating_room_id, events);
    }
    return timelinePausesByRoom(grouped, Math.min(operationalTimeMs, viewDayWindow.endMs));
  }, [isLiveDay, isFutureDay, eventsByRoom, operationalTimeMs, sourceRooms, datedData.data, datedData.loading, datedData.error, viewDayWindow.endMs, getAppLanguage()]);
  const datedRecords = useMemo(() => {
    if (isLiveDay || !datedData.data || datedData.loading || datedData.error) return new Map<string, TimelineDayRecord[]>();
    return isFutureDay ? timelinePlannedDay(datedData.data.schedules, viewDayWindow)
      : timelineRecordedDay(sourceRooms, datedData.data.events, viewDayWindow, operationalTimeMs);
  }, [isLiveDay, isFutureDay, datedData.data, datedData.loading, datedData.error, sourceRooms, viewDayWindow, operationalTimeMs, getAppLanguage()]);
  // Utilization follows the configured shift even when it begins before the
  // visible 07:00 axis. Keep those records available for measurement only.
  const utilizationRecords = useMemo(() => {
    if (isLiveDay || isFutureDay || !datedData.data || datedData.loading || datedData.error) return new Map<string, TimelineDayRecord[]>();
    const midnight = new Date(viewDayWindow.startMs); midnight.setHours(0, 0, 0, 0);
    return timelineRecordedDay(sourceRooms, datedData.data.events, {
      ...viewDayWindow, startMs: midnight.getTime(), hours: (viewDayWindow.endMs - midnight.getTime()) / 3600_000,
    }, operationalTimeMs);
  }, [isLiveDay, isFutureDay, datedData.data, datedData.loading, datedData.error, sourceRooms, viewDayWindow, operationalTimeMs, getAppLanguage()]);
  // Plán se mění méně často než živý stav sálů. Krátký periodický refetch
  // zachytí kolize i bez rozšíření realtime publikace a drží tenant oddělený.
  const { data: plannedSchedules } = useSWR<TimelineScheduleRow[] | null>(
    activeHospitalId && !hospitalLoading
      ? ['timeline-planned-schedules', activeHospitalId, tokenRevision, operationalWindow.fromDate]
      : null,
    () => fetchTimelineSchedules({
      hospitalId: activeHospitalId!,
      fromDate: operationalWindow.fromDate,
      toDate: operationalWindow.toDate,
    }),
    { refreshInterval: 2 * 60_000, dedupingInterval: 30_000, revalidateOnFocus: true, revalidateOnReconnect: true },
  );
  const warningsByRoom = useMemo(() => deriveTimelineOperationalWarnings(
    rooms, plannedSchedules, currentTime.getTime(), activeStatuses, operationalWindow,
  ), [rooms, plannedSchedules, currentTime, activeStatuses, operationalWindow, getAppLanguage()]);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [selectedRoom, setSelectedRoom] = useState<OperatingRoom | null>(null);
  const [selectedCycleEndTime, setSelectedCycleEndTime] = useState<Date | null>(null);
  const [rowHeight, setRowHeight] = useState<number>(MAX_ROW_HEIGHT);
  // Hustota řádků: 'auto' = využít plochu při zachování čitelnosti; 'compact' = víc sálů (pevná nízká
  // výška + scroll); 'comfort' = víc detailu (pevná vyšší výška + scroll).
  const [showAroPopup, setShowAroPopup] = useState(false);
  const [showForecast, setShowForecast] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const [showSimulator, setShowSimulator] = useState(false);
  const [showFingerprint, setShowFingerprint] = useState(false);
  const [showAttention, setShowAttention] = useState(false);
  const [showPhaseOptimizer, setShowPhaseOptimizer] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  // --- Nové funkce: vyhledávání, filtr stavu, zoom časové osy, hover tooltip ---
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  // Zoom odstraněn — osa vždy zobrazuje celý den (konstanta ponechána, aby
  // navazující logika (minimapa, sub-hodinové dílky) zůstala typově konzistentní).
  const zoom = 1;
  const [hoveredOp, setHoveredOp] = useState<TimelineHoveredOp | null>(null);
  // --- Další funkce: řazení, souhrn dne, živá data ---
  const density = 'auto' as const;
  const showSummary = false;
  const [showToolsMenu, setShowToolsMenu] = useState(false);
  const [statsRoomId, setStatsRoomId] = useState<string | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const timelineRef = useRef<HTMLDivElement>(null);
  /** Šířka časové osy — určuje hustotu a velikost hodinových popisků. */
  const [axisWidth, setAxisWidth] = useState(0);
  useLayoutEffect(() => {
    const el = timelineRef.current;
    if (!el) return;
    const updateAxisWidth = (width: number) => {
      setAxisWidth((previousWidth) => (
        Math.abs(previousWidth - width) < 1 ? previousWidth : width
      ));
    };
    const ro = new ResizeObserver(entries => {
      for (const e of entries) updateAxisWidth(e.contentRect.width);
    });
    ro.observe(el);
    updateAxisWidth(el.getBoundingClientRect().width);
    return () => ro.disconnect();
  }, []);
  const rowsContainerRef = useRef<HTMLDivElement>(null);
  const moduleRootRef = useRef<HTMLDivElement>(null);
  // TV / fullscreen režim — pro nástěnnou obrazovku na operačním traktu
  const [isFullscreen, setIsFullscreen] = useState(false);
  const fullscreenReturnFocusRef = useRef<HTMLElement | null>(null);
  // TV mode retains its dedicated palette without changing the saved preference.
  const appTheme = useAppTheme();
  const timelineTone = isFullscreen ? 'dark' : appTheme;
  const switchTimelineTone = toggleAppTheme;
  // Světlý vzhled živého dne na počítači kreslí sály jako svislé sloupce („Hladiny"); TV režim a mobil beze změny.
  // Světlý vzhled má stejné rozvržení jako tmavý (rozhodnutí 27. 11. 2026); pohled „Hladiny“
  // zůstává v kódu vypnutý, aby se k němu dalo vrátit.
  const LEVELS_VIEW_ENABLED = false;
  const showLevels = LEVELS_VIEW_ENABLED && timelineTone === 'light' && isLiveDay && !isFullscreen && !phoneViewport;

  // Živý popup ukládá pouze ID. Aktuální objekt sálu se při každém renderu
  // vezme z centrálního SWR/Realtime pole `rooms`, takže nevzniká další dotaz
  // ani samostatná subscription a detail nikdy nedrží zastaralý snapshot.
  const openLiveRoom = useCallback((roomOrId: OperatingRoom | string) => {
    setSelectedRoom(null);
    setSelectedRoomId(typeof roomOrId === 'string' ? roomOrId : roomOrId.id);
    setSelectedCycleEndTime(null);
  }, []);

  const closeRoomDetail = useCallback(() => {
    setSelectedRoomId(null);
    setSelectedRoom(null);
    setSelectedCycleEndTime(null);
  }, []);

  const detailRoom = useMemo(() => {
    if (selectedRoom) return selectedRoom;
    if (!selectedRoomId) return null;
    return rooms.find(room => room.id === selectedRoomId) ?? null;
  }, [rooms, selectedRoom, selectedRoomId, getAppLanguage()]);

  const openCompletedCycle = useCallback((room: OperatingRoom, cycle: CompletedTimelineCycle) => {
    setSelectedRoomId(null);
    setSelectedCycleEndTime(new Date(cycle.endedAt));
    setSelectedRoom(completedCycleSnapshot(room, cycle));
  }, []);

  useEffect(() => {
    const onFsChange = () => {
      const active = document.fullscreenElement === moduleRootRef.current;
      setIsFullscreen(active);
    };
    onFsChange();
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useLayoutEffect(() => {
    if (isFullscreen) moduleRootRef.current?.focus({ preventScroll: true });
    else if (fullscreenReturnFocusRef.current?.isConnected) {
      fullscreenReturnFocusRef.current.focus({ preventScroll: true });
      fullscreenReturnFocusRef.current = null;
    }
  }, [isFullscreen]);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else {
        fullscreenReturnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        await moduleRootRef.current?.requestFullscreen?.();
      }
    } catch {
      fullscreenReturnFocusRef.current = null;
      toast.error(tr('Prohlížeč nepovolil celou obrazovku. Zkuste tlačítko TV režimu znovu.'));
    }
  }, []);

  // Osa začíná v 07:00 a končí 2 hodiny po konci posledního statusu (nebo po
  // aktuálním čase). Konec směny osu záměrně neprodlužuje — značka konce směny
  // se ukáže, až ho osa dosáhne.
  const rangeNowMs = Math.ceil(operationalTimeMs / 60_000) * 60_000;
  const requestedRange = useMemo(() => (
    isLiveDay ? liveTimelineRange(rooms, rangeNowMs, viewDayWindow)
      : recordedTimelineRange(Array.from(datedRecords.values()).flat(), viewDayWindow)
  ), [isLiveDay, datedRecords, viewDayWindow, rooms, rangeNowMs, getAppLanguage()]);
  const visibleRange = useTimelineVisibleRange(requestedRange, `${activeHospitalId}:${viewDayKey}:${isLiveDay ? 'live' : datedData.loading ? 'loading' : 'dated'}`,
    Boolean(hoveredOp || selectedRoomId || selectedRoom || statsRoomId || showHistory || showAroPopup || showForecast || showStats || showSimulator || showFingerprint || showAttention || showPhaseOptimizer));
  const axisHours = (visibleRange.endMs - visibleRange.startMs) / 3600_000;
  const TIMELINE_HOURS = axisHours;
  const TIME_MARKERS = timelineMarkers(visibleRange);
  const getTimePercent = (date: Date) => timelinePercent(date.getTime(), visibleRange);
  const getTimePercentForTimeline = (date: Date, _reference: Date) => timelinePercent(date.getTime(), visibleRange);
  const getOperationPosition = (start: Date, end: Date, _now: Date) => timelinePosition(start.getTime(), end.getTime(), visibleRange);
  const visibleDatedRecords = useMemo(() => new Map(Array.from(datedRecords, ([id, records]) => [id,
    records.map(record => ({ ...record, ...timelinePosition(Date.parse(record.startedAt), Date.parse(record.observedUntil), visibleRange) })),
  ])), [datedRecords, visibleRange.startMs, visibleRange.endMs, getAppLanguage()]);

  // Skok na aktuální čas — odscrolluje osu i řádky tak, aby byl „teď" indikátor uprostřed.
  const scrollToNow = useCallback(() => {
    const container = rowsContainerRef.current;
    if (!container) return;
    const nowPct = getTimePercent(new Date()) / 100; // 0..1 v rámci osy
    const labelWidth = roomLabelWidthPx(container) + utilizationWidthPx(container);
    const fullWidth = container.scrollWidth - labelWidth;
    const target = Math.max(0, nowPct * fullWidth - (container.clientWidth - labelWidth) / 2);
    container.scrollTo({ left: target, behavior: 'smooth' });
    if (timelineRef.current) timelineRef.current.scrollTo({ left: target, behavior: 'smooth' });
  }, [visibleRange.startMs, visibleRange.endMs]);

  // Klávesové zkratky: T = skok na teď, F = celá obrazovka.
  // Ignorují se, když uživatel píše do inputu.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 't' || e.key === 'T') {
        setSelectedDayKey(null);
        scrollToNow();
      } else if (e.key === 'f' || e.key === 'F') {
        toggleFullscreen();

      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [scrollToNow, toggleFullscreen]);
  // Těžká timeline se nepřepočítává každou sekundu. Sdílený aplikační časovač
  // ji probudí po 10 s a při skryté záložce se automaticky uspí.

  /* --- Sály v původním pořadí; nouzové/uzamčené zůstávají na své pozici --- */
  const sortedRooms = useMemo(() => {
    return [...rooms];
  }, [rooms, getAppLanguage()]);

  const roomRequiresAttention = useCallback((room: OperatingRoom) => {
    const estimatedEnd = room.estimatedEndTime ? new Date(room.estimatedEndTime).getTime() : null;

    const dayKeys = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;
    const schedule = room.weeklySchedule || DEFAULT_WEEKLY_SCHEDULE;
    const todaySchedule = schedule[dayKeys[currentTime.getDay()]];
    const workingEnd = new Date(currentTime);
    workingEnd.setHours(todaySchedule.endHour, todaySchedule.endMinute, 0, 0);
    const exceedsWorkingHours = room.currentStepIndex < 6
      && !room.isEmergency
      && todaySchedule.enabled
      && estimatedEnd !== null
      && Number.isFinite(estimatedEnd)
      && estimatedEnd > workingEnd.getTime();

    return !!(
      room.isEmergency
      || room.isLocked
      || room.isPaused
      || room.isEnhancedHygiene
      || warningsByRoom.has(room.id)
      || exceedsWorkingHours
    );
  }, [currentTime, warningsByRoom]);

  // --- Filtrované sály podle provozního stavu ---
  // Stav odvozujeme z currentStepIndex: 0 = volný (Sál připraven), >0 = probíhá.
  // Sály ve stavu nouze se zobrazují vždy (kritické).
  const displayRooms = useMemo(() => {
    const filtered = sortedRooms.filter((room) => {
      if (room.isEmergency) return true;
      const isRoomActive = room.currentStepIndex > 0 || room.isLocked || room.isPaused;
      if (statusFilter === 'active') return isRoomActive;
      if (statusFilter === 'free') return !isRoomActive;
      // „Pozor" v živém dni už není; výběr přenesený ze záznamu nebo plánu ukáže všechny sály.
      return true;
    });

    return filtered; // 'default' = původní pořadí (sort_order z DB)
  }, [sortedRooms, statusFilter, getAppLanguage()]);

  const datedDisplayRooms = useMemo(() => {
    const list = sourceRooms.filter(room => {
      const records = datedRecords.get(room.id) ?? [];
      if (statusFilter === 'active') return records.length > 0;
      if (statusFilter === 'free') return records.length === 0;
      if (statusFilter === 'attention') return isFutureDay
        ? records.some((record, i) => records.some((other, j) => i !== j && record.left < other.left + other.width && other.left < record.left + record.width))
        : records.some(record => !record.startKnown || !record.endedAt);
      return true;
    });
    return list;
  }, [sourceRooms, datedRecords, statusFilter, isFutureDay, getAppLanguage()]);
  const displayedRows = isLiveDay ? displayRooms : datedDisplayRooms;

  // Pro statistiky zobrazujeme VŠECHNY sály bez filtrování
  const allRoomsForStats = sortedRooms;

  const dayWindowStartMs = visibleRange.startMs;
  const acuteProposalsByRoom = useMemo(() => new Map(displayRooms.map(room => [room.id,
    acuteProposalsForWindow(acuteRequests, room.id, dayWindowStartMs, visibleRange.endMs),
  ])), [acuteRequests, dayWindowStartMs, displayRooms, visibleRange.endMs, getAppLanguage()]);
  const acuteProposalRowCount = Array.from(acuteProposalsByRoom.values()).reduce((count, proposals) => count + proposals.length, 0);

  // Rozdělí dostupnou výšku, ale zachová čitelné minimum a svislé posouvání.
  // useLayoutEffect: výška se nastaví PŘED prvním vykreslením → žádné poskočení/blikání.
  useLayoutEffect(() => {
    const calculateRowHeight = () => {
      const count = displayedRows.length;
      if (rowsContainerRef.current && count > 0) {
        // Pevné hustoty — nezávislé na počtu sálů (scroll zapnut v kontejneru).
        // 'auto' — řádky vyplní plochu, čitelnost má přednost před zmenšováním.
        const containerHeight = rowsContainerRef.current.clientHeight;
        // Řádky tvoří souvislou tabulku bez mezer a bez svislého odsazení.
        // Dostupnou výšku proto rozdělíme celou, aby poslední sál vždy dosedl
        // přesně na spodní hranu kontejneru.
        const totalGapPx = 0;
        const totalPaddingPx = 0;
        const availableHeight = Math.max(0, containerHeight - totalGapPx - totalPaddingPx - (isLiveDay ? acuteProposalRowCount * 44 : 0));
        // Math.floor → zaokrouhli dolů, aby ani 1px subpixel rounding nezpůsobil overflow
        const calculatedHeight = Math.floor(availableHeight / count);
        const clampedHeight = Math.max(1, calculatedHeight);
        setRowHeight(clampedHeight);
      }
    };

    calculateRowHeight();

    // Recalculate on resize
    const resizeObserver = new ResizeObserver(calculateRowHeight);
    if (rowsContainerRef.current) {
      resizeObserver.observe(rowsContainerRef.current);
    }

    return () => resizeObserver.disconnect();
  }, [displayedRows.length, density, acuteProposalRowCount, isLiveDay]);

  // Auto-scroll to current time position on mount - NE POTŘEBA KDYŽ JE VŠE VIDITELNÉ
  // useEffect(() => {
  //   if (scrollContainerRef.current) {
  //     const nowPercent = getTimePercent(currentTime);
  //     const scrollWidth = scrollContainerRef.current.scrollWidth - ROOM_LABEL_WIDTH;
  //     const containerWidth = scrollContainerRef.current.clientWidth - ROOM_LABEL_WIDTH;
  //     const scrollPosition = (scrollWidth * nowPercent / 100) - (containerWidth / 2);
  //     scrollContainerRef.current.scrollLeft = Math.max(0, scrollPosition);
  //   }
  // }, []);

  const nowPercent = getTimePercent(currentTime);
  const nowLabel = [currentTime.getHours(), currentTime.getMinutes()]
    .map(value => String(value).padStart(2, '0')).join(':');

  /* --- Stats --- */
  const stats = useMemo(() => {
    const cleaningIndex = Math.max(1, activeStatuses.length - 2);
    const isAvailable = (r: OperatingRoom) => r.currentStepIndex === 0 && !r.isEmergency && !r.isLocked;
    const isCleaningRoom = (r: OperatingRoom) => r.currentStepIndex === cleaningIndex && !r.isEmergency && !r.isLocked;
    const isOperating = (r: OperatingRoom) =>
      r.currentStepIndex > 0
      && r.currentStepIndex !== cleaningIndex
      && !r.isEmergency
      && !r.isLocked;
    const operations = rooms.filter(isOperating).length;
    const cleaning = rooms.filter(isCleaningRoom).length;
    const free = rooms.filter(isAvailable).length;
    const completed = rooms.reduce((acc, r) => acc + Math.max(0, r.operations24h || 0), 0);
    const doctorsWorking = rooms.filter(r => r.staff?.doctor?.name && r.currentStepIndex > 0).length;
    const doctorsFree = rooms.filter(r => r.staff?.doctor?.name && r.currentStepIndex === 0).length;
    const nursesWorking = rooms.filter(r => r.staff?.nurse?.name && r.currentStepIndex > 0).length;
    const nursesFree = rooms.filter(r => r.staff?.nurse?.name && r.currentStepIndex === 0).length;
    const emergencyCount = rooms.filter(r => r.isEmergency).length;
    return { operations, cleaning, free, completed, doctorsWorking, doctorsFree, nursesWorking, nursesFree, emergencyCount };
  }, [rooms, activeStatuses.length, getAppLanguage()]);

  // Full-shift capacity for the overview, and the dashboard's elapsed-shift efficiency for each room.
  const roomUtilization = useMemo(() => {
    const selectedDate = new Date(viewDayWindow.startMs);
    // Mapa barev/názvů fází podle POZICE v poli activeStatuses (stejně jako hlavní timeline)
    const stepColorMap: Record<number, string> = {};
    const stepNameMap: Record<number, string> = {};
    activeStatuses.forEach((s, idx) => {
      stepColorMap[idx] = s.accent_color || s.color || '#6b7280';
      stepNameMap[idx] = s.name || `Fáze ${idx + 1}`;
    });

    // Statistiky vždy počítáme ze VŠECH sálů (nezávisle na filtru časové osy)
    const roomsToProcess = allRoomsForStats;
    const rows = roomsToProcess.map((room) => {
      const records = utilizationRecords.get(room.id) ?? [];
      const measuredRoom: OperatingRoom = isLiveDay ? {
        ...room, completedOperations: mergeCompletedOperations(room.completedOperations ?? [], recordedOperationsByRoom.get(room.id) ?? []),
      } : {
        ...room, currentStepIndex: 0, isPaused: false, isEmergency: false,
        completedOperations: isFutureDay ? [] : records.map(record => ({
          startedAt: record.startedAt, endedAt: record.observedUntil, statusHistory: record.statusHistory,
        })),
      };
      const completeHistory = isLiveDay ? historyReady
        : !isFutureDay && !!datedData.data && !datedData.loading && !datedData.error
          && records.every(record => record.startKnown && !!record.endedAt);
      const dailyMetrics = completeHistory
        ? roomDailyMetrics(measuredRoom, currentTime.getTime(), isLiveDay ? undefined : viewDayKey)
        : { efficiency: null, idleMinutes: null, shift: 'Čeká na úplné záznamy cyklů' };
      const utilization = timelineUtilization(measuredRoom, selectedDate, currentTime, completeHistory);
      const { workingMinutes, occupiedMinutes, utilizationPct, utilizationAvailable } = utilization;
      const { operations, durationMs, phaseMs, pausedMs, isRunning } = dailyCycleStatistics(measuredRoom, currentTime, viewDayWindow);

      const avgOpMin = operations > 0 ? Math.round(durationMs / 60000 / operations) : 0;

      // Sestavení fází cyklu pro per-room timeline (seřazeno dle pozice)
      const phases = Object.entries(phaseMs)
        .map(([idx, ms]) => ({
          stepIndex: Number(idx),
          name: stepNameMap[Number(idx)] || `Fáze ${Number(idx) + 1}`,
          color: stepColorMap[Number(idx)] || '#6b7280',
          minutes: Math.round(ms / 60000),
          ms,
        }))
        .filter((p) => p.ms > 0)
        .sort((a, b) => a.stepIndex - b.stepIndex);
      const phaseTotalMs = phases.reduce((acc, p) => acc + p.ms, 0);

      // Doba pauzy je samostatná část cyklu a nezvětšuje poslední aktivní fázi.
      const pausedMinutes = Math.round(pausedMs / 60000);

      return {
        id: room.id,
        name: room.name,
        department: room.department,
        isEmergency: !!measuredRoom.isEmergency,
        isPaused: !!measuredRoom.isPaused,
        isRunning,
        operations,
        workingMinutes,
        occupiedMinutes,
        utilizationPct,
        utilizationAvailable,
        dailyMetrics,
        avgOpMin,
        phases,
        phaseTotalMs,
        pausedMs,
        pausedMinutes,
      };
    });

    // Souhrnný řádek
    const totals = rows.reduce(
      (acc, r) => {
        acc.operations += r.operations;
        acc.workingMinutes += r.workingMinutes;
        acc.occupiedMinutes += r.occupiedMinutes;
        acc.completedOperations += r.operations;
        acc.totalOperatingMs += r.occupiedMinutes * 60000; // ms
        // Počítání pokojů podle statusu
        acc.allRoomsCount++;
        if (r.operations > 0) acc.activeRoomsCount++;
        else if (r.workingMinutes > 0) acc.freeRoomsCount++;
        if (r.isPaused) acc.pausedRoomsCount++;
        if (r.isEmergency) acc.emergencyRoomsCount++;
        return acc;
      },
      { operations: 0, workingMinutes: 0, occupiedMinutes: 0, completedOperations: 0, totalOperatingMs: 0, allRoomsCount: 0, activeRoomsCount: 0, freeRoomsCount: 0, pausedRoomsCount: 0, emergencyRoomsCount: 0 }
    );
    const totalUtilizationPct = totals.workingMinutes > 0
      ? Math.min(100, Math.max(0, Math.round((totals.occupiedMinutes / totals.workingMinutes) * 100)))
      : 0;

    return { rows, totals: { ...totals, utilizationPct: totalUtilizationPct, utilizationAvailable: rows.some(row => row.utilizationAvailable) && rows.every(row => row.workingMinutes === 0 || row.utilizationAvailable) } };
    }, [allRoomsForStats, currentTime, activeStatuses, viewDayWindow, viewDayKey, isLiveDay, isFutureDay, utilizationRecords, recordedOperationsByRoom, datedData.data, datedData.loading, datedData.error, historyReady, getAppLanguage()]);

  // Barva podle míry vytížení sálu
  const utilColor = (pct: number): string => {
    if (pct >= 70) return C.green;        // zelená — nad 70%
    if (pct >= 50) return C.purple;       // fialová — 50-70%
    if (pct > 0) return C.orange;         // oranžová — do 50%
    return C.red;                         // červená — 0%
  };

  /* --- KPI dle standardů řízení operačních sálů:
     · Utilizace dne (% obsazení provozní doby) — z roomUtilization
     · Ø přestavba (turnover time) — průměrná mezera mezi po sobě jdoucími
       dnešními operacemi téhož sálu (mezery > 3 h se nepočítají — to už
       není přestavba, ale prostoj/pauza programu)
     · 1. start včas (first-case on-time start) — kolik % sálů zahájilo
       první dnešní operaci do 15 minut od začátku provozní doby --- */
  const orKpis = useMemo(() => {
    const dayStart = new Date(currentTime);
    dayStart.setHours(0, 0, 0, 0);
    const dayStartMs = dayStart.getTime();
    const dayKeys = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;
    const todayKey = dayKeys[currentTime.getDay()];
    // Tolerance pozdního startu prvního výkonu — nastavuje si ji zařízení.
    const FCOTS_GRACE_MS = firstCaseGraceMinutes * 60 * 1000;

    let gapSumMin = 0;
    let gapCount = 0;
    let firstOnTime = 0;
    let firstEligible = 0;

    rooms.forEach((room) => {
      const ops: Array<{ s: number; e: number }> = (room.completedOperations || [])
        .map((op) => ({ s: new Date(op.startedAt).getTime(), e: new Date(op.endedAt).getTime() }))
        .filter((o) => Number.isFinite(o.s) && Number.isFinite(o.e) && o.e > o.s && o.s >= dayStartMs)
        .sort((a, b) => a.s - b.s);

      // Probíhající operace se počítá jako další start (pro turnover i FCOTS)
      if (room.operationStartedAt && room.currentStepIndex > 0) {
        const t = new Date(room.operationStartedAt).getTime();
        if (Number.isFinite(t) && t >= dayStartMs) ops.push({ s: t, e: Number.POSITIVE_INFINITY });
      }

      for (let i = 1; i < ops.length; i++) {
        const gapMin = (ops[i].s - ops[i - 1].e) / 60000;
        if (Number.isFinite(gapMin) && gapMin >= 0 && gapMin <= 180) {
          gapSumMin += gapMin;
          gapCount++;
        }
      }

      const todaySchedule = (room.weeklySchedule || DEFAULT_WEEKLY_SCHEDULE)[todayKey];
      if (todaySchedule?.enabled && ops.length > 0) {
        firstEligible++;
        const planned = new Date(currentTime);
        planned.setHours(todaySchedule.startHour, todaySchedule.startMinute, 0, 0);
        if (ops[0].s <= planned.getTime() + FCOTS_GRACE_MS) firstOnTime++;
      }
    });

    return {
      utilizationPct: roomUtilization.totals.utilizationPct,
      avgTurnoverMin: gapCount > 0 ? Math.round(gapSumMin / gapCount) : null,
      fcotsPct: firstEligible > 0 ? Math.round((firstOnTime / firstEligible) * 100) : null,
      fcotsDetail: firstEligible > 0 ? `${firstOnTime}/${firstEligible}` : null,
    };
  }, [rooms, currentTime, roomUtilization, firstCaseGraceMinutes, getAppLanguage()]);

  /* --- Data pro minimapu dne (komprimované lanes všech zobrazených sálů) --- */
  const minimapLanes = useMemo<MinimapLane[]>(() => {
    const startMs = visibleRange.startMs;
    const spanMs = visibleRange.endMs - startMs;
    const pct = (t: number) => Math.max(0, Math.min(100, ((t - startMs) / spanMs) * 100));

    return displayRooms.map((room) => {
      const segs: MinimapLane['segs'] = [];
      (room.completedOperations || []).forEach((op) => {
        const s = new Date(op.startedAt).getTime();
        const e = new Date(op.endedAt).getTime();
        if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) return;
        const l = pct(s);
        const w = pct(e) - l;
        if (w > 0) segs.push({ l, w, color: 'rgba(148, 163, 184, 0.85)' });
      });
      if (room.operationStartedAt && room.currentStepIndex > 0) {
        const s = new Date(room.operationStartedAt).getTime();
        if (Number.isFinite(s)) {
          const l = pct(s);
          const w = pct(currentTime.getTime()) - l;
          if (w >= 0) {
            const safeIdx = Math.max(0, Math.min(room.currentStepIndex, activeStatuses.length - 1));
            const color = activeStatuses[safeIdx]?.accent_color || activeStatuses[safeIdx]?.color || C.cyan;
            segs.push({ l, w: Math.max(w, 0.4), color, active: true });
          }
        }
      }
      return { id: room.id, segs, emergency: !!room.isEmergency };
    });
  }, [displayRooms, currentTime, activeStatuses, visibleRange.startMs, visibleRange.endMs, getAppLanguage()]);


  /* Auto-sledování „teď" odstraněno spolu se zoomem — celý den je vždy vidět. */

  // Formát minut → "6h 31m" (nebo "31m")
  const fmtMin = (min: number): string => {
    if (min <= 0) return '0m';
    const h = Math.floor(min / 60);
    const m = min % 60;
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  };

  /* --- ARO Overtime Tracking — sály, které přesáhly pracovní dobu.

     Pořadové číslo (1, 2, 3…) dostává sál podle toho, kdy přesah zaznamenal
     jako PRVNÍ. Ten okamžik se ukládá do databáze (`aro_overtime_since`),
     protože jen tak zůstane pořadí stejné po obnovení stránky a shodné na
     všech zařízeních. Dřív se držel jen v paměti záložky, takže se po každém
     načtení přerovnal a čísla neodpovídala skutečnosti.

     Když sál z přesahu vystoupí (operatér zkrátil odhad nebo výkon skončil),
     příznak se v databázi zruší a uvolní místo ostatním. */
  const aroOvertimeRooms = useMemo(() => {
    const overtimeList: Array<{
      roomId: string;
      roomName: string;
      estimatedEndTime: Date;
      workingEndTime: Date;
      overtimeMinutes: number;
      enteredAt: number;
    }> = [];
    
    rooms.forEach(room => {
      // One facility timezone across every display; device timezone must never
      // make two viewers disagree and repeatedly set/clear the shared flag.
      const overtime = evaluateAroOvertime(room, currentTime);
      if (!overtime) return;
      const since = room.aroOvertimeSince ? Date.parse(room.aroOvertimeSince) : NaN;
      overtimeList.push({
        roomId: room.id,
        roomName: room.name,
        ...overtime,
        enteredAt: Number.isFinite(since) ? since : Number.MAX_SAFE_INTEGER,
      });
    });

    // Kdo dřív překročil pracovní dobu, dostane ARO #1. Sály bez zapsaného
    // času (těsně po detekci) mají shodný klíč — rozhodne jméno, aby pořadí
    // nekmitalo mezi rerendery.
    return overtimeList.sort((a, b) =>
      a.enteredAt - b.enteredAt || a.roomName.localeCompare(b.roomName, getAppLocale()),
    );
  }, [rooms, currentTime, getAppLanguage()]);

  // A viewer never chooses the value/date to persist. Reconcile from fresh
  // server data and its clock; contradictory/stale clients cannot toggle it.
  const reconcileAro = useMemo(() => createAroReconciler(async (roomId) => {
    const response = await fetch('/api/rooms/aro-overtime', {
      method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomId, hospitalId: activeHospitalId }),
    });
    if (!response.ok) throw new Error('ARO reconciliation failed');
  }), [activeHospitalId, tokenRevision, getAppLanguage()]);

  useEffect(() => {
    if (!isLiveDay || hospitalLoading || permissionsLoading || !activeHospitalId) return;
    const overtimeIds = new Set(aroOvertimeRooms.map(room => room.roomId));
    for (const room of rooms) {
      const inOvertime = overtimeIds.has(room.id);
      if (inOvertime === Boolean(room.aroOvertimeSince)) continue;
      const signature = JSON.stringify([room.stateRevision, inOvertime, room.aroOvertimeSince,
        room.currentStepIndex, room.isEmergency, room.estimatedEndTime, room.weeklySchedule]);
      void reconcileAro(room.id, signature);
    }
  }, [aroOvertimeRooms, rooms, reconcileAro, isLiveDay, hospitalLoading, permissionsLoading, activeHospitalId]);

  const attentionCount = useMemo(() => {
    const flagged = new Set(aroOvertimeRooms.map((room) => room.roomId));
    rooms.forEach((room) => {
      if (roomRequiresAttention(room)) flagged.add(room.id);
    });
    return flagged.size;
  }, [aroOvertimeRooms, rooms, roomRequiresAttention, getAppLanguage()]);
  
  // Calculate shift line positions (as percentage of 24-hour view from 7:00)
  // These are no longer used but kept for reference
  // const shiftStartPercent = 0;
  // const shiftEndPercent = ((SHIFT_END_HOUR - TIMELINE_START_HOUR) / TIMELINE_HOURS) * 100;

  // Get remaining time for room
  const getRemainingTime = (room: OperatingRoom): string => {
    if (room.currentStepIndex >= 6) return '';
    if (!room.estimatedEndTime && !room.currentProcedure?.estimatedDuration) return '';
    
    let endTime: Date;
    if (room.estimatedEndTime) {
      endTime = new Date(room.estimatedEndTime);
    } else if (room.currentProcedure?.startTime && room.currentProcedure?.estimatedDuration) {
      const startDate = parseTimeToDate(room.currentProcedure.startTime);
      endTime = new Date(startDate.getTime() + room.currentProcedure.estimatedDuration * 60 * 1000);
    } else {
      return '';
    }
    
    const remainingMs = endTime.getTime() - currentTime.getTime();
    
    // Pokud čas přesáhl odhad ale výkon stále probíhá (currentStepIndex < 6), zobrazíme překročený čas
    if (remainingMs <= 0) {
      // Výkon stále běží - zobrazíme záporný čas (překročení)
      const overMs = Math.abs(remainingMs);
      const overHours = Math.floor(overMs / (1000 * 60 * 60));
      const overMinutes = Math.floor((overMs % (1000 * 60 * 60)) / (1000 * 60));
      return `-${overHours}h ${overMinutes < 10 ? '0' : ''}${overMinutes}m`;
    }
    
    const hours = Math.floor(remainingMs / (1000 * 60 * 60));
    const minutes = Math.floor((remainingMs % (1000 * 60 * 60)) / (1000 * 60));
    
    return `+${hours}h ${minutes < 10 ? '0' : ''}${minutes}m`;
  };

  // Format date
  const formatDate = (date: Date) => {
    return date.toLocaleDateString(getAppLocale(), {
      weekday: "short",
      day: "numeric",
      month: "short",
    });
  };

  // Count active rooms for numbering

  const timelineControls = (
    <TimelineCommandBar
      showToolsMenu={showToolsMenu}
      setShowToolsMenu={setShowToolsMenu}
      isFullscreen={isFullscreen}
      toggleFullscreen={toggleFullscreen}
      attentionCount={attentionCount}
      setShowHistory={setShowHistory}
      setShowAttention={setShowAttention}
      setShowSimulator={setShowSimulator}
      setShowForecast={setShowForecast}
      setShowPhaseOptimizer={setShowPhaseOptimizer}
      setShowFingerprint={setShowFingerprint}
      setShowStats={setShowStats}
      tone={timelineTone}
      onSwitchTone={switchTimelineTone}
    />
  );
  const aroCountLabel = `${aroOvertimeRooms.length} ${aroOvertimeRooms.length === 1 ? 'sál' : aroOvertimeRooms.length < 5 ? 'sály' : 'sálů'}`;
  const iosStatusControls = (
    <div className="timeline-ios-status-actions" aria-label={tr("Stav provozu")}>
      <button type="button"
        className="timeline-ios-status-button timeline-aro-status"
        aria-label={tr(aroOvertimeRooms.length ? `ARO přesah: ${aroCountLabel}. Otevřít přehled.` : 'ARO status: v pořádku. Otevřít přehled.')}
        title={tr(aroOvertimeRooms.length ? `ARO přesah · ${aroCountLabel}` : 'ARO status · V pořádku')}
        data-state={aroOvertimeRooms.length ? 'warning' : 'ready'}
        onClick={() => setShowAroPopup(true)}>
        {tr(aroOvertimeRooms.length ? <AlertTriangle size={18} aria-hidden="true" /> : <CheckCircle size={18} aria-hidden="true" />)}
        {tr(aroOvertimeRooms.length > 0 && <span className="timeline-ios-status-count" aria-hidden="true">{tr(aroOvertimeRooms.length)}</span>)}
        <span className="timeline-aro-status__label">{tr("ARO STATUS")}</span>
      </button>
      {tr(acuteEnabled && <AcuteTimelineStatusTile compact count={acuteRequests.length} unassignedCount={unassignedAcuteCount}
        error={acute.error} loading={acute.loading} onOpen={onOpenAcuteRequests} />)}
    </div>
  );
  const datedTools = <div className="timeline-ios-header-actions timeline-dated-actions">
    <button type="button" className="timeline-tool-button" data-caption={tr("Historie")} aria-label={tr("Historie")} title={tr("Vybrat den")} onClick={() => setShowHistory(true)}><CalendarDays size={25} aria-hidden="true" /></button>
    <button type="button" className="timeline-tool-button" data-caption={tr("Obrazovka")} aria-label={tr("Režim celé obrazovky (TV)")} title={tr("TV režim")} onClick={toggleFullscreen}><Maximize2 size={25} aria-hidden="true" /></button>
    <button type="button" className="timeline-tool-button timeline-tone-button" data-caption={tr("Vzhled")} aria-label={tr(timelineTone === 'dark' ? 'Přepnout na světlý vzhled' : 'Přepnout na tmavý vzhled')} title={tr("Změna vzhledu")} onClick={switchTimelineTone}>{timelineTone === 'dark' ? <Sun size={25} aria-hidden="true" /> : <Moon size={25} aria-hidden="true" />}</button>
  </div>;
  const changeTimelineDay = (key: string | null) => {
    setSelectedDayKey(key === operationalWindow.fromDate ? null : key);
    setHoveredOp(null); setShowToolsMenu(false);
  };
  const iosDayNavigation = <TimelineDayMenu dateKey={viewDayKey} todayKey={operationalWindow.fromDate}
    live={isLiveDay} future={isFutureDay} loading={datedData.loading} error={datedData.error}
    onChange={changeTimelineDay} onRefresh={() => { void datedData.refresh(); }} />;
  const datedHeadingLabel = isLiveDay ? '' : ` · ${timelineDateFromKey(viewDayKey)?.toLocaleDateString(getAppLocale(), { day: 'numeric', month: 'numeric', year: 'numeric' })}`;

  return (
    <div
      ref={moduleRootRef}
      tabIndex={isFullscreen ? -1 : undefined}
      data-timeline-tone={timelineTone}
      data-timeline-view={showLevels ? 'levels' : undefined}
      className={'timeline-module-root w-full h-full text-white overflow-hidden flex flex-col relative antialiased' + (isFullscreen ? ' app-timeline-background timeline-tv-mode' : '')}
      style={{
        WebkitFontSmoothing: 'antialiased',
        MozOsxFontSmoothing: 'grayscale',
        textRendering: 'optimizeLegibility',
      }}
    >
      {/* Room Detail Popup */}
      <AnimatePresence>
        {tr(detailRoom && (mobilePhaseDetail ? <MobileTimelineRoomDetail key={detailRoom.id}
          room={detailRoom} statuses={activeStatuses} onClose={closeRoomDetail} cycleEndedAt={selectedCycleEndTime} /> : (
          <RoomDetailPopup
            key={detailRoom.id}
            room={detailRoom}
            onClose={closeRoomDetail}
            cycleEndedAt={selectedCycleEndTime}
          />
        )))}
        {tr(showAroPopup && (
          <AroOvertimePopup
            isOpen={showAroPopup}
            onClose={() => setShowAroPopup(false)}
            overtimeRooms={aroOvertimeRooms}
            roomsMap={new Map(rooms.map(r => [r.id, r]))}
            currentTime={currentTime}
          />
        ))}


        {/* Detail statistik sálu pro daný den */}
        {tr(statsRoomId && (() => {
          const sr = roomUtilization.rows.find((x) => x.id === statsRoomId);
          if (!sr) return null;
          const efficiency = sr.dailyMetrics.efficiency;
          const col = efficiency === null ? 'rgba(255,255,255,0.4)' : utilColor(efficiency);
          const kpis: { label: string; value: string; color: string }[] = [
            { label: 'Efektivita', value: efficiency === null ? '—' : `${efficiency}%`, color: col },
            { label: 'Cykly ve dni', value: `${sr.operations}`, color: C.cyan },
            { label: 'Obsazeno ve směně', value: sr.utilizationAvailable ? fmtMin(sr.occupiedMinutes) : '—', color: C.textHi },
            { label: 'Pracovní', value: sr.workingMinutes > 0 ? fmtMin(sr.workingMinutes) : '—', color: 'rgba(255,255,255,0.7)' },
            { label: 'Ø délka operace', value: sr.avgOpMin > 0 ? fmtMin(sr.avgOpMin) : '—', color: C.textHi },
            { label: 'Pauza', value: sr.pausedMinutes > 0 ? fmtMin(sr.pausedMinutes) : '—', color: sr.pausedMinutes > 0 ? C.cyan : 'rgba(255,255,255,0.4)' },
          ];
          const measuredByStep = new Map(sr.phases.map((phase) => [phase.stepIndex, phase]));
          const summaryPhases = [
            ...activeStatuses.map((status, index) => {
              const measured = measuredByStep.get(index);
              return {
                name: status.name || `Fáze ${index + 1}`,
                color: status.accent_color || status.color || '#6b7280',
                ms: measured?.ms || 0,
                minutes: measured?.minutes || 0,
              };
            }),
            { name: 'Pauza', color: C.cyan, ms: sr.pausedMs, minutes: sr.pausedMinutes },
          ];
          const summaryTotalMs = summaryPhases.reduce((sum, phase) => sum + phase.ms, 0);
          return (
            <motion.div
              className="timeline-popup-overlay fixed inset-0 z-[120] flex items-center justify-center p-4"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setStatsRoomId(null)}
              role="dialog"
              aria-modal="true"
              aria-label={t("Statistiky sálu {0}", tr(sr.name))}
            >
              <motion.div
                className="timeline-popup-panel timeline-detail-sheet timeline-day-sheet w-full max-h-[calc(100vh-32px)] overflow-y-auto"
                initial={{ scale: 0.96, y: 12 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0.96, y: 12 }}
                onClick={(e) => e.stopPropagation()}
              >
                {/* Hlavička */}
                <div className="timeline-popup-header flex items-center justify-between gap-4 px-5 py-4">
                  <div className="flex flex-col leading-tight min-w-0">
                    <span className="timeline-detail-eyebrow">{tr("Souhrn dne")}</span>
                    <h2 style={{ color: C.textHi }}>
                      {tr(sr.name)}
                      {tr(sr.isEmergency && <span className="ml-2 text-[9px] font-bold uppercase" style={{ color: C.red }}>{tr("NOUZE")}</span>)}
                      {tr(sr.isPaused && <span className="ml-2 text-[9px] font-bold uppercase" style={{ color: C.yellow }}>{tr("PAUZA")}</span>)}
                    </h2>
                    <p className="mt-1 uppercase">
                      {tr(sr.department || 'Operační sál')}{tr(" · statistiky pro ")}{tr(new Date(viewDayWindow.startMs).toLocaleDateString(getAppLocale(), { day: 'numeric', month: 'long', year: 'numeric' }))}
                    </p>
                  </div>
                  <button
                    onClick={() => setStatsRoomId(null)}
                    aria-label={tr("Zavřít")}
                    className="timeline-popup-close w-9 h-9 flex items-center justify-center transition-colors flex-shrink-0"
                  >
                    <X className="w-4 h-4 text-white/60" />
                  </button>
                </div>

                {/* Stejná kompaktní karta jako detail cyklu: souhrn a seznam
                    fází s plnými názvy, naměřeným časem a podílem. */}
                <div className="px-5 pt-4 pb-1">
                  <div className="timeline-popup-journey-heading flex items-end justify-between mb-4">
                    <div>
                      <p className="timeline-popup-journey-title">{tr("Zastoupení fází")}</p>
                    </div>
                    <span className="timeline-popup-journey-count tabular-nums">
                      {tr("Celý den")}</span>
                  </div>

                  <section className="timeline-popup-journey" aria-label={tr("Zastoupení fází za celý den")}>
                    <div className="timeline-popup-journey-summary">
                      <div>
                        <span className="timeline-popup-section-title">{tr("Celý den")}</span>
                        <div className="mt-2 flex items-baseline gap-2.5">
                          <strong style={{ color: C.textHi }}>{tr(sr.operations)}</strong>
                          <span style={{ color: C.cyan }}>{tr(sr.operations === 1 ? 'cyklus' : 'cykly')}</span>
                        </div>
                        <p className="mt-2 text-[11px]" style={{ color: 'rgba(255,255,255,0.38)' }}>
                          {tr(fmtMin(Math.round(summaryTotalMs / 60000)))}{tr(" naměřeno")}</p>
                      </div>

                      <div>
                        <div className="mb-2.5 flex items-center justify-between">
                          <span className="timeline-popup-section-title">{tr("Podíl fází včetně pauzy")}</span>
                          <span className="text-[10px] font-mono" style={{ color: 'rgba(255,255,255,0.3)' }}>100 %</span>
                        </div>
                        <div className="timeline-popup-data-bar flex h-3 w-full overflow-hidden gap-px p-px">
                          {tr(summaryPhases.map((phase, index) => {
                            const share = summaryTotalMs > 0 ? (phase.ms / summaryTotalMs) * 100 : 0;
                            if (share <= 0) return null;
                            return (
                              <motion.div
                                key={`${phase.name}-${index}`}
                                title={t("{0} · {1} % · {2} min", tr(phase.name), tr(formatFixed(share, 1)), tr(phase.minutes))}
                                className="h-full"
                                style={{ width: `${share}%`, minWidth: 4, background: phase.color }}
                                initial={{ scaleX: 0, opacity: 0 }}
                                animate={{ scaleX: 1, opacity: 1 }}
                                transition={{ delay: index * 0.05, duration: 0.45 }}
                              />
                            );
                          }))}
                        </div>
                      </div>
                    </div>

                    <ol className="timeline-popup-phase-roadmap" aria-label={tr("Fáze za celý den")}>
                      {tr(summaryPhases.map((phase, index) => {
                        const share = summaryTotalMs > 0 ? (phase.ms / summaryTotalMs) * 100 : 0;
                        const merged = phase.minutes > 0;
                        return (
                          <li key={`${phase.name}-${index}`} className="timeline-popup-phase-roadmap-step">
                            <span
                              className="timeline-popup-phase-roadmap-marker"
                              style={{
                                borderColor: merged ? `${phase.color}66` : 'rgba(255,255,255,0.12)',
                                background: merged ? phase.color : 'rgba(255,255,255,0.03)',
                                color: merged ? getReadableTextColor(phase.color) : 'rgba(255,255,255,0.55)',
                              }}
                            >
                              {tr(index + 1)}
                            </span>
                            <span className="timeline-popup-phase-roadmap-status">
                              {tr(merged ? 'Změřeno' : 'Bez záznamu')}
                            </span>
                            <strong className="timeline-popup-phase-roadmap-name">{tr(phase.name)}</strong>
                            <span
                              className="timeline-popup-phase-roadmap-share"
                              style={{ color: merged ? phase.color : 'rgba(255,255,255,0.3)' }}
                            >
                              {tr(formatFixed(share, 1))} %
                            </span>
                            <span className="timeline-popup-phase-roadmap-time">{tr(phase.minutes)}{tr(" min")}</span>
                          </li>
                        );
                      }))}
                    </ol>
                  </section>
                </div>

                {/* Klíčové hodnoty dne — stejný pás jako patička detailu fáze. */}
                <dl className="timeline-popup-facts relative z-10 mx-5 mb-5 mt-4">
                  {tr(kpis.map((k, i) => (
                    <div key={i} className="timeline-popup-fact">
                      <div className="min-w-0">
                        <dt>{tr(k.label)}</dt>
                        <dd className="tabular-nums" style={{ color: k.color }}>{tr(k.value)}</dd>
                      </div>
                    </div>
                  )))}
                </dl>
              </motion.div>
            </motion.div>
          );
        })())}
      </AnimatePresence>

      {/* Prognóza kapacity & Statistiky dne — samostatné popupy s vlastní AnimatePresence */}
      <CapacityForecast
        isOpen={showForecast}
        onClose={() => setShowForecast(false)}
        rooms={rooms}
        currentTime={currentTime}
      />
      <DayStatistics
        isOpen={showStats}
        onClose={() => setShowStats(false)}
        rows={roomUtilization.rows}
        totals={roomUtilization.totals}
        kpis={orKpis}
        onSelectRoom={(id) => setStatsRoomId(id)}
      />
      <PhaseFingerprint
        isOpen={showFingerprint}
        onClose={() => setShowFingerprint(false)}
        rows={roomUtilization.rows}
      />
      <AttentionFeed
        isOpen={showAttention}
        onClose={() => setShowAttention(false)}
        rooms={rooms}
        currentTime={currentTime}
        warningsByRoom={warningsByRoom}
        planAvailable={plannedSchedules !== null && plannedSchedules !== undefined}
        onSelectRoom={(id) => { setShowAttention(false); openLiveRoom(id); }}
      />
      <PhaseOptimizer
        isOpen={showPhaseOptimizer}
        onClose={() => setShowPhaseOptimizer(false)}
        rows={roomUtilization.rows}
        onSelectRoom={(id) => { setShowPhaseOptimizer(false); setStatsRoomId(id); }}
      />
      <Dialog.Root open={showHistory} onOpenChange={setShowHistory}>
        <Dialog.Portal container={moduleRootRef.current}>
          <Dialog.Overlay className="timeline-calendar-overlay" />
          <Dialog.Content className="timeline-calendar-dialog" aria-describedby={undefined}>
            <Dialog.Title className="sr-only">{tr("Historie a kalendář časové osy")}</Dialog.Title>
            <Dialog.Close className="timeline-calendar-close" aria-label={tr("Zavřít kalendář")}><X size={18} /></Dialog.Close>
            {tr(iosDayNavigation)}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <DelaySimulator
        isOpen={showSimulator}
        onClose={() => setShowSimulator(false)}
        rooms={rooms}
        currentTime={currentTime}
      />

      {/* Shared read-only preview for live and completed cycles, also in fullscreen. */}
      <AnimatePresence>
        {tr(!detailRoom && !statsRoomId && hoveredOp && (
          <TimelineOperationTooltip
            key={`${hoveredOp.room.id}:${hoveredOp.completed?.startedAt || 'live'}`}
            hovered={hoveredOp}
            activeStatuses={activeStatuses}
            statusByOrderIndex={statusByOrderIndex}
            remainingTime={hoveredOp.completed ? '' : getRemainingTime(hoveredOp.room)}
          />
        ))}
      </AnimatePresence>

      {/* ======== MOBILE VIEW (md:hidden) — redesigned ======== */}
      <div className="timeline-mobile-workspace contents" inert={mobilePhaseDetail && Boolean(detailRoom)} aria-hidden={mobilePhaseDetail && detailRoom ? true : undefined}>
      <MobileTimelineView
        rooms={sortedRooms}
        warningsByRoom={warningsByRoom}
        currentSpecialties={currentSpecialties}
        activeStatuses={activeStatuses}
        currentTime={currentTime}
        stats={stats}
        onSelectRoom={openLiveRoom}
        acuteRequests={acuteRequests}
        acuteCycleLinks={acuteCycles.links}
        acuteEnabled={acuteEnabled}
        acuteError={acute.error}
        acuteLoading={acute.loading}
        onOpenAcuteRequests={onOpenAcuteRequests}
        onOpenAcuteRoom={onOpenAcuteRoom}
      />
      </div>

      {/* ======== DESKTOP VIEW (hidden on mobile) ======== */}
      <div
        className="app-module-content timeline-desktop-workspace hidden md:flex md:flex-col md:flex-1 md:min-h-0 md:overflow-hidden"
      >

      {/* Standard appearance shares the heading with the other desktop modules. */}
      <div
        className="timeline-standard-header sticky top-0 z-40 flex-shrink-0"
        style={{
          background: 'transparent',
        }}
      >
        <div className="timeline-header-inner">

          {/* Název vlevo, responzivní nástroje a provozní stav vpravo. */}
          <div className="timeline-commandbar relative grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 xl:gap-3">

            <ModulePageHeading showClock={false} icon={GanttChart} kicker={tr(isLiveDay ? "OPERATINGROOM CONTROL" : `${isFutureDay ? "PLÁN" : "ZÁZNAM"}${datedHeadingLabel}`)} title={tr("ČASOVÁ")} mutedTitle={tr("OSA")} />
            <div className="timeline-page-actions">{tr(isLiveDay ? timelineControls : datedTools)}</div>

            <div className="timeline-page-clock">{tr(isLiveDay && iosStatusControls)}<LiveClock /></div>
          </div>
        </div>
      </div>

      {/* ======== Main Timeline ======== */}
      <div className="timeline-calendar-layout">
      {/* Světlý vzhled živého dne: sály jako svislé sloupce dne („Hladiny"). */}
      {showLevels ? <TimelineLevels rooms={displayRooms} activeStatuses={activeStatuses} currentTime={currentTime}
        dayWindowStartMs={dayWindowStartMs} rows={roomUtilization.rows} totals={roomUtilization.totals}
        statusFilter={statusFilter} setStatusFilter={setStatusFilter} getRemainingTime={getRemainingTime}
        openLiveRoom={openLiveRoom} openCompletedCycle={openCompletedCycle} setStatsRoomId={setStatsRoomId}
        currentSpecialties={currentSpecialties} /> : <>
      <div data-visible-start={new Date(visibleRange.startMs).toISOString()} data-visible-end={new Date(visibleRange.endMs).toISOString()} className="timeline-scheduler-shell flex min-h-0 flex-1 flex-col overflow-hidden rounded-[10px] relative z-10"
        // Poloha „teď" v okně osy (0–1) pro světlý vzhled: průběh dne na pravítku a tón uplynulé části.
        style={isLiveDay && nowPercent >= 0 && nowPercent <= 100 ? { '--tl-now': nowPercent / 100 } as React.CSSProperties : undefined}>

        {/* Time Axis Header — tmavší pás nad řádky; vnější hranu kreslí shell */}
            <TimelineAxisHeader
              isFullscreen={isFullscreen}
              zoom={zoom}
              TIME_MARKERS={TIME_MARKERS}
              TIMELINE_HOURS={axisHours}
              axisWidth={axisWidth}
              nowMs={isLiveDay ? operationalTimeMs : undefined}
              windowStartMs={visibleRange.startMs}
              datedMode={isLiveDay ? undefined : isFutureDay ? 'planned' : 'recorded'}
              dayLabel={timelineDateFromKey(viewDayKey)?.toLocaleDateString(getAppLocale(), { day: 'numeric', month: 'numeric', year: 'numeric' })}
              statusFilter={statusFilter}
              setStatusFilter={setStatusFilter}
              timelineRef={timelineRef}
            />

        {/* Navigační minimapa se objeví jen při přiblížení a nezabírá místo v základním zobrazení. */}
        {tr(zoom > 1 && (
          <div
            className="flex flex-shrink-0 items-center h-11"
            style={{
              background: 'var(--tl-minimap-surface, rgba(6,15,24,0.93))',
              borderLeft: `1px solid ${C.borderStrong}`,
              borderRight: `1px solid ${C.borderStrong}`,
              borderTop: `1px solid ${C.border}`,
            }}
          >
            <div
              className="h-full px-4 flex items-center justify-between gap-3 shrink-0"
              style={{ width: ROOM_LABEL_WIDTH_CSS, minWidth: ROOM_LABEL_WIDTH_CSS, borderRight: `1px solid ${C.border}` }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Crosshair className="w-3.5 h-3.5 shrink-0" style={{ color: C.cyan }} />
                <div className="min-w-0">
                  <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-white/55">{tr("Navigace dne")}</p>
                  <p className="text-[8px] text-white/28 truncate">{tr("Kliknutím posuňte výřez")}</p>
                </div>
              </div>
              <span className="text-[10px] font-semibold tabular-nums" style={{ color: C.cyan }}>{tr(formatFixed(zoom, 1))}{tr("×")}</span>
            </div>
            <div className="flex-1 px-3">
              <TimelineMinimap
                lanes={minimapLanes}
                nowPct={nowPercent}
                containerRef={rowsContainerRef}
                axisRef={timelineRef}
                zoom={zoom}
              />
            </div>
            <div style={{ width: UTILIZATION_WIDTH_CSS, flexShrink: 0 }} />
          </div>
        ))}

        {/* Room Rows Container */}
        <div
          className="flex-1 min-h-0 overflow-x-auto overflow-y-auto timeline-scroll"
          data-tour="tl-canvas"
          style={{
            // Společný podklad nese shell — zde jen průhledná plocha
            // bez vlastního rámečku, aby se hrany nezdvojovaly.
            background: 'transparent',
          }}
          ref={rowsContainerRef}
          onScroll={(e) => {
            // Synchronizace horizontálního scrollu řádk�� s časovou osou nahoře
            if (timelineRef.current) timelineRef.current.scrollLeft = e.currentTarget.scrollLeft;
          }}
        >
          <div
            className={`timeline-rows-canvas relative ${density === 'auto' ? 'h-full' : 'min-h-full'}`}
            ref={scrollContainerRef}
            style={{
              width: `calc((100% - ${ROOM_LABEL_WIDTH_CSS} - ${UTILIZATION_WIDTH_CSS}) * ${zoom} + ${ROOM_LABEL_WIDTH_CSS} + ${UTILIZATION_WIDTH_CSS})`,
              minWidth: '100%',
              // Dedicated proposed lanes cannot squeeze actual room rows below
              // their established minimum. Short displays retain vertical access.
              minHeight: density === 'auto'
                ? 0 : undefined,
              background: 'transparent',
              transition: 'width 0.25s ease, min-width 0.25s ease',
            }}
          >
            {/* Denní pásy (RÁNO/DEN/VEČER/NOC) odstraněny — jednotný tmavý podklad,
                o vizuální rytmus se stará jen hodinová mřížka. */}

            {/* Pravítko a ukazatel času sdílejí vodorovné hranice mřížky. */}
            <div className="absolute inset-y-0 pointer-events-none" style={{ left: ROOM_LABEL_WIDTH_CSS, right: UTILIZATION_WIDTH_CSS }}>
              {tr(isLiveDay && nowPercent >= 0 && nowPercent <= 100 && (
                <div
                  className="timeline-now-marker absolute inset-y-0 z-30"
                  style={{ left: `${nowPercent}%` }}
                >
                  {/* „Teď" používá modrotyrkysovou linku scheduleru; výstražné barvy
                      tak zůstávají vyhrazené pro provozní rizika. */}
                  <div
                    className="timeline-now-rule absolute left-0 inset-y-0 w-[2px] -translate-x-1/2"
                    style={{
                      background: `linear-gradient(to bottom, ${C.now}, ${C.primary})`,
                      boxShadow: `0 0 12px ${C.now}42`,
                    }}
                  />
                  {/* Bod „teď". Dřív pulzoval ve smyčce bez konce — na sálovém
                      monitoru, který běží nepřetržitě, to znamená vykreslování,
                      které se nikdy nezastaví. Linka se navíc sama posouvá, takže
                      o pohyb nepřijdeme. Statický bod v prstenci ho nahradí. */}
                  <div
                    className="timeline-now-dot absolute left-0 top-[2px] -translate-x-1/2 w-2.5 h-2.5 rounded-full"
                    style={{
                      background: C.now,
                      boxShadow: `0 0 0 3px ${C.now}26, 0 0 12px ${C.now}80`,
                    }}
                  />
                  <time
                    className="timeline-now-chip absolute left-0 top-0 -translate-x-1/2 rounded-lg px-2.5 py-1 whitespace-nowrap text-[10px] font-bold font-mono tabular-nums leading-none"
                    dateTime={currentTime.toISOString()}
                    aria-label={t("Aktuální čas: {0}", nowLabel)}
                    style={{
                      color: '#06111A',
                      background: `linear-gradient(135deg, ${C.now}, ${C.primary})`,
                      boxShadow: `0 5px 16px ${C.primary}38`,
                    }}
                  >
                    {nowLabel}
                  </time>
                </div>
              ))}

              {/* Hour grid overlay — jemná svislá hodinová mřížka přes řádky, sladěná s časovou osou */}
              <div className="timeline-hour-grid absolute inset-0 z-20">
                {tr(TIME_MARKERS.slice(0, -1).map((hour, i) => {
                  const leftPct = (hour * 100) / axisHours;
                  const widthPct = (TIME_MARKERS[i + 1] - hour) * 100 / axisHours;
                  const actualHour = new Date(visibleRange.startMs + hour * 3600_000).getHours();
                  const displayHour = actualHour % 24;
                  const isMajorHour = displayHour % 3 === 0;
                  return (
                    <div
                      key={`grid-${hour}-${i}`}
                      className="absolute top-0 bottom-0"
                      style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                    >
                      {/* Pozadí mřížky je jednotné — bez nočního ztmavení i bez
                          zvýraznění aktuální hodiny (na přání jednotný vzhled). */}
                      <div
                        className="absolute left-0 top-0 bottom-0 w-px"
                        style={{
                          background: isMajorHour
                            ? 'rgba(255, 255, 255, 0.06)'
                            : 'rgba(255, 255, 255, 0.022)',
                        }}
                      />
                      {/* Sub-hodinové dílky — objeví se až při zoomu, kdy mají smysl:
                          zoom ≥ 2 → půlhodiny, zoom ≥ 3 → čtvrthodiny */}
                      {tr(zoom >= 2 && (
                        <div
                          className="absolute top-0 bottom-0 w-px"
                          style={{ left: '50%', background: 'rgba(148, 163, 184, 0.045)' }}
                        />
                      ))}
                      {tr(zoom >= 3 && (
                        <>
                          <div
                            className="absolute top-0 bottom-0 w-px"
                            style={{ left: '25%', background: 'rgba(148, 163, 184, 0.03)' }}
                          />
                          <div
                            className="absolute top-0 bottom-0 w-px"
                            style={{ left: '75%', background: 'rgba(148, 163, 184, 0.03)' }}
                          />
                        </>
                      ))}
                    </div>
                  );
                }))}
              </div>
            </div>

            {/* Room Rows */}
            <div className={`timeline-rows relative z-10 flex flex-col gap-0 ${density === 'auto' ? 'h-full' : ''}`}
              style={{ '--tl-row-height': `${rowHeight}px` } as React.CSSProperties}>
            {tr(displayedRows.length === 0 && !datedData.loading && !datedData.error && (
              <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
                <Search className="w-6 h-6 text-white/25" />
                <p className="text-sm text-white/50">{tr("Žádné sály neodpovídají filtru")}</p>
                <button
                  onClick={() => setStatusFilter('all')}
                  className="text-xs font-medium px-3 py-1 rounded-md transition-colors"
                  style={{ color: C.cyan, background: `${C.cyan}14`, border: `1px solid ${C.cyan}30` }}
                >
                  {tr("Zrušit filtr")}</button>
              </div>
            ))}
            {tr(!isLiveDay && <TimelineDatedRows pauseIntervalsByRoom={pauseIntervalsByRoom} utilizationRows={roomUtilization.rows} onStatistics={setStatsRoomId} rooms={datedDisplayRooms} records={visibleDatedRecords} window={{ ...viewDayWindow, ...visibleRange, hours: axisHours }}
              statuses={activeStatuses} density={density} rowHeight={rowHeight} future={isFutureDay}
              loading={datedData.loading} error={datedData.error} setHovered={setHoveredOp} onCompleted={openCompletedCycle} />)}
            {isLiveDay && displayRooms.map((room, roomIndex) => (
              <React.Fragment key={room.id}>
              <TimelineRoomRow
                key={room.id}
                room={room}
                pauseIntervals={pauseIntervalsByRoom.get(room.id)}
                acuteCycleLinks={acuteCycles.links}
                warnings={warningsByRoom.get(room.id) ?? []}
                roomIndex={roomIndex}
                currentTime={currentTime}
                dayWindowStartMs={dayWindowStartMs}
                TIMELINE_HOURS={TIMELINE_HOURS}
                rowHeight={rowHeight}
                density={density}
                showSummary={showSummary}
                activeStatuses={activeStatuses}
                statusByOrderIndex={statusByOrderIndex}
                currentSpecialties={currentSpecialties}
                roomUtilization={roomUtilization}
                getTimePercentForTimeline={getTimePercentForTimeline}
                getOperationPosition={getOperationPosition}
                getRemainingTime={getRemainingTime}
                utilColor={utilColor}
                openLiveRoom={openLiveRoom}
                openCompletedCycle={openCompletedCycle}
                setStatsRoomId={setStatsRoomId}
                setHoveredOp={setHoveredOp}
              />
              {(acuteProposalsByRoom.get(room.id) ?? []).map(proposal => (
                <AcuteProposalLane key={proposal.request.id} proposal={proposal} roomName={room.name}
                  roomWarning={room.isEmergency ? 'Sál ve stavu nouze' : room.isLocked ? 'Sál uzamčen' : undefined}
                  onOpen={onOpenAcuteRoom ? () => onOpenAcuteRoom(proposal.request) : onOpenAcuteRequests} />
              ))}
              </React.Fragment>
            ))}
            </div>
          </div>
        </div>
      </div>

      {tr(isLiveDay && <TimelineDayOverview rows={roomUtilization.rows} totals={roomUtilization.totals} />)}
      </>}
      </div>{/* end calendar layout */}
      </div>{/* end desktop wrapper */}
    </div>
  );
}

// Memoized export — TimelineModule je drahý (1500+ řádků s framer-motion animacemi
// a iterací nad rooms × hours). Default shallow compare zajistí, že když App.tsx
// re-renderuje z nesouvisejícího důvodu (otevření modalu, změna current view),
// TimelineModule re-render přeskoč��. Re-renderne se jen když se reálně změní `rooms`.
const TimelineModule = React.memo(TimelineModuleImpl);
export default TimelineModule;
