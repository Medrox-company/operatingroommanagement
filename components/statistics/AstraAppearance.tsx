'use client';
import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { tr } from '../../lib/i18n/translate';
import { useAppTheme } from '../../hooks/useAppTheme';
import { toggleAppTheme, type AppTheme } from '../../lib/app-theme';

export type AstraTone = AppTheme;

export function useAstraTone() {
  return { tone: useAppTheme(), switchTone: toggleAppTheme };
}

export function AstraToneSwitch({ tone, onSwitch }: { tone: AstraTone; onSwitch: () => void }) {
  return <div className="module-header-tools">
    <button type="button" className="module-header-tool" aria-label={tr(tone === 'dark' ? 'Přepnout na světlý vzhled' : 'Přepnout na tmavý vzhled')} title={tr('Změna vzhledu')} onClick={onSwitch}>
      {tone === 'dark' ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}<span className="module-header-label">{tr('Vzhled')}</span>
    </button>
  </div>;
}
