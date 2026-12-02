'use client';
// i18n-presentation-enabled
import { t, tr } from '../lib/i18n/translate';
import { getAppLocale, getAppLanguage } from '../lib/i18n/language';
import { useAppLanguage } from '../contexts/LanguageContext';


import React, { useState, useEffect, useMemo } from 'react';
import dynamic from 'next/dynamic';
import { Building2, Calendar, Users, Settings as SettingsIcon, ArrowLeft, ArrowRight, Clock, Bell, Briefcase, BarChart3, Activity, Smartphone, ClipboardList, Stethoscope, GalleryHorizontalEnd, LayoutGrid, Search, SlidersHorizontal, Cuboid } from 'lucide-react';
import { ErrorBoundary } from './ErrorBoundary';
import { OperatingRoom, WeeklySchedule } from '../types';
import { useHospital } from '../contexts/HospitalContext';
import { useAuth } from '../contexts/AuthContext';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { MobileHeader } from './mobile/MobileShell';
import { SettingsCarousel } from './settings/desktop/SettingsCarousel';
import { SettingsDashboard } from './settings/desktop/SettingsDashboard';
import './settings-carousel.css';
import './mobile/mobile-settings.css';
import './mobile/mobile-settings-orbit.css';
import './mobile/mobile-admin-orbit.css';
import './mobile/mobile-secondary-orbit.css';

const OperatingRoomsManager = dynamic(() => import('./OperatingRoomsManager'), { ssr: false });
const DepartmentsManager = dynamic(() => import('./DepartmentsManager'), { ssr: false });
const OperativityPlanningWorkspace = dynamic(() => import('./OperativityPlanningWorkspace'), { ssr: false });
const NotificationsManager = dynamic(() => import('./NotificationsManager'), { ssr: false });
const StatisticsModule = dynamic(() => import('./StatisticsModule'), { ssr: false });
const StaffManager = dynamic(() => import('./StaffManager'), { ssr: false });
const StaffOverviewModule = dynamic(() => import('./StaffOverviewModule'), { ssr: false });
const StatusesManager = dynamic(() => import('./StatusesManager'), { ssr: false });
const ManagementManager = dynamic(() => import('./ManagementManager'), { ssr: false });
const DevicesManager = dynamic(() => import('./DevicesManager'), { ssr: false });
const CalendarManager = dynamic(() => import('./ScheduleCalendarManager'), { ssr: false });
const SystemSettingsModule = dynamic(() => import('./SystemSettingsModule'), { ssr: false });
const SpatialEditorManager = dynamic(() => import('./SpatialEditorManager'), { ssr: false });

type ModuleGroup = 'all' | 'provoz' | 'personal' | 'system';
type LandingView = 'carousel' | 'grid';

const SETTINGS_SYSTEM_SUBMODULES = [
  'settings.hospital',
  'settings.modules',
  'settings.diagnostics',
  'settings.database',
  'settings.access',
] as const;

const SETTINGS_MODULE_PERMISSIONS: Record<string, string> = {
  rooms: 'settings.rooms',
  spatial: 'dashboard.spatial',
  specialties: 'settings.specialties',
  schedule: 'settings.schedule',
  staff: 'settings.staff',
  'staff-overview': 'settings.staff-overview',
  statuses: 'settings.statuses',
  calendar: 'settings.calendar',
  notifications: 'settings.notifications',
  statistics: 'settings.statistics',
  management: 'settings.management',
  devices: 'settings.devices',
};

const GROUP_LABELS: Record<Exclude<ModuleGroup, 'all'>, string> = {
  provoz: 'Provoz',
  personal: 'Personál',
  system: 'Systém',
};

interface SettingsPageProps {
  rooms?: OperatingRoom[];
  roomsLoaded?: boolean;
  onRoomsChange?: (rooms: OperatingRoom[]) => void;
  onScheduleUpdate?: (roomId: string, schedule: WeeklySchedule) => Promise<void>;
  /** Přiřazení personálu na sál — stejná cesta jako z detailu sálu. */
  onStaffChange?: (roomId: string, role: 'doctor' | 'nurse' | 'anesthesiologist', staffId: string, staffName: string) => void;
  resetTrigger?: number;
  planningRequest?: number;
  onOpenDashboard?: () => void;
}

