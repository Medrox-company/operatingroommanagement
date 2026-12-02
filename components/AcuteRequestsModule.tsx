'use client';
// i18n-presentation-enabled
import { t, tr } from '../lib/i18n/translate';
import { getAppLocale, getAppLanguage } from '../lib/i18n/language';
import { useAppLanguage } from '../contexts/LanguageContext';


import React, { useMemo, useRef, useState } from 'react';
import { ArrowDownUp, ArrowRight, CheckCircle2, Circle, Clock3, GripVertical, History, Plus, RefreshCw, Shield, UserRound } from 'lucide-react';
import type { OperatingRoom } from '../types';
import type { AcuteRequest } from '../lib/acute-requests';
import type { AcuteCycleLink } from '../lib/acute-cycle-links';
import { acuteCycleMinutes, partitionAcuteModuleRequests, type AcuteModuleHistoryDays } from '../lib/acute-module-cycles';
import { acuteCycleDay, acuteDayCycleQueryWindow, acutePickerDateFromKey, acutePickerDateKey, acutePragueDateKey, clampAcuteDaySelection, isAcuteDayKey, projectAcuteDayView } from '../lib/acute-day-view';
import { projectAcuteCircularTimeline } from '../lib/acute-circular-timeline';
import { useAcuteRequests, type AcuteRequestsController } from '../hooks/useAcuteRequests';
import { useAcuteCycleLinks } from '../hooks/useAcuteCycleLinks';
import { useNowMinuteMs } from '../hooks/useSharedClock';
import { useMediaQuery } from '../hooks/useMediaQuery';
import ModulePageHeading from './ModulePageHeading';
import LiveClock from './LiveClock';
import { MobileModuleHeader } from './mobile/MobileShell';
import { activeRequests, eventLabel, formatDateTime, formatTime, latestReorder, STATUS_LABELS, URGENCY_LABELS, urgencyCountLabel, waitingRequestsLabel, wholeWaitingMinutes } from './acute/display';
import { AcuteCycleDetailDialog, AcuteDetailDialog, AcuteRequestFormDialog, AcuteReorderDialog, restoreAcuteDialogFocus } from './acute/AcuteDialogs';
import AcuteCircularTimeline from './acute/AcuteCircularTimeline';
import { GlassCalendar } from './statistics/AppCharts';
import { OverviewMeasures } from './statistics/OverviewDayMetrics';
import { AstraToneSwitch, useAstraTone } from './statistics/AstraAppearance';
import overviewStyles from './statistics/overview-calendar.module.css';
import './mobile/mobile-statistics.css';
import './mobile/mobile-secondary-orbit.css';
import './statistics/statistics-toolbar.css';
import './statistics/statistics-astra.css';
import './statistics/statistics-astra-dark.css';
import './statistics/statistics-glass.css';
import './acute/acute-requests.css';
import './acute/acute-mobile-orbit.css';
import './acute/acute-astra.css';

export interface AcuteRequestsModuleProps {
  rooms: OperatingRoom[];
  /** Injected only by isolated QA; production uses the authenticated hospital-scoped API. */
  controller?: AcuteRequestsController;
  /** Optional evidence for isolated QA; never used instead of authenticated production data. */
  cycleEvidence?: AcuteModuleCycleEvidence;
  now?: number;
  selectedDayKey?: string;
  onSelectedDayChange?: (dayKey: string) => void;
}

export interface AcuteModuleCycleEvidence {
  links: readonly AcuteCycleLink[];
  loading: boolean;
  error: string | null;
  refresh?: () => Promise<unknown>;
}
const EMPTY_CYCLE_EVIDENCE: AcuteModuleCycleEvidence = { links: [], loading: false, error: null };

function LiveAcuteRequestsModule({ rooms, now: fixedNow, selectedDayKey: controlledDay, onSelectedDayChange }: Pick<AcuteRequestsModuleProps, 'rooms' | 'now' | 'selectedDayKey' | 'onSelectedDayChange'>) {
  useAppLanguage();
  const isMobile = useMediaQuery('(max-width: 767px)');
  const controller = useAcuteRequests();
  const minute = useNowMinuteMs();
  const now = fixedNow ?? minute;
  const [historyDays, setHistoryDays] = useState<AcuteModuleHistoryDays>(30);
  const [daySelection, setDaySelection] = useState<{ scopeId: string | undefined; dayKey: string } | null>(null);
  const todayKey = acutePragueDateKey(now)!;
  const selectedDayKey = isMobile ? todayKey : clampAcuteDaySelection(now, controlledDay ?? (daySelection?.scopeId === controller.scopeId ? daySelection.dayKey : todayKey));
  const window = useMemo(() => acuteDayCycleQueryWindow(now, selectedDayKey, historyDays), [todayKey, selectedDayKey, historyDays, getAppLanguage()]);
  const cycleEvidence = useAcuteCycleLinks(true, window);
  return <AcuteRequestsView key={controller.scopeId} rooms={rooms} controller={controller} now={now} cycleEvidence={cycleEvidence} historyDays={historyDays} onHistoryDaysChange={setHistoryDays} selectedDayKey={selectedDayKey} onSelectedDayChange={dayKey => { setDaySelection({ scopeId: controller.scopeId, dayKey }); onSelectedDayChange?.(dayKey); }} />;
}

