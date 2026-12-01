import { useLayoutEffect, useRef, type CSSProperties, type ReactNode, type Ref } from 'react';
import { roomDayCycles } from '../../lib/flow-room-day';
import { getAppLocale } from '../../lib/i18n/language';
import { t, tr } from '../../lib/i18n/translate';
import { phaseDurationLabel } from '../../lib/mobile-phase-breakdown';
import type { MobileTimelineStatus } from '../../lib/mobile-timeline';
import { roomDailyMetrics } from '../../lib/room-daily-metrics';
import { timelinePauseIntervals, type TimelinePauseEvent } from '../../lib/timeline-pauses';
import type { FlowLiveRoom } from './FlowLiveView';
import styles from './flow-live.module.css';

const duration = (ms: number) => ms === 0 ? t('{0} min', 0) : tr(phaseDurationLabel(ms));

interface DayFact {
  key: string;
  label: ReactNode;
  value: ReactNode;
  warning?: boolean;
}

function fitFacts(panel: HTMLDListElement) {
  const facts = Array.from(panel.children) as HTMLElement[];
  for (const fact of facts) fact.hidden = false;
  const height = panel.clientHeight - 1;
  // Measure layout offsets so the 3D rotation cannot change which rows fit.
  const firstOverflow = facts.findIndex(fact => fact.offsetTop + fact.offsetHeight > height);
  if (firstOverflow >= 0) {
    for (const fact of facts.slice(firstOverflow)) fact.hidden = true;
  }
}

