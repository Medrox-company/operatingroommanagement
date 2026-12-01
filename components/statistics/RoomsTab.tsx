'use client';
import { formatFixed } from '../../lib/i18n/language';
/**
 * RoomsTab — Detailní přehled operačních sálů ve statistikách.
 *
 * Zobrazuje:
 *   • Souhrnné KPI karty (obsazeno/volno/úklid/údržba)
 *   • Využití per sál (bar chart + radial gauges)
 *   • Status breakdown per sál (stacked bar)
 *   • Interaktivní karty sálů s detaily
 *   • Porovnávací tabulka výkonu
 */

// i18n-presentation-enabled
import { t, tr } from '../../lib/i18n/translate';
import { getAppLocale, getAppLanguage } from '../../lib/i18n/language';
import { useAppLanguage } from '../../contexts/LanguageContext';


import React, { useEffect, useMemo, useState, memo } from 'react';
import { Activity, ArrowDownAZ, BarChart3, ChevronRight, LayoutGrid, List } from 'lucide-react';

import { RoomStatus, type OperatingRoom } from '../../types';
import { isSurgeryPhaseEvent } from '../../lib/statistics-performance';
import { isRoomBusyByStep } from '../../lib/statistics-room-activity';
import type { StatusHistoryRow } from '../../lib/db';
import {
  C, Card, DistributionHeader, DistributionRing,
  formatMinutes, formatPercent, formatNumber
} from './shared';
// Čitelné grafy v jazyce aplikace (stejné jako v záložce Přehled)
import { GlassCalendar, InsightPanel } from './AppCharts';
import type { InsightItem } from './AppCharts';
import type { TabDashboard } from './tab-dashboard';
import { RoomsDashboard } from './RoomsDashboard';
import type { RoomsModel, RoomsSection } from './RoomsDashboard';
import { roomCurrentState } from './StatisticsPrimitives';
import { useStatisticsReport } from './StatisticsReportContext';
import { useStatisticsPhaseHistory } from './StatisticsPhaseFilterContext';
import { hasStatisticsRoomCapacity, scopeStatisticsRooms, statisticsDayWindow, statisticsPeriodWindow, STATISTICS_ROOM_SCOPE_NOTE } from '../../lib/statistics-room-scope';

// ─────────────────────────────────────────────────────────────────────────────
// Types & Props
// ─────────────────────────────────────────────────────────────────────────────
// Stejný Period typ jako v StatisticsModule — česká jména
type Period = 'den' | 'týden' | 'měsíc' | 'rok';
type ViewMode = 'grid' | 'list';

export interface RoomsTabProps {
  rooms: OperatingRoom[];
  statusHistory: StatusHistoryRow[];
  /** Delší databázová historie určená pro výběr konkrétního dne v kalendáři. */
  calendarHistory: StatusHistoryRow[];
  periodLabel: Period;
  onRoomSelect?: (room: OperatingRoom, day: Date | null) => void;
  calculateRoomUtilization: (room: OperatingRoom, history: StatusHistoryRow[], period: Period) => number;
  countOperationsInWorkingHours: (room: OperatingRoom, history: StatusHistoryRow[], period: Period) => number;
  calculateRoomUtilizationForDay: (room: OperatingRoom, history: StatusHistoryRow[], date: Date) => number;
  countOperationsForDay: (room: OperatingRoom, history: StatusHistoryRow[], date: Date) => number;
  workflowSteps: Array<{ title: string; color: string }>;
  /** Jen na počítači: záložka ve vzhledu Přehledu. Bez něj zůstává mobilní podoba. */
  dashboard?: TabDashboard;
}

const ROOM_CARD_CLASS = 'stats-rooms-panel';
const DAY_KEYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;
const OPERATIONAL_DAY_START_HOUR = 7;

function operationalToday(now: Date = new Date()): Date {
  const day = new Date(now);
  if (day.getHours() < OPERATIONAL_DAY_START_HOUR) day.setDate(day.getDate() - 1);
  day.setHours(0, 0, 0, 0);
  return day;
}

