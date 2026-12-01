
// i18n-presentation-enabled
import { t, tr } from '../lib/i18n/translate';
import { getAppLocale, getAppLanguage, weekdayLabel } from '../lib/i18n/language';
import { useAppLanguage } from '../contexts/LanguageContext';
import React, { useState, useMemo, useEffect, useCallback, useRef, memo } from 'react';
import dynamic from 'next/dynamic';
import * as Dialog from '@radix-ui/react-dialog';
import { BarChart3, Printer, FileDown, Sheet, LayoutGrid, PieChart, Clock3, ClipboardList, Gauge, DoorOpen, TriangleAlert, Building2, CalendarDays, Hourglass, SlidersHorizontal, RefreshCw, Activity, BookOpen, Bell, List, Smartphone, Cpu, Globe, ChartColumn, ListChecks } from 'lucide-react';
import { OperatingRoom, RoomStatus } from '../types';
// Step durations now calculated from real database history
import { useWorkflowStatusesContext } from '../contexts/WorkflowStatusesContext';
import { useIsMobileDark } from '../hooks/useIsMobileDark';
import { aggregateRoomStatistics, useStatisticsData } from '../hooks/useStatisticsData';
import { useStatisticsPerformance } from '../hooks/useStatisticsPerformance';
import { scopeStatisticsRooms, statisticsDayWindow, statisticsPeriodWindow, STATISTICS_ROOM_SCOPE_NOTE } from '../lib/statistics-room-scope';
import { useMediaQuery } from '../hooks/useMediaQuery';
import {
  MobileCard,
  MobileModuleHeader,
  MobilePillTabs,
  MobileSectionLabel,
} from './mobile/MobileShell';
// Čitelné grafy v jazyce aplikace (náhrada nečitelných recharts vizualizací)
import { ScatterGrid, GlassCalendar } from './statistics/AppCharts';
import type { InsightItem, OrbitItem } from './statistics/AppCharts';
import ModulePageHeading from './ModulePageHeading';
import LiveClock from './LiveClock';
import './mobile/mobile-settings-orbit.css';
import './mobile/mobile-secondary-orbit.css';
import { StatisticsNavigation, statisticsNavigationTab, type StatisticsTab } from './statistics/StatisticsNavigation';
import { StatisticsReportContext } from './statistics/StatisticsReportContext';
import { openStatisticsPrintReport, type StatisticsReport } from '../lib/statistics-print';
import { downloadStatisticsCsv } from '../lib/statistics-csv';
import StatisticsTrendStrip from './StatisticsTrendStrip';
import { useHospital } from '../contexts/HospitalContext';
import { useRoomSpecialtySchedule } from '../hooks/useRoomSpecialtySchedule';
import { useNowMinuteMs } from '../hooks/useSharedClock';
import { roomScheduleSlotAt } from '../lib/room-specialty';
import { getPeriodStart } from '../lib/statistics-room-activity';
import { countOperationsByScheduledSpecialty } from '../lib/statistics-scheduled-specialties';
import './mobile/mobile-statistics.css';
import './statistics/statistics-toolbar.css';
import './statistics/statistics-astra.css';
import './statistics/statistics-astra-dark.css';
import './statistics/statistics-glass.css';
import { AstraToneSwitch, useAstraTone } from './statistics/AstraAppearance';
import { Period, getRoomWorkingHours, getRoomWorkingMinutes, calculateAvgStepDurations, calculateWorkflowDistribution, calculateRoomWorkflowDistribution, getRoomTotalWorkingMinutes, countOperationsInWorkingHours, calculateRoomUtilization, dayBounds, operationalToday, operationalDayKey, weekdayIndex, getRoomWorkingMinutesForDate, buildDayOperationIntervals, calculateActiveMinutesForDay, countOperationsForDay, calculateRoomUtilizationForDay, calculatePausedMinutesForDay, calculateOvertimeMinutesForDay, isIdleStatusName, fmtDurationMin, formatDayLabel, formatRoomWorkingHours, Seg } from '../lib/statistics-room-activity';
import { elapsedShiftMetrics } from '../lib/room-daily-metrics';
import { timelineDateFromKey, timelineDateKey } from '../lib/timeline-day';
import { C } from './statistics/statistics-theme';
import { roomCurrentState, roomStatusColor, Card, SectionLabel } from './statistics/StatisticsPrimitives';
import { RoomDetailPanel } from './statistics/RoomActivityPanels';
import { RoomMetricsTable, type RoomMetricsRow } from './statistics/RoomMetricsTable';
import { OverviewRoomCards } from './statistics/OverviewRoomCards';
import { OverviewMetricList } from './statistics/OverviewMetricList';
import { OverviewDayCourse, type DayCourseRoom } from './statistics/OverviewDayCourse';
import { workingSpan } from '../lib/statistics-day-course';
import { buildStatisticsDayReport, type StatisticsDayReportView, type StatisticsDayView } from '../lib/statistics-day-report';
import { OverviewDaySeries, OverviewMeasures, OverviewMeter, OverviewRoomBars, OverviewRoomTicks, OverviewStartHours } from './statistics/OverviewDayMetrics';
import { OverviewPhaseTable } from './statistics/OverviewPhaseTable';
import { OverviewRoomOperations, type RoomOperation } from './statistics/OverviewRoomOperations';
import { OverviewEntryErrors } from './statistics/OverviewEntryErrors';
import type { FinanceHeader, FinanceSection } from './statistics/FinanceDashboard';
import type { TabHeader } from './statistics/tab-dashboard';
import overviewStyles from './statistics/overview-calendar.module.css';
import { OverviewWorkingHours } from './statistics/OverviewWorkingHours';
import StatisticsExportDialog from './statistics/StatisticsExportDialog';
import { StatisticsDayExportDialog } from './statistics/StatisticsDayExportDialog';
import { StatisticsPhaseFilterContext } from './statistics/StatisticsPhaseFilterContext';
import { filterStatisticsPhaseDurations, statisticsPhaseFilterNote } from '../lib/statistics-phase-filter';
import { StatisticsPreloader } from './statistics/StatisticsPreloader';
import { aggregateStatisticsProgress } from '../lib/statistics-loading-progress';
import { statisticsDayPhaseSummary, statisticsDayPhasesByRoom } from '../lib/statistics-day-phases';
import { roomEntryErrors } from '../lib/statistics-entry-errors';
import { PAUSE_LABEL, UNKNOWN_PHASE_COLOR, UNRECORDED_LABEL, roomPauseIntervals, splitPhasesByPauses, phaseColumns, statusColorLookup, type PhaseSegment } from '../lib/statistics-room-operations';
/** Vytížení dnů v kalendáři je neutrální, barvu si nechávají jen statusy a stavy. */
const FINANCE_SECTIONS = [
  { value: 'rooms', label: 'Sály', Icon: LayoutGrid },
  { value: 'phases', label: 'Fáze', Icon: PieChart },
  { value: 'losses', label: 'Prostoje', Icon: Hourglass },
  { value: 'departments', label: 'Oddělení', Icon: Building2 },
  { value: 'days', label: 'Denní vývoj', Icon: CalendarDays },
] as const;
const DAY_REPORT_VIEWS: Record<StatisticsDayView, string> = {
  rooms: 'Sály', summary: 'Souhrn dne', metrics: 'Časové metriky', errors: 'Chybné zadání',
};
/** Sekce ostatních záložek ve vzhledu Přehledu; přepíná je hlavička, počty hlásí záložka. */
const TAB_SECTIONS = {
  saly: { label: 'Sály', group: 'Sekce sálů', sections: [
    { value: 'rooms', label: 'Sály', Icon: LayoutGrid },
    { value: 'phases', label: 'Fáze', Icon: Hourglass },
    { value: 'live', label: 'Živý stav', Icon: Activity },
  ] },
  vykonnost: { label: 'Výkonnost', group: 'Sekce výkonnosti', sections: [
    { value: 'trend', label: 'Vývoj', Icon: ChartColumn },
    { value: 'rooms', label: 'Sály', Icon: LayoutGrid },
    { value: 'quality', label: 'Kvalita měření', Icon: ListChecks },
    { value: 'definitions', label: 'Definice', Icon: BookOpen },
  ] },
  faze: { label: 'Fáze', group: 'Sekce fází', sections: [
    { value: 'cycle', label: 'Cyklus', Icon: RefreshCw },
    { value: 'rooms', label: 'Sály', Icon: LayoutGrid },
    { value: 'live', label: 'Živý stav', Icon: Activity },
    { value: 'reference', label: 'Referenční praxe', Icon: BookOpen },
  ] },
  notifikace: { label: 'Notifikace', group: 'Sekce notifikací', sections: [
    { value: 'types', label: 'Typy', Icon: Bell },
    { value: 'rooms', label: 'Sály', Icon: LayoutGrid },
    { value: 'departments', label: 'Obory', Icon: Building2 },
    { value: 'days', label: 'Vývoj', Icon: CalendarDays },
    { value: 'log', label: 'Evidence', Icon: List },
  ] },
  zarizeni: { label: 'Zařízení', group: 'Sekce zařízení', sections: [
    { value: 'log', label: 'Evidence', Icon: List },
    { value: 'types', label: 'Typy', Icon: Smartphone },
    { value: 'platforms', label: 'Platformy', Icon: Cpu },
    { value: 'browsers', label: 'Prohlížeče', Icon: Globe },
  ] },
} as const;
type SectionTab = keyof typeof TAB_SECTIONS;
const isSectionTab = (tab: string): tab is SectionTab => Object.hasOwn(TAB_SECTIONS, tab);
const OVERVIEW_CALENDAR_ACCENT = '#1c1c1e';
const loadingStatisticsTab = () => <StatisticsPreloader label={tr("Připravuji záložku…")} hint="Načítám její grafické prvky. Počet datových záznamů se teprve zjišťuje." />;
const FinanceTab = dynamic(() => import('./statistics/FinanceTab').then((module) => module.FinanceTab), { ssr: false, loading: loadingStatisticsTab });
const RoomsTab = dynamic(() => import('./statistics/RoomsTab').then((module) => module.RoomsTab), { ssr: false, loading: loadingStatisticsTab });
const PhasesTab = dynamic(() => import('./statistics/PhasesTab').then((module) => module.PhasesTab), { ssr: false, loading: loadingStatisticsTab });
const PerformanceTab = dynamic(() => import('./statistics/PerformanceTab').then((module) => module.PerformanceTab), { ssr: false, loading: loadingStatisticsTab });
const NotificationsTab = dynamic(() => import('./statistics/NotificationsTab').then((module) => module.NotificationsTab), { ssr: false, loading: loadingStatisticsTab });
const DevicesTab = dynamic(() => import('./statistics/DevicesTab').then((module) => module.DevicesTab), { ssr: false, loading: loadingStatisticsTab });

interface StatisticsModuleProps { rooms?: OperatingRoom[]; }
const EMPTY_ROOMS: OperatingRoom[] = [];

type Tab = StatisticsTab;