export default function AcuteRequestsModule({ controller, ...props }: AcuteRequestsModuleProps) {
  useAppLanguage();
  return controller ? <AcuteRequestsView key={controller.scopeId} {...props} controller={controller} /> : <LiveAcuteRequestsModule rooms={props.rooms} now={props.now} selectedDayKey={props.selectedDayKey} onSelectedDayChange={props.onSelectedDayChange} />;
}

const TAB_ICONS = { requests: Shield, timeline: Clock3, history: History };

type Tab = 'requests' | 'timeline' | 'history';
const TABS: Array<{ id: Tab; label: string }> = [{ id: 'requests', label: 'Požadavky' }, { id: 'timeline', label: 'Časová osa' }, { id: 'history', label: 'Historie' }];

type AcuteRequestsViewProps = Required<Pick<AcuteRequestsModuleProps, 'controller' | 'rooms'>> & Pick<AcuteRequestsModuleProps, 'now' | 'cycleEvidence' | 'selectedDayKey' | 'onSelectedDayChange'> & {
  historyDays?: AcuteModuleHistoryDays;
  onHistoryDaysChange?: (days: AcuteModuleHistoryDays) => void;
};

export function AcuteRequestsView({ rooms, controller, now: fixedNow, cycleEvidence = EMPTY_CYCLE_EVIDENCE, historyDays: controlledDays, onHistoryDaysChange, selectedDayKey: controlledDay, onSelectedDayChange }: AcuteRequestsViewProps) {
  useAppLanguage();
  const isMobile = useMediaQuery('(max-width: 767px)');
  const { tone, switchTone } = useAstraTone();
  const minute = useNowMinuteMs();
  const now = fixedNow ?? minute;
  const [tab, setTab] = useState<Tab>('requests');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedCycleId, setSelectedCycleId] = useState<string | null>(null);
  const [localDays, setLocalDays] = useState<AcuteModuleHistoryDays>(30);
  const [localDay, setLocalDay] = useState<string | null>(null);
  const [form, setForm] = useState<{ request: AcuteRequest | null; revision: number } | null>(null);
  const [reorder, setReorder] = useState<{ requests: AcuteRequest[]; revision: number } | null>(null);
  const [notice, setNotice] = useState('');
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const dialogOpener = useRef<HTMLButtonElement | null>(null);
  const rememberOpener = (button: HTMLButtonElement) => { dialogOpener.current = button; };
  const openNewRequest = (button: HTMLButtonElement) => { rememberOpener(button); setForm({ request: null, revision: controller.revision }); };
  const closeAutoFocus = (event: Event) => restoreAcuteDialogFocus(event, dialogOpener.current, tabRefs.current[TABS.findIndex(item => item.id === tab)] ?? null);
  const active = useMemo(() => activeRequests(controller.requests), [controller.requests, getAppLanguage()]);
  const historyDays = controlledDays ?? localDays;
  const todayKey = acutePragueDateKey(now)!;
  const selectedDayKey = isMobile ? todayKey : clampAcuteDaySelection(now, controlledDay ?? localDay);
  const pickerDates = useMemo(() => {
    const midnight = (key: string) => { const date = acutePickerDateFromKey(key)!; date.setHours(0, 0, 0, 0); return date; };
    const earliest = acutePragueDateKey(acuteDayCycleQueryWindow(now, todayKey, 365).startMs)!;
    return { selected: midnight(isAcuteDayKey(selectedDayKey) ? selectedDayKey : todayKey), today: midnight(todayKey), min: midnight(earliest) };
  }, [selectedDayKey, todayKey, getAppLanguage()]);
  const historyWindow = useMemo(() => acuteDayCycleQueryWindow(now, todayKey, historyDays), [todayKey, historyDays, getAppLanguage()]);
  const fullPartition = useMemo(() => partitionAcuteModuleRequests(controller.requests, cycleEvidence.links), [controller.requests, cycleEvidence.links, getAppLanguage()]);
  const historyPartition = useMemo(() => partitionAcuteModuleRequests(controller.requests, cycleEvidence.links, historyWindow), [controller.requests, cycleEvidence.links, historyWindow, getAppLanguage()]);
  const dayView = useMemo(() => projectAcuteDayView(fullPartition, controller.requests, selectedDayKey), [fullPartition, controller.requests, selectedDayKey, getAppLanguage()]);
  const partition = dayView.partition;
  const { waiting, begun, performed } = partition;
  const evidenceReady = !cycleEvidence.loading && !cycleEvidence.error;
  const loading = controller.loading || cycleEvidence.loading;
  const error = controller.error || cycleEvidence.error;
  const roomNames = useMemo(() => new Map(rooms.map(room => [room.id, room.name])), [rooms, getAppLanguage()]);
  const requestById = useMemo(() => new Map(controller.requests.map(request => [request.id, request])), [controller.requests, getAppLanguage()]);
  const receiptFallbackIds = useMemo(() => new Set(cycleEvidence.links.filter(link => acuteCycleDay(link, requestById.get(link.requestId)).source !== 'receivedAt').map(link => link.requestId)), [cycleEvidence.links, requestById, getAppLanguage()]);
  const selected = selectedId ? requestById.get(selectedId) ?? null : null;
  const selectedCycle = evidenceReady && selectedCycleId ? cycleEvidence.links.find(link => link.requestId === selectedCycleId) : undefined;
  const counts = useMemo(() => ({ emergent: waiting.filter(request => request.urgency === 'emergent').length, urgent: waiting.filter(request => request.urgency === 'urgent').length, expedited: waiting.filter(request => request.urgency === 'expedited').length }), [waiting, getAppLanguage()]);
  const waitingText = waitingRequestsLabel(waiting.length);
  const timelineNodes = useMemo(() => tab === 'timeline' ? projectAcuteCircularTimeline(partition, controller.requests, now) : [], [tab, partition, controller.requests, now, getAppLanguage()]);
  const archived = dayView.archived.map(item => item.request).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const openRequest = (requestId: string, button: HTMLButtonElement) => { rememberOpener(button); setSelectedCycleId(null); setSelectedId(requestId); };
  const openCycle = (cycle: AcuteCycleLink, button: HTMLButtonElement) => { rememberOpener(button); setSelectedCycleId(cycle.requestId); setSelectedId(requestById.has(cycle.requestId) ? cycle.requestId : null); };
  const closeDetail = () => { setSelectedId(null); setSelectedCycleId(null); };
  const dayLabel = pickerDates.selected.toLocaleDateString(getAppLocale(), { day: 'numeric', month: 'long', year: 'numeric' });
  const periodText = `Vybraný den: ${dayLabel}`;
  const historyPeriodText = `Posledních ${historyDays} kalendářních dní`;
  const performedContext = `${historyPeriodText} · skutečně dokončené operační cykly.${historyPartition.supplementalPerformed.length ? ` Navíc ${historyPartition.supplementalPerformed.length} starší dokončené cykly dosud neuzavřených požadavků mimo vybrané období.` : ''}`;
  const changeSelectedDay = (dayKey: string) => {
    const earliest = acutePickerDateKey(pickerDates.min)!;
    if (!isAcuteDayKey(dayKey) || dayKey < earliest || dayKey > todayKey) return;
    (onSelectedDayChange ?? setLocalDay)(dayKey);
    closeDetail();
  };
  const pickDate = (date: Date) => { const key = acutePickerDateKey(date); if (key) { changeSelectedDay(key); if (tab === 'history') setTab('requests'); } };
  const calendarHeat = useMemo(() => loading || error ? {} : Object.fromEntries([...dayView.activityByDay].map(([key, activity]) => [key, activity.requests > 0 ? 1 : 0])), [dayView.activityByDay, loading, error, getAppLanguage()]);
  const dayRequestCount = dayView.activityByDay.get(selectedDayKey)?.requests ?? 0;
  const outsideWaitingCount = dayView.otherDayWaiting.length;

  const tabButtons = tr(TABS.map((item, index) => <button key={item.id} ref={element => { tabRefs.current[index] = element; }} id={`acute-tab-${item.id}`} role="tab" type="button" title={tr(item.label)} aria-selected={tab === item.id} aria-controls={`acute-panel-${item.id}`} tabIndex={tab === item.id ? 0 : -1} onClick={() => setTab(item.id)} onKeyDown={event => {
            let next: number | undefined;
            if (event.key === 'ArrowRight') next = (index + 1) % TABS.length;
            if (event.key === 'ArrowLeft') next = (index + TABS.length - 1) % TABS.length;
            if (event.key === 'Home') next = 0;
            if (event.key === 'End') next = TABS.length - 1;
            if (next !== undefined) { event.preventDefault(); setTab(TABS[next].id); tabRefs.current[next]?.focus(); }
          }}>{tr(React.createElement(TAB_ICONS[item.id], { 'aria-hidden': true, strokeWidth: 1.7 }))}<span>{tr(item.label)}</span></button>));
  const navigation = <nav className={`stats-section-nav${isMobile ? ' stats-section-nav--mobile acute-mobile-tabs' : ''}`} aria-label={tr("Zobrazení akutních požadavků")}>
    <div className="stats-section-tabs" role="tablist" aria-label={tr("Zobrazení akutních požadavků")}>{tabButtons}</div>
  </nav>;
  const actions = <div className="stats-commandbar-actions acute-astra-actions">
    {tr(tab === 'requests' && controller.canManage && active.length > 1 && <button type="button" disabled={controller.busy || loading || Boolean(error)} onClick={event => { rememberOpener(event.currentTarget); setReorder({ requests: active, revision: controller.revision }); }}><ArrowDownUp size={16} aria-hidden /><span>{tr("Upravit pořadí")}</span></button>)}
    {tr(controller.canManage && <button type="button" className="stats-period-export" disabled={controller.busy} onClick={event => openNewRequest(event.currentTarget)}><Plus size={16} aria-hidden /><span>{tr("Nový požadavek")}</span></button>)}
  </div>;
  const historyPeriod = <label className="acute-cycle-period"><span>{tr("Historie cyklů")}</span><select aria-label={tr("Období historie akutních cyklů")} value={historyDays} onChange={event => { const days = Number(event.currentTarget.value) as AcuteModuleHistoryDays; if (days !== 30 && days !== 90 && days !== 365) return; (onHistoryDaysChange ?? setLocalDays)(days); closeDetail(); }}><option value={30}>{tr("30 dní")}</option><option value={90}>{tr("90 dní")}</option><option value={365}>{tr("365 dní")}</option></select></label>;

  const measures = [
    { label: 'Požadavky', count: dayRequestCount, icon: Shield },
    { label: 'Čekají', count: waiting.length, icon: Clock3 },
    { label: 'Zahájené', count: begun.length, icon: RefreshCw },
    { label: 'Provedené', count: performed.length, icon: CheckCircle2 },
  ].map(({ label, count, icon: Icon }) => ({ label, value: loading || error ? '—' : count, icon: <Icon size={17} aria-hidden /> }));
  const metricLabel = t("Souhrn požadavků pro {0}", tr(dayLabel));
  const metricRail = <div className="acute-metric-rail" aria-label={metricLabel}>
    {measures.map(({ label, value }) => <div key={label} className="acute-metric"><div><span>{tr(label)}</span><strong>{tr(value)}</strong></div></div>)}
  </div>;
  const otherDayNote = !loading && !error && outsideWaitingCount > 0 && <button type="button" className="acute-other-day-note" onClick={() => setTab('history')}><History size={16} aria-hidden /><span>{tr("Mimo vybraný den čekají další požadavky: ")}<strong>{tr(outsideWaitingCount)}</strong></span><span>{tr("Otevřít historii")}</span><ArrowRight size={16} aria-hidden /></button>;
  const dayMain = <div className="acute-day-main">
      {tr(notice && <p className="acute-status-message" role="status">{tr(notice)}</p>)}
      {tr(!loading && !error && tab !== 'history' && [...begun, ...performed].some(cycle => receiptFallbackIds.has(cycle.requestId)) && <p className="acute-context-note">{tr("U některých historických cyklů není původní čas zadání dostupný. Tyto cykly jsou zařazené podle skutečného dne zahájení, nikoli podle nedoloženého zadání požadavku.")}</p>)}
      {error ? <div className="acute-state acute-error" role="alert"><p>{tr(error)}</p>{tr(controller.errorCode === 'ACUTE_MIGRATION_REQUIRED' && <p className="acute-subtle">{tr("Databáze tohoto zařízení zatím nemá schéma akutních požadavků. Upozorněte správce aplikace.")}</p>)}{tr(cycleEvidence.error && <p className="acute-subtle">{tr("Bez ověřené evidence cyklů nelze bezpečně rozlišit čekající, zahájené a provedené výkony.")}</p>)}<button type="button" className="acute-button acute-button-quiet" onClick={() => { void controller.refresh(); void cycleEvidence.refresh?.(); }}><RefreshCw size={17} aria-hidden />{tr("Zkusit znovu")}</button></div> : loading ? <div className="acute-state" role="status"><RefreshCw size={22} aria-hidden /><p>{tr("Načítání akutních požadavků a operačních cyklů…")}</p></div> : (
        <div role="tabpanel" id={`acute-panel-${tab}`} aria-labelledby={`acute-tab-${tab}`} tabIndex={0} className="acute-tab-panel">
          {tr(tab === 'requests' && <>
            {tr(waiting.length > 0 && <div className="acute-order-heading"><strong>{tr(waitingText)}{tr(" · ručně nastavené pořadí")}</strong><span>{tr("Pořadí není klinická naléhavost. ")}{tr(urgencyCountLabel(counts.emergent, 'emergent'))} · {tr(urgencyCountLabel(counts.urgent, 'urgent'))} · {tr(urgencyCountLabel(counts.expedited, 'expedited'))}</span></div>)}
            {tr(waiting.length ? <div className="acute-card-grid">{tr(waiting.map(request => <AcuteRequestCard key={request.id} request={request} controller={controller} roomNames={roomNames} now={now} onOpen={button => openRequest(request.id, button)} />))}</div> : begun.length || performed.length ? <p className="acute-context-note">{tr("Žádné čekající požadavky pro vybraný den. Nový výkon zadáte tlačítkem Nový požadavek.")}</p> : <AcuteEmptyState canManage={controller.canManage} busy={controller.busy} onCreate={openNewRequest} />)}
            {tr(begun.length > 0 && <AcuteCycleSection title={tr("Zahájené operační cykly")} description={tr("Zahájení cyklu není potvrzením dokončeného výkonu. Čekání ani odhad se již nezapočítávají do čekajících požadavků.")} cycles={begun} roomNames={roomNames} receiptFallbackIds={receiptFallbackIds} onOpen={openCycle} />)}
            {tr(performed.length > 0 && <AcuteCycleSection title={tr("Provedené akutní výkony")} description={t("{0} · doložené dokončení celého cyklu.", tr(periodText))} cycles={performed} roomNames={roomNames} receiptFallbackIds={receiptFallbackIds} completed onOpen={openCycle} />)}
          </>)}
          {tr(tab === 'timeline' && <AcuteCircularTimeline nodes={timelineNodes} roomNames={roomNames} periodText={periodText} unplacedCount={waiting.length + begun.length + performed.length - timelineNodes.length} onOpenRequest={openRequest} onOpenCycle={openCycle} />)}
          {tab === 'history' && <>
            <div className="acute-order-heading"><strong>{tr("Historie požadavků a změn")}</strong><span>{tr("Uzavření požadavku není záznamem provedeného operačního výkonu.")}</span></div>
            {tr(dayView.otherDayWaiting.length > 0 && <section className="acute-other-day-requests" aria-label={tr("Čekající požadavky z ostatních dnů")}><h2>{tr("Čekající požadavky z ostatních dnů")}</h2><p className="acute-context-note">{tr("Stále čekají na výkon. Zachované je celé provozní pořadí bez automatického uzavření.")}</p><div className="acute-card-grid">{tr(dayView.otherDayWaiting.map(request => <AcuteRequestCard key={request.id} request={request} controller={controller} roomNames={roomNames} now={now} onOpen={button => openRequest(request.id, button)} />))}</div></section>)}
            {tr(dayView.otherDayBegun.length > 0 && <AcuteCycleSection title={tr("Zahájené cykly z ostatních dnů")} description={tr("Tyto cykly dosud nemají doložené dokončení.")} cycles={dayView.otherDayBegun} roomNames={roomNames} receiptFallbackIds={receiptFallbackIds} onOpen={openCycle} />)}
            {tr(controller.historyLimited && <p className="acute-context-note">{tr("Je zobrazen omezený výběr nejnovější historie. Záznamy změn zůstávají uložené v databázi.")}</p>)}
            <AcuteCycleSection title={tr("Provedené akutní výkony")} description={tr(performedContext)} cycles={historyPartition.performed} roomNames={roomNames} receiptFallbackIds={receiptFallbackIds} completed onOpen={openCycle} />
            {archived.length > 0 && <section className="acute-unassigned"><h2>{tr("Ručně uzavřené nebo zrušené požadavky")}</h2><p className="acute-context-note">{tr("Samotný stav požadavku nepotvrzuje provedení operace. Tento seznam je omezený přehled požadavků, nezávislý na období historie cyklů.")}</p>{archived.map(request => <button key={request.id} type="button" className="acute-history-row" onClick={event => openRequest(request.id, event.currentTarget)}><span><strong>{request.procedureName}</strong><small>{tr(request.reference || request.department)}</small></span><span>{tr(STATUS_LABELS[request.status])}<small>{tr(formatDateTime(request.updatedAt))}</small></span><ArrowRight size={18} aria-hidden /></button>)}</section>}
            {controller.events.length ? <ol className="acute-event-list">{[...controller.events].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)).map(event => <li key={event.id}><History size={17} aria-hidden /><div><strong>{tr(eventLabel(event.action))}{tr(event.action === 'reorder' && event.previousPosition !== event.newPosition ? ` ${event.previousPosition ?? '—'} → ${event.newPosition ?? '—'}` : '')}</strong><p>{requestById.get(event.requestId)?.procedureName ?? tr('Akutní požadavek')} · {tr(event.actorName)}</p>{tr(event.reason && <p>{tr(event.reason)}</p>)}<time dateTime={event.occurredAt}>{tr(formatDateTime(event.occurredAt))}</time></div></li>)}</ol> : <div className="acute-state"><History size={26} aria-hidden /><h2>{tr("Historie zatím neobsahuje záznamy")}</h2></div>}
          </>}
        </div>
      )}
      {tr(controller.historyLimited && tab !== 'history' && <p className="acute-context-note">{tr("Starší uzavřené požadavky jsou dostupné pouze v omezeném načteném výběru. Prázdný den nemusí znamenat úplnou historickou evidenci.")}</p>)}
      </div>;
  const dialogs = <>
      {tr(form && <AcuteRequestFormDialog key={form.request?.id ?? 'new'} open rooms={rooms} request={form.request} revision={form.revision} controller={controller} onCloseAutoFocus={closeAutoFocus} onClose={() => setForm(null)} onSaved={() => { setForm(null); if (!form.request) { changeSelectedDay(todayKey); setTab('requests'); } setNotice(form.request ? 'Změny požadavku byly uloženy.' : 'Akutní požadavek byl přijat.'); }} />)}
      {tr(selected && !form && !loading && !error && <AcuteDetailDialog request={selected} cycle={selectedCycle ?? cycleEvidence.links.find(link => link.requestId === selected.id)} rooms={rooms} controller={controller} now={now} onCloseAutoFocus={closeAutoFocus} onClose={closeDetail} onEdit={() => setForm({ request: selected, revision: controller.revision })} onNotice={setNotice} />)}
      {tr(!selected && selectedCycle && !form && !loading && !error && <AcuteCycleDetailDialog cycle={selectedCycle} rooms={rooms} onCloseAutoFocus={closeAutoFocus} onClose={closeDetail} />)}
      {tr(reorder && <AcuteReorderDialog requests={reorder.requests} revision={reorder.revision} controller={controller} onCloseAutoFocus={closeAutoFocus} onClose={() => setReorder(null)} onSaved={() => { setReorder(null); setNotice('Nové pořadí a důvod změny byly uloženy do historie.'); }} />)}
  </>;
  const footer = <footer className="acute-footer"><span>{tr("Operating Room Manager")}</span><span>{tr("Údaje z evidovaných požadavků a skutečných cyklů zařízení")}</span></footer>;

  if (!isMobile) {
    const activeTab = TABS.find(item => item.id === tab) ?? TABS[0];
    return <section className="acute-module acute-astra statistics-module statistics-desktop w-full" data-stats-design="astra" data-astra-tone={tone} aria-label={tr("Akutní operační výkony")} aria-busy={loading || controller.busy}>
      <header className="statistics-page-header">
        <ModulePageHeading showClock={false} icon={Shield} kicker={tr("Koordinace operačního programu")} title={tr("Akutní výkony")} />
        <div className="astra-header-nav">{navigation}<AstraToneSwitch tone={tone} onSwitch={switchTone} /></div>
        <LiveClock />
      </header>
      <div className="statistics-tabs stats-commandbar">
        <div className="stats-commandbar-filters">
          <div className="stats-day-title"><p>{tr("Akutní výkony")} <span aria-hidden="true">/</span> <b>{tr(activeTab.label)}</b></p><h2>{tr(tab === 'history' ? 'Historie požadavků' : dayLabel)}</h2></div>
        </div>
        {actions}
        {tr(tab === 'history' && <div className="acute-astra-period">{historyPeriod}</div>)}
      </div>
      <div className="stats-tab-panel">
        <div className={overviewStyles.overview}>
          <div className={overviewStyles.dayLayout}>
            <section className={overviewStyles.dayPanel} aria-label={metricLabel}>
              <div className={overviewStyles.tableCard}>
                <div className={overviewStyles.dayHeader}>
                  <OverviewMeasures inline items={measures} className="acute-overview-measures" />
                </div>
                {otherDayNote}
                {dayMain}
              </div>
            </section>
            <aside className={overviewStyles.daySidebar} aria-label={tr("Kalendář akutních požadavků")}>
              <GlassCalendar className={`${overviewStyles.calendar} print-hide`}
                value={pickerDates.selected} onChange={pickDate} today={pickerDates.today} minDate={pickerDates.min}
                heat={calendarHeat} accent="#1c1c1e" browseFuture />
            </aside>
          </div>
          {footer}
        </div>
      </div>
      {dialogs}
    </section>;
  }

  return (
    <section className={`acute-module acute-stats-mobile statistics-module statistics-settings mobile-statistics mobile-unified-statistics is-${tone}`} aria-label={tr("Akutní operační výkony")} aria-busy={loading || controller.busy}>
      <header>
        <MobileModuleHeader title={tr("Akutní výkony")} />
        {navigation}
      </header>
      <div className="acute-day-bar">
        <div><strong>{tr(tab === 'history' ? 'Historie požadavků' : dayLabel)}</strong><span>{tr(tab === 'history' ? 'Záznamy mimo vybraný den a audit změn' : 'Podle dne zadání · Europe/Prague')}</span></div>
        {tr(tab === 'history' && historyPeriod)}
      </div>
      {actions}
      {metricRail}
      {otherDayNote}
      {dayMain}
      {footer}
      {dialogs}
    </section>
  );
}

