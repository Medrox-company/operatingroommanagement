'use client';
import React from 'react';
import { Check, Search, X, type LucideIcon, Settings as SettingsIcon } from 'lucide-react';
import * as Dialog from '@radix-ui/react-dialog';
import { tr } from '../../../lib/i18n/translate';
import { useAppLanguage } from '../../../contexts/LanguageContext';
import LiveClock from '../../LiveClock';
import ModulePageHeading from '../../ModulePageHeading';
import { AstraToneSwitch, useAstraTone } from '../../statistics/AstraAppearance';
import controls from '../../alerts/alerts-dashboard.module.css';
import overviewStyles from '../../statistics/overview-calendar.module.css';
import dialogStyles from '../../statistics/statistics-export-dialog.module.css';
import '../../statistics/statistics-toolbar.css';
import '../../statistics/statistics-astra.css';
import '../../statistics/statistics-astra-dark.css';
import '../../statistics/statistics-glass.css';
import styles from './settings-desktop.module.css';

export interface SettingsSection { id: string; label: string; icon: LucideIcon }

/** Hlavička Nastavení ve vzhledu Statistik: sekce nahoře a společný přepínač vzhledu. */
export function SettingsShell({ kicker, icon = SettingsIcon, title = 'NASTAVENÍ', mutedTitle = 'SYSTÉMU', sections, section, onSection, label, tools, className, children }: {
  kicker: string;
  /** Ikona a název modulu; výchozí je Nastavení systému. */
  icon?: LucideIcon;
  title?: string;
  mutedTitle?: string;
  sections: SettingsSection[];
  section: string;
  onSection: (id: string) => void;
  label: string;
  /** Další ovládání v hlavičce, před přepínačem vzhledu. */
  tools?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  useAppLanguage();
  const { tone, switchTone } = useAstraTone();
  const move = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = sections.length - 1;
    const next = event.key === 'ArrowLeft' ? (index || sections.length) - 1 : event.key === 'ArrowRight' ? (index + 1) % sections.length : event.key === 'Home' ? 0 : event.key === 'End' ? last : null;
    if (next === null) return;
    event.preventDefault();
    onSection(sections[next].id);
    event.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus();
  };
  return <div className={[controls.host, styles.shell, className].filter(Boolean).join(' ')}>
    <div className={['statistics-module statistics-desktop w-full', tone === 'dark' ? controls.dark : ''].join(' ')} data-stats-design="astra" data-astra-tone={tone}>
      <header className="statistics-page-header">
        <ModulePageHeading showClock={false} icon={icon} kicker={tr(kicker)} title={tr(title)} mutedTitle={mutedTitle ? tr(mutedTitle) : undefined} />
        <div className="astra-header-nav">
          {sections.length > 0 && <nav className="stats-section-nav" aria-label={tr(label)}>
            <div className="stats-section-tabs" role="tablist" aria-label={tr(label)}>
              {sections.map(({ id, label: name, icon: Icon }, index) => <button key={id} id={`settings-tab-${id}`} type="button" role="tab" aria-controls="settings-panel" aria-selected={id === section} tabIndex={id === section ? 0 : -1}
                onClick={() => onSection(id)} onKeyDown={event => move(event, index)}><Icon aria-hidden="true" strokeWidth={1.7} /><span>{tr(name)}</span></button>)}
            </div>
          </nav>}
          {tools}
          <AstraToneSwitch tone={tone} onSwitch={switchTone} />
        </div>
        <LiveClock />
      </header>
      {children}
    </div>
  </div>;
}

/** Lišta pod hlavičkou: nadpis, filtry s hledáním a vpravo akce. */
export function SettingsBar({ root = 'Nastavení', crumb, title, filters, actions }: { root?: string; crumb: string; title: string; filters?: React.ReactNode; actions?: React.ReactNode }) {
  return <div className="statistics-tabs stats-commandbar">
    <div className="stats-commandbar-filters">
      <div className="stats-day-title"><p>{tr(root)} <span aria-hidden="true">/</span> <b>{tr(crumb)}</b></p><h2>{tr(title)}</h2></div>
      {filters}
    </div>
    {actions && <div className={controls.save}>{actions}</div>}
  </div>;
}

export interface FilterOption<T extends string> { id: T; label: string; icon: LucideIcon; count?: number | null }
/** Přepínač filtru s počty jako ve Statistikách; počet „—“, dokud data nejsou načtená. */
export function FilterGroup<T extends string>({ label, options, value, onChange }: { label: string; options: FilterOption<T>[]; value: T; onChange: (value: T) => void }) {
  return <div role="group" aria-label={tr(label)}>
    {options.map(({ id, label: name, icon: Icon, count }) => <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}><Icon size={16} aria-hidden="true" />{tr(name)}{count !== undefined && <span aria-hidden="true">{count === null ? '—' : count}</span>}</button>)}
  </div>;
}