// Stable component identity keeps search focus and scroll position while filtering.
const ModuleWrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => { useAppLanguage(); return (
  <div className="app-module-shell settings-module-wrapper w-full px-4 sm:px-6 md:pl-32 md:pr-10 py-6 md:py-10 pb-mobile-nav md:pb-10">
    <ErrorBoundary fallback={<div className="flex flex-col items-center justify-center py-20 gap-4"><p className="text-white/50">{tr("Modul se nepodařilo načíst")}</p></div>}>
      <div className="app-module-content">{tr(children)}</div>
    </ErrorBoundary>
  </div>
); };

const SettingsPage: React.FC<SettingsPageProps> = ({ rooms = [], roomsLoaded = true, onRoomsChange, onScheduleUpdate, onStaffChange, resetTrigger = 0, planningRequest = 0, onOpenDashboard }) => {
  useAppLanguage();
  const { activeHospitalId } = useHospital();
  const { hasSubmoduleAccess } = useAuth();
  const isDesktop = useMediaQuery('(min-width: 768px)');
  const canViewSpatial = isDesktop && hasSubmoduleAccess('dashboard.spatial');
  const canViewSystemSettings = SETTINGS_SYSTEM_SUBMODULES.some(hasSubmoduleAccess);
  const [selectedModule, setSelectedModule] = useState<string | null>(null);
  const [activeModuleIndex, setActiveModuleIndex] = useState(0);
  const [landingView, setLandingView] = useState<LandingView>('carousel');
  const effectiveLandingView = isDesktop ? landingView : 'grid';
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<ModuleGroup>('all');
  
  useEffect(() => {
    setSelectedModule(null);
  }, [resetTrigger]);
  useEffect(() => {
    if (isDesktop && planningRequest && hasSubmoduleAccess('settings.schedule')) setSelectedModule('schedule');
  }, [planningRequest, hasSubmoduleAccess, isDesktop]);
  
  const settings = [
    {
      id: 'rooms',
      group: 'provoz' as const,
      title: 'Operační sály',
      description: 'Správa a konfigurace operačních sálů',
      icon: Building2,
      accentColor: '#22D3EE',
    },
    {
      id: 'spatial',
      group: 'provoz' as const,
      title: '3D dispozice',
      description: 'Editor prostorového modelu operačního traktu',
      icon: Cuboid,
      accentColor: '#FBBF24',
    },
    {
      id: 'specialties',
      group: 'provoz' as const,
      title: 'Operační obory',
      description: 'Správa oborů používaných v rozpisu sálů',
      icon: Stethoscope,
      accentColor: '#FB7185',
    },
    {
      id: 'schedule',
      group: 'provoz' as const,
      title: 'Rozpis sálů',
      description: 'Plánování a správa rozpisu sálů',
      icon: Calendar,
      accentColor: '#C084FC',
    },
    {
      id: 'staff',
      group: 'personal' as const,
      title: 'Personál',
      description: 'Správa zaměstnanců a jejich přiřazení',
      icon: Users,
      accentColor: '#34D399',
    },
    {
      id: 'staff-overview',
      group: 'personal' as const,
      title: 'Přehled',
      description: 'Přehled personálu - kdo pracuje, kdo je volný',
      icon: ClipboardList,
      accentColor: '#FB923C',
    },
    {
      id: 'statuses',
      group: 'system' as const,
      title: 'Statusy',
      description: 'Konfigurace workflow statusů operací',
      icon: Activity,
      accentColor: '#818CF8',
    },
    {
      id: 'calendar',
      group: 'provoz' as const,
      title: 'Kalendář',
      description: 'Správa kalendáře a událostí',
      icon: Clock,
      accentColor: '#A3E635',
    },
    {
      id: 'notifications',
      group: 'system' as const,
      title: 'Notifikace',
      description: 'Správa upozornění a oznámení',
      icon: Bell,
      accentColor: '#F472B6',
    },
    {
      id: 'statistics',
      group: 'system' as const,
      title: 'Statistiky',
      description: 'Přehled metrik a výkonu systému',
      icon: BarChart3,
      accentColor: '#2DD4BF',
    },
    {
      id: 'management',
      group: 'personal' as const,
      title: 'Management',
      description: 'Správa kontaktů na management',
      icon: Briefcase,
      accentColor: '#F97316',
    },
    {
      id: 'devices',
      group: 'system' as const,
      title: 'Správa zařízení',
      description: 'Přehled registrovaných zařízení a jejich správa',
      icon: Smartphone,
      accentColor: '#60A5FA',
    },
    {
      id: 'settings',
      group: 'system' as const,
      title: 'Nastavení',
      description: 'Konfigurace systému a preferencí',
      icon: SettingsIcon,
      accentColor: '#94A3B8',
    },
  ].filter(item => {
    if (item.id === 'schedule' && !isDesktop) return false;
    if (item.id === 'spatial') return canViewSpatial;
    if (item.id === 'settings') return canViewSystemSettings;
    const permissionId = SETTINGS_MODULE_PERMISSIONS[item.id];
    return permissionId ? hasSubmoduleAccess(permissionId) : false;
  });

  useEffect(() => {
    if (selectedModule && !settings.some(item => item.id === selectedModule)) setSelectedModule(null);
  }, [canViewSpatial, canViewSystemSettings, hasSubmoduleAccess, selectedModule, settings]);

  const groupCounts = useMemo(() => ({
    provoz: settings.filter(item => item.group === 'provoz').length,
    personal: settings.filter(item => item.group === 'personal').length,
    system: settings.filter(item => item.group === 'system').length,
  }), [settings, getAppLanguage()]);

  const visibleModules = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase(getAppLocale());
    return settings.filter(item => {
      if (group !== 'all' && item.group !== group) return false;
      if (!normalizedQuery) return true;
      return `${tr(item.title)} ${tr(item.description)}`.toLocaleLowerCase(getAppLocale()).includes(normalizedQuery);
    });
  }, [group, query, settings, getAppLanguage()]);

  /** Přepínač zobrazení rozcestníku — karusel nebo mřížka modulů. */
  const viewToggle = isDesktop ? (
    <div className="settings-view-toggle module-header-tools flex items-center gap-1" role="group" aria-label={tr("Zobrazení modulů nastavení")}>
      {tr(([
        ['carousel', 'Karusel', GalleryHorizontalEnd],
        ['grid', 'Mřížka', LayoutGrid],
      ] as const).map(([value, label, Icon]) => (
        <button
          key={value}
          type="button"
          onClick={() => setLandingView(value)}
          aria-pressed={landingView === value}
          title={t("Zobrazit jako {0}", tr(label.toLocaleLowerCase(getAppLocale())))}
          aria-label={t("Zobrazit jako {0}", tr(label.toLocaleLowerCase(getAppLocale())))}
          className="module-header-tool"
        >
          <Icon strokeWidth={1.65} aria-hidden="true" />
          <span className="module-header-label">{tr(label)}</span>
        </button>
      )))}
    </div>
  ) : null;

  const mobileAdminTitle = selectedModule && selectedModule !== 'spatial'
    ? (selectedModule === 'staff-overview' ? 'Přehled personálu' : settings.find(item => item.id === selectedModule)?.title) : undefined;

  return (
    // Grid and administration modules scroll inside the available viewport.
    <div className={`settings-page-root${mobileAdminTitle ? ' settings-admin-orbit' : ''} relative h-full min-h-0 w-full ${selectedModule || effectiveLandingView === 'grid' ? 'hide-scrollbar overflow-y-auto' : 'overflow-hidden'}`} data-settings-module={selectedModule || undefined} data-settings-landing={selectedModule ? undefined : effectiveLandingView}>
      {tr(mobileAdminTitle && <header className="admin-mobile-heading hidden">
        <button type="button" onClick={() => setSelectedModule(null)} aria-label={tr("Zpět do nastavení")}><ArrowLeft aria-hidden="true" /></button>
        <h1>{tr(mobileAdminTitle)}</h1>
        <span aria-hidden="true" />
      </header>)}
      {tr(selectedModule === 'rooms' ? (
        <ModuleWrapper>
          <OperatingRoomsManager 
            key={activeHospitalId || 'no-hospital'}
            rooms={rooms} 
            onRoomsChange={(updatedRooms) => {
              onRoomsChange?.(updatedRooms);
            }}
            onScheduleUpdate={onScheduleUpdate}
          />
        </ModuleWrapper>
      ) : selectedModule === 'spatial' && canViewSpatial ? (
        <ModuleWrapper>
          <SpatialEditorManager key={activeHospitalId || 'no-hospital'} rooms={rooms} />
        </ModuleWrapper>
      ) : selectedModule === 'specialties' ? (
        <ModuleWrapper>
          <DepartmentsManager key={activeHospitalId || 'no-hospital'} />
        </ModuleWrapper>
      ) : selectedModule === 'schedule' && isDesktop ? (
        <ModuleWrapper>
          <OperativityPlanningWorkspace
            key={activeHospitalId || 'no-hospital'}
            rooms={rooms}
            roomsLoaded={roomsLoaded}
            navigationOpenRequest={planningRequest}
            onOpenDashboard={onOpenDashboard}
          />
        </ModuleWrapper>
      ) : selectedModule === 'notifications' ? (
        <ModuleWrapper>
          <NotificationsManager />
        </ModuleWrapper>
      ) : selectedModule === 'statistics' ? (
        <ModuleWrapper>
          <StatisticsModule rooms={rooms} />
        </ModuleWrapper>
      ) : selectedModule === 'staff' ? (
        <ModuleWrapper>
          <StaffManager />
        </ModuleWrapper>
      ) : selectedModule === 'staff-overview' ? (
        <ModuleWrapper>
          <StaffOverviewModule rooms={rooms} onStaffChange={onStaffChange} />
        </ModuleWrapper>
      ) : selectedModule === 'statuses' ? (
        <ModuleWrapper>
          <StatusesManager />
        </ModuleWrapper>
      ) : selectedModule === 'calendar' ? (
        <ModuleWrapper>
          <CalendarManager rooms={rooms} />
        </ModuleWrapper>
      ) : selectedModule === 'management' ? (
        <ModuleWrapper>
          <ManagementManager />
        </ModuleWrapper>
      ) : selectedModule === 'devices' ? (
        <ModuleWrapper>
          <DevicesManager onBack={() => setSelectedModule(null)} />
        </ModuleWrapper>
      ) : selectedModule === 'settings' && canViewSystemSettings ? (
        <ModuleWrapper>
          <SystemSettingsModule />
        </ModuleWrapper>
      ) : effectiveLandingView === 'grid' && isDesktop ? (
        <ModuleWrapper>
          <SettingsDashboard items={settings} visible={visibleModules} group={group} onGroup={setGroup} query={query} onQuery={setQuery} onOpen={setSelectedModule} onCarousel={() => setLandingView('carousel')} />
        </ModuleWrapper>
      ) : effectiveLandingView === 'grid' ? (
        <ModuleWrapper>
          {/* Mřížka v telefonu; počítač má SettingsDashboard ve vzhledu Statistik. */}
          <div className="settings-landing-grid statistics-module min-h-full w-full pb-10 font-sans">
            <div className="settings-mobile-heading md:hidden">
              <MobileHeader kicker={tr("Konfigurace systému")} title={tr("Nastavení")} description={tr("Správa provozu, personálu a systému")} showDesignSelector={false} />
            </div>
            <section className="settings-grid-commandbar hide-scrollbar mb-4 overflow-x-auto rounded-xl border border-white/[0.06] bg-white/[0.025] p-3">
              <div className="settings-grid-commandbar-content flex min-w-max items-center gap-2.5">
                {tr(([
                  { label: 'Moduly celkem', value: settings.length, suffix: 'modulů', icon: LayoutGrid, color: '#38BDF8' },
                  { label: 'Provoz', value: groupCounts.provoz, suffix: 'modulů', icon: Building2, color: '#A855F7' },
                  { label: 'Personál', value: groupCounts.personal, suffix: 'modulů', icon: Users, color: '#34D399' },
                  { label: 'Systém', value: groupCounts.system, suffix: 'modulů', icon: SlidersHorizontal, color: '#FBBF24' },
                ] as const).map(({ label, value, suffix, icon: Icon, color }) => (
                  <div key={label} className="settings-grid-metric relative flex h-[68px] w-[112px] shrink-0 items-center overflow-hidden rounded-lg border border-white/[0.05] bg-black/10 px-3 py-2.5 2xl:w-[128px]">
                    <div className="flex w-full items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-[8px] font-semibold uppercase tracking-[0.08em] text-white/38" title={tr(label)}>{tr(label)}</p>
                        <div className="mt-1.5 flex items-baseline gap-1">
                          <span className="text-[22px] font-light leading-none tabular-nums text-white/95">{tr(value)}</span>
                          <span className="text-[8px] font-medium text-white/28">{tr(suffix)}</span>
                        </div>
                      </div>
                      <Icon className="h-4 w-4 shrink-0" style={{ color }} strokeWidth={1.5} />
                    </div>
                  </div>
                )))}

                <div className="settings-grid-divider ml-1 h-10 w-px shrink-0 bg-white/[0.07]" aria-hidden="true" />

                <div className="settings-grid-summary w-[104px] shrink-0">
                  <h2 className="text-[11px] font-semibold leading-tight text-white/92">{tr("Rozcestník")}</h2>
                  <p className="mt-1 text-[8px] leading-tight text-white/38">{tr("Moduly nastavení")}</p>
                </div>

                <div role="group" aria-label={tr("Kategorie modulů")} className="settings-grid-filters grid shrink-0 grid-cols-4 rounded-lg border border-white/[0.055] bg-white/[0.025] p-0.5">
                  {tr((['all', 'provoz', 'personal', 'system'] as ModuleGroup[]).map(value => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setGroup(value)}
                      aria-pressed={group === value}
                      className={`h-8 rounded-md px-3 text-[8px] font-semibold uppercase tracking-[0.08em] ${group === value ? 'bg-white/[0.09] text-cyan-200' : 'text-white/38 hover:text-white/70'}`}
                    >
                      {tr(value === 'all' ? 'Vše' : GROUP_LABELS[value])}
                    </button>
                  )))}
                </div>

                <label className="settings-grid-search flex h-10 w-[190px] shrink-0 items-center gap-2 rounded-lg border border-white/[0.055] bg-black/10 px-3">
                  <Search className="h-4 w-4 shrink-0 text-white/30" />
                  <input
                    value={query}
                    onChange={event => setQuery(event.target.value)}
                    placeholder={tr("Hledat modul")}
                    aria-label={tr("Hledat modul nastavení")}
                    className="min-w-0 flex-1 bg-transparent text-[11px] font-semibold text-white/88 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D5D0FF] placeholder:font-normal placeholder:text-white/28"
                  />
                </label>
              </div>
            </section>

            {tr(visibleModules.length === 0 ? (
              <section className="settings-grid-empty flex min-h-[320px] flex-col items-center justify-center rounded-xl border border-white/[0.06] bg-white/[0.025] px-6 text-center">
                <LayoutGrid className="h-9 w-9 text-white/20" strokeWidth={1.4} />
                <p className="mt-4 text-sm font-semibold text-white/65">{tr("Žádný modul neodpovídá filtru.")}</p>
              </section>
            ) : (
              <section aria-label={tr("Moduly nastavení")} className="settings-module-grid grid gap-2.5 sm:grid-cols-2 2xl:grid-cols-3">
                {tr(visibleModules.map(setting => {
                  const Icon = setting.icon;
                  const color = setting.accentColor;
                  return (
                    <button
                      key={setting.id}
                      type="button"
                      onClick={() => setSelectedModule(setting.id)}
                      className="settings-grid-card group relative flex h-full flex-col overflow-hidden rounded-xl border border-white/[0.06] bg-white/[0.025] py-3.5 pl-5 pr-4 text-left transition-colors hover:bg-white/[0.04] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300/60"
                      style={{ boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.025)' }}
                    >
                      <span className="settings-grid-card-stripe absolute inset-y-0 left-0 w-[3px]" style={{ backgroundColor: `${color}88` }} />

                      <div className="settings-grid-card-row flex items-center gap-3.5">
                        <span
                          className="settings-grid-card-icon flex h-11 w-14 shrink-0 items-center justify-center rounded-lg border"
                          style={{ borderColor: `${color}58`, backgroundColor: `${color}1f`, color }}
                        >
                          <Icon className="h-5 w-5" strokeWidth={1.5} />
                        </span>

                        <div className="settings-grid-card-copy min-w-0 flex-1">
                          <h3 className="settings-card-title truncate text-[15px] font-bold leading-tight text-white/90">{tr(setting.title)}</h3>
                          <p className="mt-1 module-header-tools flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-white/30">
                            <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ backgroundColor: color }} />
                            {tr(GROUP_LABELS[setting.group])}
                          </p>
                        </div>

                        <span className="settings-grid-card-open grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-white/[0.065] text-white/34 transition-colors group-hover:bg-white/[0.06] group-hover:text-white/80">
                          <ArrowRight className="h-3.5 w-3.5" />
                        </span>
                      </div>

                      <p className="settings-card-description mt-auto min-h-[30px] pt-3 text-[11.5px] leading-[15px] text-white/42">
                        {tr(setting.description)}
                      </p>
                    </button>
                  );
                }))}
              </section>
            ))}
          </div>
        </ModuleWrapper>
      ) : (
        <SettingsCarousel items={settings} activeIndex={activeModuleIndex} onIndex={setActiveModuleIndex} onOpen={setSelectedModule} viewToggle={viewToggle} />
      ))}
    </div>
  );
};

export default SettingsPage;
