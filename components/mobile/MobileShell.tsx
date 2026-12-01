'use client';
// i18n-presentation-enabled
import { t, tr } from '../../lib/i18n/translate';
import { useAppLanguage } from '../../contexts/LanguageContext';


import React, { useEffect, useId } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';
import './mobile-shell.css';
import './mobile-cliniq.css';

/* =============================================================================
   Mobile Shell — sdílené primitivy pro mobilní redesign modulů
   Používá se POUZE v `md:hidden` blocích. Desktop zůstává beze změny.
   Karty sdílejí geometrii 20/16px a nadpis 17px/600.
   Významové barvy patří do obsahu; neutrální povrch určuje mobilní téma.
   ========================================================================== */

/**
 * MobileScreen
 * Stránkový kontejner: padding, vertikální scroll, respektuje spodní MobileNav
 * a iOS safe-area. Hlavní App.tsx už má radial background, takže zde jen
 * layout a scrollování.
 */
export const MobileScreen: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = '',
}) => { useAppLanguage(); return (
  <div
    className={`mobile-ios-screen md:hidden h-full w-full overflow-y-auto hide-scrollbar ${className}`}
    style={{ paddingBottom: 'calc(6rem + env(safe-area-inset-bottom, 0px))' }}
  >
    <div
      className="flex flex-col gap-5 px-5"
      style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 18px)' }}
    >
      {tr(children)}
    </div>
  </div>
); };

/**
 * MobileHeader
 * Název obrazovky přímo v horním řádku, napravo volitelné akce.
 * Doplňující kontext zůstává pod názvem; nadpis se neopakuje.
 */
export const MobileHeader: React.FC<{
  /** Zpětná kompatibilita starších volání; mobilní hlavička kicker nezobrazuje. */
  kicker?: string;
  title: string;
  right?: React.ReactNode;
  description?: React.ReactNode;
  secondary?: React.ReactNode;
  embedded?: boolean;
  showDesignSelector?: boolean;
}> = ({ title, right, description, secondary, embedded = false }) => { useAppLanguage(); return (
  <header className={`mobile-ios-header ${embedded ? '' : 'mobile-module-header'}`}>
    <div className="mobile-heading-toolbar">
      <h1>{tr(title)}</h1>
      {tr(right && (
        <div className="mobile-heading-actions">
          {tr(right)}
        </div>
      ))}
    </div>
    {tr((description || secondary) && (
      <div className="mobile-heading-copy">
        {tr(description && <p className="mobile-heading-description">{tr(description)}</p>)}
        {tr(secondary)}
      </div>
    ))}
  </header>
); };

/** Retained for older imports; appearance selection is no longer exposed. */
export const MobileDesignSelector: React.FC = () => null;

export const MobileModuleHeader: React.FC<{
  /** Zpětná kompatibilita starších volání; mobilní hlavička kicker nezobrazuje. */
  kicker?: string;
  title: string;
  right?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}> = ({ kicker, title, right, children, className = '' }) => { useAppLanguage(); return (
  <section className={`timeline-mobile-hero mobile-module-hero ${className}`}>
    <MobileHeader embedded kicker={tr(kicker)} title={tr(title)} right={right} />
    {tr(children && <div className="mt-4">{tr(children)}</div>)}
  </section>
); };

export interface MobileHeaderMetric {
  label: string;
  value: React.ReactNode;
  suffix?: string;
  color: string;
  icon: React.ReactNode;
}

export const MobileHeaderMetrics: React.FC<{
  items: MobileHeaderMetric[];
}> = ({ items }) => { useAppLanguage(); return (
  <div className="grid grid-cols-2 gap-3">
    {tr(items.map(item => (
      <div
        key={item.label}
        className="m-unified-card mobile-header-metric min-w-0 p-4"
      >
        <div className="min-w-0">
          <p className="m-unified-card-title">
            {tr(item.label)}
          </p>
          <p className="mt-3 leading-none whitespace-nowrap">
            <span className="text-[22px] font-extrabold tabular-nums" style={{ color: item.color }}>{tr(item.value)}</span>
            {tr(item.suffix && <span className="ml-1.5 text-[12px] font-medium" style={{ color: 'var(--m-muted)' }}>{tr(item.suffix)}</span>)}
          </p>
        </div>
      </div>
    )))}
  </div>
); };

/**
 * MobileCard
 * Společná karta. Starší accent prop je kompatibilní, ale nemění její povrch.
 */
export const MobileCard: React.FC<{
  children: React.ReactNode;
  className?: string;
  accent?: string;
  onClick?: () => void;
  as?: 'div' | 'button';
}> = ({ children, className = '', onClick, as = 'div' }) => {
  useAppLanguage();
  const style: React.CSSProperties = {
    background: 'var(--m-card)',
    border: '1px solid var(--m-border)',
    boxShadow: 'var(--m-card-shadow)',
  };

  if (as === 'button' || onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`m-unified-card mobile-glass-card w-full text-left p-4 outline-none select-none active:scale-[0.99] transition-transform ${className}`}
        style={style}
      >
        {tr(children)}
      </button>
    );
  }
  return (
    <div className={`m-unified-card mobile-glass-card p-4 ${className}`} style={style}>
      {tr(children)}
    </div>
  );
};

/**
 * MobilePillTabs
 * Segmentovaný přepínač ve stylu iOS. Škáluje se počtem položek (1-n).
 */
export interface PillTab<T extends string> {
  id: T;
  label: string;
}

