'use client';
import { getAppLanguage } from '../lib/i18n/language';
// i18n-presentation-enabled
import { tr } from '../lib/i18n/translate';
import { useAppLanguage } from '../contexts/LanguageContext';


import React, { memo, useLayoutEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { Cuboid, HelpCircle, LayoutGrid, Shield } from 'lucide-react';
import type { OperatingRoom } from '../types';
import LiveClock from './LiveClock';
import RoomCard from './RoomCard';
import MobileRoomOverview from './mobile/MobileRoomOverview';
import { MobileHeader } from './mobile/MobileShell';
import { useCurrentRoomSpecialties } from '../hooks/useCurrentRoomSpecialties';
import { useTimelineCompletedOperations } from '../hooks/useTimelineCompletedOperations';
import { mergeCompletedOperations } from '../lib/completed-operations';
import ModulePageHeading from './ModulePageHeading';
import { useHospital } from '../contexts/HospitalContext';
import { useAuth } from '../contexts/AuthContext';
import { preloadSpatialProject } from '../hooks/useSpatialProject';
import SpatialLoadingBar from './spatial/SpatialLoadingBar';
import { useDashboardGridLayout } from '../hooks/useDashboardGridLayout';
import { useMediaQuery } from '../hooks/useMediaQuery';
import type { AcuteDashboardRoomSummary } from '../lib/acute-dashboard';
import { resolveDashboardView, type DashboardView } from '../lib/dashboard-view';
import LanguageSwitcher from './i18n/LanguageSwitcher';
import './tutorial/tutorial.css';
import './dashboard/dashboard-ios.css';

const loadSpatialDashboard = () => import('./spatial/SpatialDashboardView');

// Nápověda se načítá až při spuštění — nese s sebou celý detail sálu.
const TutorialOverlay = dynamic(() => import('./tutorial/TutorialOverlay'), { ssr: false });

const SpatialDashboardView = dynamic(loadSpatialDashboard, {
  ssr: false,
  loading: () => <div className="mobile-spatial-module-loading">
    <div className="md:hidden"><MobileHeader kicker={tr("Operační sály")} title={tr("Operační blok")} /></div>
    <SpatialLoadingBar label={tr("Načítám 3D engine")} initial={6} ceiling={34} />
  </div>,
});

interface DashboardModuleProps {
  rooms: OperatingRoom[];
  roomsLoaded: boolean;
  onSelectRoom: (roomId: string) => void;
  onEmergency: (roomId: string) => void;
  onLock: (roomId: string) => void;
  onMessage?: (roomId: string) => void;
  onNavigate?: (view: string) => void;
  acuteByRoom?: ReadonlyMap<string, AcuteDashboardRoomSummary>;
}

function readDashboardView(activeHospitalId: string | null, canViewSpatial: boolean): DashboardView {
  if (!activeHospitalId || typeof window === 'undefined') return 'cards';
  try {
    return resolveDashboardView(window.localStorage.getItem(`or-dashboard-view:${activeHospitalId}`), canViewSpatial);
  } catch {
    // Blokované úložiště nesmí zabránit otevření dashboardu.
    return 'cards';
  }
}

const DashboardModule: React.FC<DashboardModuleProps> = ({
  rooms: sourceRooms,
  roomsLoaded,
  onSelectRoom,
  onEmergency,
  onLock,
  onMessage,
  onNavigate,
  acuteByRoom,
}) => {
  useAppLanguage();
  const { activeHospitalId } = useHospital();
  const { hasSubmoduleAccess } = useAuth();
  const isDesktop = useMediaQuery('(min-width: 768px)');
  // Mobile always uses room cards; keep the saved desktop selection intact.
  const canViewSpatial = isDesktop && hasSubmoduleAccess('dashboard.spatial');
  // Modul je client-only; uložený pohled musí platit už při návratovém renderu.
  const [dashboardView, setDashboardView] = useState<DashboardView>(() => readDashboardView(activeHospitalId, canViewSpatial));
  const [spatialMounted, setSpatialMounted] = useState(dashboardView === 'spatial');
  const [cameraMode, setCameraMode] = useState<'spatial' | 'plan'>('spatial');
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const { currentByRoom, scheduleLoading, scheduleUnavailable } = useCurrentRoomSpecialties();

  const warmSpatialView = React.useCallback(() => {
    if (!canViewSpatial || !activeHospitalId) return;
    void loadSpatialDashboard().catch(() => undefined);
    void preloadSpatialProject(activeHospitalId).catch(() => undefined);
  }, [activeHospitalId, canViewSpatial]);

  useLayoutEffect(() => {
    // Retire the old facility-scoped preference after render. Other saved
    // views, including a temporarily inaccessible 3D view, stay untouched.
    if (activeHospitalId) {
      try {
        const key = `or-dashboard-view:${activeHospitalId}`;
        const saved = window.localStorage.getItem(key);
        if (saved === 'carousel' || saved === 'ios') window.localStorage.setItem(key, 'cards');
      } catch {
        // The resolver still opens cards when storage is unavailable.
      }
    }
    // I změnu zařízení/oprávnění promítneme před malováním, ne až po něm.
    const savedView = readDashboardView(activeHospitalId, canViewSpatial);
    setDashboardView(savedView);
    if (savedView === 'spatial') {
      setSpatialMounted(true);
      warmSpatialView();
    }
  }, [activeHospitalId, canViewSpatial, warmSpatialView]);

  // Warm 3D only on explicit pointer/focus intent or when it is selected.
  // Loading Three.js automatically competes with card graphics at startup.

  const changeDashboardView = (view: DashboardView) => {
    if (view === 'spatial' && !canViewSpatial) return;
    if (view === 'spatial') {
      setSpatialMounted(true);
      warmSpatialView();
    }
    setDashboardView(view);
    if (activeHospitalId) {
      try {
        window.localStorage.setItem(`or-dashboard-view:${activeHospitalId}`, view);
      } catch {
        // Volba stále funguje v aktuálním zobrazení, i když ji prohlížeč neuloží.
      }
    }
  };

  // Číslo uprostřed karty = počet dokončených cyklů provozního dne. Samotný
  // archiv u sálu na to nestačí: zapisuje ho klient jen při vlastním přechodu
  // do „Sál připraven", takže výkony ukončené z jiného zařízení nebo databázovým
  // triggerem v něm chybí. Log událostí je úplný a chodí realtime, proto ho sem
  // přimícháváme stejně jako v Timeline (SWR cache je pro oba moduly společná).
  const { completedOperationsByRoom, recordedOperationsByRoom, historyReady } = useTimelineCompletedOperations();
  const dailyRooms = useMemo(() => new Map(sourceRooms.map(room => [room.id, {
    ...room,
    completedOperations: mergeCompletedOperations(room.completedOperations ?? [], recordedOperationsByRoom?.get(room.id) ?? []),
  }])), [sourceRooms, recordedOperationsByRoom, getAppLanguage()]);
  const rooms = useMemo(() => sourceRooms.map((room) => {
    const eventOperations = completedOperationsByRoom.get(room.id) ?? [];
    if (eventOperations.length === 0) return room;
    return {
      ...room,
      completedOperations: mergeCompletedOperations(room.completedOperations ?? [], eventOperations),
    };
  }), [completedOperationsByRoom, sourceRooms, getAppLanguage()]);
  const viewToggle = (
    <div className="dashboard-view-switch" role="group" aria-label={tr("Zobrazení dashboardu")}>
      {tr(([
        ['cards', 'Karty', LayoutGrid],
        ['spatial', '3D dispozice', Cuboid],
      ] as const).filter(([value]) => value !== 'spatial' || canViewSpatial).map(([value, label, Icon]) => (
        <button
          key={value}
          type="button"
          onPointerEnter={value === 'spatial' ? warmSpatialView : undefined}
          onFocus={value === 'spatial' ? warmSpatialView : undefined}
          onPointerDown={value === 'spatial' ? warmSpatialView : undefined}
          onClick={() => changeDashboardView(value)}
          aria-label={tr(label)}
          title={tr(label)}
          aria-pressed={dashboardView === value}
          className="dashboard-view-option"
        >
          <Icon className="h-4 w-4" strokeWidth={1.7} />
          <span>{tr(label)}</span>
        </button>
      )))}
    </div>
  );

  const spatialMode = canViewSpatial && dashboardView === 'spatial';
  const desktopCards = isDesktop && dashboardView === 'cards';
  const gridRef = useDashboardGridLayout(
    rooms.length,
    roomsLoaded && !spatialMode && rooms.length > 0,
    acuteByRoom?.size ? 360 : desktopCards ? 200 : 280,
    desktopCards ? 'ios' : 'default',
  );

  return (
    <div className={`app-module-shell dashboard-module statistics-module h-full w-full overflow-y-auto px-4 py-6 pb-mobile-nav sm:px-6 md:py-10 md:pb-10 md:pl-32 md:pr-10 mobile-safe-top ${desktopCards ? 'dashboard-ios-cards-screen' : ''} ${spatialMode ? 'spatial-dashboard-module' : ''}`}>
      <div aria-hidden className="mobile-theme-surface fixed inset-0 -z-10 md:hidden" />
      <div className={`app-module-content ${spatialMode ? 'flex h-full min-h-0 flex-col' : 'dashboard-cards-layout'}`}>
        {tr(!spatialMode && <MobileRoomOverview rooms={rooms} roomsLoaded={roomsLoaded} onSelectRoom={onSelectRoom} onEmergency={onEmergency} onLock={onLock} onMessage={onMessage} onNavigate={onNavigate} acuteByRoom={acuteByRoom} />)}

        {/* Hlavička karet se přizpůsobuje dostupné šířce; 3D má vlastní layout. */}
        <header className="dashboard-page-header mb-7 hidden min-w-0 flex-shrink-0 grid-cols-[minmax(0,1fr)_auto] items-end gap-[clamp(1rem,3vw,3rem)] md:grid md:pr-2">
          <ModulePageHeading showClock={false}
            icon={Shield}
            kicker={tr("APLIKACE PRO ŘÍZENÍ OPERAČNÍCH SÁLŮ")}
            title={tr("OPERAČNÍ")}
            mutedTitle={tr("SÁLY")}
            titleClassName="truncate"
            actions={viewToggle}
            titleAfter={(
              <button
                type="button"
                className="dashboard-help-button"
                onClick={() => setTutorialOpen(true)}
                aria-label={tr("Spustit interaktivní nápovědu")}
                title={tr("Interaktivní nápověda")}
              >
                <HelpCircle strokeWidth={1.7} aria-hidden />
              </button>
            )}
          />
          <LiveClock />
        </header>

        <div className={spatialMode ? 'min-h-0 flex-1' : 'dashboard-card-content'}>
          {tr(!roomsLoaded ? (
            <div className={`${spatialMode ? 'flex' : 'hidden md:flex'} flex-col items-center justify-center md:py-32 gap-3`}>
              {tr(spatialMode && <div className="md:hidden w-full">
                <MobileHeader kicker={tr("Operační sály")} title={tr("Operační blok")} />
              </div>)}
              <div className="w-7 h-7 border-2 border-[#C7D4E8] border-t-[#2952C8] md:border-white/20 md:border-t-white/70 rounded-full animate-spin" />
              <p className="text-sm text-[#7C8AA5] md:text-white/40">{tr("Načítám operační sály…")}</p>
            </div>
          ) : (
            <>
              {tr(canViewSpatial && spatialMounted && (
                <div className={spatialMode ? 'h-full min-h-0' : 'hidden'} aria-hidden={!spatialMode}>
                  <SpatialDashboardView
                    rooms={rooms}
                    onSelectRoom={onSelectRoom}
                    onSwitchToCards={() => changeDashboardView('cards')}
                    cameraMode={cameraMode}
                    onCameraModeChange={setCameraMode}
                  />
                </div>
              ))}
              {tr(!spatialMode && (
                rooms.length === 0 ? (
                  <div className="dashboard-empty-state hidden md:flex" role="status">
                    <LayoutGrid aria-hidden="true" strokeWidth={1.4} />
                    <h2>{tr("Zatím nejsou k dispozici žádné sály")}</h2>
                    <p>{tr("Sály se zde zobrazí po přiřazení k vašemu zdravotnickému zařízení.")}</p>
                  </div>
                ) : (
                <div ref={gridRef} className={`dashboard-room-grid ${desktopCards ? 'dashboard-ios-grid' : ''}`}>
                  {tr(rooms.map((room) => (
                    <RoomCard
                      showDailyMetrics
                      dailyRoom={dailyRooms.get(room.id)}
                      dailyHistoryReady={historyReady}
                      key={room.id}
                      room={room}
                      specialties={currentByRoom.get(room.id)}
                      scheduleLoading={scheduleLoading}
                      scheduleUnavailable={scheduleUnavailable}
                      acuteSummary={acuteByRoom?.get(room.id)}
                      onClick={() => onSelectRoom(room.id)}
                      onEmergency={() => onEmergency(room.id)}
                      onLock={() => onLock(room.id)}
                    />
                  )))}
                </div>
                )
              ))}
            </>
          ))}
        </div>
        {tr(!spatialMode && <footer className="dashboard-ios-footer">
          <div className="dashboard-ios-footer__row">
            <div className="dashboard-ios-brand" aria-label={tr("OperatingRoom")}>
              <span className="dashboard-ios-brand__mark" aria-hidden="true"><img src="/images/mobile-login-logo.webp" alt="" /></span>
              <span>{tr("Operating")}<span>{tr("Room")}</span></span>
            </div>
            <LanguageSwitcher />
          </div>
          <p>{tr("OperatingRoom Management System · Medrox · Canada · Czech Republic")}</p>
        </footer>)}
      </div>
      {tr(tutorialOpen && <TutorialOverlay onClose={() => setTutorialOpen(false)} />)}
    </div>
  );
};

export default memo(DashboardModule);
