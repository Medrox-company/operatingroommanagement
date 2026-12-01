'use client';
// i18n-presentation-enabled
import { t, tr } from '../../lib/i18n/translate';
import { useAppLanguage } from '../../contexts/LanguageContext';
import React, { useMemo, useState } from 'react';
import type { OperatingRoom } from '../../types';
import type { CurrentRoomSpecialty } from '../../lib/room-specialty';
import type { WorkflowStatus } from '../../contexts/WorkflowStatusesContext';
import { liveTimelineCycle } from '../../lib/timeline-visible-range';
import './timeline-levels.css';

type CompletedCycle = NonNullable<OperatingRoom['completedOperations']>[number];
type HistoryEntry = { stepIndex: number; startedAt: string; color?: string; stepName?: string };
export type TimelineStatusFilter = 'all' | 'active' | 'free' | 'attention';

interface LevelsRow {
  id: string;
  operations: number;
  utilizationPct: number;
  utilizationAvailable: boolean;
  phases: { stepIndex: number; name: string; color: string; ms: number }[];
  dailyMetrics?: { idleMinutes: number | null; efficiency: number | null };
}

export interface TimelineLevelsProps {
  rooms: OperatingRoom[];
  activeStatuses: WorkflowStatus[];
  currentTime: Date;
  dayWindowStartMs: number;
  /** Souhrny dne ze všech sálů — stejná měření jako v přehledu dne a Statistikách. */
  rows: LevelsRow[];
  totals: { operations: number; occupiedMinutes: number; workingMinutes: number; utilizationPct: number; utilizationAvailable?: boolean };
  statusFilter: TimelineStatusFilter;
  setStatusFilter: (filter: TimelineStatusFilter) => void;
  getRemainingTime: (room: OperatingRoom) => string;
  openLiveRoom: (roomOrId: OperatingRoom | string) => void;
  openCompletedCycle: (room: OperatingRoom, cycle: CompletedCycle) => void;
  setStatsRoomId: React.Dispatch<React.SetStateAction<string | null>>;
  /** Plánované obory sálu z rozpisu (dopoledne / odpoledne / celý den). */
  currentSpecialties: Map<string, CurrentRoomSpecialty[]>;
}

/** Plánované obsazení sálu: dopoledne a odpoledne. Sál bez oboru nekreslí nic. */
function LevelsSpecialty({ specialties }: { specialties?: CurrentRoomSpecialty[] }) {
  const fullDay = specialties?.find(item => item.dayPart === 'FULL_DAY');
  const morning = fullDay ?? specialties?.find(item => item.dayPart === 'AM');
  const afternoon = fullDay ?? specialties?.find(item => item.dayPart === 'PM');
  if (!morning && !afternoon) return null;
  const slots = [
    { part: 'DOPOL.', title: 'Dopoledne', specialty: morning },
    { part: 'ODPOL.', title: 'Odpoledne', specialty: afternoon },
  ];
  return <span className="timeline-levels-spec" aria-label={tr('Rozdělení operačních oborů během dne')}>
    {slots.map(({ part, title, specialty }) => {
      const label = specialty ? `${specialty.name}, ${tr(title).toLowerCase()}` : t('{0} bez oboru', tr(title));
      return <span key={part} title={label} aria-label={label}
        style={specialty ? { '--spec': specialty.color } as React.CSSProperties : undefined}>
        <b>{specialty?.shortCode || '—'}</b>
      </span>;
    })}
  </span>;
}

const HOUR = 3_600_000;
const PAUSE_COLOR = '#0e7490';
const FILTERS: { key: TimelineStatusFilter; label: string }[] = [
  { key: 'all', label: 'Vše' }, { key: 'active', label: 'Aktivní' }, { key: 'free', label: 'Volné' }, { key: 'attention', label: 'Pozor' },
];