function AcuteCycleSection({ title, description, cycles, roomNames, receiptFallbackIds, completed = false, onOpen }: {
  title: string;
  description: string;
  cycles: readonly AcuteCycleLink[];
  roomNames: ReadonlyMap<string, string>;
  receiptFallbackIds?: ReadonlySet<string>;
  completed?: boolean;
  onOpen: (cycle: AcuteCycleLink, button: HTMLButtonElement) => void;
}) {
  useAppLanguage();
  return <section className="acute-cycle-section" aria-label={tr(title)}>
    <div className="acute-cycle-section-heading"><h2>{tr(title)}</h2><span className="acute-cycle-count" aria-label={t("Počet: {0}", tr(cycles.length))}>{tr(cycles.length)}</span></div>
    <p className="acute-context-note">{tr(description)}</p>
    {cycles.length ? cycles.map(cycle => <button key={cycle.requestId} type="button" className="acute-history-row acute-cycle-row" data-urgency={cycle.urgency} onClick={event => onOpen(cycle, event.currentTarget)} aria-label={t("Otevřít {0} {1}", tr(completed ? 'provedený výkon' : 'zahájený cyklus'), cycle.procedureName)}>
      <span className="acute-cycle-identity"><strong>{cycle.procedureName}</strong><small className="acute-urgency"><Circle size={9} fill="currentColor" aria-hidden />{tr(URGENCY_LABELS[cycle.urgency])}{tr(" · původní zápis #")}{tr(cycle.submissionPosition ?? '—')}</small><small>{tr(roomNames.get(cycle.roomId) ?? `Sál ${cycle.roomId}`)}</small></span>
      <span className="acute-cycle-evidence"><strong>{tr(completed ? 'Provedeno' : 'Cyklus zahájen')}</strong><small>{tr("Zahájení cyklu: ")}{tr(formatDateTime(cycle.startedAt))}</small>{tr(completed && <small>{tr("Dokončení cyklu: ")}{tr(formatDateTime(cycle.endedAt))}</small>)}{tr(receiptFallbackIds?.has(cycle.requestId) && <small>{tr("Den podle zahájení cyklu · původní čas zadání není dostupný")}</small>)}</span>
      {tr(completed && <span className="acute-cycle-duration"><strong>{tr(acuteCycleMinutes(cycle))}{tr(" min")}</strong><small>{tr("Skutečná délka celého cyklu")}</small></span>)}
      <ArrowRight size={18} aria-hidden />
    </button>) : <p className="acute-context-note">{tr("Ve vybraném období není evidován dokončený akutní operační cyklus.")}</p>}
    {tr(completed && cycles.length > 0 && <p className="acute-context-note acute-cycle-rounding-note">{tr("Časy jsou zaokrouhlené na celé minuty; 0 min může znamenat cyklus kratší než 30 s.")}</p>)}
  </section>;
}