export function MobilePillTabs<T extends string>({
  tabs,
  value,
  onChange,
  className = '',
}: {
  tabs: PillTab<T>[];
  value: T;
  onChange: (v: T) => void;
  className?: string;
}) {
  useAppLanguage();
  const indicatorId = useId();
  const reduceMotion = useReducedMotion();
  return (
    <div
      role="group"
      className={`mobile-ios-segments grid rounded-2xl p-1 gap-1 ${className}`}
      style={{
        gridTemplateColumns: 'repeat(auto-fit, minmax(80px, 1fr))',
        background: 'var(--m-chip-track)',
      }}
    >
      {tr(tabs.map(tab => {
        const active = tab.id === value;
        return (
          <button
            key={tab.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(tab.id)}
            className="relative rounded-xl text-xs font-semibold py-2.5 px-1.5 transition-colors outline-none truncate"
            style={{ color: active ? 'var(--m-accent)' : 'var(--m-muted)' }}
          >
            {tr(active && (
              <motion.span
                layoutId={`mobile-pill-active-${indicatorId}`}
                className="absolute inset-0 rounded-xl"
                style={{
                  background: 'var(--m-card)',
                  boxShadow: '0 4px 12px rgba(23,43,99,0.10)',
                }}
                transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 36 }}
              />
            ))}
            <span className="relative truncate text-[11px]">{tr(tab.label)}</span>
          </button>
        );
      }))}
    </div>
  );
}

/**
 * MobileSectionLabel
 * Nenápadný „kapitálkový" label pro odstup sekcí.
 */
export const MobileSectionLabel: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = '',
}) => { useAppLanguage(); return (
  <p
    className={`text-[13px] font-bold px-1 ${className}`}
    style={{ color: 'var(--m-accent)' }}
  >
    {tr(children)}
  </p>
); };

/**
 * MobileSheet
 * Bottom sheet s backdropem. Slouží pro detail zaměstnance a další modály.
 * Při open=true uzamkne scroll pozadí.
 */
export const MobileSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
}> = ({ open, onClose, title, subtitle, children }) => {
  useAppLanguage();
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  return (
    <AnimatePresence>
      {tr(open && (
        <motion.div
          key="sheet-root"
          className="md:hidden fixed inset-0 z-[300] flex flex-col justify-end"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          <motion.div
            className="app-dialog-backdrop absolute inset-0"
            onClick={onClose}
          />
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 420, damping: 38 }}
            className="app-dialog-surface app-dialog-bottom-sheet relative w-full max-h-[90dvh] overflow-hidden flex flex-col"
          >
            {/* Drag handle */}
            <div className="pt-2.5 pb-1 flex items-center justify-center shrink-0">
              <div className="w-10 h-1 rounded-full" style={{ background: 'var(--m-border)' }} />
            </div>

            {/* Header */}
            {tr((title || subtitle) && (
              <div className="flex items-start justify-between gap-4 px-6 pt-3 pb-4 shrink-0">
                <div className="min-w-0">
                  {tr(subtitle && (
                    <p className="text-[11px] font-semibold leading-none" style={{ color: 'var(--m-muted)' }}>
                      {tr(subtitle)}
                    </p>
                  ))}
                  {tr(title && (
                    <h2 className="text-xl font-extrabold mt-1.5 leading-tight text-balance" style={{ color: 'var(--m-text)' }}>
                      {tr(title)}
                    </h2>
                  ))}
                </div>
                <button
                  onClick={onClose}
                  aria-label={tr("Zavřít")}
                  className="w-9 h-9 rounded-full flex items-center justify-center transition-colors shrink-0"
                  style={{ background: 'var(--m-card)', boxShadow: '0 4px 12px rgba(23,43,99,0.08)', color: 'var(--m-text)' }}
                >
                  <X className="w-4 h-4" strokeWidth={2.25} />
                </button>
              </div>
            ))}

            {/* Content */}
            <div
              className="overflow-y-auto px-6 pb-6 hide-scrollbar"
              style={{ paddingBottom: 'calc(1.5rem + env(safe-area-inset-bottom, 0px))' }}
            >
              {tr(children)}
            </div>
          </motion.div>
        </motion.div>
      ))}
    </AnimatePresence>
  );
};

/**
 * MobileSearchInput
 * Unifikovaný input pro vyhledávací pole v mobilních modulech.
 */
export const MobileSearchInput: React.FC<{
  value: string;
  onChange: (v: string) => void;
  label?: string;
  placeholder?: string;
  icon?: React.ReactNode;
}> = ({ value, onChange, label = 'Vyhledat', placeholder, icon }) => { useAppLanguage(); return (
  <div
    className="mobile-search-field flex min-h-[52px] items-center gap-3 rounded-2xl px-3 py-1"
    style={{
      background: 'var(--m-card)',
      border: '1px solid var(--m-border)',
      boxShadow: '0 4px 12px rgba(23,43,99,0.05)',
    }}
  >
    {tr(icon && <div className="shrink-0" style={{ color: 'var(--m-muted)' }} aria-hidden="true">{tr(icon)}</div>)}
    <input
      type="text"
      value={value}
      onChange={e => onChange(e.target.value)}
      aria-label={tr(label)}
      placeholder={tr(placeholder)}
      className="mobile-search-input min-h-11 min-w-0 flex-1 bg-transparent outline-none text-base placeholder:text-[var(--m-muted)]"
      style={{ color: 'var(--m-text)' }}
    />
    {tr(value && (
      <button
        type="button"
        onClick={() => onChange('')}
        aria-label={t("Smazat hledání: {0}", tr(value))}
        className="mobile-search-clear w-11 h-11 rounded-full flex items-center justify-center shrink-0"
        style={{ background: 'var(--m-bg)', color: 'var(--m-muted)' }}
      >
        <X className="w-4 h-4" strokeWidth={2.5} aria-hidden="true" />
      </button>
    ))}
  </div>
); };
