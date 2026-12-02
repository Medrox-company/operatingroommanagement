'use client';
import { formatFixed } from '../../lib/i18n/language';
/**
 * NotificationsTab — Přehled odeslaných notifikací
 *
 * Reálná data z tabulky `notifications_log`:
 *   • notification_type (typ notifikace)
 *   • room_id, room_name (odkaz na sál)
 *   • recipient_count (počet příjemců)
 *   • custom_reason (vlastní důvod)
 *   • created_at (čas odeslání)
 */
// i18n-presentation-enabled
import { t, tr } from '../../lib/i18n/translate';
import { getAppLocale, getAppLanguage } from '../../lib/i18n/language';
import { useAppLanguage } from '../../contexts/LanguageContext';


import React, { useCallback, useEffect, useMemo, useState, useRef, memo } from 'react';
import { createPortal } from 'react-dom';
import {
  Bell, AlertTriangle, Clock, Users, Mail, TrendingUp, Calendar,
  MessageSquare, MapPin, ChevronDown, Calculator, X, Building2,
} from 'lucide-react';
import {
  C, Card, DistributionHeader, DistributionRing, formatNumber,
} from './shared';
import { GlassCalendar } from './AppCharts';
import { NotificationsDashboard, type NotificationsModel, type NotificationsSection } from './NotificationsDashboard';
import dashboardStyles from './finance-dashboard.module.css';
import type { TabDashboard } from './tab-dashboard';
import { useStatisticsReport, type StatisticsReport } from './StatisticsReportContext';
import { scopeStatisticsRooms, statisticsDayWindow, statisticsPeriodWindow, STATISTICS_ROOM_SCOPE_NOTE } from '../../lib/statistics-room-scope';
import {
  fetchNotificationsLog, fetchStatusHistory,
  getDatabaseHospitalId, type NotificationLogRow, type StatusHistoryRow, type StatusHistoryProgress,
} from '../../lib/db';
import type { OperatingRoom } from '../../types';
import { useHospital } from '../../contexts/HospitalContext';
import { StatisticsPreloader } from './StatisticsPreloader';
import { aggregateStatisticsProgress, INITIAL_STATISTICS_PROGRESS } from '../../lib/statistics-loading-progress';

interface NotificationsTabProps {
  notifications: NotificationLogRow[] | null;
  statusHistory?: StatusHistoryRow[];
  calendarHistory?: StatusHistoryRow[];
  rooms: OperatingRoom[];
  periodLabel: string;
  /** Jen na počítači: vzhled Přehledu; sekci a nadpis drží hlavička Statistik. */
  dashboard?: TabDashboard;
}

const DAY_KEYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;

const NOTIFICATION_COLORS: Record<string, string> = {
  emergencies: '#EF4444',
  emergency: '#EF4444',
  late_surgeon: '#F97316',
  late_anesthesiologist: '#FBBF24',
  late_arrival: '#A78BFA',
  patient_not_ready: '#EC4899',
  infectious_patient: '#14B8A6',
  daily_report: '#06B6D4',
  daily_reports: '#06B6D4',
  statistics: '#10B981',
  other: '#6B7280',
};

const NOTIFICATION_LABELS: Record<string, string> = {
  emergencies: 'Stav nouze',
  emergency: 'Stav nouze',
  late_surgeon: 'Pozdní příchod operatéra',
  late_anesthesiologist: 'Pozdní příchod anesteziologa',
  late_arrival: 'Pozdní příjezd na sál',
  patient_not_ready: 'Nepřipravený pacient',
  infectious_patient: 'Infekční pacient',
  daily_reports: 'Denní provozní report',
  daily_report: 'Denní provozní report',
  statistics: 'Statistický přehled',
  other: 'Jiný důvod',
};

const DEPARTMENT_COLORS = ['#3B82F6', '#06B6D4', '#8B5CF6', '#14B8A6', '#F59E0B', '#EC4899'];

function normalizeNotificationType(type: string): string {
  return type
    .trim()
    .toLowerCase()
    .replace(/^notify[\s_-]+/, '')
    .replace(/[\s-]+/g, '_') || 'other';
}

function getNotificationColor(type: string): string {
  return NOTIFICATION_COLORS[normalizeNotificationType(type)] ?? C.blue;
}

function getNotificationLabel(type: string): string {
  const normalized = normalizeNotificationType(type);
  const knownLabel = NOTIFICATION_LABELS[normalized];
  if (knownLabel) return knownLabel;

  const readable = normalized.replace(/_/g, ' ');
  return readable.charAt(0).toLocaleUpperCase(getAppLocale()) + readable.slice(1);
}

