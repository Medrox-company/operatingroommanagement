import { getAppLocale } from './i18n/language';
import { tr } from './i18n/translate';
import { DAY_COURSE_METRICS, courseHours, coursePlace, courseRange, type CourseSpan, type DayCourseMetrics } from './statistics-day-course';
import { entryErrorSections, type RoomEntryErrors } from './statistics-entry-errors';
import { PAUSE_LABEL, UNRECORDED_LABEL, type PhaseColumn } from './statistics-room-operations';
import type { DayCourseRoom } from '../components/statistics/OverviewDayCourse';
import type { RoomMetricsRow } from '../components/statistics/RoomMetricsTable';
import type { StatisticsReport, StatisticsReportRoomPhases, StatisticsReportSection } from './statistics-print';

export type StatisticsDayView = 'rooms' | 'summary' | 'metrics' | 'errors';
export type StatisticsDayReportView = StatisticsDayView | 'all';

type TimelinePlacement = NonNullable<ReturnType<typeof coursePlace>>;
type TimelineMark = TimelinePlacement & { label: string; color?: string; pattern?: 'pause' | 'uncertain' | 'clean' };

export interface StatisticsReportTimeline {
  ticks: { label: string; at: number; midnight: boolean }[];
  repeatedHour?: boolean;
  metricColumns?: typeof DAY_COURSE_METRICS;
  legend: Pick<TimelineMark, 'label' | 'color' | 'pattern'>[];
  rooms: {
    name: string;
    schedule: string;
    working: TimelinePlacement | null;
    cycles: TimelineMark[];
    phases: TimelineMark[];
    metrics?: DayCourseMetrics;
  }[];
}

interface DayReportData {
  view: StatisticsDayReportView;
  day: CourseSpan;
  dayLabel: string;
  context: string;
  metrics: StatisticsReport['metrics'];
  rooms: DayCourseRoom[];
  roomMetrics: RoomMetricsRow[];
  phaseShares: { label: string; detail: string; percent: number; color: string }[];
  roomPhaseShares?: ReadonlyMap<string, StatisticsReportRoomPhases['phases']>;
  phaseNote: string;
  errors: RoomEntryErrors[];
  columns: PhaseColumn[];
}

