import type { OperatingRoom } from '../types';
import { mobilePhaseBreakdown, type PhaseTimeRow } from './mobile-phase-breakdown';
import type { MobileTimelineStatus } from './mobile-timeline';

interface RoomDayCycle {
  start: number;
  end: number;
  durationToday: number;
  phases: PhaseTimeRow[];
  ongoing: boolean;
}

/** Keep exact cycle boundaries, while counting only the portion inside this calendar day. */
export function roomDayCycles(room: OperatingRoom, statuses: MobileTimelineStatus[], midnight: number, now: number) {
  const cycles = new Map<string, RoomDayCycle>();
  function add(start: number, end: number, history: OperatingRoom['statusHistory'], ongoing: boolean) {
    if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end || end <= midnight || end > now) return;
    const from = Math.max(start, midnight);
    const pauseStart = ongoing && room.isPaused ? Date.parse(room.pausedAt ?? '') : NaN;
    const phaseEnd = Number.isFinite(pauseStart) ? Math.min(end, pauseStart) : end;
    const phases = mobilePhaseBreakdown(history, statuses, from, phaseEnd, ongoing && !room.isPaused);
    const key = `${start}/${end}/${ongoing}`;
    if ((cycles.get(key)?.phases.length ?? -1) >= phases.length) return;
    cycles.set(key, { start, end, durationToday: end - from, phases, ongoing });
  }

  for (const cycle of room.completedOperations ?? []) {
    add(Date.parse(cycle.startedAt), Date.parse(cycle.endedAt), cycle.statusHistory, false);
  }
  if (room.currentStepIndex > 0 && room.operationStartedAt) {
    add(Date.parse(room.operationStartedAt), now, room.statusHistory, true);
  }

  return [...cycles.values()].sort((a, b) => Number(b.ongoing) - Number(a.ongoing) || b.start - a.start);
}