function localDateKey(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function roomWorkingOverlapSeconds(room: OperatingRoom, start: Date, end: Date): number {
  if (end <= start) return 0;
  let seconds = 0;
  const cursor = new Date(start);
  cursor.setHours(0, 0, 0, 0);
  const lastDay = new Date(end);
  lastDay.setHours(0, 0, 0, 0);

  while (cursor <= lastDay) {
    const schedule = room.weeklySchedule?.[DAY_KEYS[cursor.getDay()]];
    if (schedule?.enabled) {
      const workStart = new Date(cursor);
      workStart.setHours(schedule.startHour, schedule.startMinute, 0, 0);
      const workEnd = new Date(cursor);
      workEnd.setHours(schedule.endHour, schedule.endMinute, 0, 0);
      const overlapStart = Math.max(start.getTime(), workStart.getTime());
      const overlapEnd = Math.min(end.getTime(), workEnd.getTime());
      if (overlapEnd > overlapStart) seconds += (overlapEnd - overlapStart) / 1_000;
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return seconds;
}

function formatLossDuration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

const NotificationMetric: React.FC<{
  label: string;
  value: string;
  detail: string;
  icon: React.ElementType;
  color?: string;
}> = ({ label, value, detail, icon: Icon, color = C.blue }) => { useAppLanguage(); return (
  <div
    className="flex min-w-[156px] flex-1 items-start gap-2.5 border-r px-3 py-3 last:border-r-0"
    style={{ borderColor: C.border }}
  >
    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg" style={{ color, background: C.surface2, border: `1px solid ${C.border}` }}>
      <Icon className="h-3.5 w-3.5" strokeWidth={1.8} />
    </span>
    <div className="min-w-0">
      <p className="truncate text-[8px] font-semibold uppercase tracking-[0.1em]" style={{ color: C.muted }} title={tr(label)}>{tr(label)}</p>
      <p className="mt-1 whitespace-nowrap text-[22px] font-semibold leading-none tabular-nums tracking-tight" style={{ color: C.textHi }}>{tr(value)}</p>
      <p className="mt-1.5 truncate text-[10px]" style={{ color: C.muted }} title={tr(detail)}>{tr(detail)}</p>
    </div>
  </div>
); };

const CompactColumnChart: React.FC<{
  items: Array<{ label: string; value: number; dimmed?: boolean }>;
  color?: string;
  height?: number;
}> = ({ items, color = C.blue, height = 142 }) => {
  useAppLanguage();
  const max = Math.max(...items.map(item => item.value), 1);

  return (
    <div className="flex items-end gap-1.5" style={{ height }}>
      {tr(items.map((item, index) => {
        const barHeight = Math.max(item.value > 0 ? 7 : 2, (item.value / max) * (height - 39));
        return (
          <div key={`${item.label}-${index}`} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end" title={t("{0}: {1}", tr(item.label), tr(item.value))}>
            <span className="mb-1 text-[8px] font-semibold tabular-nums" style={{ color: C.text }}>{tr(item.value || '')}</span>
            <div
              className="w-full max-w-5 rounded-t-sm transition-[height] duration-300"
              style={{
                height: barHeight,
                background: item.dimmed ? C.ghost : color,
                opacity: item.dimmed ? 0.7 : 0.9,
              }}
            />
            <span className="mt-2 h-3 max-w-full truncate text-[8px]" style={{ color: C.faint }}>{tr(item.label)}</span>
          </div>
        );
      }))}
    </div>
  );
};

export const NotificationsTab: React.FC<NotificationsTabProps> = memo(({
  notifications, statusHistory = [], calendarHistory, rooms: allRooms, periodLabel, dashboard,
}) => {
  useAppLanguage();
  const { activeHospitalId } = useHospital();
  const [calendarDay, setCalendarDay] = useState(() => {
    const day = new Date();
    day.setHours(0, 0, 0, 0);
    return day;
  });
  const [calendarSelectionActive, setCalendarSelectionActive] = useState(false);
  const [selectedDayNotifications, setSelectedDayNotifications] = useState<NotificationLogRow[]>([]);
  const [calendarNotifications, setCalendarNotifications] = useState<NotificationLogRow[]>([]);
  const [selectedDayStatusHistory, setSelectedDayStatusHistory] = useState<StatusHistoryRow[]>([]);
  const [selectedDayLoading, setSelectedDayLoading] = useState(false);
  const [expandedNotificationId, setExpandedNotificationId] = useState<string | null>(null);
  // A successful empty response is printable; a failed or previous-day response
  // is not. Keep the confirmed date separate from the UI's fallback arrays.
  const [selectedDayReportDate, setSelectedDayReportDate] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [selectedDayScope, setSelectedDayScope] = useState<string | null>(null);
  const [calendarScope, setCalendarScope] = useState<string | null>(null);
  const [loadErrors, setLoadErrors] = useState<Record<string, string>>({});
  const [recordProgress, setRecordProgress] = useState<Record<string, StatusHistoryProgress>>({});
  const dayScopeKey = JSON.stringify([activeHospitalId, periodLabel, localDateKey(calendarDay)]);
  const calendarScopeKey = JSON.stringify([activeHospitalId, 'notifications-calendar-90']);
  const scopeRef = useRef({ dayScopeKey, calendarScopeKey, calendarSelectionActive });
  scopeRef.current = { dayScopeKey, calendarScopeKey, calendarSelectionActive };
  const daySnapshotMatches = selectedDayScope === dayScopeKey && selectedDayReportDate === localDateKey(calendarDay);
  const calendarReady = calendarScope === calendarScopeKey && !loadErrors[calendarScopeKey];
  const selectedDayError = loadErrors[dayScopeKey];
  const selectedDayPending = calendarSelectionActive && !selectedDayError && (selectedDayLoading || !daySnapshotMatches);
  const calendarError = loadErrors[calendarScopeKey];
  const updateProgress = (key: string, value: StatusHistoryProgress) => setRecordProgress(current => ({ ...current, [key]: value }));
  const clearError = (scope: string) => setLoadErrors(current => { const next = { ...current }; delete next[scope]; return next; });
  const rememberError = (scope: string, error: unknown) => setLoadErrors(current => ({ ...current,
    [scope]: error instanceof Error ? error.message : String(error) }));
  const dayProgress = aggregateStatisticsProgress([
    recordProgress[dayScopeKey + ':history'] ?? INITIAL_STATISTICS_PROGRESS,
    recordProgress[dayScopeKey + ':notifications'] ?? INITIAL_STATISTICS_PROGRESS,
  ]);
  dayProgress.complete = daySnapshotMatches && !selectedDayLoading && !selectedDayError;

  useEffect(() => {
    if (!expandedNotificationId) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setExpandedNotificationId(null);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [expandedNotificationId]);

  useEffect(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    scopeRef.current.calendarSelectionActive = false;
    setCalendarDay(current => current.getTime() === today.getTime() ? current : today);
    setCalendarSelectionActive(false);
    setSelectedDayNotifications([]);
    setSelectedDayStatusHistory([]);
    setSelectedDayReportDate(null);
    setExpandedNotificationId(null);
    // Volba období v hlavičce zruší vybraný den, i když období zůstalo stejné.
  }, [periodLabel, dashboard?.periodKey]);

  useEffect(() => {
    let cancelled = false;
    const expectedHospital = activeHospitalId;
    const expectedScope = calendarScopeKey;
    const active = () => !cancelled && expectedHospital !== null
      && scopeRef.current.calendarScopeKey === expectedScope && getDatabaseHospitalId() === expectedHospital;
    const toDate = new Date();
    const fromDate = new Date(toDate); fromDate.setHours(0, 0, 0, 0); fromDate.setDate(fromDate.getDate() - 89);
    setCalendarScope(null); setCalendarNotifications([]); clearError(expectedScope);
    updateProgress(expectedScope, INITIAL_STATISTICS_PROGRESS);
    void (async () => {
      try {
        if (!active()) return;
        const rows = await fetchNotificationsLog({ fromDate, toDate, all: true,
          onProgress: value => { if (active()) updateProgress(expectedScope, value); } });
        if (!active()) return;
        if (rows === null) throw new Error('Notifikace pro kalendář se nepodařilo načíst.');
        setCalendarNotifications(rows); setCalendarScope(expectedScope);
      } catch (error) { if (active()) rememberError(expectedScope, error); }
    })();
    return () => { cancelled = true; };
  }, [activeHospitalId, calendarScopeKey, reload]);

  const handleCalendarDayChange = useCallback((day: Date) => {
    const normalized = new Date(day);
    normalized.setHours(0, 0, 0, 0);
    setCalendarDay(normalized);
    setCalendarSelectionActive(true);
  }, []);

  useEffect(() => {
    if (!calendarSelectionActive) return;
    let cancelled = false;
    const expectedHospital = activeHospitalId;
    const expectedScope = dayScopeKey;
    const active = () => !cancelled && expectedHospital !== null
      && scopeRef.current.calendarSelectionActive && scopeRef.current.dayScopeKey === expectedScope
      && getDatabaseHospitalId() === expectedHospital;
    const fromDate = new Date(calendarDay); fromDate.setHours(0, 0, 0, 0);
    const toDate = new Date(fromDate); toDate.setDate(toDate.getDate() + 1); toDate.setMilliseconds(-1);
    setSelectedDayLoading(true); setSelectedDayReportDate(null); setSelectedDayScope(null);
    setSelectedDayNotifications([]); setSelectedDayStatusHistory([]); clearError(expectedScope);
    updateProgress(expectedScope + ':history', INITIAL_STATISTICS_PROGRESS);
    updateProgress(expectedScope + ':notifications', INITIAL_STATISTICS_PROGRESS);
    void (async () => {
      try {
        if (!active()) return;
        const [rows, history] = await Promise.all([
          fetchNotificationsLog({ fromDate, toDate, all: true, onProgress: value => { if (active()) updateProgress(expectedScope + ':notifications', value); } }),
          fetchStatusHistory({ fromDate, toDate, all: true, onProgress: value => { if (active()) updateProgress(expectedScope + ':history', value); } }),
        ]);
        if (!active()) return;
        if (rows === null || history === null) throw new Error('Notifikace vybraného dne se nepodařilo načíst. Zkuste načtení znovu.');
        setSelectedDayNotifications(rows); setSelectedDayStatusHistory(history);
        setSelectedDayReportDate(localDateKey(calendarDay)); setSelectedDayScope(expectedScope);
      } catch (error) { if (active()) rememberError(expectedScope, error); }
      finally { if (active()) setSelectedDayLoading(false); }
    })();
    return () => { cancelled = true; };
  }, [activeHospitalId, calendarDay, dayScopeKey, calendarSelectionActive, reload]);

  const roomScope = useMemo(() => scopeStatisticsRooms(allRooms, calendarSelectionActive ? daySnapshotMatches ? selectedDayStatusHistory : [] : statusHistory,
    calendarSelectionActive ? statisticsDayWindow(calendarDay, 0) : statisticsPeriodWindow(periodLabel)),
  [allRooms, selectedDayStatusHistory, statusHistory, daySnapshotMatches, calendarSelectionActive, calendarDay, periodLabel, getAppLanguage()]);
  const rooms = roomScope.rooms;
  const displayedNotifications = useMemo(() => (calendarSelectionActive ? daySnapshotMatches ? selectedDayNotifications : [] : notifications)
    ?.filter(row => Boolean(row.room_id && roomScope.roomIds.has(row.room_id))) ?? null,
  [calendarSelectionActive, daySnapshotMatches, selectedDayNotifications, notifications, roomScope, getAppLanguage()]);
  const displayedStatusHistory = roomScope.history;

  const calendarHeat = useMemo(() => {
    if (!calendarReady) return {};
    const counts = new Map<string, number>();
    const dayRoomIds = new Map<string, Set<string>>();
    for (const notification of calendarNotifications) {
      const key = localDateKey(notification.created_at);
      let eligible = dayRoomIds.get(key);
      if (!eligible) {
        eligible = scopeStatisticsRooms(allRooms, calendarHistory ?? statusHistory, statisticsDayWindow(new Date(notification.created_at), 0)).roomIds;
        dayRoomIds.set(key, eligible);
      }
      if (!notification.room_id || !eligible.has(notification.room_id)) continue;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const maximum = Math.max(0, ...counts.values());
    if (maximum === 0) return {};
    return Object.fromEntries(Array.from(counts.entries()).map(([key, count]) => [key, count / maximum]));
  }, [calendarNotifications, calendarReady, allRooms, calendarHistory, statusHistory, getAppLanguage()]);

  const notificationImpacts = useMemo(() => {
    const result = new Map<string, {
      durationSeconds: number | null;
      loss: number | null;
      rate: number | null;
      basis: string;
      endAt: string | null;
    }>();
    const roomById = new Map(rooms.map(room => [room.id, room]));
    const historyByRoom = new Map<string, StatusHistoryRow[]>();
    for (const event of displayedStatusHistory) {
      const list = historyByRoom.get(event.operating_room_id) ?? [];
      list.push(event);
      historyByRoom.set(event.operating_room_id, list);
    }
    for (const list of historyByRoom.values()) {
      list.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
    }

    for (const notification of displayedNotifications ?? []) {
      const room = notification.room_id ? roomById.get(notification.room_id) : undefined;
      const type = normalizeNotificationType(notification.notification_type ?? 'other');
      const start = new Date(notification.created_at);
      const eventTypes = type === 'infectious_patient'
        ? ['enhanced_hygiene_off']
        : ['emergency', 'emergencies'].includes(type)
          ? ['emergency_off']
          : type === 'late_arrival'
            ? ['patient_arrival', 'patient_arrived', 'operation_start']
            : ['late_surgeon', 'late_anesthesiologist', 'patient_not_ready'].includes(type)
              ? ['operation_start']
              : [];
      const basis = type === 'infectious_patient'
        ? 'Od aktivace infekčního režimu do jeho ukončení'
        : ['emergency', 'emergencies'].includes(type)
          ? 'Od vyhlášení nouze do jejího ukončení'
          : type === 'late_arrival'
            ? 'Od hlášení do evidovaného příjezdu nebo začátku výkonu'
            : ['late_surgeon', 'late_anesthesiologist', 'patient_not_ready'].includes(type)
              ? 'Od hlášení do následujícího evidovaného začátku výkonu'
              : 'Databáze pro tento typ neukládá měřitelný konec zdržení';

      if (!room || !Number.isFinite(start.getTime()) || eventTypes.length === 0) {
        result.set(notification.id, { durationSeconds: null, loss: null, rate: room?.hourlyOperatingCost ?? null, basis, endAt: null });
        continue;
      }

      const endEvent = (historyByRoom.get(room.id) ?? []).find(event => {
        const at = new Date(event.timestamp);
        return eventTypes.includes(event.event_type)
          && at > start
          && localDateKey(at) === localDateKey(start);
      });
      if (!endEvent) {
        result.set(notification.id, { durationSeconds: null, loss: null, rate: room.hourlyOperatingCost ?? null, basis, endAt: null });
        continue;
      }

      const end = new Date(endEvent.timestamp);
      const durationSeconds = roomWorkingOverlapSeconds(room, start, end);
      const rate = room.hourlyOperatingCost ?? null;
      result.set(notification.id, {
        durationSeconds,
        loss: rate !== null && rate >= 0 ? durationSeconds / 3_600 * rate : null,
        rate,
        basis,
        endAt: endEvent.timestamp,
      });
    }
    return result;
  }, [displayedNotifications, displayedStatusHistory, rooms, getAppLanguage()]);

  const stats = useMemo(() => {
    if (!displayedNotifications) return null;

    const total = displayedNotifications.length;
    const totalRecipients = displayedNotifications.reduce((sum, n) => sum + (n.recipient_count || 0), 0);
    const avgRecipients = total > 0 ? totalRecipients / total : 0;

    // By type
    const typeCounts = new Map<string, { count: number; recipients: number }>();
    for (const n of displayedNotifications) {
      const t = normalizeNotificationType(n.notification_type ?? 'other');
      const cur = typeCounts.get(t) ?? { count: 0, recipients: 0 };
      cur.count++;
      cur.recipients += n.recipient_count || 0;
      typeCounts.set(t, cur);
    }
    const byType = Array.from(typeCounts.entries())
      .map(([type, c]) => ({
        type,
        label: getNotificationLabel(type),
        count: c.count,
        recipients: c.recipients,
        color: getNotificationColor(type),
        pct: total > 0 ? (c.count / total) * 100 : 0,
      }))
      .sort((a, b) => b.count - a.count);

    // Emergency count (kritické)
    const emergencyCount = displayedNotifications.filter(
      n => ['emergency', 'emergencies'].includes(normalizeNotificationType(n.notification_type ?? 'other'))
    ).length;
    const emergencyPct = total > 0 ? (emergencyCount / total) * 100 : 0;

    // By room
    const roomMap = new Map(rooms.map(r => [r.id, r.name]));
    const roomCounts = new Map<string, number>();
    for (const n of displayedNotifications) {
      if (n.room_id) {
        const name = roomMap.get(n.room_id) ?? n.room_name ?? n.room_id;
        roomCounts.set(name, (roomCounts.get(name) ?? 0) + 1);
      }
    }
    const byRoom = Array.from(roomCounts.entries())
      .map(([room, count]) => ({ room, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    // Podle oboru/oddělení přiřazeného operačnímu sálu
    const departmentCounts = new Map<string, { count: number; recipients: number }>();
    const roomById = new Map(rooms.map(room => [room.id, room]));
    const roomByName = new Map(rooms.map(room => [room.name, room]));
    for (const notification of displayedNotifications) {
      const room = (notification.room_id ? roomById.get(notification.room_id) : undefined)
        ?? (notification.room_name ? roomByName.get(notification.room_name) : undefined);
      const department = room?.department?.trim() || 'Bez přiřazeného oboru';
      const current = departmentCounts.get(department) ?? { count: 0, recipients: 0 };
      current.count += 1;
      current.recipients += notification.recipient_count || 0;
      departmentCounts.set(department, current);
    }
    const byDepartment = Array.from(departmentCounts.entries())
      .map(([department, values]) => ({
        department,
        count: values.count,
        recipients: values.recipients,
        share: total > 0 ? values.count / total * 100 : 0,
      }))
      .sort((a, b) => b.count - a.count || a.department.localeCompare(b.department, getAppLocale()));

    // By hour of day
    const hourCounts: number[] = new Array(24).fill(0);
    for (const n of displayedNotifications) {
      const hour = new Date(n.created_at).getHours();
      hourCounts[hour]++;
    }
    const byHour = hourCounts.map((count, hour) => ({
      hour: `${hour}:00`,
      count,
      isWorkHour: hour >= 7 && hour < 19,
    }));

    // By day of week
    const dayCounts: number[] = new Array(7).fill(0);
    const dayLabels = ['Ne', 'Po', 'Út', 'St', 'Čt', 'Pá', 'So'];
    for (const n of displayedNotifications) {
      const day = new Date(n.created_at).getDay();
      dayCounts[day]++;
    }
    const byDay = dayCounts.map((count, day) => ({
      day: dayLabels[day],
      count,
      isWeekend: day === 0 || day === 6,
    }));

    // Trend over time (last 14 days)
    const now = calendarSelectionActive ? calendarDay.getTime() : Date.now();
    const dayMs = 24 * 60 * 60 * 1000;
    const dailyCounts: { date: string; dateKey: string; weekday: string; count: number }[] = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now - i * dayMs);
      const dateStr = localDateKey(d);
      const count = displayedNotifications.filter(n => localDateKey(n.created_at) === dateStr).length;
      dailyCounts.push({
        date: `${d.getDate()}.${d.getMonth() + 1}`,
        dateKey: localDateKey(d),
        weekday: d.toLocaleDateString(getAppLocale(), { weekday: 'short' }).replace('.', ''),
        count,
      });
    }

    return {
      total,
      totalRecipients,
      avgRecipients,
      emergencyCount,
      emergencyPct,
      byType,
      byRoom,
      byDepartment,
      byHour,
      byDay,
      dailyCounts,
    };
  }, [calendarDay, calendarSelectionActive, displayedNotifications, rooms, getAppLanguage()]);

  const activePeriodLabel = calendarSelectionActive
    ? calendarDay.toLocaleDateString(getAppLocale(), { day: 'numeric', month: 'long', year: 'numeric' })
    : periodLabel;

  const report = useMemo<StatisticsReport | null>(() => {
    if (!notifications || !stats || !displayedNotifications || (calendarSelectionActive && (selectedDayLoading || !daySnapshotMatches || selectedDayError))) return null;
    if (calendarSelectionActive && selectedDayReportDate !== localDateKey(calendarDay)) return null;
    // A changed calendar selection can render once before its fetch effect
    // clears the previous day's rows. Do not publish those rows under a new date.
    if (calendarSelectionActive && displayedNotifications.some(item => localDateKey(item.created_at) !== localDateKey(calendarDay))) return null;

    const roomNames = new Map(rooms.map(room => [room.id, room.name]));
    const roomLabel = (notification: NotificationLogRow) => notification.room_name
      ?? (notification.room_id ? roomNames.get(notification.room_id) : undefined)
      ?? 'Sál neuveden';
    const dateTime = (iso: string) => new Date(iso).toLocaleString(getAppLocale());
    const lossValue = (loss: number | null | undefined) => loss != null && Number.isFinite(loss) ? loss : null;
    const currency = (value: number | null) => value === null ? 'Nevyčíslitelné' : `${formatNumber(value)} Kč`;
    const roomTotals = new Map<string, { count: number; recipients: number; measured: number; loss: number }>();
    const dayTotals = new Map<string, number>();
    let measuredCount = 0;
    let measuredLoss = 0;
    for (const notification of displayedNotifications) {
      const loss = lossValue(notificationImpacts.get(notification.id)?.loss);
      const name = roomLabel(notification);
      const row = roomTotals.get(name) ?? { count: 0, recipients: 0, measured: 0, loss: 0 };
      row.count += 1;
      row.recipients += notification.recipient_count || 0;
      if (loss !== null) {
        measuredCount += 1;
        measuredLoss += loss;
        row.measured += 1;
        row.loss += loss;
      }
      roomTotals.set(name, row);
      const day = localDateKey(notification.created_at);
      dayTotals.set(day, (dayTotals.get(day) ?? 0) + 1);
    }
    const lossDescription = 'Dopady vycházejí z uloženého konce události, průniku s pracovní dobou sálu a jeho hodinové sazby. Chybějící konec nebo sazba znamená nevyčíslitelný dopad. Součty zahrnují dopady jednotlivých notifikací; překrývající se intervaly mohou být započteny opakovaně, nejde o očištěnou celkovou ztrátu provozu.';
    const orderedRoomTotals = [...roomTotals].sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0], getAppLocale()));
    const orderedDayTotals = [...dayTotals].sort(([a], [b]) => a.localeCompare(b));

    return {
      context: (calendarSelectionActive
        ? `Vybraný den: ${activePeriodLabel} (00:00–23:59 místního času). Report zahrnuje všechny načtené notifikace tohoto dne a jejich příjemce.`
        : `Vybrané období: ${activePeriodLabel}. Report zahrnuje všechny načtené notifikace aktuálního filtru a jejich příjemce.`) + ` ${STATISTICS_ROOM_SCOPE_NOTE}`,
      periodLabel: activePeriodLabel,
      metrics: [
        { label: 'Odeslané notifikace', value: formatNumber(stats.total) },
        { label: 'Příjemci celkem', value: formatNumber(stats.totalRecipients), detail: 'Součet doručení, nikoli unikátní osoby' },
        { label: 'Průměr příjemců', value: formatNumber(stats.avgRecipients, 1), detail: 'Na jednu notifikaci' },
        { label: 'Nouzové události', value: formatNumber(stats.emergencyCount), detail: `${formatNumber(stats.emergencyPct, 1)} % ze všech notifikací` },
        { label: 'Vyčíslitelné dopady', value: `${formatNumber(measuredCount)} / ${formatNumber(stats.total)}` },
        { label: 'Součet vyčíslených dopadů', value: currency(measuredCount > 0 ? measuredLoss : null), detail: 'Překryvy událostí nejsou odečteny' },
      ],
      sections: [
        {
          view: 'types',
          title: 'Souhrn podle typu notifikace',
          chart: { kind: 'bars', unit: '', points: stats.byType.map(item => ({ label: item.label, value: item.count })) },
          columns: [{ label: 'Typ' }, { label: 'Počet', align: 'right' }, { label: 'Podíl', align: 'right' }, { label: 'Příjemci', align: 'right' }],
          rows: stats.byType.map(item => [item.label, formatNumber(item.count), `${formatNumber(item.pct, 1)} %`, formatNumber(item.recipients)]),
          emptyMessage: 'Pro vybraný filtr nejsou evidovány žádné notifikace.',
        },
        {
          view: 'rooms',
          title: 'Souhrn podle operačního sálu',
          description: lossDescription,
          chart: { kind: 'bars', unit: '', description: 'Počet notifikací podle sálů', points: orderedRoomTotals.map(([label, item]) => ({ label, value: item.count })) },
          columns: [{ label: 'Operační sál' }, { label: 'Notifikace', align: 'right' }, { label: 'Příjemci', align: 'right' }, { label: 'Vyčíslitelné', align: 'right' }, { label: 'Součet dopadů', align: 'right' }],
          rows: orderedRoomTotals.map(([name, item]) => [name, formatNumber(item.count), formatNumber(item.recipients), formatNumber(item.measured), currency(item.measured > 0 ? item.loss : null)]),
          emptyMessage: 'Pro vybraný filtr nejsou evidovány žádné notifikace.',
        },
        {
          view: 'departments',
          title: 'Souhrn podle oboru',
          chart: { kind: 'bars', unit: '', points: stats.byDepartment.map(item => ({ label: item.department, value: item.count })) },
          columns: [{ label: 'Obor' }, { label: 'Notifikace', align: 'right' }, { label: 'Příjemci', align: 'right' }, { label: 'Podíl', align: 'right' }],
          rows: stats.byDepartment.map(item => [item.department, formatNumber(item.count), formatNumber(item.recipients), `${formatNumber(item.share, 1)} %`]),
          emptyMessage: 'Pro vybraný filtr nejsou evidovány žádné notifikace.',
        },
        {
          view: 'days',
          title: 'Počet notifikací podle data',
          description: 'Všechny dny se zaznamenanými notifikacemi v aktuálním filtru.',
          columns: [{ label: 'Datum' }, { label: 'Počet', align: 'right' }],
          rows: orderedDayTotals.map(([day, count]) => [new Date(`${day}T00:00:00`).toLocaleDateString(getAppLocale()), formatNumber(count)]),
          emptyMessage: 'Pro vybraný filtr nejsou evidovány žádné notifikace.',
        },
        {
          view: 'days',
          title: 'Distribuce podle hodiny',
          description: 'Hodiny podle místního času; pracovní doba v grafu odpovídá 07:00–19:00.',
          chart: { kind: 'line', unit: '', points: stats.byHour.map(item => ({ label: item.hour, value: item.count })) },
          columns: [{ label: 'Hodina' }, { label: 'Počet', align: 'right' }],
          rows: stats.byHour.map(item => [item.hour, formatNumber(item.count)]),
        },
        {
          view: 'log',
          title: 'Evidence jednotlivých notifikací',
          description: 'Úplný načtený seznam aktuálního filtru.',
          columns: [{ label: 'Datum a čas' }, { label: 'Typ notifikace' }, { label: 'Operační sál' }, { label: 'Příjemci', align: 'right' }, { label: 'Důvod' }],
          rows: displayedNotifications.map(notification => [dateTime(notification.created_at), getNotificationLabel(notification.notification_type ?? 'other'), roomLabel(notification), formatNumber(notification.recipient_count || 0), notification.custom_reason || '—']),
          emptyMessage: 'Pro vybraný filtr nejsou evidovány žádné notifikace.',
        },
        {
          view: 'log',
          title: 'Finanční dopady jednotlivých notifikací',
          description: lossDescription,
          columns: [{ label: 'Datum a čas' }, { label: 'Typ / operační sál' }, { label: 'Měřený interval', align: 'right' }, { label: 'Sazba', align: 'right' }, { label: 'Dopad', align: 'right' }],
          rows: displayedNotifications.map(notification => {
            const impact = notificationImpacts.get(notification.id);
            return [
              dateTime(notification.created_at),
              `${getNotificationLabel(notification.notification_type ?? 'other')}\n${roomLabel(notification)}`,
              impact?.durationSeconds != null ? formatLossDuration(impact.durationSeconds) : 'Není evidován',
              impact?.rate != null ? `${formatNumber(impact.rate)} Kč/h` : 'Není nastavena',
              currency(lossValue(impact?.loss)),
            ];
          }),
          emptyMessage: 'Pro vybraný filtr nejsou evidovány žádné notifikace.',
        },
      ],
    };
  }, [activePeriodLabel, calendarDay, calendarSelectionActive, displayedNotifications, daySnapshotMatches, selectedDayError, notificationImpacts, notifications, rooms, selectedDayLoading, selectedDayReportDate, stats, getAppLanguage()]);
  useStatisticsReport('notifikace', report, dashboard?.section);

  // Vzhled Přehledu na počítači: stejné záznamy a dopady, jen v jiném rozvržení.
  const dashboardReady = Boolean(dashboard && displayedNotifications && !(calendarSelectionActive && (selectedDayPending || selectedDayError)));
  const dashboardModel = useMemo<NotificationsModel | null>(() => {
    if (!dashboardReady || !displayedNotifications) return null;
    const roomById = new Map(rooms.map(room => [room.id, room]));
    const period = statisticsPeriodWindow(periodLabel);
    const span = Math.round((period.end.getTime() - period.start.getTime()) / 86_400_000);
    // Klouzavé období začíná uprostřed dne, jeho první den patří do řady také.
    const dayCount = span > 31 ? 30 : span + 1;
    const days = calendarSelectionActive || span <= 1 ? [] : Array.from({ length: dayCount }, (_, index) => {
      const day = new Date(period.end);
      day.setDate(day.getDate() - (dayCount - 1 - index));
      return localDateKey(day);
    });
    return {
      items: [...displayedNotifications].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()).map(notification => {
        const type = normalizeNotificationType(notification.notification_type ?? 'other');
        const room = notification.room_id ? roomById.get(notification.room_id) : undefined;
        const impact = notificationImpacts.get(notification.id);
        return {
          id: notification.id, at: notification.created_at, type, label: getNotificationLabel(type), emergency: ['emergency', 'emergencies'].includes(type),
          roomId: notification.room_id, roomName: notification.room_name ?? room?.name ?? 'Sál neuveden', department: room?.department?.trim() || 'Bez přiřazeného oboru',
          recipients: notification.recipient_count || 0, reason: notification.custom_reason,
          durationSeconds: impact?.durationSeconds ?? null, loss: impact?.loss ?? null, rate: impact?.rate ?? null, basis: impact?.basis ?? '', endAt: impact?.endAt ?? null,
        };
      }),
      rooms: rooms.map(room => ({ id: room.id, name: room.name })), days, yearly: span > 31, scopeNote: STATISTICS_ROOM_SCOPE_NOTE,
    };
  }, [dashboardReady, displayedNotifications, notificationImpacts, rooms, periodLabel, calendarSelectionActive, getAppLanguage()]);
  const headerCounts = dashboardModel ? {
    types: new Set(dashboardModel.items.map(item => item.label)).size, rooms: dashboardModel.rooms.length,
    departments: new Set(dashboardModel.items.map(item => item.department)).size,
    days: dashboardModel.days.length || new Set(dashboardModel.items.map(item => localDateKey(item.at))).size, log: dashboardModel.items.length,
  } : null;
  const onHeader = dashboard?.onHeader;
  useEffect(() => {
    onHeader?.({ day: calendarSelectionActive ? calendarDay : null, counts: headerCounts });
  }, [onHeader, calendarSelectionActive, calendarDay, JSON.stringify(headerCounts)]);
  useEffect(() => () => onHeader?.({ day: null, counts: null }), [onHeader]);

  if (dashboard) {
    const retry = <button type="button" onClick={() => setReload(value => value + 1)}>{tr("Zkusit znovu")}</button>;
    return <NotificationsDashboard model={dashboardModel} section={dashboard.section as NotificationsSection}
      status={<div className={dashboardStyles.status}>{tr(calendarSelectionActive && selectedDayError ? <><p role="alert">{tr(selectedDayError)}</p>{retry}</>
        : calendarSelectionActive ? <StatisticsPreloader progress={dayProgress} label={tr("Načítám notifikace a historii vybraného dne…")} />
          : <StatisticsPreloader label={tr("Načítám notifikace…")} />)}</div>}
      calendarStatus={calendarError ? <div className={[dashboardStyles.status, 'print-hide'].join(' ')}><p role="alert">{tr(calendarError)}</p>{retry}</div>
        : !calendarReady ? <div className={[dashboardStyles.status, 'print-hide'].join(' ')}><StatisticsPreloader compact progress={{ ...(recordProgress[calendarScopeKey] ?? INITIAL_STATISTICS_PROGRESS), complete: false }} label={tr("Načítám podklady kalendáře…")} /></div> : null}
      day={calendarDay} daySelected={calendarSelectionActive} onDayChange={handleCalendarDayChange} heat={calendarReady ? calendarHeat : {}}
      selectedId={expandedNotificationId} onSelect={setExpandedNotificationId} />;
  }

  const calendarPanel = <div className="print-hide space-y-3">
    <GlassCalendar value={calendarDay} onChange={handleCalendarDayChange} heat={calendarReady ? calendarHeat : {}} accent={C.blue} />
    {tr(calendarError ? <Card><p role="alert" className="text-xs" style={{ color: C.red }}>{tr(calendarError)}</p>
      <button type="button" className="mt-2 min-h-11 rounded-lg border px-3 text-xs" style={{ color: C.text, borderColor: C.border }} onClick={() => setReload(value => value + 1)}>{tr("Zkusit znovu")}</button></Card>
      : !calendarReady ? <StatisticsPreloader compact progress={{ ...(recordProgress[calendarScopeKey] ?? INITIAL_STATISTICS_PROGRESS), complete: false }} label={tr("Načítám podklady kalendáře…")} /> : null)}
  </div>;

  if (calendarSelectionActive && (selectedDayPending || selectedDayError)) return <div className="flex flex-col gap-4">
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[310px_minmax(0,1fr)]">
      {tr(calendarPanel)}
      <div className="flex flex-col gap-4">
        <Card><h2 className="stats-card-title text-base font-semibold" style={{ color: C.text }}>{tr("Notifikace vybraného dne")}</h2>
          <p className="mt-1 text-xs" style={{ color: C.muted }}>{tr(activePeriodLabel)}</p>
          <button type="button" className="mt-3 min-h-11 rounded-lg border px-3 text-xs" style={{ color: C.text, borderColor: C.border }} onClick={() => setCalendarSelectionActive(false)}>{tr("Zobrazit celé období")}</button>
        </Card>
        {tr(selectedDayError ? <Card><p role="alert" className="text-sm" style={{ color: C.red }}>{tr(selectedDayError)}</p>
          <button type="button" className="mt-3 min-h-11 rounded-lg border px-3 text-xs" style={{ color: C.text, borderColor: C.border }} onClick={() => setReload(value => value + 1)}>{tr("Zkusit znovu")}</button>
        </Card> : <StatisticsPreloader progress={dayProgress} label={tr("Načítám notifikace a historii vybraného dne…")} />)}
      </div>
    </div>
  </div>;

  if (!notifications) return <StatisticsPreloader label={tr("Načítám notifikace…")} />;

  if (!stats) return null;

  const selectedNotification = displayedNotifications?.find(item => item.id === expandedNotificationId) ?? null;
  const selectedImpact = selectedNotification ? notificationImpacts.get(selectedNotification.id) : null;
  const selectedRoom = selectedNotification
    ? rooms.find(room => room.id === selectedNotification.room_id)
    : undefined;

  const evidencePanel = (
    <div
      className="stats-shared-card relative overflow-hidden rounded-xl p-4"
      style={{ background: 'var(--stats-surface)', border: `1px solid ${C.border}` }}
    >
      <div className="flex items-center gap-2">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg" style={{ color: C.blue, background: C.surface2, border: `1px solid ${C.border}` }}>
          <MessageSquare className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <h3 className="stats-card-title text-lg font-semibold leading-snug tracking-tight" style={{ color: C.textHi }}>{tr("Evidence jednotlivých notifikací")}</h3>
          <p className="mt-1 text-[11px] leading-relaxed" style={{ color: C.muted }}>{tr("Kliknutím na řádek zobrazíte podrobnosti a finanční dopad")}</p>
        </div>
        <span className="ml-auto rounded-lg px-2.5 py-1 text-[10px] font-medium tabular-nums" style={{ color: C.text, background: C.surface2, border: `1px solid ${C.border}` }}>
          {tr(stats.total)}
        </span>
      </div>
      <div className="my-4 h-px" style={{ background: C.border }} />
      {tr(displayedNotifications && displayedNotifications.length > 0 ? (
        <>
          <div className="grid max-h-[440px] grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {tr(displayedNotifications.map((notification, index) => {
              const type = normalizeNotificationType(notification.notification_type ?? 'other');
              const color = getNotificationColor(type);
              const timestamp = new Date(notification.created_at);
              const roomName = notification.room_name
                ?? rooms.find(room => room.id === notification.room_id)?.name
                ?? 'Sál neuveden';
              const isOpen = expandedNotificationId === notification.id;
              return (
                <button
                  key={notification.id}
                  type="button"
                  onClick={() => setExpandedNotificationId(isOpen ? null : notification.id)}
                  aria-expanded={isOpen}
                  className="group relative min-h-[96px] min-w-0 overflow-hidden rounded-lg p-3 text-left transition-colors hover:bg-white/[0.035]"
                  style={{
                    background: isOpen ? `${color}0d` : C.surface2,
                    border: `1px solid ${isOpen ? `${color}70` : C.border}`,
                  }}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg" style={{ color, background: C.surface2, border: `1px solid ${C.border}` }}>
                      <Bell className="h-3.5 w-3.5" strokeWidth={2.2} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[8px] font-bold uppercase tracking-[0.12em]" style={{ color: C.faint }}>{tr("Notifikace ")}{tr(String(index + 1).padStart(2, '0'))}</p>
                      <p className="mt-0.5 truncate text-[11px] font-semibold" style={{ color: C.textHi }} title={tr(getNotificationLabel(type))}>
                        {tr(getNotificationLabel(type))}
                      </p>
                    </div>
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg transition-colors group-hover:bg-white/5" style={{ color }}>
                      <ChevronDown className="h-3.5 w-3.5" />
                    </span>
                  </div>
                  <div className="mt-3 flex items-center gap-2 border-t pt-2.5" style={{ borderColor: C.border }}>
                    <MapPin className="h-3 w-3 shrink-0" style={{ color }} />
                    <span className="min-w-0 flex-1 truncate text-[10px] font-semibold" style={{ color: C.text }}>{tr(roomName)}</span>
                    <span className="shrink-0 rounded-md px-1.5 py-1 text-[9px] font-semibold tabular-nums" style={{ color, background: `${color}10` }}>
                      {tr(timestamp.toLocaleDateString(getAppLocale(), { day: '2-digit', month: '2-digit' }))} · {tr(timestamp.toLocaleTimeString(getAppLocale(), { hour: '2-digit', minute: '2-digit' }))}
                    </span>
                  </div>
                </button>
              );
            }))}
          </div>

        </>
      ) : (
        <p className="py-6 text-center text-[11px]" style={{ color: C.muted }}>{tr("Pro vybraný den nejsou žádné záznamy.")}</p>
      ))}
    </div>
  );

  const notificationCountPanel = (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="stats-card-title text-lg font-semibold leading-snug tracking-tight" style={{ color: C.textHi }}>{tr("Počet notifikací")}</h3>
          <p className="mt-1 text-[11px] leading-relaxed" style={{ color: C.muted }}>{tr("Kliknutím na den zobrazíte jeho statistiky")}</p>
        </div>
        <span className="rounded-lg px-2.5 py-1 text-[10px] font-medium tabular-nums" style={{ color: C.text, background: C.surface2, border: `1px solid ${C.border}` }}>{tr(stats.total)}{tr(" celkem")}</span>
      </div>
      <div className="mt-4 grid grid-cols-7 gap-2 xl:grid-cols-14">
        {tr(stats.dailyCounts.map(day => {
          const maximum = Math.max(...stats.dailyCounts.map(item => item.count), 1);
          const intensity = day.count / maximum;
          const isSelected = calendarSelectionActive && day.dateKey === localDateKey(calendarDay);
          return (
            <button
              key={day.dateKey}
              type="button"
              onClick={() => {
                const [year, month, date] = day.dateKey.split('-').map(Number);
                handleCalendarDayChange(new Date(year, month - 1, date));
              }}
              aria-label={t("Zobrazit notifikace dne {0}, počet {1}", tr(day.date), tr(day.count))}
              className="relative min-h-[70px] min-w-0 overflow-hidden rounded-lg px-1 py-3 text-center transition-colors"
              style={{
                background: isSelected
                  ? `linear-gradient(160deg, ${C.cyan}36, ${C.blue}18)`
                  : day.count > 0
                    ? `linear-gradient(160deg, ${C.blue}${intensity > 0.65 ? '28' : '18'}, ${C.purple}${intensity > 0.65 ? '1c' : '0b'})`
                    : C.surface2,
                border: `1px solid ${isSelected ? `${C.cyan}80` : day.count > 0 ? `${C.blue}38` : C.border}`,
                opacity: day.count > 0 ? 1 : 0.5,
              }}
            >
              <span className="block text-[17px] font-semibold leading-none tabular-nums" style={{ color: day.count > 0 ? C.textHi : C.faint }}>{tr(day.count)}</span>
              <span className="mt-1.5 block truncate text-[8px] font-semibold uppercase" style={{ color: isSelected ? C.blue : C.muted }}>{tr(day.weekday)}</span>
              <span className="mt-0.5 block truncate text-[8px] tabular-nums" style={{ color: C.faint }}>{tr(day.date)}</span>
            </button>
          );
        }))}
      </div>
    </Card>
  );

  const detailsModal = selectedNotification && selectedImpact && typeof document !== 'undefined'
    ? createPortal(
      <div
        className="statistics-settings app-dialog-backdrop fixed inset-0 z-[1000] flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
        aria-label={t("Detail notifikace {0}", tr(getNotificationLabel(selectedNotification.notification_type)))}
        onMouseDown={event => {
          if (event.target === event.currentTarget) setExpandedNotificationId(null);
        }}
      >
        <div
          className="app-dialog-surface relative max-h-[calc(100dvh-2rem)] w-full max-w-[700px] overflow-y-auto p-4 sm:p-6"
        >
          <button
            type="button"
            onClick={() => setExpandedNotificationId(null)}
            aria-label={tr("Zavřít detail notifikace")}
            className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-lg transition-colors hover:bg-white/10"
            style={{ color: C.muted, border: `1px solid ${C.border}` }}
          >
            <X className="h-4 w-4" />
          </button>

          <div className="flex flex-wrap items-start justify-between gap-4 pr-11">
            <div className="min-w-0">
              <p className="text-[8px] font-semibold uppercase tracking-[0.18em]" style={{ color: C.muted }}>{tr("Detail notifikace")}</p>
              <h3 className="stats-card-title mt-1.5 text-lg font-semibold" style={{ color: C.textHi }}>{tr(getNotificationLabel(selectedNotification.notification_type))}</h3>
              <p className="mt-1 text-[10px]" style={{ color: C.muted }}>
                {tr(selectedNotification.room_name ?? selectedRoom?.name ?? 'Sál neuveden')} · {tr(new Date(selectedNotification.created_at).toLocaleString(getAppLocale()))}
              </p>
            </div>
            <div className="rounded-lg px-3 py-2 text-right" style={{ background: C.surface2, border: `1px solid ${C.border}` }}>
              <p className="text-[8px] font-bold uppercase tracking-[0.14em]" style={{ color: C.faint }}>{tr("Finanční ztráta")}</p>
              <p className="mt-1 text-xl font-semibold tabular-nums" style={{ color: getNotificationColor(selectedNotification.notification_type) }}>
                {tr(selectedImpact.loss !== null ? `${Math.round(selectedImpact.loss).toLocaleString(getAppLocale())} Kč` : 'Nevyčíslitelná')}
              </p>
            </div>
          </div>

          {tr(selectedNotification.custom_reason && (
            <p className="mt-4 rounded-lg px-3 py-2.5 text-[11px] leading-relaxed" style={{ color: C.text, background: C.surface2, border: `1px solid ${C.border}` }}>
              {tr(selectedNotification.custom_reason)}
            </p>
          ))}

          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {tr([
              ['Měřený interval', selectedImpact.durationSeconds !== null ? formatLossDuration(selectedImpact.durationSeconds) : 'Není uložen'],
              ['Hodinová sazba', selectedImpact.rate !== null ? `${selectedImpact.rate.toLocaleString(getAppLocale())} Kč/h` : 'Není nastavena'],
              ['Konec intervalu', selectedImpact.endAt ? new Date(selectedImpact.endAt).toLocaleTimeString(getAppLocale(), { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : 'Není evidován'],
              ['Příjemci', `${selectedNotification.recipient_count} osob`],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg px-3 py-2.5" style={{ background: C.surface2, border: `1px solid ${C.border}` }}>
                <p className="text-[8px] uppercase tracking-[0.12em]" style={{ color: C.faint }}>{tr(label)}</p>
                <p className="mt-1 text-[10px] font-semibold" style={{ color: C.textHi }}>{tr(value)}</p>
              </div>
            )))}
          </div>
          <div className="mt-4 flex items-start gap-2 border-t pt-4 text-[9px] leading-relaxed" style={{ color: C.muted, borderColor: C.border }}>
            <Calculator className="mt-0.5 h-3.5 w-3.5 shrink-0" style={{ color: C.blue }} />
            <span>{tr(selectedImpact.basis)}{tr(". Výpočet zahrnuje pouze průnik s nastavenou pracovní dobou sálu a používá jeho databázovou hodinovou sazbu.")}</span>
          </div>
        </div>
      </div>,
      document.body,
    )
    : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[310px_minmax(0,1fr)]">
        <div className="flex flex-col gap-4 xl:order-2">
          <Card>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[8px] font-semibold uppercase tracking-[0.18em]" style={{ color: C.muted }}>
                  {tr("Notifikace")}</p>
                <h2 className="stats-card-title mt-1.5 text-lg font-semibold leading-snug tracking-tight" style={{ color: C.textHi }}>
                  {tr("Přehled notifikací za ")}{tr(activePeriodLabel)}
                </h2>
                <p className="mt-1 text-[11px]" style={{ color: C.muted }}>
                  {tr("Odeslané události a skutečný počet příjemců")}</p>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                {tr(calendarSelectionActive && (
                  <button
                    type="button"
                    onClick={() => setCalendarSelectionActive(false)}
                    className="inline-flex items-center rounded-lg px-3 py-2 text-[9px] font-semibold uppercase tracking-[0.08em] transition-colors hover:bg-white/5"
                    style={{ color: C.text, border: `1px solid ${C.border}` }}
                  >
                    {tr("Zobrazit celé období")}</button>
                ))}
                <span
                  className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-[10px] font-medium tabular-nums"
                  style={{ color: C.text, background: C.surface2, border: `1px solid ${C.border}` }}
                >
                  <Bell className="h-3.5 w-3.5" style={{ color: C.blue }} />
                  {tr(formatNumber(stats.total))}{tr(" odesláno")}</span>
                <span
                  className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-[10px] font-medium tabular-nums"
                  style={{ color: C.text, background: C.surface2, border: `1px solid ${C.border}` }}
                >
                  <Users className="h-3.5 w-3.5" style={{ color: C.cyan }} />
                  {tr(formatNumber(stats.totalRecipients))}{tr(" příjemců")}</span>
              </div>
            </div>

            <div className="mt-4 flex overflow-x-auto rounded-lg border" style={{ background: C.surface2, borderColor: C.border }}>
              <NotificationMetric label={tr("Celkem odesláno")} value={formatNumber(stats.total)} detail={calendarSelectionActive ? 'notifikací ve vybraný den' : 'notifikací v období'} icon={Mail} />
              <NotificationMetric label={tr("Příjemci")} value={formatNumber(stats.totalRecipients)} detail="celkem doručení" icon={Users} color={C.cyan} />
              <NotificationMetric label={tr("Průměr")} value={formatFixed(stats.avgRecipients, 1)} detail="příjemce / notifikace" icon={TrendingUp} color={C.purple} />
              <NotificationMetric label={tr("Nouzové")} value={formatNumber(stats.emergencyCount)} detail={`${formatFixed(stats.emergencyPct, 1)} % ze všech`} icon={AlertTriangle} color={stats.emergencyCount > 0 ? C.red : C.blue} />
            </div>
          </Card>

          {tr(selectedDayLoading && (
            <Card>
              <div className="flex items-center gap-3">
                <Clock className="h-4 w-4 animate-pulse" style={{ color: C.blue }} />
                <p className="text-[11px]" style={{ color: C.text }}>{tr("Načítám notifikace vybraného dne…")}</p>
              </div>
            </Card>
          ))}

          {tr(!selectedDayLoading && stats.total === 0 && (
            <Card>
              <div className="flex items-center gap-3">
                <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg" style={{ background: `${C.yellow}15` }}>
                  <AlertTriangle className="h-4 w-4" style={{ color: C.yellow }} />
                </div>
                <div>
                  <p className="text-sm font-medium" style={{ color: C.text }}>{tr("V tomto dni nejsou evidovány žádné notifikace")}</p>
                  <p className="mt-0.5 text-[10px]" style={{ color: C.muted }}>{tr("Vyberte v kalendáři jiný den nebo zobrazte celé období.")}</p>
                </div>
              </div>
            </Card>
          ))}

          {tr(stats.byType.length > 0 && <Card>
            <DistributionHeader
              eyebrow="Notifikace"
              title={tr("Podíl podle typu")}
              subtitle={tr("Rozložení odeslaných hlášení podle jejich typu")}
              badge={`${stats.byType.length} kategorií`}
            />
            <div className="mt-4 grid gap-x-5 gap-y-6 [grid-template-columns:repeat(auto-fit,minmax(150px,1fr))]">
              {tr(stats.byType.map(type => (
                <div key={type.type} className="flex min-w-0 flex-col items-center gap-2.5">
                  <DistributionRing
                    segments={[{ name: type.label, cost: type.pct, color: type.color }]}
                    totalValue={100}
                    centerValue={`${Math.round(type.pct)}%`}
                    centerUnit={`${type.count}×`}
                  />
                  <p className="max-w-full truncate text-center text-[12px] font-semibold" style={{ color: C.text }} title={tr(type.label)}>{tr(type.label)}</p>
                  <div className="w-full max-w-[170px] space-y-1">
                    <div className="flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: type.color }} />
                      <span className="min-w-0 flex-1 truncate text-[10px]" style={{ color: C.muted }}>{tr("Odesláno")}</span>
                      <span className="shrink-0 text-[10px] font-semibold tabular-nums" style={{ color: C.text }}>{tr(type.count)}{tr("×")}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: C.cyan }} />
                      <span className="min-w-0 flex-1 truncate text-[10px]" style={{ color: C.muted }}>{tr("Příjemci")}</span>
                      <span className="shrink-0 text-[10px] font-semibold tabular-nums" style={{ color: C.text }}>{tr(type.recipients)}</span>
                    </div>
                  </div>
                </div>
              )))}
            </div>
          </Card>)}

          {tr(notificationCountPanel)}
        </div>

        <div className="flex flex-col gap-4 xl:order-1">
          <Card>
            <div>
              <div className="flex items-center justify-between gap-3">
                <span className="grid h-8 w-8 place-items-center rounded-lg" style={{ color: C.cyan, background: C.surface2, border: `1px solid ${C.border}` }}>
                  <Bell className="h-4 w-4" />
                </span>
                <span className="rounded-lg px-2.5 py-1 text-[8px] font-semibold uppercase tracking-[0.1em]" style={{ color: C.muted, background: C.surface2, border: `1px solid ${C.border}` }}>
                  {tr("živá data")}</span>
              </div>
              <p className="mt-4 text-[8px] font-semibold uppercase tracking-[0.16em]" style={{ color: C.muted }}>
                {tr(calendarSelectionActive ? 'Vybraný den' : 'Notifikační provoz')}
              </p>
              <p className="mt-1 text-[36px] font-semibold leading-none tracking-tight tabular-nums" style={{ color: C.textHi }}>
                {tr(formatNumber(stats.total))}
              </p>
              <p className="mt-2 text-[11px]" style={{ color: C.muted }}>{tr("odeslaných událostí · ")}{tr(activePeriodLabel)}</p>

              {tr(stats.byType.length > 0 && (
                <div className="mt-4">
                  <div className="flex h-2 overflow-hidden rounded-full" style={{ background: C.ghost }}>
                    {tr(stats.byType.map(type => (
                      <span key={type.type} style={{ width: `${type.pct}%`, background: type.color }} title={t("{0}: {1} %", tr(type.label), tr(formatFixed(type.pct, 1)))} />
                    )))}
                  </div>
                  <div className="mt-4 space-y-2.5">
                    {tr(stats.byType.slice(0, 3).map(type => (
                      <div key={type.type} className="flex items-center gap-2.5">
                        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: type.color }} />
                        <span className="min-w-0 flex-1 truncate text-[10px]" style={{ color: C.muted }}>{tr(type.label)}</span>
                        <span className="text-[11px] font-semibold tabular-nums" style={{ color: C.textHi }}>{tr(type.count)}{tr("×")}</span>
                      </div>
                    )))}
                  </div>
                </div>
              ))}
            </div>
            <div className="relative mt-5 flex flex-col gap-2.5 border-t pt-4" style={{ borderColor: C.border }}>
              {tr([
                ['Příjemců celkem', formatNumber(stats.totalRecipients)],
                ['Průměr příjemců', formatFixed(stats.avgRecipients, 1)],
                ['Nouzové události', `${stats.emergencyCount}×`],
                ['Aktivní sály', String(stats.byRoom.length)],
              ].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between gap-3">
                  <span className="text-[11px]" style={{ color: C.muted }}>{tr(label)}</span>
                  <span className="text-[11px] font-semibold tabular-nums" style={{ color: C.textHi }}>{tr(value)}</span>
                </div>
              )))}
            </div>
          </Card>

          {tr(calendarPanel)}

        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card icon={TrendingUp} title={tr("Vývoj notifikací")} subtitle={tr("Posledních 14 dní")} accent={C.blue}>
          <div className="mt-3 rounded-lg px-3 pb-2 pt-4" style={{ background: C.surface2, border: `1px solid ${C.border}` }}>
            <CompactColumnChart
              items={stats.dailyCounts.map(item => ({ label: item.date, value: item.count }))}
              height={158}
            />
          </div>
        </Card>

        <Card icon={Clock} title={tr("Distribuce podle hodiny")} subtitle={tr("Pracovní doba je zvýrazněna")} accent={C.blue}>
          <div className="mt-3 rounded-lg px-3 pb-2 pt-4" style={{ background: C.surface2, border: `1px solid ${C.border}` }}>
            <CompactColumnChart
              items={stats.byHour.map((item, index) => ({
                label: index % 3 === 0 ? item.hour.replace(':00', ' h') : '',
                value: item.count,
                dimmed: !item.isWorkHour,
              }))}
              height={158}
            />
          </div>
        </Card>

        <Card icon={Bell} title={tr("Nejčastější události")} subtitle={tr("Pořadí podle počtu hlášení")} accent={C.purple}>
          <div className="mt-4 space-y-3">
            {tr(stats.byType.slice(0, 5).map((type, index) => (
              <div key={type.type} className="flex items-center gap-3">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[9px] font-semibold tabular-nums" style={{ color: type.color, background: C.surface2, border: `1px solid ${C.border}` }}>
                  {tr(String(index + 1).padStart(2, '0'))}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-3">
                    <span className="truncate text-[10px] font-medium" style={{ color: C.text }}>{tr(type.label)}</span>
                    <span className="shrink-0 text-[10px] font-semibold tabular-nums" style={{ color: C.textHi }}>{tr(type.count)}{tr("×")}</span>
                  </div>
                  <div className="mt-1.5 h-1 overflow-hidden rounded-full" style={{ background: C.ghost }}>
                    <div className="h-full rounded-full" style={{ width: `${type.pct}%`, background: type.color }} />
                  </div>
                </div>
              </div>
            )))}
            {tr(stats.byType.length === 0 && (
              <p className="py-12 text-center text-[10px]" style={{ color: C.muted }}>{tr("Bez zaznamenaných událostí")}</p>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      {tr(stats.byRoom.length > 0 && (
        <div
          className="stats-shared-card relative overflow-hidden rounded-xl p-4"
          style={{ background: 'var(--stats-surface)', border: `1px solid ${C.border}` }}
        >
          <div className="flex items-center gap-2">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg" style={{ color: C.blue, background: C.surface2, border: `1px solid ${C.border}` }}>
              <Calendar className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h3 className="stats-card-title text-lg font-semibold leading-snug tracking-tight" style={{ color: C.textHi }}>{tr("Podle operačního sálu")}</h3>
              <p className="mt-1 text-[11px] leading-relaxed" style={{ color: C.muted }}>{tr("Sály s nejvyšším počtem odeslaných hlášení")}</p>
            </div>
            <span className="ml-auto rounded-lg px-2.5 py-1 text-[10px] font-medium tabular-nums" style={{ color: C.text, background: C.surface2, border: `1px solid ${C.border}` }}>
              {tr(stats.byRoom.length)}
            </span>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-x-5 sm:grid-cols-2">
            {tr(stats.byRoom.map((room, index) => {
              const max = stats.byRoom[0]?.count || 1;
              return (
                <div key={room.room} className="border-t py-3 first:border-t-0 sm:[&:nth-child(2)]:border-t-0" style={{ borderColor: C.border }}>
                  <div className="flex items-center gap-3">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-[9px] font-mono" style={{ color: C.blue, background: C.surface2, border: `1px solid ${C.border}` }}>
                      {tr(String(index + 1).padStart(2, '0'))}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-3">
                        <span className="truncate text-[11px] font-semibold" style={{ color: C.textHi }} title={tr(room.room)}>{tr(room.room)}</span>
                        <span className="shrink-0 text-[11px] font-semibold tabular-nums" style={{ color: C.blue }}>{tr(room.count)}{tr("×")}</span>
                      </div>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full" style={{ background: C.ghost }}>
                        <div className="h-full rounded-full" style={{ width: `${(room.count / max) * 100}%`, background: C.blue, opacity: 0.85 }} />
                      </div>
                    </div>
                  </div>
                </div>
              );
            }))}
          </div>
          <div className="mt-3 flex items-center justify-between border-t px-1 pt-3.5" style={{ borderColor: C.border }}>
            <span className="text-[10px] font-semibold uppercase tracking-[0.12em]" style={{ color: C.faint }}>{tr("Celkem")}</span>
            <span className="text-[12px] font-semibold tabular-nums" style={{ color: C.textHi }}>{tr(stats.total)}{tr(" notifikací")}</span>
          </div>
        </div>
      ))}

      {tr(stats.byDepartment.length > 0 && (
        <div
          className="stats-shared-card relative overflow-hidden rounded-xl p-4"
          style={{ background: 'var(--stats-surface)', border: `1px solid ${C.border}` }}
        >
          <div className="flex items-center gap-2">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg" style={{ color: C.purple, background: C.surface2, border: `1px solid ${C.border}` }}>
              <Building2 className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h3 className="stats-card-title text-lg font-semibold leading-snug tracking-tight" style={{ color: C.textHi }}>{tr("Podle oborů")}</h3>
              <p className="mt-1 text-[11px] leading-relaxed" style={{ color: C.muted }}>{tr("Souhrn podle oboru přiřazeného operačnímu sálu")}</p>
            </div>
            <span className="ml-auto rounded-lg px-2.5 py-1 text-[10px] font-medium tabular-nums" style={{ color: C.text, background: C.surface2, border: `1px solid ${C.border}` }}>
              {tr(stats.byDepartment.length)}
            </span>
          </div>

          <div className="mt-4 overflow-x-auto rounded-lg" style={{ border: `1px solid ${C.border}` }}>
            <table className="w-full min-w-[620px] border-collapse text-left">
              <thead>
                <tr style={{ background: C.surface2 }}>
                  {tr(['Obor', 'Notifikace', 'Příjemci', 'Podíl'].map(label => (
                    <th key={label} className="px-3 py-2.5 text-[9px] font-semibold uppercase tracking-[0.1em]" style={{ color: C.muted }}>{tr(label)}</th>
                  )))}
                </tr>
              </thead>
              <tbody>
                {tr(stats.byDepartment.map((department, index) => {
                  const color = DEPARTMENT_COLORS[index % DEPARTMENT_COLORS.length];
                  return (
                    <tr key={department.department} style={{ borderTop: `1px solid ${C.border}` }}>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2.5">
                          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-[9px] font-mono" style={{ color, background: C.surface2, border: `1px solid ${C.border}` }}>
                            {tr(String(index + 1).padStart(2, '0'))}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[11px] font-semibold" style={{ color: C.textHi }} title={tr(department.department)}>{tr(department.department)}</p>
                            <div className="mt-1.5 h-1 max-w-[240px] overflow-hidden rounded-full" style={{ background: C.ghost }}>
                              <div className="h-full rounded-full" style={{ width: `${department.share}%`, background: color }} />
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-[11px] font-semibold tabular-nums" style={{ color }}>{tr(department.count)}{tr("×")}</td>
                      <td className="px-3 py-3 text-[11px] font-semibold tabular-nums" style={{ color: C.text }}>{tr(department.recipients)}</td>
                      <td className="px-3 py-3 text-[11px] font-semibold tabular-nums" style={{ color: C.textHi }}>{tr(formatFixed(department.share, 1))} %</td>
                    </tr>
                  );
                }))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
      </div>

      {tr(evidencePanel)}

      {tr(detailsModal)}

    </div>
  );
});

NotificationsTab.displayName = 'NotificationsTab';
