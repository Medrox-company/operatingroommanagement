'use client';
// i18n-presentation-enabled
import { t, tr } from '../../lib/i18n/translate';
import { getAppLanguage } from '../../lib/i18n/language';
import { useAppLanguage } from '../../contexts/LanguageContext';


import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bell, ChevronRight, Clock3, Grip, LayoutGrid, Phone, Rows3, UsersRound, ShieldAlert, LogIn, Pause, MessageSquare } from 'lucide-react';
import type { OperatingRoom } from '../../types';
import { useAuth } from '../../contexts/AuthContext';
import { useWorkflowStatusesContext } from '../../contexts/WorkflowStatusesContext';
import { useRealtimeContext } from '../../contexts/RealtimeContext';
import { useNowMinuteMs } from '../../hooks/useSharedClock';
import { filterMobileRooms, mobileElapsed, mobileEndTime, mobileRoomPhase, readableInk, type MobileRoomFilter } from '../../lib/mobile-room-display';
import { useIsMobileDark } from '../../hooks/useIsMobileDark';
import { mobileRoomPhaseVisual } from '../../lib/mobile-room-phase-visual';
import MobileRoomOrbit from './MobileRoomOrbit';
import MobileRoomQuickActions from './MobileRoomQuickActions';
import { acuteDashboardDescription, type AcuteDashboardRoomSummary } from '../../lib/acute-dashboard';
import AcuteDashboardBadge from '../room/AcuteDashboardBadge';
import './mobile-overview.css';
import './mobile-overview-orbit.css';

const BAND = {
  light: { alpha: 0.65, surface: '#FDFEFF' },
  dark: { alpha: 0.72, surface: '#131F49' },
};

/** Kolik musí stisk vydržet, než se otevře nabídka akcí. */
const LONG_PRESS_MS = 500;
/** Posun prstu, po kterém už jde o scrollování, ne o podržení. */
const LONG_PRESS_TOLERANCE_PX = 10;

interface MobileRoomOverviewProps {
  rooms: OperatingRoom[];
  roomsLoaded: boolean;
  viewControls?: React.ReactNode;
  onSelectRoom: (id: string) => void;
  onEmergency: (id: string) => void;
  onLock: (id: string) => void;
  onMessage?: (id: string) => void;
  onNavigate?: (view: string) => void;
  acuteByRoom?: ReadonlyMap<string, AcuteDashboardRoomSummary>;
}

