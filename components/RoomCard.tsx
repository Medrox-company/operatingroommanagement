
// i18n-presentation-enabled
import { t, tr } from '../lib/i18n/translate';
import { getAppLocale, getAppLanguage } from '../lib/i18n/language';
import { useAppLanguage } from '../contexts/LanguageContext';

import React, { memo, useId, useMemo } from 'react';
import { roomDailyMetrics } from '../lib/room-daily-metrics';
export { roomDailyMetrics } from '../lib/room-daily-metrics';
import type { OperatingRoom } from '../types';
import { useNowMsAtGranularity } from '../hooks/useSharedClock';
import { useWorkflowStatusesContext } from '../contexts/WorkflowStatusesContext';
import { Biohazard, AlertCircle, Lock, Pause, Phone, BedDouble, Megaphone } from 'lucide-react';
import type { CurrentRoomSpecialty } from '../lib/room-specialty';
import { useOperationalDayWindow } from '../hooks/useOperationalDayWindow';
import type { AcuteDashboardRoomSummary } from '../lib/acute-dashboard';
import AcuteDashboardBadge from './room/AcuteDashboardBadge';

interface RoomCardProps {
  room: OperatingRoom;
  showDailyMetrics?: boolean;
  dailyRoom?: OperatingRoom;
  dailyHistoryReady?: boolean;
  onClick?: () => void;
  onEmergency?: (e: React.MouseEvent) => void;
  onLock?: (e: React.MouseEvent) => void;
  specialties?: CurrentRoomSpecialty[];
  scheduleLoading?: boolean;
  scheduleUnavailable?: boolean;
  acuteSummary?: AcuteDashboardRoomSummary;
}