function operationalDayBounds(date: Date): { start: Date; end: Date } {
  const start = new Date(date);
  start.setHours(OPERATIONAL_DAY_START_HOUR, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { start, end };
}

function operationalDayKey(timestamp: Date): string {
  const day = new Date(timestamp);
  if (day.getHours() < OPERATIONAL_DAY_START_HOUR) day.setDate(day.getDate() - 1);
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
}

/** Vrátí pouze část intervalu, která leží v nastavené pracovní době sálu. */
function roomWorkingOverlapSeconds(room: OperatingRoom, start: Date, end: Date): number {
  const startMs = start.getTime();
  const endMs = end.getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return 0;

  let seconds = 0;
  const cursor = new Date(start);
  cursor.setHours(0, 0, 0, 0);
  const lastDay = new Date(end);
  lastDay.setHours(0, 0, 0, 0);

  while (cursor <= lastDay) {
    const schedule = room.weeklySchedule?.[DAY_KEYS[cursor.getDay()]];
    if (schedule?.enabled && hasStatisticsRoomCapacity(room, statisticsDayWindow(cursor, 0))) {
      const workStart = new Date(cursor);
      workStart.setHours(schedule.startHour, schedule.startMinute, 0, 0);
      const workEnd = new Date(cursor);
      workEnd.setHours(schedule.endHour, schedule.endMinute, 0, 0);
      const overlapStart = Math.max(startMs, workStart.getTime());
      const overlapEnd = Math.min(endMs, workEnd.getTime());
      if (overlapEnd > overlapStart) seconds += (overlapEnd - overlapStart) / 1_000;
    } else {
      const nextDay = new Date(cursor);
      nextDay.setDate(nextDay.getDate() + 1);
      const overlapStart = Math.max(startMs, cursor.getTime());
      const overlapEnd = Math.min(endMs, nextDay.getTime());
      if (overlapEnd > overlapStart) seconds += (overlapEnd - overlapStart) / 1000;
    }
    cursor.setDate(cursor.getDate() + 1);
  }

  return seconds;
}

// ─────────────────────────────────────────────────────────────────────────────
// Sub-components
// ─────────────────────────────────────────────────────────────────────────────

/** Status badge mini chip */
const StatusBadge = memo(({ status, color }: { status: string; color: string }) => { useAppLanguage(); return (
  <div
    className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[9px] font-semibold uppercase tracking-[0.1em]"
    style={{ background: `${color}10`, color, border: `1px solid ${color}28` }}
  >
    <div className="w-1.5 h-1.5 rounded-full" style={{ background: color }} />
    {tr(status)}
  </div>
); });
StatusBadge.displayName = 'StatusBadge';

/** Kompaktní karta sálu ve stejném stylu jako finanční a notifikační dlaždice. */
const RoomCard = memo(({
  room,
  utilization,
  opsCount,
  avgOpTime,
  hasCapacity,
  onClick,
}: {
  room: OperatingRoom;
  utilization: number;
  opsCount: number;
  avgOpTime: number | null;
  hasCapacity: boolean;
  onClick: () => void;
}) => {
  useAppLanguage();
  const st = roomCurrentState(room);

  const utilColor = utilization >= 80 ? C.green : utilization >= 50 ? C.yellow : utilization > 0 ? C.orange : C.muted;

  return (
    <button type="button" onClick={onClick} className="w-full cursor-pointer rounded-lg text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70">
      <Card className={`relative h-full overflow-hidden !rounded-lg ${ROOM_CARD_CLASS}`}>
        <div className="relative flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[9px] font-semibold uppercase tracking-[0.13em]" style={{ color: C.muted }}>{tr("Operační sál")}</p>
            <h3 className="stats-card-title mt-1 text-[13px] font-semibold leading-tight" style={{ color: C.textHi }}>{room.name}</h3>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <StatusBadge status={st.label} color={st.color} />
              {tr(room.isSeptic && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-500/15 text-red-400 font-bold">{tr("SEP")}</span>
              ))}
              {tr(room.isEmergency && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-orange-500/15 text-orange-400 font-bold">{tr("URG")}</span>
              ))}
            </div>
          </div>

          <div className="shrink-0 text-right">
            <p className="text-[24px] font-semibold leading-none tabular-nums" style={{ color: C.textHi }}>{tr(hasCapacity ? Math.round(utilization) : '—')}{tr(hasCapacity && <span className="ml-0.5 text-[11px]" style={{ color: utilColor }}>%</span>)}</p>
            <p className="mt-1 text-[8px] uppercase tracking-[0.1em]" style={{ color: C.faint }}>{tr("využití")}</p>
          </div>
        </div>

        <div className="mt-4 h-1 overflow-hidden rounded-full" style={{ background: C.ghost }}>
          <div className="h-full rounded-full" style={{ width: `${Math.min(100, utilization)}%`, background: utilColor }} />
        </div>

        <div className="mt-3 grid grid-cols-2 gap-x-3">
          {tr([
            ['Výkony', String(opsCount)],
            ['Prům. čas', avgOpTime === null ? '—' : formatMinutes(avgOpTime)],
            ['Fronta', `${room.queueCount ?? 0} pac.`],
            ['Sazba', room.hourlyOperatingCost ? `${formatNumber(room.hourlyOperatingCost, 0)} Kč/h` : '—'],
          ].map(([label, value]) => (
            <div key={label} className="py-2" style={{ borderTop: `1px solid ${C.border}` }}>
              <p className="text-[8px] uppercase tracking-[0.08em]" style={{ color: C.faint }}>{tr(label)}</p>
              <p className="mt-1 truncate text-[10px] font-semibold tabular-nums" style={{ color: C.textHi }}>{tr(value)}</p>
            </div>
          )))}
        </div>

        <div className="mt-3 flex items-center justify-end gap-1 border-t pt-2 text-[10px] font-semibold" style={{ color: C.accent, borderColor: C.ghost }}>
          <span>{tr("Detail")}</span>
          <ChevronRight size={12} />
        </div>
      </Card>
    </button>
  );
});
RoomCard.displayName = 'RoomCard';

const SortChip: React.FC<{
  label: string;
  detail: string;
  active: boolean;
  icon: React.ElementType;
  onClick: () => void;
}> = ({ label, detail, active, icon: Icon, onClick }) => { useAppLanguage(); return (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={active}
    className="flex min-h-10 items-center gap-2 rounded-md px-2.5 py-1.5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70"
    style={{
      background: active ? C.surfaceActive : 'transparent',
      border: `1px solid ${active ? `${C.accent}28` : 'transparent'}`,
    }}
  >
    <span
      className="flex shrink-0 items-center justify-center"
      style={{ color: active ? C.accent : C.muted }}
    >
      <Icon className="h-3.5 w-3.5" />
    </span>
    <span className="text-[10px] font-medium" style={{ color: active ? C.textHi : C.muted }}>
      {tr(label)}
      <span className="block text-[9px] font-normal" style={{ color: C.muted }}>{tr(detail)}</span>
    </span>
  </button>
); };