export default function MobileRoomOverview({ rooms, roomsLoaded, viewControls, onSelectRoom, onEmergency, onLock, onMessage, onNavigate, acuteByRoom }: MobileRoomOverviewProps) {
  useAppLanguage();
  const { hasModuleAccess } = useAuth();
  const { workflowStatuses } = useWorkflowStatusesContext();
  const { connected } = useRealtimeContext();
  const now = useNowMinuteMs();
  const isDark = useIsMobileDark();
  const band = isDark ? BAND.dark : BAND.light;
  // Hledání sálů se na telefonu neujalo — seznam je krátký a filtry stačí.
  const [layout, setLayout] = useState<'grid' | 'rows'>('grid');
  useEffect(() => {
    try { if (localStorage.getItem('or-room-card-layout') === 'rows') setLayout('rows'); } catch { /* Storage is optional. */ }
  }, []);
  const changeLayout = (value: 'grid' | 'rows') => {
    setLayout(value);
    try { localStorage.setItem('or-room-card-layout', value); } catch { /* Keep the visible choice. */ }
  };
  const [filter, setFilter] = useState<MobileRoomFilter>('all');
  const visibleRooms = useMemo(() => filterMobileRooms(rooms, workflowStatuses, filter, ''), [rooms, workflowStatuses, filter, getAppLanguage()]);
  const statusCounts = workflowStatuses.map((status, index) => ({
    index,
    title: status.title || status.name || 'Status',
    color: mobileRoomPhaseVisual(status).color,
    count: rooms.filter(room => room.currentStepIndex === index).length,
  })).filter(status => status.count > 0);
  const unknownCount = rooms.filter(room => !Number.isInteger(room.currentStepIndex) || !workflowStatuses[room.currentStepIndex]).length;
  const hasNotice = rooms.some(room => room.noticeMessage || room.isEmergency);

  // Nabídka akcí po dlouhém stisku. Drží se jen id — objekt sálu se při
  // každém refreshi nahrazuje novým, takže by nabídka ukazovala stará data.
  const [quickActionsId, setQuickActionsId] = useState<string | null>(null);
  const quickActionsRoom = quickActionsId ? rooms.find(room => room.id === quickActionsId) ?? null : null;
  const pressRef = useRef<{ timer: number | null; x: number; y: number; opened: boolean }>({ timer: null, x: 0, y: 0, opened: false });

  const cancelPress = useCallback(() => {
    if (pressRef.current.timer === null) return;
    window.clearTimeout(pressRef.current.timer);
    pressRef.current.timer = null;
  }, []);

  useEffect(() => cancelPress, [cancelPress]);

  const openQuickActions = useCallback((roomId: string, suppressNextClick = true) => {
    pressRef.current.opened = suppressNextClick;
    // Krátká vibrace potvrdí, že se stisk počítá — jinak uživatel drží naslepo.
    navigator.vibrate?.(18);
    setQuickActionsId(roomId);
  }, []);

  const startPress = useCallback((roomId: string, event: React.PointerEvent) => {
    cancelPress();
    pressRef.current.opened = false;
    pressRef.current.x = event.clientX;
    pressRef.current.y = event.clientY;
    pressRef.current.timer = window.setTimeout(() => {
      pressRef.current.timer = null;
      openQuickActions(roomId);
    }, LONG_PRESS_MS);
  }, [cancelPress, openQuickActions]);

  const movePress = useCallback((event: React.PointerEvent) => {
    if (pressRef.current.timer === null) return;
    const dx = Math.abs(event.clientX - pressRef.current.x);
    const dy = Math.abs(event.clientY - pressRef.current.y);
    if (dx > LONG_PRESS_TOLERANCE_PX || dy > LONG_PRESS_TOLERANCE_PX) cancelPress();
  }, [cancelPress]);

  // Po dlouhém stisku přijde ještě klik — ten už nesmí otevřít detail sálu.
  const handleRoomClick = useCallback((roomId: string) => {
    if (pressRef.current.opened) {
      pressRef.current.opened = false;
      return;
    }
    onSelectRoom(roomId);
  }, [onSelectRoom]);

  return (
    <section className="mobile-room-overview mobile-room-overview-orbit md:hidden" lang={getAppLanguage()} aria-label={tr("Přehled operačních sálů")}>
      <header className="mro-orbit-header">
        <details className="mro-orbit-tools" onKeyDown={event => {
          if (event.key !== 'Escape') return;
          event.currentTarget.open = false;
          event.currentTarget.querySelector('summary')?.focus();
        }}>
          <summary aria-label={tr("Nastavení přehledu sálů")}><Grip aria-hidden="true" /></summary>
          <div className="mro-orbit-settings">
            <strong>{tr("Nastavení přehledu")}</strong>
            {tr(viewControls)}
            <div className="mro-layout-toggle" role="group" aria-label={tr("Rozložení sálů")}>
              <button type="button" aria-label={tr("Dva sály vedle sebe")} aria-pressed={layout === 'grid'} onClick={() => changeLayout('grid')}><LayoutGrid size={19} aria-hidden /><span>{tr("Dva sloupce")}</span></button>
              <button type="button" aria-label={tr("Podélné boxy")} aria-pressed={layout === 'rows'} onClick={() => changeLayout('rows')}><Rows3 size={19} aria-hidden /><span>{tr("Podélné karty")}</span></button>
            </div>
          </div>
        </details>
        <div className="mro-orbit-heading">
          <h1>{tr("Přehled sálů")}</h1>
          <p data-connected={connected}><span className="mro-orbit-live"><i aria-hidden="true" />{tr(connected ? 'Živě' : 'Připojuji…')}</span><span aria-hidden="true">–</span><span>{tr(roomsLoaded ? rooms.length : '—')}{tr(" sálů")}</span></p>
        </div>
        {tr(onNavigate && hasModuleAccess('alerts') ? <button type="button" className="mro-icon-button" onClick={() => onNavigate('alerts')} aria-label={tr(hasNotice ? 'Upozornění – nové zprávy' : 'Upozornění')}>
          <Bell aria-hidden="true" />{tr(hasNotice && <span className="mro-notice-dot" aria-hidden="true" />)}
        </button> : <span className="mro-orbit-header-spacer" aria-hidden="true" />)}
      </header>
      <div className="mro-orbit-statuses" aria-label={tr("Souhrn sálů")} aria-busy={!roomsLoaded}>
        {tr(roomsLoaded ? <>
          {tr(statusCounts.map(status => <span key={status.index} style={{ '--room-phase-color': status.color } as React.CSSProperties}><i aria-hidden="true" /><strong>{tr(status.count)}</strong> {tr(status.title)}</span>))}
          {tr(unknownCount > 0 && <span style={{ '--room-phase-color': '#7890A8' } as React.CSSProperties}><i aria-hidden="true" /><strong>{tr(unknownCount)}</strong>{tr(" Stav není k dispozici")}</span>)}
        </> : <span>{tr("Načítám stavy…")}</span>)}
      </div>

      <div className="mro-filters" role="group" aria-label={tr("Filtrovat sály")}>
        {tr(([['all', 'Všechny'], ['active', 'Probíhá'], ['ready', 'Připraveno']] as const).map(([value, label]) => (
          <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}>{tr(label)}</button>
        )))}
      </div>

      {!roomsLoaded ? <p className="mro-empty" role="status">{tr("Načítám operační sály…")}</p> : (
        <>
          <p className="sr-only" role="status">{tr("Zobrazeno ")}{tr(visibleRooms.length)}{tr(" sálů odpovídajících filtru. Celkem ")}{tr(rooms.length)}{tr(" sálů.")}</p>
          <ul className="mro-room-list" data-layout={layout}>
            {visibleRooms.map(room => {
              const phase = mobileRoomPhase(room, workflowStatuses);
              const configuredPhase = mobileRoomPhaseVisual(workflowStatuses[room.currentStepIndex]);
              const badges = [
                { active: !!room.patientCalledAt && !room.patientArrivedAt, kind: 'call', title: 'Pacient přivolán', Icon: Phone },
                { active: !!room.isEnhancedHygiene, kind: 'hygiene', title: 'Infekční režim', Icon: ShieldAlert },
                { active: !!room.patientArrivedAt, kind: 'arrival', title: 'Pacient na sále', Icon: LogIn },
                { active: !!room.isPaused, kind: 'pause', title: 'Pauza', Icon: Pause },
                { active: !!room.noticeMessage?.trim(), kind: 'message', title: 'Zpráva pro sál', Icon: MessageSquare },
              ].filter(badge => badge.active);
              const surfaceColor = room.isEmergency || room.isLocked ? phase.color
                : room.isEnhancedHygiene ? 'var(--color-warning, #FFB020)'
                : room.isPaused ? 'var(--color-info, #5B8DEF)'
                : phase.ready || !workflowStatuses[room.currentStepIndex] ? 'transparent'
                : configuredPhase.color;
              const assignedTeam = [room.staff?.doctor?.name, room.staff?.nurse?.name].filter(name => typeof name === 'string' && name.trim()).length;
              const elapsed = phase.active ? mobileElapsed(room.operationStartedAt || room.phaseStartedAt, now) : '—';
              const phaseInk = readableInk(phase.color, band.alpha, band.surface);
              const phaseVeil = phaseInk === '#FFFFFF' ? '#05070F' : '#FFFFFF';
              const acuteSummary = acuteByRoom?.get(room.id);
              return (
                // Phase color follows the hospital workflow, including its custom statuses.
                <li
                  key={room.id}
                  className="mro-room m-unified-card"
                  data-emergency={room.isEmergency || undefined}
                  data-locked={room.isLocked || undefined}
                  data-emphasized={!phase.ready ? 'true' : undefined}
                  style={{
                    '--room-phase-color': configuredPhase.color,
                    '--room-surface-color': surfaceColor,
                    '--room-phase-ink': phaseInk,
                    '--room-phase-veil': phaseVeil,
                  } as React.CSSProperties}
                >
                  {/* Ťuknutí otevře detail, podržení nabídku akcí. Kontextové menu
                      systému se potlačuje, jinak by iOS nad kartou vyskočilo vlastní. */}
                  <button
                    type="button"
                    className="mro-room-open"
                    onClick={() => handleRoomClick(room.id)}
                    onPointerDown={event => startPress(room.id, event)}
                    onPointerMove={movePress}
                    onPointerUp={cancelPress}
                    onPointerCancel={cancelPress}
                    onPointerLeave={cancelPress}
                    onContextMenu={event => { event.preventDefault(); cancelPress(); openQuickActions(room.id, event.detail !== 0); }}
                    onKeyDown={event => {
                      if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
                      event.preventDefault();
                      openQuickActions(room.id, false);
                    }}
                    aria-label={t("Sál {0}, {1}. Uplynulo {2}, odhad konce {3}.{4} {5} Otevřít detail. Podržením nebo klávesou nabídky otevřít rychlé akce.", room.name, tr(phase.title), tr(elapsed), tr(phase.active ? mobileEndTime(room.estimatedEndTime) : 'není k dispozici'), tr(` Přiřazený tým ${assignedTeam} ze 2 rolí.`), tr(acuteDashboardDescription(acuteSummary)))}
                  >
                    <span className="mro-room-identity">
                      <span className="mro-orbit-room-kicker"><span className={badges.length ? 'sr-only' : undefined}>{tr("Operační sál")}</span></span>
                      <strong className="m-unified-card-title">{room.name}</strong>
                      {tr(room.isEnhancedHygiene && <small>{tr("Hygienický režim")}</small>)}
                      {tr(room.patientArrivedAt && <small>{tr("Pacient na sále")}</small>)}
                      <AcuteDashboardBadge summary={acuteSummary} mobile />
                    </span>
                    <>
                      <MobileRoomOrbit room={room} statuses={workflowStatuses} title={tr(phase.title)} />
                      <span className="mro-orbit-card-footer">
                        <span className="mro-orbit-end"><Clock3 aria-hidden="true" /><span><span>{tr("Odhad konce")}</span><strong>{tr(phase.active ? mobileEndTime(room.estimatedEndTime) : '—')}</strong><small>{tr("Uplynulo ")}{tr(elapsed)}</small></span></span>
                        <span className="mro-orbit-team" aria-label={t("Přiřazený tým {0} ze 2 rolí", tr(assignedTeam))}><UsersRound aria-hidden="true" /><span>{tr("Tým")}<strong>{tr(assignedTeam === 2 ? 'kompletní' : `${assignedTeam} / 2`)}</strong></span></span>
                      </span>
                    </>
                    {tr(badges.length > 0 && <span className="mro-status-badges">{tr(badges.map(({ kind, title, Icon }) => <span key={kind} className="mro-call-badge" data-kind={kind} title={tr(title)}><Icon aria-hidden="true" /><span className="sr-only">{tr(title)}</span></span>))}</span>)}
                    <span className="mro-room-chevron" aria-hidden><ChevronRight size={18} /></span>
                  </button>
                </li>
              );
            })}
          </ul>
          {tr(visibleRooms.length === 0 && <div className="mro-empty"><strong>{tr(rooms.length === 0 ? 'Zatím nejsou k dispozici žádné sály' : 'Žádný sál neodpovídá filtru')}</strong><p>{tr(rooms.length === 0 ? 'Sály se zobrazí po přiřazení k vašemu zařízení.' : 'Zkuste jiný filtr nebo zobrazte všechny sály.')}</p>{tr(rooms.length > 0 && <button type="button" onClick={() => setFilter('all')}>{tr("Zobrazit všechny")}</button>)}</div>)}
        </>
      )}

      {tr(quickActionsRoom && (
        <MobileRoomQuickActions
          room={quickActionsRoom}
          phaseTitle={mobileRoomPhase(quickActionsRoom, workflowStatuses).title}
          phaseColor={mobileRoomPhase(quickActionsRoom, workflowStatuses).color}
          onEmergency={() => onEmergency(quickActionsRoom.id)}
          onLock={() => onLock(quickActionsRoom.id)}
          onMessage={onMessage ? () => onMessage(quickActionsRoom.id) : undefined}
          onOpenDetail={() => onSelectRoom(quickActionsRoom.id)}
          onClose={() => setQuickActionsId(null)}
        />
      ))}
    </section>
  );
}
