'use client';
import { formatFixed } from '../../lib/i18n/language';
// i18n-presentation-enabled
import { t, tr, localizeFormatter } from '../../lib/i18n/translate';
import { getAppLocale, getAppLanguage } from '../../lib/i18n/language';
import { useAppLanguage } from '../../contexts/LanguageContext';


import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  Cell, CartesianGrid, AreaChart, Area,
} from 'recharts';
import {
  Clock, Timer, Zap, BarChart3,
  Layers, CheckCircle2,
} from 'lucide-react';
import type { OperatingRoom } from '../../types';
import type { StatusHistoryRow } from '../../lib/db';
import {
  C, Card, KPIBlock, AnimatedCounter, DistributionHeader, DistributionRing, formatMinutes, formatNumber,
} from './shared';
import { GlassCalendar } from './AppCharts';
import { PhasesDashboard, PHASE_REFERENCE, type PhasesModel, type PhasesSection } from './PhasesDashboard';
import type { TabDashboard } from './tab-dashboard';
import { useStatisticsReport } from './StatisticsReportContext';
import { useStatisticsPhaseHistory } from './StatisticsPhaseFilterContext';
import { scopeStatisticsRooms, statisticsDayWindow, statisticsPeriodWindow, STATISTICS_ROOM_SCOPE_NOTE } from '../../lib/statistics-room-scope';

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────
type Period = 'den' | 'týden' | 'měsíc' | 'rok';

interface WorkflowStep {
  name: string;
  title: string;
  color: string;
  organizer: string;
  status: string;
}

export interface PhasesTabProps {
  rooms: OperatingRoom[];
  statusHistory: StatusHistoryRow[];
  calendarHistory?: StatusHistoryRow[];
  periodLabel: Period;
  workflowSteps: WorkflowStep[];
  avgStepDurations: number[];
  workflowAgg: { title: string; pct: number; color: string }[];
  /** Jen na počítači: vzhled Přehledu; sekci a nadpis drží hlavička Statistik. */
  dashboard?: TabDashboard;
}

// ─────────────────────────────────────────────────────────────────────────────
// Tooltip styling
// ─────────────────────────────────────────────────────────────────────────────
const TIP = {
  contentStyle: {
    background: 'rgba(10,15,26,0.96)',
    border: `1px solid ${C.border}`,
    borderRadius: 8,
    fontSize: 11,
    color: C.text,
    boxShadow: '0 8px 24px rgba(0,0,0,0.2)',
    padding: '10px 14px',
  },
  cursor: { fill: 'rgba(255,255,255,0.02)' },
};

const PHASE_CARD_CLASS = 'stats-phases-panel';
const INNER_PANEL_STYLE: React.CSSProperties = {
  background: 'var(--stats-surface-2)',
  border: `1px solid ${C.border}`,
};

const DIACRITICS = new RegExp('[\\u0300-\\u036f]', 'g');
function isIdlePhaseName(name: string): boolean {
  const normalized = (name || '').toLowerCase().normalize('NFD').replace(DIACRITICS, '');
  return normalized.includes('priprav') && normalized.includes('sal');
}

const operationalToday = () => {
  const day = new Date();
  if (day.getHours() < 7) day.setDate(day.getDate() - 1);
  day.setHours(0, 0, 0, 0);
  return day;
};