// ─────────────────────────────────────────────────────────────────────────────
// Main Component
// ─────────────────────────────────────────────────────────────────────────────
export const RoomsTab: React.FC<RoomsTabProps> = memo(({
  rooms: allRooms,
  statusHistory,
  calendarHistory,
  periodLabel,
  onRoomSelect,
  calculateRoomUtilization,
  countOperationsInWorkingHours,
  calculateRoomUtilizationForDay,
  countOperationsForDay,
  workflowSteps,
  dashboard,
}) => {
  useAppLanguage();
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [sortBy, setSortBy] = useState<'name' | 'utilization' | 'operations'>('utilization');
  const [calendarDay, setCalendarDay] = useState(() => operationalToday());
  const [calendarSelectionActive, setCalendarSelectionActive] = useState(false);
  // Volba období v hlavičce zruší vybraný den.
  const periodKey = dashboard?.periodKey;
  useEffect(() => {
    if (periodKey === undefined) return;
    setCalendarSelectionActive(false);
    setCalendarDay(operationalToday());
  }, [periodKey]);

  const selectedDayBounds = useMemo(() => operationalDayBounds(calendarDay), [calendarDay, getAppLanguage()]);
  const selectedDayLabel = useMemo(() => calendarDay.toLocaleDateString(getAppLocale(), {
    day: 'numeric', month: 'long', year: 'numeric',
  }), [calendarDay, getAppLanguage()]);
  const activePeriodLabel = calendarSelectionActive ? selectedDayLabel : periodLabel;
  const openRoom = (room: OperatingRoom) => onRoomSelect?.(room, calendarSelectionActive ? calendarDay : null);
  const roomScope = useMemo(() => scopeStatisticsRooms(allRooms, calendarSelectionActive ? calendarHistory : statusHistory,
    calendarSelectionActive ? statisticsDayWindow(calendarDay) : statisticsPeriodWindow(periodLabel)),
  [allRooms, calendarHistory, statusHistory, calendarSelectionActive, calendarDay, periodLabel, getAppLanguage()]);
  const rooms = roomScope.rooms;
  const analysisHistory = useStatisticsPhaseHistory(roomScope.history);
  const calendarMinDate = useMemo(() => {
    const day = operationalToday();
    day.setDate(day.getDate() - 30);
    return day;
  }, [getAppLanguage()]);

  const calendarHeat = useMemo(() => {
    const counts: Record<string, number> = {};
    calendarHistory.forEach(event => {
      if (!event.timestamp) return;
      const date = new Date(event.timestamp);
      if (!Number.isFinite(date.getTime())) return;
      const key = operationalDayKey(date);
      counts[key] = (counts[key] ?? 0) + 1;
    });
    const maximum = Math.max(1, ...Object.values(counts));
    return Object.fromEntries(Object.entries(counts).map(([key, count]) => [key, count / maximum]));
  }, [calendarHistory, getAppLanguage()]);

  // ── Status counts ──
  const { busyCount, freeCount, cleanCount, maintCount } = useMemo(() => {
    let busy = 0, free = 0, clean = 0, maint = 0;
    rooms.forEach(r => {
      if (r.status === RoomStatus.CLEANING) clean++;
      else if (r.status === RoomStatus.MAINTENANCE) maint++;
      else if (isRoomBusyByStep(r)) busy++;
      else free++;
    });
    return { busyCount: busy, freeCount: free, cleanCount: clean, maintCount: maint };
  }, [rooms, getAppLanguage()]);

  // ── Room data with computed metrics ──
  const roomsData = useMemo(() => {
    return rooms.map(r => {
      const util = calendarSelectionActive
        ? calculateRoomUtilizationForDay(r, calendarHistory, calendarDay)
        : calculateRoomUtilization(r, statusHistory, periodLabel);
      const ops = calendarSelectionActive
        ? countOperationsForDay(r, calendarHistory, calendarDay)
        : countOperationsInWorkingHours(r, statusHistory, periodLabel);

      // Compute average operation time from history
      const roomHistory = analysisHistory.filter(h => {
        if (h.operating_room_id !== r.id) return false;
        if (!calendarSelectionActive) return true;
        const timestamp = new Date(h.timestamp).getTime();
        return Number.isFinite(timestamp)
          && timestamp >= selectedDayBounds.start.getTime()
          && timestamp < selectedDayBounds.end.getTime();
      });
      const opDurations = roomHistory
        .filter(h => isSurgeryPhaseEvent(h)
          && typeof h.duration_seconds === 'number' && Number.isFinite(h.duration_seconds) && h.duration_seconds > 0)
        .map(h => h.duration_seconds ?? 0);
      const avgOpTime = opDurations.length > 0
        ? (opDurations.reduce((a, b) => a + b, 0) / opDurations.length) / 60
        : null;

      const hasCapacity = hasStatisticsRoomCapacity(r, calendarSelectionActive ? statisticsDayWindow(calendarDay) : statisticsPeriodWindow(periodLabel));
      return { room: r, utilization: util, operations: ops, avgOpTime, hasCapacity };
    });
  }, [
    rooms, statusHistory, calendarHistory, analysisHistory, periodLabel,
    calendarSelectionActive, calendarDay, selectedDayBounds,
    calculateRoomUtilization, countOperationsInWorkingHours,
    calculateRoomUtilizationForDay, countOperationsForDay,
  , getAppLanguage()]);

  // ── Sorted rooms ──
  const sortedRooms = useMemo(() => {
    return [...roomsData].sort((a, b) => {
      if (sortBy === 'utilization') return b.utilization - a.utilization;
      if (sortBy === 'operations') return b.operations - a.operations;
      return a.room.name.localeCompare(b.room.name, getAppLocale());
    });
  }, [roomsData, sortBy, getAppLanguage()]);

  // ── Aggregate stats ──
  const avgUtilization = useMemo(() => {
    const knownCapacity = roomsData.filter(room => room.hasCapacity);
    if (knownCapacity.length === 0) return 0;
    return knownCapacity.reduce((acc, r) => acc + r.utilization, 0) / knownCapacity.length;
  }, [roomsData, getAppLanguage()]);

  const totalOps = useMemo(() => roomsData.reduce((acc, r) => acc + r.operations, 0), [roomsData, getAppLanguage()]);

  /* ── Doporučení „Co zlepšit a urychlit" — odvozená z reálných dat ── */
  const insights = useMemo<InsightItem[]>(() => {
    const out: InsightItem[] = [];
    if (roomsData.length === 0) return out;
    if (!roomsData.some(room => room.hasCapacity)) return [{ tone: 'info', title: 'Kapacita není určena', text: 'Skutečné výkony jsou zachovány. Bez provozní doby nelze vyhodnotit vytížení ani doporučovat přesuny výkonů.' }];

    // 1) Celkové vytížení
    if (avgUtilization >= 80) {
      out.push({
        tone: 'good',
        title: 'Vysoké vytížení',
        text: `Průměr ${Math.round(avgUtilization)} %. Kapacita je téměř vyčerpaná — zvaž rozšíření provozní doby nebo přesun výkonů na méně vytížené sály.`,
      });
    } else if (avgUtilization >= 50) {
      out.push({
        tone: 'info',
        title: 'Dobré vytížení',
        text: `Průměr ${Math.round(avgUtilization)} %. Stále je prostor zařadit kratší výkon na sály pod průměrem.`,
      });
    } else {
      out.push({
        tone: 'warn',
        title: 'Nízké vytížení',
        text: `Průměr ${Math.round(avgUtilization)} %. Sály zůstávají dlouho volné — prověř plánování programu.`,
      });
    }

    // 2) Nejslabší sál
    const weakest = [...roomsData]
      .filter(r => r.hasCapacity)
      .filter(r => r.room.status !== RoomStatus.MAINTENANCE)
      .sort((a, b) => a.utilization - b.utilization)[0];
    if (weakest && weakest.utilization < 50) {
      out.push({
        tone: 'warn',
        title: `Nevyužitý sál: ${weakest.room.name}`,
        text: `Vytížení jen ${Math.round(weakest.utilization)} % při ${weakest.operations} výkonech. Přesun jednoho výkonu z vytíženého sálu vyrovná zátěž.`,
      });
    }

    // 3) Dlouhý průměrný výkon
    const slowest = [...roomsData]
      .filter(r => r.avgOpTime !== null && r.operations > 0)
      .sort((a, b) => (b.avgOpTime ?? 0) - (a.avgOpTime ?? 0))[0];
    if (slowest?.avgOpTime) {
      out.push({
        tone: 'info',
        title: `Nejdelší výkony: ${slowest.room.name}`,
        text: `Průměrná délka ${formatMinutes(slowest.avgOpTime)} na ${slowest.operations} výkonů. Standardizace přípravy a úklidu přinese nejrychlejší zlepšení.`,
      });
    }

    return out.slice(0, 3);
  }, [roomsData, avgUtilization, getAppLanguage()]);

  /**
   * Fáze operačního cyklu — podíl reálného času jednotlivých statusů.
   * Každý uložený interval ořízneme na pracovní dobu příslušného sálu.
   * „Sál připraven" je čekání mezi cykly, proto se nezahrnuje ani do
   * zobrazených fází, ani do celkového času pro výpočet jejich podílů.
   */
  const phaseRings = useMemo(() => {
    if (!analysisHistory || analysisHistory.length === 0 || workflowSteps.length === 0) return [];
    const totals: Record<string, number> = {};
    const roomById = new Map(rooms.map(room => [room.id, room]));
    const cycleSteps = workflowSteps.filter(step => {
      const name = step.title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
      return name !== 'sal pripraven';
    });
    cycleSteps.forEach(s => { totals[s.title] = 0; });
    totals.Pauza = totals.Pauza ?? 0;

    // Pauza má vlastní dvojici databázových událostí pause → resume. Párujeme
    // je po jednotlivých sálech, aby šlo výhradně o reálně zaznamenaný čas.
    const pauseStartByRoom = new Map<string, Date>();
    const pauseIntervalsByRoom = new Map<string, Array<{ start: Date; end: Date }>>();
    const pauseEvents = analysisHistory
      .filter(event => (event.event_type === 'pause' || event.event_type === 'resume') && event.timestamp)
      .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

    pauseEvents.forEach(event => {
      const room = roomById.get(event.operating_room_id);
      const timestamp = new Date(event.timestamp);
      if (!room || !Number.isFinite(timestamp.getTime())) return;

      if (event.event_type === 'pause') {
        if (!pauseStartByRoom.has(room.id)) pauseStartByRoom.set(room.id, timestamp);
        return;
      }

      const pauseStart = pauseStartByRoom.get(room.id);
      if (!pauseStart) return;
      const intervals = pauseIntervalsByRoom.get(room.id) ?? [];
      intervals.push({ start: pauseStart, end: timestamp });
      pauseIntervalsByRoom.set(room.id, intervals);
      pauseStartByRoom.delete(room.id);
    });

    // Otevřená pauza je měřitelná do aktuálního okamžiku pouze tehdy, když je
    // sál podle aktuálního databázového stavu stále skutečně pozastavený.
    pauseStartByRoom.forEach((pauseStart, roomId) => {
      const room = roomById.get(roomId);
      if (!room?.isPaused) return;
      const intervals = pauseIntervalsByRoom.get(roomId) ?? [];
      intervals.push({ start: pauseStart, end: new Date() });
      pauseIntervalsByRoom.set(roomId, intervals);
    });

    pauseIntervalsByRoom.forEach((intervals, roomId) => {
      const room = roomById.get(roomId);
      if (!room) return;
      intervals.forEach(interval => {
        const start = calendarSelectionActive
          ? new Date(Math.max(interval.start.getTime(), selectedDayBounds.start.getTime()))
          : interval.start;
        const end = calendarSelectionActive
          ? new Date(Math.min(interval.end.getTime(), selectedDayBounds.end.getTime()))
          : interval.end;
        totals.Pauza += roomWorkingOverlapSeconds(room, start, end);
      });
    });

    // Délky běžných fází jsou uložené na události step_change. Pokud do
    // intervalu fáze spadá pauza, odečteme ji z fáze a vykážeme samostatně,
    // takže se stejná minuta nikdy nezapočítá dvakrát.
    analysisHistory
      .filter(e => e.event_type === 'step_change' && e.duration_seconds && e.step_name)
      .forEach(e => {
        const room = roomById.get(e.operating_room_id);
        const seconds = Number(e.duration_seconds ?? 0);
        if (!room || !e.step_name || totals[e.step_name] === undefined || !Number.isFinite(seconds) || seconds <= 0) return;

        const rawEnd = new Date(e.timestamp);
        const rawStart = new Date(rawEnd.getTime() - seconds * 1_000);
        const start = calendarSelectionActive
          ? new Date(Math.max(rawStart.getTime(), selectedDayBounds.start.getTime()))
          : rawStart;
        const end = calendarSelectionActive
          ? new Date(Math.min(rawEnd.getTime(), selectedDayBounds.end.getTime()))
          : rawEnd;
        const phaseWorkingSeconds = roomWorkingOverlapSeconds(room, start, end);
        const pausedWorkingSeconds = (pauseIntervalsByRoom.get(room.id) ?? []).reduce((sum, pause) => {
          const overlapStart = new Date(Math.max(start.getTime(), pause.start.getTime()));
          const overlapEnd = new Date(Math.min(end.getTime(), pause.end.getTime()));
          return sum + roomWorkingOverlapSeconds(room, overlapStart, overlapEnd);
        }, 0);
        totals[e.step_name] += Math.max(0, phaseWorkingSeconds - pausedWorkingSeconds);
      });

    const total = Object.values(totals).reduce((a, b) => a + b, 0);
    if (total === 0) return [];
    const workflowItems = cycleSteps
      .map(s => ({
        label: s.title,
        percent: (totals[s.title] / total) * 100,
        duration: totals[s.title] / 60,
        detail: formatMinutes(Math.round(totals[s.title] / 60)),
        color: s.color,
      }))
      .filter(s => s.percent > 0)
      .sort((a, b) => b.percent - a.percent);

    if (totals.Pauza > 0 && !workflowSteps.some(step => step.title.toLocaleLowerCase(getAppLocale()) === 'pauza')) {
      workflowItems.push({
        label: 'Pauza',
        percent: (totals.Pauza / total) * 100,
        duration: totals.Pauza / 60,
        detail: formatMinutes(Math.round(totals.Pauza / 60)),
        color: C.yellow,
      });
      workflowItems.sort((a, b) => b.percent - a.percent);
    }

    return workflowItems;
  }, [analysisHistory, workflowSteps, rooms, calendarSelectionActive, selectedDayBounds, getAppLanguage()]);

  const roomsInOperation = calendarSelectionActive
    ? roomsData.filter(item => item.operations > 0 || item.utilization > 0).length
    : busyCount;

  useStatisticsReport('saly', dashboard?.section === 'live' ? {
    periodLabel: 'Aktuální stav',
    context: 'Živý stav sálů v okamžiku vytvoření reportu.',
    metrics: [],
    sections: [{
      view: 'live',
      title: 'Sály právě teď',
      columns: [{ label: 'Operační sál' }, { label: 'Aktuální stav' }, { label: 'Aktuální fáze' }, { label: 'Pacienti ve frontě', align: 'right' }],
      rows: sortedRooms.map(({ room }) => [
        room.name, roomCurrentState(room).label, workflowSteps[room.currentStepIndex]?.title ?? '—', room.queueCount ?? 0,
      ]),
      emptyMessage: 'Žádné sály k zobrazení.',
    }],
  } : {
    periodLabel: calendarSelectionActive ? `${selectedDayLabel} · provozní den 07:00–07:00` : undefined,
    requiredHistoryFrom: calendarSelectionActive ? selectedDayBounds.start.toISOString() : undefined,
    context: [
      STATISTICS_ROOM_SCOPE_NOTE,
      calendarSelectionActive
        ? `Provozní den ${selectedDayLabel}, od 07:00 do 07:00 následujícího dne.`
        : `Vybrané období: ${periodLabel}.`,
      'Využití a výkony respektují nastavenou pracovní dobu sálů. Sazba vychází ze současné konfigurace, není historickou sazbou.',
      !calendarSelectionActive && periodLabel === 'den' ? 'Počty výkonů používají posledních 24 hodin; využití se vztahuje k aktuálnímu provoznímu dni od 07:00.' : '',
      `Řazení sálů: ${sortBy === 'utilization' ? 'podle využití' : sortBy === 'operations' ? 'podle počtu výkonů' : 'abecedně'}.`,
    ].join(' '),
    metrics: [
      { label: 'Operační sály', value: rooms.length },
      { label: 'Průměrné vytížení', value: sortedRooms.some(room => room.hasCapacity !== false) ? formatPercent(avgUtilization, 0) : '—' },
      { label: 'Výkonů celkem', value: totalOps },
      { label: 'Sálů se zaznamenaným provozem', value: roomsData.filter(item => item.operations > 0 || item.utilization > 0).length },
    ],
    sections: [
      {
        view: 'rooms',
        title: 'Výkonnost všech operačních sálů',
        description: 'Průměrná délka výkonu vychází ze zaznamenaných fází chirurgického výkonu; pomlčka znamená, že odpovídající měření chybí.',
        chart: { kind: 'bars', unit: '%', description: 'Vytížení sálů', points: sortedRooms.map(({ room, utilization, hasCapacity }) => ({ label: room.name, value: hasCapacity === false ? null : utilization })) },
        columns: [
          { label: 'Sál' },
          { label: 'Využití', align: 'right' },
          { label: 'Výkony', align: 'right' },
          { label: 'Průměrný čas', align: 'right' },
          { label: 'Hodinová sazba', align: 'right' },
        ],
        rows: sortedRooms.map(({ room, utilization, operations, avgOpTime, hasCapacity }) => [
          room.name,
          hasCapacity === false ? '—' : formatPercent(utilization, 0),
          operations,
          avgOpTime === null ? '—' : formatMinutes(avgOpTime),
          room.hourlyOperatingCost ? `${formatNumber(room.hourlyOperatingCost, 0)} Kč/h` : '—',
        ]),
        emptyMessage: 'Žádné sály k zobrazení.',
      },
      {
        view: 'phases',
        title: 'Čas naměřených provozních fází',
        description: 'Intervaly jsou omezené na pracovní dobu. Spárované pauzy se odečítají z běžných fází a vykazují samostatně. Stav Sál připraven není zahrnutý do fází ani do celkového času pro výpočet podílů.',
        chart: { kind: 'bars', unit: '%', points: phaseRings.map(phase => ({ label: phase.label, value: phase.percent, color: phase.color })) },
        columns: [{ label: 'Fáze' }, { label: 'Doba', align: 'right' }, { label: 'Podíl', align: 'right' }],
        rows: phaseRings.map(phase => [phase.label, phase.detail, `${formatNumber(phase.percent, 1)} %`]),
        emptyMessage: 'Pro vybraný rozsah nejsou k dispozici naměřené fáze.',
      },
      {
        view: 'rooms',
        title: 'Doporučení podle využití a výkonnosti',
        columns: [{ label: 'Zjištění' }, { label: 'Doporučení' }],
        rows: insights.map(item => [item.title, item.text]),
        emptyMessage: 'Pro zobrazení doporučení nejsou k dispozici data sálů.',
      },
    ],
  }, dashboard?.section);

  const dashboardModel = useMemo<RoomsModel | null>(() => {
    if (!dashboard) return null;
    return {
      rooms: sortedRooms.map(({ room, utilization, operations, avgOpTime, hasCapacity }) => ({
        id: room.id, name: room.name, department: room.department ?? '',
        septic: room.isSeptic === true,
        utilization: hasCapacity ? utilization : null, operations, avgMinutes: avgOpTime, rate: room.hourlyOperatingCost || null,
        state: roomCurrentState(room), phase: workflowSteps[room.currentStepIndex] ?? null, queue: room.queueCount ?? 0,
      })),
      utilization: roomsData.some(room => room.hasCapacity) ? avgUtilization : null,
      operations: totalOps,
      phases: phaseRings.map(phase => ({ label: phase.label, minutes: phase.duration, percent: phase.percent, color: phase.color })),
      insights,
      scopeNote: STATISTICS_ROOM_SCOPE_NOTE,
      dayNote: !calendarSelectionActive && periodLabel === 'den',
    };
  }, [Boolean(dashboard), sortedRooms, roomsData, avgUtilization, totalOps, phaseRings, insights, workflowSteps, calendarSelectionActive, periodLabel, getAppLanguage()]);
  const headerCounts = dashboardModel ? { rooms: dashboardModel.rooms.length, phases: dashboardModel.phases.length, live: dashboardModel.rooms.length } : null;
  const onHeader = dashboard?.onHeader;
  useEffect(() => {
    onHeader?.({ day: calendarSelectionActive ? calendarDay : null, counts: headerCounts });
  }, [onHeader, calendarSelectionActive, calendarDay, JSON.stringify(headerCounts)]);
  useEffect(() => () => onHeader?.({ day: null, counts: null }), [onHeader]);

  if (dashboardModel) return <RoomsDashboard model={dashboardModel} section={dashboard?.section as RoomsSection} sort={sortBy} onSort={setSortBy}
    onOpen={id => { const item = roomsData.find(data => data.room.id === id); if (item) openRoom(item.room); }}
    day={calendarDay} daySelected={calendarSelectionActive} minDate={calendarMinDate} heat={calendarHeat} today={operationalToday()}
    onDayChange={day => { setCalendarDay(day); setCalendarSelectionActive(true); }} />;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs leading-relaxed" style={{ color: C.muted }}>{tr(STATISTICS_ROOM_SCOPE_NOTE)}</p>
      <div className="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-[280px_minmax(0,1fr)]">
        <main className="flex h-full flex-col gap-4 xl:order-2">
          <InsightPanel
            eyebrow="Sály"
            title={tr("Co zlepšit a urychlit")}
            subtitle={tr("Doporučení odvozená z využití a výkonnosti operačních sálů")}
            badge={`${insights.length} doporučení${calendarSelectionActive ? ` · ${selectedDayLabel}` : ''}`}
            accent={C.accent}
            items={insights}
          />

          {tr(phaseRings.length > 0 && (
            <Card className={ROOM_CARD_CLASS}>
              <DistributionHeader
                eyebrow="Sály"
                title={tr("Fáze operačního cyklu")}
                subtitle={tr("Podíl času naměřených provozních fází bez stavu Sál připraven")}
                badge={`${phaseRings.length} měřených fází`}
              />
              <div className="mt-4 grid gap-x-4 gap-y-5 [grid-template-columns:repeat(auto-fit,minmax(150px,1fr))]">
                {tr(phaseRings.map(phase => (
                  <div key={phase.label} className="flex min-w-0 flex-col items-center gap-2.5">
                    <DistributionRing
                      segments={[{ name: phase.label, cost: phase.percent, color: phase.color }]}
                      totalValue={100}
                      centerValue={`${Math.round(phase.percent)}%`}
                      centerUnit={phase.detail}
                    />
                    <p className="max-w-full truncate text-center text-[12px] font-semibold" style={{ color: C.text }} title={tr(phase.label)}>{tr(phase.label)}</p>
                    <div className="w-full max-w-[170px] space-y-1">
                      <div className="flex items-center gap-1.5">
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: phase.color }} />
                        <span className="min-w-0 flex-1 truncate text-[10px]" style={{ color: C.muted }}>{tr("Podíl cyklu")}</span>
                        <span className="shrink-0 text-[10px] font-semibold tabular-nums" style={{ color: C.text }}>{tr(formatFixed(phase.percent, 1))} %</span>
                      </div>
                    </div>
                  </div>
                )))}
              </div>
            </Card>
          ))}

          <Card className={`xl:mt-auto ${ROOM_CARD_CLASS}`}>
            <DistributionHeader
              eyebrow="Sály"
              title={tr("Využití podle sálů")}
              subtitle={tr("Porovnání efektivity jednotlivých operačních sálů")}
              action={(
                <div className="flex flex-wrap items-center rounded-lg border p-0.5" style={{ borderColor: C.border, background: C.surface2 }}>
                  <SortChip
                    label={tr("Využití")}
                    detail="Podle procent"
                    active={sortBy === 'utilization'}
                    icon={Activity}
                    onClick={() => setSortBy('utilization')}
                  />
                  <SortChip
                    label={tr("Výkony")}
                    detail="Podle počtu"
                    active={sortBy === 'operations'}
                    icon={BarChart3}
                    onClick={() => setSortBy('operations')}
                  />
                  <SortChip
                    label={tr("Název")}
                    detail="Abecedně"
                    active={sortBy === 'name'}
                    icon={ArrowDownAZ}
                    onClick={() => setSortBy('name')}
                  />
                </div>
              )}
            />

            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6 2xl:grid-cols-8">
              {sortedRooms.map(r => {
                const color = r.utilization >= 80 ? C.green
                  : r.utilization >= 50 ? C.yellow
                  : r.utilization > 0 ? C.orange : C.muted;
                return (
                  <button
                    type="button"
                    key={r.room.id}
                    onClick={() => openRoom(r.room)}
                    aria-label={t("{0}, využití {1}", r.room.name, tr(r.hasCapacity ? `${Math.round(r.utilization)} procent` : 'nelze určit bez kapacity'))}
                    className="group relative min-h-[88px] min-w-0 overflow-hidden rounded-lg p-2.5 text-center transition-colors hover:bg-white/[0.035] focus:outline-none focus-visible:ring-2"
                    style={{ background: 'var(--stats-surface-2)', border: `1px solid ${C.border}`, color }}
                  >
                    <span className="flex h-full flex-col items-center justify-between">
                      <span className="flex w-full min-w-0 items-center justify-center gap-1">
                        <span className="h-1 w-1 shrink-0 rounded-full" style={{ background: color }} />
                        <span className="truncate text-[9px] font-medium" style={{ color: C.muted }} title={r.room.name}>{r.room.name}</span>
                      </span>
                      <span className="flex items-baseline justify-center">
                        <span className="text-[22px] font-semibold leading-none tracking-tight tabular-nums" style={{ color: C.textHi }}>{tr(r.hasCapacity ? Math.round(r.utilization) : '—')}</span>
                        {tr(r.hasCapacity && <span className="ml-0.5 text-[10px] font-semibold" style={{ color }}>%</span>)}
                      </span>
                      <span className="text-[9px] tabular-nums" style={{ color: C.faint }}>{tr(r.operations)}{tr(" výkonů")}</span>
                    </span>
                  </button>
                );
              })}
              {tr(sortedRooms.length === 0 && <p className="col-span-full py-8 text-center text-[11px]" style={{ color: C.muted }}>{tr("Žádné sály k zobrazení.")}</p>)}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 border-t pt-3" style={{ borderColor: C.ghost }}>
              {tr([
                { label: 'Vysoké (80 % +)', color: C.green },
                { label: 'Střední (50–80 %)', color: C.yellow },
                { label: 'Nízké (< 50 %)', color: C.orange },
              ].map(item => (
                <div key={item.label} className="flex items-center gap-1.5">
                  <div className="h-2.5 w-2.5 rounded-sm" style={{ background: item.color }} />
                  <span className="text-[11px]" style={{ color: C.muted }}>{tr(item.label)}</span>
                </div>
              )))}
            </div>
          </Card>
        </main>

        <aside className="flex h-full flex-col gap-4 xl:order-1">
          <Card className={ROOM_CARD_CLASS}>
            <div className="relative">
              <div className="flex items-center justify-between gap-3">
                <span className="grid h-8 w-8 place-items-center rounded-lg" style={{ color: C.accent, background: C.surface2, border: `1px solid ${C.border}` }}><LayoutGrid className="h-4 w-4" /></span>
                <span className="rounded-md px-2.5 py-1 text-[8px] font-semibold uppercase tracking-[0.1em]" style={{ color: C.muted, border: `1px solid ${C.border}` }}>{tr("reálná data")}</span>
              </div>
              <p className="mt-4 text-[9px] font-semibold uppercase tracking-[0.1em]" style={{ color: C.muted }}>{tr("Operační sály")}</p>
              <p className="mt-2 text-[32px] font-semibold leading-none tracking-tight tabular-nums" style={{ color: C.textHi }}>{tr(rooms.length)}</p>
              <p className="mt-2 text-[11px]" style={{ color: C.muted }}>{tr("evidovaných sálů · ")}{tr(activePeriodLabel)}</p>
              {tr(!calendarSelectionActive && <div className="mt-5 flex h-2 overflow-hidden rounded-full" style={{ background: C.ghost }}>
                {tr([
                  [busyCount, C.orange, 'Obsazeno'], [freeCount, C.green, 'Volno'], [cleanCount, C.accent, 'Úklid'], [maintCount, C.muted, 'Mimo provoz'],
                ].map(([count, color, label]) => Number(count) > 0 && <span key={String(label)} style={{ width: `${(Number(count) / Math.max(1, rooms.length)) * 100}%`, background: String(color) }} title={t("{0}: {1}", tr(label), tr(count))} />))}
              </div>)}
            </div>
            <div className="relative mt-5 space-y-2.5 border-t pt-4" style={{ borderColor: C.border }}>
              {tr([
                ['Průměrné vytížení', roomsData.some(room => room.hasCapacity) ? `${Math.round(avgUtilization)} %` : '—'],
                ['Výkonů celkem', String(totalOps)],
                ['Sálů v provozu', String(roomsInOperation)],
                ['Mimo provoz', String(maintCount)],
              ].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between gap-3">
                  <span className="text-[11px]" style={{ color: C.muted }}>{tr(label)}</span>
                  <span className="text-[11px] font-semibold tabular-nums" style={{ color: C.textHi }}>{tr(value)}</span>
                </div>
              )))}
            </div>
          </Card>
          <div className="print-hide xl:mt-auto">
            <GlassCalendar
              value={calendarDay}
              onChange={day => {
                setCalendarDay(day);
                setCalendarSelectionActive(true);
              }}
              minDate={calendarMinDate}
              today={operationalToday()}
              heat={calendarHeat}
              accent={C.accent}
            />
            {tr(calendarSelectionActive && (
              <button
                type="button"
                onClick={() => setCalendarSelectionActive(false)}
                className="mt-2 w-full rounded-lg px-3 py-2 text-[10px] font-semibold transition-colors hover:bg-white/[0.04] focus:outline-none focus-visible:ring-2"
                style={{ color: C.accent, background: 'var(--stats-surface-2)', border: `1px solid ${C.border}` }}
              >
                {tr("Zobrazit celé období (")}{tr(periodLabel)})
              </button>
            ))}
          </div>
        </aside>
      </div>

      <Card className={ROOM_CARD_CLASS}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="stats-card-title text-[15px] font-semibold tracking-tight" style={{ color: C.textHi }}>{tr("Operační sály")}</h3>
            <p className="mt-0.5 text-[10px]" style={{ color: C.muted }}>{tr("Kliknutím na kartu zobrazíte podrobné statistiky")}</p>
          </div>
          <div className="flex items-center gap-1 rounded-lg p-0.5" style={{ background: C.ghost, border: `1px solid ${C.border}` }}>
            <button type="button" onClick={() => setViewMode('grid')} aria-label={tr("Zobrazit sály v mřížce")} className={`rounded-md p-1.5 transition-colors ${viewMode === 'grid' ? 'bg-white/10' : ''}`}>
              <LayoutGrid size={14} style={{ color: viewMode === 'grid' ? C.accent : C.muted }} />
            </button>
            <button type="button" onClick={() => setViewMode('list')} aria-label={tr("Zobrazit sály jako seznam")} className={`rounded-md p-1.5 transition-colors ${viewMode === 'list' ? 'bg-white/10' : ''}`}>
              <List size={14} style={{ color: viewMode === 'list' ? C.accent : C.muted }} />
            </button>
          </div>
        </div>

        <div
          key={viewMode}
          className={`mt-5 ${viewMode === 'grid'
            ? 'grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'
            : 'space-y-2'
          }`
          }
        >
          {tr(sortedRooms.map(data => (
            <RoomCard
              key={data.room.id}
              room={data.room}
              utilization={data.utilization}
              hasCapacity={data.hasCapacity}
              opsCount={data.operations}
              avgOpTime={data.avgOpTime}
              onClick={() => openRoom(data.room)}
            />
          )))}
        </div>
      </Card>

      {/* ── Performance comparison table ── */}
      <Card noPadding className={`overflow-hidden ${ROOM_CARD_CLASS}`}>
        <div className="p-4 pb-3" style={{ borderBottom: `1px solid ${C.ghost}` }}>
          <h3 className="stats-card-title text-[15px] font-semibold tracking-tight" style={{ color: C.textHi }}>{tr("Srovnávací tabulka výkonnosti")}</h3>
          <p className="mt-0.5 text-[10px]" style={{ color: C.muted }}>{tr("Souhrnné porovnání využití, výkonů, času a sazeb")}</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-[12px]">
            <thead>
              <tr style={{ background: C.surface }}>
                <th className="text-left px-4 py-3 text-[11px] font-bold uppercase tracking-wider" style={{ color: C.muted }}>{tr("Sál")}</th>
                <th className="text-right px-4 py-3 text-[11px] font-bold uppercase tracking-wider" style={{ color: C.muted }}>{tr("Využití")}</th>
                <th className="text-right px-4 py-3 text-[11px] font-bold uppercase tracking-wider" style={{ color: C.muted }}>{tr("Výkony")}</th>
                <th className="text-right px-4 py-3 text-[11px] font-bold uppercase tracking-wider" style={{ color: C.muted }}>{tr("Prům. čas")}</th>
                <th className="text-right px-4 py-3 text-[11px] font-bold uppercase tracking-wider" style={{ color: C.muted }}>{tr("Status")}</th>
                <th className="text-right px-4 py-3 text-[11px] font-bold uppercase tracking-wider" style={{ color: C.muted }}>{tr("Sazba")}</th>
              </tr>
            </thead>
            <tbody>
              {sortedRooms.map((data, idx) => {
                const utilColor = data.utilization >= 80 ? C.green
                  : data.utilization >= 50 ? C.yellow
                  : data.utilization > 0 ? C.orange : C.muted;
                const st = roomCurrentState(data.room);

                return (
                  <tr
                    key={data.room.id}
                    className="border-t cursor-pointer hover:bg-white/[0.02] transition-colors"
                    style={{ borderColor: C.ghost }}
                    onClick={() => openRoom(data.room)}
                  >
                    <td className="px-4 py-3 font-bold" style={{ color: C.textHi }}>{data.room.name}</td>
                    <td className="px-4 py-3 text-right">
                      <span className="font-semibold tabular-nums" style={{ color: utilColor }}>
                        {tr(data.hasCapacity ? formatPercent(data.utilization, 0) : '—')}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold" style={{ color: C.text }}>{tr(data.operations)}</td>
                    <td className="px-4 py-3 text-right" style={{ color: C.muted }}>{tr(data.avgOpTime === null ? '—' : formatMinutes(data.avgOpTime))}</td>
                    <td className="px-4 py-3 text-right">
                      <span
                        className="inline-block px-1.5 py-0.5 rounded-full text-[10px] font-bold"
                        style={{ background: `${st.color}18`, color: st.color }}
                      >
                        {tr(st.label)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold" style={{ color: C.muted }}>
                      {tr(data.room.hourlyOperatingCost
                        ? `${formatNumber(data.room.hourlyOperatingCost, 0)} Kč`
                        : '—')}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
});

RoomsTab.displayName = 'RoomsTab';
