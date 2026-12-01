'use client';
// i18n-presentation-enabled
import { tr } from './lib/i18n/translate';
import { useAppLanguage } from './contexts/LanguageContext';
import { syncAppThemeAcrossTabs } from './lib/app-theme';


import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import dynamic from 'next/dynamic';
import { SWRConfig } from 'swr';
import Sidebar from './components/Sidebar';
import { LanguageProvider } from './contexts/LanguageContext';
import RoomNoticeComposer from './components/RoomNoticeComposer';
import MobileNav from './components/MobileNav';
import PlaceholderView from './components/PlaceholderView';
import './components/mobile/mobile-auth-loading.css';
import './components/mobile/mobile-alerts-orbit.css';
import './components/mobile/mobile-module-headings.css';
import './components/mobile/mobile-app-background.css';

// ── Lazy-load těžkých modulů (nejsou výchozí pohled) → menší úvodní bundle,
//    rychlejší a stabilnější start. Načtou se až při přepnutí na daný modul. ──
const ModuleLoader = () => { useAppLanguage(); return (
  <div className="w-full h-full flex items-center justify-center py-32">
    <div className="app-module-loading-spinner w-7 h-7 border-2 rounded-full animate-spin" />
  </div>
); };
const RoomDetail = dynamic(() => import('./components/RoomDetail'), { ssr: false, loading: ModuleLoader });
const DashboardModule = dynamic(() => import('./components/DashboardModule'), { ssr: false, loading: ModuleLoader });
const TimelineModule = dynamic(() => import('./components/TimelineModule'), { ssr: false, loading: ModuleLoader });
const AcuteRequestsModule = dynamic(() => import('./components/AcuteRequestsModule'), { ssr: false, loading: ModuleLoader });
const StatisticsModule = dynamic(() => import('./components/StatisticsModule'), { ssr: false, loading: ModuleLoader });
const StaffOverviewModule = dynamic(() => import('./components/StaffOverviewModule'), { ssr: false, loading: ModuleLoader });
const SettingsPage = dynamic(() => import('./components/SettingsPage'), { ssr: false, loading: ModuleLoader });
const FlowMonitorModule = dynamic(() => import('./components/FlowMonitorModule'), { ssr: false, loading: ModuleLoader });
import DeviceRegistration from './components/DeviceRegistration';
import IosPushSession from './components/IosPushSession';
const PushNotificationSettings = dynamic(() => import('./components/PushNotificationSettings'), { ssr: false, loading: ModuleLoader });
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppToaster, toast } from './components/ui/toast';
import { ConfirmProvider } from './components/ui/ConfirmDialog';
import { OperatingRoom, WeeklySchedule } from './types';
import { AlertTriangle } from 'lucide-react';
import { updateOperatingRoom, advanceRoomStepIfUnchanged, logNotificationEvent, setDatabaseHospitalId, transformSingleRoom } from './lib/db';
import { AuthProvider, useAuth, type User } from './contexts/AuthContext';
import { HospitalProvider, useHospital } from './contexts/HospitalContext';
import { RealtimeProvider } from './contexts/RealtimeContext';
import { WorkflowStatusesProvider, useWorkflowStatusesContext } from './contexts/WorkflowStatusesContext';
import LoginPage from './components/LoginPage';
import { useEmergencyAlert } from './hooks/useEmergencyAlert';
import { useOperatingRoomsData } from './hooks/useOperatingRoomsData';
import { SIDEBAR_ITEMS } from './constants';
import { useAcuteRequests } from './hooks/useAcuteRequests';
import { isActiveAcuteRequest, type AcuteRequest } from './lib/acute-requests';
import { getAcuteRoomContext } from './lib/acute-room-context';
import { useAcuteCycleLinks } from './hooks/useAcuteCycleLinks';
import { startAcuteRoomCycle } from './lib/acute-cycle-links-client';
import { getAcuteDashboardByRoom, type AcuteDashboardRoomSummary } from './lib/acute-dashboard';

// Main App Content - Operating Rooms Management System
type CompletedOperations = NonNullable<OperatingRoom['completedOperations']>;
type RoomStatusHistory = NonNullable<OperatingRoom['statusHistory']>;
type StaffAssignmentField = 'doctor_id' | 'nurse_id';
type StaffAssignmentUpdate = Partial<Record<StaffAssignmentField, string | null>>;
const EMPTY_ACUTE_BY_ROOM: ReadonlyMap<string, AcuteDashboardRoomSummary> = new Map();

const SWR_OPTIONS = {
  revalidateOnFocus: false,
  revalidateOnReconnect: true,
  dedupingInterval: 10_000,
  errorRetryCount: 2,
  keepPreviousData: true,
};

