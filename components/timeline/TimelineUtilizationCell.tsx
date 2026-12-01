
// i18n-presentation-enabled
import { t, tr } from '../../lib/i18n/translate';
import { useAppLanguage } from '../../contexts/LanguageContext';
import React from 'react';
import type { RoomDailyMetrics } from '../../lib/room-daily-metrics';

interface Props {
  roomName: string;
  dailyMetrics?: RoomDailyMetrics;
  onOpen?: () => void;
  future?: boolean;
}

/** A separate statistics target; it must never trigger the clinical row action. */
export function TimelineUtilizationCell({ roomName, dailyMetrics, onOpen, future }: Props) {
  useAppLanguage();
  const pct = future ? null : dailyMetrics?.efficiency ?? null;
  const efficiencyBand = pct === null ? undefined : pct >= 80 ? 'high' : pct >= 65 ? 'medium' : 'low';
  const idle = future ? null : dailyMetrics?.idleMinutes ?? null;
  const explanation = future ? 'Efektivita bude dostupná po zahájení provozu.'
    : `Efektivita: podíl cyklů v uplynulé pracovní době. ${dailyMetrics?.shift ?? 'Čeká na úplné záznamy cyklů'}`;
  const idleExplanation = future ? 'Prostoje budou dostupné po zahájení provozu.'
    : `Prostoje: minuty uplynulé pracovní doby bez aktivního statusu. ${dailyMetrics?.shift ?? 'Čeká na úplné záznamy cyklů'}`;
  const open = (event: React.MouseEvent<HTMLButtonElement>) => { event.stopPropagation(); onOpen?.(); };
  const stopKey = (event: React.KeyboardEvent<HTMLButtonElement>) => event.stopPropagation();
  const detailLabel = onOpen ? ' · otevřít denní přehled' : '';
  return <div className="timeline-utilization-rail" role="group" aria-label={t("{0} · pracovní doba", roomName)}>
    <button type="button" className="timeline-utilization-cell" disabled={!onOpen}
      data-efficiency-band={efficiencyBand}
      aria-label={t("{0} · efektivita {1}{2}", roomName, tr(pct === null ? 'nedostupná' : `${pct} %`), tr(detailLabel))}
      title={tr(explanation)} onClick={open} onKeyDown={stopKey}>
      <span className="timeline-utilization-value" aria-hidden="true">{tr(pct ?? '—')}</span>
    </button>
    <button type="button" className="timeline-utilization-cell timeline-utilization-cell--idle" disabled={!onOpen}
      aria-label={t("{0} · prostoje {1}{2}", roomName, tr(idle === null ? 'nedostupné' : `${idle} minut`), tr(detailLabel))}
      title={tr(idleExplanation)} onClick={open} onKeyDown={stopKey}>
      <span className="timeline-utilization-value" aria-hidden="true">{tr(idle ?? '—')}</span>
    </button>
  </div>;
}