// ══════════════════════════════════════════════════════════════════════════════
// MAIN MODULE
// ══════════════════════════════════════════════════════════════════════════════
const StatisticsModule: React.FC<StatisticsModuleProps> = ({ rooms: propRooms }) => {
  useAppLanguage();
  const isMobileDark = useIsMobileDark();
  const { activeHospital, activeHospitalId } = useHospital();
  const isMobileViewport = useMediaQuery('(max-width: 767px)');
  const { tone, switchTone } = useAstraTone();
  const nowMinuteMs = useNowMinuteMs();
  // Get workflow statuses from database context - already filtered and sorted
  const { statuses: allStatuses, workflowStatuses, loading: workflowLoading, error: workflowError, refreshStatuses } = useWorkflowStatusesContext();
  
  // workflowStatuses is already filtered (active, non-special) and sorted by context
  // Map to WORKFLOW_STEPS format
  const WORKFLOW_STEPS = useMemo(() => 
    workflowStatuses.map(s => ({
      name: s.name,
      title: s.title || s.name,
      color: s.accent_color || s.color,
      organizer: s.name,
      status: s.is_active ? 'Active' : 'Inactive',
    })),
    [workflowStatuses, getAppLanguage()]
  );
  
  const allRooms = propRooms ?? EMPTY_ROOMS;
  const [selectedPeriod, setPeriod] = useState<Period>('den');
  const [tab,    setTab]    = useState<Tab>('prehled');
  // Přehled na počítači nemá výběr období: volba z jiné záložky se do něj nesmí skrytě přenést.
  const period: Period = tab === 'prehled' && !isMobileViewport ? 'den' : selectedPeriod;
  const [selectedExcludeShortPhases, setExcludeShortPhases] = useState(false);
  // Přehled na počítači filtr krátkých fází nemá; volba z jiné záložky se do něj nesmí skrytě přenést.
  const excludeShortPhases = tab === 'prehled' && !isMobileViewport ? false : selectedExcludeShortPhases;
  const [exportOpen, setExportOpen] = useState(false);
  const [dayExportDate, setDayExportDate] = useState<string | null>(null);
  const [roomSelection, setRoomSelection] = useState<{ id: string; day: Date | null; hospitalId: string | null } | null>(null);
  const selectedRoom = roomSelection?.hospitalId === activeHospitalId
    ? allRooms.find(room => room.id === roomSelection?.id) : undefined;
  const selectRoom = useCallback((room: OperatingRoom, day: Date | null) => {
    setRoomSelection({ id: room.id, day, hospitalId: activeHospitalId });
  }, [activeHospitalId]);
  const navigationTab = statisticsNavigationTab(tab);
  const performance = useStatisticsPerformance(tab === 'vykonnost');
  const { statusHistory: allStatusHistory, dayHistory: allDayHistory, notifications, devices, reportSourceErrors, dayHistoryCoverageStart, progressBySource, reportSourceLoading, refresh: refreshStatistics } = useStatisticsData(period);
  const periodScope = useMemo(() => scopeStatisticsRooms(allRooms, allStatusHistory, statisticsPeriodWindow(period)), [allRooms, allStatusHistory, period, getAppLanguage()]);
  const rooms = periodScope.rooms;
  const statusHistory = useMemo(() => filterStatisticsPhaseDurations(periodScope.history, excludeShortPhases), [periodScope.history, excludeShortPhases, getAppLanguage()]);
  const dbStats = useMemo(() => aggregateRoomStatistics(statusHistory), [statusHistory, getAppLanguage()]);
  // A failure in a module the user is not printing must not block an otherwise
  // complete report (e.g. a missing Devices permission must not block Rates).
  const reportSources: Record<Tab, Array<keyof typeof reportSourceErrors>> = {
    prehled: ['statusHistory', 'dayHistory'],
    finance: ['statusHistory', 'dayHistory', 'notifications'],
    sazby: [],
    saly: ['statusHistory', 'dayHistory'],
    faze: ['statusHistory'],
    vykonnost: [],
    notifikace: ['notifications', 'statusHistory'],
    zarizeni: ['devices'],
  };
  const needsWorkflow = ['prehled', 'saly', 'faze'].includes(tab);
  const statisticsError = reportSources[tab].map(source => reportSourceErrors[source]).find(Boolean) || (needsWorkflow ? workflowError : null);
  const isStatisticsLoading = reportSources[tab].some(source => reportSourceLoading[source]) || (needsWorkflow && workflowLoading);
  const statisticsProgress = aggregateStatisticsProgress([
    ...reportSources[tab].map(source => progressBySource[source]),
    ...(needsWorkflow ? [{ loaded: workflowLoading ? 0 : workflowStatuses.length, total: workflowLoading ? null : workflowStatuses.length, complete: !workflowLoading && !workflowError }] : []),
  ]);
  const statisticsLoadError = statisticsError ? <Card className="p-6"><p role="alert" style={{ color: C.red }}>{tr(statisticsError)}</p><button type="button" className="mt-3 min-h-11 rounded-lg px-4 py-2 text-sm" style={{ color: C.accent, border: `1px solid ${C.border}` }} onClick={() => { void refreshStatistics(); if (needsWorkflow) void refreshStatuses(); }}>{tr("Zkusit načtení znovu")}</button></Card> : null;

  /* ── Provozní metriky sálů po dnech ────────────────────────────────────────
     Sekce „Jednotlivé sály" umí listovat po dnech dozadu, proto potřebuje
     vlastní 30denní historii (hlavní `statusHistory` sleduje jen zvolené
     období, u „den" tedy pouhých 24 h). */
  // Výchozí den = aktuálně běžící PROVOZNÍ den (před 7:00 ještě včerejšek)
  const [metricsDay, setMetricsDay] = useState<Date>(() => operationalToday());
  const dayScope = useMemo(() => scopeStatisticsRooms(allRooms, allDayHistory, statisticsDayWindow(metricsDay)), [allRooms, allDayHistory, metricsDay, getAppLanguage()]);
  const dayRooms = dayScope.rooms;
  // Denní přehled i úplný export potřebují všechny fáze, včetně chybných zadání.
  const dayHistory = useMemo(() => filterStatisticsPhaseDurations(dayScope.history, tab !== 'prehled' && excludeShortPhases),
    [dayScope.history, tab, excludeShortPhases]);
  // Finance: sekci drží hlavička, den a počty hlásí záložka; návrat na období zruší vybraný den.
  const [financeSection, setFinanceSection] = useState<FinanceSection>('rooms');
  const [financeHeader, setFinanceHeader] = useState<FinanceHeader>({ day: null, counts: null });
  const [financePeriodKey, setFinancePeriodKey] = useState(0);
  const [tabSections, setTabSections] = useState<Record<SectionTab, string>>({ saly: 'rooms', vykonnost: 'trend', faze: 'cycle', notifikace: 'types', zarizeni: 'log' });
  const [tabHeader, setTabHeader] = useState<TabHeader>({ day: null, counts: null });
  const [dayView, setDayView] = useState<StatisticsDayView>('rooms');
  // Each mounted tab publishes its own already-filtered data. A report is a
  // frozen snapshot, independent of the app's dark, scroll-clipped DOM.
  const reportData = useRef<Partial<Record<Tab, StatisticsReport | null>>>({});
  const [printError, setPrintError] = useState<string | null>(null);
  const registerReport = useCallback((reportTab: Tab, report: StatisticsReport | null) => {
    reportData.current[reportTab] = report;
    return () => {
      if (reportData.current[reportTab] === report) delete reportData.current[reportTab];
    };
  }, []);
  useEffect(() => {
    setRoomSelection(null);
    setPrintError(null);
    setExportOpen(false);
    setDayExportDate(null);
  }, [activeHospitalId]);

  // Lokalizovaný popis aktuálního období pro print-only hlavičku reportu
  const periodLabelMap: Record<Period, string> = {
    'den':   'Posledních 24 hodin',
    'týden': 'Posledních 7 dní',
    'měsíc': 'Posledních 30 dní',
    'rok':   'Posledních 365 dní',
  };
  const financeScopeLabel = financeHeader.day
    ? financeHeader.day.toLocaleDateString(getAppLocale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    : tr(periodLabelMap[period]);
  const financeDashboard = { section: financeSection, periodKey: financePeriodKey, scopeLabel: financeScopeLabel, onHeader: setFinanceHeader };
  // Registr zařízení na období nezávisí, ostatní záložky ukazují vybraný den nebo období.
  const tabScopeLabel = tab === 'zarizeni' ? tr('Evidence všech zařízení') : tab === 'vykonnost' && !tabHeader.day ? tabHeader.title ?? tr('Posledních 12 kalendářních měsíců') : tabHeader.day
    ? tabHeader.day.toLocaleDateString(getAppLocale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    : tr(periodLabelMap[period]);
  const tabDashboard = (value: SectionTab) => ({ section: tabSections[value], periodKey: financePeriodKey, scopeLabel: tabScopeLabel, onHeader: setTabHeader });
  const sectionTab = isSectionTab(tab) ? TAB_SECTIONS[tab] : null;
  const tabLabelMap: Record<Tab, string> = {
'prehled':    'Přehled',
'finance':    'Finance',
'sazby':      'Nastavení sazby',
'saly':       'Sály',
'faze':       'Fáze',
'vykonnost':  'Výkonnost',
'notifikace': 'Notifikace',
'zarizeni':   'Zařízení',
  };
  const activeReportView = isMobileViewport ? undefined
    : tab === 'prehled' ? { value: dayView, label: DAY_REPORT_VIEWS[dayView] }
      : tab === 'finance' ? FINANCE_SECTIONS.find(section => section.value === financeSection)
        : isSectionTab(tab) ? TAB_SECTIONS[tab].sections.find(section => section.value === tabSections[tab]) : undefined;
  const activeReportLabel = [tabLabelMap[tab], activeReportView?.label]
    .filter((label, index, labels) => label && labels.indexOf(label) === index).map(label => tr(label)).join(' · ');

  // Per-room utilization calculated from measured operation intervals and configured schedules.
  const utilData = useMemo(() => {
    return rooms.map(room => ({
      t: room.name.replace('Sál č. ', 'S'),
      // Plný název pro čitelné žebříčky (zkratka `t` zůstává pro kompaktní osy)
      full: room.name,
      v: calculateRoomUtilization(room, statusHistory, period),
      hasCapacity: getRoomTotalWorkingMinutes(room, period) > 0,
      cap: 100,
    }));
  }, [statusHistory, period, rooms, getAppLanguage()]);

  // Calculate average step durations from real history data
  const avgStepDurations = useMemo(() => {
    return calculateAvgStepDurations(statusHistory, WORKFLOW_STEPS);
  }, [statusHistory, WORKFLOW_STEPS, getAppLanguage()]);

  // Calculate total operations within working hours across all rooms
  const totalOpsInWorkingHours = useMemo(() => {
    return rooms.reduce((sum, r) => sum + countOperationsInWorkingHours(r, statusHistory, period), 0);
  }, [rooms, statusHistory, period, getAppLanguage()]);
  
  // Calculate average utilization based on working hours
  const avgUtilFromWorkingHours = useMemo(() => {
    const capacityRooms = rooms.filter(room => getRoomTotalWorkingMinutes(room, period) > 0);
    if (capacityRooms.length === 0) return 0;
    const totalUtil = capacityRooms.reduce((sum, r) => sum + calculateRoomUtilization(r, statusHistory, period), 0);
    return Math.round(totalUtil / capacityRooms.length);
  }, [rooms, statusHistory, period, getAppLanguage()]);
  
  const avgUtil   = avgUtilFromWorkingHours;
  const hasPeriodCapacity = rooms.some(room => getRoomTotalWorkingMinutes(room, period) > 0);
  const utilValues = hasPeriodCapacity ? utilData.filter(d => d.hasCapacity).map(d => d.v) : [0];
  const peakUtil  = Math.max(...utilValues);
  const minUtil   = Math.min(...utilValues);
  const totalOps  = totalOpsInWorkingHours;
  // Determine busy/free based on currentStepIndex (0 or 7 = ready/free, anything else = busy)
  // This matches the logic in App.tsx header stats
  const isRoomBusy = (r: OperatingRoom) => r.currentStepIndex !== 0 && r.currentStepIndex !== 7;
  const busyCount = rooms.filter(isRoomBusy).length;
  const freeCount = rooms.filter(r => !isRoomBusy(r)).length;
  const cleanCount= rooms.filter(r=>r.status===RoomStatus.CLEANING).length;
  const maintCount= rooms.filter(r=>r.status===RoomStatus.MAINTENANCE).length;
  const totalQueue= rooms.reduce((s,r)=>s+r.queueCount,0);
  const septicCnt = rooms.filter(r=>r.isSeptic).length;
  const emergCnt  = dbStats?.emergencyCount ?? rooms.filter(r=>r.isEmergency).length;

  /* ── Hero panel pracuje s VYBRANÝM DNEM (listování kalendářem) ────────────
     Používá 30denní `dayHistory`, takže lze procházet i minulé dny. */
  const dayStats = useMemo(() => {
    if (dayRooms.length === 0) {
      return { avgUtil: 0, totalOps: 0, activeRooms: 0, openRooms: 0 };
    }
    let utilSum = 0;
    let openRooms = 0;
    let ops = 0;
    let activeRooms = 0;
    dayRooms.forEach(r => {
      const capacity = getRoomWorkingMinutesForDate(r, metricsDay);
      const roomOps = countOperationsForDay(r, dayHistory, metricsDay);
      const util = calculateRoomUtilizationForDay(r, dayHistory, metricsDay);
      ops += roomOps;
      if (capacity > 0) { openRooms++; utilSum += util; }
      if (roomOps > 0 || util > 0) activeRooms++;
    });
    return {
      avgUtil: openRooms > 0 ? Math.round(utilSum / openRooms) : 0,
      totalOps: ops,
      activeRooms,
      openRooms,
    };
  }, [dayRooms, dayHistory, metricsDay, getAppLanguage()]);

  /** Které sály měly ve vybraném dni provoz; stejné pravidlo jako počet v `dayStats.activeRooms`. */
  const dayRoomActivity = useMemo(() => dayRooms.map(r => ({
    id: r.id, name: r.name,
    active: countOperationsForDay(r, dayHistory, metricsDay) > 0 || calculateRoomUtilizationForDay(r, dayHistory, metricsDay) > 0,
  })), [dayRooms, dayHistory, metricsDay]);

  /** Intenzita provozu po dnech pro kalendář (0–1 dle počtu zahájených výkonů). */
  const dayActivityHeat = useMemo<Record<string, number>>(() => {
    const counts: Record<string, number> = {};
    allDayHistory.forEach(e => {
      if (e.event_type !== 'operation_start' || !e.timestamp) return;
      const d = new Date(e.timestamp);
      if (Number.isNaN(d.getTime())) return;
      // Noční výkony patří do provozního dne, ve kterém začaly (7:00–7:00)
      const k = operationalDayKey(d);
      counts[k] = (counts[k] || 0) + 1;
    });
    const max = Math.max(1, ...Object.values(counts));
    const out: Record<string, number> = {};
    Object.entries(counts).forEach(([k, v]) => { out[k] = v / max; });
    return out;
  }, [allDayHistory, getAppLanguage()]);

  const [selectedOpId, setSelectedOpId] = useState<string | null>(null);
  useEffect(() => { setSelectedOpId(null); }, [metricsDay]);

  /**
   * Výkony vybraného sálu v daném dni rozpadlé na fáze cyklu.
   *
   * Zdrojem je `dayHistory` (stejná data, ze kterých se počítá i počet výkonů
   * na prstenci sálu) — `room.completedOperations` obsahuje jen dnešní den
   * a nemusí být naplněné, což vedlo k „žádný výkon" u sálu s výkony.
   *
   * POZOR na sémantiku `step_change`: `step_name` je fáze, která právě
   * SKONČILA, a `duration_seconds` je její trvání (`step_index` je už nová
   * fáze). Barvu proto hledáme podle názvu, ne podle indexu.
   */
  const operationsByRoom = useMemo<Map<string, RoomOperation[]>>(() => {
    const { start, end } = dayBounds(metricsDay);
    const now = Date.now();
    const isCurrentDay = metricsDay.getTime() === operationalToday().getTime();

    // Barvy výhradně ze statusů nemocnice, včetně pauzy a vypnutých statusů.
    const statusColor = statusColorLookup(allStatuses);

    type Acc = { startMs: number; endMs: number | null; recordedEndMs?: number; segs: PhaseSegment[]; zero: { name: string; startMs: number }[]; missingStart?: boolean };

    const operationsFor = (orbitRoom: OperatingRoom): RoomOperation[] => {

    /* Události sálu se NEOŘEZÁVAJÍ na okno dne — výkon zahájený večer může
       skončit až po 7:00 druhého dne a jeho `operation_end` by se ztratil,
       což se dřív projevilo jako falešné „probíhá". Filtr na den se aplikuje
       až na hotové výkony podle času ZAHÁJENÍ. */
    const rawEvents = dayHistory
      .filter(e => e.operating_room_id === orbitRoom.id && e.timestamp)
      .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
    const lastLifecycleEvent = new Map<string, number>();
    const evts = rawEvents.filter((event) => {
      if (
        event.event_type !== 'operation_start'
        && event.event_type !== 'operation_end'
        && event.event_type !== 'step_change'
      ) {
        return true;
      }
      const timestamp = new Date(event.timestamp).getTime();
      const signature = `${event.event_type}:${event.step_index ?? 'none'}`;
      const previous = lastLifecycleEvent.get(signature);
      lastLifecycleEvent.set(signature, timestamp);
      return previous === undefined || timestamp - previous > 2_000;
    });

    const ops: Acc[] = [];
    let cur: Acc | null = null;

    for (const e of evts) {
      const t = new Date(e.timestamp).getTime();
      if (!Number.isFinite(t)) continue;

      if (e.event_type === 'operation_start') {
        if (cur && Math.abs(t - cur.startMs) <= 120_000) continue;
        if (cur) ops.push(cur); // předchozí zůstal bez `operation_end`
        cur = { startMs: t, endMs: null, segs: [], zero: [] };
        continue;
      }

      if (e.event_type === 'operation_end') {
        if (cur) { cur.endMs = t; cur.recordedEndMs = t; ops.push(cur); cur = null; }
        continue;
      }

      if (e.event_type === 'step_change' && typeof e.duration_seconds === 'number') {
        const previous = e.metadata?.previous_step;
        const name = (typeof previous === 'string' && previous.trim()) || e.step_name || '';
        if (!name || isIdleStatusName(name)) continue; // klidový stav vynecháváme
        const ms = e.duration_seconds * 1000;
        // Fáze s nulovou délkou nemá v průběhu šířku; jen se eviduje u svého výkonu jako chybné zadání.
        if (ms <= 0) {
          const owner = cur ?? ops[ops.length - 1];
          if (ms === 0 && owner && (owner.endMs === null || t - owner.endMs <= 120_000)) owner.zero.push({ name, startMs: t });
          continue;
        }
        const seg: PhaseSegment = { name, startMs: t - ms, endMs: t };

        if (cur) {
          cur.segs.push(seg);
        } else {
          // Fáze dokončená těsně po `operation_end` patří k právě uzavřenému
          // výkonu; jinak zakládáme výkon zpětně (chybí `operation_start`).
          const last = ops[ops.length - 1];
          if (last && last.endMs !== null && t - last.endMs <= 120_000) {
            last.segs.push(seg);
            last.endMs = Math.max(last.endMs, t);
          } else {
            ops.push({ startMs: t - ms, endMs: t, segs: [seg], zero: [], missingStart: true });
          }
        }
      }
    }
    if (cur) ops.push(cur); // stále otevřený výkon

    const pauses = roomPauseIntervals(rawEvents, now, orbitRoom.isPaused === true);

    const fmtT = (ms: number) => new Date(ms).toLocaleTimeString(getAppLocale(), { hour: '2-digit', minute: '2-digit' });
    const fmtD = (ms: number) => new Date(ms).toLocaleDateString(getAppLocale(), { day: 'numeric', month: 'numeric' });

    return ops
      // Do dne patří výkony ZAHÁJENÉ v jeho okně (7:00–7:00)
      .filter(op => op.startMs >= start.getTime() && op.startMs < end.getTime())
      .filter(op => op.segs.length > 0 || op.endMs !== null)
      .map((op, i, arr) => {
        const segTotal = op.segs.reduce((a, x) => a + (x.endMs - x.startMs), 0);
        // Skutečně běžící výkon = otevřený, poslední v pořadí, dnešní provozní
        // den a sál je reálně v nějaké fázi cyklu.
        const isRunning = op.endMs === null
          && i === arr.length - 1
          && isCurrentDay
          && orbitRoom.currentStepIndex > 0;
        // Neukončený záznam (chybí `operation_end`) — délku odvodíme z fází
        const isUnterminated = op.endMs === null && !isRunning;
        const endMs = op.endMs ?? (isRunning ? now : op.startMs + Math.max(segTotal, 60_000));
        const crossesDay = endMs >= end.getTime();

        const segs = op.segs.length > 0
          ? splitPhasesByPauses(op.segs, pauses).map(phase => {
              const value = phase.endMs - phase.startMs;
              return {
                value,
                startMs: phase.startMs,
                color: phase.name === PAUSE_LABEL ? statusColor.pause : statusColor.phase(phase.name),
                label: `${phase.name} · ${fmtDurationMin(value / 60000)}`,
              };
            })
          : [{ value: Math.max(1, endMs - op.startMs), startMs: op.startMs, color: UNKNOWN_PHASE_COLOR, label: UNRECORDED_LABEL }];
        const totalMs = segs.reduce((a, x) => a + x.value, 0);
        const phaseCount = new Set(op.segs.map(phase => phase.name)).size;

        const label = isRunning
          ? `${fmtT(op.startMs)} – probíhá`
          : crossesDay
            ? `${fmtT(op.startMs)} → ${fmtD(endMs)} ${fmtT(endMs)}`
            : `${fmtT(op.startMs)}–${fmtT(endMs)}`;

        const detail = isRunning
          ? 'právě běží'
          : isUnterminated
            ? 'neukončeno v datech'
            : crossesDay
              ? 'přesah do dalšího dne'
              : op.segs.length === 0
                ? UNRECORDED_LABEL
                : `${phaseCount} ${phaseCount <= 4 ? 'fáze' : 'fází'}`;

        return {
          id: `${orbitRoom.id}-op-${i}-${op.startMs}`,
          label,
          percent: 100,
          detail,
          note: isRunning ? undefined : isUnterminated || crossesDay || op.segs.length === 0 ? detail : undefined,
          color: isUnterminated ? C.faint : crossesDay ? C.orange : (segs[0]?.color || UNKNOWN_PHASE_COLOR),
          segments: segs,
          centerLabel: fmtDurationMin(totalMs / 60000),
          dimmed: isUnterminated,
          running: isRunning || undefined,
          zeroPhases: op.zero.length > 0 ? op.zero : undefined,
          missingStart: op.missingStart,
          recordedEndMs: op.recordedEndMs,
          startMs: op.startMs,
          endMs,
        } satisfies RoomOperation;
      });
    };

    return new Map(dayRooms.map(room => [room.id, operationsFor(room)]));
  }, [dayRooms, metricsDay, dayHistory, allStatuses, getAppLanguage()]);

  /** Začátky výkonů vybraného dne. */
  const dayStarts = useMemo(
    () => [...operationsByRoom.values()].flat().flatMap(operation => operation.startMs === undefined ? [] : [operation.startMs]),
    [operationsByRoom],
  );

  /** Hodina, ve které začalo nejvíc výkonů; při shodě ta dřívější. */
  const dayPeakHour = useMemo(() => {
    const counts = new Map<number, number>();
    for (const start of dayStarts) { const hour = Math.floor(start / 3_600_000); counts.set(hour, (counts.get(hour) ?? 0) + 1); }
    const [peak] = [...counts].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
    const clock = (hour: number) => `${new Date(hour * 3_600_000).getHours()}:00`;
    return peak ? `${clock(peak[0])}–${clock(peak[0] + 1)} · ${peak[1]}` : null;
  }, [dayStarts]);
  const dayIdleRooms = dayRoomActivity.filter(room => !room.active).map(room => room.name.trim());

  /** Sloupce fází v tabulce výkonů; klidový stav sálu fází výkonu není. */
  const operationPhaseColumns = useMemo(() => phaseColumns(
    WORKFLOW_STEPS.map(step => step.title).filter(title => !isIdleStatusName(title)),
    allStatuses, [...operationsByRoom.values()].flat(),
  ), [WORKFLOW_STEPS, allStatuses, operationsByRoom]);

  /** Chybná zadání dne po sálech; součet je stejný ve všech sekcích Přehledu. */
  const dayEntryErrors = useMemo(
    () => dayRooms.map(room => roomEntryErrors(room, operationsByRoom.get(room.id) ?? [], operationPhaseColumns)),
    [dayRooms, operationsByRoom, operationPhaseColumns],
  );
  const dayShortEntries = dayEntryErrors.map(room => ({ id: room.id, name: room.name, count: room.phaseErrors }));
  const dayEntryErrorCount = dayEntryErrors.reduce((sum, room) => sum + room.phaseErrors + room.cycleErrors, 0);

  /** Průběh dne: linka každého sálu s pracovní dobou a výkony. */
  const dayCourseBounds = useMemo(() => {
    const { start, end } = dayBounds(metricsDay);
    return { startMs: start.getTime(), endMs: end.getTime() };
  }, [metricsDay]);
  const courseMeasuredThrough = nowMinuteMs >= dayCourseBounds.startMs ? Math.min(nowMinuteMs, dayCourseBounds.endMs) : null;
  const showCourseMetrics = tab === 'prehled' && (dayView === 'summary' || dayExportDate !== null);
  const dayCourseRooms = useMemo<DayCourseRoom[]>(() => {
    return dayRooms.map(room => {
      const working = workingSpan(metricsDay, getRoomWorkingHours(room, weekdayIndex(metricsDay)));
      const operations = operationsByRoom.get(room.id) ?? [];
      const courseRoom = { id: room.id, name: room.name, working, operations };
      if (!showCourseMetrics || courseMeasuredThrough === null || !dayHistoryCoverageStart
        || !(Date.parse(dayHistoryCoverageStart) <= dayCourseBounds.startMs)) return courseRoom;

      const pausedMinutes = calculatePausedMinutesForDay(room, dayHistory, metricsDay);
      let elapsed: { efficiency: number | null; idleMinutes: number | null } = { efficiency: null, idleMinutes: null };
      if (working && working.startMs < dayCourseBounds.endMs && working.endMs > dayCourseBounds.startMs) {
        const start = Math.max(working.startMs, dayCourseBounds.startMs);
        const end = Math.min(working.endMs, courseMeasuredThrough);
        const intervals = buildDayOperationIntervals(room, dayHistory, metricsDay);
        // A legacy archived cycle can prove the same interval even when its event log has gaps.
        const incomplete = operations.some(operation => {
          const started = operation.startMs;
          return (operation.missingStart || operation.dimmed) && started !== undefined && started < end
            && !intervals.some(span => span.startMs <= started && started < span.endMs);
        });
        if (!incomplete) elapsed = elapsedShiftMetrics(start, end, intervals);
      }
      return { ...courseRoom, metrics: { ...elapsed, pausedMinutes } };
    });
  }, [dayRooms, metricsDay, operationsByRoom, dayHistory, dayHistoryCoverageStart, dayCourseBounds, courseMeasuredThrough, showCourseMetrics]);

  const selectOperation = useCallback((_roomId: string, operationId: string) => {
    setSelectedOpId(current => current === operationId ? null : operationId);
  }, []);

  /** Metriky sálů vybraného dne: řádky Časových metrik i karty v Souhrnu dne. */
  const dayMetricsRows = (): RoomMetricsRow[] => dayRooms.map(r => {
    const dayIdx = weekdayIndex(metricsDay);
    const opsInHours = countOperationsForDay(r, dayHistory, metricsDay);
    const util = calculateRoomUtilizationForDay(r, dayHistory, metricsDay);
    const activeMins = Math.round(calculateActiveMinutesForDay(r, dayHistory, metricsDay));
    const totalMins = Math.round(getRoomWorkingMinutesForDate(r, metricsDay));
    const dayHoursLabel = formatRoomWorkingHours(r, dayIdx);
    const dayHours = getRoomWorkingHours(r, dayIdx);
    // Skutečně odpauzovaný čas sálu (události pause/resume), ne
    // plánovaná přestávka z rozvrhu.
    const pausedMins = calculatePausedMinutesForDay(r, dayHistory, metricsDay);
    const closed = !dayHours.enabled;
    // Přesah = odoperováno nad rámec plánované kapacity dne
    const overtimeMins = calculateOvertimeMinutesForDay(r, dayHistory, metricsDay);
    const utilColor = util >= 80 ? C.green
      : util >= 50 ? C.yellow
      : util > 0 ? C.orange : C.muted;

    // Nouze, uzamčení a pauza jsou přímo stav; septický režim platí vedle něj.
    const state = roomCurrentState(r);
    const flags = r.isSeptic ? ['SEPT'] : [];
    return {
      id: r.id,
      name: r.name,
      statusKind: state.kind,
      statusLabel: state.label,
      statusColor: state.color,
      flags,
      flagsColor: C.red,
      utilization: totalMins > 0 ? util : null,
      utilizationColor: utilColor,
      operations: opsInHours,
      workingHours: dayHoursLabel,
      closed,
      pausedMinutes: pausedMins,
      activeMinutes: activeMins,
      capacityMinutes: totalMins > 0 ? totalMins : null,
      overtimeMinutes: totalMins > 0 ? overtimeMins : null,
    };
  });

  /** Vytížení a počet výkonů jednotlivých sálů ve vybraném dni. */
  const orbitRooms = useMemo<OrbitItem[]>(() => {
    return dayRooms.map(r => {
      const util = calculateRoomUtilizationForDay(r, dayHistory, metricsDay);
      const ops = countOperationsForDay(r, dayHistory, metricsDay);
      const closed = getRoomWorkingMinutesForDate(r, metricsDay) === 0;
      const color = r.isEmergency ? C.red
        : closed ? C.faint
        : util >= 80 ? C.green
        : util >= 50 ? C.yellow
        : util > 0 ? C.orange
        : C.muted;
      return {
        id: r.id,
        label: r.name,
        percent: util,
        centerLabel: closed ? '—' : undefined,
        detail: `${ops} ${ops === 1 ? 'výkon' : ops >= 2 && ops <= 4 ? 'výkony' : 'výkonů'}`,
        color,
        dimmed: closed,
      };
    });
  }, [dayRooms, dayHistory, metricsDay]);

  /** Selected day's measured cycle time, separate from utilization/capacity. */
  const dayPhasePauses = useMemo(() => {
    const now = Date.now();
    return {
      byRoom: new Map(dayRooms.map(room => [room.id, roomPauseIntervals(
        dayHistory.filter(event => event.operating_room_id === room.id), now, room.isPaused === true,
      )])),
      label: PAUSE_LABEL, color: statusColorLookup(allStatuses).pause,
    };
  }, [dayHistory, dayRooms, allStatuses]);
  const dayPhaseSummary = useMemo(() => statisticsDayPhaseSummary(
    dayHistory, dayRooms, WORKFLOW_STEPS, dayBounds(metricsDay), { pauses: dayPhasePauses },
  ), [dayHistory, dayRooms, metricsDay, WORKFLOW_STEPS, dayPhasePauses, getAppLanguage()]);
  const dayPhaseRings = useMemo(() => dayPhaseSummary.phases.map(phase => ({
    label: phase.label, percent: phase.percent, color: phase.color,
    detail: fmtDurationMin(phase.milliseconds / 60000),
  })), [dayPhaseSummary, getAppLanguage()]);
  const dayPhaseNote = 'Podíly doložených dokončených fází ve vybraném pracovním dni. '
    + 'Bez stavu Sál připraven; při známém rozvrhu pouze průnik s pracovní dobou sálu. '
    + 'Pauza se z fází odečítá a uvádí se zvlášť. '
    + 'Procenta jsou zaokrouhlena tak, aby měla součet 100 %. '
    + (dayPhaseSummary.withoutWorkingHours
      ? 'U sálů bez určené pracovní doby je zachován skutečně zaznamenaný čas pouze ve vybraném provozním dni.' : '');

  /** Doporučení pro hero panel Přehledu — odvozená z reálných čísel. */
  const overviewInsights = useMemo<InsightItem[]>(() => {
    const out: InsightItem[] = [];
    if (dayRooms.length === 0) return [{ tone: 'info', title: 'Žádné sály v provozu', text: 'Ve vybraném dni není plánovaný ani doložený provoz operačních sálů.' }];
    if (dayStats.openRooms === 0) return [{ tone: 'info', title: 'Kapacita není určena', text: 'Skutečný provoz je zachován. Bez nastavené provozní doby nelze určit vytížení ani doporučovat změny kapacity.' }];

    const util = dayStats.avgUtil;
    const dayLabel = formatDayLabel(metricsDay).toLowerCase();

    if (util >= 85) {
      out.push({ tone: 'warn', title: 'Kapacita na hraně',
        text: `Průměrné vytížení ${util} % (${dayLabel}). Hlídej přesčasy a zvaž rozšíření provozní doby.` });
    } else if (util >= 60) {
      out.push({ tone: 'good', title: 'Vysoké vytížení',
        text: `Průměr ${util} % (${dayLabel}). Provoz je dobře využitý — udrž tempo a sleduj mezičasy.` });
    } else if (util >= 40) {
      out.push({ tone: 'info', title: 'Dobré vytížení',
        text: `Průměr ${util} % (${dayLabel}). Stále je prostor zařadit kratší výkon na sály pod průměrem.` });
    } else if (dayStats.openRooms === 0) {
      out.push({ tone: 'info', title: 'Sály mimo provoz',
        text: `Pro ${dayLabel} nemá žádný sál naplánovanou provozní dobu.` });
    } else {
      out.push({ tone: 'warn', title: 'Nízké vytížení',
        text: `Průměr ${util} % (${dayLabel}). Sály zůstávají dlouho volné — prověř plánování programu.` });
    }

    // Nejdelší fáze dne — kandidát na zkrácení
    const longest = dayPhaseRings.find(phase => phase.label !== PAUSE_LABEL);
    if (longest && longest.percent >= 10) {
      out.push({ tone: 'info', title: `Nejdelší fáze: ${longest.label}`,
        text: `Status „${longest.label}“ zabral ${longest.detail} (${longest.percent} % naměřeného času cyklu ve vybraném dni). Podíl fáze není vytížení sálu vůči pracovní kapacitě.` });
    }

    if (emergCnt > 0) {
      out.push({ tone: 'warn', title: `Nouzový režim: ${emergCnt} ${emergCnt === 1 ? 'sál' : 'sály'}`,
        text: 'Nouzové sály mají přednost — ověř, že navazující program počítá se zpožděním.' });
    } else if (out.length < 2) {
      out.push({ tone: 'good', title: 'Bez mimořádností',
        text: `Žádný sál není v nouzovém režimu. Evidováno ${dayStats.totalOps} výkonů.` });
    }

    return out.slice(0, 3);
  }, [dayRooms.length, dayStats, dayPhaseRings, metricsDay, emergCnt, getAppLanguage()]);


  const { from, to } = useMemo(() => {
    const now = new Date(nowMinuteMs);
    return { from: roomScheduleSlotAt(getPeriodStart(period, now)).date, to: roomScheduleSlotAt(now).date };
  }, [period, nowMinuteMs]);
  const { data: specialtySchedule, error: specialtyScheduleError, refresh: refreshSpecialtySchedule } =
    useRoomSpecialtySchedule(from, to, tab === 'prehled' && isMobileViewport);
  const specialtyCounts = useMemo(() => specialtySchedule
    ? countOperationsByScheduledSpecialty(rooms, statusHistory, period, specialtySchedule.allocations, specialtySchedule.departments)
    : [], [rooms, statusHistory, period, specialtySchedule, nowMinuteMs]);
  const specialtyBreakdown = specialtySchedule ? (
    <OverviewMetricList title={tr('Výkony podle oborů')}
      items={specialtyCounts.map(({ label, count, color }) => ({ label, value: count, color }))}
      emptyText={tr('Ve zvoleném období nejsou evidované výkony.')}
    />
  ) : (
    <Card className="p-5">
      <SectionLabel>{tr('Výkony podle oborů')}</SectionLabel>
      {specialtyScheduleError ? (
        <div role="alert" className="mt-2 text-sm">
          <p>{tr('Rozpis oborů se nepodařilo načíst.')}</p>
          <button type="button" className="mt-2 min-h-11 underline" onClick={refreshSpecialtySchedule}>{tr('Zkusit načtení znovu')}</button>
        </div>
      ) : <p role="status" className="mt-2 text-sm">{tr('Načítám rozpis oborů…')}</p>}
    </Card>
  );

  // Per-room status utilisation from real status history (must be defined before roomBarData)
  const roomDistributions = useMemo(() => {
    return calculateRoomWorkflowDistribution(statusHistory, rooms, WORKFLOW_STEPS);
  }, [statusHistory, rooms, WORKFLOW_STEPS, getAppLanguage()]);

  // Room bar data using real status history for utilization within working hours
  const roomBarData = useMemo(() => rooms.map(r => {
    // Calculate operations count within working hours
    const opsInWorkingHours = countOperationsInWorkingHours(r, statusHistory, period);
    // Calculate utilization based on working hours
    const utilPct = calculateRoomUtilization(r, statusHistory, period);
    // Get today's working hours for display
    const todayIndex = new Date().getDay() === 0 ? 6 : new Date().getDay() - 1;
    const workingHoursStr = formatRoomWorkingHours(r, todayIndex);
    
    return {
      name: r.name,
      ops: opsInWorkingHours,
      util: utilPct,
      color: roomStatusColor(r),
      workingHours: workingHoursStr,
      totalWorkingMinutes: getRoomTotalWorkingMinutes(r, period),
    };
  }), [rooms, statusHistory, period, getAppLanguage()]);

  const overviewPeriodRoomRows = tab === 'prehled' && isMobileViewport ? rooms.map(room => ({
    id: room.id, name: room.name, operations: countOperationsInWorkingHours(room, statusHistory, period),
    utilization: getRoomTotalWorkingMinutes(room, period) > 0 ? calculateRoomUtilization(room, statusHistory, period) : null,
  })) : [];

  // Generate opsTrend from real DB data only
  const opsTrend = useMemo(() => {
    if (dbStats?.operationsByDay && Object.keys(dbStats.operationsByDay).length > 0) {
      const days = Object.entries(dbStats.operationsByDay)
        .sort(([a], [b]) => a.localeCompare(b))
        .slice(-7);
      return days.map(([date, count]) => {
        const day = new Date(date + 'T12:00:00');
        return {
          label: day.toLocaleDateString(getAppLocale(), { day: 'numeric', month: 'numeric' }),
          fullLabel: day.toLocaleDateString(getAppLocale(), { dateStyle: 'long' }),
          value: count,
        };
      });
    }
    return [];
  }, [dbStats, getAppLanguage()]);

  // Status pie data
  const statusPie=[
    {name:'Obsazeno',value:busyCount, color:C.orange},
    {name:'Volno',   value:freeCount, color:C.green},
    {name:'Úklid',   value:cleanCount,color:C.accent},
    {name:'Údržba',  value:maintCount,color:C.faint},
  ].filter(s=>s.value>0);

  // Aggregate workflow utilisation from real status history data
  const workflowAgg = useMemo(() => {
    return calculateWorkflowDistribution(statusHistory, WORKFLOW_STEPS);
  }, [statusHistory, WORKFLOW_STEPS, getAppLanguage()]);

  // Utilisation per interval for comparison bar - use real data if available
  const intervalCompare = useMemo(() => {
    const dayNames = ['Neděle', 'Pondělí', 'Úterý', 'Středa', 'Čtvrtek', 'Pátek', 'Sobota'];
    const dayOrder = ['Pondělí', 'Úterý', 'Středa', 'Čtvrtek', 'Pátek', 'Sobota', 'Neděle'];
    
    if (dbStats?.operationsByDay && Object.keys(dbStats.operationsByDay).length > 0) {
      const byDay: Record<string, number[]> = {};
      Object.entries(dbStats.operationsByDay).forEach(([date, count]) => {
        const d = new Date(date);
        const dayName = dayNames[d.getDay()];
        if (!byDay[dayName]) byDay[dayName] = [];
        byDay[dayName].push(count);
      });
      
      return dayOrder.map(t => ({
        t,
        v: byDay[t]?.length > 0 
          ? Math.round(byDay[t].reduce((a, b) => a + b, 0) / byDay[t].length)
          : 0,
      }));
    }
    
    return [];
  }, [dbStats, getAppLanguage()]);

  // Scatter: ops vs utilPct per room using real data within working hours
  const scatterData = useMemo(() => rooms.map(r => {
    const opsInWorkingHours = countOperationsInWorkingHours(r, statusHistory, period);
    const utilPct = calculateRoomUtilization(r, statusHistory, period);
    const todayIndex = new Date().getDay() === 0 ? 6 : new Date().getDay() - 1;
    
    return {
      ops: opsInWorkingHours,
      util: utilPct,
      queue: r.queueCount,
      name: r.name,
      workingHours: formatRoomWorkingHours(r, todayIndex),
      workingMinutes: getRoomWorkingMinutes(r, todayIndex),
    };
  }), [rooms, statusHistory, period, getAppLanguage()]);

  // Per-room status bar (stacked bar) using roomDistributions defined above
  const roomStatusBar = useMemo(() => rooms.map((r, i) => {
    const dist = roomDistributions[r.id] || {};
    const base: Record<string, number | string> = { name: `S${i + 1}` };
    WORKFLOW_STEPS.forEach(step => {
      base[step.title] = dist[step.title] ?? 0;
    });
    return base;
  }), [rooms, roomDistributions, WORKFLOW_STEPS, getAppLanguage()]);

  const buildOverviewReport = (): StatisticsReport => {
    const periodLabel = periodLabelMap[period];
    const dailyCounts = Object.entries(dbStats.operationsByDay).sort(([a], [b]) => a.localeCompare(b));
    const date = (day: string) => new Date(`${day}T12:00:00`);
    return {
      periodLabel,
      context: [STATISTICS_ROOM_SCOPE_NOTE, statisticsPhaseFilterNote(excludeShortPhases)].join(' '),
      metrics: [
        { label: 'Výkony', value: totalOps },
        { label: 'Využití', value: hasPeriodCapacity ? `${avgUtil} %` : '—' },
        { label: 'Obsazeno', value: `${busyCount} / ${rooms.length}`, detail: 'Aktuální stav' },
        { label: 'Volno', value: freeCount, detail: 'Aktuální stav' },
      ],
      sections: [
        {
          title: 'Souhrn za období',
          description: period === 'den'
            ? 'Počty výkonů používají posledních 24 hodin; využití se vztahuje k aktuálnímu provoznímu dni od 07:00.'
            : 'Výkony a využití v pracovní době za vybrané období.',
          chart: { kind: 'bars', unit: '%', description: 'Vytížení sálů', points: overviewPeriodRoomRows.map(room => ({ label: room.name, value: room.utilization })) },
          columns: [{ label: 'Operační sál' }, { label: 'Výkony', align: 'right' }, { label: 'Využití', align: 'right' }],
          rows: overviewPeriodRoomRows.map(room => [room.name, room.operations, room.utilization === null ? '—' : `${room.utilization} %`]),
        },
        {
          title: 'Výkony podle oborů',
          description: 'Výkony v pracovní době přiřazené podle společného rozpisu a času zahájení výkonu.',
          chart: { kind: 'bars', unit: '', points: specialtyCounts.map(({ label, count, color }) => ({ label, value: count, color })) },
          columns: [{ label: 'Operační obor' }, { label: 'Výkony', align: 'right' }],
          rows: specialtyCounts.map(({ label, count }) => [label, count]),
        },
        {
          title: 'Dokončené výkony podle dne',
          columns: [{ label: 'Datum' }, { label: 'Dokončené výkony', align: 'right' }],
          rows: dailyCounts.map(([day, count]) => [date(day).toLocaleDateString(getAppLocale()), count]),
        },
        {
          title: 'Průměrný počet výkonů podle dne v týdnu',
          chart: { kind: 'bars', unit: '', points: intervalCompare.map(day => ({ label: day.t, value: day.v })) },
          columns: [{ label: 'Den v týdnu' }, { label: 'Průměr výkonů', align: 'right' }],
          rows: intervalCompare.map(day => [day.t, day.v]),
        },
      ],
    };
  };

  const buildDayViewReport = (view: StatisticsDayReportView = dayView): StatisticsReport => {
    const dayLabel = metricsDay.toLocaleDateString(getAppLocale(), { dateStyle: 'long' });
    return buildStatisticsDayReport({
      view,
      day: dayCourseBounds,
      dayLabel,
      context: [
        t('Provozní den {0}, od 07:00 do 07:00 následujícího dne.', dayLabel),
        STATISTICS_ROOM_SCOPE_NOTE,
      ].join(' '),
      metrics: [
        { label: 'Výkony ve vybraném dni', value: dayStats.totalOps },
        { label: 'Průměrné vytížení dne', value: dayStats.openRooms > 0 ? `${dayStats.avgUtil} %` : '—', detail: 'Z provozně otevřených sálů' },
        { label: 'Sály s provozem', value: `${dayStats.activeRooms} / ${dayRooms.length}` },
        { label: 'Plánovaně otevřeno', value: dayStats.openRooms },
      ],
      rooms: dayCourseRooms,
      roomMetrics: view === 'errors' ? [] : dayMetricsRows(),
      phaseShares: dayPhaseRings,
      roomPhaseShares: view === 'rooms' || view === 'all'
        ? statisticsDayPhasesByRoom(dayHistory, dayRooms, WORKFLOW_STEPS, dayBounds(metricsDay), { pauses: dayPhasePauses })
        : undefined,
      phaseNote: dayPhaseNote,
      errors: dayEntryErrors,
      columns: operationPhaseColumns,
    });
  };

  // Připravenost dat řeší tisk i export stejně — jedna kontrola pro obojí.
  const resolveReport = (action: 'tisk' | 'export', fullDay = false): StatisticsReport | null => {
    const reportLoading = tab === 'vykonnost' ? performance.isLoading || performance.isRefreshing : isStatisticsLoading;
    const reportError = tab === 'vykonnost' ? performance.error : statisticsError;
    if (reportLoading || reportError) {
      setPrintError(reportError
        ? 'Data se nepodařilo úplně načíst. Report nelze bezpečně vytvořit; zkuste načtení opakovat.'
        : `Statistiky se ještě načítají. Počkejte na dokončení načítání a zkuste ${action} znovu.`);
      return null;
    }
    if (tab === 'prehled' && isMobileViewport && !fullDay && !specialtySchedule) {
      setPrintError(specialtyScheduleError ? 'Rozpis oborů se nepodařilo načíst.' : 'Načítám rozpis oborů…');
      return null;
    }
    const report = tab === 'prehled'
      ? (fullDay ? buildDayViewReport('all') : isMobileViewport ? buildOverviewReport() : buildDayViewReport())
      : reportData.current[tab];
    if (!report || (!fullDay && activeReportView && report.view !== activeReportView.value)) {
      setPrintError('Data vybrané záložky ještě nejsou připravena. Počkejte na jejich načtení, případně zkontrolujte zvolený filtr.');
      return null;
    }
    if (report.requiredHistoryFrom && (!dayHistoryCoverageStart || new Date(report.requiredHistoryFrom).getTime() < new Date(dayHistoryCoverageStart).getTime())) {
      setPrintError('Vybraný den leží mimo úplně načtenou historii. Vyberte novější den; chybějící data nelze vykázat jako nulové hodnoty.');
      return null;
    }
    setPrintError(null);
    return report;
  };

  const reportMetadata = (generatedAt: Date, report?: StatisticsReport) => {
    const fullDay = tab === 'prehled' && report?.view === 'all';
    const fileDate = tab === 'prehled' && report?.view ? operationalDayKey(new Date(dayCourseBounds.startMs)) : generatedAt.toISOString().slice(0, 10);
    return {
      tabLabel: fullDay ? tr('Statistiky dne') : activeReportLabel,
      periodLabel: report?.periodLabel ?? (tab === 'vykonnost' ? 'Posledních 12 kalendářních měsíců' : periodLabelMap[period]),
      hospitalName: activeHospital?.hospital_name ?? activeHospital?.hospital_short_name ?? undefined,
      generatedAt,
      filename: fullDay ? `Statistiky_dne_${fileDate}` : `Statistiky_${tab}${report?.view ? `_${report.view}` : ''}_${fileDate}`,
    };
  };

  const handleExportCsv = () => {
    const report = resolveReport('export');
    if (!report) return;
    try {
      downloadStatisticsCsv(report, reportMetadata(new Date(), report));
    } catch (error) {
      setPrintError(error instanceof Error ? error.message : 'Export se nepodařilo vytvořit.');
    }
  };

  const handlePrint = () => {
    const report = resolveReport('tisk');
    if (!report) return;
    const generatedAt = new Date();
    try {
      openStatisticsPrintReport(report, reportMetadata(generatedAt, report));
    } catch (error) {
      setPrintError(error instanceof Error ? error.message : 'Report se nepodařilo otevřít. Zkuste tisk znovu.');
    }
  };
  const handleExportPdf = handlePrint;

  const setDayExportOpen = (open: boolean) => {
    setPrintError(null);
    setDayExportDate(open ? timelineDateKey(metricsDay) : null);
  };
  const selectExportDay = (value: string) => {
    setDayExportDate(value);
    setPrintError(null);
    const date = timelineDateFromKey(value);
    if (date) {
      date.setHours(0, 0, 0, 0);
      setMetricsDay(date);
    }
  };
  const handleDayExport = (format: 'pdf' | 'csv') => {
    if (tab !== 'prehled' || dayExportDate !== timelineDateKey(metricsDay)) return;
    const report = resolveReport('export', true);
    if (!report) return;
    try {
      const metadata = reportMetadata(new Date(), report);
      if (format === 'pdf') openStatisticsPrintReport(report, metadata);
      else downloadStatisticsCsv(report, metadata);
    } catch (error) {
      setPrintError(error instanceof Error ? error.message : 'Export se nepodařilo vytvořit.');
    }
  };

  const printHandlerRef = useRef(handlePrint);
  useEffect(() => { printHandlerRef.current = handlePrint; });
  useEffect(() => {
    const onPrintShortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'p') {
        event.preventDefault();
        printHandlerRef.current();
      }
    };
    window.addEventListener('keydown', onPrintShortcut);
    return () => window.removeEventListener('keydown', onPrintShortcut);
  }, []);

  return(
    <StatisticsPhaseFilterContext.Provider value={excludeShortPhases}>
    <StatisticsReportContext.Provider value={registerReport}>
    <Dialog.Root open={dayExportDate !== null} onOpenChange={setDayExportOpen}>
      <StatisticsDayExportDialog date={dayExportDate ?? ''} canExport={dayExportDate === timelineDateKey(metricsDay)}
        onDateChange={selectExportDay} onExport={handleDayExport} error={printError} />
      <StatisticsExportDialog open={exportOpen} onClose={() => setExportOpen(false)} rooms={allRooms} hospitalId={activeHospitalId} hospitalName={activeHospital?.hospital_name ?? activeHospital?.hospital_short_name ?? undefined} excludeShortPhases={excludeShortPhases} />
      {tr(printError && dayExportDate === null && <div role="alert" className="fixed bottom-20 right-6 z-50 max-w-md rounded-xl border border-red-300/30 bg-slate-900 p-4 text-sm text-white shadow-xl"><p>{tr(printError)}</p><button type="button" onClick={() => setPrintError(null)} className="mt-2 underline">{tr("Zavřít upozornění")}</button></div>)}
      {/* Mobile background — unified with RoomDetail / Timeline / Staff */}
      <div
        aria-hidden
        className="mobile-theme-surface fixed inset-0 md:hidden pointer-events-none"
        style={{
          zIndex: 0,
        }}
      />

      {/* ========== MOBILE (md:hidden) ========== */}
      {tr(isMobileViewport && (
      <div
        className={`statistics-module statistics-settings mobile-statistics mobile-unified-statistics ${isMobileDark ? 'is-dark' : 'is-light'} md:hidden w-full relative`}
        style={{ zIndex: 1 }}
        data-print-area="statistics"
      >
        <div className="flex flex-col gap-3 print-section">
          <div className="print-hide">
            <MobileModuleHeader kicker={tr("Statistiky")} title={tr("Provozní přehled")} />
            <StatisticsNavigation value={navigationTab} onChange={setTab} compact />
          </div>

          {/* Period toggle */}
          {tr(tab !== 'vykonnost' && <div className="print-hide">
            <MobileSectionLabel className="mb-2">{tr("Období")}</MobileSectionLabel>
            <MobilePillTabs<Period>
              tabs={[
                { id: 'den', label: 'Den' },
                { id: 'týden', label: 'Týden' },
                { id: 'měsíc', label: 'Měsíc' },
                { id: 'rok', label: 'Rok' },
              ]}
              value={period}
              onChange={setPeriod}
            />
          </div>)}

          <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-4 py-2 text-sm" style={{ color: C.text, background: C.surface }}>
            <input type="checkbox" checked={excludeShortPhases} onChange={event => setExcludeShortPhases(event.target.checked)} className="h-4 w-4 accent-cyan-400" />
            {tr("Vynechat fáze kratší než 1 minutu")}</label>

          {/* Export buttons (mobile) */}
          <div className="flex items-center gap-2 print-hide">
            <button
              onClick={handlePrint}
              title={t("Vytisknout report záložky {0} v novém okně", tr(tabLabelMap[tab]))}
              className="flex-1 flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-xs font-bold uppercase tracking-widest"
              style={{
                background: C.surface,
                color: C.text,
                border: `1px solid ${C.border}`,
              }}>
              <Printer className="w-4 h-4" />
              {tr("Tisk")}</button>
            <button
              onClick={handleExportPdf}
              title={t("PDF report záložky {0} – v dialogu zvolte Uložit jako PDF", tr(tabLabelMap[tab]))}
              className="flex-1 flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-xs font-bold uppercase tracking-widest"
              style={{
                background: C.surface,
                color: C.text,
                border: `1px solid ${C.border}`,
              }}>
              <FileDown className="w-4 h-4" />
              {tr("PDF")}</button>
            <button
              onClick={handleExportCsv}
              title={t("Stáhnout data záložky {0} jako CSV", tr(tabLabelMap[tab]))}
              className="flex-1 flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-xs font-bold uppercase tracking-widest"
              style={{
                background: C.surface,
                color: C.text,
                border: `1px solid ${C.border}`,
              }}>
              <Sheet className="w-4 h-4" />
              {tr("CSV")}</button>
          </div>

          {tab === 'prehled' && <Dialog.Trigger asChild>
            <button type="button" className="print-hide min-h-11 rounded-xl px-4 py-2 text-sm font-medium" style={{ background: C.surface, color: C.text, border: `1px solid ${C.border}` }}>
              <ClipboardList className="mr-2 inline h-4 w-4" aria-hidden="true" />{tr('Export dne')}
            </button>
          </Dialog.Trigger>}
          <button type="button" onClick={() => setExportOpen(true)} className="min-h-11 rounded-xl px-4 py-2 text-sm font-medium" style={{ background: C.surface, color: C.text, border: `1px solid ${C.border}` }}><FileDown className="mr-2 inline h-4 w-4" />{tr("Export všech statistik za období")}</button>

          <div key={activeHospitalId ?? 'none'} id={`statistics-panel-${navigationTab}`} role="tabpanel" aria-labelledby={`statistics-tab-${navigationTab}`} tabIndex={0} className="stats-tab-panel min-w-0">
          {tr(tab !== 'vykonnost' && statisticsError ? statisticsLoadError : tab !== 'vykonnost' && isStatisticsLoading ? <StatisticsPreloader progress={statisticsProgress} label={t("Načítání: {0}", tr(tabLabelMap[tab]))} /> : <>
          {/* ── Přehled ── (vždy renderováno při tisku, bez page-breaks) */}
          {tr((tab === 'prehled') && (
            <div className="flex flex-col gap-3 print-section">

              <OverviewMeasures items={[
                { label: 'Obsazeno', value: `${busyCount}/${rooms.length}`, color: C.orange },
                { label: 'Volno', value: freeCount, color: C.green },
                { label: `Výkony (${period})`, value: totalOps },
                { label: `Využití (${period})`, value: hasPeriodCapacity ? `${avgUtil} %` : '—' },
              ]} />

              {/* Srovnání období */}
              <MobileCard className="m-unified-card">
                <div className="m-unified-card-header mb-3">
                  <h2 className="m-unified-card-title stats-card-title">{tr("Srovnání období")}</h2>
                </div>
                <StatisticsTrendStrip period={period} palette={C} />
              </MobileCard>

              {specialtyBreakdown}

              <OverviewWorkingHours rows={overviewPeriodRoomRows} />
              <p className="flex flex-wrap justify-between gap-2 px-1 text-xs" style={{ color: C.muted }}>
                <span>{tr("Nejvyšší: ")}{hasPeriodCapacity ? `${peakUtil} %` : '—'}</span>
                <span>{tr("Nejnižší: ")}{hasPeriodCapacity ? `${minUtil} %` : '—'}</span>
              </p>
            </div>
          ))}

          {/* ── Sály ── (propracovaný RoomsTab) */}
          {tr((tab === 'saly') && (
            <div className="flex flex-col gap-3 print-section">

              <RoomsTab
                rooms={allRooms}
                statusHistory={allStatusHistory}
                calendarHistory={allDayHistory}
                periodLabel={period}
                onRoomSelect={selectRoom}
                calculateRoomUtilization={calculateRoomUtilization}
                countOperationsInWorkingHours={countOperationsInWorkingHours}
                calculateRoomUtilizationForDay={calculateRoomUtilizationForDay}
                countOperationsForDay={countOperationsForDay}
                workflowSteps={WORKFLOW_STEPS}
              />
            </div>
          ))}

          {/* ── Fáze — propracovaný PhasesTab ── */}
          {tr((tab === 'faze') && (
            <div className="flex flex-col gap-3 print-section">

              <PhasesTab
                rooms={allRooms}
                statusHistory={allStatusHistory}
                calendarHistory={allDayHistory}
                periodLabel={period}
                workflowSteps={WORKFLOW_STEPS}
                avgStepDurations={avgStepDurations}
                workflowAgg={workflowAgg}
              />
            </div>
          ))}

          {tr((tab === 'vykonnost') && (
            <div className="flex flex-col gap-3 print-section">
              <PerformanceTab
                rooms={allRooms}
                history={performance.history}
                isLoading={performance.isLoading || performance.isRefreshing}
                error={performance.error}
                loadedAt={performance.loadedAt}
                loadingProgress={performance.progress}
                excludeShortPhases={excludeShortPhases}
                onExcludeShortPhasesChange={setExcludeShortPhases}
                onRefresh={() => { void performance.refresh(); }}
              />
            </div>
          ))}

          {tr((navigationTab === 'finance') && (
            <div className="mb-3 print-hide">
            <MobilePillTabs<'finance' | 'sazby'>
              tabs={[{ id: 'finance', label: 'Finance' }, { id: 'sazby', label: 'Nastavení sazby' }]}
              value={tab === 'sazby' ? 'sazby' : 'finance'}
              onChange={setTab}
            />
            </div>
          ))}

          {/* ── Finance & náklady (z hourly_operating_cost × historie) ── */}
          {tr((tab === 'finance') && (
            <div className="flex flex-col gap-3 print-section">

              <FinanceTab
                rooms={allRooms}
                totalOps={totalOps}
                avgUtilization={avgUtil}
                periodLabel={period}
                statusHistory={allStatusHistory}
                calendarHistory={allDayHistory}
                notifications={notifications}
              />
            </div>
          ))}

          {/* ── Hodinové sazby — sekce Financí se správou nákladových sazeb ── */}
          {tr((tab === 'sazby') && (
            <div className="flex flex-col gap-3 print-section">

              <FinanceTab
                rooms={allRooms}
                totalOps={totalOps}
                avgUtilization={avgUtil}
                periodLabel={period}
                statusHistory={allStatusHistory}
                notifications={notifications}
                view="rates"
              />
            </div>
          ))}

          {/* ── Notifikace ── */}
          {tr((tab === 'notifikace') && (
            <div className="flex flex-col gap-3 print-section">

              <MobileSectionLabel>{tr("Přehled notifikací")}</MobileSectionLabel>
              <NotificationsTab
                notifications={notifications}
                statusHistory={allStatusHistory}
                calendarHistory={allDayHistory}
                rooms={allRooms}
                periodLabel={periodLabelMap[period]}
              />
            </div>
          ))}


          {/* ── Zařízení ── */}
          {tr((tab === 'zarizeni') && (
            <div className="flex flex-col gap-3 print-section">

              <MobileSectionLabel>{tr("Připojená zařízení")}</MobileSectionLabel>
              <DevicesTab
                devices={devices}
                periodLabel={periodLabelMap[period]}
              />
            </div>
          ))}
          </>)}
          </div>
        </div>
      </div>
      ))}

      {/* ========== DESKTOP (hidden md:block) ========== */}
      {tr(!isMobileViewport && (
      <div className="statistics-module statistics-settings statistics-desktop hidden md:block w-full" data-print-area="statistics"
        data-stats-design={tab === 'prehled' || navigationTab === 'finance' || sectionTab ? 'astra' : undefined} data-astra-tone={tone}>
      <header className="statistics-page-header mb-7 print-hide">
        <ModulePageHeading showClock={false}
          icon={BarChart3}
          kicker={tr("OPERATINGROOM CONTROL")}
          title={tr("STATISTIKY")}
        />
        <div className="astra-header-nav">
          <StatisticsNavigation value={navigationTab} onChange={setTab} />
          <AstraToneSwitch tone={tone} onSwitch={switchTone} />
        </div>
        <LiveClock />
      </header>

      <div className="statistics-tabs stats-commandbar print-hide mb-4" style={{ border: `1px solid ${C.border}` }}>
        <div className="stats-commandbar-filters">
          {/* Přehled je vždy za provozní den, místo období má přepínač sekcí dne; číslo je počet sálů nebo fází v tabulce sekce. */}
          {navigationTab === 'finance' && (
            <>
            <div className="stats-day-title">
              <p>{tr('Finance')} <span aria-hidden="true">/</span> <b>{tr(tab === 'sazby' ? 'Nastavení sazby' : FINANCE_SECTIONS.find(section => section.value === financeSection)?.label)}</b></p>
              <h2>{tab === 'sazby' ? tr('Hodinové sazby operačních sálů') : financeScopeLabel}</h2>
            </div>
            <div className="print-hide" role="group" aria-label={tr('Sekce financí')}>
              {FINANCE_SECTIONS.map(({ value, label, Icon }) => <button key={value} type="button" aria-pressed={tab === 'finance' && financeSection === value} onClick={() => { setTab('finance'); setFinanceSection(value); }}>
                <Icon size={16} aria-hidden="true" />{tr(label)}<span aria-hidden="true">{financeHeader.counts?.[value] || '—'}</span></button>)}
              {/* Sazby jsou nastavení všech sálů, na období ani na načtené historii nezávisí. */}
              <button type="button" aria-pressed={tab === 'sazby'} onClick={() => setTab('sazby')}>
                <SlidersHorizontal size={16} aria-hidden="true" />{tr('Nastavení sazby')}<span aria-hidden="true">{allRooms.length || '—'}</span></button>
            </div>
            </>
          )}
          {sectionTab && isSectionTab(tab) && (
            <>
            <div className="stats-day-title">
              <p>{tr(sectionTab.label)} <span aria-hidden="true">/</span> <b>{tr(sectionTab.sections.find(section => section.value === tabSections[tab])?.label)}</b></p>
              <h2>{tabScopeLabel}</h2>
            </div>
            <div className="print-hide" role="group" aria-label={tr(sectionTab.group)}>
              {sectionTab.sections.map(({ value, label, Icon }) => <button key={value} type="button" aria-pressed={tabSections[tab] === value} onClick={() => setTabSections(current => ({ ...current, [tab]: value }))}>
                <Icon size={16} aria-hidden="true" />{tr(label)}<span aria-hidden="true">{tabHeader.counts?.[value] || '—'}</span></button>)}
            </div>
            </>
          )}
          {tab === 'prehled' ? (
            <>
            <div className="stats-day-title">
              <p>{tr('Přehled')} <span aria-hidden="true">/</span> <b>{tr(DAY_REPORT_VIEWS[dayView])}</b></p>
              <h2>{metricsDay.toLocaleDateString(getAppLocale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</h2>
            </div>
            <div className={`${overviewStyles.switch} print-hide`} role="group" aria-label={tr("Provozní přehled")}>
              <button type="button" aria-pressed={dayView === 'rooms'} onClick={() => setDayView('rooms')}><LayoutGrid size={16} aria-hidden="true" />{tr("Sály")}<span aria-hidden="true">{dayRooms.length}</span></button>
              <button type="button" aria-pressed={dayView === 'summary'} onClick={() => setDayView('summary')}><PieChart size={16} aria-hidden="true" />{tr("Souhrn dne")}<span aria-hidden="true">{dayPhaseSummary.phases.length}</span></button>
              <button type="button" aria-pressed={dayView === 'metrics'} onClick={() => setDayView('metrics')}><Clock3 size={16} aria-hidden="true" />{tr("Časové metriky")}<span aria-hidden="true">{dayRooms.length}</span></button>
              <button type="button" aria-pressed={dayView === 'errors'} onClick={() => setDayView('errors')}><TriangleAlert size={16} aria-hidden="true" />{tr("Chybné zadání")}<span aria-hidden="true">{dayStarts.length > 0 ? dayEntryErrorCount : '—'}</span></button>
            </div>
            </>
          ) : (
            <div className="stats-commandbar-period">
              {/* Výkonnost má vlastní výběr měsíce a sálu vedle kalendáře. */}
              {tab !== 'vykonnost' && tab !== 'sazby' && tab !== 'zarizeni' && (
                <div role="group" aria-label={tr("Období")} className="flex items-center gap-1 rounded-lg"
                  style={{ background: C.surface, border: `1px solid ${C.border}` }}>
                  {(['den', 'týden', 'měsíc', 'rok'] as Period[]).map(p => (
                    <button key={p} type="button" onClick={() => { setPeriod(p); setFinancePeriodKey(key => key + 1); }} aria-pressed={period === p && !(tab === 'finance' && financeHeader.day) && !(sectionTab && tabHeader.day)}
                      style={{ background: period === p ? C.surfaceActive : 'transparent', color: period === p ? C.text : C.muted }}>
                      {tr(p.charAt(0).toUpperCase() + p.slice(1))}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          {/* Notifikace a zařízení z délek fází nevycházejí. */}
          {tab !== 'prehled' && tab !== 'sazby' && tab !== 'notifikace' && tab !== 'zarizeni' && (
            <>
              <label className="stats-phase-filter" title={tr("Filtr nemění počty výkonů ani uložené záznamy.")}>
                <input type="checkbox" checked={excludeShortPhases} onChange={event => setExcludeShortPhases(event.target.checked)}
                  aria-describedby="stats-phase-filter-note" className="h-4 w-4 shrink-0 accent-cyan-400" />
                {tr("Vynechat fáze kratší než 1 minutu")}
              </label>
              <span className="sr-only" id="stats-phase-filter-note">{tr("Filtr nemění počty výkonů ani uložené záznamy.")}</span>
            </>
          )}
        </div>
        <div className="stats-commandbar-actions" role="group" aria-label={tr("Tisk a export")}>
          <button type="button" onClick={handlePrint} title={t("Vytisknout report záložky {0} v novém okně", activeReportLabel)}>
            <Printer size={16} aria-hidden="true" />{tr("Tisk")}
          </button>
          <button type="button" onClick={handleExportPdf} title={t("PDF report záložky {0} – v dialogu zvolte Uložit jako PDF", activeReportLabel)}>
            <FileDown size={16} aria-hidden="true" />{tr("PDF")}
          </button>
          <button type="button" onClick={handleExportCsv} title={t("Stáhnout data záložky {0} jako CSV pro tabulkový procesor", activeReportLabel)}>
            <Sheet size={16} aria-hidden="true" />{tr("CSV")}
          </button>
          {tab === 'prehled' && <Dialog.Trigger asChild>
            <button type="button" data-day-export><ClipboardList size={16} aria-hidden="true" />{tr('Export dne')}</button>
          </Dialog.Trigger>}
          <button type="button" onClick={() => setExportOpen(true)} className="stats-period-export" title={tr('Export všech statistik za období')}>
            <FileDown size={16} aria-hidden="true" />{tr("Export období")}
          </button>
        </div>
        {/* Srovnání se počítá za posledních 24 hodin, ne za vybraný den. */}
        {tab === 'prehled' && <StatisticsTrendStrip period={period} palette={C} windowLabel="24 h" />}
      </div>

      {/* ── Tab content ──
          Obrazovka zůstává nezávislá na samostatném tiskovém reportu. */}
      <div key={activeHospitalId ?? 'none'} id={`statistics-panel-${navigationTab}`} role="tabpanel" aria-labelledby={`statistics-tab-${navigationTab}`} tabIndex={0} className="stats-tab-panel min-w-0">
        {tr(tab !== 'vykonnost' && statisticsError ? statisticsLoadError : tab !== 'vykonnost' && isStatisticsLoading ? <StatisticsPreloader progress={statisticsProgress} label={t("Načítání: {0}", tr(tabLabelMap[tab]))} /> : <>
        {tr((tab==='prehled') && (
          <div key="prehled" className={`${overviewStyles.overview} print-section`}>
            <div className={overviewStyles.dayLayout}>
              <section className={overviewStyles.dayPanel} aria-label={tr("Provozní den")}>
                {/* Jeden box: den s ukazateli a data; den se vybírá v kalendáři vedle. Společný všem sekcím Přehledu. */}
                <div className={overviewStyles.tableCard}>
                  <div className={overviewStyles.dayHeader}>
                    <OverviewMeasures inline items={[
                      { label: 'Výkony', hint: 'Začátky po hodinách', icon: <ClipboardList size={17} />, value: dayStats.totalOps,
                        graphic: dayStarts.length > 0 && <OverviewStartHours starts={dayStarts} />,
                        foot: dayPeakHour ? { tone: 'info', label: 'Nejvíc začátků', text: dayPeakHour } : { tone: 'info', label: 'Bez výkonu' } },
                      { label: 'Vytížení sálů', hint: 'Průměr plánovaně otevřených sálů', icon: <Gauge size={17} />,
                        value: dayStats.openRooms > 0 ? `${dayStats.avgUtil} %` : '—',
                        graphic: dayStats.openRooms > 0 && <OverviewMeter percent={dayStats.avgUtil} label="Vytížení sálů" />,
                        foot: overviewInsights[0] && { tone: overviewInsights[0].tone, label: overviewInsights[0].title, text: t('Otevřeno {0}', dayStats.openRooms) } },
                      { label: 'Sály s provozem', hint: 'Plný dílek je sál s provozem', icon: <LayoutGrid size={17} />,
                        value: `${dayStats.activeRooms} / ${dayRooms.length}`,
                        graphic: dayRooms.length > 0 && <OverviewRoomTicks rooms={dayRoomActivity} />,
                        foot: dayIdleRooms.length > 0
                          ? { tone: 'warn', label: 'Bez provozu', text: dayIdleRooms.join(', ') }
                          : { tone: 'good', label: 'Všechny sály v provozu' } },
                    ]} />
                  </div>

                {dayView === 'metrics' ? (
                  <div>
                    <RoomMetricsTable key={metricsDay.getTime()} title="Provozní metriky jednotlivých sálů" rows={dayMetricsRows()} />
                  </div>
                ) : dayView === 'errors' ? (
                  <OverviewEntryErrors key={metricsDay.getTime()} rooms={dayEntryErrors} columns={operationPhaseColumns}
                    selectedId={selectedOpId} onSelect={selectOperation} />
                ) : dayView === 'summary' ? (
                  <>
                  <OverviewDayCourse key={`course-${metricsDay.getTime()}`} rooms={dayCourseRooms} phases={operationPhaseColumns}
                    day={dayCourseBounds} isCurrentDay={metricsDay.getTime() === operationalToday().getTime()}
                    selectedId={selectedOpId} onSelect={selectOperation} roomIcon={<DoorOpen size={14} />} />
                  <OverviewRoomCards rows={dayMetricsRows()} operationsByRoom={operationsByRoom}
                    showStatus={metricsDay.getTime() === operationalToday().getTime()} />
                  <OverviewPhaseTable key={metricsDay.getTime()} title="Fáze operačního cyklu" phases={dayPhaseSummary.phases} totalMilliseconds={dayPhaseSummary.totalMilliseconds}
                    pause={dayPhasePauses} note={dayPhaseNote} emptyText="Pro vybraný den nejsou zaznamenané fáze." />
                  </>
                ) : (
                  <OverviewRoomOperations key={metricsDay.getTime()} title="Výkony jednotlivých sálů" selectedId={selectedOpId} columns={operationPhaseColumns}
                    rooms={orbitRooms.map(room => ({
                      id: room.id, name: room.label,
                      utilization: room.centerLabel ?? `${room.percent} %`,
                      percent: room.percent, color: room.color, closed: room.dimmed === true,
                      operations: operationsByRoom.get(room.id) ?? [],
                    }))}
                    onSelect={selectOperation}
                    emptyText="Žádné sály k zobrazení." />
                )}
                </div>
              </section>

              <aside className={overviewStyles.daySidebar} aria-label={tr("Vybraný provozní den")}>
                <GlassCalendar className={`${overviewStyles.calendar} print-hide`}
                  value={metricsDay} onChange={setMetricsDay} heat={dayActivityHeat}
                  accent={OVERVIEW_CALENDAR_ACCENT} today={operationalToday()} browseFuture />
                <OverviewMeasures inline className={overviewStyles.sideMeasure} items={[{
                  label: 'Počet chybných zadání (fáze kratší než 1 min)', icon: <TriangleAlert size={17} />,
                  // Den bez jediného výkonu nemá co kontrolovat, není to nula.
                  value: dayStarts.length > 0 ? dayShortEntries.reduce((sum, room) => sum + room.count, 0) : '—',
                  graphic: dayStarts.length > 0 && <OverviewRoomBars rooms={dayShortEntries} label="Chybná zadání po sálech" />,
                }]} />
                <section className={overviewStyles.insights}>
                  <h3>{tr("Doporučení pro vybraný den")}</h3>
                  <ul>{overviewInsights.map(item => <li key={item.title} data-tone={item.tone}>
                    <div><strong>{tr(item.title)}</strong><p>{tr(item.text)}</p></div>
                  </li>)}</ul>
                </section>
              </aside>
            </div>
          </div>
        ))}

        {/* ── Finance & náklady (z hourly_operating_cost × historie) ── */}
        {tr((tab==='finance' || tab==='sazby') && (
          <div key="finance">
          <FinanceTab
              view={tab === 'sazby' ? 'rates' : 'finance'}
              dashboard={financeDashboard}
              rooms={allRooms}
              totalOps={totalOps}
              avgUtilization={avgUtil}
              periodLabel={period}
              statusHistory={allStatusHistory}
              calendarHistory={allDayHistory}
              notifications={notifications}
            />
          </div>
        ))}

        {/* ── Sály — propracovaný RoomsTab ── */}
        {tr((tab==='saly') && (
          <div key="saly" className="space-y-5 print-section">
            <RoomsTab
              dashboard={tabDashboard('saly')}
              rooms={allRooms}
              statusHistory={allStatusHistory}
              calendarHistory={allDayHistory}
              periodLabel={period}
              onRoomSelect={selectRoom}
              calculateRoomUtilization={calculateRoomUtilization}
              countOperationsInWorkingHours={countOperationsInWorkingHours}
              calculateRoomUtilizationForDay={calculateRoomUtilizationForDay}
              countOperationsForDay={countOperationsForDay}
              workflowSteps={WORKFLOW_STEPS}
            />
          </div>
        ))}

        {/* ── Fáze — propracovaný PhasesTab ── */}
        {tr((tab==='faze') && (
          <div key="faze" className="space-y-5 print-section">
            <PhasesTab
              dashboard={tabDashboard('faze')}
              rooms={allRooms}
              statusHistory={allStatusHistory}
              calendarHistory={allDayHistory}
              periodLabel={period}
              workflowSteps={WORKFLOW_STEPS}
              avgStepDurations={avgStepDurations}
              workflowAgg={workflowAgg}
            />
          </div>
        ))}

        {tr((tab==='vykonnost') && (
          <div key="vykonnost" className="space-y-5 print-section">
            <PerformanceTab
              dashboard={tabDashboard('vykonnost')}
              rooms={allRooms}
              history={performance.history}
              isLoading={performance.isLoading || performance.isRefreshing}
              error={performance.error}
              loadedAt={performance.loadedAt}
              loadingProgress={performance.progress}
              excludeShortPhases={excludeShortPhases}
              onExcludeShortPhasesChange={setExcludeShortPhases}
              onRefresh={() => { void performance.refresh(); }}
            />
          </div>
        ))}

        {/* ── Notifikace ── (nový tab) */}
        {tr((tab==='notifikace') && (
        <div key="notifikace" className="flex flex-col gap-5 print-section">
          <NotificationsTab
            dashboard={tabDashboard('notifikace')}
            notifications={notifications}
            statusHistory={allStatusHistory}
            calendarHistory={allDayHistory}
            rooms={allRooms}
            periodLabel={periodLabelMap[period]}
          />
        </div>
        ))}

        {/* ── Zařízení ── (nový tab) */}
        {tr((tab==='zarizeni') && (
        <div key="zarizeni" className="flex flex-col gap-5 print-section">
          <DevicesTab
            dashboard={tabDashboard('zarizeni')}
            devices={devices}
            periodLabel={periodLabelMap[period]}
          />
        </div>
        ))}

        </>)}
        </div>

      </div>
      ))}
      {/* ── Room detail panel (shared mobile + desktop) �����─ */}
      {tr(selectedRoom&&(
        <RoomDetailPanel
          room={selectedRoom}
          onClose={() => setRoomSelection(null)}
          workflowSteps={WORKFLOW_STEPS}
          period={period}
          selectedDay={roomSelection?.day ?? null}
          history={filterStatisticsPhaseDurations(roomSelection?.day ? allDayHistory : allStatusHistory, excludeShortPhases)}
          trendHistory={filterStatisticsPhaseDurations(allDayHistory, excludeShortPhases)}
          loading={isStatisticsLoading}
          error={reportSourceErrors.statusHistory || reportSourceErrors.dayHistory}
        />
      ))}
    </Dialog.Root>
    </StatisticsReportContext.Provider>
    </StatisticsPhaseFilterContext.Provider>
  );
};

export default memo(StatisticsModule);
