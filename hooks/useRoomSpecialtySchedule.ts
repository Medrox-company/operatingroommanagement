'use client';

import { useCallback, useEffect, useRef } from 'react';
import useSWR from 'swr';
import { useHospital } from '../contexts/HospitalContext';
import { useHospitalRealtime } from '../contexts/RealtimeContext';
import { loadRoomSpecialtySchedule } from '../lib/operativity-planning-client';

const fetchSchedule = ([, , from, to]: readonly [string, string, string, string]) =>
  loadRoomSpecialtySchedule(from === to ? `date=${from}` : `from=${from}&to=${to}`);

export function useRoomSpecialtySchedule(from: string, to: string, enabled = true, refreshInterval = 0) {
  const { activeHospitalId, loading } = useHospital();
  const scopeReady = enabled && Boolean(activeHospitalId) && !loading;
  const key = scopeReady && activeHospitalId ? ['room-specialty-schedule', activeHospitalId, from, to] as const : null;
  const { data, error, mutate } = useSWR(key, fetchSchedule, { refreshInterval, keepPreviousData: false });
  const timer = useRef<number | undefined>(undefined);
  const refresh = useCallback(() => {
    if (!scopeReady || timer.current !== undefined) return;
    // One refresh for a batch save even when it emits many allocation events.
    timer.current = window.setTimeout(() => {
      timer.current = undefined;
      void mutate().catch(() => {});
    }, 250);
  }, [activeHospitalId, from, to, scopeReady, mutate]);

  useHospitalRealtime('room_specialty_allocations', payload => {
    const newDate = payload.new?.allocation_date;
    const oldDate = payload.old?.allocation_date;
    const inRange = (date: unknown) => typeof date === 'string' && date >= from && date <= to;
    if (inRange(newDate) || inRange(oldDate) || typeof oldDate !== 'string' && payload.eventType !== 'INSERT') refresh();
  }, refresh);
  useHospitalRealtime('departments', refresh, refresh);

  useEffect(() => {
    window.addEventListener('roomSpecialtyScheduleChanged', refresh);
    window.addEventListener('operatingSpecialtiesChanged', refresh);
    return () => {
      window.clearTimeout(timer.current);
      timer.current = undefined;
      window.removeEventListener('roomSpecialtyScheduleChanged', refresh);
      window.removeEventListener('operatingSpecialtiesChanged', refresh);
    };
  }, [refresh]);

  return { data, error, loading: enabled && !data && !error, refresh };
}
