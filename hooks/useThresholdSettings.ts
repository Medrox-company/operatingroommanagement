'use client';

import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_THRESHOLDS, type OperationalThresholds } from './useOperationalThresholds';
import { useHospital } from '../contexts/HospitalContext';

export type ThresholdSaveState = 'idle' | 'saving' | 'saved' | 'error';

/** Provozní prahy a k čemu slouží; pořadí platí v mobilu i na počítači. */
export const THRESHOLD_FIELDS: Array<{ key: keyof OperationalThresholds; label: string; hint: string }> = [
  {
    key: 'shortPhaseMinutes',
    label: 'Podezřele krátká fáze',
    hint: 'Kratší fáze vyvolá při potvrzení přechodu dotaz, jestli jde opravdu pokračovat.',
  },
  {
    key: 'cleaningWarningMinutes',
    label: 'Přesah úklidu sálu',
    hint: 'Po této době se v detailu sálu objeví upozornění a úklid se automaticky ukončí, jako by ho personál odklikl.',
  },
  {
    key: 'rapidSurgeryMinutes',
    label: 'Podezřele rychlý výkon',
    hint: 'Přechod z příjezdu na sál do chirurgického výkonu kratší než tato doba vyvolá varování.',
  },
  {
    key: 'firstCaseGraceMinutes',
    label: 'Tolerance prvního startu',
    hint: 'O kolik smí první výkon dne nabrat zpoždění, aby se ve statistikách počítal jako včasný.',
  },
];

/** Načtení a uložení provozních prahů nemocnice. Dokud se nenačtou, uložit nejdou. */
export function useThresholdSettings() {
  const { activeHospitalId } = useHospital();
  /** Hodnoty platné v databázi (nebo výchozí, dokud v ní nejsou sloupce). */
  const [saved, setSaved] = useState<OperationalThresholds>(DEFAULT_THRESHOLDS);
  const [loading, setLoading] = useState(true);
  const [loadSucceeded, setLoadSucceeded] = useState(false);
  const [configured, setConfigured] = useState(true);
  const [state, setState] = useState<ThresholdSaveState>('idle');
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadSucceeded(false);
    setMessage(null);
    setState('idle');
    (async () => {
      try {
        const response = await fetch('/api/operational-thresholds', { credentials: 'include', cache: 'no-store' });
        const json = await response.json();
        if (cancelled) return;
        if (!response.ok) {
          setMessage(json?.error || 'Prahy se nepodařilo načíst. Zkuste nastavení otevřít znovu.');
          return;
        }
        if (json?.thresholds) setSaved(json.thresholds);
        setConfigured(Boolean(json?.configured));
        setLoadSucceeded(true);
      } catch {
        if (!cancelled) setMessage('Prahy se nepodařilo načíst — zkontrolujte spojení.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [activeHospitalId]);

  const save = useCallback(async (values: OperationalThresholds) => {
    setState('saving');
    setMessage(null);
    try {
      const response = await fetch('/api/operational-thresholds', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        setState('error');
        setMessage(json?.error || 'Uložení se nezdařilo.');
        return;
      }
      setConfigured(true);
      setSaved(values);
      setState('saved');
      window.setTimeout(() => setState('idle'), 2500);
    } catch {
      setState('error');
      setMessage('Uložení se nezdařilo — zkontrolujte spojení.');
    }
  }, []);

  return { saved, loading, loadSucceeded, configured, state, message, save };
}