const clock = (ms: number) => { const d = new Date(ms); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
const duration = (minutes: number) => {
  const m = Math.max(0, Math.round(minutes));
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
};
/** „+1h 05m" / „-0h 12m" z getRemainingTime → čitelný zbytek a příznak překročení. */
const remaining = (value: string) => {
  const match = /^([+-])(\d+)h (\d+)m$/.exec(value);
  if (!match) return null;
  return { over: match[1] === '-', text: duration(+match[2] * 60 + +match[3]) };
};

/** Čísla plným písmem, jednotky drobně — jako hodnoty ve Výkonnosti. */
const withUnits = (text: string) => text.split(/(\d+)/).filter(Boolean).map((part, index) => /\d/.test(part) ? part : <em key={index}>{part}</em>);

/** Pásma efektivity shodná s buňkou tmavé časové osy (TimelineUtilizationCell). */
const efficiencyBand = (pct: number | null) => pct === null ? undefined : pct >= 80 ? 'high' : pct >= 65 ? 'medium' : 'low';

interface Segment { key: string; start: number; end: number; color: string; name: string; cycle?: CompletedCycle; live?: boolean }

/**
 * Světlý vzhled živé časové osy „Hladiny" (jen počítač).
 * Každý sál je vodorovný pruh dne: čas plyne zleva doprava od 7:00, pruh se plní fázemi
 * v barvách nemocnice tak, jak skutečně proběhly. Odhad konce probíhajícího výkonu nese stopka
 * s kroužkem, „teď" je svislá linie přes všechny sály. Grafický jazyk přebírá měsíční trend
 * ve Výkonnosti. Pouze reálná data z databáze; chybějící hodnota se zobrazí jako „—".
 */
export function TimelineLevels({
  rooms, activeStatuses, currentTime, dayWindowStartMs, rows, totals, statusFilter, setStatusFilter,
  getRemainingTime, openLiveRoom, openCompletedCycle, setStatsRoomId, currentSpecialties,
}: TimelineLevelsProps) {
  const language = useAppLanguage();
  const percentFormat = useMemo(() => new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 1 }), [language]);
  const now = currentTime.getTime();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const rowById = useMemo(() => new Map(rows.map(row => [row.id, row])), [rows]);

  const columns = useMemo(() => {
    const colorOf = (entry: HistoryEntry) => activeStatuses[entry.stepIndex]?.accent_color || activeStatuses[entry.stepIndex]?.color || entry.color || '#6b7280';
    const nameOf = (entry: HistoryEntry) => activeStatuses[entry.stepIndex]?.name || entry.stepName || tr('Fáze');
    return rooms.map(room => {
      const segments: Segment[] = [];
      const add = (history: HistoryEntry[] | undefined, start: number, end: number, cycle?: CompletedCycle, live?: boolean) => {
        const list = history && history.length > 0 ? history : [{ stepIndex: live ? room.currentStepIndex : 1, startedAt: new Date(start).toISOString() }];
        list.forEach((entry, index) => {
          const s = Math.max(start, Date.parse(entry.startedAt), dayWindowStartMs);
          const e = Math.min(end, index + 1 < list.length ? Date.parse(list[index + 1].startedAt) : end);
          if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) return;
          segments.push({ key: `${cycle?.startedAt ?? 'live'}-${index}`, start: s, end: e, color: colorOf(entry), name: nameOf(entry), cycle, live });
        });
      };
      for (const cycle of room.completedOperations ?? []) {
        const s = Date.parse(cycle.startedAt), e = Date.parse(cycle.endedAt);
        if (Number.isFinite(s) && Number.isFinite(e) && e > dayWindowStartMs && s < now) add(cycle.statusHistory, s, Math.min(e, now), cycle);
      }
      const cycle = liveTimelineCycle(room, now);
      const hasEstimate = !!(room.estimatedEndTime || room.currentProcedure?.estimatedDuration);
      if (cycle) add(room.statusHistory, cycle.startMs, now, undefined, true);
      segments.sort((a, b) => a.start - b.start);
      const current = activeStatuses[Math.max(0, Math.min(room.currentStepIndex, activeStatuses.length - 1))];
      return {
        room, segments, cycle,
        estimateEnd: cycle && hasEstimate && cycle.endMs > now ? cycle.endMs : null,
        phaseName: room.isPaused ? tr('Pauza') : current?.name || '—',
        phaseColor: room.isPaused ? PAUSE_COLOR : current?.accent_color || current?.color || '#6b7280',
        rest: cycle ? remaining(getRemainingTime(room)) : null,
      };
    });
  }, [rooms, activeStatuses, now, dayWindowStartMs, getRemainingTime]);

  // Vodorovné měřítko: od 7:00 do celé hodiny za nejpozdějším údajem (aspoň 6 h, nejvýš 24 h).
  const last = Math.max(now + HOUR, dayWindowStartMs + 6 * HOUR,
    ...columns.map(column => Math.max(column.estimateEnd ?? 0, ...column.segments.map(segment => segment.end))));
  const endMs = Math.min(dayWindowStartMs + 24 * HOUR, Math.ceil((last - dayWindowStartMs) / HOUR) * HOUR + dayWindowStartMs);
  const span = endMs - dayWindowStartMs;
  const step = span > 12 * HOUR ? 2 : 1;
  const ticks = Array.from({ length: Math.floor(span / HOUR / step) + 1 }, (_, index) => dayWindowStartMs + index * step * HOUR);
  if (ticks[ticks.length - 1] !== endMs) ticks.push(endMs);
  // Půlhodiny jen tam, kde je mezi hodinami dost místa.
  const halfTicks = step === 1 && span <= 10 * HOUR ? ticks.slice(0, -1).map(tick => tick + HOUR / 2) : [];
  const hourLines = Array.from({ length: Math.floor(span / HOUR) + 1 }, (_, index) => dayWindowStartMs + index * HOUR);
  const at = (ms: number) => Math.min(100, Math.max(0, (ms - dayWindowStartMs) / span * 100));
  const nowPct = at(now);
  const showNow = nowPct > 0 && nowPct < 100;

  const running = rooms.filter(room => room.currentStepIndex > 0 && !room.isPaused).length;
  const idleKnown = rows.filter(row => typeof row.dailyMetrics?.idleMinutes === 'number');
  const idle = idleKnown.reduce((sum, row) => sum + (row.dailyMetrics!.idleMinutes as number), 0);
  const utilizationAvailable = totals.workingMinutes > 0 && totals.utilizationAvailable !== false;
  const utilizationDetail = utilizationAvailable
    ? t('{0} z {1}', duration(totals.occupiedMinutes), duration(totals.workingMinutes))
    : tr(totals.workingMinutes > 0 ? 'Čeká na úplné záznamy cyklů' : 'Pracovní doba není nastavena');
  // Výchozí stav je bez výběru; sál vybere až uživatel (opakovaným klepnutím výběr zruší).
  const selected = selectedId ? columns.find(column => column.room.id === selectedId) : undefined;
  const selectedRow = selected ? rowById.get(selected.room.id) : undefined;
  const hovered = columns.find(column => column.room.id === hoverId);
  const hoverIndex = hovered ? columns.indexOf(hovered) : -1;
  const phaseDistribution = useMemo(() => {
    const map = new Map<number, LevelsRow['phases'][number]>();
    let totalMs = 0;
    for (const row of rows) for (const phase of row.phases) {
      if (!Number.isFinite(phase.ms) || phase.ms <= 0) continue;
      const item = map.get(phase.stepIndex);
      if (item) item.ms += phase.ms;
      else map.set(phase.stepIndex, { ...phase });
      totalMs += phase.ms;
    }
    const phases = [...map.values()].sort((a, b) => a.stepIndex - b.stepIndex);
    let elapsedMs = 0;
    const stops = phases.map(phase => {
      const start = elapsedMs / totalMs * 100;
      elapsedMs += phase.ms;
      return `${phase.color} ${start}% ${elapsedMs / totalMs * 100}%`;
    });
    const fill = phases.length > 1 ? `conic-gradient(${stops.join(', ')})` : phases[0]?.color;
    return { totalMs, phases, fill };
  }, [rows]);
  const selectedPhases = selectedRow?.phases ?? [];
  const selectedMax = Math.max(1, ...selectedPhases.map(phase => phase.ms));

  return <div className="timeline-levels">
    <div className="timeline-levels-main">

      <section className="timeline-levels-card timeline-levels-chart-card" aria-label={tr('Průběh dne')}>
        <div className="timeline-levels-scroll">
          <div className="timeline-levels-chart" style={{ '--lv-room-count': Math.max(1, columns.length), '--lv-now': `${nowPct}%` } as React.CSSProperties} onPointerLeave={() => setHoverId(null)}>
            <div className="timeline-levels-rail-heading">
              <div className="timeline-levels-filters" role="group" aria-label={tr('Filtr sálů')}>
                {FILTERS.map(filter => <button key={filter.key} type="button" aria-pressed={statusFilter === filter.key}
                  onClick={() => setStatusFilter(filter.key)}>{tr(filter.label)}</button>)}
              </div>
            </div>
            <div className="timeline-levels-axis" aria-hidden="true">
              {halfTicks.map(tick => <i key={tick} className="timeline-levels-axis-minor" style={{ left: `${at(tick)}%` }} />)}
              {ticks.map((tick, index) => <span key={tick} className="timeline-levels-axis-tick"
                data-axis-end={tick === endMs || undefined}
                data-near-end={tick < endMs && endMs - tick < step * HOUR || undefined}
                data-compact-end-gap={tick < endMs && endMs - tick < span / 4 || undefined}
                data-current={tick <= now && now < (ticks[index + 1] ?? endMs) || undefined}
                // Popisek hodiny těsně u štítku „teď“ se skryje, oba jsou ve stejné výšce.
                data-near-now={showNow && Math.abs(tick - now) < step * HOUR * .6 || undefined}
                style={{ left: `${at(tick)}%` }}>
                <span className="timeline-levels-axis-label">{clock(tick).padStart(5, '0')}</span>
              </span>)}
              {showNow && <>
                <i className="timeline-levels-axis-pin" />
                <time className="timeline-levels-axis-clock" dateTime={currentTime.toISOString()}>{clock(now).padStart(5, '0')}</time>
              </>}
            </div>
            <div className="timeline-levels-heads" aria-hidden="true">
              <span>{tr('Zbývá')}<em>{tr('čas')}</em></span>
              <span title={tr('Efektivita: podíl cyklů v uplynulé pracovní době')}>{tr('Efektivita')}<em>%</em></span>
              <span title={tr('Prostoje: minuty uplynulé pracovní doby bez aktivního statusu')}>{tr('Prostoje')}<em>{tr('min.')}</em></span>
            </div>
            {columns.length === 0 ? <div className="timeline-levels-empty">
              <p>{tr('Žádné sály neodpovídají filtru')}</p>
              <button type="button" onClick={() => setStatusFilter('all')}>{tr('Zrušit filtr')}</button>
            </div> : <>
            <div className="timeline-levels-grid" aria-hidden="true">
              {nowPct > 0 && <b className="timeline-levels-past" />}
              {/* Jemná svislá linka u každé celé hodiny, i když osa popisuje po dvou. */}
              {hourLines.map(tick => <i key={tick} style={{ left: `${at(tick)}%` }} />)}
            </div>
            <ol className="timeline-levels-rows">
              {columns.map(column => {
                const { room, segments } = column;
                const row = rowById.get(room.id);
                const state = room.isEmergency ? 'emergency' : room.isLocked ? 'locked' : room.isPaused ? 'paused' : column.cycle ? 'running' : 'free';
                const status = room.isEmergency ? tr('Stav nouze') : room.isLocked ? tr('Sál uzavřen') : column.cycle ? column.phaseName : tr('Volno');
                const efficiency = row?.dailyMetrics?.efficiency ?? null;
                const idleMinutes = row?.dailyMetrics?.idleMinutes ?? null;
                const label = [room.name, status, column.estimateEnd ? t('odhad konce {0}', clock(column.estimateEnd)) : '',
                  column.rest ? `${column.rest.over ? tr('překročeno o') : tr('zbývá')} ${column.rest.text}` : '',
                  `${tr('Efektivita')} ${efficiency === null ? '—' : `${efficiency} %`}`, `${tr('Prostoje')} ${idleMinutes === null ? '—' : `${idleMinutes} min`}`].filter(Boolean).join(' · ');
                return <li key={room.id}>
                  <button type="button" className="timeline-levels-row" data-state={state} aria-label={label}
                    aria-pressed={selected?.room.id === room.id} data-hover={hoverId === room.id || undefined}
                    onClick={() => setSelectedId(current => current === room.id ? null : room.id)} onDoubleClick={() => openLiveRoom(room.id)}
                    onPointerEnter={() => setHoverId(room.id)} onFocus={() => setHoverId(room.id)} onBlur={() => setHoverId(null)}>
                    <span className="timeline-levels-name" style={{ '--now-phase': room.isEmergency ? '#c81e16' : room.isLocked ? '#7a3300' : column.cycle ? column.phaseColor : 'transparent' } as React.CSSProperties}>
                      <b title={room.name}>{room.name}</b><small title={status}>{status}</small><LevelsSpecialty specialties={currentSpecialties.get(room.id)} /></span>
                    <span className="timeline-levels-plot">
                      {segments.map((segment, segmentIndex) => <i key={segment.key} className="timeline-levels-seg"
                        data-end={segmentIndex === segments.length - 1 || undefined} data-live={segment.live || undefined}
                        title={`${segment.name} · ${clock(segment.start)}–${clock(segment.end)}`}
                        style={{ left: `${at(segment.start)}%`, width: `${at(segment.end) - at(segment.start)}%`, '--phase': segment.live && room.isPaused && segmentIndex === segments.length - 1 ? PAUSE_COLOR : segment.color } as React.CSSProperties}
                        onClick={segment.cycle ? (event) => { event.stopPropagation(); openCompletedCycle(room, segment.cycle!); } : undefined} />)}
                      {column.estimateEnd && <>
                        <i className="timeline-levels-stem" style={{ left: `${nowPct}%`, width: `${at(column.estimateEnd) - nowPct}%` }} />
                        <i className="timeline-levels-ring" style={{ left: `${at(column.estimateEnd)}%` }} />
                      </>}
                      {state === 'free' && segments.length === 0 && <s className="timeline-levels-none">{tr('volno')}</s>}
                    </span>
                    <span className="timeline-levels-tail">
                      <b data-over={column.rest?.over || undefined}>{column.rest ? withUnits(`${column.rest.over ? '+' : ''}${column.rest.text}`) : state === 'emergency' ? tr('Nouze') : state === 'locked' ? tr('Uzavřen') : '—'}</b>
                      <span className="timeline-levels-metric" data-band={efficiencyBand(efficiency)}><i>{efficiency ?? '—'}</i></span>
                      <span className="timeline-levels-metric">{idleMinutes ?? '—'}</span>
                    </span>
                  </button>
                </li>;
              })}
            </ol>
            {showNow && <div className="timeline-levels-nowlayer" aria-hidden="true"><b className="timeline-levels-now" /></div>}
            {hovered && <div className="timeline-levels-tiplayer" aria-hidden="true">
              <div className="timeline-levels-tip" data-side={hoverIndex / columns.length > .6 ? 'up' : 'down'}
                style={{ top: `${(hoverIndex + (hoverIndex / columns.length > .6 ? 0 : 1)) / columns.length * 100}%`,
                  '--lv-tip-x': `${Math.max(nowPct, hovered.estimateEnd ? at(hovered.estimateEnd) : 0)}%` } as React.CSSProperties}>
                <strong>{hovered.room.name}</strong>
                <dl>
                  <div><dt>{tr('Fáze')}</dt><dd>{hovered.cycle ? hovered.phaseName : tr('Volno')}</dd></div>
                  {hovered.cycle && <div><dt>{tr('Začátek')}</dt><dd>{clock(hovered.cycle.startMs)}</dd></div>}
                  <div data-line=""><dt>{tr('Odhad konce')}</dt><dd>{hovered.estimateEnd ? clock(hovered.estimateEnd) : '—'}</dd></div>
                  <div><dt>{tr('Cyklů dnes')}</dt><dd>{rowById.get(hovered.room.id)?.operations ?? '—'}</dd></div>
                </dl>
              </div>
            </div>}
            </>}
          </div>
        </div>
      </section>
    </div>

    <aside className="timeline-levels-side">
      {selected && <section className="timeline-levels-card timeline-levels-detail" aria-label={selected.room.name}>
        <header><h3>{selected.room.name}</h3><p>{selected.room.department || '—'}</p></header>
        <dl className="timeline-levels-facts">
          <div><dt>{tr('Fáze')}</dt><dd><i style={{ background: selected.cycle ? selected.phaseColor : 'transparent' }} />{selected.room.isEmergency ? tr('Stav nouze') : selected.room.isLocked ? tr('Sál uzavřen') : selected.cycle ? selected.phaseName : tr('Volno')}</dd></div>
          <div><dt>{tr('Začátek')}</dt><dd>{selected.cycle ? clock(selected.cycle.startMs) : '—'}</dd></div>
          <div><dt>{tr('Odhad konce')}</dt><dd>{selected.estimateEnd ? clock(selected.estimateEnd) : '—'}</dd></div>
          <div><dt>{selected.rest?.over ? tr('Překročeno') : tr('Zbývá')}</dt><dd data-over={selected.rest?.over || undefined}>{selected.rest?.text ?? '—'}</dd></div>
        </dl>
        <h4>{tr('Čas fází dnes')}</h4>
        {selectedPhases.length ? <ul className="timeline-levels-bars">{selectedPhases.map(phase => <li key={phase.stepIndex}>
          <span>{phase.name}</span><i style={{ width: `${phase.ms / selectedMax * 100}%`, background: phase.color }} /><b>{duration(phase.ms / 60000)}</b></li>)}</ul>
          : <p className="timeline-levels-quiet">{tr('Dnes zatím žádná měření.')}</p>}
        <div className="timeline-levels-actions">
          <button type="button" data-primary="" onClick={() => openLiveRoom(selected.room.id)}>{tr('Detail sálu')}</button>
          <button type="button" onClick={() => setStatsRoomId(selected.room.id)}>{tr('Souhrn dne')}</button>
        </div>
      </section>}
      <section className="timeline-levels-card timeline-levels-phases" aria-label={tr('Čas fází · všechny sály')}>
        <header><h3>{tr('Čas fází · všechny sály')}</h3><p>{tr('dnes od 7:00')}</p></header>
        {phaseDistribution.totalMs > 0 ? <div className="timeline-levels-distribution">
          <div className="timeline-levels-phase-ring" style={{ '--lv-phase-fill': phaseDistribution.fill } as React.CSSProperties}>
            <span>{tr('Celkem')}</span>
            <strong>{withUnits(duration(phaseDistribution.totalMs / 60000))}</strong>
          </div>
          <ul className="timeline-levels-phase-legend">
            {phaseDistribution.phases.map(phase => {
              const share = phase.ms / phaseDistribution.totalMs;
              return <li key={phase.stepIndex}>
                <i aria-hidden="true" style={{ backgroundColor: phase.color }} />
                <span>{phase.name}</span>
                <small>{duration(phase.ms / 60000)}</small>
                <b>{share < .001 ? `< ${percentFormat.format(.001)}` : percentFormat.format(share)}</b>
              </li>;
            })}
          </ul>
        </div> : <p className="timeline-levels-quiet">{tr('Dnes zatím žádná měření.')}</p>}
      </section>
      <section className="timeline-levels-card timeline-levels-kpicard">
        {!selected && <div className="timeline-levels-utilization">
          <b className="timeline-levels-utilization-ring"
            style={utilizationAvailable ? { '--lv-share': `${totals.utilizationPct}%` } as React.CSSProperties : undefined}>
            <span>{utilizationAvailable ? totals.utilizationPct : '—'}{utilizationAvailable && <small> %</small>}</span>
          </b>
          <header><h3>{tr('Využití všech sálů')}</h3><p>{utilizationDetail}</p></header>
        </div>}
        <dl className="timeline-levels-kpis">
          <div data-lead=""><dt>{tr('Probíhá')}</dt><dd><b>{running}</b><small>{t('z {0} sálů', rooms.length)}</small></dd></div>
          {selected && <div><dt>{tr('Vytížení dne')}</dt><dd><b>{utilizationAvailable ? totals.utilizationPct : '—'}{utilizationAvailable && <i> %</i>}</b>
          <small>{utilizationDetail}</small></dd></div>}
          <div><dt>{tr('Cyklů dnes')}</dt><dd><b>{totals.operations}</b><small>{tr('ukončených i probíhajících')}</small></dd></div>
          <div><dt>{tr('Nevyužitý čas')}</dt><dd><b>{idleKnown.length ? withUnits(duration(idle)) : '—'}</b><small>{tr('v uplynulé pracovní době')}</small></dd></div>
        </dl>
      </section>
    </aside>
  </div>;
}