export function SearchField({ label, placeholder, value, onChange }: { label: string; placeholder: string; value: string; onChange: (value: string) => void }) {
  return <label className={[controls.search, styles.search].join(' ')}><Search size={15} aria-hidden="true" /><input type="search" aria-label={tr(label)} placeholder={tr(placeholder)} value={value} onChange={event => onChange(event.target.value)} /></label>;
}

/** Obsah sekce s kartami a tabulkou vlevo a souhrnem vpravo. */
export function SettingsBody({ section, label, sideLabel, side, children }: { section: string; label: string; sideLabel: string; side: React.ReactNode; children: React.ReactNode }) {
  return <div id="settings-panel" role="tabpanel" aria-labelledby={section ? `settings-tab-${section}` : undefined} tabIndex={0} className="stats-tab-panel min-w-0">
    <div className={overviewStyles.overview}>
      <div className={overviewStyles.dayLayout}>
        <section className={overviewStyles.dayPanel} aria-label={tr(label)}><div className={overviewStyles.tableCard}>{children}</div></section>
        <div className={overviewStyles.daySidebar} role="complementary" aria-label={tr(sideLabel)}>{side}</div>
      </div>
    </div>
  </div>;
}

/** Karta pravého sloupce. */
export function SideCard({ icon: Icon, title, text, children }: { icon: LucideIcon; title: string; text?: string; children?: React.ReactNode }) {
  return <section className={[controls.card, styles.side].join(' ')} aria-label={tr(title)}>
    <header><span className={controls.tile} aria-hidden="true"><Icon size={17} /></span><div><h3>{tr(title)}</h3>{text && <p>{tr(text)}</p>}</div></header>
    {children}
  </section>;
}

export interface SideNote { tone: 'good' | 'warn' | 'info'; title: string; text: React.ReactNode }
export function SideNotes({ title, items }: { title: string; items: SideNote[] }) {
  return <section className={overviewStyles.insights}>
    <h3>{tr(title)}</h3>
    <ul>{items.map(item => <li key={item.title} data-tone={item.tone}><div><strong>{tr(item.title)}</strong><p>{typeof item.text === 'string' ? tr(item.text) : item.text}</p></div></li>)}</ul>
  </section>;
}

export function Switch({ checked, label, disabled, onChange }: { checked: boolean; label: string; disabled?: boolean; onChange: () => void }) {
  return <label className={[controls.sound, styles.switch].join(' ')}><input type="checkbox" role="switch" aria-label={label} checked={checked} disabled={disabled} onChange={onChange} /><i aria-hidden="true" /></label>;
}

/** Zaškrtávací buňka matice; zásahovou plochou je celá buňka. */
export function CheckCell({ checked, label, disabled, onChange }: { checked: boolean; label: string; disabled?: boolean; onChange: () => void }) {
  return <td className={controls.cell}><label><input type="checkbox" aria-label={label} checked={checked} disabled={disabled} onChange={onChange} /><span aria-hidden="true"><Check size={14} strokeWidth={2.6} /></span></label></td>;
}

/** Okno sdílené se Statistikami. */
export function SettingsDialog({ crumb, title, busy, onClose, onSubmit, footer, children }: {
  crumb: string; title: string; busy?: boolean; onClose: () => void; onSubmit: () => void; footer: React.ReactNode; children: React.ReactNode;
}) {
  return <Dialog.Root open onOpenChange={open => { if (!open && !busy) onClose(); }}><Dialog.Portal>
    <Dialog.Overlay className={['timeline-popup-overlay', dialogStyles.overlay].join(' ')} />
    <Dialog.Content className={['timeline-popup-panel', 'statistics-module', dialogStyles.dialog, styles.dialog].join(' ')} aria-describedby={undefined}>
      <header className={['app-dialog-header', dialogStyles.head].join(' ')}>
        <div className={dialogStyles.heading}><p className={dialogStyles.crumb}>{tr('Nastavení')} <span aria-hidden="true">›</span> {tr(crumb)}</p><Dialog.Title className={dialogStyles.title}>{title}</Dialog.Title></div>
        <button type="button" className={['app-dialog-close', dialogStyles.close].join(' ')} disabled={busy} onClick={onClose} aria-label={tr('Zavřít')}><X size={18} aria-hidden="true" /></button>
      </header>
      <form className={styles.form} onSubmit={event => { event.preventDefault(); onSubmit(); }}>
        <div className={styles.content}>{children}</div>
        <footer className={['app-dialog-footer', dialogStyles.foot].join(' ')}>{footer}</footer>
      </form>
    </Dialog.Content>
  </Dialog.Portal></Dialog.Root>;
}
