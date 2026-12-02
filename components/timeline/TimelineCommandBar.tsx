'use client';
// i18n-presentation-enabled
import { tr } from '../../lib/i18n/translate';
import { useAppLanguage } from '../../contexts/LanguageContext';


import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronDown, BarChart3, TrendingUp, SlidersHorizontal, Fingerprint, BellRing, Maximize2, Minimize2, CalendarDays, Zap, Sun, Moon } from 'lucide-react';
import { C } from './constants';

export interface TimelineCommandBarProps {
  showToolsMenu: boolean;
  setShowToolsMenu: React.Dispatch<React.SetStateAction<boolean>>;
  isFullscreen: boolean;
  toggleFullscreen: () => void;
  attentionCount: number;
  setShowHistory: React.Dispatch<React.SetStateAction<boolean>>;
  setShowAttention: React.Dispatch<React.SetStateAction<boolean>>;
  setShowSimulator: React.Dispatch<React.SetStateAction<boolean>>;
  setShowForecast: React.Dispatch<React.SetStateAction<boolean>>;
  setShowPhaseOptimizer: React.Dispatch<React.SetStateAction<boolean>>;
  setShowFingerprint: React.Dispatch<React.SetStateAction<boolean>>;
  setShowStats: React.Dispatch<React.SetStateAction<boolean>>;
  /** Vzhled časové osy; bez něj se přepínač nezobrazí. */
  tone?: 'dark' | 'light';
  onSwitchTone?: () => void;
}

/**
 * Ovládací lišta časové osy — historie, pozornost, nástroje a celá obrazovka.
 *
 * Vyjmuto z TimelineModule bez změny značkování. Vlastní obal s třídou
 * `timeline-commandbar` zůstává v modulu, aby se nezměnila struktura layoutu.
 */