function AcuteEmptyState({ canManage, busy, onCreate }: { canManage: boolean; busy: boolean; onCreate: (button: HTMLButtonElement) => void }) {
  useAppLanguage();
  return <div className="acute-state acute-empty">
    <Shield size={24} strokeWidth={1.6} aria-hidden />
    <h2>{tr("Žádné čekající požadavky pro vybraný den")}</h2>
    {tr(canManage ? <div className="stats-commandbar-actions acute-astra-actions">
      <button type="button" className="stats-period-export" disabled={busy} aria-label={tr("Nový požadavek z prázdného přehledu")} onClick={event => onCreate(event.currentTarget)}>
        <Plus size={16} aria-hidden />{tr("Nový požadavek")}
      </button>
    </div> : <p>{tr("Nové požadavky může zadávat koordinátor.")}</p>)}
  </div>;
}

function AcuteRequestCard({ request, controller, roomNames, now, onOpen }: { request: AcuteRequest; controller: AcuteRequestsController; roomNames: Map<string, string>; now: number; onOpen: (button: HTMLButtonElement) => void }) {
  useAppLanguage();
  const reordered = latestReorder(request.id, controller.events);
  return <article className="acute-card" data-urgency={request.urgency} aria-label={t("Pořadí {0}, {1}, {2}", tr(request.queuePosition), request.procedureName, tr(URGENCY_LABELS[request.urgency]))}>
    <div className="acute-card-main">
      <div className="acute-card-rank"><GripVertical size={20} strokeWidth={1.8} aria-hidden /><strong>{tr("Pořadí ")}{tr(request.queuePosition ?? '—')}</strong>{tr(request.reference && <span className="acute-reference">{tr(request.reference)}</span>)}<time className="acute-card-received" dateTime={request.receivedAt}>{tr("Zadáno ")}{tr(formatDateTime(request.receivedAt))}</time></div>
      <div className="acute-card-title"><h2>{request.procedureName}</h2><p>{tr(request.department)}</p><span className="acute-urgency"><Circle size={12} fill="currentColor" aria-hidden />{tr(URGENCY_LABELS[request.urgency])}</span></div>
      <dl className="acute-card-metrics"><div><dt>{tr("Čekání od přijetí")}</dt><dd>{tr(wholeWaitingMinutes(request.receivedAt, now) ?? '—')} <span>{tr("min")}</span></dd></div><div><dt>{tr("Odhad výkonu")}</dt><dd>{tr(request.estimatedDurationMinutes)} <span>{tr("min")}</span></dd></div></dl>
    </div>
    <div className="acute-card-footer">
      <div className="acute-card-assignment"><UserRound size={24} strokeWidth={1.35} aria-hidden /><div><p>{tr(request.proposedRoomId ? `${roomNames.get(request.proposedRoomId) ?? 'Přiřazený sál'} · návrh — nepotvrzeno` : 'Bez přiděleného sálu')}</p>{tr(request.acknowledgedAt && <small>{tr("Převzato koordinátorem · ")}{tr(formatTime(request.acknowledgedAt))}</small>)}</div></div>
      <div className="acute-card-audit">{tr(reordered ? <><Clock3 size={19} strokeWidth={1.5} aria-hidden /><div><p>{tr("Pořadí změněno ")}{tr(reordered.previousPosition ?? '—')} → {tr(reordered.newPosition ?? '—')} · {tr(formatTime(reordered.occurredAt))}</p><small>{tr(reordered.actorName)}{tr(" · Důvod: ")}{tr(reordered.reason)}</small></div></> : <><Circle size={19} strokeWidth={1.4} aria-hidden /><p>{tr(request.status === 'pending' ? 'Nepřevzato' : request.proposedRoomId ? 'Převzato · návrh zařazení' : 'Převzato · bez zařazení')}</p></>)}</div>
    </div>
    <button type="button" className="acute-card-hitarea" onClick={event => onOpen(event.currentTarget)} aria-label={t("Otevřít detail požadavku {0}", request.procedureName)}><span className="acute-open-button" aria-hidden><ArrowRight size={23} strokeWidth={1.5} /></span></button>
  </article>;
}