export default function FlowRoomDayDetail({ row, phases, now, todayKey, state, events, historyReady, open, reverseTriggerRef, onClose }: {
  row: FlowLiveRoom;
  phases: (MobileTimelineStatus & { name: string; color: string })[];
  now: number;
  todayKey: string;
  state?: string;
  events: readonly TimelinePauseEvent[];
  historyReady: boolean;
  open: boolean;
  reverseTriggerRef: Ref<HTMLButtonElement>;
  onClose: () => void;
}) {
  const factsRef = useRef<HTMLDListElement>(null);
  useLayoutEffect(() => {
    if (open && factsRef.current) fitFacts(factsRef.current);
  });
  useLayoutEffect(() => {
    const panel = factsRef.current;
    if (!open || !panel) return;
    const observer = new ResizeObserver(() => fitFacts(panel));
    observer.observe(panel);
    return () => observer.disconnect();
  }, [open]);

  const { room } = row;
  const midnight = new Date(`${todayKey}T00:00:00`).getTime();
  const cycles = roomDayCycles(room, phases, midnight, now);
  const completedCount = cycles.filter(cycle => !cycle.ongoing).length;
  const work = historyReady ? roomDailyMetrics(room, now, todayKey) : null;
  const pauses = timelinePauseIntervals(events, now, room).filter(interval => interval.endMs > midnight);
  const locale = getAppLocale();
  const clock = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' });
  const shortDate = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'numeric' });
  const today = shortDate.format(now);
  const time = (value: number) => {
    const date = shortDate.format(value);
    return <time dateTime={new Date(value).toISOString()}>{date === today ? '' : `${date} `}{clock.format(value)}</time>;
  };
  const dates = [
    { label: 'Zavolání pacienta', at: room.patientCalledAt },
    { label: 'Příjezd pacienta', at: room.patientArrivedAt },
    { label: 'Zvýšený hygienický režim', at: room.enhancedHygieneAt },
  ].map(item => ({ label: item.label, ms: Date.parse(item.at ?? '') }))
    .filter(item => item.ms >= midnight && item.ms <= now)
    .sort((a, b) => a.ms - b.ms);
  const estimate = row.running ? Date.parse(room.estimatedEndTime ?? '') : NaN;
  const activePhase = phases[row.index];
  const nextPhase = phases.length > 1 ? phases[(row.index + 1) % phases.length] : undefined;
  const facts: DayFact[] = [];
  if (activePhase) facts.push({ key: 'current', label: <>{tr('Aktuální fáze')}{state && <> · {tr(state)}</>}</>,
    value: <strong className={styles.phaseName} style={{ '--phase-color': activePhase.color } as CSSProperties}>{tr(activePhase.name)}</strong> });
  if (row.overrun !== null) facts.push({ key: 'overrun', label: tr('Přesah'), value: `+${duration(row.overrun * 60_000)}`, warning: true });
  if (row.elapsed !== null) facts.push({ key: 'elapsed', label: tr('Ve fázi'), value: duration(row.elapsed * 60_000) });
  if (row.start !== null) facts.push({ key: 'start', label: tr('Začátek fáze'), value: time(row.start) });
  facts.push({ key: 'completed', label: <>{tr('Dokončeno dnes')}{!historyReady && <small>{tr('Historie dne může být neúplná.')}</small>}</>,
    value: historyReady ? completedCount.toLocaleString(locale) : '—' });
  if (row.planned !== null) facts.push({ key: 'plan', label: tr('Plán fáze'), value: duration(row.planned * 60_000) });
  if (Number.isFinite(estimate)) facts.push({ key: 'estimate', label: tr('Odhad konce'), value: time(estimate) });
  if (work?.efficiency != null) facts.push({ key: 'efficiency', label: tr('Vytížení sálu'), value: new Intl.NumberFormat(locale, { style: 'percent' }).format(work.efficiency / 100) });
  if (work?.idleMinutes != null) facts.push({ key: 'idle', label: tr('Prostoje dnes'), value: duration(work.idleMinutes * 60_000) });
  if (historyReady && cycles.length) facts.push({ key: 'total', label: tr('Čas v cyklech dnes'), value: duration(cycles.reduce((sum, cycle) => sum + cycle.durationToday, 0)) });
  if (nextPhase) facts.push({ key: 'next', label: tr('Následuje'), value: tr(nextPhase.name) });
  for (const pause of pauses) facts.push({ key: `pause/${pause.startMs}`, label: <>{tr('Pauza')}<small>{time(pause.startMs)} – {pause.ongoing ? tr('nyní') : time(pause.endMs)}</small></>,
    value: duration(pause.endMs - Math.max(midnight, pause.startMs)) });
  for (const event of dates) facts.push({ key: event.label, label: tr(event.label), value: time(event.ms) });
  for (const cycle of cycles) {
    const key = `${cycle.start}/${cycle.ongoing ? 'live' : cycle.end}`;
    facts.push({ key, label: <>{tr(cycle.ongoing ? 'Aktuální cyklus' : 'Dokončený cyklus')}<small>{time(cycle.start)} – {cycle.ongoing ? tr('nyní') : time(cycle.end)}</small></>,
      value: <>{cycle.start < midnight && <small>{tr('Dnes')}</small>}{duration(cycle.durationToday)}</> });
    for (const phase of cycle.phases) facts.push({ key: `${key}/${phase.key}`, label: <><span className={styles.phaseName} style={{ '--phase-color': phase.color } as CSSProperties}>{tr(phase.name)}</span>
      <small>{time(phase.startMs)} – {phase.live ? tr('nyní') : time(phase.endMs)}</small></>, value: duration(phase.endMs - phase.startMs) });
  }

  return <section className={`${styles.cardFace} ${styles.reverse}`} data-room-detail inert={!open}
    aria-label={t('Denní přehled sálu {0}', room.name)}
    onClick={event => {
      const selection = window.getSelection();
      if (event.detail > 0 && selection && !selection.isCollapsed && event.currentTarget.contains(selection.anchorNode)) return;
      onClose();
    }}>
    <header className={styles.reverseHeader}>
      <time dateTime={todayKey}>{new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'numeric', year: 'numeric' }).format(now)}</time>
      <h3><button ref={reverseTriggerRef} type="button" title={room.name} aria-label={`${tr('Zavřít detail dne')} · ${room.name}`}><span>{room.name}</span></button></h3>
      {room.department && room.department !== room.name && <p title={room.department}>{room.department}</p>}
    </header>

    <dl ref={factsRef} className={styles.reverseBody} aria-label={tr('Průběh dne')}>
      {facts.map(fact => <div key={fact.key} className={styles.reverseFact} data-current={fact.key === 'current' || undefined}>
        <dt>{fact.label}</dt><dd className={fact.warning ? styles.reverseOverrun : undefined}>{fact.value}</dd>
      </div>)}
    </dl>
  </section>;
}