export function TimelineCommandBar({
  showToolsMenu,
  setShowToolsMenu,
  isFullscreen,
  toggleFullscreen,
  attentionCount,
  setShowHistory,
  setShowAttention,
  setShowSimulator,
  setShowForecast,
  setShowPhaseOptimizer,
  setShowFingerprint,
  setShowStats,
  tone,
  onSwitchTone,
}: TimelineCommandBarProps) {
  useAppLanguage();
  return (
    <div className="flex items-center justify-start min-w-0 overflow-visible">
      <div className="hidden md:flex items-center min-w-0 max-w-full overflow-visible">
    {/* Nástroje živé časové osy */}
    <div
      className="timeline-toolbar-float hidden md:flex items-center h-12 shrink-0 rounded-lg px-1 xl:px-2 gap-0.5 xl:gap-1"
    >
      {/* Historie — listování po dnech a zpětné zobrazení časové osy */}
      <button
        onClick={() => setShowHistory(true)}
        aria-label={tr("Historie")}
        data-caption={tr("Historie")}
        data-tour="tl-history"
        title={tr("Historie — listování po dnech a zpětné zobrazení časové osy")}
        className="timeline-tool-button w-7 xl:w-8 h-8 rounded-xl flex items-center justify-center transition-colors hover:bg-white/5"
      >
        <CalendarDays className="w-4 h-4 text-white/60" />
      </button>

      {/* Triáž pozornosti — co vyžaduje pozornost teď */}
      <button
        onClick={() => setShowAttention(true)}
        aria-label={tr("Triáž pozornosti")}
        data-caption={tr("Pozornost")}
        data-tour="tl-attention"
        title={tr("Triáž pozornosti — vše, co teď vyžaduje pozornost na sálech")}
        className="timeline-tool-button relative w-7 xl:w-8 h-8 rounded-xl flex items-center justify-center transition-colors hover:bg-white/5"
      >
        <BellRing className="w-4 h-4 text-white/60" />
        {tr(attentionCount > 0 && (
          <span
            className="absolute -right-0.5 -top-0.5 min-w-3.5 h-3.5 px-0.5 rounded-full flex items-center justify-center text-[8px] font-bold tabular-nums"
            style={{ background: C.orange, color: '#201005', border: '1px solid rgba(4,11,18,0.9)' }}
          >
            {tr(Math.min(attentionCount, 9))}
          </span>
        ))}
      </button>

      {/* Pokročilé nástroje — soustředěné do jednoho přehledného menu */}
      <div className="relative">
        <button
          onClick={() => setShowToolsMenu((value) => !value)}
          aria-label={tr("Pokročilé nástroje")}
        data-caption={tr("Nástroje")}
          data-tour="tl-tools"
          aria-haspopup="menu"
          aria-expanded={showToolsMenu}
          className="timeline-tool-button h-8 w-8 xl:w-auto px-0 xl:px-2.5 rounded-xl flex items-center justify-center gap-0 xl:gap-1.5 text-xs font-semibold transition-colors hover:bg-white/5"
          style={showToolsMenu ? { background: `${C.cyan}1f`, color: C.cyan } : { color: 'rgba(255,255,255,0.65)' }}
        >
          <SlidersHorizontal className="w-4 h-4" />
          <span className="hidden 2xl:inline">{tr("Nástroje")}</span>
          <ChevronDown className={`hidden xl:block w-3.5 h-3.5 transition-transform ${showToolsMenu ? 'rotate-180' : ''}`} />
        </button>
        <AnimatePresence>
          {tr(showToolsMenu && (
            <>
              <button type="button" aria-label={tr("Zavřít nabídku nástrojů")} data-tour="tl-tools-dismiss" className="timeline-tools-overlay fixed inset-0 z-40 cursor-default" onClick={() => setShowToolsMenu(false)} />
              <motion.div
                initial={{ opacity: 0, y: -6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.98 }}
                transition={{ duration: 0.12 }}
                role="menu"
                className="timeline-popup-panel timeline-tools-glass absolute left-0 top-11 z-50"
                aria-label={tr("Nástroje časové osy")}
              >
                {tr([
                  { tour: 'simulator', label: 'Simulátor zpoždění', detail: 'Dopad skluzu na provoz', icon: SlidersHorizontal, color: C.orange, action: () => setShowSimulator(true) },
                  { tour: 'forecast', label: 'Prognóza kapacity', detail: 'Vytížení a úzká hrdla', icon: TrendingUp, color: C.blue, action: () => setShowForecast(true) },
                  { tour: 'optimizer', label: 'Optimalizace fází', detail: 'Doporučení ke zrychlení', icon: Zap, color: C.yellow, action: () => setShowPhaseOptimizer(true) },
                  { tour: 'fingerprint', label: 'Fázový otisk', detail: 'Porovnání profilů sálů', icon: Fingerprint, color: C.purple, action: () => setShowFingerprint(true) },
                  { tour: 'stats', label: 'Statistiky dne', detail: 'Výkon a rozpad času', icon: BarChart3, color: C.green, action: () => setShowStats(true) },
                ].map((tool) => {
                  const ToolIcon = tool.icon;
                  return (
                    <button
                      key={tool.label}
                      role="menuitem"
                      data-tour={`tl-tool-${tool.tour}`}
                      onClick={() => { tool.action(); setShowToolsMenu(false); }}
                      className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left hover:bg-white/[0.055] transition-colors"
                    >
                      <span
                        className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                        style={{ color: tool.color, background: `${tool.color}14`, border: `1px solid ${tool.color}25` }}
                      >
                        <ToolIcon className="w-4 h-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-xs font-semibold text-white/85">{tr(tool.label)}</span>
                        <span className="block text-[10px] text-white/35 mt-0.5">{tr(tool.detail)}</span>
                      </span>
                    </button>
                  );
                }))}
                <div className="xl:hidden h-px my-1.5 mx-2 bg-white/[0.07]" />
                <div className="xl:hidden px-3 pt-1.5 pb-1 text-[9px] font-semibold uppercase tracking-[0.18em] text-white/30">
                  {tr("Zobrazení na tabletu")}</div>
                <button
                  role="menuitem"
                  onClick={() => { toggleFullscreen(); setShowToolsMenu(false); }}
                  className="flex xl:hidden w-full items-center gap-3 px-3 py-2.5 rounded-xl text-left hover:bg-white/[0.055] transition-colors"
                >
                  <span className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 bg-white/[0.035] border border-white/[0.07]">
                    {tr(isFullscreen ? <Minimize2 className="w-4 h-4 text-white/60" /> : <Maximize2 className="w-4 h-4 text-white/60" />)}
                  </span>
                  <span className="text-xs font-semibold text-white/80">{tr(isFullscreen ? 'Ukončit celou obrazovku' : 'Celá obrazovka')}</span>
                </button>
              </motion.div>
            </>
          ))}
        </AnimatePresence>
      </div>

      {/* TV / fullscreen režim — nástěnná obrazovka */}
      <button
        onClick={toggleFullscreen}
        aria-label={tr(isFullscreen ? 'Ukončit režim celé obrazovky' : 'Režim celé obrazovky (TV)')}
        data-caption={tr("Obrazovka")}
        aria-pressed={isFullscreen}
        title={tr(isFullscreen ? 'Ukončit TV režim (F)' : 'TV režim — celá obrazovka (F)')}
        className="timeline-tool-button hidden xl:flex w-8 h-8 rounded-xl items-center justify-center transition-colors hover:bg-white/5"
        style={isFullscreen ? { background: `${C.cyan}1f`, color: C.cyan } : undefined}
      >
        {tr(isFullscreen
          ? <Minimize2 className="w-4 h-4" />
          : <Maximize2 className="w-4 h-4 text-white/60" />)}
      </button>

      {/* Světlý nebo tmavý vzhled časové osy */}
      {tone && onSwitchTone && <button
        type="button"
        onClick={onSwitchTone}
        aria-label={tr(tone === 'dark' ? 'Přepnout na světlý vzhled' : 'Přepnout na tmavý vzhled')}
        data-caption={tr("Vzhled")}
        title={tr("Změna vzhledu")}
        className="timeline-tool-button timeline-tone-button w-8 h-8 rounded-xl flex items-center justify-center transition-colors hover:bg-white/5"
      >
        {tone === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
      </button>}

      <div className="hidden xl:block w-px h-6 bg-white/10 mx-0.5" />

    </div>
      </div>
    </div>
  );
}
