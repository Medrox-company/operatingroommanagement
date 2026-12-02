'use client';
// i18n-presentation-enabled
import { t, tr } from '../../lib/i18n/translate';
import { useAppLanguage } from '../../contexts/LanguageContext';


import React from 'react';
import LiveClock from '../LiveClock';
import { Archive, Ban, Bell, Building2, CalendarDays, ChartColumn, ClipboardList, Cuboid, GanttChart, Home, Layers, LayoutGrid, ListOrdered, Send, Settings2, ShieldCheck, Stethoscope, Target, Users, ChevronDown, ArrowUpRight, Check } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { OPERATIVITY_NAVIGATION, type OperativityView } from '../../lib/operativity-navigation';
import styles from './operativity-workspace.module.css';

const ICONS = { home: Home, calendar: CalendarDays, timeline: GanttChart, specialty: Stethoscope, rooms: Building2, cube: Cuboid, requests: ClipboardList, capacity: LayoutGrid, restriction: Ban, hygiene: ShieldCheck, chart: ChartColumn, target: Target, wait: ListOrdered, staff: Users, alerts: Bell, backup: Archive, publish: Send };
const GROUP_ICONS = { operations: Building2, planning: CalendarDays, reports: ChartColumn, administration: Settings2 };

interface Props {
  navigationRef: React.RefObject<HTMLElement | null>;
  currentView: OperativityView;
  allowedViews: OperativityView[];
  onNavigate: (view: OperativityView) => void;
  counts: Record<string, number>;
  onAction: (action: 'cmd' | 'bulk' | 'newReq') => void;
  onOpenShared: () => void;
  actions?: React.ReactNode;
  heading?: React.ReactNode;
  utilities?: React.ReactNode;
}

export default function PlanningNavigation({ navigationRef, currentView, allowedViews, onNavigate, counts, onAction, actions, heading, utilities, onOpenShared }: Props) {
  useAppLanguage();
  const { isAdmin } = useAuth();
  const groups = OPERATIVITY_NAVIGATION.map(group => ({ ...group, items: group.items.filter(item => allowedViews.includes(item.id)) })).filter(group => group.items.length || group.id === 'planning');
  const activeGroup = groups.find(group => group.items.some(item => item.id === currentView)) ?? groups[0];
  const menuRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) menuRef.current?.querySelectorAll('details[open]').forEach(detail => detail.removeAttribute('open'));
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, []);
  const close = (element: HTMLElement, restoreFocus = false) => {
    const detail = element.closest('details');
    detail?.removeAttribute('open');
    if (restoreFocus) detail?.querySelector('summary')?.focus();
  };
  // Hlavička a ovládací řádek ve vzhledu Statistik: panel s názvem, skupinami a nástroji,
  // pod ním drobečková navigace, název otevřené sekce a akce. Obal statistics-desktop dodává pracovní plocha.
  const currentItem = activeGroup?.items.find(item => item.id === currentView);
  return <nav ref={navigationRef} className={styles.navigation} aria-label={tr("Sekce rozpisu sálů")}>
    <header className={['statistics-page-header', styles.iconCommandbar].join(' ')}>
      <div className={styles.inlineHeading}>{tr(heading)}</div>
    <div className={['astra-header-nav', styles.headerNav].join(' ')}>
    <div ref={menuRef} className={styles.iconGroups} role="group" aria-label={tr("Oblasti plánování")}>
        {tr(groups.map(group => { const Icon = GROUP_ICONS[group.id]; return <details key={group.id} className={styles.sectionMenu} name="operativity-sections"
          onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); close(event.target as HTMLElement, true); } }}>
          <summary className={styles.sectionTrigger} data-active={activeGroup?.id === group.id}>
            <span className={styles.sectionIcon}><Icon size={25} strokeWidth={1.65} aria-hidden="true" /></span>
            <span>{tr(group.label)}</span><ChevronDown size={13} className={styles.chevron} aria-hidden="true" />
          </summary>
          <div className={styles.sectionPanel}>
            <div className={styles.panelHeading}><span>{tr(group.label)}</span><span>{tr(group.items.length + Number(group.id === 'planning'))}{tr(" sekcí")}</span></div>
            <div className={styles.panelItems} role="group" aria-label={t("Podsekce: {0}", tr(group.label))}>
              {group.id === 'planning' && <button type="button" title={tr('Uložená přiřazení pro dashboard a statistiky')}
                onClick={event => { close(event.currentTarget); onOpenShared(); }}>
                <span className={styles.itemIcon}><CalendarDays size={20} strokeWidth={1.7} aria-hidden="true" /></span>
                <span>{tr('Společný rozpis sálů')}</span>
                <ArrowUpRight size={16} className={styles.itemArrow} aria-hidden="true" />
              </button>}
              {tr(group.items.map(item => { const ItemIcon = ICONS[item.icon]; const selected = currentView === item.id;
                return <button type="button" key={item.id} aria-current={selected ? 'page' : undefined}
                  onClick={event => { close(event.currentTarget, true); onNavigate(item.id); }}>
                  <span className={styles.itemIcon}><ItemIcon size={20} strokeWidth={1.7} aria-hidden="true" /></span>
                  <span>{tr(item.label)}</span>
                  {tr(Number.isFinite(counts[item.id]) && counts[item.id] > 0 && <span className={styles.badge} aria-label={t("Počet: {0}", tr(counts[item.id]))}>{tr(counts[item.id])}</span>)}
                  {tr(selected ? <Check size={16} className={styles.itemArrow} aria-hidden="true" /> : <ArrowUpRight size={16} className={styles.itemArrow} aria-hidden="true" />)}
                </button>;
              }))}
            </div>
          </div>
        </details>; }))}
        {tr(!groups.length && <span>{tr("Žádné dostupné sekce")}</span>)}
      </div>
      <div className={`${styles.headerUtilities} module-header-tools`}>{tr(utilities)}</div>
    </div>
      <LiveClock />
    </header>
    <div className={['statistics-tabs stats-commandbar', styles.commandRow].join(' ')}>
      <div className="stats-commandbar-filters">
        <div className="stats-day-title"><p>{tr("Rozpis sálů")} <span aria-hidden="true">/</span> <b>{tr(activeGroup?.label ?? 'Plánování')}</b></p><h2>{tr(currentItem?.label ?? activeGroup?.label ?? 'Rozpis sálů')}</h2></div>
      </div>
      {actions && <div className={['stats-commandbar-actions', styles.commandActions].join(' ')}>{tr(actions)}</div>}
    </div>
  </nav>;
}