// ─────────────────────────────────────────────────────────────────────────────
// Phase Card Component — jednotlivá fáze s detailem
// ─────────────────────────────────────────────────────────────────────────────
const PhaseCard = ({
  step,
  duration,
  pct,
  isBottleneck,
  roomsInPhase,
  totalRooms,
}: {
  step: WorkflowStep;
  duration: number;
  pct: number;
  isBottleneck: boolean;
  roomsInPhase: number;
  totalRooms: number;
}) => {
  useAppLanguage();
  return (
    <div
      className="relative overflow-hidden rounded-lg p-3.5"
      style={{
        background: C.surface2,
        border: `1px solid ${C.border}`,
      }}
    >
      {/* Longest measured phase badge */}
      {tr(isBottleneck && (
        <div className="mb-2 flex justify-end">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[9px] font-semibold"
            style={{ background: 'rgba(239,68,68,0.15)', color: C.red }}>
            {tr("Nejdelší fáze")}</span>
        </div>
      ))}

      {/* Header */}
      <div className="flex items-start gap-3 mb-3">
        <div
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
          style={{
            background: C.surface2,
            border: `1px solid ${C.border}`,
          }}
        >
          <Layers className="h-4 w-4" style={{ color: step.color }} strokeWidth={1.9} />
        </div>
        <div className="min-w-0 flex-1">
          <h4 className="text-[13px] font-semibold leading-5" style={{ color: C.textHi }}>{tr(step.title)}</h4>
          <p className="text-[10px] mt-0.5" style={{ color: C.muted }}>
            {tr(step.organizer)}
          </p>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-2 gap-3 mb-3">
        <div>
          <p className="text-[9px] uppercase tracking-wider mb-1" style={{ color: C.muted }}>
            {tr("Trvání")}</p>
          <div className="flex items-baseline gap-1">
            <span className="text-[24px] font-semibold leading-none tabular-nums" style={{ color: C.textHi }}>
              {tr(Math.round(duration))}
            </span>
            <span className="text-xs" style={{ color: C.faint }}>{tr("min")}</span>
          </div>
        </div>
        <div>
          <p className="text-[9px] uppercase tracking-wider mb-1" style={{ color: C.muted }}>
            {tr("Podíl cyklu")}</p>
          <div className="flex items-baseline gap-1">
            <span className="text-[24px] font-semibold leading-none tabular-nums" style={{ color: C.textHi }}>
              {tr(pct)}
            </span>
            <span className="text-xs" style={{ color: C.faint }}>%</span>
          </div>
        </div>
      </div>

      {/* Room distribution mini bar */}
      <div>
        <div className="flex items-center justify-between text-[9px] mb-1.5">
          <span style={{ color: C.muted }}>{tr("Sály v této fázi")}</span>
          <span className="font-semibold" style={{ color: step.color }}>
            {tr(roomsInPhase)} / {tr(totalRooms)}
          </span>
        </div>
        <div className="h-1.5 rounded-full overflow-hidden" style={{ background: C.ghost }}>
          <div className="h-full rounded-full" style={{
            background: step.color,
            width: `${(roomsInPhase / Math.max(1, totalRooms)) * 100}%`,
          }} />
        </div>
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Timeline Gantt Component
// ─────────────────────────────────────────────────────────────────────────────
const TimelineGantt = ({
  workflowSteps,
  avgStepDurations,
}: {
  workflowSteps: WorkflowStep[];
  avgStepDurations: number[];
}) => {
  useAppLanguage();
  // „Sál připraven" je klidový stav mezi výkony, ne fáze operačního cyklu —
  // v timeline ho vynecháváme, aby nezkresloval podíly ostatních fází.
  const steps = workflowSteps
    .map((step, i) => ({ step, duration: avgStepDurations[i] || 0 }))
    .filter(({ step }) => !isIdlePhaseName(step.title) && !isIdlePhaseName(step.name));

  const totalDuration = steps.reduce((sum, s) => sum + s.duration, 0);
  return (
    <div className="space-y-3">
      {/* Timeline bar */}
      <div className="relative h-14 overflow-hidden rounded-lg" style={INNER_PANEL_STYLE}>
        <div className="absolute inset-0 flex">
          {tr(steps.map(({ step, duration }) => {
            const widthPct = (duration / Math.max(1, totalDuration)) * 100;

            return (
              <div
                key={step.name}
                className="h-full relative group cursor-pointer"
                style={{ width: `${widthPct}%` }}
              >
                <div
                  className="absolute inset-0.5 rounded-lg flex items-center justify-center"
                  style={{
                    // Solid accent_color — must match the current-status badge color shown on RoomCard.
                    // Previously a 135° gradient dimmed the bottom-right to 80% opacity, so the same
                    // workflow phase looked visibly different from the room's actual status pill.
                    background: `${step.color}c9`,
                  }}
                >
                  {tr(widthPct > 8 && (
                    <div className="text-center px-1">
                      <p className="text-[10px] font-bold text-white/90 truncate">
                        {tr(step.title.split(' ').slice(-1)[0])}
                      </p>
                      <p className="text-[9px] text-white/70 font-medium">
                        {tr(Math.round(duration))}{tr("m")}</p>
                    </div>
                  ))}
                </div>
                {/* Tooltip on hover */}
                <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-10">
                  <div
                    className="px-3 py-2 rounded-lg text-xs whitespace-nowrap"
                    style={{
                      background: 'rgba(10,15,26,0.95)',
                      border: `1px solid ${step.color}50`,
                      boxShadow: '0 8px 24px rgba(0,0,0,0.2)',
                    }}
                  >
                    <p className="font-semibold text-white">{tr(step.title)}</p>
                    <p style={{ color: step.color }}>{tr(Math.round(duration))}{tr(" minut")}</p>
                  </div>
                </div>
              </div>
            );
          }))}
        </div>
      </div>

      {/* Time markers */}
      <div className="flex justify-between text-[9px] px-1" style={{ color: C.muted }}>
        <span>{tr("0 min")}</span>
        <span>{tr(Math.round(totalDuration / 2))}{tr(" min")}</span>
        <span>{tr(Math.round(totalDuration))}{tr(" min")}</span>
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Main Component
// ─────────────────────────────────────────────────────────────────────────────
export function PhasesTab({
  rooms: allRooms,
  statusHistory: allStatusHistory,
  calendarHistory,
  periodLabel,
  workflowSteps,
  avgStepDurations: periodAvgStepDurations,
  workflowAgg: periodWorkflowAgg,
  dashboard,
}: PhasesTabProps) {
  useAppLanguage();
  const [calendarDay, setCalendarDay] = useState(operationalToday);
  const [calendarSelectionActive, setCalendarSelectionActive] = useState(false);
  // Volba období v hlavičce zruší vybraný den, i když období zůstalo stejné.
  const periodKey = dashboard?.periodKey;
  useEffect(() => {
    if (periodKey === undefined) return;
    setCalendarSelectionActive(false);
    setCalendarDay(operationalToday());
  }, [periodKey]);
  const roomScope = useMemo(() => scopeStatisticsRooms(allRooms, calendarSelectionActive ? calendarHistory ?? allStatusHistory : allStatusHistory,
    calendarSelectionActive ? statisticsDayWindow(calendarDay) : statisticsPeriodWindow(periodLabel)),
  [allRooms, allStatusHistory, calendarHistory, calendarSelectionActive, calendarDay, periodLabel, getAppLanguage()]);
  const rooms = roomScope.rooms;
  const statusHistory = useStatisticsPhaseHistory(roomScope.history);

  const selectedDayHistory = useMemo(() => {
    if (!calendarSelectionActive) return [];
    const start = new Date(calendarDay);
    start.setHours(7, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    return statusHistory.filter(event => {
      const timestamp = new Date(event.timestamp).getTime();
      return timestamp >= start.getTime() && timestamp < end.getTime();
    });
  }, [calendarDay, calendarSelectionActive, statusHistory, getAppLanguage()]);

  const selectedDayStepTotals = useMemo(() => {
    const totals = new Map<string, number>();
    selectedDayHistory.forEach(event => {
      if (event.event_type !== 'step_change' || !event.step_name || !event.duration_seconds) return;
      if (isIdlePhaseName(event.step_name)) return;
      totals.set(event.step_name, (totals.get(event.step_name) || 0) + event.duration_seconds);
    });
    return totals;
  }, [selectedDayHistory, getAppLanguage()]);

  const selectedDayStepDurations = useMemo(() => workflowSteps.map(step => {
    if (isIdlePhaseName(step.title)) return 0;
    const samples = selectedDayHistory.filter(event => (
      event.event_type === 'step_change'
      && event.step_name === step.title
      && Boolean(event.duration_seconds)
    ));
    if (samples.length === 0) return 0;
    return Math.round(samples.reduce((sum, event) => sum + (event.duration_seconds || 0), 0) / samples.length / 60);
  }), [selectedDayHistory, workflowSteps, getAppLanguage()]);

  const selectedDayTotalSeconds = useMemo(
    () => Array.from(selectedDayStepTotals.values()).reduce((sum, value) => sum + value, 0),
    [selectedDayStepTotals, getAppLanguage()],
  );

  const selectedDayWorkflowAgg = useMemo(() => workflowSteps.map(step => {
    const seconds = isIdlePhaseName(step.title) ? 0 : selectedDayStepTotals.get(step.title) || 0;
    return {
      title: step.title,
      color: step.color,
      pct: selectedDayTotalSeconds > 0 ? Math.round((seconds / selectedDayTotalSeconds) * 100) : 0,
    };
  }), [selectedDayStepTotals, selectedDayTotalSeconds, workflowSteps, getAppLanguage()]);

  const avgStepDurations = calendarSelectionActive ? selectedDayStepDurations : periodAvgStepDurations;
  const workflowAgg = calendarSelectionActive ? selectedDayWorkflowAgg : periodWorkflowAgg;

  const calendarHeat = useMemo(() => {
    const counts: Record<string, number> = {};
    // Na počítači kalendář ukazuje všechny načtené dny, ne jen vybraný rozsah.
    (dashboard ? calendarHistory ?? statusHistory : statusHistory).forEach(event => {
      if (event.event_type !== 'step_change' || !event.timestamp || isIdlePhaseName(event.step_name || '')) return;
      const date = new Date(event.timestamp);
      if (date.getHours() < 7) date.setDate(date.getDate() - 1);
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      counts[key] = (counts[key] || 0) + 1;
    });
    const maximum = Math.max(1, ...Object.values(counts));
    return Object.fromEntries(Object.entries(counts).map(([key, value]) => [key, value / maximum]));
  }, [Boolean(dashboard), calendarHistory, statusHistory, getAppLanguage()]);

  // ── Computed metrics ──
  const cyclePhaseIndices = useMemo(
    () => workflowSteps
      .map((step, index) => ({ step, index }))
      .filter(({ step }) => !isIdlePhaseName(step.title) && !isIdlePhaseName(step.name))
      .map(({ index }) => index),
    [workflowSteps, getAppLanguage()],
  );

  const avgCycleDuration = useMemo(
    () => cyclePhaseIndices.reduce((sum, index) => sum + (avgStepDurations[index] || 0), 0),
    [avgStepDurations, cyclePhaseIndices, getAppLanguage()],
  );

  const longestPhaseIdx = useMemo(
    () => cyclePhaseIndices.reduce(
      (maxIdx, index) => (avgStepDurations[index] > (avgStepDurations[maxIdx] || 0) ? index : maxIdx),
      cyclePhaseIndices[0] ?? 0,
    ),
    [avgStepDurations, cyclePhaseIndices, getAppLanguage()],
  );

  const shortestPhaseIdx = useMemo(() => {
    const measured = cyclePhaseIndices.filter(index => (avgStepDurations[index] || 0) > 0);
    return measured.reduce(
      (minIdx, index) => (avgStepDurations[index] < avgStepDurations[minIdx] ? index : minIdx),
      measured[0] ?? cyclePhaseIndices[0] ?? 0,
    );
  }, [avgStepDurations, cyclePhaseIndices, getAppLanguage()]);

  // Room counts per phase
  const roomsPerPhase = useMemo(() => 
    workflowSteps.map((_, i) => rooms.filter(r => r.currentStepIndex === i).length),
    [rooms, workflowSteps, getAppLanguage()]
  );

  // Data for charts
  const barChartData = cyclePhaseIndices.map(i => ({
    step: workflowSteps[i],
    i,
  })).map(({ step, i }) => ({
    name: step.title.split(' ').slice(-1)[0],
    duration: avgStepDurations[i] || 0,
    color: step.color,
    fullName: step.title,
  }));

  let cumulativeMinutes = 0;
  const cumulativeData = cyclePhaseIndices.map(i => {
    const step = workflowSteps[i];
    cumulativeMinutes += avgStepDurations[i] || 0;
    return {
      name: step.title.split(' ').slice(-1)[0],
      duration: avgStepDurations[i] || 0,
      cumulative: cumulativeMinutes,
      color: step.color,
    };
  });

  const cycleWorkflowAgg = cyclePhaseIndices.map(index => ({
    ...(workflowAgg[index] ?? { title: workflowSteps[index].title, color: workflowSteps[index].color, pct: 0 }),
    index,
  }));

  const activePeriodLabel = calendarSelectionActive
    ? calendarDay.toLocaleDateString(getAppLocale(), { day: 'numeric', month: 'long', year: 'numeric' })
    : periodLabel;

  // Doplňující ukazatele počítače: stejné ukončené fáze, ze kterých jsou průměry výše.
  const dashboardModel = useMemo<PhasesModel | null>(() => {
    if (!dashboard) return null;
    const cycle = cyclePhaseIndices.map(index => workflowSteps[index]);
    const samplesOf = new Map<string, { roomId: string; seconds: number }[]>(cycle.map(step => [step.title, []]));
    (calendarSelectionActive ? selectedDayHistory : statusHistory).forEach(event => {
      if (event.event_type !== 'step_change' || !event.step_name || !event.duration_seconds) return;
      samplesOf.get(event.step_name)?.push({ roomId: event.operating_room_id, seconds: event.duration_seconds });
    });
    const mean = (values: number[]) => values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
    const median = (values: number[]) => {
      if (values.length === 0) return null;
      const sorted = [...values].sort((a, b) => a - b);
      const middle = Math.floor(sorted.length / 2);
      return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
    };
    const titleIfMeasured = (index: number) => (avgStepDurations[index] || 0) > 0 ? workflowSteps[index].title : null;
    return {
      phases: cyclePhaseIndices.map(index => {
        const { title, color } = workflowSteps[index];
        const seconds = (samplesOf.get(title) ?? []).map(sample => sample.seconds);
        return { title, color, duration: avgStepDurations[index] || 0, samples: seconds.length, medianSeconds: median(seconds), percent: workflowAgg[index]?.pct || 0 };
      }),
      cycle: avgCycleDuration,
      longest: titleIfMeasured(longestPhaseIdx),
      shortest: titleIfMeasured(shortestPhaseIdx),
      rooms: rooms.map(room => {
        const perPhase = cycle.map(step => (samplesOf.get(step.title) ?? []).filter(sample => sample.roomId === room.id).map(sample => sample.seconds));
        return { id: room.id, name: room.name, samples: perPhase.reduce((sum, list) => sum + list.length, 0), seconds: perPhase.map(mean) };
      }),
      live: workflowSteps.map((step, index) => ({ title: step.title, color: step.color, rooms: rooms.filter(room => room.currentStepIndex === index).map(room => room.name) })),
      roomCount: rooms.length,
      scopeNote: STATISTICS_ROOM_SCOPE_NOTE,
    };
  }, [Boolean(dashboard), avgCycleDuration, avgStepDurations, calendarSelectionActive, cyclePhaseIndices, longestPhaseIdx, rooms, selectedDayHistory, shortestPhaseIdx, statusHistory, workflowAgg, workflowSteps, getAppLanguage()]);
  const phaseReportView = dashboard?.section as PhasesSection | undefined;
  useStatisticsReport('faze', phaseReportView === 'live' && dashboardModel ? {
    periodLabel: 'Aktuální stav',
    context: 'Živý stav sálů v okamžiku vytvoření reportu.',
    metrics: [],
    sections: [{
      view: 'live',
      title: 'Sály ve fázích právě teď',
      chart: { kind: 'bars', unit: '', points: dashboardModel.live.map(phase => ({ label: phase.title, color: phase.color, value: phase.rooms.length })) },
      columns: [{ label: 'Fáze' }, { label: 'Počet sálů', align: 'right' }, { label: 'Operační sály' }],
      rows: dashboardModel.live.map(phase => [phase.title, phase.rooms.length, phase.rooms.join(', ') || '—']),
    }],
  } : phaseReportView === 'reference' ? {
    periodLabel: 'Referenční praxe',
    metrics: [],
    sections: [{
      view: 'reference',
      title: 'Optimální timeline operačního cyklu',
      description: 'Procesní benchmark pro elektivní provoz; délka samotného výkonu zůstává závislá na typu operace.',
      columns: [{ label: 'Krok' }, { label: 'Doporučená doba' }, { label: 'Poznámka' }],
      rows: PHASE_REFERENCE,
    }],
  } : {
    periodLabel: calendarSelectionActive ? `${activePeriodLabel} · provozní den 07:00–07:00` : undefined,
    requiredHistoryFrom: calendarSelectionActive ? statisticsDayWindow(calendarDay).start.toISOString() : undefined,
    context: [
      STATISTICS_ROOM_SCOPE_NOTE,
      calendarSelectionActive
        ? `Provozní den ${activePeriodLabel}, od 07:00 do 07:00 následujícího dne. Denní filtr používá čas záznamu události v již načtené historii; délky fází nejsou oříznuté na hranici dne.`
        : `Vybrané období: ${periodLabel}.`,
      'Klidový stav Sál připraven je z operačního cyklu vynechán. Průměrný cyklus je součet průměrných délek doložených fází.',
    ].join(' '),
    metrics: [
      { label: 'Průměrný cyklus', value: `${formatNumber(Math.round(avgCycleDuration))} min`, detail: 'Součet průměrných délek fází' },
      { label: 'Nejdelší fáze', value: `${formatNumber(Math.round(avgStepDurations[longestPhaseIdx] || 0))} min`, detail: workflowSteps[longestPhaseIdx]?.title || 'Bez dat' },
      { label: 'Nejrychlejší fáze', value: `${formatNumber(Math.round(avgStepDurations[shortestPhaseIdx] || 0))} min`, detail: workflowSteps[shortestPhaseIdx]?.title || 'Bez dat' },
      { label: 'Fází cyklu', value: cyclePhaseIndices.length },
      { label: 'Operačních sálů', value: rooms.length },
    ],
    sections: phaseReportView === 'rooms' && dashboardModel ? [{
      view: 'rooms',
      title: 'Průměrné délky fází po sálech',
      description: 'Průměr v minutách z ukončených fází sálu · „—“ fáze není v sále změřená.',
      chart: { kind: 'bars', unit: 'min', description: 'Součet průměrných délek fází', points: dashboardModel.rooms.map(room => ({
        label: room.name, value: room.samples ? room.seconds.reduce((sum, seconds) => sum + (seconds ?? 0), 0) / 60 : null,
      })) },
      columns: [{ label: 'Operační sál' }, { label: 'Fáze' }, { label: 'Průměr (min)', align: 'right' }],
      rows: dashboardModel.rooms.flatMap(room => dashboardModel.phases.map((phase, index) => [
        room.name, phase.title, room.seconds[index] === null ? '—' : formatNumber(room.seconds[index] / 60, 2),
      ])),
    }] : [{
      view: 'cycle',
      title: 'Úplný přehled fází operačního cyklu',
      description: 'Pořadí odpovídá nastavení workflow. Nulové trvání může znamenat chybějící měření nebo délku zaokrouhlenou na nulu; podíly jsou převzaté ze stejného výpočtu jako obrazovka.',
      chart: { kind: 'bars', unit: 'min', description: 'Průměrná délka fáze', points: cyclePhaseIndices.map(index => ({
        label: workflowSteps[index].title, color: workflowSteps[index].color, value: avgStepDurations[index] > 0 ? avgStepDurations[index] : null,
      })) },
      columns: [
        { label: 'Fáze' },
        { label: 'Organizátor' },
        { label: 'Průměrná délka', align: 'right' },
        { label: 'Podíl cyklu', align: 'right' },
        { label: 'Kumulativně', align: 'right' },
        { label: 'Vyhodnocení' },
      ],
      rows: cyclePhaseIndices.map((index, position) => {
        const duration = avgStepDurations[index] || 0;
        return [
          workflowSteps[index].title,
          workflowSteps[index].organizer || '—',
          `${formatNumber(Math.round(duration))} min`,
          `${formatNumber(workflowAgg[index]?.pct || 0)} %`,
          `${formatNumber(Math.round(cumulativeData[position]?.cumulative || 0))} min`,
          duration > 0 && index === longestPhaseIdx ? 'Nejdelší fáze'
            : duration > 0 && index === shortestPhaseIdx ? 'Nejkratší fáze' : 'Standardní průběh',
        ];
      }),
      emptyMessage: 'Nejsou nastavené žádné fáze operačního cyklu.',
    }],
  }, phaseReportView);
  const headerCounts = dashboardModel ? { cycle: dashboardModel.phases.length, rooms: dashboardModel.rooms.length, live: dashboardModel.live.length, reference: 4 } : null;
  const onHeader = dashboard?.onHeader;
  useEffect(() => {
    onHeader?.({ day: calendarSelectionActive ? calendarDay : null, counts: headerCounts });
  }, [onHeader, calendarSelectionActive, calendarDay, JSON.stringify(headerCounts)]);
  useEffect(() => () => onHeader?.({ day: null, counts: null }), [onHeader]);

  if (dashboardModel) return <PhasesDashboard model={dashboardModel} section={dashboard?.section as PhasesSection}
    day={calendarDay} daySelected={calendarSelectionActive} heat={calendarHeat} today={operationalToday()}
    onDayChange={day => { setCalendarDay(day); setCalendarSelectionActive(true); }} />;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[280px_minmax(0,1fr)]">
        <div className="flex flex-col gap-4 xl:order-2">
          <Card className={PHASE_CARD_CLASS}>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[10px] font-medium" style={{ color: C.muted }}>{tr("Fáze")}</p>
                <h2 className="stats-card-title mt-1 text-[16px] font-semibold tracking-tight" style={{ color: C.textHi }}>
                  {tr("Průběh operačního cyklu")}</h2>
                <p className="mt-1 text-[11px]" style={{ color: C.muted }}>
                  {tr("Délky fází, jejich podíl a aktuální rozložení operačních sálů")}</p>
              </div>
              <span className="rounded-md px-3 py-2 text-[11px] font-medium" style={{ color: C.text, background: C.ghost, border: `1px solid ${C.border}` }}>
                {tr("Období: ")}{tr(activePeriodLabel)}
              </span>
            </div>

            <div className="stats-kpi-strip mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
              <KPIBlock label={tr("Průměrný cyklus")} value={`${Math.round(avgCycleDuration)} min`} sublabel="součet průměrných fází" icon={Timer} color={C.accent} />
              <KPIBlock label={tr("Nejdelší fáze")} value={`${Math.round(avgStepDurations[longestPhaseIdx] || 0)} min`} sublabel={workflowSteps[longestPhaseIdx]?.title || 'Bez dat'} icon={Clock} color={C.red} />
              <KPIBlock label={tr("Nejrychlejší fáze")} value={`${Math.round(avgStepDurations[shortestPhaseIdx] || 0)} min`} sublabel={workflowSteps[shortestPhaseIdx]?.title || 'Bez dat'} icon={Zap} color={C.green} />
              <KPIBlock label={tr("Operační sály")} value={String(rooms.length)} sublabel={`${cyclePhaseIndices.filter(index => roomsPerPhase[index] > 0).length} aktivních fází cyklu`} icon={Layers} color={C.purple} />
            </div>
          </Card>

          <Card className={PHASE_CARD_CLASS}>
            <DistributionHeader
              eyebrow="Fáze"
              title={tr("Podíl jednotlivých fází")}
              subtitle={tr("Poměr průměrného času vůči celému operačnímu cyklu")}
              badge={`${cycleWorkflowAgg.filter(item => item.pct > 0).length} měřených fází`}
            />
            <div className="mt-4 grid gap-x-4 gap-y-5 [grid-template-columns:repeat(auto-fit,minmax(150px,1fr))]">
              {tr(cycleWorkflowAgg.filter(item => item.pct > 0).map(item => (
                <div key={`${item.title}-${item.index}`} className="flex min-w-0 flex-col items-center gap-2.5">
                  <DistributionRing
                    segments={[{ name: item.title, cost: item.pct, color: item.color }]}
                    totalValue={100}
                    centerValue={`${Math.round(item.pct)}%`}
                    centerUnit={formatMinutes(avgStepDurations[item.index] || 0)}
                  />
                  <p className="max-w-full truncate text-center text-[12px] font-semibold" style={{ color: C.text }} title={tr(item.title)}>{tr(item.title)}</p>
                  <div className="w-full max-w-[170px] space-y-1">
                    <div className="flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: item.color }} />
                      <span className="min-w-0 flex-1 truncate text-[10px]" style={{ color: C.muted }}>{tr("Podíl cyklu")}</span>
                      <span className="shrink-0 text-[10px] font-semibold tabular-nums" style={{ color: C.text }}>{tr(formatFixed(item.pct, 1))} %</span>
                    </div>
                  </div>
                </div>
              )))}
            </div>
          </Card>

          <Card className={PHASE_CARD_CLASS}>
            <div className="mb-4 flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg" style={{ color: C.accent, background: C.surface2, border: `1px solid ${C.border}` }}>
                  <Layers size={16} />
                </span>
                <div>
                  <h3 className="stats-card-title text-[15px] font-semibold tracking-tight" style={{ color: C.textHi }}>{tr("Timeline operačního cyklu")}</h3>
                  <p className="mt-0.5 text-[10px]" style={{ color: C.muted }}>{tr("Průměrná návaznost a délka fází")}</p>
                </div>
              </div>
              <span className="rounded-md px-2.5 py-1 text-[10px] font-medium" style={{ background: C.ghost, color: C.muted, border: `1px solid ${C.border}` }}>{tr(activePeriodLabel)}</span>
            </div>
            <TimelineGantt workflowSteps={workflowSteps} avgStepDurations={avgStepDurations} />
          </Card>

          <Card className={PHASE_CARD_CLASS}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-medium" style={{ color: C.muted }}>{tr("Evropská referenční praxe")}</p>
                <h3 className="stats-card-title mt-1 text-[15px] font-semibold tracking-tight" style={{ color: C.textHi }}>{tr("Optimální timeline operačního cyklu")}</h3>
                <p className="mt-1 text-[10px]" style={{ color: C.muted }}>{tr("Procesní benchmark pro elektivní provoz; délka samotného výkonu zůstává závislá na typu operace.")}</p>
              </div>
              <span className="rounded-md px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.12em]" style={{ color: C.green, background: `${C.green}0d`, border: `1px solid ${C.green}30` }}>{tr("NHS England 2025")}</span>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
              {tr([
                { order: '01', title: 'Příprava dalšího pacienta', time: '−20 až 0 min', note: 'Probíhá souběžně před uvolněním sálu', color: C.blue },
                { order: '02', title: 'Převzetí pacienta', time: 'čekání max. 5–10 min', note: 'Pacient nemá čekat zbytečně v anesteziologickém prostoru', color: C.cyan },
                { order: '03', title: 'Anesteziologický přechod', time: 'kritická cesta ≈ 10 min', note: 'Další pacient je připraven při návratu anesteziologa', color: C.purple },
                { order: '04', title: 'Operační výkon', time: 'dle výkonu a oboru', note: 'Klinickou délku nelze bezpečně stanovit jedním limitem', color: C.green },
              ].map(item => (
                <div key={item.order} className="relative overflow-hidden rounded-lg p-3" style={INNER_PANEL_STYLE}>
                  <div className="flex items-center gap-2.5">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-[9px] font-mono" style={{ color: item.color, background: C.surface2, border: `1px solid ${C.border}` }}>{tr(item.order)}</span>
                    <p className="text-[10px] font-semibold leading-4" style={{ color: C.textHi }}>{tr(item.title)}</p>
                  </div>
                  <p className="mt-3 text-[14px] font-light tabular-nums" style={{ color: item.color }}>{tr(item.time)}</p>
                  <p className="mt-1 text-[9px] leading-4" style={{ color: C.muted }}>{tr(item.note)}</p>
                </div>
              )))}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2 border-t pt-4" style={{ borderColor: C.border }}>
              <span className="rounded-md px-2.5 py-1 text-[9px] font-medium" style={{ color: C.text, background: C.ghost, border: `1px solid ${C.border}` }}>{tr("Cíl touch-time využití ≥ 85 %")}</span>
              <span className="rounded-md px-2.5 py-1 text-[9px] font-medium" style={{ color: C.text, background: C.ghost, border: `1px solid ${C.border}` }}>{tr("První pacient bez pozdního startu")}</span>
              <a
                href="https://www.england.nhs.uk/long-read/theatres-surgery-and-perioperative-care/"
                target="_blank"
                rel="noreferrer"
                className="ml-auto text-[9px] font-medium underline decoration-white/20 underline-offset-2 hover:decoration-white/50"
                style={{ color: C.muted }}
              >
                {tr("Zdroj a metodika")}</a>
            </div>
          </Card>
        </div>

        <aside className="flex flex-col gap-4 xl:order-1">
          <Card className={PHASE_CARD_CLASS}>
            <div className="relative">
              <div className="flex items-center justify-between gap-3">
                <span className="grid h-8 w-8 place-items-center rounded-lg" style={{ color: C.accent, background: C.surface2, border: `1px solid ${C.border}` }}>
                  <Timer className="h-4 w-4" />
                </span>
                <span className="rounded-md px-2.5 py-1 text-[8px] font-semibold uppercase tracking-[0.1em]" style={{ color: C.muted, border: `1px solid ${C.border}` }}>{tr("reálná data")}</span>
              </div>
              <p className="mt-4 text-[9px] font-semibold uppercase tracking-[0.1em]" style={{ color: C.muted }}>{tr("Průměrný cyklus")}</p>
              <div className="mt-1 flex items-end gap-2">
                <AnimatedCounter value={avgCycleDuration} format={value => Math.round(value).toString()} className="text-[32px] font-semibold leading-none tracking-tight tabular-nums" style={{ color: C.textHi }} />
                <span className="pb-1 text-[11px]" style={{ color: C.muted }}>{tr("minut")}</span>
              </div>
              <p className="mt-2 text-[11px]" style={{ color: C.muted }}>{tr(activePeriodLabel)}{tr(" · naměřené fáze výkonu")}</p>

              <div className="mt-5 flex h-2 overflow-hidden rounded-full" style={{ background: C.ghost }}>
                {tr(cycleWorkflowAgg.filter(item => item.pct > 0).map(item => (
                  <span key={`${item.title}-${item.index}`} style={{ width: `${item.pct}%`, background: item.color }} title={t("{0}: {1} %", tr(item.title), tr(item.pct))} />
                )))}
              </div>
              <div className="mt-4 space-y-2.5">
                {tr([...cycleWorkflowAgg]
                  .sort((a, b) => b.pct - a.pct)
                  .slice(0, 4)
                  .map(item => (
                    <div key={`${item.title}-${item.index}`} className="flex items-center gap-2.5">
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: item.color }} />
                      <span className="min-w-0 flex-1 truncate text-[10px]" style={{ color: C.muted }}>{tr(item.title)}</span>
                      <span className="text-[11px] font-semibold tabular-nums" style={{ color: C.textHi }}>{tr(item.pct)} %</span>
                    </div>
                  )))}
              </div>
            </div>
            <div className="relative mt-5 space-y-2.5 border-t pt-4" style={{ borderColor: C.border }}>
              {tr([
                ['Nejdelší fáze', workflowSteps[longestPhaseIdx]?.title || '–'],
                ['Nejkratší fáze', workflowSteps[shortestPhaseIdx]?.title || '–'],
                ['Počet fází', String(cyclePhaseIndices.length)],
                ['Počet sálů', String(rooms.length)],
              ].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between gap-3">
                  <span className="text-[11px]" style={{ color: C.muted }}>{tr(label)}</span>
                  <span className="max-w-[145px] truncate text-[11px] font-semibold" style={{ color: C.textHi }} title={tr(value)}>{tr(value)}</span>
                </div>
              )))}
            </div>
          </Card>

          <div className="print-hide">
            <GlassCalendar
              value={calendarDay}
              onChange={day => {
                setCalendarDay(day);
                setCalendarSelectionActive(true);
              }}
              heat={calendarHeat}
              accent={C.blue}
            />
            {tr(calendarSelectionActive && (
              <button
                type="button"
                onClick={() => setCalendarSelectionActive(false)}
                className="mt-2 w-full rounded-lg px-3 py-2 text-[10px] font-medium transition-colors hover:bg-white/5"
                style={{ color: C.text, background: C.surface2, border: `1px solid ${C.border}` }}
              >
                {tr("Zobrazit celé období")}</button>
            ))}
          </div>
        </aside>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className={PHASE_CARD_CLASS} icon={BarChart3} title={tr("Trvání jednotlivých fází")} subtitle={tr("Průměr v minutách")} accent={C.blue}>
          <div className="mt-3 rounded-lg p-3" style={INNER_PANEL_STYLE}>
            <ResponsiveContainer width="100%" height={190} minWidth={0} minHeight={0}>
              <BarChart data={barChartData} layout="vertical" margin={{ top: 0, right: 12, bottom: 0, left: 58 }} barSize={13}>
                <CartesianGrid stroke={C.ghost} strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" stroke={C.ghost} fontSize={9} tickLine={false} axisLine={false} tickFormatter={tr} />
                <YAxis type="category" dataKey="fullName" stroke={C.ghost} fontSize={8} tickLine={false} axisLine={false} width={54} tickFormatter={tr} />
                <Tooltip {...TIP} formatter={localizeFormatter((value: number) => [`${Math.round(value)} min`, 'Trvání'])} labelFormatter={tr} />
                <Bar dataKey="duration" radius={[0, 5, 5, 0]}>
                  {tr(barChartData.map((entry, index) => <Cell key={index} fill={entry.color} />))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className={PHASE_CARD_CLASS} icon={Timer} title={tr("Kumulativní průběh")} subtitle={tr("Nárůst času během cyklu")} accent={C.cyan}>
          <div className="mt-3 rounded-lg p-3" style={INNER_PANEL_STYLE}>
            <ResponsiveContainer width="100%" height={190} minWidth={0} minHeight={0}>
              <AreaChart data={cumulativeData} margin={{ top: 8, right: 8, bottom: 0, left: -14 }}>
                <defs>
                  <linearGradient id="cumGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={C.accent} stopOpacity={0.3} />
                    <stop offset="100%" stopColor={C.accent} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke={C.ghost} strokeDasharray="3 3" />
                <XAxis dataKey="name" stroke={C.ghost} fontSize={8} tickLine={false} axisLine={false} tickFormatter={tr} />
                <YAxis stroke={C.ghost} fontSize={9} tickLine={false} axisLine={false} tickFormatter={tr} />
                <Tooltip {...TIP} formatter={localizeFormatter((value: number) => [`${Math.round(value)} min`, 'Kumulativně'])} labelFormatter={tr} />
                <Area type="monotone" dataKey="cumulative" stroke={C.accent} strokeWidth={2} fill="url(#cumGradient)" dot={{ fill: C.accent, strokeWidth: 0, r: 3 }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className={PHASE_CARD_CLASS} icon={Layers} title={tr("Nejvýznamnější fáze")} subtitle={tr("Pořadí podle podílu cyklu")} accent={C.purple}>
          <div className="mt-4 space-y-3">
            {tr([...cycleWorkflowAgg]
              .sort((a, b) => b.pct - a.pct)
              .slice(0, 5)
              .map((item, rank) => (
                <div key={`${item.title}-${item.index}`} className="flex items-center gap-3">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-[9px] font-semibold tabular-nums" style={{ color: item.color, background: C.surface2, border: `1px solid ${C.border}` }}>{tr(String(rank + 1).padStart(2, '0'))}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-3">
                      <span className="truncate text-[10px] font-medium" style={{ color: C.text }}>{tr(item.title)}</span>
                      <span className="shrink-0 text-[10px] font-semibold tabular-nums" style={{ color: C.textHi }}>{tr(item.pct)} %</span>
                    </div>
                    <div className="mt-1.5 h-1 overflow-hidden rounded-full" style={{ background: C.ghost }}>
                      <div className="h-full rounded-full" style={{ width: `${item.pct}%`, background: item.color }} />
                    </div>
                  </div>
                </div>
              )))}
          </div>
        </Card>
      </div>

      <Card className={PHASE_CARD_CLASS}>
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h3 className="stats-card-title text-[15px] font-semibold tracking-tight" style={{ color: C.textHi }}>{tr("Přehled jednotlivých fází")}</h3>
            <p className="mt-0.5 text-[10px]" style={{ color: C.muted }}>{tr("Délka, podíl cyklu a počet sálů v každé fázi")}</p>
          </div>
          <span className="rounded-md px-2.5 py-1 text-[10px] font-medium tabular-nums" style={{ color: C.text, background: C.ghost, border: `1px solid ${C.border}` }}>{tr(cyclePhaseIndices.length)}{tr(" fází")}</span>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {tr(cyclePhaseIndices.map(index => {
            const step = workflowSteps[index];
            return (
            <PhaseCard
              key={step.name}
              step={step}
              duration={avgStepDurations[index] || 0}
              pct={workflowAgg[index]?.pct || 0}
              isBottleneck={index === longestPhaseIdx && avgStepDurations[index] > 0}
              roomsInPhase={roomsPerPhase[index]}
              totalRooms={rooms.length}
            />
            );
          }))}
        </div>
      </Card>

      <Card className={PHASE_CARD_CLASS}>
        <div className="mb-4 flex items-center gap-2.5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg" style={{ color: C.blue, background: C.ghost, border: `1px solid ${C.border}` }}><Layers className="h-4 w-4" /></span>
          <div>
            <h3 className="stats-card-title text-[15px] font-semibold tracking-tight" style={{ color: C.textHi }}>{tr("Podrobná evidence fází")}</h3>
            <p className="mt-0.5 text-[10px]" style={{ color: C.muted }}>{tr("Úplné pořadí, naměřené časy a aktuální stav sálů")}</p>
          </div>
        </div>
        <div className="overflow-x-auto rounded-lg" style={INNER_PANEL_STYLE}>
          <table className="w-full min-w-[680px] text-xs">
            <thead>
              <tr style={{ background: C.ghost }}>
                {tr(['Fáze', 'Trvání', 'Podíl', 'Sály', 'Vyhodnocení'].map((label, index) => (
                  <th key={label} className={`px-3 py-2.5 text-[9px] font-bold uppercase tracking-[0.12em] ${index === 0 ? 'text-left' : index === 4 ? 'text-center' : 'text-right'}`} style={{ color: C.faint }}>{tr(label)}</th>
                )))}
              </tr>
            </thead>
            <tbody>
              {tr(cyclePhaseIndices.map((index, phasePosition) => {
                const step = workflowSteps[index];
                const duration = avgStepDurations[index] || 0;
                const pct = workflowAgg[index]?.pct || 0;
                const isBottleneck = index === longestPhaseIdx && duration > 0;
                const isFastest = index === shortestPhaseIdx && duration > 0;
                return (
                  <tr key={step.name} style={{ borderTop: `1px solid ${C.border}` }}>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-2.5">
                        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-[9px] font-mono" style={{ color: step.color, background: `${step.color}14`, border: `1px solid ${step.color}28` }}>{tr(String(phasePosition + 1).padStart(2, '0'))}</span>
                        <span className="font-medium" style={{ color: C.textHi }}>{tr(step.title)}</span>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-semibold tabular-nums" style={{ color: step.color }}>{tr(Math.round(duration))}{tr(" min")}</td>
                    <td className="px-3 py-3 text-right tabular-nums" style={{ color: C.muted }}>{tr(pct)} %</td>
                    <td className="px-3 py-3 text-right tabular-nums" style={{ color: C.text }}>{tr(roomsPerPhase[index])}</td>
                    <td className="px-3 py-3 text-center">
                      {tr(isBottleneck ? (
                        <span className="inline-flex rounded-full px-2 py-0.5 text-[9px] font-bold" style={{ background: `${C.red}15`, color: C.red }}>{tr("Nejdelší fáze")}</span>
                      ) : isFastest ? (
                        <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-bold" style={{ background: `${C.green}15`, color: C.green }}><CheckCircle2 size={9} />{tr(" Nejkratší fáze")}</span>
                      ) : <span className="text-[9px]" style={{ color: C.muted }}>{tr("Standardní průběh")}</span>)}
                    </td>
                  </tr>
                );
              }))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