const clock = (ms: number) => new Date(ms).toLocaleTimeString(getAppLocale(), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const dateAndTime = (ms: number | undefined) => ms === undefined ? '—' : new Date(ms).toLocaleString(getAppLocale(), {
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', timeZoneName: 'shortOffset',
});

/** Keep estimates used to draw a live UI out of exported timestamps. */
function dayOperations(rooms: DayCourseRoom[]) {
  return rooms.flatMap(room => room.operations.map((operation, index) => {
    const start = operation.missingStart ? undefined : operation.startMs;
    const end = operation.recordedEndMs;
    const phases = (operation.segments ?? []).flatMap(segment => {
      const label = segment.label?.split(' · ')[0] || 'Fáze';
      if (label === UNRECORDED_LABEL || segment.startMs === undefined || segment.value <= 0) return [];
      return [{ startMs: segment.startMs, endMs: segment.startMs + segment.value, label, color: segment.color }];
    });
    const spanStart = Math.min(start ?? Infinity, ...phases.map(phase => phase.startMs));
    const spanEnd = Math.max(end ?? -Infinity, ...phases.map(phase => phase.endMs));
    const span = Number.isFinite(spanStart) && spanEnd > spanStart ? { startMs: spanStart, endMs: spanEnd } : null;
    const notes = [
      ...(start === undefined ? ['Chybí zahájení'] : []),
      ...(end === undefined ? [operation.running ? 'Probíhá' : 'Chybí ukončení'] : []),
      ...(!phases.length ? [UNRECORDED_LABEL] : []),
    ].map(note => tr(note));
    return { room, number: index + 1, start, end, phases, span, notes, zeroPhases: operation.zeroPhases };
  }));
}

const phasePattern = (label: string): TimelineMark['pattern'] => label === PAUSE_LABEL ? 'pause'
  : label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().includes('uklid') ? 'clean' : undefined;

function makeTimeline(rooms: DayCourseRoom[], operations: ReturnType<typeof dayOperations>, day: CourseSpan): StatisticsReportTimeline | undefined {
  const range = courseRange([...rooms.flatMap(room => room.working ?? []), ...operations.flatMap(operation => operation.span ?? [])], day);
  if (!range) return undefined;
  const legend = new Map<string, StatisticsReportTimeline['legend'][number]>();
  const byRoom = new Map<string, typeof operations>();
  for (const operation of operations) {
    const group = byRoom.get(operation.room.id);
    if (group) group.push(operation);
    else byRoom.set(operation.room.id, [operation]);
  }
  if (rooms.some(room => room.working && coursePlace(room.working, range))) legend.set('working', { label: 'Pracovní doba', color: '#cbd5e1' });
  const tracks = rooms.map(room => {
    const cycles: TimelineMark[] = [];
    const phases: TimelineMark[] = [];
    for (const operation of byRoom.get(room.id) ?? []) {
      const place = operation.span && coursePlace(operation.span, range);
      if (!place) continue;
      const uncertain = operation.start === undefined || operation.end === undefined;
      const label = uncertain ? 'Neúplný výkon' : 'Výkon';
      const pattern = uncertain ? 'uncertain' : undefined;
      if (uncertain || !operation.phases.length) legend.set(label, { label, pattern, color: '#64748b' });
      cycles.push({ ...place, label: operation.notes.join(' · ') || label, pattern });
      for (const phase of operation.phases) {
        const position = coursePlace(phase, range);
        if (!position) continue;
        const mark = { label: phase.label, color: phase.color, pattern: phasePattern(phase.label) };
        legend.set(phase.label, mark);
        phases.push({ ...position, ...mark });
      }
    }
    return {
      name: room.name,
      schedule: room.working ? `${clock(room.working.startMs)}–${clock(room.working.endMs)}` : 'Bez rozpisu',
      working: room.working && coursePlace(room.working, range),
      cycles, phases, metrics: room.metrics,
    };
  });
  const hours = courseHours(range);
  const repeatIndex = hours.findIndex((hour, index) => index > 0
    && new Date(hour).getHours() === new Date(hours[index - 1]).getHours());
  return {
    repeatedHour: repeatIndex > 0 || undefined,
    metricColumns: DAY_COURSE_METRICS,
    ticks: hours.map((hour, index) => {
      const midnight = new Date(hour).getHours() === 0;
      const time = clock(hour);
      const hourLabel = midnight || hours.length < 15 ? time : time.slice(0, 2);
      const suffix = repeatIndex < 0 ? '' : index === repeatIndex - 1 ? 'a' : index === repeatIndex ? 'b' : '';
      return { label: hourLabel + suffix, midnight, at: (hour - range.startMs) / (range.endMs - range.startMs) * 100 };
    }),
    legend: [...legend.values()], rooms: tracks,
  };
}

const numeric = (label: string) => ({ label, align: 'right' as const });

export function buildStatisticsDayReport(data: DayReportData): StatisticsReport {
  const { view, day, rooms, roomMetrics, phaseShares } = data;
  const all = view === 'all';
  const showRooms = all || view === 'rooms';
  const showSummary = all || view === 'summary';
  const report: StatisticsReport = {
    view,
    presentation: 'compact',
    periodLabel: `${data.dayLabel} · 07:00–07:00`,
    requiredHistoryFrom: new Date(day.startMs).toISOString(),
    context: data.context,
    metrics: data.metrics,
    sections: [],
  };

  if (view === 'errors') {
    report.sections = entryErrorSections(data.errors, data.columns, data.dayLabel, false);
    if (data.errors.some(room => room.phaseErrors || room.cycleErrors)) {
      report.sections[0].chart = {
        kind: 'bars', unit: '', description: 'Chybná zadání podle sálu',
        points: data.errors.filter(room => room.cycles > 0).map(room => ({ label: room.name, value: room.phaseErrors + room.cycleErrors })),
      };
    }
    return report;
  }

  const roomSection: StatisticsReportSection = {
    title: all ? 'Sály' : showRooms ? 'Výkony podle sálů' : 'Provozní metriky jednotlivých sálů',
    chart: all ? undefined : showRooms
      ? { kind: 'bars', unit: '', points: roomMetrics.map(room => ({ label: room.name, value: room.operations })) }
      : { kind: 'bars', unit: '%', description: 'Využití kapacity', points: roomMetrics.map(room => ({ label: room.name, value: room.utilization })) },
    columns: [{ label: 'Operační sál' }, { label: 'Pracovní doba' }, numeric('Výkony'), numeric('Využití')],
    rows: roomMetrics.map(room => [room.name, room.workingHours, room.operations, room.utilization === null ? '—' : `${room.utilization} %`]),
  };
  if (!showRooms) {
    roomSection.columns.push(numeric('Aktivní čas (min)'), numeric('Kapacita (min)'), numeric('Pauza (min)'), numeric('Přesah (min)'));
    roomSection.rows.forEach((row, i) => {
      const room = roomMetrics[i];
      row.push(room.activeMinutes, room.capacityMinutes ?? '—', room.pausedMinutes, room.overtimeMinutes ?? '—');
    });
  }
  report.sections.push(roomSection);

  if (view === 'metrics') return report;
  const operations = dayOperations(rooms);
  if (showSummary) {
    report.sections.unshift({
      title: all ? 'Souhrn dne' : 'Fáze operačního cyklu ve vybraném dni',
      description: data.phaseNote,
      chart: { kind: all ? 'stacked' : 'bars', unit: '%', points: phaseShares.map(phase => ({ label: phase.label, value: phase.percent, color: phase.color })) },
      columns: [{ label: 'Fáze' }, numeric('Naměřený čas'), numeric('Podíl času')],
      rows: phaseShares.map(phase => [phase.label, phase.detail, `${phase.percent.toLocaleString(getAppLocale(), { maximumFractionDigits: 1 })} %`]),
    });
    report.timeline = makeTimeline(rooms, operations, day);
  }
  const metricsByRoom = new Map(rooms.map(room => [room.id, room.metrics]));
  const courseColumn = ({ label, unit }: (typeof DAY_COURSE_METRICS)[number]) => numeric(`${tr(label)} (${tr(unit)})`);
  if (all) {
    report.sections.push({
      title: 'Časové metriky',
      description: 'Efektivita je podíl času cyklů v uplynulé pracovní době. Prostoje měří část pracovní doby mimo cykly. Pauzy jsou zaznamenané pauzy sálu.',
      columns: [{ label: 'Operační sál' }, numeric('Aktivní čas (min)'), numeric('Kapacita (min)'), numeric('Přesah (min)'),
        ...DAY_COURSE_METRICS.map(courseColumn)],
      rows: roomMetrics.map(room => [room.name, room.activeMinutes, room.capacityMinutes ?? '—', room.overtimeMinutes ?? '—',
        ...DAY_COURSE_METRICS.map(({ key }) => metricsByRoom.get(room.id)?.[key] ?? '—')]),
    }, {
      title: 'Chybná zadání',
      description: 'Součet chybných fází a vad celých cyklů. Pomlčka označuje sál bez zaznamenaného cyklu.',
      columns: [{ label: 'Operační sál' }, numeric('Počet chybných zadání')],
      rows: data.errors.map(room => [room.name, room.cycles > 0 ? room.phaseErrors + room.cycleErrors : '—']),
    });
  }
  const csvOverview = report.sections.map(section => {
    if (view !== 'summary' || section !== roomSection) return section;
    const columns = DAY_COURSE_METRICS.slice(0, 2);
    return { ...roomSection, columns: [...roomSection.columns, ...columns.map(courseColumn)],
      rows: roomSection.rows.map((row, index) => [...row,
        ...columns.map(({ key }) => metricsByRoom.get(roomMetrics[index].id)?.[key] ?? '—')]),
    };
  });
  if (showRooms) {
    const operationsByRoom = new Map(roomMetrics.map(room => [room.id, room.operations]));
    report.sections.push({
      title: 'Výkony jednotlivých sálů',
      description: 'Délka pruhu odpovídá celkovému naměřenému času. Barvy rozlišují jednotlivé fáze.',
      columns: [], rows: [],
      roomPhaseCharts: rooms.map(room => ({ name: room.name, operations: operationsByRoom.get(room.id) ?? null,
        phases: data.roomPhaseShares?.get(room.id) ?? [],
      })),
    });
  }
  report.csvSections = [...csvOverview, {
    title: 'Výkony jednotlivých sálů',
    columns: [{ label: 'Operační sál' }, numeric('Pořadí výkonu v sále'), { label: 'Zahájení' }, { label: 'Ukončení' }, { label: 'Stav záznamu' }],
    rows: operations.map(operation => [operation.room.name, operation.number, dateAndTime(operation.start), dateAndTime(operation.end), operation.notes.join(' · ') || '—']),
  }, {
    title: showSummary ? 'Průběh dne' : 'Časy jednotlivých fází',
    columns: [{ label: 'Operační sál' }, numeric('Pořadí výkonu v sále'), { label: 'Fáze' }, { label: 'Začátek' }, { label: 'Konec' }, numeric('Délka (s)')],
    rows: operations.flatMap(operation => [
      ...operation.phases.map(phase => [operation.room.name, operation.number, phase.label, dateAndTime(phase.startMs), dateAndTime(phase.endMs), (phase.endMs - phase.startMs) / 1_000]),
      ...(operation.zeroPhases ?? []).map(phase => [operation.room.name, operation.number, phase.name, dateAndTime(phase.startMs), dateAndTime(phase.startMs), 0]),
    ]),
  }];
  return report;
}
