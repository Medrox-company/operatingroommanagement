'use client';

import useSWR from 'swr';
import { useHospital } from '../contexts/HospitalContext';
import { fetchStatusHistory, fetchTimelineSchedules, type StatusHistoryRow, type TimelineScheduleRow } from '../lib/db';
import { shiftTimelineDay, type TimelineDayWindow } from '../lib/timeline-day';

export function useTimelineDayData(window: TimelineDayWindow | null, future: boolean) {
  const { activeHospitalId, tokenRevision, loading } = useHospital();
  const key = window && activeHospitalId && !loading ? ['timeline-day', activeHospitalId, tokenRevision, window.key, future] : null;
  const query = useSWR<{ events: StatusHistoryRow[]; schedules: TimelineScheduleRow[] }>(key, async () => {
    if (!window || !activeHospitalId) throw new Error('Chybí datum nebo zařízení');
    if (future) {
      const schedules = await fetchTimelineSchedules({ hospitalId: activeHospitalId,
        fromDate: shiftTimelineDay(window.key, -1), toDate: shiftTimelineDay(window.key, 1) });
      if (schedules === null) throw new Error('Plán pro vybraný den se nepodařilo načíst.');
      return { events: [], schedules };
    }
    const from = new Date(window.startMs); from.setDate(from.getDate() - 1);
    const events = await fetchStatusHistory({ fromDate: from, toDate: new Date(window.endMs - 1),
      eventTypes: ['operation_start', 'operation_end', 'operation_completed', 'step_change', 'pause', 'resume'], all: true });
    if (events === null) throw new Error('Záznamy pro vybraný den se nepodařilo načíst.');
    return { events, schedules: [] };
  }, { keepPreviousData: false, revalidateOnFocus: true, revalidateOnReconnect: true, dedupingInterval: 30_000, errorRetryCount: 2 });
  return { data: query.data, loading: Boolean(window) && (!key || query.isLoading), error: query.error as Error | undefined, refresh: query.mutate };
}
