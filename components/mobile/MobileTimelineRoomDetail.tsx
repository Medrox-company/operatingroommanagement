'use client';
// i18n-presentation-enabled
import { t, tr } from '../../lib/i18n/translate';
import { getAppLocale, getAppLanguage } from '../../lib/i18n/language';
import { useAppLanguage } from '../../contexts/LanguageContext';


import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Clock3 } from 'lucide-react';
import type { OperatingRoom } from '../../types';
import type { MobileTimelineStatus } from '../../lib/mobile-timeline';
import { mobilePhaseBreakdown, phaseDurationLabel } from '../../lib/mobile-phase-breakdown';
import { mobileRoomPhase } from '../../lib/mobile-room-display';
import { useNowMsAtGranularity } from '../../hooks/useSharedClock';
import './mobile-timeline-room-detail.css';

const time = (ms: number) => Number.isFinite(ms)
  ? new Date(ms).toLocaleTimeString(getAppLocale(), { hour: '2-digit', minute: '2-digit' }) : '—';
const date = (ms: number) => new Date(ms).toLocaleDateString(getAppLocale(), { day: 'numeric', month: 'numeric' });
const keyOf = (cycle: { startedAt: string; endedAt: string }) => `${cycle.startedAt}/${cycle.endedAt}`;

export default function MobileTimelineRoomDetail({ room, statuses, cycleEndedAt, onClose }: {
  room: OperatingRoom; statuses: MobileTimelineStatus[]; cycleEndedAt?: Date | null; onClose: () => void;
}) {
  useAppLanguage();
  const now = useNowMsAtGranularity(10_000);
  const cycles = (room.completedOperations ?? []).filter(cycle => Number.isFinite(Date.parse(cycle.startedAt))
    && Date.parse(cycle.endedAt) >= Date.parse(cycle.startedAt) && Date.parse(cycle.endedAt) <= now)
    .slice().sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
  const [selection, setSelection] = useState(() => !cycleEndedAt && room.currentStepIndex === 0 && cycles[0] ? keyOf(cycles[0]) : 'live');
  const selectedCycle = !cycleEndedAt && selection !== 'live' ? cycles.find(cycle => keyOf(cycle) === selection) : undefined;
  const completed = Boolean(cycleEndedAt || selectedCycle);
  const startMs = Date.parse(selectedCycle?.startedAt ?? room.operationStartedAt ?? room.phaseStartedAt ?? '');
  const endMs = selectedCycle ? Date.parse(selectedCycle.endedAt) : cycleEndedAt?.getTime() ?? now;
  const pauseMs = !completed && room.isPaused ? Date.parse(room.pausedAt ?? '') : NaN;
  const phaseEndMs = Number.isFinite(pauseMs) ? Math.min(endMs, Math.max(startMs, pauseMs)) : endMs;
  const history = selectedCycle?.statusHistory ?? room.statusHistory;
  // No extrapolation of the previous operation while a room is ready.
  const hasLiveCycle = completed || (room.currentStepIndex > 0 && Boolean(room.operationStartedAt));
  const rows = hasLiveCycle ? mobilePhaseBreakdown(history, statuses, startMs, phaseEndMs, !completed && !room.isPaused) : [];
  const missing = statuses.map((status, index) => ({ status, index })).filter(({ index }) => !rows.some(row => row.stepIndex === index));
  const phase = mobileRoomPhase(room, statuses);
  const backRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const backButton = backRef.current;
    backButton?.focus();
    const back = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return;
      // A drawer above this page owns Back/Escape until it is dismissed.
      if (document.querySelector('[role="dialog"][data-state="open"], [role="dialog"][aria-modal="true"]')) return;
      event.preventDefault(); event.stopImmediatePropagation(); onClose();
    };
    window.addEventListener('keydown', back, true);
    window.addEventListener('nativeBackButton', back, true);
    return () => {
      window.removeEventListener('keydown', back, true);
      window.removeEventListener('nativeBackButton', back, true);
      // Do not steal focus from the global dock when navigating to another module.
      if (document.activeElement === backButton || document.activeElement === document.body) opener?.focus();
    };
  }, [onClose]);

  return createPortal(<section className="mobile-phase-detail" aria-label={t("Rozpis fází sálu {0}", room.name)} lang={getAppLanguage()}>
    <header className="mobile-phase-detail-header">
      <button ref={backRef} type="button" onClick={onClose} aria-label={tr("Zpět na rozpis")}><ArrowLeft size={23} aria-hidden /></button>
      <div><p>{tr("Rozpis sálu")}</p><h1>{room.name}</h1><span>{(room.department || tr('Operační sál'))}</span></div>
    </header>
    <div className="mobile-phase-detail-content">
      <div className="mobile-phase-detail-state"><i style={{ background: phase.color }} aria-hidden />{tr(cycleEndedAt ? 'Dokončený cyklus' : `Nyní: ${phase.title}`)}</div>
      {tr(!cycleEndedAt && <label className="mobile-phase-cycle-picker">{tr("Zobrazený cyklus")}<select value={selectedCycle ? keyOf(selectedCycle) : 'live'} onChange={event => setSelection(event.target.value)}>
          <option value="live">{tr("Aktuální cyklus")}</option>
          {tr(cycles.map(cycle => <option key={keyOf(cycle)} value={keyOf(cycle)}>{tr(date(Date.parse(cycle.startedAt)))} · {tr(time(Date.parse(cycle.startedAt)))}–{tr(time(Date.parse(cycle.endedAt)))}</option>))}
        </select>
      </label>)}
      <div className="mobile-phase-summary">
        <div><span>{tr(completed ? 'Dokončený cyklus' : 'Aktuální cyklus')}</span><strong>{tr(hasLiveCycle && Number.isFinite(startMs) && endMs >= startMs ? phaseDurationLabel(endMs - startMs) : '—')}</strong></div>
        <div><span>{tr(hasLiveCycle && Number.isFinite(startMs) ? date(startMs) : 'Začátek – konec')}</span><strong>{tr(hasLiveCycle ? time(startMs) : '—')} <small>–</small> {tr(completed ? time(endMs) : hasLiveCycle ? 'nyní' : '—')}</strong></div>
      </div>
      <div className="mobile-phase-section-heading"><h2>{tr("Časy jednotlivých fází")}</h2><Clock3 size={18} aria-hidden /></div>
      <p className="mobile-phase-caption">{tr("Zaznamenané intervaly")}{tr(!completed && rows.length > 0 ? ' · průběžně aktualizováno' : '')}</p>
      {tr(rows.length > 0 ? <ol className="mobile-phase-list">{tr(rows.map(row => <li key={row.key} style={{ '--phase-color': row.color } as React.CSSProperties}>
        <span className="mobile-phase-marker" aria-hidden />
        <div className="mobile-phase-row-heading"><h3>{tr(row.name)}</h3><strong>{tr(phaseDurationLabel(row.endMs - row.startMs))}</strong></div>
        <div className="mobile-phase-row-time"><span><time dateTime={new Date(row.startMs).toISOString()}>{tr(time(row.startMs))}</time> – {tr(row.live ? 'nyní' : <time dateTime={new Date(row.endMs).toISOString()}>{tr(date(row.startMs) !== date(row.endMs) ? `${date(row.endMs)} ` : '')}{tr(time(row.endMs))}</time>)}</span>{tr(row.live && <span className="mobile-phase-live">{tr("Probíhá")}</span>)}</div>
      </li>))}</ol> : <div className="mobile-phase-empty">{tr(hasLiveCycle ? 'Pro tento cyklus nejsou zaznamenány časy fází.' : 'Sál nyní nemá aktivní cyklus. Dokončený cyklus můžete vybrat výše.')}</div>)}
      {tr(Number.isFinite(pauseMs) && <p className="mobile-phase-pause">{tr("Pauza od ")}{tr(time(pauseMs))} · {tr(phaseDurationLabel(Math.max(0, now - pauseMs)))}{tr(". Aktuální pauza se do času fáze nezapočítává.")}</p>)}
      {tr(missing.length > 0 && <details className="mobile-phase-missing"><summary>{tr("Fáze bez časového záznamu (")}{tr(missing.length)})</summary><ul>{tr(missing.map(({ status, index }) => <li key={index}>{tr(status.name || status.title || `Fáze ${index + 1}`)}<span>{tr("Bez záznamu")}</span></li>))}</ul></details>)}
    </div>
  </section>, document.body);
}
