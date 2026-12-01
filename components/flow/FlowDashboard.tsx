'use client';
import { useMemo } from 'react';
import { Activity, Workflow } from 'lucide-react';
import { t } from '../../lib/i18n/translate';
import { useAppLanguage } from '../../contexts/LanguageContext';
import type { TimelinePauseEvent } from '../../lib/timeline-pauses';
import type { OperatingRoom } from '../../types';
import { SettingsShell } from '../settings/desktop/SettingsShell';
import FlowLiveView, { type FlowLiveRoom } from './FlowLiveView';

export interface FlowStatus { id?: string; name?: string; title?: string; color?: string; accent_color?: string; default_duration_minutes?: number }

const clampIndex = (index: number, count: number) => Math.min(Math.max(0, index || 0), Math.max(0, count - 1));
const phaseColor = (status?: FlowStatus) => status?.accent_color || status?.color || '#6B7280';
const phaseName = (status: FlowStatus | undefined, index: number) => status?.name || status?.title || t('Fáze {0}', index + 1);
const minutesOf = (ms: number) => Math.max(0, Math.floor(ms / 60000));
const phaseStart = (room: OperatingRoom, index: number): number | null => {
  const latest = room.statusHistory?.at(-1);
  const candidates = [room.phaseStartedAt, latest?.stepIndex === index ? latest.startedAt : null];
  for (const candidate of candidates) {
    const time = candidate ? Date.parse(candidate) : NaN;
    if (Number.isFinite(time)) return time;
  }
  return null;
};

export function FlowDashboard({ rooms, statuses, loading, now, eventsByRoom, historyReady }: {
  rooms: OperatingRoom[];
  statuses: FlowStatus[];
  loading: boolean;
  now: number;
  eventsByRoom: ReadonlyMap<string, readonly TimelinePauseEvent[]>;
  historyReady: boolean;
}) {
  useAppLanguage();
  const todayKey = (() => { const d = new Date(now); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
  const count = statuses.length;

  const rows = useMemo<FlowLiveRoom[]>(() => [...rooms].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)).map(room => {
    const index = clampIndex(room.currentStepIndex, count);
    const start = phaseStart(room, index);
    const elapsed = start === null ? null : minutesOf(now - start);
    const raw = statuses[index]?.default_duration_minutes;
    const planned = typeof raw === 'number' && raw > 0 ? raw : null;
    const running = !room.isLocked && (room.currentStepIndex ?? 0) !== 0;
    return { room, index, running, start, elapsed, planned, overrun: running && elapsed !== null && planned !== null && elapsed > planned ? elapsed - planned : null };
  }), [rooms, statuses, count, now]);

  const livePhases = statuses.map((status, index) => ({
    id: status.id ?? String(index),
    name: phaseName(status, index),
    color: phaseColor(status),
  }));

  return <SettingsShell className="flow-dashboard" kicker="ŽIVÝ OPERAČNÍ PROGRAM" icon={Activity} title="TOK" mutedTitle="PACIENTA"
    label="Zobrazení toku pacienta" section="map" onSection={() => undefined}
    sections={[{ id: 'map', label: 'Přehled', icon: Workflow }]}>
    <div id="settings-panel" role="tabpanel" aria-labelledby="settings-tab-map" className="flow-live-panel">
      <FlowLiveView rows={rows} phases={livePhases} loading={loading} now={now} todayKey={todayKey}
        eventsByRoom={eventsByRoom} historyReady={historyReady} />
    </div>
  </SettingsShell>;
}
