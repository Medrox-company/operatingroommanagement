'use client';

import useSWR from 'swr';
import { useCallback, useEffect, useRef } from 'react';
import { useHospitalRealtime } from '../contexts/RealtimeContext';
import { fetchStatusHistory, getDatabaseHospitalId } from '../lib/db';
import { useHospital } from '../contexts/HospitalContext';
import { aggregateRoomStatistics, type StatisticsPeriod } from './useStatisticsData';

/**
 * Srovnání období.
 *
 * Absolutní číslo za měsíc samo o sobě málo řekne — provozní data dávají smysl
 * až v trendu. Hook dopočítá stejně dlouhé okno bezprostředně před zvoleným
 * obdobím a totéž okno o rok dřív, takže jde odlišit skutečný posun od
 * sezónního výkyvu.
 *
 * Načítá se samostatně a líně: hlavní statistiky na něj nečekají a při chybě
 * se srovnání jen nezobrazí.
 */
const DAYS: Record<StatisticsPeriod, number> = {
  'den': 1,
  'týden': 7,
  'měsíc': 30,
  'rok': 365,
};

export interface PeriodSummary {
  operations: number;
  emergencies: number;
  averageOperationMinutes: number;
}

export interface StatisticsComparison {
  current: PeriodSummary;
  previous: PeriodSummary;
  lastYear: PeriodSummary | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function summarize(history: Awaited<ReturnType<typeof fetchStatusHistory>>): PeriodSummary {
  const rows = history ?? [];
  const stats = aggregateRoomStatistics(rows);
  return {
    operations: stats.totalOperations,
    emergencies: stats.emergencyCount,
    averageOperationMinutes: stats.averageOperationDuration,
  };
}

/** Rozdíl v procentech proti srovnávacímu období; null, když není s čím srovnávat. */
export function percentChange(current: number, baseline: number): number | null {
  if (!Number.isFinite(current) || !Number.isFinite(baseline) || baseline === 0) return null;
  return Math.round(((current - baseline) / baseline) * 100);
}

export function useStatisticsComparison(period: StatisticsPeriod) {
  const { activeHospitalId, tokenRevision } = useHospital();
  const currentScope = useRef('');
  currentScope.current = `${activeHospitalId}:${tokenRevision ?? 0}`;
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const summaryScope = useRef<string | null>(null);

  const { data, error, isLoading, mutate } = useSWR<StatisticsComparison>(
    activeHospitalId ? ['statistics-comparison', activeHospitalId, tokenRevision ?? 0, period] : null,
    async ([, hospitalId, accessRevision, requestedPeriod]: [string, string, number, StatisticsPeriod]) => {
      const scope = `${hospitalId}:${accessRevision}`;
      if (!hospitalId || getDatabaseHospitalId() !== hospitalId) throw new Error('Zdravotnické zařízení se změnilo.');
      const now = new Date();
      const days = DAYS[requestedPeriod];
      const currentFrom = new Date(now.getTime() - days * DAY_MS);
      const previousFrom = new Date(currentFrom.getTime() - days * DAY_MS);

      // Stejné okno loni — posun o kalendářní rok, ne o 365 dní, aby seděl
      // přestupný rok i posun pracovních dnů byl co nejmenší.
      const lastYearTo = new Date(now);
      lastYearTo.setFullYear(lastYearTo.getFullYear() - 1);
      const lastYearFrom = new Date(lastYearTo.getTime() - days * DAY_MS);

      // The server returns only nine aggregate numbers. Until the RPC has
      // been installed, 503/404 (or an unavailable endpoint in native builds)
      // retains the existing exact client calculation below.
      const params = new URLSearchParams({
        currentFrom: currentFrom.toISOString(), currentTo: now.toISOString(),
        previousFrom: previousFrom.toISOString(), previousTo: currentFrom.toISOString(),
        lastYearFrom: lastYearFrom.toISOString(), lastYearTo: lastYearTo.toISOString(),
      });
      let response: Response | null = null;
      try { response = await fetch(`/api/statistics/comparison?${params}`, { credentials: 'include', cache: 'no-store' }); }
      catch { /* Offline/older native builds keep the original query path. */ }
      if (response?.ok) {
        const payload = await response.json();
        const valid = (value: unknown) => value && typeof value === 'object'
          && ['operations', 'emergencies', 'averageOperationMinutes'].every(key => Number.isSafeInteger((value as Record<string, unknown>)[key]) && Number((value as Record<string, unknown>)[key]) >= 0);
        if (payload.hospitalId !== hospitalId || !valid(payload.comparison?.current) || !valid(payload.comparison?.previous)
          || payload.comparison.lastYear !== null && !valid(payload.comparison.lastYear)) throw new Error('Neplatný souhrn statistik.');
        if (currentScope.current !== scope) throw new Error('Zdravotnické zařízení nebo relace se změnily.');
        summaryScope.current = scope;
        return payload.comparison as StatisticsComparison;
      }
      if (response && response.status !== 503 && response.status !== 404) throw new Error('Souhrn statistik se nepodařilo načíst.');
      if (getDatabaseHospitalId() !== hospitalId || currentScope.current !== scope) throw new Error('Zdravotnické zařízení se změnilo.');

      summaryScope.current = null;
      const [current, previous, lastYear] = await Promise.all([
        fetchStatusHistory({ fromDate: currentFrom, toDate: now, all: true }),
        fetchStatusHistory({ fromDate: previousFrom, toDate: currentFrom, all: true }),
        fetchStatusHistory({ fromDate: lastYearFrom, toDate: lastYearTo, all: true }),
      ]);

      if (currentScope.current !== scope) throw new Error('Zdravotnické zařízení nebo relace se změnily.');
      if (current === null || previous === null || lastYear === null) throw new Error('Historii srovnání se nepodařilo načíst.');
      return {
        current: summarize(current),
        previous: summarize(previous),
        // Prázdná loňská historie není nula, ale „nemáme s čím srovnat".
        lastYear: lastYear && lastYear.length > 0 ? summarize(lastYear) : null,
      };
    },
    { revalidateOnFocus: false, dedupingInterval: 60_000 },
  );

  // Compact summary reads are cheap enough to reconcile every persisted event.
  // Coalesce a phase transition's event burst, never poll whole-year histories.
  const refreshSoon = useCallback(() => {
    // Older servers must not turn each event into three full history downloads.
    if (!activeHospitalId || summaryScope.current !== currentScope.current || refreshTimer.current !== null) return;
    refreshTimer.current = setTimeout(() => { refreshTimer.current = null; void mutate(); }, 150);
  }, [activeHospitalId, mutate]);
  useHospitalRealtime('room_status_history', payload => {
    const row = payload.new ?? payload.old;
    if (!row?.hospital_id || row.hospital_id === activeHospitalId) refreshSoon();
  }, refreshSoon);
  useEffect(() => () => {
    if (refreshTimer.current !== null) clearTimeout(refreshTimer.current);
    refreshTimer.current = null;
  }, [activeHospitalId, tokenRevision, period]);

  return { comparison: data ?? null, isLoading, error };
}
