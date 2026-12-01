'use client';
// i18n-presentation-enabled
import { t, tr } from '../lib/i18n/translate';
import { getAppLocale, getAppLanguage } from '../lib/i18n/language';
import { useAppLanguage } from '../contexts/LanguageContext';


import React, { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { CalendarRange, CircleAlert, Download, ExternalLink, Loader2, RefreshCw, RotateCcw, Building2, Cuboid, Printer, Sun, Moon, Bell, Minimize2, Save } from 'lucide-react';
import type { OperatingRoom } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { useHospital } from '../contexts/HospitalContext';
import { useConfirm } from './ui/ConfirmDialog';
import { buildOperativityPlanningSeed, mergeOperativityPlanningDraft, readDraftScheduleAssignment, type DraftScheduleAssignment, type OperativityPlanningSeed } from '../lib/operativity-planning';
import { buildOperativityFrame } from '../lib/operativity-frame';
import { openOperativityPrintWindow } from '../lib/operativity-print';
import { loadOperativityPlanningYear } from '../lib/operativity-planning-client';
import { loadRoomSpecialtySchedule } from '../lib/operativity-planning-client';
import { planningPublishRange, readPlanningPublication, planningPublicationChanges, savePlanningPublication } from '../lib/operativity-publish';
import { localScheduleDateKey } from '../lib/room-specialty';
import { OPERATIVITY_THREE_RUNTIME_URL, validateOperativityThreeRuntime, loadOperativityTerrain } from '../lib/operativity-three-assets';
import { isOperativityView, operativityAllowedViews, operativityFrameHeight, type OperativityView } from '../lib/operativity-navigation';
import { isAppTheme, setAppTheme, toggleAppTheme } from '../lib/app-theme';
import { useAppTheme } from '../hooks/useAppTheme';
import PlanningNavigation from './planning/OperativityNavigation';
import ModulePageHeading from './ModulePageHeading';
import styles from './planning/operativity-workspace.module.css';
import controls from './alerts/alerts-dashboard.module.css';
import settingsStyles from './settings/desktop/settings-desktop.module.css';
import './statistics/statistics-toolbar.css';
import './statistics/statistics-astra.css';
import './statistics/statistics-astra-dark.css';
import './statistics/statistics-glass.css';
import './planning/operativity-canvas.css';

// Reset every enclosing page scroller, including the settings panel.
function scrollPlanningPageToTop(element: HTMLElement | null) {
  for (let parent = element?.parentElement; parent; parent = parent.parentElement) {
    if (parent.scrollTop !== 0) parent.scrollTo({ top: 0, behavior: 'instant' });
  }
  window.scrollTo({ top: 0, behavior: 'instant' });
}

const OriginalSchedule = dynamic(() => import('./RoomSpecialtyScheduleManager'), { ssr: false });
const PROTOCOL = 'medrox-planning:v1';
const MAX_DRAFT_BYTES = 8_000_000;

interface Props {
  rooms: OperatingRoom[];
  roomsLoaded?: boolean;
  navigationOpenRequest?: number;
  onOpenDashboard?: () => void;
}
export default function OperativityPlanningWorkspace({ rooms, roomsLoaded = true, onOpenDashboard, navigationOpenRequest }: Props) {
  useAppLanguage();
  const [tab, setTab] = useState<'draft' | 'schedule'>('draft');
  const [draftAssignment, setDraftAssignment] = useState<{ hospitalId: string; assignment: DraftScheduleAssignment } | null>(null);
  useEffect(() => { if (navigationOpenRequest) setTab('draft'); }, [navigationOpenRequest]);
  const { user, isAdmin, isAuthenticated, permissionsLoading, hasModuleAccess, hasSubmoduleAccess } = useAuth();
  const { activeHospitalId, loading } = useHospital();
  const allowed = roomsLoaded && isAuthenticated && !permissionsLoading && !loading && user && activeHospitalId
    && hasModuleAccess('settings') && hasSubmoduleAccess('settings.schedule');
  if (!allowed) return <p role="status">{tr("Ověřuji přístup k rozpisu…")}</p>;
  return <div className={styles.workspace}>
    {tr(tab === 'draft'
      ? <PlanningDraft key={`${activeHospitalId}:${user.id}:${isAdmin}`} rooms={rooms} onOpenDashboard={onOpenDashboard} onOpenShared={assignment => {
        setDraftAssignment(assignment ? { hospitalId: activeHospitalId, assignment } : null);
        setTab('schedule');
      }} />
      : <OriginalSchedule key={activeHospitalId} rooms={rooms}
        draftAssignment={isAdmin && draftAssignment?.hospitalId === activeHospitalId ? draftAssignment.assignment : undefined}
        onBackToDraft={() => setTab('draft')} />)}
  </div>;
}

function PlanningDraft({ rooms, onOpenDashboard, onOpenShared }: Props & { onOpenShared: (assignment?: DraftScheduleAssignment) => void }) {
  useAppLanguage();
  const { activeHospitalId, activeHospital } = useHospital();
  const { user, isAdmin, hasModuleAccess } = useAuth();
  const confirm = useConfirm();
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [reload, setReload] = useState(0);
  const [loaded, setLoaded] = useState<{ scopeKey: string; seed: OperativityPlanningSeed; html: string; channel: string; draft: unknown; loadedAt: string } | null>(null);
  const [error, setError] = useState('');
  const [storageStatus, setStorageStatus] = useState('');
  const [frameError, setFrameError] = useState('');
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [publishFrom, setPublishFrom] = useState(() => localScheduleDateKey());
  const [publishTo, setPublishTo] = useState(() => localScheduleDateKey());
  const [publishing, setPublishing] = useState(false);
  const [publishStatus, setPublishStatus] = useState('');
  const publication = useRef<{ controller: AbortController; requestId: string; from: string; to: string } | null>(null);
  const [currentView, setCurrentView] = useState<OperativityView>('home');
  const [allowedViews, setAllowedViews] = useState<OperativityView[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [frameHeight, setFrameHeight] = useState(600);
  const [fullscreen, setFullscreen] = useState(false);
  const appearance = useAppTheme();
  const appearanceRef = useRef(appearance);
  appearanceRef.current = appearance;
  const frame = useRef<HTMLIFrameElement>(null);
  const frameStage = useRef<HTMLDivElement>(null);
  const navigation = useRef<HTMLElement>(null);
  const roomsRef = useRef(rooms);
  roomsRef.current = rooms;
  const draftRef = useRef<unknown>(null);
  const key = `medrox-operativity-draft:v2:${encodeURIComponent(activeHospitalId)}:${encodeURIComponent(user.id)}:${year}`;
  const ready = loaded?.scopeKey === key ? loaded : null;
  useEffect(() => {
    setPublishing(false); setPublishStatus('');
    return () => { publication.current?.controller.abort(); publication.current = null; };
  }, [key, reload]);
  const publishPreview = () => {
    if (!ready || !isAdmin || publication.current) return;
    if (!planningPublishRange(publishFrom, publishTo, ready.seed.years)) {
      setPublishStatus('Vyberte platné období v načtených letech, nejvýše 366 dní.'); return;
    }
    const controller = new AbortController();
    const requestId = crypto.randomUUID();
    publication.current = { controller, requestId, from: publishFrom, to: publishTo };
    setPublishing(true); setPublishStatus('Připravuji kontrolu rozpisu…');
    frame.current?.contentWindow?.postMessage({ protocol: PROTOCOL, channel: ready.channel,
      type: 'publish-preview', requestId, from: publishFrom, to: publishTo }, '*');
    window.setTimeout(() => {
      if (publication.current?.requestId !== requestId) return;
      controller.abort(); publication.current = null; setPublishing(false);
      setPublishStatus('Plánovač neodpověděl. Zkuste uložení znovu.');
    }, 15_000);
  };
  useEffect(() => {
    const stage = frameStage.current;
    if (!fullscreen || !ready || !stage) return;
    const previousFocus = document.activeElement;
    const suspended: Array<[HTMLElement, boolean]> = [];
    // A manual popover uses the top layer without rebuilding the model. Make
    // the covered application inert as well, so keyboard focus stays in 3D.
    for (let child: HTMLElement = stage; child.parentElement; child = child.parentElement) {
      for (const sibling of child.parentElement.children) {
        if (sibling !== child && sibling instanceof HTMLElement) {
          suspended.push([sibling, sibling.inert]);
          sibling.inert = true;
        }
      }
      if (child.parentElement === document.body) break;
    }
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // Top-layer promotion keeps this same iframe alive and escapes ancestor
    // transforms, clipping and the application's sidebar stacking contexts.
    if (typeof stage.showPopover === 'function') {
      stage.setAttribute('popover', 'manual');
      stage.showPopover();
    } else {
      void stage.requestFullscreen?.().catch(() => setFullscreen(false));
    }
    stage.focus({ preventScroll: true });
    const exit = (event: KeyboardEvent) => { if (event.key === 'Escape') setFullscreen(false); };
    const exited = () => { if (!document.fullscreenElement && !stage.hasAttribute('popover')) setFullscreen(false); };
    window.addEventListener('keydown', exit);
    document.addEventListener('fullscreenchange', exited);
    return () => {
      window.removeEventListener('keydown', exit);
      document.removeEventListener('fullscreenchange', exited);
      if (stage.hasAttribute('popover')) {
        stage.hidePopover();
        stage.removeAttribute('popover');
      }
      if (document.fullscreenElement === stage) void document.exitFullscreen().catch(() => {});
      document.body.style.overflow = previousOverflow;
      suspended.forEach(([element, inert]) => { element.inert = inert; });
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, [fullscreen, ready?.channel]);
  useEffect(() => {
    if (ready) frame.current?.contentWindow?.postMessage({ protocol: PROTOCOL, channel: ready.channel, type: 'language', language: getAppLanguage() }, '*');
  }, [getAppLanguage(), ready?.channel]);
  useEffect(() => {
    if (ready) frame.current?.contentWindow?.postMessage({ protocol: PROTOCOL, channel: ready.channel, type: 'fullscreen', active: fullscreen }, '*');
  }, [fullscreen, ready?.channel]);
  useEffect(() => {
    // Start at the very top of the page, including the space above the heading.
    // Wait for the selected section to commit before aligning the host scroller.
    const requestId = window.requestAnimationFrame(() => {
      scrollPlanningPageToTop(navigation.current);
    });
    return () => window.cancelAnimationFrame(requestId);
  }, [currentView, ready?.channel]);
  const actionsRef = useRef({ isAdmin, hasDashboard: hasModuleAccess('dashboard'), onOpenDashboard, onOpenShared });
  actionsRef.current = { isAdmin, hasDashboard: hasModuleAccess('dashboard'), onOpenDashboard, onOpenShared };
  const hospitalName = activeHospital?.hospital_name || activeHospital?.hospital_short_name || 'Zdravotnické zařízení';
  // Tisková hlavička plánovače nese přihlášenou nemocnici; změna názvu nespouští nové načtení.
  const hospitalLabelsRef = useRef({ name: hospitalName, short: activeHospital?.hospital_short_name || '' });
  hospitalLabelsRef.current = { name: hospitalName, short: activeHospital?.hospital_short_name || '' };

  useEffect(() => {
    const root = document.documentElement;
    const previous = root.getAttribute('data-operativity-design');
    root.setAttribute('data-operativity-design', appearance);
    return () => {
      if (previous === null) root.removeAttribute('data-operativity-design');
      else root.setAttribute('data-operativity-design', previous);
    };
  }, [appearance]);

  useEffect(() => {
    if (ready) frame.current?.contentWindow?.postMessage({ protocol: PROTOCOL, channel: ready.channel, type: 'appearance', theme: appearance }, '*');
  }, [appearance, ready?.channel]);

  useEffect(() => {
    const controller = new AbortController();
    let disposed = false;
    setLoaded(null);
    setError('');
    setFrameError('');
    setSavedAt(null);
    setStorageStatus('');
    setAllowedViews([]);
    setFrameHeight(600);
    setFullscreen(false);
    draftRef.current = null;
    const get = async (url: string, text = false) => {
      const response = await fetch(url, { signal: controller.signal, cache: 'no-store', credentials: 'same-origin' });
      if (!response.ok) {
        const body = text ? null : await response.json().catch(() => null);
        throw new Error(body?.error || 'Podklady pro plánování se nepodařilo načíst.');
      }
      return text ? response.text() : response.json();
    };
    void Promise.all([
      loadOperativityPlanningYear(year, controller.signal),
      loadOperativityPlanningYear(year + 1, controller.signal),
      get('/planning/operativity-source.txt', true),
      get(OPERATIVITY_THREE_RUNTIME_URL, true).then(validateOperativityThreeRuntime),
      loadOperativityTerrain(controller.signal).catch(() => ''),
      get('/dialog-theme.css', true),
    ]).then(([first, second, source, threeRuntime, terrainDataURI, dialogTheme]) => {
      if (disposed) return;
      const seed = buildOperativityPlanningSeed({ hospitalId: activeHospitalId, hospitalName,
        rooms: roomsRef.current, departments: first.departments, allocations: [...first.allocations, ...second.allocations], year });
      let stored: unknown = null;
      try {
        const raw = localStorage.getItem(key);
        if (raw && raw.length <= MAX_DRAFT_BYTES) {
          const parsed = JSON.parse(raw);
          if (parsed.hospitalId === activeHospitalId && parsed.userId === user.id && parsed.year === year) {
            stored = parsed.data;
            setSavedAt(typeof parsed.savedAt === 'string' ? parsed.savedAt : null);
          }
        }
      } catch { setStorageStatus('Místní úložiště není dostupné. Návrh můžete stáhnout jako soubor.'); }
      const draft = mergeOperativityPlanningDraft(seed.data, stored);
      draftRef.current = draft;
      setLoaded({ scopeKey: key, seed, html: buildOperativityFrame(source, { threeRuntime, terrainDataURI, dialogTheme }), channel: crypto.randomUUID(), draft,
        loadedAt: new Date().toLocaleTimeString(getAppLocale(), { hour: '2-digit', minute: '2-digit' }) });
    }).catch(reason => {
      if (!disposed && reason.name !== 'AbortError') setError(reason.message || 'Rozpis se nepodařilo načíst.');
    });
    return () => { disposed = true; controller.abort(); };
  }, [activeHospitalId, hospitalName, user.id, year, reload, key]);

  useEffect(() => {
    if (!loaded || loaded.scopeKey !== key) return;
    let initialized = false;
    const timeout = window.setTimeout(() => {
      if (!initialized) setFrameError('Plánovač se nepodařilo spustit. Zkuste znovu načíst podklady.');
    }, 15_000);
    const receive = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || event.data?.protocol !== PROTOCOL) return;
      if (event.data.type === 'ready') {
        initialized = true;
        window.clearTimeout(timeout);
        frame.current?.contentWindow?.postMessage({ protocol: PROTOCOL, type: 'init', channel: loaded.channel,
          data: { data: loaded.draft, sites: loaded.seed.sites, years: loaded.seed.years, canEdit: isAdmin, theme: appearanceRef.current, language: getAppLanguage(),
            hospitalName: hospitalLabelsRef.current.name, hospitalShortName: hospitalLabelsRef.current.short } }, '*');
        return;
      }
      if (event.data.channel !== loaded.channel) return;
      if (event.data.type === 'appearance') {
        if (isAppTheme(event.data.theme)) setAppTheme(event.data.theme);
        return;
      }
      if (event.data.type === 'publish-preview') {
        const pending = publication.current;
        if (!actionsRef.current.isAdmin || !pending || pending.requestId !== event.data.requestId) return;
        // Clear the response timeout while retaining the controller through confirmation and writes.
        pending.requestId = '';
        void (async () => {
          try {
            const slots = readPlanningPublication(event.data.slots, loaded.seed.data, pending.from, pending.to);
            const current = await loadRoomSpecialtySchedule(`from=${pending.from}&to=${pending.to}`, pending.controller.signal);
            pending.controller.signal.throwIfAborted();
            const changes = planningPublicationChanges(slots, current.allocations);
            if (!changes.length) { setPublishStatus('Rozpis je již uložený v databázi.'); return; }
            const removed = changes.filter(slot => !slot.departmentId).length;
            setPublishStatus('Čeká na potvrzení uložení do databáze.');
            if (!await confirm({ title: tr('Uložit rozpis do databáze?'),
              description: tr(`Období ${pending.from} – ${pending.to}: ${changes.length} půldenních změn, z toho ${removed} odstranění přiřazení. Změny nahradí společný rozpis v tomto rozsahu a zobrazí se na dashboardu, časové ose a ve statistikách. Pracovní doba, personál a klinické fáze se nemění.`),
              confirmLabel: tr('Uložit do databáze') })) { setPublishStatus('Uložení zrušeno. Místní návrh zůstává zachovaný.'); return; }
            pending.controller.signal.throwIfAborted();
            const latest = await loadRoomSpecialtySchedule(`from=${pending.from}&to=${pending.to}`, pending.controller.signal);
            if (JSON.stringify(planningPublicationChanges(slots, latest.allocations)) !== JSON.stringify(changes)) {
              throw new Error('Společný rozpis mezitím změnil jiný uživatel. Znovu zkontrolujte uložení.');
            }
            setPublishStatus('Ukládám a ověřuji rozpis v databázi…');
            try {
              await savePlanningPublication(changes, pending.from, pending.to, pending.controller.signal);
            } finally {
              // Refresh consumers even if a later batch failed after earlier successful writes.
              window.dispatchEvent(new Event('roomSpecialtyScheduleChanged'));
            }
            if (!pending.controller.signal.aborted) setPublishStatus('Uloženo a ověřeno v databázi. Dashboard a časová osa používají tento rozpis.');
          } catch (reason) {
            if (!pending.controller.signal.aborted) setPublishStatus(reason instanceof Error ? reason.message : 'Rozpis se nepodařilo uložit do databáze.');
          } finally {
            if (publication.current === pending) { publication.current = null; setPublishing(false); }
          }
        })();
        return;
      }
      if (event.data.type === 'open-shared-assignment') {
        if (!actionsRef.current.isAdmin) return;
        const assignment = readDraftScheduleAssignment(event.data, loaded.seed.data);
        if (assignment) {
          scrollPlanningPageToTop(navigation.current);
          actionsRef.current.onOpenShared(assignment);
        }
        return;
      }
      if (event.data.type === 'fullscreen') {
        if (typeof event.data.active === 'boolean') setFullscreen(event.data.active);
        return;
      }
      if (event.data.type === 'view' && isOperativityView(event.data.view)) {
        const allowed = operativityAllowedViews(event.data.allowedViews);
        if (allowed.includes(event.data.view)) {
          setCurrentView(event.data.view);
          if (event.data.view !== 'map') setFullscreen(false);
          else if (typeof event.data.fullscreen === 'boolean') setFullscreen(event.data.fullscreen);
          setAllowedViews(allowed);
          setCounts(Object.fromEntries(['alerts', 'requests', 'free'].map(id => [id,
            Number.isSafeInteger(event.data.counts?.[id]) && event.data.counts[id] > 0 ? Math.min(999, event.data.counts[id]) : 0])));
        }
        return;
      }
      if (event.data.type === 'resize') {
        const height = operativityFrameHeight(event.data.height);
        if (height !== null) setFrameHeight(previous => Math.abs(previous - height) > 1 ? height : previous);
        return;
      }
      if (event.data.type === 'scroll-top') {
        scrollPlanningPageToTop(navigation.current);
        return;
      }
      if (event.data.type === 'open-live') {
        if (actionsRef.current.hasDashboard) actionsRef.current.onOpenDashboard?.();
        return;
      }
      if (event.data.type === 'print') {
        // Tiskovou stránku otevírá aplikace (rámec do nového okna zapsat nesmí).
        // Zablokované okno se nahradí tiskem přímo z rámce.
        let opened = false;
        try { opened = typeof event.data.html === 'string' && openOperativityPrintWindow(event.data.html); } catch { opened = false; }
        frame.current?.contentWindow?.postMessage({ protocol: PROTOCOL, channel: loaded.channel, type: opened ? 'print-opened' : 'print-direct' }, '*');
        return;
      }
      if (event.data.type === 'error') {
        setFullscreen(false);
        setFrameError('Při zobrazení plánovače nastala chyba. Obnovte podklady; uložený místní návrh zůstává zachovaný.');
        return;
      }
      if (event.data.type !== 'draft' || !actionsRef.current.isAdmin) return;
      if (!publication.current) setPublishStatus('Pracovní návrh byl změněn. Pro časovou osu jej uložte do databáze.');
      try {
        const serialized = JSON.stringify(event.data.data);
        if (!serialized || serialized.length > MAX_DRAFT_BYTES) throw new Error('Návrh je příliš velký pro místní uložení.');
        // Canonical room and specialty identities always come from the authenticated snapshot.
        const draft = mergeOperativityPlanningDraft(loaded.seed.data, event.data.data);
        draftRef.current = draft;
        const savedAt = new Date().toISOString();
        localStorage.setItem(key, JSON.stringify({ hospitalId: activeHospitalId, userId: user.id, year, savedAt, data: draft }));
        setSavedAt(savedAt);
        setStorageStatus('');
      } catch {
        setStorageStatus('Návrh se nepodařilo místně uložit. Před zavřením jej stáhněte jako soubor.');
      }
    };
    window.addEventListener('message', receive);
    return () => { window.clearTimeout(timeout); window.removeEventListener('message', receive); };
  }, [loaded, key, activeHospitalId, user.id, year, isAdmin]);

  useEffect(() => {
    if (!ready) return;
    let requestId = 0;
    const update = () => {
      requestId = 0;
      const element = frame.current;
      if (!element) return;
      const rect = element.getBoundingClientRect();
      const visibleTop = fullscreen || navigation.current?.closest('aside') ? 0 : Math.max(0, navigation.current?.getBoundingClientRect().bottom ?? 0);
      const firstVisible = Math.max(visibleTop, rect.top);
      const height = Math.min(window.innerHeight, rect.bottom) - firstVisible;
      if (height <= 0) return;
      const top = firstVisible - rect.top;
      element.contentWindow?.postMessage({ protocol: PROTOCOL, channel: ready.channel, type: 'viewport', top, height }, '*');
    };
    const schedule = () => { if (!requestId) requestId = window.requestAnimationFrame(update); };
    // The settings workspace scrolls in its own container, not in window.
    window.addEventListener('scroll', schedule, { capture: true, passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    const observer = new ResizeObserver(schedule);
    if (frame.current) observer.observe(frame.current);
    if (navigation.current) observer.observe(navigation.current);
    schedule();
    return () => {
      window.cancelAnimationFrame(requestId);
      observer.disconnect();
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
    };
  }, [ready, fullscreen]);

  const navigate = (view: OperativityView) => {
    if (!ready || !allowedViews.includes(view)) return;
    scrollPlanningPageToTop(navigation.current);
    frame.current?.contentWindow?.postMessage({ protocol: PROTOCOL, channel: ready.channel, type: 'navigate', view }, '*');
  };

  const reset = async () => {
    if (!await confirm(tr({ title: 'Obnovit podklady aplikace?', description: 'Místní pracovní návrh tohoto období bude odstraněn. Společný rozpis se nezmění.', confirmLabel: 'Obnovit podklady', danger: true }))) return;
    try { localStorage.removeItem(key); setReload(value => value + 1); }
    catch { setStorageStatus('Místní návrh nelze odstranit. Ověřte povolení úložiště v prohlížeči.'); }
  };
  const download = () => {
    if (!draftRef.current) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(draftRef.current, null, 2)], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `medrox_rozpis_operativy_${year}_navrh.json`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return <section className={styles.draft} aria-label={tr("Rozpis operativy")}>
    {/* Hlavička a ovládací řádek ve vzhledu Statistik; světlý či tmavý panel podle vzhledu rozpisu. */}
    <div className={[controls.host, settingsStyles.shell, styles.astraHost].join(' ')}>
    <div className={['statistics-module statistics-desktop w-full', appearance === 'dark' ? controls.dark : ''].join(' ')} data-stats-design="astra" data-astra-tone={appearance}>
    <PlanningNavigation heading={tr(<ModulePageHeading showClock={false} icon={CalendarRange} kicker={tr("OPERATINGROOM CONTROL")} title={tr("ROZPIS SÁLŮ")} />)}
      utilities={<>
        <button className="module-header-tool" type="button" aria-label={tr("Tisk rozpisu")} title={tr("Tisk / PDF")} disabled={!ready} onClick={() => frame.current?.contentWindow?.postMessage({ protocol: PROTOCOL, channel: ready?.channel, type: 'sidebar-action', action: 'print' }, '*')}><Printer size={22} strokeWidth={1.7} /><span className="module-header-label">{tr("Tisk")}</span></button>
        <button className="module-header-tool" type="button" aria-label={tr(appearance === 'dark' ? 'Přepnout na světlý vzhled' : 'Přepnout na tmavý vzhled')} title={tr("Změna vzhledu")} onClick={toggleAppTheme}>{tr(appearance === 'dark' ? <Sun size={22} strokeWidth={1.7} /> : <Moon size={22} strokeWidth={1.7} />)}<span className="module-header-label">{tr("Vzhled")}</span></button>
        {tr(allowedViews.includes('alerts') && <button className="module-header-tool" type="button" aria-label={t("Upozornění ({0})", tr(counts.alerts || 0))} title={tr("Upozornění")} onClick={() => navigate('alerts')}><Bell size={22} strokeWidth={1.7} /><span className="module-header-label">{tr("Upozornění")}</span>{tr(counts.alerts > 0 && <span className={styles.utilityBadge}>{tr(counts.alerts)}</span>)}</button>)}
      </>}
      navigationRef={navigation} currentView={currentView} allowedViews={allowedViews} onNavigate={navigate} counts={counts}
      onOpenShared={() => { scrollPlanningPageToTop(navigation.current); onOpenShared(); }}
      onAction={action => { if (ready) frame.current?.contentWindow?.postMessage({ protocol: PROTOCOL, channel: ready.channel, type: 'sidebar-action', action }, '*'); }}
      actions={isAdmin && ready ? <details className={styles.publication}>
      <summary><Save size={16} aria-hidden="true" />{tr('Uložit rozpis do databáze')}</summary>
      <div className={styles.publicationPanel}>
      <div className={styles.publicationFields}>
        <label>{tr('Od')}<input type="date" value={publishFrom} disabled={publishing} onChange={event => setPublishFrom(event.target.value)} /></label>
        <label>{tr('Do')}<input type="date" value={publishTo} disabled={publishing} onChange={event => setPublishTo(event.target.value)} /></label>
        <button type="button" disabled={publishing} onClick={publishPreview}>{publishing ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}{tr('Zkontrolovat a uložit')}</button>
      </div>
      <p>{tr('Úpravy v navigaci jsou pracovní návrh. Tímto uložíte obory pro vybrané období také do společné databáze pro dashboard a časovou osu.')}</p>
      </div>
    </details> : undefined}
      />
    </div>
    </div>
    {(publishStatus || storageStatus) && <p className={styles.status} role="status" aria-live="polite">{tr(storageStatus || publishStatus)}</p>}
    {tr(error ? <div role="alert" className={styles.error}>{tr(error)}</div> : !ready ? <div className={styles.loading} role="status"><Loader2 className="animate-spin" aria-hidden="true" />{tr("Načítám rozpis operativy…")}</div> : <>
      {tr(frameError && <div role="alert" className={styles.error}>{tr(frameError)}</div>)}
      <div ref={frameStage} inert={publishing} tabIndex={fullscreen ? -1 : undefined} className={`${styles.frameStage}${fullscreen ? ` ${styles.fullscreenStage}` : ''}`} role={fullscreen ? 'dialog' : undefined} aria-modal={fullscreen ? true : undefined} aria-label={tr(fullscreen ? 'Operační sály 3D – celá obrazovka' : undefined)}>
        <iframe ref={frame} key={loaded.channel} title={tr("Roční rozpis operativy – místní pracovní návrh")} srcDoc={loaded.html}
          sandbox="allow-scripts allow-modals allow-downloads allow-popups" referrerPolicy="no-referrer" className={styles.frame} style={{ height: fullscreen ? '100dvh' : frameHeight }} scrolling="no" />
        {tr(fullscreen && <button type="button" className={styles.exitFullscreen} aria-label={tr("Ukončit celou obrazovku")} title={tr("Ukončit celou obrazovku (Esc)")} onClick={() => setFullscreen(false)}><Minimize2 size={20} /></button>)}
      </div>
    </>)}
  </section>;
}