const RoomCard: React.FC<RoomCardProps> = memo(({ room, showDailyMetrics = false, dailyRoom, dailyHistoryReady = true, onClick, onEmergency, onLock, specialties, scheduleLoading, scheduleUnavailable, acuteSummary }) => {
  useAppLanguage();
  // Karta ukazuje minutové údaje (prostoje, efektivita), sekundový takt nepotřebuje.
  const nowMs = useNowMsAtGranularity(60_000);
  const descriptionId = useId();
  // Get workflow statuses from database context - already filtered and sorted
  const { workflowStatuses } = useWorkflowStatusesContext();
  
  // workflowStatuses is already filtered (active, non-special) and sorted by context
  // Add null safety
  const activeStatuses = workflowStatuses || [];
  
  // Počet dokončených cyklů v aktuálním provozním dni (7:00 → 6:59).
  // Okno drží sdílený hook, takže se počty samy překlopí i na dashboardu, který
  // běží nepřetržitě přes noc — bez nutnosti obnovit stránku.
  const { start: startOfWindow, end: endOfWindow } = useOperationalDayWindow();
  const todayOperationCount = useMemo(() => {
    if (!room.completedOperations || room.completedOperations.length === 0) return 0;

    return room.completedOperations.filter(op => {
      if (!op.endedAt) return false; // Dokončený cyklus poznáme podle endedAt
      const opEnd = new Date(op.endedAt).getTime();
      return opEnd >= startOfWindow && opEnd <= endOfWindow;
    }).length;
  }, [room.completedOperations, startOfWindow, endOfWindow, getAppLanguage()]);
  
  // Memoize computed values using database statuses
  const { currentStep, themeColor, strokeDasharray, strokeDashoffset } = useMemo(() => {
    const totalSteps = activeStatuses.length > 0 ? activeStatuses.length : 1;
    const safeIndex = Math.min(Math.max(0, room.currentStepIndex || 0), totalSteps - 1);
    const step = activeStatuses[safeIndex] || null;
    
    const currentStep = {
      title: step?.title || step?.name || 'Status',
      color: step?.accent_color || step?.color || '#6B7280',
    };
    
    const themeColor = room.isEmergency
      ? '#FF3B30'
      : (room.isLocked ? '#FBBF24' : (room.isPaused ? '#22D3EE' : currentStep.color));
    const progressPercent = ((safeIndex + 1) / totalSteps);
    
    const radius = 38;
    const strokeDasharray = 2 * Math.PI * radius;
    const strokeDashoffset = strokeDasharray * (1 - progressPercent);
    
    return { currentStep, themeColor, strokeDasharray, strokeDashoffset };
  }, [activeStatuses, room.currentStepIndex, room.isEmergency, room.isLocked, room.isPaused, getAppLanguage()]);
  
  const metricsMinute = Math.floor(nowMs / 60000);
  const daily = useMemo(() => showDailyMetrics && dailyHistoryReady ? roomDailyMetrics(dailyRoom ?? room, nowMs) : { idleMinutes: null, efficiency: null, shift: 'Čeká na úplné záznamy cyklů' }, [room, dailyRoom, dailyHistoryReady, showDailyMetrics, metricsMinute, getAppLanguage()]);

  const handleAction = (e: React.MouseEvent, action?: (e: React.MouseEvent) => void) => {
    e.stopPropagation();
    if (action) action(e);
  };

  const handleCardKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    // Klávesy vnořených tlačítek patří jejich vlastní akci, nikoli detailu sálu.
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onClick?.();
    }
  };

  const scheduledSpecialties = useMemo(() => {
    const fullDay = specialties?.find(specialty => specialty.dayPart === 'FULL_DAY');
    return {
      morning: fullDay ?? specialties?.find(specialty => specialty.dayPart === 'AM'),
      afternoon: fullDay ?? specialties?.find(specialty => specialty.dayPart === 'PM'),
    };
  }, [specialties, getAppLanguage()]);

  const specialtyDisplayName = (name: string | undefined) =>
    name?.trim().toLocaleLowerCase(getAppLocale()) === 'ortopedická chirurgie'
      ? 'Ortopedie'
      : name;

  const emptySpecialtyLabel = scheduleUnavailable ? 'Rozpis nedostupný' : scheduleLoading ? 'Načítám…' : 'Bez oboru';
  const emptySpecialtyDescription = !scheduleUnavailable && !scheduleLoading ? 'bez oboru' : emptySpecialtyLabel;
  const specialtySlot = (specialty: CurrentRoomSpecialty | undefined, period: 'dopoledne' | 'odpoledne') => (
    <span
      className="dashboard-specialty-slot"
      title={`${specialty ? specialtyDisplayName(specialty.name) : tr(emptySpecialtyLabel)} · ${tr(period)}`}
    >
      <span className="dashboard-specialty-period">{tr(period === 'dopoledne' ? 'Dopol.' : 'Odpol.')}</span>
      <span className="dashboard-specialty-name">{tr(specialtyDisplayName(specialty?.name) || emptySpecialtyLabel)}</span>
    </span>
  );

  const signals = [
    { active: room.isEnhancedHygiene, kind: 'hygiene', label: 'Infekční režim', Icon: Biohazard },
    { active: room.noticeMessage?.trim(), kind: 'notice', label: 'Zpráva pro sál', Icon: Megaphone },
    { active: room.patientArrivedAt, kind: 'arrived', label: 'Pacient na sále', Icon: BedDouble },
    { active: room.patientCalledAt && !room.patientArrivedAt, kind: 'calling', label: 'Pacient přivolán', Icon: Phone },
  ].filter(signal => signal.active);
  const [primarySignal, ...otherSignals] = signals;
  const signalCircle = ({ kind, label, Icon }: (typeof signals)[number]) => (
    <span key={kind} className="ios-room-card__efficiency" data-room-signal={kind} role="img" title={tr(label)} aria-label={tr(label)}>
      <Icon aria-hidden="true" />
    </span>
  );

  return (
  <div
    className={`ios-room-card ${room.isEmergency ? 'ios-room-card--emergency' : room.isLocked ? 'ios-room-card--locked' : room.isPaused ? 'ios-room-card--paused' : ''}`}
    style={{ '--ios-phase': themeColor } as React.CSSProperties}
    role="button" tabIndex={0} onClick={onClick} onKeyDown={handleCardKeyDown}
    aria-label={t("Otevřít detail sálu {0}", room.name)} aria-describedby={descriptionId}
  >
    <span id={descriptionId} className="sr-only">{tr(room.isEmergency ? 'Nouzový stav' : room.isLocked ? 'Sál uzamčen' : room.isPaused ? 'Pauza' : currentStep.title)}{tr(". Dokončené cykly: ")}{tr(todayOperationCount)}{tr(". Prostoje: ")}{tr(daily.idleMinutes ?? 'nezjištěno')}{tr(" minut")}{tr(". Dopoledne: ")}{tr(specialtyDisplayName(scheduledSpecialties.morning?.name) || emptySpecialtyDescription)}{tr(". Odpoledne: ")}{tr(specialtyDisplayName(scheduledSpecialties.afternoon?.name) || emptySpecialtyDescription)}{tr(". Lékař: ")}{room.staff?.doctor?.name || tr('neurčen')}{tr(". Sestra: ")}{room.staff?.nurse?.name || tr('neurčena')}.{signals.map(({ label }) => ` ${tr(label)}.`)}</span>
    <svg className="ios-room-card__outline" viewBox="0 0 1000 800" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={`ios-tint-${descriptionId}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={room.isEmergency ? '#CF4B74' : room.isLocked ? '#F59A45' : room.isPaused ? '#3B82F6' : 'var(--dashboard-card-light, #BFD1F0)'} stopOpacity={room.isEmergency ? .55 : room.isLocked || room.isPaused ? .44 : .12} />
          <stop offset=".58" stopColor={room.isEmergency ? '#CF4B74' : room.isLocked ? '#F59A45' : room.isPaused ? '#3B82F6' : 'var(--dashboard-card-middle, #8EAAD8)'} stopOpacity={room.isEmergency ? .18 : room.isLocked || room.isPaused ? .18 : .045} />
          <stop offset="1" stopColor={room.isEmergency ? '#CF4B74' : room.isLocked ? '#F59A45' : room.isPaused ? '#3B82F6' : 'var(--dashboard-card-end, #DBE5F7)'} stopOpacity={room.isEmergency ? .025 : room.isLocked || room.isPaused ? .04 : .01} />
        </linearGradient>
      </defs>
      <path style={{ fill: `url(#ios-tint-${descriptionId})` }} d="M 138 0 H 500 C 580 0 610 35 635 105 C 660 175 705 185 770 185 H 862 A 138 138 0 0 1 1000 323 V 662 A 138 138 0 0 1 862 800 H 138 A 138 138 0 0 1 0 662 V 138 A 138 138 0 0 1 138 0 Z" vectorEffect="non-scaling-stroke" />
    </svg>
    <div className="ios-room-card__team">
      {primarySignal ? (
        <span className="ios-room-card__status-circles">
          {signalCircle(primarySignal)}
          {otherSignals.length > 0 && <span className="ios-room-card__status-extra">{otherSignals.map(signalCircle)}</span>}
        </span>
      ) : (
        <span className="ios-room-card__efficiency"
          title={tr(`Efektivita: podíl cyklů v uplynulé pracovní době. ${daily.shift}`)}
          aria-label={tr(`Efektivita ${daily.efficiency === null ? 'není k dispozici' : `${daily.efficiency} procent`}`)}>
          {tr(daily.efficiency ?? '—')}{tr(daily.efficiency !== null && '%')}
        </span>
      )}
      <span className="ios-room-card__people"><span title={room.staff?.doctor?.name}>{room.staff?.doctor?.name || tr('Personál')}</span><small title={room.staff?.nurse?.name}>{room.staff?.nurse?.name || tr('Přiřadit tým')}</small></span>
    </div>
    <button className="ios-room-card__action ios-room-card__emergency" type="button" onClick={event => handleAction(event, onEmergency)} aria-label={tr(room.isEmergency ? 'Zrušit stav nouze' : 'Vyhlásit stav nouze')} aria-pressed={room.isEmergency}><AlertCircle aria-hidden="true" /></button>
    <button className="ios-room-card__action ios-room-card__lock" type="button" onClick={event => handleAction(event, onLock)} aria-label={tr(room.isLocked ? 'Odemknout sál' : 'Uzamknout sál')} aria-pressed={room.isLocked}><Lock aria-hidden="true" /></button>
    <div className="ios-room-card__identity">
      <span className="ios-room-card__cycle" title={t("{0} · {1} dokončených cyklů", tr(currentStep.title), tr(todayOperationCount))}>
        <svg viewBox="2.5 2.5 51 51" aria-hidden="true"><circle className="ios-room-card__progress" cx="28" cy="28" r="24" strokeDasharray={2 * Math.PI * 24} strokeDashoffset={2 * Math.PI * 24 * (strokeDashoffset / strokeDasharray)} /></svg>
        {tr(room.isEmergency ? <AlertCircle aria-label={tr("Nouzový stav")} /> : room.isLocked ? <Lock aria-label={tr("Uzamčeno")} /> : room.isPaused ? <Pause aria-label={tr("Pauza")} /> : <span>{tr(todayOperationCount)}</span>)}
      </span>
      <span className="ios-room-card__name"><strong>{room.name}</strong><small>{tr(room.isEmergency ? 'EMERGENCY' : room.isLocked ? 'UZAMČENO' : room.isPaused ? 'PAUZA' : room.department)}</small></span>
    </div>
    {tr(acuteSummary && <div className="ios-room-card__acute"><AcuteDashboardBadge summary={acuteSummary} /></div>)}
    <div className="ios-room-card__schedule"><span>{tr("Rozpis oborů (Dopol. / Odpol.)")}</span><div>{tr(specialtySlot(scheduledSpecialties.morning, 'dopoledne'))}<i aria-hidden="true" />{tr(specialtySlot(scheduledSpecialties.afternoon, 'odpoledne'))}</div></div>
  </div>
  );
}, (prev, next) => {
  // Custom comparator — re-renderuj pouze když se změní DATA sálu, nikoli callbacky.
  // Inline arrow funkce z parenta (() => setSelectedRoomId(room.id) atd.) se vždy
  // recreatují, což jinak invaliduje React.memo a způsobuje, že se VŠECHNY karty
  // re-renderují při jakékoli změně v rooms[]. Tohle je kritická perf optimalizace
  // pro dashboard se 6+ kartami obsahujícími drahá SVG / glassmorph efekty.
  // Callbacky jsou de facto pure (jen volají setRooms s room.id), takže stale
  // closure neničí logiku.
  const previousSpecialties = prev.specialties ?? [];
  const nextSpecialties = next.specialties ?? [];
  // Stav načítání rozpisu a denní historie se mění bez změny sálu; bez nich
  // karta zůstala u „Načítám…“ nebo bez prostojů až do obnovení stránky.
  return prev.room === next.room
    && prev.acuteSummary === next.acuteSummary
    && prev.dailyRoom === next.dailyRoom
    && prev.dailyHistoryReady === next.dailyHistoryReady
    && prev.showDailyMetrics === next.showDailyMetrics
    && prev.scheduleLoading === next.scheduleLoading
    && prev.scheduleUnavailable === next.scheduleUnavailable
    && previousSpecialties.length === nextSpecialties.length
    && previousSpecialties.every((specialty, index) => (
      specialty.departmentId === nextSpecialties[index]?.departmentId
      && specialty.dayPart === nextSpecialties[index]?.dayPart
    ));
});

export default RoomCard;
