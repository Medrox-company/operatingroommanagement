'use client';
import { getAppLanguage } from '../lib/i18n/language';
// i18n-presentation-enabled
import { tr } from '../lib/i18n/translate';
import { useAppLanguage } from '../contexts/LanguageContext';


import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, ChevronRight, ClipboardList, DoorOpen, LogOut, MoreHorizontal, X } from 'lucide-react';
import { SIDEBAR_ITEMS } from '../constants';
import { useAuth } from '../contexts/AuthContext';
import { Drawer } from './ui/Drawer';
import './mobile/mobile-navigation.css';
import './mobile/mobile-orbit-navigation.css';
import './mobile/mobile-orbit-more.css';

interface MobileNavProps {
  currentView: string;
  onNavigate: (viewId: string) => void;
  roomDetail?: boolean;
}

const ROOM_DETAIL_IDS = ['dashboard', 'acute-requests', 'timeline'];
const ROOM_DETAIL_LABELS: Record<string, string> = { dashboard: 'Sály', 'acute-requests': 'Požadavky', timeline: 'Plán' };
const ROOM_DETAIL_ICONS = { dashboard: DoorOpen, 'acute-requests': ClipboardList, timeline: CalendarDays };

const MobileNav: React.FC<MobileNavProps> = memo(({ currentView, onNavigate, roomDetail = false }) => {
  useAppLanguage();
  const { isSuperAdmin, hasModuleAccess, logout } = useAuth();
  const [moreOpen, setMoreOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const moreRef = useRef<HTMLButtonElement>(null);
  const enabledItems = useMemo(() => SIDEBAR_ITEMS.filter(item => hasModuleAccess(item.id)), [hasModuleAccess, getAppLanguage()]);
  // Every module in the new mobile design shares the overview's dock. Every destination
  // still comes from the authenticated, permission-filtered module inventory.
  const primaryItems = ROOM_DETAIL_IDS.flatMap(id => enabledItems.filter(item => item.id === id));
  const moreItems = enabledItems.filter(item => !ROOM_DETAIL_IDS.includes(item.id));
  const moreActive = moreItems.some(item => item.id === currentView);
  const closeMore = useCallback(() => { setMoreOpen(false); moreRef.current?.focus(); }, []);
  useEffect(() => {
    if (!moreOpen) return;
    const onNativeBack = (event: Event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      closeMore();
    };
    window.addEventListener('nativeBackButton', onNativeBack, { capture: true });
    return () => window.removeEventListener('nativeBackButton', onNativeBack, { capture: true });
  }, [moreOpen, closeMore]);

  return (
    <>
      <div className="mobile-dock-frost md:hidden" aria-hidden="true" />
      <nav className="mobile-reference-nav mobile-orbit-nav md:hidden" aria-label={tr("Hlavní navigace")}>
        {tr(primaryItems.map(item => {
          const Icon = ROOM_DETAIL_ICONS[item.id as keyof typeof ROOM_DETAIL_ICONS];
          const active = roomDetail ? item.id === 'dashboard' : currentView === item.id;
          return <button key={item.id} type="button" onClick={() => onNavigate(item.id)} aria-label={tr(item.label)} aria-current={active ? 'page' : undefined}>
            <span className="mobile-nav-icon"><Icon size={22} strokeWidth={active ? 1.9 : 1.65} aria-hidden /></span>
            <span>{tr(ROOM_DETAIL_LABELS[item.id] || item.label)}</span>
          </button>;
        }))}
        <button ref={moreRef} type="button" onClick={() => setMoreOpen(true)} aria-label={tr("Více možností")} aria-expanded={moreOpen} aria-haspopup="dialog" data-active={moreActive || undefined}>
          <span className="mobile-nav-icon"><MoreHorizontal size={22} strokeWidth={1.8} aria-hidden /></span><span>{tr("Více")}</span>
        </button>
      </nav>
      <Drawer open={moreOpen} onOpenChange={open => open ? setMoreOpen(true) : closeMore()} title={tr("Další možnosti")} className="mobile-nav-more-sheet">
        <button type="button" className="mobile-more-close" onClick={closeMore} aria-label={tr("Zavřít nabídku")}><X size={18} strokeWidth={2} aria-hidden /></button>
        <div className="mobile-more-links">
          {tr(moreItems.length > 0 && <div className="mobile-more-group" role="group" aria-label={tr("Další moduly")}>
            {tr(moreItems.map(item => <button key={item.id} type="button" onClick={() => { closeMore(); onNavigate(item.id); }} aria-current={currentView === item.id ? 'page' : undefined}>
              <item.icon className="mobile-more-icon" size={21} strokeWidth={1.7} aria-hidden /><span>{tr(item.label)}</span><ChevronRight className="mobile-more-chevron" size={16} strokeWidth={1.8} aria-hidden />
            </button>))}
          </div>)}
          <button className="mobile-more-logout" type="button" disabled={loggingOut} onClick={async () => {
            setLoggingOut(true); setLogoutError('');
            try { await logout(); closeMore(); }
            catch { setLogoutError('Odhlášení se nezdařilo. Zkuste to znovu.'); }
            finally { setLoggingOut(false); }
          }}><LogOut className="mobile-more-icon" size={21} strokeWidth={1.7} aria-hidden /><span>{tr(loggingOut ? 'Odhlašuji…' : 'Odhlásit se')}</span></button>
          {tr(logoutError && <p role="alert">{tr(logoutError)}</p>)}
        </div>
      </Drawer>
    </>
  );
});

export default MobileNav;
