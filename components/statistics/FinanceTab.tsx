"use client";
import { formatFixed } from '../../lib/i18n/language';
// i18n-presentation-enabled
import { t, tr } from '../../lib/i18n/translate';
import { getAppLocale, getAppLanguage } from '../../lib/i18n/language';
import { useAppLanguage } from '../../contexts/LanguageContext';


import { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import {
  Wallet, Coins, Clock, TrendingUp, AlertTriangle, Check, X,
  Building2, DollarSign, Activity, Hourglass, Pencil,
} from 'lucide-react';
import {
  Card, KPIBlock,
  C, DistributionHeader, DistributionRing, formatNumber,
} from './shared';
import { toast } from '@/components/ui/toast';
import { ColumnChart, GlassCalendar, StatSectionLabel } from './AppCharts';
import { FINANCE_DELAY_COST_NOTE, FinanceDashboard, type FinanceHeader, type FinanceModel, type FinanceSection } from './FinanceDashboard';
import { FinanceRates } from './FinanceRates';
import dashboardStyles from './finance-dashboard.module.css';
import type { OperatingRoom } from '../../types';
import {
  fetchNotificationsLog,
  fetchStatusHistory,
  getDatabaseHospitalId,
  updateRoomHourlyOperatingCost,
  type NotificationLogRow,
  type StatusHistoryRow,
  type StatusHistoryProgress,
} from '../../lib/db';
import { useWorkflowStatusesContext } from '../../contexts/WorkflowStatusesContext';
import { useStatisticsReport } from './StatisticsReportContext';
import { useStatisticsPhaseHistory } from './StatisticsPhaseFilterContext';
import { useHospital } from '../../contexts/HospitalContext';
import { StatisticsPreloader } from './StatisticsPreloader';
import { aggregateStatisticsProgress, INITIAL_STATISTICS_PROGRESS } from '../../lib/statistics-loading-progress';
import { loadOperativityPlanningYear } from '../../lib/operativity-planning-client';
import { scopeStatisticsRooms, statisticsDayWindow, statisticsPeriodWindow, STATISTICS_ROOM_SCOPE_NOTE } from '../../lib/statistics-room-scope';

type Period = 'den' | 'týden' | 'měsíc' | 'rok';

interface FinanceTabProps {
  rooms: OperatingRoom[];
  totalOps: number;
  avgUtilization: number;
  periodLabel: Period;
  /** Sekce Nastavení sazby se správou hodinových sazeb. */
  view?: 'finance' | 'rates';
  /**
   * Volitelná předpočítaná historie statusů. Pokud není předaná,
   * komponenta si načte vlastní řez podle aktuálního období.
   */
  statusHistory?: StatusHistoryRow[];
  /** Delší databázová historie pro měsíční finanční kalendář. */
  calendarHistory?: StatusHistoryRow[];
  /** Reálné záznamy odeslaných hlášení za zvolené období. */
  notifications?: NotificationLogRow[] | null;
  /** Počítač: stejné rozvržení jako Přehled; sekci, období i návrat z dne na období řídí hlavička Statistik. */
  dashboard?: { section: FinanceSection; periodKey: number; scopeLabel: string; onHeader: (header: FinanceHeader) => void };
}

interface SpecialtyDepartment {
  id: string;
  name: string;
  accent_color?: string | null;
}

interface SpecialtyAllocation {
  id: string;
  operating_room_id: string;
  department_id: string | null;
  allocation_date: string;
  day_part: 'AM' | 'PM';
  allocation_kind: 'SPECIALTY' | 'CLOSED' | 'SERVICE';
}

// ─────────────────────────────────────────────────────────────────────────────
// Konstanty pro mapování období → časový rozsah a granularita grafu
// ─────────────────────────────────────────────────────────────────────────────
const PERIOD_HOURS: Record<Period, number> = {
  'den':   24,
  'týden': 24 * 7,
  'měsíc': 24 * 30,
  'rok':   24 * 365,
};

const STATS_CARD_CLASS = 'stats-finance-panel';

/**
 * „Sál připraven" je klidový stav mezi výkony — sál nikdo neobsazuje, takže se
 * jeho čas do nákladů provozu nepočítá. Dřív tu byl naopak výčet provozních
 * fází, jenže neodpovídal názvům ve workflow (chyběl v něm i „Chirurgický
 * výkon"), takže se náklady počítaly jen ze zlomku času.
 *
 * Porovnání ignoruje diakritiku a velikost písmen, aby přežilo drobné odchylky
 * v pojmenování statusu.
 */
const isIdlePhaseName = (name: string | null | undefined): boolean => {
  const normalized = (name ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(new RegExp('[\\u0300-\\u036f]', 'g'), '');
  return normalized.includes('sal') && normalized.includes('priprav');
};

const DAY_KEYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;

/** Počet kalendářních dnů, které dané období pokrývá. */
const PERIOD_DAYS: Record<Period, number> = { 'den': 1, 'týden': 7, 'měsíc': 30, 'rok': 365 };
const LATEST_PROGRAM_START_GRACE_MINUTES = 60;

const localDateKey = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const operationalToday = () => {
  const date = new Date();
  if (date.getHours() < 7) date.setDate(date.getDate() - 1);
  date.setHours(0, 0, 0, 0);
  return date;
};

const formatDuration = (minutes: number) => {
  const rounded = Math.round(minutes);
  if (rounded < 60) return `${rounded} min`;
  const hours = Math.floor(rounded / 60);
  const rest = rounded % 60;
  return rest > 0 ? `${hours} h ${rest} min` : `${hours} h`;
};

/**
 * Kapacita sálu za období = součet jeho pracovní doby přes jednotlivé dny
 * (bez přestávek), ne kalendářní čas. Sál s osmihodinovým provozem, který
 * odslouží šest hodin, má vytížení 75 %, ne 25 % z celého dne.
 */
const roomCapacityHours = (room: OperatingRoom, period: Period, anchorDate = new Date()): number => {
  const days = PERIOD_DAYS[period];
  const today = new Date(anchorDate);
  let minutes = 0;

  for (let i = 0; i < days; i += 1) {
    const date = new Date(today);
    date.setDate(date.getDate() - i);
    const schedule = room.weeklySchedule?.[DAY_KEYS[date.getDay()]];
    if (!schedule?.enabled) continue;

    const gross = Math.max(
      0,
      (schedule.endHour * 60 + schedule.endMinute) - (schedule.startHour * 60 + schedule.startMinute),
    );
    const breakMinutes = typeof schedule.breakMinutes === 'number' && schedule.breakMinutes > 0
      ? Math.min(schedule.breakMinutes, gross)
      : 0;
    minutes += gross - breakMinutes;
  }

  return minutes / 60;
};

/**
 * Vrátí průnik intervalu s nastavenou pracovní dobou sálu po jednotlivých
 * lokálních dnech. Kde je kladná kapacita známá, čas se omezí na toto okno.
 * Volitelně zachová skutečně měřenou aktivitu ve dnech bez aktuálního rozvrhu;
 * tento režim není určen pro výpočet kapacity, prostojů či využití.
 * `breakMinutes` zde nelze odečíst z konkrétního místa intervalu, protože
 * databáze ukládá jen délku pauzy, ne její začátek a konec.
 */
const roomWorkingOverlapByDay = (
  room: OperatingRoom,
  rawStart: Date,
  rawEnd: Date,
  includeUnscheduledActivity = false,
): Array<{ date: string; seconds: number }> => {
  const startMs = rawStart.getTime();
  const endMs = rawEnd.getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return [];

  const overlaps: Array<{ date: string; seconds: number }> = [];
  const cursor = new Date(rawStart);
  cursor.setHours(0, 0, 0, 0);
  const finalDay = new Date(rawEnd);
  finalDay.setHours(0, 0, 0, 0);

  while (cursor <= finalDay) {
    const schedule = room.weeklySchedule?.[DAY_KEYS[cursor.getDay()]];
    const gross = schedule ? (schedule.endHour * 60 + schedule.endMinute) - (schedule.startHour * 60 + schedule.startMinute) : 0;
    const hasCapacity = Boolean(schedule?.enabled && gross > Math.max(0, schedule.breakMinutes ?? 0));
    if (schedule && hasCapacity) {
      const workStart = new Date(cursor);
      workStart.setHours(schedule.startHour, schedule.startMinute, 0, 0);
      const workEnd = new Date(cursor);
      workEnd.setHours(schedule.endHour, schedule.endMinute, 0, 0);
      const overlapStart = Math.max(startMs, workStart.getTime());
      const overlapEnd = Math.min(endMs, workEnd.getTime());
      if (overlapEnd > overlapStart) {
        overlaps.push({ date: localDateKey(cursor), seconds: (overlapEnd - overlapStart) / 1_000 });
      }
    } else if (includeUnscheduledActivity) {
      // A measured operation survives later disabling of its schedule. This is
      // actual time, not invented capacity or a fabricated downtime interval.
      const nextDay = new Date(cursor);
      nextDay.setDate(nextDay.getDate() + 1);
      const overlapStart = Math.max(startMs, cursor.getTime());
      const overlapEnd = Math.min(endMs, nextDay.getTime());
      if (overlapEnd > overlapStart) overlaps.push({ date: localDateKey(cursor), seconds: (overlapEnd - overlapStart) / 1000 });
    }
    cursor.setDate(cursor.getDate() + 1);
  }

  return overlaps;
};

const roomWorkingOverlapSeconds = (room: OperatingRoom, start: Date, end: Date, includeUnscheduledActivity = false) =>
  roomWorkingOverlapByDay(room, start, end, includeUnscheduledActivity).reduce((sum, item) => sum + item.seconds, 0);

const isInsideRoomWorkingHours = (room: OperatingRoom, at: Date) => {
  if (!Number.isFinite(at.getTime())) return false;
  const schedule = room.weeklySchedule?.[DAY_KEYS[at.getDay()]];
  if (!schedule?.enabled) return false;
  const minute = at.getHours() * 60 + at.getMinutes();
  const start = schedule.startHour * 60 + schedule.startMinute;
  const end = schedule.endHour * 60 + schedule.endMinute;
  return minute >= start && minute < end;
};

const fmtCZKShort = (v: number) => {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(2)} M`;
  if (v >= 1_000)     return `${(v / 1_000).toFixed(0)} k`;
  return `${Math.round(v)}`;
};

// ─────────────────────────────────────────────────────────────────────────────
// Kompaktní finanční přehledy: neutrální plochy nastavení, jemné oddělovače
// a barvy vyhrazené pro ikony, grafy a provozní stavy.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Kompaktní karta sálu s částkou a šesti provozními metrikami.
 */
const YieldCard: React.FC<{
  value: string;
  unit?: string;
  sub?: string;
  caption?: string;
  color: string;
  onClick?: () => void;
  costLabel?: string;
  rows: Array<{ label: string; value: string }>;
}> = ({ value, unit, sub, caption, color, rows, onClick, costLabel = 'Náklady za období' }) => { useAppLanguage(); return (
  <div
    className="stats-shared-card group relative rounded-lg p-3 flex flex-col overflow-hidden w-full text-left transition-colors duration-200"
    style={{
      background: 'var(--stats-surface-2)',
      border: `1px solid ${C.border}`,
    }}
  >
    {tr(onClick && (
      <button
        type="button"
        onClick={onClick}
        aria-label={t("Zobrazit rozpad nákladů sálu {0}", tr(sub ?? 'operační sál'))}
        className="absolute inset-0 z-10 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-inset"
        style={{ color }}
      >
        <span className="sr-only">{tr("Zobrazit detail nákladů")}</span>
      </button>
    ))}
    <div className="relative flex items-start min-h-[50px]">
      <div className="stats-card-heading-copy min-w-0 flex-1">
        <p className="text-[9px] uppercase font-semibold tracking-[0.1em]" style={{ color: C.muted }}>
          {tr("Operační sál")}</p>
        <p
          className="stats-card-title text-[15px] sm:text-[16px] font-semibold leading-[1.15] mt-0.5 line-clamp-2"
          style={{ color: C.textHi }}
          title={tr(sub)}
        >
          {tr(sub)}
        </p>
        {tr(caption && (
          <p className="text-[8px] uppercase tracking-[0.08em] mt-1 truncate" style={{ color: C.muted }} title={tr(caption)}>
            {tr(caption)}
          </p>
        ))}
      </div>
    </div>

    <div className="relative mt-2.5 pt-2.5 flex items-end justify-between gap-3" style={{ borderTop: `1px solid ${C.border}` }}>
      <p className="text-[8px] uppercase font-semibold tracking-[0.1em] pb-0.5" style={{ color: C.muted }}>
        {tr(costLabel)}
      </p>
      <p className="text-[24px] font-semibold tabular-nums tracking-tight leading-none whitespace-nowrap" style={{ color: C.textHi }}>
        {tr(value)}
        {tr(unit && <span className="text-[11px] font-semibold ml-1" style={{ color }}>{tr(unit)}</span>)}
      </p>
    </div>

    <div className="relative mt-2.5 grid grid-cols-2 gap-x-3">
      {tr(rows.map(row => (
        <div
          key={row.label}
          className="py-1.5 min-w-0 flex flex-col gap-0.5"
          style={{ borderTop: `1px solid ${C.border}` }}
        >
          <p className="text-[9px] font-medium leading-4 [overflow-wrap:anywhere]" style={{ color: C.muted }}>{tr(row.label)}</p>
          <p className="text-[10px] font-semibold leading-4 tabular-nums whitespace-normal [overflow-wrap:anywhere]" style={{ color: C.textHi }} title={tr(row.value)}>
            {tr(row.value)}
          </p>
        </div>
      )))}
    </div>
  </div>
); };

/**
 * Panel se seznamem, kompaktní hlavičkou a souhrnem.
 */
const PanelCard: React.FC<{
  title: string;
  badge?: string;
  note?: string;
  footer?: { label: string; value: string };
  icon?: React.ElementType;
  accent?: string;
  children: React.ReactNode;
}> = ({ title, badge, note, footer, icon: Icon = Wallet, accent = C.accent, children }) => { useAppLanguage(); return (
  <Card className="flex flex-col">
    <div className="flex flex-wrap items-center gap-2 border-b pb-3" style={{ borderColor: C.border }}>
      <span
        className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
        style={{ background: C.surface2, color: accent, border: `1px solid ${C.border}` }}
      >
        <Icon className="w-4 h-4" />
      </span>
      <div className="min-w-0">
        <p className="text-[9px] uppercase font-semibold tracking-[0.1em]" style={{ color: C.muted }}>{tr("Finance")}</p>
        <h3 className="stats-card-title text-[15px] font-semibold tracking-tight" style={{ color: C.textHi }}>{tr(title)}</h3>
      </div>
      {tr(badge && (
        <span
          className="ml-auto px-2.5 py-1 rounded-md text-[10px] font-medium tabular-nums shrink-0"
          style={{ background: C.surface2, color: C.text, border: `1px solid ${C.border}` }}
        >
          {tr(badge)}
        </span>
      ))}
    </div>

    {tr(note && <p className="text-[10px] mt-0.5" style={{ color: C.muted }}>{tr(note)}</p>)}

    <div className="mt-3 flex flex-col">{tr(children)}</div>

    {tr(footer && (
      <div
        className="mt-4 pt-3.5 flex items-center justify-between px-1"
        style={{ borderTop: `1px solid ${C.border}` }}
      >
        <span className="text-[10px] uppercase tracking-[0.12em] font-semibold" style={{ color: C.faint }}>
          {tr(footer.label)}
        </span>
        <span className="text-[12px] font-semibold tabular-nums" style={{ color: C.textHi }}>
          {tr(footer.value)}
        </span>
      </div>
    ))}
  </Card>
); };

/** Jeden řádek panelu — vlevo popisek, vpravo číslo. */
const PanelRow: React.FC<{
  index?: string;
  label: string;
  value: string;
  dot?: string;
  children?: React.ReactNode;
}> = ({ index, label, value, dot, children }) => { useAppLanguage(); return (
  <div
    className="flex items-center gap-2 px-1 py-2.5 min-h-11"
    style={{ borderBottom: `1px solid ${C.border}` }}
  >
    {tr(index && (
      <span className="text-[10px] font-medium tabular-nums w-5 shrink-0" style={{ color: C.faint }}>
        {tr(index)}
      </span>
    ))}
    {tr(dot && <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: dot }} />)}
    <span className="text-[11px] truncate min-w-0 flex-1" style={{ color: C.muted }} title={tr(label)}>
      {tr(label)}
    </span>
    {tr(children ?? (
      <span className="text-[12px] font-semibold tabular-nums shrink-0" style={{ color: C.textHi }}>
        {tr(value)}
      </span>
    ))}
  </div>
); };

/** Kompaktní odznak v hlavičce ve stejném jazyce jako ostatní statistické moduly. */
const HeadChip: React.FC<{
  label: string;
  value: string;
  icon: React.ElementType;
  color: string;
}> = ({ label, value, icon: Icon, color }) => { useAppLanguage(); return (
  <div
    className="rounded-lg px-2.5 py-2 flex items-center gap-2.5"
    style={{ background: 'var(--stats-surface-2)', border: `1px solid ${C.border}` }}
  >
    <span
      className="w-8 h-8 rounded-md flex items-center justify-center shrink-0"
      style={{ background: C.surface2, color, border: `1px solid ${C.border}` }}
    >
      <Icon className="w-4 h-4" />
    </span>
    <span className="text-[10px] font-medium" style={{ color: C.muted }}>
      {tr(label)}<span className="block mt-0.5 text-[11px] font-semibold tabular-nums" style={{ color: C.textHi }}>{tr(value)}</span>
    </span>
  </div>
); };

/** Pilulková dlaždice s ikonou ve čtverečku — jako pruh metrik na předloze. */
const PillMetric: React.FC<{
  label: string;
  value: string;
  icon: React.ElementType;
  color?: string;
}> = ({ label, value, icon: Icon, color = C.text }) => { useAppLanguage(); return (
  <div
    className="rounded-lg px-3 py-3 flex items-center gap-3"
    style={{ background: 'var(--stats-surface-2)', border: `1px solid ${C.border}` }}
  >
    <span
      className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
      style={{ background: C.surface2, color, border: `1px solid ${C.border}` }}
    >
      <Icon className="w-4 h-4" />
    </span>
    <div className="min-w-0">
      <p className="text-[10px] uppercase font-semibold tracking-[0.12em] truncate" style={{ color: C.muted }}>
        {tr(label)}
      </p>
      <p className="text-[15px] font-semibold tabular-nums mt-0.5" style={{ color: C.text }}>{tr(value)}</p>
    </div>
  </div>
); };

// ─────────────────────────────────────────────────────────────────────────────
// FinanceTab — vše počítáno z reálných DB dat
// ─────────────────────────────────────────────────────────────────────────────
export function FinanceTab({
  rooms: allRooms,
  periodLabel,
  view = 'finance',
  statusHistory: providedHistory,
  calendarHistory,
  notifications: providedNotifications,
  dashboard,
}: FinanceTabProps) {
  useAppLanguage();
  // Barvy fází bereme z nastavení workflow statusů — graf tak odpovídá tomu,
  // co personál vidí na sále.
  const { workflowStatuses } = useWorkflowStatusesContext();
  const { activeHospitalId } = useHospital();
  const [storedHistory, setHistory] = useState<StatusHistoryRow[]>(providedHistory ?? []);
  const [historyLoading, setHistoryLoading] = useState(!providedHistory);
  const [historyReportError, setHistoryReportError] = useState(false);
  const [storedNotificationRows, setNotificationRows] = useState<NotificationLogRow[]>(providedNotifications ?? []);
  const [specialtyAllocations, setSpecialtyAllocations] = useState<SpecialtyAllocation[]>([]);
  const [specialtyDepartments, setSpecialtyDepartments] = useState<SpecialtyDepartment[]>([]);
  const [delayDataLoading, setDelayDataLoading] = useState(true);
  const [delayDataReportError, setDelayDataReportError] = useState(false);
  const [calendarDay, setCalendarDay] = useState<Date>(() => operationalToday());
  const [calendarSelectionActive, setCalendarSelectionActive] = useState(false);
  const [selectedDayHistory, setSelectedDayHistory] = useState<StatusHistoryRow[]>([]);
  const [selectedDayNotifications, setSelectedDayNotifications] = useState<NotificationLogRow[]>([]);
  const [selectedDayLoading, setSelectedDayLoading] = useState(false);
  const [selectedDayReportKey, setSelectedDayReportKey] = useState<string | null>(null);
  // Optimistická lokální mapa hodinových sazeb (do doby než parent rerendruje rooms)
  const [hourlyCostOverride, setHourlyCostOverride] = useState<Record<string, number | null>>({});
  // Editor state
  const [editingRoomId, setEditingRoomId] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState<string>('');
  const [savingRoomId, setSavingRoomId] = useState<string | null>(null);
  const [selectedCostRoomId, setSelectedCostRoomId] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [historyScope, setHistoryScope] = useState<string | null>(null);
  const [notificationScope, setNotificationScope] = useState<string | null>(null);
  const [selectedDayScope, setSelectedDayScope] = useState<string | null>(null);
  const [delayScope, setDelayScope] = useState<string | null>(null);
  const [loadErrors, setLoadErrors] = useState<Record<string, string>>({});
  const [recordProgress, setRecordProgress] = useState<Record<string, StatusHistoryProgress>>({});
  const [scheduleProgress, setScheduleProgress] = useState<{ scope: string; value: StatusHistoryProgress } | null>(null);
  const periodScopeKey = JSON.stringify([activeHospitalId, periodLabel]);
  const dayScopeKey = JSON.stringify([activeHospitalId, periodLabel, localDateKey(calendarDay)]);
  const delayScopeKey = JSON.stringify([activeHospitalId, periodLabel, localDateKey(calendarDay), 'schedule']);
  const scopeRef = useRef({ hospitalId: activeHospitalId, periodScopeKey, dayScopeKey, delayScopeKey, calendarSelectionActive });
  scopeRef.current = { hospitalId: activeHospitalId, periodScopeKey, dayScopeKey, delayScopeKey, calendarSelectionActive };
  const history = providedHistory ?? (historyScope === periodScopeKey ? storedHistory : []);
  const notificationRows = providedNotifications ?? (notificationScope === periodScopeKey ? storedNotificationRows : []);
  const setLoadError = (scope: string, error: unknown) => setLoadErrors(current => ({ ...current,
    [scope]: error instanceof Error ? error.message : String(error) }));
  const clearLoadError = (scope: string) => setLoadErrors(current => { const next = { ...current }; delete next[scope]; return next; });
  const updateProgress = (key: string, value: StatusHistoryProgress) => setRecordProgress(current => ({ ...current, [key]: value }));

  // Supplied source snapshots are immediately usable; local fallbacks remain
  // ineligible until their own hospital/period request succeeds.
  useEffect(() => {
    if (view === 'rates') return;
    const expectedHospital = activeHospitalId;
    const expectedScope = periodScopeKey;
    const progressKey = expectedScope + ':history';
    if (providedHistory !== undefined) {
      setHistoryLoading(false); setHistoryReportError(false);
      return;
    }
    let cancelled = false;
    const active = () => !cancelled && expectedHospital !== null
      && scopeRef.current.periodScopeKey === expectedScope && getDatabaseHospitalId() === expectedHospital;
    setHistoryLoading(true); setHistoryReportError(false); setHistoryScope(null);
    clearLoadError(progressKey); updateProgress(progressKey, INITIAL_STATISTICS_PROGRESS);
    void (async () => {
      try {
        if (!active()) return;
        const toDate = new Date();
        const fromDate = new Date(toDate.getTime() - PERIOD_HOURS[periodLabel] * 3_600_000);
        const data = await fetchStatusHistory({ fromDate, toDate, limit: 5000,
          onProgress: value => { if (active()) updateProgress(progressKey, value); } });
        if (!active()) return;
        if (data === null) throw new Error('Historii finančních statistik se nepodařilo načíst.');
        setHistory(data); setHistoryScope(expectedScope);
      } catch (error) {
        if (active()) { setHistoryReportError(true); setLoadError(progressKey, error); }
      } finally { if (active()) setHistoryLoading(false); }
    })();
    return () => { cancelled = true; };
  }, [activeHospitalId, periodScopeKey, periodLabel, providedHistory, reload, view]);

  useEffect(() => {
    if (view === 'rates' || providedNotifications !== null && providedNotifications !== undefined) return;
    const expectedHospital = activeHospitalId;
    const expectedScope = periodScopeKey;
    const progressKey = expectedScope + ':notifications';
    let cancelled = false;
    const active = () => !cancelled && expectedHospital !== null
      && scopeRef.current.periodScopeKey === expectedScope && getDatabaseHospitalId() === expectedHospital;
    setNotificationScope(null); clearLoadError(progressKey);
    updateProgress(progressKey, INITIAL_STATISTICS_PROGRESS);
    void (async () => {
      try {
        if (!active()) return;
        const toDate = new Date();
        const fromDate = new Date(toDate.getTime() - PERIOD_HOURS[periodLabel] * 3_600_000);
        const rows = await fetchNotificationsLog({ fromDate, toDate, all: true,
          onProgress: value => { if (active()) updateProgress(progressKey, value); } });
        if (!active()) return;
        if (rows === null) throw new Error('Notifikace pro finanční statistiky se nepodařilo načíst.');
        setNotificationRows(rows); setNotificationScope(expectedScope);
      } catch (error) { if (active()) setLoadError(progressKey, error); }
    })();
    return () => { cancelled = true; };
  }, [activeHospitalId, periodScopeKey, periodLabel, providedNotifications, reload, view]);

  const handleCalendarDayChange = useCallback((day: Date) => {
    const normalized = new Date(day);
    normalized.setHours(0, 0, 0, 0);
    setCalendarDay(normalized);
    setCalendarSelectionActive(true);
  }, []);

  // Změna globálního období ruší denní filtr. Samotný klik v kalendáři pak
  // vždy načte přesný lokální kalendářní den přímo z databáze.
  useEffect(() => {
    scopeRef.current.calendarSelectionActive = false;
    setCalendarSelectionActive(false);
    const today = operationalToday();
    setCalendarDay(current => current.getTime() === today.getTime() ? current : today);
  }, [periodLabel, dashboard?.periodKey]);

  useEffect(() => {
    if (!calendarSelectionActive || view === 'rates') return;
    let cancelled = false;
    const expectedHospital = activeHospitalId;
    const expectedScope = dayScopeKey;
    const active = () => !cancelled && expectedHospital !== null
      && scopeRef.current.calendarSelectionActive && scopeRef.current.dayScopeKey === expectedScope
      && getDatabaseHospitalId() === expectedHospital;
    const fromDate = new Date(calendarDay);
    fromDate.setHours(0, 0, 0, 0);
    const toDate = new Date(fromDate); toDate.setDate(toDate.getDate() + 1); toDate.setMilliseconds(-1);
    setSelectedDayLoading(true); setSelectedDayReportKey(null); setSelectedDayScope(null);
    setSelectedDayHistory([]); setSelectedDayNotifications([]);
    clearLoadError(expectedScope);
    updateProgress(expectedScope + ':history', INITIAL_STATISTICS_PROGRESS);
    updateProgress(expectedScope + ':notifications', INITIAL_STATISTICS_PROGRESS);
    void (async () => {
      try {
        if (!active()) return;
        const [statusRows, notifications] = await Promise.all([
          fetchStatusHistory({ fromDate, toDate, all: true, onProgress: value => { if (active()) updateProgress(expectedScope + ':history', value); } }),
          fetchNotificationsLog({ fromDate, toDate, all: true, onProgress: value => { if (active()) updateProgress(expectedScope + ':notifications', value); } }),
        ]);
        if (!active()) return;
        if (statusRows === null || notifications === null) throw new Error('Statistiky vybraného dne se nepodařilo načíst. Zkuste načtení znovu.');
        setSelectedDayHistory(statusRows); setSelectedDayNotifications(notifications);
        setSelectedDayReportKey(localDateKey(calendarDay)); setSelectedDayScope(expectedScope);
      } catch (error) { if (active()) setLoadError(expectedScope, error); }
      finally { if (active()) setSelectedDayLoading(false); }
    })();
    return () => { cancelled = true; };
  }, [activeHospitalId, calendarDay, dayScopeKey, calendarSelectionActive, reload, view]);

  const daySnapshotMatches = selectedDayScope === dayScopeKey && selectedDayReportKey === localDateKey(calendarDay);

  const roomScope = useMemo(() => scopeStatisticsRooms(allRooms, calendarSelectionActive ? daySnapshotMatches ? selectedDayHistory : [] : history,
    calendarSelectionActive ? statisticsDayWindow(calendarDay, 0) : statisticsPeriodWindow(periodLabel)),
  [allRooms, selectedDayHistory, history, daySnapshotMatches, calendarSelectionActive, calendarDay, periodLabel, getAppLanguage()]);
  // Rates are configuration, including rooms that have not opened yet.
  const rooms = view === 'rates' ? allRooms : roomScope.rooms;
  const calculationHistory = useStatisticsPhaseHistory(roomScope.history);
  const calculationNotifications = useMemo(() => (calendarSelectionActive ? daySnapshotMatches ? selectedDayNotifications : [] : notificationRows)
    .filter(row => Boolean(row.room_id && roomScope.roomIds.has(row.room_id))),
  [calendarSelectionActive, daySnapshotMatches, selectedDayNotifications, notificationRows, roomScope, getAppLanguage()]);
  const calculationPeriod: Period = calendarSelectionActive ? 'den' : periodLabel;
  const calculationAnchorDate = calendarSelectionActive ? calendarDay : undefined;
  const selectedDayStartMs = useMemo(() => {
    const start = new Date(calendarDay);
    start.setHours(0, 0, 0, 0);
    return start.getTime();
  }, [calendarDay, getAppLanguage()]);

  // Count successfully decoded year responses, never elapsed time.
  useEffect(() => {
    if (view === 'rates') return;
    let cancelled = false;
    let failed = false;
    const controller = new AbortController();
    const expectedHospital = activeHospitalId;
    const expectedScope = delayScopeKey;
    const active = () => !cancelled && expectedHospital !== null
      && scopeRef.current.delayScopeKey === expectedScope && getDatabaseHospitalId() === expectedHospital;
    const now = new Date();
    const from = new Date(now.getTime() - PERIOD_HOURS[periodLabel] * 3_600_000);
    const years = Array.from(new Set([from.getFullYear(), now.getFullYear(), calendarDay.getFullYear()]));
    let completedYears = 0;
    setDelayDataLoading(true); setDelayDataReportError(false); setDelayScope(null);
    clearLoadError(expectedScope);
    setScheduleProgress({ scope: expectedScope, value: { loaded: 0, total: years.length, complete: false } });
    void (async () => {
      try {
        if (!active()) return;
        const payloads = await Promise.all(years.map(async year => {
          // Rok přichází po stránkách; rok se započte až po poslední z nich.
          const payload = await loadOperativityPlanningYear(year, controller.signal);
          if (active() && !failed) {
            completedYears += 1;
            setScheduleProgress({ scope: expectedScope, value: { loaded: completedYears, total: years.length, complete: false } });
          }
          return payload;
        }));
        if (!active()) return;
        const departments = new Map<string, SpecialtyDepartment>();
        payloads.flatMap(payload => payload.departments).forEach(department => departments.set(department.id, department));
        setSpecialtyAllocations(payloads.flatMap(payload => payload.allocations) as SpecialtyAllocation[]);
        setSpecialtyDepartments(Array.from(departments.values()));
        setDelayScope(expectedScope);
        setScheduleProgress({ scope: expectedScope, value: { loaded: years.length, total: years.length, complete: true } });
      } catch (error) {
        failed = true;
        if (!active() || error instanceof DOMException && error.name === 'AbortError') return;
        setDelayDataReportError(true); setLoadError(expectedScope, error);
        controller.abort();
      } finally { if (active()) setDelayDataLoading(false); }
    })();
    return () => { cancelled = true; controller.abort(); };
  }, [activeHospitalId, calendarDay, delayScopeKey, periodLabel, reload, view]);

  const periodLoadError = (providedHistory === undefined ? loadErrors[periodScopeKey + ':history'] : undefined)
    ?? (providedNotifications === null || providedNotifications === undefined ? loadErrors[periodScopeKey + ':notifications'] : undefined);
  const selectedDayLoadError = loadErrors[dayScopeKey];
  const scheduleLoadError = loadErrors[delayScopeKey];
  const periodDataReady = (providedHistory !== undefined || historyScope === periodScopeKey && !historyLoading && !historyReportError)
    && (providedNotifications !== null && providedNotifications !== undefined || notificationScope === periodScopeKey);
  const selectedDayDataReady = daySnapshotMatches && !selectedDayLoading && !selectedDayLoadError;
  const delayDataReady = delayScope === delayScopeKey && !delayDataLoading && !delayDataReportError;
  const financeLoadReady = (calendarSelectionActive ? selectedDayDataReady : periodDataReady) && delayDataReady;
  const financeLoadError = (calendarSelectionActive ? selectedDayLoadError : periodLoadError) ?? scheduleLoadError;
  const selectedRecordKey = calendarSelectionActive ? dayScopeKey : periodScopeKey;
  const financeRecordProgress = aggregateStatisticsProgress([
    !calendarSelectionActive && providedHistory !== undefined
      ? { loaded: providedHistory.length, total: providedHistory.length, complete: true }
      : recordProgress[selectedRecordKey + ':history'] ?? INITIAL_STATISTICS_PROGRESS,
    !calendarSelectionActive && providedNotifications !== null && providedNotifications !== undefined
      ? { loaded: providedNotifications.length, total: providedNotifications.length, complete: true }
      : recordProgress[selectedRecordKey + ':notifications'] ?? INITIAL_STATISTICS_PROGRESS,
  ]);
  financeRecordProgress.complete = calendarSelectionActive ? selectedDayDataReady : Boolean(periodDataReady);
  const financeScheduleProgress = scheduleProgress?.scope === delayScopeKey
    ? { ...scheduleProgress.value, complete: delayDataReady } : INITIAL_STATISTICS_PROGRESS;

  // ── Per-room hodiny provozu spočítané z reálných duration_seconds ─────
  const roomBusyHours = useMemo(() => {
    const map = new Map<string, number>();
    const roomById = new Map(rooms.map(room => [room.id, room]));
    rooms.forEach(r => map.set(r.id, 0));
    for (const row of calculationHistory) {
      if (!row.operating_room_id) continue;
      // Doba fáze je uložená jen u přechodu mezi fázemi. Ostatní události
      // (příjezd pacienta, konec výkonu) nesou tutéž hodnotu znovu a jejich
      // započtením by se čas zdvojil.
      if (row.event_type !== 'step_change') continue;
      if (isIdlePhaseName(row.step_name)) continue;
      const seconds = Number(row.duration_seconds ?? 0);
      if (!Number.isFinite(seconds) || seconds <= 0) continue;
      const room = roomById.get(row.operating_room_id);
      if (!room) continue;
      const end = new Date(row.timestamp);
      const start = new Date(end.getTime() - seconds * 1_000);
      const workingSeconds = roomWorkingOverlapSeconds(room, start, end, true);
      if (workingSeconds <= 0) continue;
      const prev = map.get(row.operating_room_id) ?? 0;
      map.set(row.operating_room_id, prev + workingSeconds / 3600);
    }
    return map;
  }, [calculationHistory, rooms, getAppLanguage()]);

  const roomScheduledBusyHours = useMemo(() => {
    const result = new Map<string, number>();
    const roomById = new Map(rooms.map(room => [room.id, room]));
    for (const event of calculationHistory) {
      if (event.event_type !== 'step_change' || isIdlePhaseName(event.step_name)) continue;
      const seconds = event.duration_seconds ?? 0;
      const room = roomById.get(event.operating_room_id);
      if (!room || !Number.isFinite(seconds) || seconds <= 0) continue;
      const end = new Date(event.timestamp);
      const start = new Date(end.getTime() - seconds * 1000);
      result.set(room.id, (result.get(room.id) ?? 0) + roomWorkingOverlapSeconds(room, start, end) / 3600);
    }
    return result;
  }, [calculationHistory, rooms, getAppLanguage()]);

  // ── Sazba per sál (s lokálním override pro instant feedback) ─────────
  const getRate = useCallback((room: OperatingRoom): number | null => {
    if (room.id in hourlyCostOverride) return hourlyCostOverride[room.id];
    return room.hourlyOperatingCost ?? null;
  }, [hourlyCostOverride]);

  /**
   * Skutečné prostoje a incidenty po sálech.
   *
   * - prostoj = konec operace → následující začátek ve stejný kalendářní den,
   * - pozdní start = první začátek dne po hranici pracovní doba + 60 minut,
   *   ale pouze ve dni, kdy má sál v databázi AM rozpis odbornosti,
   * - personální/pacientské příčiny = počet reálně odeslaných hlášení.
   *
   * Hlášení neobsahují dobu trvání, proto se záměrně nepřevádějí na minuty.
   */
  const roomOperationalMetrics = useMemo(() => {
    type Metric = {
      downtimeMinutes: number;
      downtimeIntervals: number;
      delayedStartMinutes: number;
      delayedStartDays: number;
      scheduledDaysWithOperation: number;
      lateSurgeon: number;
      lateAnesthesiologist: number;
      patientNotReady: number;
      surgeonSpecialties: Map<string, number>;
    };

    const result = new Map<string, Metric>();
    const getMetric = (roomId: string) => {
      const existing = result.get(roomId);
      if (existing) return existing;
      const created: Metric = {
        downtimeMinutes: 0,
        downtimeIntervals: 0,
        delayedStartMinutes: 0,
        delayedStartDays: 0,
        scheduledDaysWithOperation: 0,
        lateSurgeon: 0,
        lateAnesthesiologist: 0,
        patientNotReady: 0,
        surgeonSpecialties: new Map<string, number>(),
      };
      result.set(roomId, created);
      return created;
    };
    rooms.forEach(room => getMetric(room.id));
    const roomById = new Map(rooms.map(room => [room.id, room]));

    const departmentById = new Map(specialtyDepartments.map(department => [department.id, department]));
    const allocationBySlot = new Map(
      specialtyAllocations.map(allocation => [
        `${allocation.operating_room_id}|${allocation.allocation_date}|${allocation.day_part}`,
        allocation,
      ]),
    );
    const analysisFromMs = calendarSelectionActive
      ? selectedDayStartMs
      : Date.now() - PERIOD_HOURS[periodLabel] * 60 * 60 * 1_000;

    const eventsByRoom = new Map<string, StatusHistoryRow[]>();
    for (const event of calculationHistory) {
      if (event.event_type !== 'operation_start' && event.event_type !== 'operation_end') continue;
      const current = eventsByRoom.get(event.operating_room_id) ?? [];
      current.push(event);
      eventsByRoom.set(event.operating_room_id, current);
    }

    for (const room of rooms) {
      const metric = getMetric(room.id);
      const events = (eventsByRoom.get(room.id) ?? [])
        .filter(event => Number.isFinite(new Date(event.timestamp).getTime()))
        .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
      const firstStartByDay = new Map<string, Date>();
      let lastEnd: Date | null = null;

      for (const event of events) {
        const at = new Date(event.timestamp);
        const dateKey = localDateKey(at);
        if (event.event_type === 'operation_end') {
          lastEnd = at;
          continue;
        }

        const firstStart = firstStartByDay.get(dateKey);
        if (!firstStart || at < firstStart) firstStartByDay.set(dateKey, at);

        if (lastEnd && localDateKey(lastEnd) === dateKey && at > lastEnd) {
          const workingSeconds = roomWorkingOverlapSeconds(room, lastEnd, at);
          if (workingSeconds > 0) {
            metric.downtimeMinutes += workingSeconds / 60;
            metric.downtimeIntervals += 1;
          }
        }
        lastEnd = null;
      }

      for (const [dateKey, firstStart] of firstStartByDay) {
        const allocation = allocationBySlot.get(`${room.id}|${dateKey}|AM`);
        if (!allocation || allocation.allocation_kind !== 'SPECIALTY') continue;

        const schedule = room.weeklySchedule?.[DAY_KEYS[firstStart.getDay()]];
        if (!schedule?.enabled) continue;

        const plannedStart = new Date(firstStart);
        plannedStart.setHours(schedule.startHour, schedule.startMinute, 0, 0);
        // U prvního (částečně zahrnutého) dne období nemusí historie obsahovat
        // skutečný první výkon. Takový den nelze korektně vyhodnotit.
        if (plannedStart.getTime() < analysisFromMs) continue;
        metric.scheduledDaysWithOperation += 1;
        const latestOnTimeStart = new Date(plannedStart);
        latestOnTimeStart.setMinutes(latestOnTimeStart.getMinutes() + LATEST_PROGRAM_START_GRACE_MINUTES);
        const workEnd = new Date(firstStart);
        workEnd.setHours(schedule.endHour, schedule.endMinute, 0, 0);
        const countedUntil = Math.min(firstStart.getTime(), workEnd.getTime());
        const delayMinutes = (countedUntil - latestOnTimeStart.getTime()) / 60_000;
        if (delayMinutes > 0) {
          metric.delayedStartMinutes += delayMinutes;
          metric.delayedStartDays += 1;
        }
      }
    }

    for (const notification of calculationNotifications) {
      if (!notification.room_id) continue;
      const notificationRoom = roomById.get(notification.room_id);
      const notificationAt = new Date(notification.created_at);
      if (!notificationRoom || !isInsideRoomWorkingHours(notificationRoom, notificationAt)) continue;
      const metric = getMetric(notification.room_id);
      if (notification.notification_type === 'notify_late_surgeon') {
        metric.lateSurgeon += 1;
        const slot = notificationAt.getHours() < 12 ? 'AM' : 'PM';
        const allocation = Number.isFinite(notificationAt.getTime())
          ? allocationBySlot.get(`${notification.room_id}|${localDateKey(notificationAt)}|${slot}`)
          : undefined;
        const specialty = allocation?.allocation_kind === 'SPECIALTY' && allocation.department_id
          ? departmentById.get(allocation.department_id)?.name ?? 'Neznámá odbornost v rozpisu'
          : 'Bez odbornosti v rozpisu';
        metric.surgeonSpecialties.set(specialty, (metric.surgeonSpecialties.get(specialty) ?? 0) + 1);
      } else if (notification.notification_type === 'notify_late_anesthesiologist') {
        metric.lateAnesthesiologist += 1;
      } else if (notification.notification_type === 'notify_patient_not_ready') {
        metric.patientNotReady += 1;
      }
    }

    return result;
  }, [calculationHistory, calculationNotifications, calendarSelectionActive, periodLabel, rooms, selectedDayStartMs, specialtyAllocations, specialtyDepartments, getAppLanguage()]);

  // ── Per-room cost analýza ────────────────────────────────────────────
  const roomFinance = useMemo(() => {
    return rooms.map(r => {
      const rate = getRate(r);
      const hours = roomBusyHours.get(r.id) ?? 0;
      const cost = rate !== null && rate >= 0 ? rate * hours : null;
      // Vytížení se poměřuje proti pracovní době sálu, ne proti kalendáři.
      const capacityHours = roomCapacityHours(r, calculationPeriod, calculationAnchorDate);
      const utilizationPct = capacityHours > 0
        ? Math.min(100, ((roomScheduledBusyHours.get(r.id) ?? 0) / capacityHours) * 100)
        : 0;
      const operational = roomOperationalMetrics.get(r.id);
      const downtimeMinutes = operational?.downtimeMinutes ?? 0;
      const delayedStartMinutes = operational?.delayedStartMinutes ?? 0;
      return {
        id: r.id,
        name: r.name,
        department: r.department,
        rate,
        hours,
        capacityHours,
        cost,
        utilizationPct,
        opsCount: calculationHistory.filter(row =>
          row.operating_room_id === r.id
          && row.event_type === 'operation_start'
          && (roomCapacityHours(r, 'den', new Date(row.timestamp)) === 0 || isInsideRoomWorkingHours(r, new Date(row.timestamp)))
        ).length,
        configured: rate !== null && rate >= 0,
        downtimeMinutes,
        downtimeIntervals: operational?.downtimeIntervals ?? 0,
        downtimeCost: rate !== null && rate >= 0 ? (downtimeMinutes / 60) * rate : null,
        delayedStartMinutes,
        delayedStartDays: operational?.delayedStartDays ?? 0,
        scheduledDaysWithOperation: operational?.scheduledDaysWithOperation ?? 0,
        lateSurgeon: operational?.lateSurgeon ?? 0,
        lateAnesthesiologist: operational?.lateAnesthesiologist ?? 0,
        patientNotReady: operational?.patientNotReady ?? 0,
        surgeonSpecialties: Array.from(operational?.surgeonSpecialties.entries() ?? [])
          .map(([name, count]) => ({ name, count }))
          .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, getAppLocale())),
      };
    });
  }, [rooms, getRate, roomBusyHours, roomScheduledBusyHours, calculationPeriod, calculationAnchorDate, calculationHistory, roomOperationalMetrics, getAppLanguage()]);

  const workingOpsCount = useMemo(
    () => roomFinance.reduce((sum, room) => sum + room.opsCount, 0),
    [roomFinance, getAppLanguage()],
  );
  const workingAvgUtilization = useMemo(
    () => {
      const knownCapacity = roomFinance.filter(room => room.capacityHours > 0);
      return knownCapacity.length > 0 ? knownCapacity.reduce((sum, room) => sum + room.utilizationPct, 0) / knownCapacity.length : 0;
    },
    [roomFinance, getAppLanguage()],
  );

  /** Intenzita dnů v kalendáři = skutečný náklad uvnitř pracovní doby. */
  const financeCalendarHeat = useMemo(() => {
    const source = calendarHistory ?? history;
    const roomById = new Map(allRooms.map(room => [room.id, room]));
    const costsByDay = new Map<string, number>();

    for (const row of source) {
      if (row.event_type !== 'step_change' || isIdlePhaseName(row.step_name)) continue;
      const seconds = Number(row.duration_seconds ?? 0);
      if (!Number.isFinite(seconds) || seconds <= 0) continue;
      const room = roomById.get(row.operating_room_id);
      if (!room) continue;
      const rate = getRate(room);
      if (rate === null || rate < 0) continue;

      const end = new Date(row.timestamp);
      const start = new Date(end.getTime() - seconds * 1_000);
      for (const overlap of roomWorkingOverlapByDay(room, start, end, true)) {
        const cost = (overlap.seconds / 3600) * rate;
        costsByDay.set(overlap.date, (costsByDay.get(overlap.date) ?? 0) + cost);
      }
    }

    const maximum = Math.max(0, ...costsByDay.values());
    if (maximum <= 0) return {};
    return Object.fromEntries(
      Array.from(costsByDay.entries()).map(([date, cost]) => [date, cost / maximum]),
    );
  }, [calendarHistory, getRate, history, allRooms, getAppLanguage()]);

  // ── Souhrnné metriky ─────────────────────────────────────────────────
  const summary = useMemo(() => {
    const configured = roomFinance.filter(r => r.configured);
    const totalCost = configured.reduce((s, r) => s + (r.cost ?? 0), 0);
    const totalHours = configured.reduce((s, r) => s + r.hours, 0);
    const totalConfiguredOps = configured.reduce((s, r) => s + r.opsCount, 0);
    const avgRate = configured.length > 0
      ? configured.reduce((s, r) => s + (r.rate ?? 0), 0) / configured.length
      : 0;
    const costPerOperation = totalConfiguredOps > 0 ? totalCost / totalConfiguredOps : 0;
    const costPerHour = totalHours > 0 ? totalCost / totalHours : 0;
    const unconfiguredCount = roomFinance.length - configured.length;
    return {
      totalCost,
      totalHours,
      avgRate,
      costPerOperation,
      costPerHour,
      configuredCount: configured.length,
      unconfiguredCount,
    };
  }, [roomFinance, getAppLanguage()]);

  // ── Edit handlers ────────────────────────────────────��───────────────
  const startEdit = (room: OperatingRoom) => {
    setEditingRoomId(room.id);
    const rate = getRate(room);
    setEditingValue(rate !== null && rate !== undefined ? String(rate) : '');
  };
  const cancelEdit = () => {
    setEditingRoomId(null);
    setEditingValue('');
  };
  const saveEdit = async (roomId: string) => {
    const trimmed = editingValue.trim();
    let parsed: number | null;
    if (trimmed === '') {
      parsed = null;
    } else {
      const n = Number(trimmed.replace(',', '.'));
      if (!Number.isFinite(n) || n < 0) {
        toast.error(tr('Zadejte platnou nezápornou hodnotu nebo nechte pole prázdné pro zrušení sazby.'));
        return;
      }
      parsed = Math.round(n * 100) / 100;
    }
    setSavingRoomId(roomId);
    try {
      const ok = await updateRoomHourlyOperatingCost(roomId, parsed);
      if (!ok) {
        toast.error(tr('Uložení selhalo. Zkuste to prosím znovu.'));
        return;
      }
      // Optimisticky aktualizujeme lokální mapu — sazba je nyní uložena v DB
      setHourlyCostOverride(prev => ({ ...prev, [roomId]: parsed }));
      setEditingRoomId(null);
      setEditingValue('');
      toast.success(tr(parsed === null ? 'Sazba zrušena' : 'Sazba uložena'));
    } finally {
      setSavingRoomId(null);
    }
  };

  // ── Daily cost time series (pouze pro daily granularitu pokud period >= týden) ──
  const dailySeries = useMemo(() => {
    if (calculationPeriod === 'den') return [];
    const days = calculationPeriod === 'týden' ? 7 : calculationPeriod === 'měsíc' ? 30 : 30;
    const now = new Date();
    const buckets: Array<{ date: string; label: string; hours: number; cost: number }> = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(now);
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      buckets.push({
        date: localDateKey(d),
        label: d.toLocaleDateString(getAppLocale(), { day: 'numeric', month: 'numeric' }),
        hours: 0,
        cost: 0,
      });
    }
    const bucketMap = new Map(buckets.map((b, idx) => [b.date, idx]));
    const ratesByRoom = new Map<string, number | null>();
    const roomById = new Map(rooms.map(room => [room.id, room]));
    rooms.forEach(r => ratesByRoom.set(r.id, getRate(r)));

    for (const row of calculationHistory) {
      if (!row.operating_room_id) continue;
      // Stejné pravidlo jako u součtu hodin — jen přechody fází a bez
      // klidového stavu „Sál připraven".
      if (row.event_type !== 'step_change') continue;
      if (isIdlePhaseName(row.step_name)) continue;
      const seconds = Number(row.duration_seconds ?? 0);
      if (!Number.isFinite(seconds) || seconds <= 0) continue;
      const room = roomById.get(row.operating_room_id);
      if (!room) continue;
      const end = new Date(row.timestamp);
      const start = new Date(end.getTime() - seconds * 1_000);
      const rate = ratesByRoom.get(row.operating_room_id) ?? null;
      for (const overlap of roomWorkingOverlapByDay(room, start, end, true)) {
        const idx = bucketMap.get(overlap.date);
        if (idx === undefined) continue;
        const hours = overlap.seconds / 3600;
        buckets[idx].hours += hours;
        if (rate !== null && rate >= 0) buckets[idx].cost += hours * rate;
      }
    }
    return buckets;
  }, [calculationHistory, calculationPeriod, rooms, getRate, getAppLanguage()]);

  // ── Cost breakdown by department ─────────────────────────────────────
  const departmentBreakdown = useMemo(() => {
    const map = new Map<string, { cost: number; hours: number; ops: number }>();
    roomFinance.forEach(rf => {
      if (!rf.configured || rf.cost === null) return;
      const prev = map.get(rf.department) ?? { cost: 0, hours: 0, ops: 0 };
      prev.cost += rf.cost;
      prev.hours += rf.hours;
      prev.ops += rf.opsCount;
      map.set(rf.department, prev);
    });
    return Array.from(map.entries())
      .map(([name, data]) => ({
        label: name,
        value: data.cost,
        hours: data.hours,
        ops: data.ops,
      }))
      .sort((a, b) => b.value - a.value);
  }, [roomFinance, getAppLanguage()]);

  // ── Všechny sály seřazené podle nákladů ─────────────────────────────
  const allRoomsByCost = useMemo(
    () => [...roomFinance].sort((a, b) => {
      if (a.configured !== b.configured) return a.configured ? -1 : 1;
      return (b.cost ?? 0) - (a.cost ?? 0);
    }),
    [roomFinance, getAppLanguage()],
  );
  const topCostly = useMemo(
    () => allRoomsByCost.filter(r => r.configured).slice(0, 5),
    [allRoomsByCost, getAppLanguage()],
  );

  // Barvy oddělení podle pořadí
  const deptPalette = [C.accent, C.purple, C.green, C.orange, C.pink, C.yellow, C.red, C.blue];

  /* Hero panel ve stejném jazyce jako záložka Přehled: velký prstenec vlevo,
     pod ním malé prstence s rozpadem a vpravo panel doporučení. Všechna čísla
     vycházejí ze stejných výpočtů jako zbytek záložky. */
  const costCoverage = rooms.length > 0
    ? Math.round((summary.configuredCount / rooms.length) * 100)
    : 0;

  /** Malé prstence — podíl nákladů pěti nejdražších sálů na celku. */
  /**
   * Náklady rozpadlé na jednotlivé fáze cyklu pro každý sál.
   * Hodiny fáze × hodinová sazba sálu; klidový stav se nezapočítává.
   */
  const allRoomPhaseCosts = useMemo(() => {
    const byRoom = new Map<string, Map<string, number>>();
    const roomById = new Map(rooms.map(room => [room.id, room]));

    for (const row of calculationHistory) {
      if (!row.operating_room_id) continue;
      if (row.event_type !== 'step_change') continue;
      if (isIdlePhaseName(row.step_name)) continue;
      const seconds = Number(row.duration_seconds ?? 0);
      if (!Number.isFinite(seconds) || seconds <= 0) continue;
      const sourceRoom = roomById.get(row.operating_room_id);
      if (!sourceRoom) continue;
      const end = new Date(row.timestamp);
      const start = new Date(end.getTime() - seconds * 1_000);
      const workingSeconds = roomWorkingOverlapSeconds(sourceRoom, start, end, true);
      if (workingSeconds <= 0) continue;

      const phase = (row.step_name ?? '').trim() || 'Neurčeno';
      const phases = byRoom.get(row.operating_room_id) ?? new Map<string, number>();
      phases.set(phase, (phases.get(phase) ?? 0) + workingSeconds / 3600);
      byRoom.set(row.operating_room_id, phases);
    }

    return roomFinance
      .filter(r => r.configured && (r.cost ?? 0) > 0)
      .sort((a, b) => (b.cost ?? 0) - (a.cost ?? 0))
      .map(room => {
        const rate = room.rate ?? 0;
        const phases = Array.from(byRoom.get(room.id)?.entries() ?? [])
          .map(([name, hours]) => ({ name, hours, cost: hours * rate }))
          .filter(p => p.cost > 0)
          .sort((a, b) => b.cost - a.cost);

        return {
          id: room.id,
          name: room.name,
          cost: room.cost ?? 0,
          share: summary.totalCost > 0 ? Math.round(((room.cost ?? 0) / summary.totalCost) * 100) : 0,
          phases,
        };
      });
  }, [calculationHistory, roomFinance, rooms, summary.totalCost, getAppLanguage()]);

  const roomPhaseCosts = useMemo(() => allRoomPhaseCosts.slice(0, 5), [allRoomPhaseCosts, getAppLanguage()]);

  /**
   * Barva fáze se bere z nastavení workflow statusů, aby graf odpovídal
   * barvám, které vidí personál na sále. Porovnání názvů ignoruje diakritiku
   * i velikost písmen a snese dvojité mezery (např. „Ukončení  výkonu").
   * Když status není nastavený, sáhne se do záložní palety.
   */
  const phaseColors = useMemo(() => {
    const normalize = (value: string) =>
      value
        .toLowerCase()
        .normalize('NFD')
        .replace(new RegExp('[\\u0300-\\u036f]', 'g'), '')
        .replace(/\s+/g, ' ')
        .trim();

    const configured = new Map<string, string>();
    for (const status of workflowStatuses ?? []) {
      const color = status.accent_color || status.color;
      if (!color) continue;
      for (const label of [status.name, status.title]) {
        if (label) configured.set(normalize(label), color);
      }
    }

    const fallback = [C.accent, C.green, C.orange, C.purple, C.cyan, C.pink, C.yellow, C.blue];
    const names = Array.from(
      new Set(allRoomPhaseCosts.flatMap(room => room.phases.map(p => p.name))),
    );

    const map = new Map<string, string>();
    let fallbackIndex = 0;
    for (const name of names) {
      const fromSettings = configured.get(normalize(name));
      map.set(name, fromSettings ?? fallback[fallbackIndex++ % fallback.length]);
    }
    return map;
  }, [allRoomPhaseCosts, workflowStatuses, getAppLanguage()]);

  const selectedCostRoom = useMemo(() => {
    if (!selectedCostRoomId) return null;
    const finance = roomFinance.find(room => room.id === selectedCostRoomId);
    if (!finance) return null;
    const phaseDetail = allRoomPhaseCosts.find(room => room.id === selectedCostRoomId);
    return {
      ...finance,
      share: summary.totalCost > 0 ? Math.round(((finance.cost ?? 0) / summary.totalCost) * 100) : 0,
      phases: phaseDetail?.phases ?? [],
    };
  }, [selectedCostRoomId, roomFinance, allRoomPhaseCosts, summary.totalCost, getAppLanguage()]);
  const selectedPhaseTotal = useMemo(
    () => selectedCostRoom?.phases.reduce((sum, phase) => sum + phase.cost, 0) ?? 0,
    [selectedCostRoom, getAppLanguage()],
  );

  /** Čtyři nejdražší sály do horní řady karet — jako nabídka na předloze. */
  const featuredRooms = useMemo(
    () =>
      roomFinance
        .filter(r => r.configured)
        .sort((a, b) => (b.cost ?? 0) - (a.cost ?? 0))
        .slice(0, 4),
    [roomFinance, getAppLanguage()],
  );
  const roomCostLabel = `Náklady za ${calculationPeriod}`;

  const configuredRates = roomFinance
    .filter(room => room.configured && room.rate !== null)
    .sort((a, b) => (b.rate ?? 0) - (a.rate ?? 0));
  const highestRateRoom = configuredRates[0] ?? null;
  const lowestRateRoom = configuredRates[configuredRates.length - 1] ?? null;
  const medianRate = configuredRates.length > 0
    ? configuredRates.length % 2 === 1
      ? configuredRates[Math.floor(configuredRates.length / 2)].rate ?? 0
      : ((configuredRates[configuredRates.length / 2 - 1].rate ?? 0) + (configuredRates[configuredRates.length / 2].rate ?? 0)) / 2
    : 0;
  const rateSpread = highestRateRoom && lowestRateRoom
    ? Math.max(0, (highestRateRoom.rate ?? 0) - (lowestRateRoom.rate ?? 0))
    : 0;

  const hourlyRatesPanel = (
    <Card>
      <div className="flex items-center gap-2">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md" style={{ color: C.cyan, background: C.ghost, border: `1px solid ${C.border}` }}>
          <DollarSign className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <h3 className="stats-card-title truncate text-[15px] font-semibold tracking-tight" style={{ color: C.textHi }}>{tr("Hodinové sazby operačních sálů")}</h3>
          <p className="mt-0.5 text-[10px]" style={{ color: C.muted }}>{tr(historyLoading ? 'Načítám historii statusů…' : 'Kliknutím na hodnotu sazbu upravíte')}</p>
        </div>
        <span className="ml-auto rounded-md px-2.5 py-1 text-[10px] font-medium tabular-nums" style={{ color: C.text, background: C.ghost, border: `1px solid ${C.border}` }}>{tr(summary.configuredCount)}/{tr(rooms.length)}</span>
      </div>
      <div className="my-4 h-px" style={{ background: C.border }} />
      <div className="grid gap-2.5 [grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr))]">
        {tr(roomFinance.map((rf, index) => {
          const room = rooms.find(r => r.id === rf.id);
          if (!room) return null;
          const isEditing = editingRoomId === rf.id;
          const isSaving = savingRoomId === rf.id;

          return (
            <div key={rf.id} className="group relative min-h-[126px] overflow-hidden rounded-lg p-3 transition-colors hover:bg-white/[0.035]" style={{ background: isEditing ? `${C.cyan}0c` : C.surface2, border: `1px solid ${isEditing ? `${C.cyan}65` : C.border}` }}>
              <div className="flex items-start gap-2.5">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-[8px] font-mono" style={{ color: rf.configured ? C.cyan : C.yellow, background: rf.configured ? `${C.cyan}12` : `${C.yellow}12`, border: `1px solid ${rf.configured ? `${C.cyan}28` : `${C.yellow}28`}` }}>{tr(String(index + 1).padStart(2, '0'))}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11px] font-semibold" style={{ color: C.textHi }} title={tr(rf.name)}>{tr(rf.name)}</p>
                  <p className="mt-0.5 truncate text-[9px]" style={{ color: C.muted }}>{tr(rf.department || 'Bez přiřazeného oddělení')}</p>
                </div>
              </div>
              <div className="mt-3 flex min-h-10 items-center justify-between gap-2 border-t pt-2.5" style={{ borderColor: C.border }}>
                <span className="text-[8px] font-semibold uppercase tracking-[0.12em]" style={{ color: C.faint }}>{tr("Sazba")}</span>
              {tr(isEditing ? (
                <span className="ml-auto flex shrink-0 items-center gap-1.5">
                  <input
                    type="number"
                    inputMode="decimal"
                    autoFocus
                    value={editingValue}
                    onChange={e => setEditingValue(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') saveEdit(rf.id);
                      if (e.key === 'Escape') cancelEdit();
                    }}
                    className="w-[96px] rounded-md px-2 py-1 text-right text-[20px] font-semibold leading-none tabular-nums tracking-tight"
                    style={{ background: 'var(--stats-ghost)', color: C.text, border: `1px solid ${C.cyan}`, outline: 'none' }}
                    placeholder={tr("0")}
                    min={0}
                    step={1}
                    disabled={isSaving}
                  />
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => saveEdit(rf.id)}
                    aria-label={tr("Uložit sazbu")}
                    className="flex h-8 w-8 items-center justify-center rounded-md transition-colors hover:bg-emerald-400/10 disabled:opacity-50"
                    style={{ background: `${C.green}0d`, color: C.green, border: `1px solid ${C.green}35` }}
                    title={tr("Uložit")}
                  >
                    {tr(isSaving ? <Hourglass size={15} /> : <Check size={16} strokeWidth={2.4} />)}
                  </button>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={cancelEdit}
                    aria-label={tr("Zrušit úpravu sazby")}
                    className="flex h-8 w-8 items-center justify-center rounded-md transition-colors hover:bg-red-400/10 disabled:opacity-50"
                    style={{ background: `${C.red}0d`, color: C.red, border: `1px solid ${C.red}30` }}
                    title={tr("Zrušit")}
                  >
                    <X size={16} strokeWidth={2.2} />
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => startEdit(room)}
                  title={tr("Upravit sazbu")}
                  aria-label={t("Upravit sazbu sálu {0}", tr(rf.name))}
                  className="group/edit flex shrink-0 items-center gap-2 rounded-md px-2.5 py-1.5 tabular-nums transition-colors hover:bg-white/5"
                  style={{
                    background: 'var(--stats-surface)',
                    border: `1px solid ${rf.configured ? `${C.cyan}2b` : C.border}`,
                    color: rf.configured ? C.text : C.faint,
                  }}
                >
                  {tr(rf.configured ? (
                    <>
                      <span className="text-[22px] font-semibold leading-none tracking-tight" style={{ color: C.textHi }}>{tr(Math.round(rf.rate ?? 0).toLocaleString(getAppLocale()))}</span>
                      <span className="text-[10px] font-medium" style={{ color: C.muted }}>{tr("Kč/h")}</span>
                    </>
                  ) : (
                    <span className="text-[13px] font-medium" style={{ color: C.yellow }}>{tr("Nenastaveno")}</span>
                  ))}
                  <Pencil className="h-3.5 w-3.5 shrink-0" style={{ color: C.cyan }} strokeWidth={2.1} />
                </button>
              ))}
              </div>
            </div>
          );
        }))}
      </div>
      <div className="mt-4 flex items-center justify-between border-t px-1 pt-3.5" style={{ borderColor: C.border }}>
        <span className="text-[10px] font-semibold uppercase tracking-[0.12em]" style={{ color: C.faint }}>{tr("Průměrná sazba")}</span>
        <span className="text-[12px] font-semibold tabular-nums" style={{ color: C.textHi }}>{tr(fmtCZKShort(summary.avgRate))}{tr(" Kč/h")}</span>
      </div>
    </Card>
  );

  const reportMoney = (amount: number | null) => amount === null ? 'Sazba chybí' : `${formatNumber(amount, 0)} Kč`;
  const reportHours = (hours: number) => `${formatNumber(hours, 1)} h`;
  const reportScope = calendarSelectionActive
    ? `Kalendářní den ${calendarDay.toLocaleDateString(getAppLocale(), { day: 'numeric', month: 'long', year: 'numeric' })}, od 00:00 do 24:00. Filtr vybírá události podle času záznamu; délky fází se omezují na pracovní dobu sálu, nikoli na hranici kalendářního dne.`
    : `Vybrané období: ${periodLabel}. Výpočty používají načtenou historii tohoto období a nastavenou pracovní dobu sálů.`;
  const financeReportReady = financeLoadReady && !financeLoadError && !delayDataLoading && !delayDataReportError && (
    calendarSelectionActive
      ? !selectedDayLoading && selectedDayReportKey === localDateKey(calendarDay)
      : !historyLoading && !historyReportError
  );

  const financeModel: Omit<FinanceModel, 'phaseColumns'> = {
    rooms: allRoomsByCost, roomPhases: allRoomPhaseCosts, departments: departmentBreakdown, days: dailySeries, summary,
    operations: workingOpsCount, utilization: roomFinance.some(room => room.capacityHours > 0) ? workingAvgUtilization : null,
    yearly: calculationPeriod === 'rok', scopeNote: STATISTICS_ROOM_SCOPE_NOTE,
  };
  // Hlavička ukazuje vybraný den a počty sekcí; bez úplných dat jen den.
  const headerCounts = financeLoadReady && !financeLoadError
    ? { rooms: allRoomsByCost.length, phases: phaseColors.size, losses: allRoomsByCost.length, departments: departmentBreakdown.length, days: dailySeries.length } : null;
  const onHeader = dashboard?.onHeader;
  useEffect(() => {
    // Sazby jsou nastavení: den i počty ostatních sekcí zůstávají, jak byly.
    if (view === 'rates') return;
    onHeader?.({ day: calendarSelectionActive ? calendarDay : null, counts: headerCounts });
  }, [onHeader, calendarSelectionActive, calendarDay, JSON.stringify(headerCounts), view]);
  useEffect(() => () => onHeader?.({ day: null, counts: null }), [onHeader]);

  useStatisticsReport(view === 'rates' ? 'sazby' : 'finance', view === 'rates' ? {
    periodLabel: 'Aktuální nastavení',
    context: [
      'Aktuální hodinové sazby všech evidovaných operačních sálů. Výběr období nemění sazby a nepředstavuje historický přehled jejich změn.',
      `${summary.unconfiguredCount} sálů nemá nastavenou sazbu a není zahrnuto do finančních výpočtů.`,
      savingRoomId ? 'Probíhá ukládání změny sazby; report zachycuje právě zobrazené hodnoty.' : '',
      editingRoomId ? 'Rozepsaná neuložená hodnota v editoru není zahrnuta.' : '',
    ].filter(Boolean).join(' '),
    metrics: [
      { label: 'Průměrná sazba', value: `${formatNumber(summary.avgRate, 0)} Kč/h`, detail: 'Napříč sály s nastavenou sazbou' },
      { label: 'Nastavené sály', value: `${summary.configuredCount} / ${rooms.length}` },
      { label: 'Bez sazby', value: summary.unconfiguredCount },
      { label: 'Pokrytí sazeb', value: `${costCoverage} %` },
      { label: 'Nejvyšší sazba', value: highestRateRoom ? `${formatNumber(highestRateRoom.rate ?? 0, 0)} Kč/h` : '—', detail: highestRateRoom?.name },
      { label: 'Medián sazby', value: `${formatNumber(medianRate, 0)} Kč/h` },
      { label: 'Nejnižší sazba', value: lowestRateRoom ? `${formatNumber(lowestRateRoom.rate ?? 0, 0)} Kč/h` : '—', detail: lowestRateRoom?.name },
      { label: 'Rozpětí sazeb', value: `${formatNumber(rateSpread, 0)} Kč/h` },
    ],
    sections: [
      {
        title: 'Hodinové sazby všech operačních sálů',
        description: 'Platná sazba je nezáporná hodnota včetně nuly. Sál bez sazby zůstává v přehledu a do výpočtu nákladů se nezahrnuje.',
        columns: [{ label: 'Sál' }, { label: 'Oddělení' }, { label: 'Hodinová sazba', align: 'right' }, { label: 'Stav konfigurace' }],
        rows: roomFinance.map(room => [
          room.name,
          room.department || 'Bez přiřazeného oddělení',
          room.configured ? `${formatNumber(room.rate ?? 0, 0)} Kč/h` : 'Nenastaveno',
          room.configured ? 'Zahrnuto do výpočtů' : 'Vyžaduje doplnění',
        ]),
        emptyMessage: 'Žádné operační sály k zobrazení.',
      },
    ],
  } : !financeReportReady ? null : {
    periodLabel: calendarSelectionActive ? reportScope : undefined,
    context: [
      reportScope,
      STATISTICS_ROOM_SCOPE_NOTE,
      'Náklady vycházejí z naměřeného času provozních fází a aktuální hodinové sazby. Při známé kapacitě se čas omezuje na pracovní dobu; pro dny bez současné kapacity zůstává zachován skutečně naměřený čas. Klidový stav Sál připraven se nezapočítává.',
      `${summary.unconfiguredCount} sálů bez sazby není zahrnuto do součtů nákladů a provozních hodin s nastavenou sazbou.`,
      !providedHistory && !calendarSelectionActive ? 'Samostatné načtení historie v této záložce je omezeno na 5 000 záznamů.' : '',
    ].filter(Boolean).join(' '),
    metrics: [
      { label: 'Celkové náklady provozu', value: reportMoney(summary.totalCost) },
      { label: 'Provozní hodiny', value: reportHours(summary.totalHours), detail: 'Sály s nastavenou sazbou' },
      { label: 'Výkony v pracovní době', value: workingOpsCount, detail: 'Všechny evidované sály' },
      { label: 'Průměrné využití', value: roomFinance.some(room => room.capacityHours > 0) ? `${formatNumber(workingAvgUtilization, 0)} %` : '—' },
      { label: 'Náklad na hodinu', value: `${formatNumber(summary.costPerHour, 0)} Kč/h` },
      { label: 'Náklad na výkon', value: reportMoney(summary.costPerOperation), detail: 'Sály s nastavenou sazbou' },
      { label: 'Průměrná sazba', value: `${formatNumber(summary.avgRate, 0)} Kč/h` },
      { label: 'Pokrytí sazeb', value: `${summary.configuredCount} / ${rooms.length}`, detail: `${costCoverage} % sálů` },
    ],
    sections: [
      {
        view: 'rooms',
        title: 'Náklady všech operačních sálů',
        description: 'Seřazeno podle nákladů. U sálů bez sazby nelze náklady vyčíslit; nulová sazba je platná. Částky jsou zaokrouhlené na celé koruny.',
        chart: { kind: 'bars', unit: 'Kč', points: allRoomsByCost.map(room => ({ label: room.name, value: room.cost })) },
        columns: [{ label: 'Sál' }, { label: 'Oddělení' }, { label: 'Sazba', align: 'right' }, { label: 'Provoz', align: 'right' }, { label: 'Náklady', align: 'right' }],
        rows: allRoomsByCost.map(room => [
          room.name,
          room.department || 'Bez přiřazeného oddělení',
          room.configured ? `${formatNumber(room.rate ?? 0, 0)} Kč/h` : 'Nenastaveno',
          reportHours(room.hours),
          reportMoney(room.cost),
        ]),
        emptyMessage: 'Žádné operační sály k zobrazení.',
      },
      {
        view: 'rooms',
        title: 'Kapacita a výkonnost sálů',
        description: 'Kapacita odpovídá nastavené pracovní době po odečtení přestávek. Využití se poměřuje s touto kapacitou, nikoli s kalendářním časem.',
        columns: [{ label: 'Sál' }, { label: 'Provoz', align: 'right' }, { label: 'Kapacita', align: 'right' }, { label: 'Využití', align: 'right' }, { label: 'Výkony', align: 'right' }],
        rows: allRoomsByCost.map(room => [room.name, reportHours(room.hours), room.capacityHours > 0 ? reportHours(room.capacityHours) : '—', room.capacityHours > 0 ? `${formatNumber(room.utilizationPct, 0)} %` : '—', room.opsCount]),
        emptyMessage: 'Žádné operační sály k zobrazení.',
      },
      {
        view: 'losses',
        title: 'Prostoje mezi operacemi',
        description: 'Interval od konce operace k dalšímu začátku ve stejném kalendářním dni, omezený na pracovní dobu sálu. Náklad odpovídá délce prostoje krát hodinová sazba.',
        chart: { kind: 'bars', unit: 'min', description: 'Délka prostojů podle sálů', points: allRoomsByCost.map(room => ({ label: room.name, value: room.capacityHours > 0 ? room.downtimeMinutes : null })) },
        columns: [{ label: 'Sál' }, { label: 'Prostoj', align: 'right' }, { label: 'Intervalů', align: 'right' }, { label: 'Náklad prostoje', align: 'right' }],
        rows: allRoomsByCost.map(room => [room.name, formatDuration(room.downtimeMinutes), room.downtimeIntervals, reportMoney(room.downtimeCost)]),
        emptyMessage: 'Žádné operační sály k zobrazení.',
      },
      {
        view: 'losses',
        title: 'Pozdní začátek programu',
        description: [
          tr(FINANCE_DELAY_COST_NOTE),
          tr(`Vyhodnocuje se první operace dne s ranním rozpisem odbornosti a známým začátkem pracovní doby. Zpoždění začíná až po toleranci ${LATEST_PROGRAM_START_GRACE_MINUTES} minut. Neúplný první den období se neporovnává; Bez rozpisu znamená, že není dostupný vyhodnotitelný den.`),
        ].join(' '),
        columns: [{ label: 'Sál' }, { label: 'Zpoždění', align: 'right' }, { label: 'Pozdní / vyhodnocené dny', align: 'right' }],
        rows: allRoomsByCost.map(room => [
          room.name,
          room.scheduledDaysWithOperation > 0 ? formatDuration(room.delayedStartMinutes) : 'Bez rozpisu',
          room.scheduledDaysWithOperation > 0 ? `${room.delayedStartDays} / ${room.scheduledDaysWithOperation}` : 'Nelze porovnat s plánem',
        ]),
        emptyMessage: 'Žádné operační sály k zobrazení.',
      },
      {
        view: 'losses',
        title: 'Hlášení provozních příčin',
        description: 'Počty skutečně odeslaných hlášení v pracovní době sálů. Hlášení neobsahují dobu trvání, proto se nepřevádějí na minuty ani náklady.',
        columns: [{ label: 'Sál' }, { label: 'Pozdní operatér', align: 'right' }, { label: 'Pozdní anesteziolog', align: 'right' }, { label: 'Nepřipravený pacient', align: 'right' }],
        rows: allRoomsByCost.map(room => [room.name, room.lateSurgeon, room.lateAnesthesiologist, room.patientNotReady]),
        emptyMessage: 'Žádné operační sály k zobrazení.',
      },
      {
        view: 'losses',
        title: 'Pozdní operatér podle odbornosti v rozpisu',
        description: 'Odbornost je převzatá z dopoledního nebo odpoledního rozpisu sálu v okamžiku hlášení; chybějící přiřazení zůstává výslovně uvedené.',
        columns: [{ label: 'Sál' }, { label: 'Odbornost' }, { label: 'Hlášení', align: 'right' }],
        rows: allRoomsByCost.flatMap(room => room.surgeonSpecialties.map(specialty => [room.name, specialty.name, specialty.count])),
        emptyMessage: 'Bez hlášení pozdního operatéra.',
      },
      {
        view: 'departments',
        title: 'Náklady podle oddělení',
        description: 'Součty sálů s nastavenou sazbou, bez omezení na největší oddělení.',
        chart: { kind: 'bars', unit: 'Kč', points: departmentBreakdown.map(department => ({ label: department.label || 'Bez přiřazeného oddělení', value: department.value })) },
        columns: [{ label: 'Oddělení' }, { label: 'Provoz', align: 'right' }, { label: 'Výkony', align: 'right' }, { label: 'Náklady', align: 'right' }, { label: 'Podíl', align: 'right' }],
        rows: departmentBreakdown.map(department => [
          department.label || 'Bez přiřazeného oddělení',
          reportHours(department.hours),
          department.ops,
          reportMoney(department.value),
          `${formatNumber(summary.totalCost > 0 ? (department.value / summary.totalCost) * 100 : 0, 1)} %`,
        ]),
        emptyMessage: 'Žádná oddělení s nastavenými sazbami.',
      },
      {
        view: 'phases',
        title: 'Náklady jednotlivých fází podle sálů',
        description: 'Úplný rozpad všech sálů a fází s kladným vypočteným nákladem. Fáze s nulovým nákladem ani sály bez sazby nejsou v tomto rozpadu zahrnuty.',
        columns: [{ label: 'Sál' }, { label: 'Fáze' }, { label: 'Provoz', align: 'right' }, { label: 'Náklady', align: 'right' }, { label: 'Podíl nákladů sálu', align: 'right' }],
        rows: allRoomPhaseCosts.flatMap(room => room.phases.map(phase => [
          room.name,
          phase.name,
          reportHours(phase.hours),
          reportMoney(phase.cost),
          `${formatNumber(room.cost > 0 ? (phase.cost / room.cost) * 100 : 0, 1)} %`,
        ])),
        emptyMessage: 'Pro vybraný rozsah nejsou dostupné fáze s kladným vypočteným nákladem.',
      },
      ...(dailySeries.length > 0 || dashboard?.section === 'days' ? [{
        view: 'days',
        title: 'Denní vývoj nákladů',
        description: calculationPeriod === 'rok'
          ? 'Stejně jako graf na obrazovce obsahuje denní řada posledních 30 kalendářních dnů i při výběru roku; nejde o celý roční rozpad. Hodiny zahrnují i sály bez sazby, náklady pouze sály s nastavenou sazbou.'
          : 'Stejná denní řada jako graf na obrazovce. Hodiny zahrnují i sály bez sazby, náklady pouze sály s nastavenou sazbou.',
        chart: { kind: 'line' as const, unit: 'Kč' as const, points: dailySeries.map(day => ({ label: day.label, value: day.cost })) },
        columns: [{ label: 'Datum' }, { label: 'Provoz', align: 'right' as const }, { label: 'Náklady', align: 'right' as const }],
        rows: dailySeries.map(day => [new Date(`${day.date}T12:00:00`).toLocaleDateString(getAppLocale()), reportHours(day.hours), reportMoney(day.cost)]),
      }] : []),
    ],
  }, view === 'rates' ? undefined : dashboard?.section);

  if (view === 'rates' && dashboard) return <FinanceRates
    rooms={roomFinance.map(room => ({ id: room.id, name: room.name, department: room.department, rate: room.rate }))}
    average={summary.avgRate} median={medianRate} editingId={editingRoomId} editingValue={editingValue} savingId={savingRoomId}
    onEdit={id => { const room = rooms.find(item => item.id === id); if (room) startEdit(room); }}
    onValue={setEditingValue} onSave={saveEdit} onCancel={cancelEdit} />;

  if (view === 'rates') {
    return (
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[280px_minmax(0,1fr)]">
          <div className="flex flex-col gap-4 xl:order-2">
            <Card className={STATS_CARD_CLASS}>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-[10px] font-medium" style={{ color: C.muted }}>{tr("Sazby")}</p>
                  <h2 className="stats-card-title mt-1 text-[16px] font-semibold tracking-tight" style={{ color: C.textHi }}>{tr("Hodinové sazby operačních sálů")}</h2>
                  <p className="mt-1 text-[11px]" style={{ color: C.muted }}>{tr("Hodnoty používané ve všech finančních výpočtech aplikace")}</p>
                </div>
                <span className="inline-flex items-center gap-2 rounded-md px-3 py-2 text-[11px] font-medium tabular-nums" style={{ color: C.text, background: C.ghost, border: `1px solid ${C.border}` }}>
                  <DollarSign className="h-3.5 w-3.5" style={{ color: C.cyan }} />
                  {tr(fmtCZKShort(summary.avgRate))}{tr(" Kč/h průměr")}</span>
              </div>

              <div className="stats-kpi-strip mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
                <KPIBlock label={tr("Průměrná sazba")} value={`${fmtCZKShort(summary.avgRate)} Kč/h`} sublabel="napříč nastavenými sály" icon={DollarSign} color={C.cyan} />
                <KPIBlock label={tr("Nastavené sály")} value={`${summary.configuredCount}/${rooms.length}`} sublabel="zahrnuté do výpočtů" icon={Check} color={C.green} />
                <KPIBlock label={tr("Bez sazby")} value={String(summary.unconfiguredCount)} sublabel="vyžadují doplnění" icon={AlertTriangle} color={summary.unconfiguredCount > 0 ? C.yellow : C.green} />
                <KPIBlock label={tr("Pokrytí sazeb")} value={`${costCoverage} %`} sublabel="úplnost konfigurace" icon={Activity} color={C.purple} />
              </div>
            </Card>

            {tr(hourlyRatesPanel)}
          </div>

          <aside className="flex flex-col gap-4 xl:order-1">
            <Card className={STATS_CARD_CLASS}>
              <div className="relative">
                <div className="flex items-center justify-between gap-3">
                  <span className="grid h-8 w-8 place-items-center rounded-lg" style={{ color: C.cyan, background: C.surface2, border: `1px solid ${C.border}` }}><DollarSign className="h-4 w-4" /></span>
                  <span className="rounded-full px-2.5 py-1 text-[8px] font-bold uppercase tracking-[0.13em]" style={{ color: costCoverage === 100 ? C.green : C.yellow, border: `1px solid ${costCoverage === 100 ? `${C.green}35` : `${C.yellow}35`}` }}>{tr(costCoverage === 100 ? 'kompletní' : 'doplnit sazby')}</span>
                </div>
                <p className="mt-4 text-[9px] font-semibold uppercase tracking-[0.1em]" style={{ color: C.muted }}>{tr("Průměrná hodinová sazba")}</p>
                <p className="mt-2 text-[32px] font-semibold leading-none tracking-tight tabular-nums" style={{ color: C.textHi }}>{tr(Math.round(summary.avgRate).toLocaleString(getAppLocale()))}</p>
                <p className="mt-2 text-[11px]" style={{ color: C.muted }}>{tr("Kč za hodinu provozu sálu")}</p>

                <div className="mt-5">
                  <div className="flex items-center justify-between text-[10px]">
                    <span style={{ color: C.muted }}>{tr("Pokrytí konfigurace")}</span>
                    <span className="font-semibold tabular-nums" style={{ color: costCoverage === 100 ? C.green : C.cyan }}>{tr(costCoverage)} %</span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full" style={{ background: C.ghost }}>
                    <div className="h-full rounded-full" style={{ width: `${costCoverage}%`, background: C.cyan }} />
                  </div>
                </div>

                <div className="mt-5 space-y-2.5 border-t pt-4" style={{ borderColor: C.border }}>
                  {tr([
                    ['Nejvyšší sazba', highestRateRoom ? `${Math.round(highestRateRoom.rate ?? 0).toLocaleString(getAppLocale())} Kč/h` : '–'],
                    ['Medián', `${Math.round(medianRate).toLocaleString(getAppLocale())} Kč/h`],
                    ['Nejnižší sazba', lowestRateRoom ? `${Math.round(lowestRateRoom.rate ?? 0).toLocaleString(getAppLocale())} Kč/h` : '–'],
                    ['Rozpětí', `${Math.round(rateSpread).toLocaleString(getAppLocale())} Kč/h`],
                  ].map(([label, value]) => (
                    <div key={label} className="flex items-center justify-between gap-3">
                      <span className="text-[11px]" style={{ color: C.muted }}>{tr(label)}</span>
                      <span className="text-[11px] font-semibold tabular-nums" style={{ color: C.textHi }}>{tr(value)}</span>
                    </div>
                  )))}
                </div>
              </div>
            </Card>

            <Card className={STATS_CARD_CLASS}>
              <div className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg" style={{ color: summary.unconfiguredCount > 0 ? C.yellow : C.green, background: C.ghost, border: `1px solid ${C.border}` }}>
                  {tr(summary.unconfiguredCount > 0 ? <AlertTriangle className="h-4 w-4" /> : <Check className="h-4 w-4" />)}
                </span>
                <div>
                  <h3 className="stats-card-title text-[15px] font-semibold tracking-tight" style={{ color: C.textHi }}>{tr("Stav konfigurace")}</h3>
                  <p className="mt-0.5 text-[10px]" style={{ color: C.muted }}>{tr("Kontrola připravenosti výpočtů")}</p>
                </div>
              </div>
              <p className="mt-4 text-[11px] leading-5" style={{ color: C.text }}>
                {tr(summary.unconfiguredCount > 0
                  ? `${summary.unconfiguredCount} ${summary.unconfiguredCount === 1 ? 'sál nemá' : 'sály nemají'} nastavenou sazbu a nejsou zahrnuté do finančních výpočtů.`
                  : 'Všechny operační sály mají nastavenou sazbu a jsou zahrnuté do finančních výpočtů.')}
              </p>
            </Card>
          </aside>
        </div>

      </div>
    );
  }

  if (dashboard) {
    const loading = !financeLoadReady || Boolean(financeLoadError);
    const order = (workflowStatuses ?? []).map(status => status.title || status.name);
    const position = (name: string) => { const index = order.findIndex(title => title?.trim() === name); return index < 0 ? order.length : index; };
    return <FinanceDashboard section={dashboard.section} scopeLabel={dashboard.scopeLabel}
      model={loading ? null : { ...financeModel, phaseColumns: [...phaseColors].map(([name, color]) => ({ name, color })).sort((a, b) => position(a.name) - position(b.name)) }}
      status={<div className={dashboardStyles.status}>
        <p>{tr("Výsledky se zobrazí po načtení historie, notifikací a rozpisu odborností.")}</p>
        {tr(financeLoadError ? <>
          <p role="alert">{tr(financeLoadError)}</p>
          <button type="button" onClick={() => setReload(value => value + 1)}>{tr("Zkusit znovu")}</button>
        </> : <>
          {tr(!(calendarSelectionActive ? selectedDayDataReady : periodDataReady) && <StatisticsPreloader progress={financeRecordProgress} label={tr(calendarSelectionActive ? 'Načítám finanční data vybraného dne…' : 'Načítám finanční data období…')} />)}
          {tr(!delayDataReady && <StatisticsPreloader compact progress={financeScheduleProgress} label={tr("Načítám rozpis odborností…")} unitName="ročních rozpisů" />)}
        </>)}
      </div>}
      day={calendarDay} daySelected={calendarSelectionActive} onDayChange={handleCalendarDayChange}
      heat={financeCalendarHeat} today={operationalToday()} selectedRoomId={selectedCostRoomId} onSelectRoom={setSelectedCostRoomId} />;
  }

  // Keep the date selection available while every required local source is
  // still pending or failed; no incomplete values are presented as zero costs.
  if (!financeLoadReady || financeLoadError) return <div className="flex flex-col gap-4">
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[280px_minmax(0,1fr)]">
      <GlassCalendar value={calendarDay} onChange={handleCalendarDayChange} heat={financeCalendarHeat} accent={C.accent} today={operationalToday()} />
      <div className="flex flex-col gap-4">
        <Card title={tr(calendarSelectionActive ? 'Finance vybraného dne' : 'Finanční statistiky')}>
          <p className="text-xs" style={{ color: C.muted }}>{tr("Výsledky se zobrazí po načtení historie, notifikací a rozpisu odborností.")}</p>
          {tr(calendarSelectionActive && <button type="button" className="mt-3 min-h-11 rounded-lg border px-3 text-xs" style={{ color: C.text, borderColor: C.border }}
            onClick={() => setCalendarSelectionActive(false)}>{tr("Zpět na období: ")}{tr(periodLabel)}</button>)}
        </Card>
        {tr(financeLoadError ? <Card><p role="alert" className="text-sm" style={{ color: C.red }}>{tr(financeLoadError)}</p>
          <button type="button" className="mt-3 min-h-11 rounded-lg border px-3 text-xs" style={{ color: C.text, borderColor: C.border }} onClick={() => setReload(value => value + 1)}>{tr("Zkusit znovu")}</button>
        </Card> : <>
          {tr(!(calendarSelectionActive ? selectedDayDataReady : periodDataReady) && <StatisticsPreloader progress={financeRecordProgress} label={tr(calendarSelectionActive ? 'Načítám finanční data vybraného dne…' : 'Načítám finanční data období…')} />)}
          {tr(!delayDataReady && <StatisticsPreloader compact progress={financeScheduleProgress} label={tr("Načítám rozpis odborností…")} unitName="ročních rozpisů" />)}
        </>)}
      </div>
    </div>
  </div>;

  // ─────────────────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs leading-relaxed" style={{ color: C.muted }}>{tr(STATISTICS_ROOM_SCOPE_NOTE)}</p>
      {/* Souhrn a kalendář vlevo, náklady jednotlivých sálů v hlavním sloupci. */}
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[280px_minmax(0,1fr)]">
        <div className="flex flex-col gap-4 xl:order-2">
          {/* Hlavička s odznaky */}
          <Card className={STATS_CARD_CLASS}>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[9px] uppercase font-medium tracking-[0.1em]" style={{ color: C.muted }}>
                  {tr("Finance")}</p>
                <h2 className="stats-card-title mt-1 text-[16px] font-semibold tracking-tight" style={{ color: C.textHi }}>
                  {tr(calendarSelectionActive
                    ? `Náklady provozu · ${calendarDay.toLocaleDateString(getAppLocale(), { day: 'numeric', month: 'long', year: 'numeric' })}`
                    : `Náklady provozu za ${periodLabel}`)}
                </h2>
                {tr(calendarSelectionActive && (
                  <div className="flex flex-wrap items-center gap-2 mt-2">
                    <span
                      className="inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-semibold"
                      style={{ color: C.accent, background: `${C.accent}14`, border: `1px solid ${C.accent}30` }}
                      aria-live="polite"
                    >
                      {tr(selectedDayLoading ? 'Načítám vybraný den…' : 'Statistiky vybraného dne')}
                    </span>
                    <button
                      type="button"
                      onClick={() => setCalendarSelectionActive(false)}
                      className="text-[10px] font-semibold transition-opacity hover:opacity-80"
                      style={{ color: C.muted }}
                    >
                      {tr("Zpět na období: ")}{tr(periodLabel)}
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-2.5">
                <HeadChip
                  label={tr("Celkové náklady")}
                  value={`${fmtCZKShort(summary.totalCost)} Kč`}
                  icon={Wallet}
                  color={C.accent}
                />
                <HeadChip
                  label={tr("Provozní hodiny")}
                  value={`${formatFixed(summary.totalHours, 1)} h`}
                  icon={Clock}
                  color={C.green}
                />
              </div>
            </div>

            <p className="mt-3 text-xs leading-relaxed" style={{ color: C.muted }}>{tr(FINANCE_DELAY_COST_NOTE)}</p>
            {/* Karty nejdražších sálů — částka, reálný průběh, metriky a detail */}
            <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-4 gap-2.5 mt-4">
              {featuredRooms.length > 0 ? (
                featuredRooms.map(room => {
                  const color = C.blue;
                  return (
                    <YieldCard
                      key={room.id}
                      value={fmtCZKShort(room.cost ?? 0)}
                      unit="Kč"
                      sub={room.name}
                      caption={tr(room.department)}
                      color={color}
                      costLabel={roomCostLabel}
                      onClick={() => setSelectedCostRoomId(room.id)}
                      rows={[
                        {
                          label: 'Provoz',
                          value: room.capacityHours > 0
                            ? `${room.hours.toFixed(1)} / ${room.capacityHours.toFixed(0)} h`
                            : `${room.hours.toFixed(1)} h`,
                        },
                        { label: 'Prostoje', value: formatDuration(room.downtimeMinutes) },
                        {
                          label: 'Pozdní start',
                          value: room.scheduledDaysWithOperation > 0
                            ? (room.delayedStartMinutes > 0 ? formatDuration(room.delayedStartMinutes) : 'Včas')
                            : 'Bez rozpisu',
                        },
                        { label: 'Operatér', value: `${room.lateSurgeon}×` },
                        { label: 'Anesteziolog', value: `${room.lateAnesthesiologist}×` },
                        { label: 'Pacient', value: `${room.patientNotReady}×` },
                      ]}
                    />
                  );
                })
              ) : (
                <p className="col-span-full text-[12px] text-center py-6" style={{ color: C.muted }}>
                  {tr("Žádný sál zatím nemá nastavenou hodinovou sazbu.")}</p>
              )}
            </div>
          </Card>

          {/* Podíl na nákladech patří přímo pod hlavní finanční přehled. */}
          {roomPhaseCosts.length > 0 && (
            <Card className={STATS_CARD_CLASS}>
              <DistributionHeader
                eyebrow="Finance"
                title={tr("Podíl na nákladech")}
                subtitle={tr("Rozdělení nákladů jednotlivých sálů podle fází operačního cyklu")}
                badge={`${roomPhaseCosts.length} sálů`}
              />

              <div className="mt-4 grid gap-x-4 gap-y-5 [grid-template-columns:repeat(auto-fit,minmax(150px,1fr))]">
                {roomPhaseCosts.map(room => (
                  <div key={room.id} className="flex min-w-0 flex-col items-center gap-2.5">
                    <DistributionRing
                      segments={room.phases.map(p => ({
                        name: p.name,
                        cost: p.cost,
                        color: phaseColors.get(p.name) ?? C.accent,
                      }))}
                      centerValue={`${room.share}%`}
                      centerUnit={`${fmtCZKShort(room.cost)} Kč`}
                    />
                    <p className="max-w-full truncate text-center text-[12px] font-semibold" style={{ color: C.text }} title={room.name}>
                      {room.name}
                    </p>
                    <div className="w-full max-w-[170px] space-y-1">
                      {tr(room.phases.slice(0, 4).map(phase => (
                        <div key={phase.name} className="flex items-center gap-1.5">
                          <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: phaseColors.get(phase.name) ?? C.accent }} />
                          <span className="min-w-0 flex-1 truncate text-[10px]" style={{ color: C.muted }} title={tr(phase.name)}>{tr(phase.name)}</span>
                          <span className="shrink-0 text-[10px] font-semibold tabular-nums" style={{ color: C.text }}>{tr(fmtCZKShort(phase.cost))}</span>
                        </div>
                      )))}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>

        {/* ── Boční sloupec ── */}
        <div className="flex flex-col gap-4 xl:order-1">
          <Card className={STATS_CARD_CLASS}>
            <div className="relative">
              <div className="flex items-center justify-between gap-3">
                <span className="grid h-8 w-8 place-items-center rounded-lg" style={{ color: C.accent, background: C.surface2, border: `1px solid ${C.border}` }}>
                  <Wallet className="h-4 w-4" />
                </span>
                <span className="rounded-full px-2.5 py-1 text-[8px] font-bold uppercase tracking-[0.13em]" style={{ color: C.accent, border: `1px solid ${C.accent}35` }}>
                  {tr("reálná data")}</span>
              </div>
              <p className="mt-4 text-[9px] font-semibold uppercase tracking-[0.1em]" style={{ color: C.muted }}>
                {tr(calendarSelectionActive ? 'Souhrn vybraného dne' : 'Souhrn období')}
              </p>
              <div className="mt-1 flex items-end gap-2">
                <p className="text-[32px] font-semibold leading-none tracking-tight tabular-nums" style={{ color: C.textHi }}>{tr(fmtCZKShort(summary.totalCost))}</p>
                <span className="pb-1 text-[11px]" style={{ color: C.muted }}>{tr("Kč")}</span>
              </div>
              <p className="mt-2 text-[11px]" style={{ color: C.muted }}>{tr("celkové náklady provozu · ")}{tr(periodLabel)}</p>

              {tr(departmentBreakdown.length > 0 && (
                <div className="mt-5">
                  <div className="flex h-2 overflow-hidden rounded-full" style={{ background: C.ghost }}>
                    {tr(departmentBreakdown.map((department, index) => (
                      <span
                        key={department.label}
                        style={{
                          width: `${summary.totalCost > 0 ? (department.value / summary.totalCost) * 100 : 0}%`,
                          background: deptPalette[index % deptPalette.length],
                        }}
                        title={t("{0}: {1} Kč", tr(department.label), tr(fmtCZKShort(department.value)))}
                      />
                    )))}
                  </div>
                  <div className="mt-4 space-y-2.5">
                    {tr(departmentBreakdown.slice(0, 3).map((department, index) => (
                      <div key={department.label} className="flex items-center gap-2.5">
                        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: deptPalette[index % deptPalette.length] }} />
                        <span className="min-w-0 flex-1 truncate text-[10px]" style={{ color: C.muted }}>{tr(department.label)}</span>
                        <span className="text-[11px] font-semibold tabular-nums" style={{ color: C.textHi }}>{tr(fmtCZKShort(department.value))}{tr(" Kč")}</span>
                      </div>
                    )))}
                  </div>
                </div>
              ))}
            </div>

            <div className="relative mt-5 flex flex-col gap-2.5 border-t pt-4" style={{ borderColor: C.border }}>
              {tr([
                { label: 'Náklad / hodina', value: `${fmtCZKShort(summary.costPerHour)} Kč` },
                { label: 'Náklad / výkon', value: `${fmtCZKShort(summary.costPerOperation)} Kč` },
                { label: 'Průměrná sazba', value: `${fmtCZKShort(summary.avgRate)} Kč/h` },
                { label: 'Výkonů v pracovní době', value: String(workingOpsCount) },
              ].map(row => (
                <div key={row.label} className="flex items-center justify-between gap-2">
                  <span className="text-[11px]" style={{ color: C.muted }}>{tr(row.label)}</span>
                  <span className="text-[11px] font-semibold tabular-nums" style={{ color: C.text }}>{tr(row.value)}</span>
                </div>
              )))}
            </div>
          </Card>

          <div className="print-hide">
            <GlassCalendar
              value={calendarDay}
              onChange={handleCalendarDayChange}
              heat={financeCalendarHeat}
              accent={C.accent}
              today={operationalToday()}
            />
          </div>
        </div>
      </div>

      {/* ─── DENNÍ TREND NÁKLADŮ ────────────────────────────────── */}
      {tr(dailySeries.length > 0 && (
        <Card className={STATS_CARD_CLASS} title={tr("Denní vývoj nákladů")} subtitle={tr("Skutečné hodiny × hodinová sazba")} icon={TrendingUp} accent={C.accent}>
          {/* Sloupce ve stejném vizuálním jazyce jako Přehled — hodnota nad
              sloupcem, popisek pod ním, žádné osy a mřížky navíc. */}
          <StatSectionLabel>{tr("Náklady po dnech")}</StatSectionLabel>
          <ColumnChart
            items={dailySeries.map(day => ({ label: day.label, value: day.cost, color: C.accent }))}
            height={150}
            format={fmtCZKShort}
            emptyText={tr("Žádné náklady v tomto období.")}
          />

        </Card>
      ))}

      {/* Náklady podle oddělení */}
      <PanelCard
          title={tr("Podle oddělení")}
          badge={`${departmentBreakdown.length}`}
          note="Součet přes sály oddělení"
          footer={departmentBreakdown.length > 0
            ? { label: 'Celkem', value: `${fmtCZKShort(summary.totalCost)} Kč` }
            : undefined}
          icon={Building2}
          accent={C.purple}
        >
          {tr(departmentBreakdown.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
              {tr(departmentBreakdown.map((d, i) => {
                const color = deptPalette[i % deptPalette.length];
                const share = summary.totalCost > 0 ? (d.value / summary.totalCost) * 100 : 0;
                const relativeWidth = departmentBreakdown[0]?.value > 0
                  ? (d.value / departmentBreakdown[0].value) * 100
                  : 0;

                return (
                  <div
                    key={d.label}
                    className="relative overflow-hidden rounded-lg px-3 py-2.5"
                    style={{
                      background: 'var(--stats-surface-2)',
                      border: `1px solid ${C.border}`,
                    }}
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className="w-6 h-6 rounded-lg flex items-center justify-center text-[9px] font-mono tabular-nums shrink-0"
                        style={{ background: `${color}16`, color, border: `1px solid ${color}26` }}
                      >
                        {tr(String(i + 1).padStart(2, '0'))}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-semibold truncate" style={{ color: C.textHi }} title={tr(d.label)}>
                          {tr(d.label)}
                        </p>
                        <p className="text-[9px] mt-0.5" style={{ color: C.faint }}>
                          {tr(formatFixed(d.hours, 1))}{tr(" h · ")}{tr(d.ops)}{tr(" výkonů")}</p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-[13px] font-semibold tabular-nums" style={{ color: C.textHi }}>
                          {tr(fmtCZKShort(d.value))} <span className="text-[9px]" style={{ color }}>{tr("Kč")}</span>
                        </p>
                        <p className="text-[9px] tabular-nums mt-0.5" style={{ color }}>
                          {tr(formatFixed(share, share >= 10 ? 0 : 1))} %
                        </p>
                      </div>
                    </div>

                    <div className="absolute inset-x-3 bottom-0 h-px" style={{ background: 'var(--stats-surface)' }}>
                      <div className="h-full" style={{ width: `${relativeWidth}%`, background: color }} />
                    </div>
                  </div>
                );
              }))}
            </div>
          ) : (
            <p className="text-[11px] py-2 px-1" style={{ color: C.faint }}>
              {tr("Žádná oddělení s nastavenými sazbami.")}</p>
          ))}
      </PanelCard>

      {/* Náklady podle všech sálů — plná šířka a responzivní mřížka */}
      <PanelCard
          title={tr("Náklady podle všech sálů")}
          badge={`${allRoomsByCost.length}`}
          note="Všechny sály se stejnými provozními údaji jako v záložce Sály"
          footer={allRoomsByCost.length > 0
            ? { label: 'Hodin provozu', value: `${summary.totalHours.toFixed(1)} h` }
            : undefined}
          icon={Wallet}
          accent={C.accent}
        >
          {tr(allRoomsByCost.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3">
              {tr(allRoomsByCost.map(rf => {
                return (
                  <YieldCard
                    key={rf.id}
                    value={rf.cost !== null ? fmtCZKShort(rf.cost) : '—'}
                    unit={rf.cost !== null ? 'Kč' : undefined}
                    sub={rf.name}
                    caption={tr(rf.department)}
                    color={C.blue}
                    costLabel={roomCostLabel}
                    onClick={() => setSelectedCostRoomId(rf.id)}
                    rows={[
                      {
                        label: 'Provoz',
                        value: rf.capacityHours > 0
                          ? `${rf.hours.toFixed(1)} / ${rf.capacityHours.toFixed(0)} h`
                          : `${rf.hours.toFixed(1)} h`,
                      },
                      { label: 'Prostoje', value: formatDuration(rf.downtimeMinutes) },
                      {
                        label: 'Pozdní start',
                        value: rf.scheduledDaysWithOperation > 0
                          ? (rf.delayedStartMinutes > 0 ? formatDuration(rf.delayedStartMinutes) : 'Včas')
                          : 'Bez rozpisu',
                      },
                      { label: 'Operatér', value: `${rf.lateSurgeon}×` },
                      { label: 'Anesteziolog', value: `${rf.lateAnesthesiologist}×` },
                      { label: 'Pacient', value: `${rf.patientNotReady}×` },
                    ]}
                  />
                );
              }))}
            </div>
          ) : (
            <p className="text-[11px] py-2 px-1" style={{ color: C.faint }}>
              {tr("Žádné sály k zobrazení.")}</p>
          ))}
      </PanelCard>

      {/* ─── EFEKTIVITA NÁKLADŮ ────────────────────────────────── */}
      <Card className={STATS_CARD_CLASS} title={tr("Efektivita nákladů")} subtitle={tr("Klíčové indikátory pro řízení sálu")} icon={Activity} accent={C.green} headingLevel={2}>
        {/* Pilulkové dlaždice ve stylu předlohy — ikona ve čtverečku vlevo,
            popisek a hodnota vedle sebe. */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
          <PillMetric label={tr("Výkony v pracovní době")} value={formatNumber(workingOpsCount)} icon={Activity} color={C.accent} />
          <PillMetric
            label={tr("Náklad / hodina")}
            value={`${fmtCZKShort(summary.costPerHour)} Kč`}
            icon={Clock}
            color={C.cyan}
          />
          <PillMetric
            label={tr("Náklad / výkon")}
            value={`${fmtCZKShort(summary.costPerOperation)} Kč`}
            icon={Coins}
            color={C.green}
          />
          <PillMetric
            label={tr("Vytížení")}
            value={roomFinance.some(room => room.capacityHours > 0) ? `${formatFixed(workingAvgUtilization, 0)}%` : '—'}
            icon={TrendingUp}
            color={C.purple}
          />
        </div>
      </Card>

      {tr(selectedCostRoom && (
        <div
          className="app-dialog-backdrop fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
          role="presentation"
          onClick={() => setSelectedCostRoomId(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="finance-room-detail-title"
            className="app-dialog-surface relative w-full max-w-3xl max-h-[88dvh] overflow-y-auto p-4 sm:p-5"
            onClick={event => event.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setSelectedCostRoomId(null)}
              aria-label={tr("Zavřít detail nákladů")}
              className="absolute right-4 top-4 w-8 h-8 rounded-lg flex items-center justify-center"
              style={{ background: 'var(--stats-ghost)', color: C.muted, border: `1px solid ${C.border}` }}
            >
              <X className="w-4 h-4" />
            </button>

            <div className="pr-12">
              <p className="text-[9px] uppercase font-semibold tracking-[0.1em]" style={{ color: C.muted }}>
                {tr("Podíl na nákladech")}</p>
              <h3 id="finance-room-detail-title" className="stats-card-title text-[18px] font-semibold mt-1" style={{ color: C.textHi }}>
                {tr(selectedCostRoom.name)}
              </h3>
              <p className="text-[12px] font-medium mt-1" style={{ color: C.muted }}>{tr(selectedCostRoom.department)}</p>
            </div>

            {tr(selectedCostRoom.phases.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-[220px_minmax(0,1fr)] gap-4 items-center mt-4">
                <div className="flex justify-center">
                  <DistributionRing
                    size={200}
                    segments={selectedCostRoom.phases.map(phase => ({
                      name: phase.name,
                      cost: phase.cost,
                      color: phaseColors.get(phase.name) ?? C.accent,
                    }))}
                    centerValue={`${selectedCostRoom.share}%`}
                    centerUnit={`${fmtCZKShort(selectedCostRoom.cost ?? 0)} Kč`}
                  />
                </div>

                <div className="flex flex-col gap-2.5">
                  {tr(selectedCostRoom.phases.map(phase => {
                    const color = phaseColors.get(phase.name) ?? C.accent;
                    const phaseShare = selectedPhaseTotal > 0 ? (phase.cost / selectedPhaseTotal) * 100 : 0;
                    return (
                      <div
                        key={phase.name}
                        className="rounded-lg px-3 py-2.5"
                        style={{ background: `${color}12`, border: `1px solid ${color}38` }}
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: color }} />
                          <span className="text-[13px] font-semibold min-w-0 flex-1 leading-tight" style={{ color: C.textHi }} title={tr(phase.name)}>
                            {tr(phase.name)}
                          </span>
                          <span className="text-[13px] font-semibold tabular-nums shrink-0" style={{ color: C.textHi }}>
                            {tr(fmtCZKShort(phase.cost))}{tr(" Kč")}</span>
                          <span className="text-[11px] font-semibold tabular-nums w-10 text-right shrink-0" style={{ color }}>
                            {tr(formatFixed(phaseShare, 0))} %
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full overflow-hidden mt-2.5" style={{ background: 'var(--stats-ghost)' }}>
                          <div className="h-full rounded-full" style={{ width: `${phaseShare}%`, background: color }} />
                        </div>
                      </div>
                    );
                  }))}
                </div>
              </div>
            ) : (
              <div className="rounded-lg py-8 px-4 text-center mt-4" style={{ background: 'var(--stats-ghost)', border: `1px solid ${C.border}` }}>
                <p className="text-[13px] font-semibold" style={{ color: C.text }}>{tr("Pro tento sál nejsou dostupná data fází.")}</p>
                <p className="text-[11px] mt-1" style={{ color: C.faint }}>{tr("Graf se zobrazí po zaznamenání provozu v daném období.")}</p>
              </div>
            ))}

            <div className="mt-4 pt-4" style={{ borderTop: `1px solid ${C.border}` }}>
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <p className="text-[10px] uppercase font-semibold tracking-[0.1em]" style={{ color: C.muted }}>
                    {tr("Prostoje a zpoždění")}</p>
                  <p className="text-[12px] mt-1" style={{ color: C.muted }}>
                    {tr("Skutečné události sálu za zvolené období")}</p>
                </div>
                <span className="text-[10px] font-medium" style={{ color: delayDataLoading ? C.yellow : C.green }}>
                  {tr(delayDataLoading ? 'Načítám rozpis…' : 'Data z databáze')}
                </span>
              </div>

              <p className="mt-3 text-xs leading-relaxed" style={{ color: C.muted }}>{tr(FINANCE_DELAY_COST_NOTE)}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
                <div className="rounded-lg p-3" style={{ background: 'var(--stats-ghost)', border: `1px solid ${C.border}` }}>
                  <p className="text-[11px] font-semibold" style={{ color: C.textHi }}>{tr("Mezi operacemi")}</p>
                  <p className="text-[26px] font-semibold tabular-nums mt-2 leading-none" style={{ color: C.orange }}>
                    {tr(formatDuration(selectedCostRoom.downtimeMinutes))}
                  </p>
                  <div className="flex items-center justify-between gap-3 mt-3 text-[11px]">
                    <span style={{ color: C.muted }}>{tr(selectedCostRoom.downtimeIntervals)}{tr(" intervalů")}</span>
                    <span className="font-semibold tabular-nums" style={{ color: C.textHi }}>
                      {tr(selectedCostRoom.downtimeCost !== null
                        ? `${fmtCZKShort(selectedCostRoom.downtimeCost)} Kč`
                        : 'Sazba chybí')}
                    </span>
                  </div>
                </div>

                <div className="rounded-lg p-3" style={{ background: 'var(--stats-ghost)', border: `1px solid ${C.border}` }}>
                  <p className="text-[11px] font-semibold" style={{ color: C.textHi }}>{tr("Pozdní začátek programu")}</p>
                  <p className="text-[26px] font-semibold tabular-nums mt-2 leading-none" style={{ color: C.yellow }}>
                    {tr(selectedCostRoom.scheduledDaysWithOperation > 0
                      ? formatDuration(selectedCostRoom.delayedStartMinutes)
                      : 'Bez rozpisu')}
                  </p>
                  <p className="mt-3 text-[11px]" style={{ color: C.muted }}>
                    {tr(selectedCostRoom.scheduledDaysWithOperation > 0
                      ? `${selectedCostRoom.delayedStartDays} z ${selectedCostRoom.scheduledDaysWithOperation} dnů pozdě`
                      : 'Nelze porovnat s plánem')}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-3">
                <div className="rounded-lg p-3" style={{ background: 'var(--stats-ghost)', border: `1px solid ${C.border}` }}>
                  <p className="text-[11px] font-semibold" style={{ color: C.textHi }}>{tr("Pozdní operatér")}</p>
                  <p className="text-[24px] font-semibold tabular-nums mt-1" style={{ color: C.purple }}>{tr(selectedCostRoom.lateSurgeon)}{tr("×")}</p>
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {tr(selectedCostRoom.surgeonSpecialties.length > 0 ? selectedCostRoom.surgeonSpecialties.map(item => (
                      <span
                        key={item.name}
                        className="px-2 py-1 rounded-full text-[9px] font-semibold"
                        style={{ color: C.text, background: `${C.purple}14`, border: `1px solid ${C.purple}28` }}
                        title={tr(item.name)}
                      >
                        {tr(item.name)} · {tr(item.count)}
                      </span>
                    )) : (
                      <span className="text-[10px]" style={{ color: C.faint }}>{tr("Bez hlášení")}</span>
                    ))}
                  </div>
                </div>

                <div className="rounded-lg p-3" style={{ background: 'var(--stats-ghost)', border: `1px solid ${C.border}` }}>
                  <p className="text-[11px] font-semibold" style={{ color: C.textHi }}>{tr("Pozdní anesteziolog")}</p>
                  <p className="text-[24px] font-semibold tabular-nums mt-1" style={{ color: C.cyan }}>{tr(selectedCostRoom.lateAnesthesiologist)}{tr("×")}</p>
                  <p className="text-[10px] mt-2" style={{ color: C.faint }}>{tr("Odeslaná hlášení")}</p>
                </div>

                <div className="rounded-lg p-3" style={{ background: 'var(--stats-ghost)', border: `1px solid ${C.border}` }}>
                  <p className="text-[11px] font-semibold" style={{ color: C.textHi }}>{tr("Nepřipravený pacient")}</p>
                  <p className="text-[24px] font-semibold tabular-nums mt-1" style={{ color: C.pink }}>{tr(selectedCostRoom.patientNotReady)}{tr("×")}</p>
                  <p className="text-[10px] mt-2" style={{ color: C.faint }}>{tr("Odeslaná hlášení")}</p>
                </div>
              </div>

            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