const AppContent: React.FC = () => {
  useAppLanguage();
  const {
    isAuthenticated,
    isLoading: authLoading,
    permissionsLoading,
    isAdmin,
    isSuperAdmin,
    hasModuleAccess,
    modules,
    user,
  } = useAuth();
  const { activeHospitalId, loading: hospitalLoading } = useHospital();
  const { workflowStatuses } = useWorkflowStatusesContext();
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [selectedAcuteRoom, setSelectedAcuteRoom] = useState<{ requestId: string; hospitalId: string; userId: string } | null>(null);
  const acuteRoomOpenerRef = useRef<HTMLElement | null>(null);
  const acuteStartInFlightRef = useRef(false);
  const acuteScopeRef = useRef({ hospitalId: activeHospitalId, userId: user?.id });
  acuteScopeRef.current = { hospitalId: activeHospitalId, userId: user?.id };
  const [currentView, setCurrentView] = useState('dashboard');
  const [settingsResetTrigger, setSettingsResetTrigger] = useState(0);
  const [planningRequest, setPlanningRequest] = useState(0);
  const [noticeComposerOpen, setNoticeComposerOpen] = useState(false);
  const [noticeDefaultRoomId, setNoticeDefaultRoomId] = useState<string | undefined>();
  const hasAnyModuleAccess = useMemo(
    () => SIDEBAR_ITEMS.some(item => hasModuleAccess(item.id)),
    [hasModuleAccess],
  );
  const {
    rooms,
    roomsLoaded,
    setRooms,
    refreshRooms,
    ensureRoomDetails,
    markRoomLocallyUpdated,
  } = useOperatingRoomsData({
    enabled: isAuthenticated && !hospitalLoading && hasAnyModuleAccess,
    loadAllDetails: currentView === 'timeline',
  });

  // Opening a request is navigation only. Clinical progression keeps the
  // existing explicit room actions; no acute request or phase is changed here.
  const acuteRoomEnabled = Boolean(selectedAcuteRoom && isAuthenticated && !hospitalLoading && !permissionsLoading
    && selectedAcuteRoom.hospitalId === activeHospitalId && selectedAcuteRoom.userId === user?.id
    && modules.some(module => module.id === 'acute-requests' && module.is_enabled)
    && hasModuleAccess('acute-requests') && hasModuleAccess('dashboard'));
  const acuteDetailDataEnabled = Boolean(selectedRoomId && isAuthenticated && !hospitalLoading && !permissionsLoading
    && modules.some(module => module.id === 'acute-requests' && module.is_enabled)
    && hasModuleAccess('acute-requests') && hasModuleAccess('dashboard'));
  const acuteDashboardDataEnabled = Boolean(currentView === 'dashboard' && isAuthenticated && !hospitalLoading && !permissionsLoading
    && modules.some(module => module.id === 'acute-requests' && module.is_enabled)
    && hasModuleAccess('acute-requests') && hasModuleAccess('dashboard'));
  // One hospital/user-scoped SWR source, shared with Timeline. Cards receive
  // only a derived map and do not each request their own copy of the queue.
  const acuteDataEnabled = acuteDetailDataEnabled || acuteDashboardDataEnabled;
  const acuteRoom = useAcuteRequests(acuteDataEnabled);
  const acuteCycles = useAcuteCycleLinks(acuteDataEnabled);
  const acuteByRoom = useMemo(() => {
    if (!acuteDashboardDataEnabled || acuteRoom.loading || acuteRoom.error || acuteCycles.loading || acuteCycles.error) {
      return EMPTY_ACUTE_BY_ROOM;
    }
    return getAcuteDashboardByRoom(acuteRoom.requests, acuteCycles.links, rooms, activeHospitalId);
  }, [acuteDashboardDataEnabled, acuteRoom.loading, acuteRoom.error, acuteRoom.requests,
    acuteCycles.loading, acuteCycles.error, acuteCycles.links, rooms, activeHospitalId]);
  const acuteRoomContext = useMemo(() => {
    if (!acuteDetailDataEnabled || acuteRoom.loading || acuteRoom.error || acuteCycles.loading || acuteCycles.error || !selectedRoomId) return null;
    const liveRoom = rooms.find(room => room.id === selectedRoomId);
    const activeLink = acuteCycles.links.find(link => link.hospitalId === activeHospitalId && link.roomId === selectedRoomId
      && !link.endedAt && Date.parse(link.operationStartedAt) === Date.parse(liveRoom?.operationStartedAt ?? ''));
    return getAcuteRoomContext(acuteRoom.requests,
      acuteRoomEnabled ? selectedAcuteRoom?.requestId ?? null : activeLink?.requestId ?? null,
      selectedRoomId, activeHospitalId, acuteCycles.links);
  }, [acuteDetailDataEnabled, acuteRoomEnabled, acuteRoom.loading, acuteRoom.error, acuteRoom.requests,
    acuteCycles.loading, acuteCycles.error, acuteCycles.links, rooms,
    selectedAcuteRoom?.requestId, selectedRoomId, activeHospitalId]);

  useEffect(() => {
    if (selectedAcuteRoom && !acuteRoomEnabled) {
      setSelectedAcuteRoom(null);
      setSelectedRoomId(null);
    }
  }, [acuteRoomEnabled, selectedAcuteRoom]);

  useEffect(() => {
    setDatabaseHospitalId(activeHospitalId);
  }, [activeHospitalId]);

  // Global error handler - prevent white screen on unhandled errors
  useEffect(() => {
    const handleError = (e: ErrorEvent) => {
      console.error('[v0] Unhandled error:', e.message);
      e.preventDefault();
    };
    const handleRejection = (e: PromiseRejectionEvent) => {
      console.error('[v0] Unhandled rejection:', e.reason);
      e.preventDefault();
    };
    window.addEventListener('error', handleError);
    window.addEventListener('unhandledrejection', handleRejection);
    return () => {
      window.removeEventListener('error', handleError);
      window.removeEventListener('unhandledrejection', handleRejection);
    };
  }, []);

  // Po prvním úspěšném načtení uloží aplikační shell a statické soubory.
  // Další otevření je rychlejší a při krátkém výpadku serveru se místo
  // systémové chybové stránky může zobrazit alespoň naposledy načtená aplikace.
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    const register = () => {
      void navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch((error) => {
        console.warn('[PWA] Service worker registration failed:', error);
      });
    };
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
    return () => window.removeEventListener('load', register);
  }, []);

  // Emergency audio je směrované pouze na stanici s otevřeným příslušným sálem.
  // Globální přehledy zachovají vizuální upozornění, ale zvuk nepřehrávají.
  useEmergencyAlert(rooms, selectedRoomId);

  // Detail načte historii jen vybraného sálu; dashboard tak zůstává lehký.
  useEffect(() => {
    if (selectedRoomId) void ensureRoomDetails(selectedRoomId);
  }, [ensureRoomDetails, selectedRoomId]);

  // Heavy modules stay on demand. A forced idle timeout competed with the
  // initial dashboard render and triggered development compilation at login.

  // Memoize selectedRoom — bez useMemo se find() spouští každý render a `selectedRoom`
  // má pokaždé jinou referenci, což spou��tí re-render RoomDetailu i když data sálu jsou
  // stejná. setRooms s funkčním updaterem zachovává reference nezměněných sálů, takže
  // useMemo zde reálně sníží re-rendery RoomDetailu na minimum.
  const selectedRoom = useMemo(
    () => rooms.find(r => r.id === selectedRoomId) || null,
    [rooms, selectedRoomId]
  );

  // Jediný klientský zdroj pravdy pro přístup do modulů. Díky tomu se stejné
  // oprávnění používá v navigaci i při přímém přepnutí pohledu.
  const isModuleEnabled = useCallback(
    (moduleId: string) => hasModuleAccess(moduleId),
    [hasModuleAccess],
  );
  const defaultView = useMemo(
    () => SIDEBAR_ITEMS.find(item => isModuleEnabled(item.id))?.id ?? 'no-access',
    [isModuleEnabled],
  );

  // Zakázaný modul přesměruje na první skutečně povolený modul. Pokud role
  // nemá nic přiděleno, zobrazí se jednoznačný stav bez přístupu místo toho,
  // aby se dashboard otevřel napevno navzdory konfiguraci superadmina.
  useEffect(() => {
    if (!isAuthenticated || authLoading || hospitalLoading || permissionsLoading) return;
    if (currentView !== defaultView && !isModuleEnabled(currentView)) {
      setSelectedRoomId(null);
      setSelectedAcuteRoom(null);
      setCurrentView(defaultView);
    }
  }, [currentView, defaultView, isModuleEnabled, isAuthenticated, authLoading, hospitalLoading, permissionsLoading]);

  const roomsRef = useRef<OperatingRoom[]>(rooms);
  roomsRef.current = rooms;

  const updateRoomStep = useCallback((
    roomId: string,
    newStepIndex: number,
    stepColor?: string,
    /** Automatický posun: zapiš jen když sál pořád stojí na této fázi. */
    onlyIfStepIndex?: number,
  ) => {
    markRoomLocallyUpdated(roomId);
    const now = new Date().toISOString();
    const currentRoom = roomsRef.current.find((room) => room.id === roomId);
    if (!currentRoom) return;

    const previousStepIndex = currentRoom.currentStepIndex;
    const isOperationStart = newStepIndex === 1 && previousStepIndex === 0;
    const isOperationComplete = newStepIndex === 0 && previousStepIndex > 0;
    let completedOperations = currentRoom.completedOperations || [];
    if (isOperationComplete && currentRoom.operationStartedAt) {
      completedOperations = [
        ...completedOperations,
        {
          startedAt: currentRoom.operationStartedAt,
          endedAt: now,
          statusHistory: currentRoom.statusHistory ? [...currentRoom.statusHistory] : [],
        },
      ];
    }

    // Historie cyklu se smí vyčistit až po návratu z poslední fáze do
    // „Sál připraven". Pevný index 7 byl chybný, protože každá nemocnice může
    // mít jiný počet aktivních workflow stavů a úklid může mít jinou pozici.
    const shouldResetHistory = newStepIndex === 0;
    const statusHistory: RoomStatusHistory = shouldResetHistory
      ? []
      : [
          ...(currentRoom.statusHistory || []),
          { stepIndex: newStepIndex, startedAt: now, color: stepColor || '#6B7280' },
        ];
    const operationStartedAt =
      isOperationStart
        ? now
        : shouldResetHistory
          ? null
          : currentRoom.operationStartedAt || null;

    const dbPayload: {
      current_step_index: number;
      phase_started_at: string;
      operation_started_at: string | null;
      status_history: RoomStatusHistory;
      completed_operations?: CompletedOperations;
    } = {
      current_step_index: newStepIndex,
      phase_started_at: now,
      operation_started_at: operationStartedAt,
      status_history: statusHistory,
    };
    // Běžný přechod fáze nesmí přepsat archiv dokončených výkonů. „Light"
    // načtení sálů totiž záměrně completed_operations neobsahuje a v klientovi
    // by se tak do DB mohla omylem uložit prázdná hodnota. Archiv zapisujeme
    // pouze ve chvíli, kdy právě vznikl nový dokončený cyklus.
    if (isOperationComplete && currentRoom.operationStartedAt) {
      dbPayload.completed_operations = completedOperations;
    }

    setRooms(prev => prev.map(room => {
      if (room.id !== roomId) return room;
      return {
        ...room,
        currentStepIndex: newStepIndex,
        phaseStartedAt: now,
        operationStartedAt,
        statusHistory,
        completedOperations,
      };
    }));

    // Zápis proběhne vždy. Případný výpadek obstará retry a následné
    // cílené načtení autoritativního stavu pouze tohoto sálu.
    if (typeof onlyIfStepIndex === 'number') {
      void advanceRoomStepIfUnchanged(roomId, onlyIfStepIndex, dbPayload);
      return;
    }
    void updateOperatingRoom(roomId, dbPayload);
  }, [markRoomLocallyUpdated, setRooms]);

  // ── Globální auto-ukončení úklidu (běží i bez otevřeného detailu sálu) ──
  // Pokud status „úklid" trvá > 30 min (+10s po upozornění), přepne sál na další
  // status. Logika je optimistická → na dalším ticku už sál není v úklidu.
  //
  // Posouvá se výhradně úklid, který začal za běhu aplikace. Sál, který byl
  // v úklidu už při otevření (typicky zůstal přes noc), se nechá být —
  // personálu by se jinak status přepnul sám hned po spuštění.
  useEffect(() => {
    const statuses = workflowStatuses || [];
    if (statuses.length === 0) return;
    const CLEAN_MS = 30 * 60 * 1000 + 10 * 1000; // 30 min + 10 s
    const sessionStartedMs = Date.now();
    const recentlyAdvanced = new Map<string, number>();

    const tick = () => {
      const now = Date.now();
      roomsRef.current.forEach((room) => {
        if (room.isPaused || room.isLocked) return;
        const idx = Math.min(Math.max(0, room.currentStepIndex || 0), statuses.length - 1);
        const step = statuses[idx];
        const name = (step?.name || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (!name.includes('uklid')) return;

        const seg = room.statusHistory && room.statusHistory.length > 0
          ? room.statusHistory[room.statusHistory.length - 1]
          : null;
        const startMs = seg && seg.stepIndex === idx
          ? new Date(seg.startedAt).getTime()
          : (room.phaseStartedAt ? new Date(room.phaseStartedAt).getTime() : NaN);
        if (isNaN(startMs)) return;

        // Úklid, který běžel už před spuštěním aplikace, automatika neposouvá.
        if (startMs < sessionStartedMs) return;

        if (now - startMs >= CLEAN_MS) {
          const last = recentlyAdvanced.get(room.id) || 0;
          if (now - last < 30000) return; // anti-duplicita
          recentlyAdvanced.set(room.id, now);
          const nextIndex = (idx + 1) % statuses.length;
          const nextColor = statuses[nextIndex]?.accent_color || statuses[nextIndex]?.color || '#6B7280';
          updateRoomStep(room.id, nextIndex, nextColor, idx);
        }
      });
    };

    tick();
    const id = setInterval(tick, 10000);
    return () => clearInterval(id);
  }, [workflowStatuses, updateRoomStep]);

  const toggleEmergency = useCallback(async (roomId: string) => {
    const currentRoom = rooms.find(r => r.id === roomId);
    if (!currentRoom) return;
    const newValue = !currentRoom.isEmergency;
    
    markRoomLocallyUpdated(roomId);
    setRooms(prev => prev.map(room =>
      room.id === roomId ? { ...room, isEmergency: newValue } : room
    ));
    await updateOperatingRoom(roomId, { is_emergency: newValue });
  }, [markRoomLocallyUpdated, rooms, setRooms]);

  const toggleLock = useCallback(async (roomId: string) => {
    const currentRoom = rooms.find(r => r.id === roomId);
    if (!currentRoom) return;
    const newValue = !currentRoom.isLocked;
    
    markRoomLocallyUpdated(roomId);
    setRooms(prev => prev.map(room =>
      room.id === roomId ? { ...room, isLocked: newValue } : room
    ));
    await updateOperatingRoom(roomId, { is_locked: newValue });
  }, [markRoomLocallyUpdated, rooms, setRooms]);

  const handleUpdateRoomEndTime = useCallback(async (roomId: string, newTime: Date | null) => {
    markRoomLocallyUpdated(roomId);
    setRooms(prev => prev.map(room =>
      room.id === roomId
        ? { ...room, estimatedEndTime: newTime ? newTime.toISOString() : undefined }
        : room
    ));
    await updateOperatingRoom(roomId, {
      estimated_end_time: newTime ? newTime.toISOString() : null,
    });
  }, [markRoomLocallyUpdated, setRooms]);

  const handleEnhancedHygieneToggle = useCallback(async (roomId: string, enabled: boolean) => {
    markRoomLocallyUpdated(roomId);
    const targetRoom = rooms.find(r => r.id === roomId);
    // Při zapnutí ulož čas aktivace; při vypnutí čas PONECHÁME, aby bod na ose zůstal.
    const hygieneAt = enabled ? new Date().toISOString() : undefined;
    setRooms(prev => prev.map(room =>
      room.id === roomId
        ? { ...room, isEnhancedHygiene: enabled, ...(enabled ? { enhancedHygieneAt: hygieneAt } : {}) }
        : room
    ));
    const saved = await updateOperatingRoom(roomId, {
      is_enhanced_hygiene: enabled,
      ...(enabled ? { enhanced_hygiene_at: hygieneAt } : {}),
    });
    // Auditní záznam vytvoříme jen po potvrzeném zápisu primárního stavu.
    if (saved && enabled) {
      void logNotificationEvent({
        roomId,
        roomName: targetRoom?.name || roomId,
        notificationType: 'infectious_patient',
        customReason: 'Zvýšený hygienický režim — infekční pacient',
      });
    }
  }, [markRoomLocallyUpdated, rooms, setRooms]);

  const handleUpdateWeeklySchedule = useCallback(async (roomId: string, schedule: WeeklySchedule) => {
    const response = await fetch('/api/admin/operating-rooms', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ id: roomId, weekly_schedule: schedule }),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || result?.success !== true) {
      throw new Error(typeof result?.error === 'string'
        ? result.error
        : 'Provozní dobu se nepodařilo uložit. Zkuste to prosím znovu.');
    }
    // Publish only a confirmed write, and merge just the schedule so a
    // concurrent status or staff change is never replaced by the form draft.
    markRoomLocallyUpdated(roomId);
    setRooms(prev => prev.map(room =>
      room.id === roomId ? { ...room, weeklySchedule: schedule } : room
    ));
  }, [markRoomLocallyUpdated, setRooms]);

  const handleStaffChange = useCallback(async (roomId: string, role: 'doctor' | 'nurse' | 'anesthesiologist', staffId: string, staffName: string) => {
    markRoomLocallyUpdated(roomId);
    const isUnassigning = !staffId && !staffName;

    // Update local state
    setRooms(prev => prev.map(room => {
      if (room.id !== roomId) return room;
      
      const updatedStaff = { ...room.staff };
      if (role === 'doctor') {
        updatedStaff.doctor = isUnassigning ? { name: null, role: 'DOCTOR' } : { id: staffId, name: staffName, role: 'DOCTOR' };
      } else if (role === 'nurse') {
        updatedStaff.nurse = isUnassigning ? { name: null, role: 'NURSE' } : { id: staffId, name: staffName, role: 'NURSE' };
      } else if (role === 'anesthesiologist') {
        updatedStaff.anesthesiologist = isUnassigning ? { name: null, role: 'ANESTHESIOLOGIST' } : { id: staffId, name: staffName, role: 'ANESTHESIOLOGIST' };
      }
      
      return { ...room, staff: updatedStaff };
    }));

    // Anesteziolog a lékař jsou na sále tatáž role — obojí se ukládá do
    // doctor_id. Sloupec anesthesiologist_id je pozůstatek vývoje a už se do
    // něj nezapisuje.
    const dbField: StaffAssignmentField = role === 'nurse' ? 'nurse_id' : 'doctor_id';
    const staffUpdate: StaffAssignmentUpdate = { [dbField]: isUnassigning ? null : staffId };
    await updateOperatingRoom(roomId, staffUpdate);
  }, [markRoomLocallyUpdated, setRooms]);

  const handlePatientStatusChange = useCallback((roomId: string, calledAt: string | null, arrivedAt: string | null) => {
    markRoomLocallyUpdated(roomId);
    setRooms(prev => prev.map(room =>
      room.id === roomId
        ? { ...room, patientCalledAt: calledAt, patientArrivedAt: arrivedAt }
        : room
    ));
    void updateOperatingRoom(roomId, {
      patient_called_at: calledAt,
      patient_arrived_at: arrivedAt,
    });
  }, [markRoomLocallyUpdated, setRooms]);

  const handlePauseChange = useCallback((roomId: string, paused: boolean, pausedAt: string | null) => {
    markRoomLocallyUpdated(roomId);
    setRooms(prev => prev.map(room =>
      room.id === roomId
        ? { ...room, isPaused: paused, pausedAt }
        : room
    ));
    void updateOperatingRoom(roomId, {
      is_paused: paused,
      paused_at: pausedAt,
    });
  }, [markRoomLocallyUpdated, setRooms]);

  // Stabilní handlery pro Sidebar / MobileNav — bez useCallbacku se recreatují
  // každý render a bustují memo na navigačních komponentách.
  const handleNavigate = useCallback((view: string) => {
    if (!isModuleEnabled(view)) return;
    setPlanningRequest(0);
    setCurrentView(prevView => {
      if (prevView === 'settings' && view === 'settings') {
        setSettingsResetTrigger(t => t + 1);
        return prevView;
      }
      return view;
    });
    setSelectedRoomId(null);
    setSelectedAcuteRoom(null);
  }, [isModuleEnabled]);

  const handleCloseRoomDetail = useCallback(() => {
    setSelectedRoomId(null);
    setSelectedAcuteRoom(null);
    const opener = acuteRoomOpenerRef.current;
    acuteRoomOpenerRef.current = null;
    if (opener) window.requestAnimationFrame(() => { if (opener.isConnected) opener.focus(); });
  }, []);

  const handleOpenAcuteRoom = useCallback((request: AcuteRequest) => {
    if (hospitalLoading || permissionsLoading || !user || request.hospitalId !== activeHospitalId
      || !hasModuleAccess('dashboard') || !hasModuleAccess('acute-requests')
      || !modules.some(module => module.id === 'acute-requests' && module.is_enabled)
      || !isActiveAcuteRequest(request) || !request.proposedRoomId
      || !rooms.some(room => room.id === request.proposedRoomId)) return;
    if (!selectedAcuteRoom) acuteRoomOpenerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setSelectedAcuteRoom({ requestId: request.id, hospitalId: request.hospitalId, userId: user.id });
    setSelectedRoomId(request.proposedRoomId);
  }, [activeHospitalId, hasModuleAccess, hospitalLoading, modules, permissionsLoading, rooms, selectedAcuteRoom, user]);

  /* Hardwarové tlačítko Zpět (Android): zavře otevřený detail sálu, jinak
     nechá událost projít (mobile/main.tsx pak jde zpět v historii, případně
     aplikaci ukončí). */
  useEffect(() => {
    const onNativeBack = (e: Event) => {
      if (noticeComposerOpen) { e.preventDefault(); setNoticeComposerOpen(false); return; }
      if (selectedRoomId) { e.preventDefault(); handleCloseRoomDetail(); return; }
      if (currentView !== defaultView) { e.preventDefault(); setCurrentView(defaultView); }
    };
    window.addEventListener('nativeBackButton', onNativeBack);
    return () => window.removeEventListener('nativeBackButton', onNativeBack);
  }, [selectedRoomId, currentView, defaultView, noticeComposerOpen, handleCloseRoomDetail]);
  // Stabilní RoomDetail callbacky — používají selectedRoomId přímo (zdroj pravdy), takže
  // se NErecreatují při každém update sálů. Bez useCallbacku se po realtime updatu
  // recreate inline arrow funkce → memo na RoomDetailu by selhal a 1745řádková komponenta
  // by se zbytečně re-renderovala.
  const handleStepChange = useCallback(async (index: number, stepColor?: string) => {
    if (!selectedRoomId) return false;
    const currentRoom = roomsRef.current.find(room => room.id === selectedRoomId);
    // Merely opening a request never writes. Only the explicitly confirmed
    // arrival transition uses the atomic server start; all other phases retain
    // their ordinary path, including cleaning completion on another station.
    if (index === 1 && currentRoom?.currentStepIndex === 0 && acuteRoomEnabled) {
      if (!activeHospitalId || !user || !acuteRoomContext || acuteCycles.loading || acuteCycles.error
        || acuteRoomContext.cycleLink || !Number.isSafeInteger(currentRoom.stateRevision)) {
        toast.error(tr(acuteRoomContext?.cycleLink ? 'Tento akutní požadavek již má přiřazený cyklus. Vyberte další požadavek.'
          : 'Akutní požadavek a aktuální stav sálu ještě nejsou ověřeny. Obnovte detail.'));
        return false;
      }
      if (acuteStartInFlightRef.current) return false;
      const hospitalAtStart = activeHospitalId;
      const userAtStart = user.id;
      acuteStartInFlightRef.current = true;
      try {
        const result = await startAcuteRoomCycle(hospitalAtStart, acuteRoomContext.selectedRequest.id,
          selectedRoomId, currentRoom.stateRevision!);
        if (acuteScopeRef.current.hospitalId !== hospitalAtStart || acuteScopeRef.current.userId !== userAtStart) return false;
        markRoomLocallyUpdated(selectedRoomId);
        setRooms(previous => previous.map(room => room.id === selectedRoomId
          && (room.stateRevision ?? -1) <= result.room.state_revision!
          ? { ...room, ...transformSingleRoom(result.room) } : room));
        window.dispatchEvent(new CustomEvent('acuteCycleLinked', { detail: { hospitalId: hospitalAtStart, roomId: selectedRoomId } }));
        return true;
      } catch (error) {
        if (acuteScopeRef.current.hospitalId === hospitalAtStart && acuteScopeRef.current.userId === userAtStart) {
          toast.error(tr(error instanceof Error ? error.message : 'Akutní cyklus se nepodařilo zahájit.'));
          void refreshRooms();
          void acuteCycles.refresh();
        }
        return false;
      } finally { acuteStartInFlightRef.current = false; }
    }
    updateRoomStep(selectedRoomId, index, stepColor);
    return true;
  }, [activeHospitalId, acuteRoomContext, acuteRoomEnabled, acuteCycles.loading, acuteCycles.error, acuteCycles.refresh,
    markRoomLocallyUpdated, refreshRooms, selectedRoomId, setRooms, updateRoomStep, user]);

  const handleEndTimeChange = useCallback((newTime: Date | null) => {
    if (selectedRoomId) handleUpdateRoomEndTime(selectedRoomId, newTime);
  }, [selectedRoomId, handleUpdateRoomEndTime]);

  const handleEnhancedHygieneToggleSelected = useCallback((enabled: boolean) => {
    if (selectedRoomId) handleEnhancedHygieneToggle(selectedRoomId, enabled);
  }, [selectedRoomId, handleEnhancedHygieneToggle]);

  const handleStaffChangeSelected = useCallback((role: 'doctor' | 'nurse' | 'anesthesiologist', staffId: string, staffName: string) => {
    if (selectedRoomId) handleStaffChange(selectedRoomId, role, staffId, staffName);
  }, [selectedRoomId, handleStaffChange]);

  const handlePatientStatusChangeSelected = useCallback((calledAt: string | null, arrivedAt: string | null) => {
    if (selectedRoomId) handlePatientStatusChange(selectedRoomId, calledAt, arrivedAt);
  }, [selectedRoomId, handlePatientStatusChange]);

  const handlePauseChangeSelected = useCallback((paused: boolean, pausedAt: string | null) => {
    if (selectedRoomId) handlePauseChange(selectedRoomId, paused, pausedAt);
  }, [selectedRoomId, handlePauseChange]);

  // Admin → odeslat informační zprávu na jeden či více sálů (popup v detailu sálu)
  const handleSendRoomNotice = useCallback(async (roomIds: string[], message: string) => {
    if (!isAdmin || !hasModuleAccess('alerts') || roomIds.length === 0) return;
    const at = new Date().toISOString();
    const sender = user?.name || user?.email || 'Administrátor';
    const idSet = new Set(roomIds);
    setRooms(prev => prev.map(r => idSet.has(r.id) ? { ...r, noticeMessage: message, noticeAt: at, noticeSender: sender } : r));
    await Promise.all(roomIds.map(id => updateOperatingRoom(id, { notice_message: message, notice_at: at, notice_sender: sender })));
  }, [hasModuleAccess, isAdmin, setRooms, user]);

  // Zavření zprávy na sále (z detailu) — smaže zprávu z DB i lokálně
  const handleClearRoomNotice = useCallback(async (roomId: string) => {
    setRooms(prev => prev.map(r => r.id === roomId ? { ...r, noticeMessage: null, noticeAt: null, noticeSender: null } : r));
    await updateOperatingRoom(roomId, { notice_message: null, notice_at: null, notice_sender: null });
  }, []);

  // Během obnovy session se nesmí ani na jediný render ukázat přihlášení nebo
  // navigace jiné role. To je důležité zejména pro superadministrátora, jehož
  // oprávnění se po refreshi potvrzují asynchronně v nativním klientovi.
  const appAccessLoading = authLoading
    || (isAuthenticated && (!isSuperAdmin && permissionsLoading || hospitalLoading))
    || (isAuthenticated && currentView === 'no-access' && defaultView !== 'no-access');

  if (appAccessLoading) {
    return (
      <div
        className="mobile-auth-loading relative flex h-screen w-full items-center justify-center overflow-hidden bg-[#050a21] text-white"
        role="status"
        aria-live="polite"
        aria-label={tr("Ověřuji přihlášení")}
      >
        <div className="app-module-background absolute inset-0" />
        <div className="mobile-auth-loading-panel relative z-10 flex flex-col items-center gap-4">
          <div aria-hidden="true" className="mobile-auth-loading-spinner h-8 w-8 animate-spin rounded-full border-2 border-white/15 border-t-white/75" />
          <p className="text-[10px] font-semibold uppercase tracking-[0.32em] text-white/45">
            {tr("Ověřuji přihlášení")}</p>
        </div>
      </div>
    );
  }

  // Show login if not authenticated - must be after all hooks
  if (!isAuthenticated) {
    return <LoginPage />;
  }

  return (
    <ErrorBoundary>
    <div className="app-mobile-shell flex h-dvh md:h-screen w-full font-sans overflow-hidden bg-black text-white" data-app-view={currentView}>
      {tr(!hospitalLoading && activeHospitalId && <DeviceRegistration key={activeHospitalId} />)}
      {tr(!hospitalLoading && !permissionsLoading && activeHospitalId && user && hasModuleAccess('alerts') && <IosPushSession key={`${user.id}:${activeHospitalId}`} userId={user.id} hospitalId={activeHospitalId} onOpenRoom={roomId => {
        if (!hasModuleAccess('dashboard') || !rooms.some(room => room.id === roomId)) return;
        setSelectedRoomId(roomId); setCurrentView('dashboard');
      }} />)}
      {/* Statická CSS pozadí — bez fotografií, vzdálených zdrojů a runtime konfigurace. */}
      <div className="app-navigation-backdrop fixed inset-0 z-0 overflow-hidden pointer-events-none">
        <div
          className={`${currentView === 'dashboard' && selectedRoom ? 'app-room-detail-background' : currentView === 'timeline' ? 'app-timeline-background' : 'app-module-background'} absolute inset-0`}
        />

      </div>

<Sidebar
            currentView={currentView}
            onNavigate={handleNavigate}
            onOpenPlanning={() => { if (!isSuperAdmin || !hasModuleAccess('settings')) return; setPlanningRequest(value => value + 1); setCurrentView('settings'); setSelectedRoomId(null); setSelectedAcuteRoom(null); }}
            onSendMessage={() => { setNoticeDefaultRoomId(undefined); setNoticeComposerOpen(true); }}
          />
      <MobileNav currentView={currentView} onNavigate={handleNavigate}
        roomDetail={Boolean(selectedRoom && (currentView === 'dashboard' || (currentView === 'timeline' && acuteRoomEnabled)))} />

      {/* Admin → odeslání informační zprávy na konkrétní sál */}
      {tr(noticeComposerOpen && isAdmin && hasModuleAccess('alerts') && (
        <RoomNoticeComposer
          rooms={rooms}
          targetRoomId={noticeDefaultRoomId}
          onClose={() => setNoticeComposerOpen(false)}
          onSend={handleSendRoomNotice}
        />
      ))}

      <div className="flex-1 flex flex-col relative z-20 w-full overflow-hidden">
        {/* Horní lišta se nezobrazuje – všechny moduly mají plnou stránku jako dashboard */}
        {/* <TopBar /> */}

        <main key={currentView} className={`flex-1 overflow-hidden relative isolate pb-0 ${currentView === 'timeline' ? 'mobile-plan-host' : ''}`}>
          {/* Granulární error-boundary kolem obsahu modulů — pád jednoho modulu
              neshodí celou aplikaci (sidebar/navigace zůstanou). Klíč podle
              currentView zajistí reset po přepnutí na jiný modul. */}
          <ErrorBoundary
            key={currentView}
            fallback={
              <div className="w-full h-full flex flex-col items-center justify-center gap-3 text-center px-6">
                <AlertTriangle className="w-8 h-8 text-amber-400" />
                <p className="text-white/70 font-medium">{tr("Tento modul se nepodařilo zobrazit.")}</p>
                <p className="text-sm text-white/40">{tr("Zkuste přepnout na jiný modul nebo obnovit stránku.")}</p>
              </div>
            }
          >

            {/* Dashboard — room detail */}
            {tr(selectedRoom && (currentView === 'dashboard' || (currentView === 'timeline' && acuteRoomEnabled)) && (
              <div className="absolute inset-0 z-50">
                <RoomDetail
                  key={selectedRoom.id}
                  room={selectedRoom}
                  allRooms={rooms}
                  acuteContext={acuteRoomContext ?? undefined}
                  acuteContextMessage={acuteRoomEnabled && !acuteRoomContext
                    ? acuteRoom.error || acuteCycles.error ? 'Akutní požadavek a jeho cyklus se nepodařilo ověřit. Zobrazen je skutečný stav sálu.'
                      : acuteRoom.loading || acuteCycles.loading ? 'Ověřování vybraného akutního požadavku a jeho cyklu…'
                        : 'Požadavek již není aktivní nebo byl přiřazen jinému sálu. Zobrazen je skutečný stav sálu.'
                    : undefined}
                  onSelectAcuteRequest={acuteRoomEnabled ? handleOpenAcuteRoom : undefined}
                  onClose={handleCloseRoomDetail}
                  onStepChange={handleStepChange}
                  onEndTimeChange={handleEndTimeChange}
                  onEnhancedHygieneToggle={handleEnhancedHygieneToggleSelected}
                  onPauseChange={handlePauseChangeSelected}
                  onStaffChange={handleStaffChangeSelected}
                  onPatientStatusChange={handlePatientStatusChangeSelected}
                  onClearNotice={() => handleClearRoomNotice(selectedRoom.id)}
                />
              </div>
            ))}

            {/* Dashboard — room grid */}
            {tr(currentView === 'dashboard' && !selectedRoom && (
              <DashboardModule
                rooms={rooms}
                roomsLoaded={roomsLoaded}
                acuteByRoom={acuteByRoom}
                onSelectRoom={setSelectedRoomId}
                onEmergency={toggleEmergency}
                onLock={toggleLock}
                onMessage={isAdmin && hasModuleAccess('alerts') ? roomId => {
                  if (!rooms.some(room => room.id === roomId)) return;
                  setNoticeDefaultRoomId(roomId);
                  setNoticeComposerOpen(true);
                } : undefined}
                onNavigate={handleNavigate}
              />
            ))}

            {/* Tok pacienta — živý monitorovací modul */}
            {tr(currentView === 'flow' && (
              <div className="app-module-shell app-module-fill w-full h-full overflow-hidden p-0">
                <FlowMonitorModule rooms={rooms} />
              </div>
            ))}

            {/* Timeline */}
            {/* Pozn.: BEZ `pb-mobile-nav` — třída je definovaná mimo Tailwind vrstvy,
                takže přebíjela i spodní odsazení na desktopu a modul nedosahoval na
                spodní okraj obrazovky. Na desktopu ho určuje `app-module-fill`.
                Mobilní odsazení řeší interní spodní padding v MobileTimelineView. */}
            {tr(currentView === 'timeline' && (
              <div className="app-module-shell app-module-fill w-full h-full overflow-hidden p-0" inert={acuteRoomEnabled} aria-hidden={acuteRoomEnabled || undefined}>
                <TimelineModule rooms={rooms} onNavigate={handleNavigate} onRefresh={refreshRooms} onOpenAcuteRequests={() => handleNavigate('acute-requests')}
                  onOpenAcuteRoom={hasModuleAccess('dashboard') ? handleOpenAcuteRoom : undefined} />
              </div>
            ))}

            {tr(currentView === 'acute-requests' && (
              <div className="acute-mobile-shell w-full h-full overflow-y-auto hide-scrollbar">
                <div className="mobile-module-container app-module-shell w-full px-4 sm:px-6 md:pl-32 md:pr-10 py-6 md:py-10 pb-mobile-nav md:pb-10 mobile-safe-top">
                  <div className="app-module-content">
                    <AcuteRequestsModule rooms={rooms} />
                  </div>
                </div>
              </div>
            ))}

            {/* Statistics */}
            {tr(currentView === 'statistics' && (
              <div className="mobile-secondary-host w-full h-full overflow-y-auto hide-scrollbar">
                <div className="mobile-module-container app-module-shell w-full px-4 sm:px-6 md:pl-32 md:pr-10 py-6 md:py-10 pb-mobile-nav md:pb-10 mobile-safe-top">
                  <div className="app-module-content">
                    <StatisticsModule rooms={rooms} />
                  </div>
                </div>
              </div>
            ))}

  {/* Staff */}
  {tr(currentView === 'staff' && (
  <div className="mobile-secondary-host w-full h-full overflow-y-auto hide-scrollbar">
  <div className="mobile-module-container app-module-shell w-full px-4 sm:px-6 md:pl-32 md:pr-10 py-6 md:py-10 pb-mobile-nav md:pb-10 mobile-safe-top">
  <div className="app-module-content">
  <StaffOverviewModule rooms={rooms} />
  </div>
  </div>
  </div>
  ))}

  {/* Alerts */}
            {tr(currentView === 'alerts' && (
              <div className="mobile-alerts-host w-full h-full">
                <PushNotificationSettings key={`${user?.id}:${activeHospitalId}`} rooms={rooms} />
              </div>
            ))}

            {/* Settings */}
            {tr(currentView === 'settings' && (
              <div className="h-full min-h-0 w-full overflow-hidden">
                <SettingsPage 
                  rooms={rooms} 
                  roomsLoaded={roomsLoaded}
                  onRoomsChange={setRooms} 
                  onScheduleUpdate={handleUpdateWeeklySchedule}
                  onStaffChange={handleStaffChange}
                  resetTrigger={settingsResetTrigger}
                  planningRequest={planningRequest}
                  onOpenDashboard={hasModuleAccess('dashboard') ? () => handleNavigate('dashboard') : undefined}
                />
              </div>
            ))}

            {tr(currentView === 'no-access' && (
              <div className="flex h-full w-full items-center justify-center px-6 text-center">
                <p className="md:hidden text-sm text-white/60">{tr("Zobrazení není dostupné. Obraťte se na správce zařízení.")}</p>
                <div className="hidden md:block max-w-md rounded-2xl border border-amber-300/15 bg-amber-300/[0.04] p-8">
                  <AlertTriangle className="mx-auto h-8 w-8 text-amber-300/70" />
                  <p className="mt-4 text-base font-semibold text-white/85">{tr("Nemáte přidělený žádný modul.")}</p>
                  <p className="mt-2 text-sm leading-6 text-white/45">{tr("Přístup k modulům pro toto zdravotnické zařízení nastavuje superadministrátor.")}</p>
                </div>
              </div>
            ))}

          </ErrorBoundary>
        </main>
      </div>
    </div>
    </ErrorBoundary>
  );
};

// Wrap with AuthProvider and WorkflowStatusesProvider
interface AppProps {
  initialUser?: User | null;
}

const App: React.FC<AppProps> = ({ initialUser }) => {
  useAppLanguage();
  useEffect(syncAppThemeAcrossTabs, []);
  return (
  <LanguageProvider>
  <ErrorBoundary>
  <SWRConfig value={SWR_OPTIONS}>
  <AuthProvider initialUser={initialUser}>
  <HospitalProvider>
  <RealtimeProvider>
  <WorkflowStatusesProvider>
  <ConfirmProvider>
  <AppToaster />
  <AppContent />
  </ConfirmProvider>
  </WorkflowStatusesProvider>
  </RealtimeProvider>
  </HospitalProvider>
  </AuthProvider>
  </SWRConfig>
  </ErrorBoundary>
  </LanguageProvider>
  );
  };

export default App;
