'use client';
import { useEffect, useState } from 'react';
import type { TimelineVisibleRange } from '../lib/timeline-visible-range';

/** Expand immediately, shrink only after 30 seconds of stable bounds; freeze details. */
export function useTimelineVisibleRange(target: TimelineVisibleRange, scope: string, frozen: boolean) {
  const [settled, setSettled] = useState({ ...target, scope });
  const sameScope = settled.scope === scope;
  const startMs = !sameScope ? target.startMs : frozen ? settled.startMs : Math.min(settled.startMs, target.startMs);
  const endMs = !sameScope ? target.endMs : frozen ? settled.endMs : Math.max(settled.endMs, target.endMs);
  useEffect(() => {
    if (!sameScope || startMs !== settled.startMs || endMs !== settled.endMs) {
      setSettled({ startMs, endMs, scope });
      return;
    }
    if (frozen || (target.startMs === settled.startMs && target.endMs === settled.endMs)) return;
    const timer = setTimeout(() => setSettled({ ...target, scope }), 30_000);
    return () => clearTimeout(timer);
  }, [scope, sameScope, startMs, endMs, frozen, target.startMs, target.endMs, settled.startMs, settled.endMs]);
  return { startMs, endMs };
}
