import { getAppLanguage } from '../lib/i18n/language';

// i18n-presentation-enabled
import { tr } from '../lib/i18n/translate';
import { useAppLanguage } from '../contexts/LanguageContext';
import React, { memo, useMemo } from 'react';
import { SIDEBAR_ITEMS } from '../constants';
import { ArrowLeft, CircleDot, LogOut, Megaphone } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import './sidebar-project.css';

interface SidebarProps {
  currentView: string;
  onNavigate: (viewId: string) => void;
  onSendMessage?: () => void;
  onOpenPlanning?: () => void;
}

const Sidebar: React.FC<SidebarProps> = memo(({ currentView, onNavigate, onSendMessage, onOpenPlanning }) => {
  useAppLanguage();
  const { isAdmin, isSuperAdmin, logout, hasModuleAccess, hasSubmoduleAccess } = useAuth();

  // Superadministrátor řídí dostupnost všech modulů. Žádný provozní pohled
  // proto nesmí mít klientskou výjimku mimo centrální hasModuleAccess().
  const enabledItems = useMemo(() => SIDEBAR_ITEMS.filter(item => {
    return hasModuleAccess(item.id);
  }), [hasModuleAccess, getAppLanguage()]);

  return (
    <aside className="sidebar-project" aria-label={tr("Hlavní navigace aplikace")}>
      <nav className="sidebar-project__links" aria-label={tr("Moduly aplikace")}>
        {tr(enabledItems.map(item => {
          const isActive = currentView === item.id;
          return <React.Fragment key={item.id}>
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              aria-current={isActive ? 'page' : undefined}
              aria-label={tr(item.label)}
              className="sidebar-project__button"
            >
              <item.icon aria-hidden="true" className="sidebar-project__icon" strokeWidth={1.75} />

              <span className="sidebar-project__tooltip" aria-hidden="true">
                {tr(item.label)}
              </span>
            </button>
            {tr((item.id === 'timeline' || (!enabledItems.some(module => module.id === 'timeline') && item === enabledItems[0])) &&
              <div className="sidebar-project__planning-slot">
                <div id="operativity-sidebar-navigation" className="sidebar-project__module" />
                {tr(isSuperAdmin && hasModuleAccess('settings') && hasSubmoduleAccess('settings.schedule') && onOpenPlanning && <button type="button" className="sidebar-project__button sidebar-project__planning-shortcut" aria-label={tr("Navigace rozpisu")} onClick={onOpenPlanning}>
                  <CircleDot className="sidebar-project__icon" strokeWidth={1.75} aria-hidden="true" />
                  <span className="sidebar-project__tooltip" aria-hidden="true">{tr("Navigace rozpisu")}</span>
                </button>)}
              </div>)}
          </React.Fragment>;
        }))}
      </nav>

      {tr(currentView === 'settings' && hasModuleAccess('settings') && <button type="button" className="sidebar-project__return" aria-label={tr("Zpět do nastavení")} title={tr("Zpět do nastavení")} onClick={() => onNavigate('settings')}><ArrowLeft aria-hidden="true" /><span>{tr("Zpět do nastavení")}</span></button>)}

      <div className="sidebar-project__actions">
        {/* Zpráva na sál — pouze administrátor s povoleným modulem upozornění */}
        {tr(isAdmin && hasModuleAccess('alerts') && onSendMessage && (
          <button
            type="button"
            onClick={onSendMessage}
            aria-label={tr("Zpráva na sál")}
            className="sidebar-project__button"
          >
            <Megaphone aria-hidden="true" className="sidebar-project__icon" strokeWidth={1.75} />
            <span className="sidebar-project__tooltip" aria-hidden="true">
              {tr("Zpráva na sál")}</span>
          </button>
        ))}
        {/* Logout Button */}
        <button
          type="button"
          onClick={logout}
          aria-label={tr("Odhlásit")}
          className="sidebar-project__button sidebar-project__button--logout"
        >
          <LogOut aria-hidden="true" className="sidebar-project__icon" strokeWidth={1.75} />
          <span className="sidebar-project__tooltip" aria-hidden="true">
            {tr("Odhlásit")}</span>
        </button>
      </div>
    </aside>
  );
});

Sidebar.displayName = 'Sidebar';

export default Sidebar;
