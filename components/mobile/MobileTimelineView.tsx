'use client';
// i18n-presentation-enabled
import { t, tr } from '../../lib/i18n/translate';
import { getAppLocale, getAppLanguage } from '../../lib/i18n/language';
import { useAppLanguage } from '../../contexts/LanguageContext';


import React, { useId, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, LocateFixed } from 'lucide-react';
import type { OperatingRoom } from '../../types';
import type { CurrentRoomSpecialty } from '../../lib/room-specialty';
import { describeTimelineOperationalWarning, type TimelineOperationalWarning } from '../../lib/timeline-operational-warnings';
import { calculateUnusedOperatingMinutes } from '../../lib/timeline-unused-minutes';
import { mobileRoomPhase } from '../../lib/mobile-room-display';
import { getMobileRoomSegments, getMobileTimelineWindow, type MobileTimelineStatus } from '../../lib/mobile-timeline';
import { timelineRoomShiftEnd } from '../../lib/timeline-visible-range';
import { describeTimelineShiftEnd, TimelineShiftEndMarker } from '../timeline/TimelineShiftEndMarker';
import { MobileModuleHeader, MobilePillTabs } from './MobileShell';
import type { AcuteRequest } from '../../lib/acute-requests';
import { findAcuteCycleLink, type AcuteCycleLink } from '../../lib/acute-cycle-links';
import { useAcuteCycleLinks } from '../../hooks/useAcuteCycleLinks';
import { CompletedAcuteCycleLabel, completedAcuteCycleDescription } from '../timeline/CompletedAcuteCycleLabel';
import { AcuteProposalLane, AcuteTimelineSummary, acuteProposalsForWindow } from '../timeline/AcuteProposalLane';
import './mobile-timeline.css';
import './mobile-timeline-orbit.css';

interface Props {
  rooms: OperatingRoom[];
  currentSpecialties: Map<string, CurrentRoomSpecialty[]>;
  activeStatuses: MobileTimelineStatus[];
  currentTime: Date;
  stats: { operations: number; cleaning: number; free: number; completed: number; emergencyCount: number };
  warningsByRoom?: ReadonlyMap<string, TimelineOperationalWarning[]>;
  onSelectRoom: (room: OperatingRoom) => void;
  acuteRequests?: readonly AcuteRequest[];
  acuteCycleLinks?: readonly AcuteCycleLink[];
  acuteEnabled?: boolean;
  acuteError?: string | null;
  acuteLoading?: boolean;
  onOpenAcuteRequests?: () => void;
  onOpenAcuteRoom?: (request: AcuteRequest) => void;
}

const formatTime = (ms: number) => new Date(ms).toLocaleTimeString(getAppLocale(), { hour: '2-digit', minute: '2-digit' });
const formatDate = (ms: number) => new Date(ms).toLocaleDateString(getAppLocale(), { day: 'numeric', month: 'short' });

