
// i18n-presentation-enabled
import { tr } from '../lib/i18n/translate';
import { useAppLanguage } from '../contexts/LanguageContext';
import React from 'react';
import LiveClock from './LiveClock';
import './module-header-tools.css';
import type { LucideIcon } from 'lucide-react';

interface ModulePageHeadingProps {
  icon: LucideIcon;
  kicker: string;
  title: string;
  mutedTitle?: string;
  className?: string;
  titleClassName?: string;
  /** Volitelné ovládání zarovnané doprava v řádku nadpisu. */
  actions?: React.ReactNode;
  /** Prvek hned za textem nadpisu — např. otazník nápovědy. */
  titleAfter?: React.ReactNode;
  /** Disable only when the surrounding header already places the shared clock. */
  showClock?: boolean;
}

/** Jediný zdroj typografie pro desktopové hlavičky modulů. */
const ModulePageHeading: React.FC<ModulePageHeadingProps> = ({
  icon: Icon,
  kicker,
  title,
  mutedTitle,
  className = '',
  titleClassName = '',
  actions,
  titleAfter,
  showClock = true,
}) => { useAppLanguage(); return (
  <div className={`module-page-heading ${showClock ? 'module-page-heading--with-clock' : ''} ${actions ? 'module-page-heading--with-actions' : ''} ${className}`}>
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <div className="app-module-kicker-row">
          <Icon className="h-4 w-4 shrink-0 text-[#A8B3C8]" strokeWidth={1.5} aria-hidden />
          <p className="app-module-kicker">{tr(kicker)}</p>
        </div>
        {tr(titleAfter ? (
          <div className="flex items-center gap-3">
            <h1 className={`app-module-title self-start ${titleClassName}`}>
              {tr(title)}{tr(mutedTitle ? <> <span className="app-module-title-muted">{tr(mutedTitle)}</span></> : null)}
            </h1>
            {tr(titleAfter)}
          </div>
        ) : (
          <h1 className={`app-module-title ${titleClassName}`}>
            {tr(title)}{tr(mutedTitle ? <> <span className="app-module-title-muted">{tr(mutedTitle)}</span></> : null)}
          </h1>
        ))}
      </div>
      {tr(actions ? <div className="shrink-0 self-end pb-1">{tr(actions)}</div> : null)}
    </div>
    {tr(showClock && <LiveClock />)}
  </div>
); };

export default ModulePageHeading;