/** All rooms share a compact axis; short screens retain vertical access to every room. */
export default function MobileTimelineView({ rooms, currentSpecialties, activeStatuses, currentTime, stats, warningsByRoom, onSelectRoom,
  acuteRequests = [], acuteCycleLinks = [], acuteEnabled = false, acuteError, acuteLoading, onOpenAcuteRequests, onOpenAcuteRoom }: Props) {
  useAppLanguage();
  const [scale, setScale] = useState<'2' | '4' | 'day'>('4');
  const [timeOffset, setTimeOffset] = useState(0);
  const descriptionId = useId();
  const nowMs = currentTime.getTime();
  // Keep a browsed window stable while the live clock continues ticking.
  const [browsingAnchor, setBrowsingAnchor] = useState<number | null>(null);
  const window = useMemo(() => getMobileTimelineWindow(
    browsingAnchor ?? nowMs, scale === 'day' ? 'day' : Number(scale) as 2 | 4, timeOffset,
  ), [browsingAnchor, nowMs, scale, timeOffset, getAppLanguage()]);
  const browsedAcuteCycles = useAcuteCycleLinks(acuteEnabled, window);
  const links = useMemo(() => acuteEnabled ? [...new Map([...acuteCycleLinks, ...browsedAcuteCycles.links]
    .map(link => [link.requestId, link])).values()] : [], [acuteEnabled, acuteCycleLinks, browsedAcuteCycles.links, getAppLanguage()]);
  const proposedRequests = useMemo(() => {
    const linkedRequestIds = new Set(links.map(link => link.requestId));
    return acuteRequests.filter(request => !linkedRequestIds.has(request.id));
  }, [acuteRequests, links, getAppLanguage()]);
  const span = window.endMs - window.startMs;
  const nowPct = (nowMs - window.startMs) / span * 100;
  const showNow = nowPct >= 0 && nowPct <= 100;
  const ticks = Array.from({ length: 5 }, (_, index) => ({ percent: index * 25, ms: window.startMs + span * index / 4 }));
  const firstDate = new Date(window.startMs).toDateString();
  const lastDate = new Date(window.endMs).toDateString();
  const shiftDates = firstDate === lastDate ? [window.startMs] : [window.startMs, window.endMs];

  const moveTime = (direction: number) => {
    setBrowsingAnchor(anchor => anchor ?? nowMs);
    setTimeOffset(offset => offset + direction);
  };
  const goNow = () => { setTimeOffset(0); setBrowsingAnchor(null); };
  const rangeLabel = `${formatDate(window.startMs)}${new Date(window.startMs).toDateString() !== new Date(window.endMs).toDateString() ? ` – ${formatDate(window.endMs)}` : ''}`;

  return (
    <section className="mtl-screen md:hidden" lang={getAppLanguage()} aria-label={tr("Rozpis operačních sálů")}>
      <MobileModuleHeader kicker={tr("Operační blok")} title={tr("Rozpis")} className="mtl-header"
        right={<time className="mtl-clock" dateTime={currentTime.toISOString()}><span>{tr("Živě")}</span>{tr(formatTime(nowMs))}</time>} />
      <div className="mtl-controls">
        <MobilePillTabs tabs={[{ id: '2', label: '2 h' }, { id: '4', label: '4 h' }, { id: 'day', label: 'Den' }]}
          value={scale} onChange={value => { setScale(value); goNow(); }} className="mtl-scales" />
        <button type="button" className="mtl-now" onClick={goNow} aria-label={tr("Zobrazit aktuální čas")}><LocateFixed size={17} aria-hidden /><span>{tr("Teď")}</span></button>
      </div>
      {tr(acuteEnabled && <AcuteTimelineSummary mobile count={proposedRequests.length}
        unassignedCount={proposedRequests.filter(request => !request.proposedRoomId).length}
        error={acuteError} loading={acuteLoading} onOpen={onOpenAcuteRequests} />)}
      <section className="mtl-axis" aria-label={tr("Časová osa provozu")}>
        <header className="mtl-axis-heading">
          <div><h2>{tr(rangeLabel)}</h2><p className="mtl-room-count" role="status">{tr("Všechny sály · ")}{tr(rooms.length)}</p><span className="mtl-range-announcement" role="status">{tr("Časový úsek ")}{tr(formatTime(window.startMs))}{tr(" až ")}{tr(formatTime(window.endMs))}</span></div>
          <div className="mtl-time-pager" role="group" aria-label={tr("Posun časové osy")}>
            <button type="button" onClick={() => moveTime(-1)} aria-label={tr("Předchozí časový úsek")}><ChevronLeft size={19} aria-hidden /></button>
            <button type="button" onClick={() => moveTime(1)} aria-label={tr("Následující časový úsek")}><ChevronRight size={19} aria-hidden /></button>
          </div>
        </header>
        <div className="mtl-ruler" aria-label={t("{0} až {1}", tr(formatTime(window.startMs)), tr(formatTime(window.endMs)))}>
          {tr(ticks.map((tick, index) => <time key={index} dateTime={new Date(tick.ms).toISOString()} style={{ left: `${tick.percent}%` }} data-edge={index === 0 ? 'start' : index === 4 ? 'end' : undefined}>{tr(formatTime(tick.ms))}</time>))}
        </div>
        <div className="mtl-rows">
          {rooms.map(room => {
            const phase = mobileRoomPhase(room, activeStatuses);
            const segments = getMobileRoomSegments(room, activeStatuses, nowMs, window);
            const shiftEnds = shiftDates.map(dayMs => timelineRoomShiftEnd(room, dayMs)).filter(
              endMs => endMs !== null && endMs >= window.startMs && endMs <= window.endMs,
            );
            const completedAcuteCycles = (room.completedOperations ?? []).flatMap(cycle => {
              const link = findAcuteCycleLink(links, room.id, cycle.startedAt, cycle.endedAt);
              const startMs = Date.parse(cycle.startedAt);
              const endMs = Date.parse(cycle.endedAt);
              if (!link || endMs > nowMs || endMs <= window.startMs || startMs >= window.endMs) return [];
              const clippedStart = Math.max(window.startMs, startMs);
              const clippedEnd = Math.min(window.endMs, endMs);
              return [{ link, leftPct: (clippedStart - window.startMs) / span * 100,
                widthPct: (clippedEnd - clippedStart) / span * 100 }];
            });
            const acuteDescriptions = completedAcuteCycles.map(({ link }) => completedAcuteCycleDescription(link)).join('. ');
            const specialtyLabel = currentSpecialties.get(room.id)?.map(specialty => specialty.name).join(', ');
            const warnings = warningsByRoom?.get(room.id) ?? [];
            const visibleWarnings = warnings.filter(warning => warning.type === 'schedule_collision');
            const featuredWarning = visibleWarnings[0];
            const unusedMinutes = calculateUnusedOperatingMinutes(room, currentTime);
            const unusedDescription = unusedMinutes === null
              ? 'Nevyužité minuty nelze určit: pro dnešek není nastavena platná pracovní doba sálu.'
              : `${unusedMinutes} nevyužitých minut v dosud uplynulé nastavené pracovní době sálu, po zohlednění přestávky. Zahrnuje čas bez zaznamenaného operačního cyklu.`;
            const doctorAssigned = Boolean(room.staff?.doctor?.name?.trim());
            const nurseAssigned = Boolean(room.staff?.nurse?.name?.trim());
            const teamSummary = `ARO lékař: ${doctorAssigned ? 'vyplněno' : 'nevyplněno'}; ARO sestra: ${nurseAssigned ? 'vyplněno' : 'nevyplněno'}`;
            return (
              <React.Fragment key={room.id}>
              <button type="button" key={room.id} className="mtl-row" onClick={() => onSelectRoom(room)}
                aria-label={t("{0}, nyní {1}{2}. {3} {4}.{5}{6} Otevřít detail sálu.", room.name, tr(phase.title), tr(specialtyLabel ? `, ${specialtyLabel}` : ''), tr(unusedDescription), tr(teamSummary), tr(visibleWarnings.length ? ` Upozornění: ${visibleWarnings.map(describeTimelineOperationalWarning).join('; ')}.` : ''), tr(acuteDescriptions ? ` ${acuteDescriptions}.` : ''))}
                aria-describedby={`${descriptionId}-${room.id}`}>
                <span className="mtl-row-heading">
                  <strong title={room.name}>{room.name}</strong>
                  <span className="mtl-row-status">
                    <span className="mtl-status-line">
                      <span className="mtl-phase" title={t("Aktuální stav: {0}", tr(phase.title))}><i style={{ background: phase.color }} aria-hidden /><span className="sr-only">{tr(phase.title)}</span></span>
                      <span className="mtl-team-dots" title={tr(teamSummary)} aria-hidden="true">
                        <i data-team-role="doctor" data-team-assigned={doctorAssigned} />
                        <i data-team-role="nurse" data-team-assigned={nurseAssigned} />
                      </span>
                    </span>
                    {tr(featuredWarning && <span className="mtl-warning-chip" data-kind="schedule_collision" aria-hidden="true">
                      !
                    </span>)}
                  </span>
                </span>
                <span className="mtl-track-frame" aria-hidden data-shift-end={shiftEnds.length > 0 || undefined}>
                  <span className="mtl-track">
                    {tr(ticks.map((tick, index) => <span key={index} className="mtl-gridline" style={{ left: `${tick.percent}%` }} />))}
                    {tr(segments.map(segment => <span key={segment.key} className="mtl-segment" data-kind={segment.kind}
                      title={t("{0} · {1}–{2}", tr(segment.label), tr(formatTime(segment.startMs)), tr(formatTime(segment.endMs)))}
                      style={{ left: `${segment.leftPct}%`, width: `${segment.widthPct}%`, '--segment-color': segment.color } as React.CSSProperties} />))}
                    {tr(completedAcuteCycles.map(({ link, leftPct, widthPct }) => <span key={link.requestId}
                      className="mtl-completed-acute-cycle" style={{ left: `${leftPct}%`, width: `${widthPct}%` }}>
                      <CompletedAcuteCycleLabel link={link} mobile />
                    </span>))}
                    {tr(segments.length === 0 && <span className="mtl-no-record" title={tr("Bez záznamu v tomto úseku")}>—</span>)}
                    {tr(showNow && <span className="mtl-now-line" style={{ left: `${nowPct}%` }} />)}
                  </span>
                  {shiftEnds.map(endMs => <TimelineShiftEndMarker key={endMs} endMs={endMs} range={window} />)}
                </span>
                <span id={`${descriptionId}-${room.id}`} className="sr-only">
                  {tr(segments.map(segment => `${segment.label}: ${formatTime(segment.startMs)} až ${formatTime(segment.endMs)}`).join('. ') || 'Bez záznamu v tomto časovém úseku.')}
                  {shiftEnds.map(endMs => ` ${describeTimelineShiftEnd(endMs)}.`).join('')}
                </span>
              </button>
              {acuteEnabled && !acuteError && acuteProposalsForWindow(proposedRequests, room.id, window.startMs, window.endMs).map(proposal => (
                <AcuteProposalLane key={proposal.request.id} mobile proposal={proposal} roomName={room.name}
                  roomWarning={room.isEmergency ? 'Sál ve stavu nouze' : room.isLocked ? 'Sál uzamčen' : undefined}
                  onOpen={onOpenAcuteRoom ? () => onOpenAcuteRoom(proposal.request) : onOpenAcuteRequests} />
              ))}
              </React.Fragment>
            );
          })}
          {tr(rooms.length === 0 && <div className="mtl-empty" role="status"><strong>{tr("Žádné operační sály")}</strong><span>{tr("Pro toto zařízení zatím není co zobrazit.")}</span></div>)}
        </div>
        <div className="mtl-legend" aria-label={tr("Legenda časové osy")}><span><i />{tr("Průběh")}</span><span><i data-kind="estimate" />{tr("Odhad")}</span><span><i data-kind="shift-end" />{tr("Konec směny")}</span><span><i data-kind="now" />{tr("Teď ")}{tr(formatTime(nowMs))}</span></div>
        <span className="sr-only">{tr(stats.operations + stats.cleaning)}{tr(" aktivních sálů, ")}{tr(stats.free)}{tr(" připravených, ")}{tr(stats.completed)}{tr(" dokončených výkonů, ")}{tr(stats.emergencyCount)}{tr(" stavů nouze.")}</span>
      </section>
    </section>
  );
}
