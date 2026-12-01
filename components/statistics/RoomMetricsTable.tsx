
// i18n-presentation-enabled
import { tr } from '../../lib/i18n/translate';
import { useAppLanguage } from '../../contexts/LanguageContext';
import React from 'react';
import { Activity, Check, Lock, Pause, Sparkles, TriangleAlert, Wrench } from 'lucide-react';
import { C } from './statistics-theme';
import type { RoomStateKind } from './StatisticsPrimitives';
import styles from './room-metrics-table.module.css';

const STATE_ICONS: Record<RoomStateKind, typeof Check> = {
  free: Check, busy: Activity, locked: Lock, paused: Pause, emergency: TriangleAlert, cleaning: Sparkles, maintenance: Wrench,
};

export interface RoomMetricsRow {
  id: string;
  name: string;
  statusKind: RoomStateKind;
  statusLabel: string;
  statusColor: string;
  flags: string[];
  flagsColor: string;
  utilization: number | null;
  utilizationColor: string;
  operations: number;
  workingHours: string;
  closed: boolean;
  pausedMinutes: number;
  activeMinutes: number;
  capacityMinutes: number | null;
  overtimeMinutes: number | null;
}

/** Presentation only: metrics are supplied by the existing operational-day calculations. */
export function RoomMetricsTable({ rows, title, onRoomSelect, selectedRoomId }: { rows: RoomMetricsRow[]; title?: string; onRoomSelect?: (id: string) => void; selectedRoomId?: string | null }) {
  useAppLanguage();
  return (
    <div className={styles.panel}>
      <div className={styles.scroll} role="region" aria-label={tr("Provozní metriky jednotlivých sálů")} tabIndex={0}
        onScroll={event => { event.currentTarget.toggleAttribute('data-scrolled', event.currentTarget.scrollLeft > 0); }}>
        <table className={styles.table}>
          <caption className={styles.caption}>{title && <h3>{tr(title)}</h3>}
            {tr("Časové metriky pro vybraný provozní den · stav sálu je aktuální.")}</caption>
          <thead>
            <tr>
              <th scope="col" className={styles.identity}>{tr("Operační sál")}</th>
              <th scope="col">{tr("Aktuální stav")}</th>
              <th scope="col">{tr("Využití kapacity")}</th>
              <th scope="col" className={styles.numeric}>{tr("Výkony")}</th>
              <th scope="col">{tr("Pracovní doba")}</th>
              <th scope="col" className={styles.numeric}>{tr("Pauza")}</th>
              <th scope="col" className={styles.numeric}>{tr("Aktivní / kapacita")}</th>
              <th scope="col" className={styles.numeric}>{tr("Přesah")}</th>
            </tr>
          </thead>
          <tbody>
            {tr(rows.map(row => {
              const StateIcon = STATE_ICONS[row.statusKind];
              return <tr key={row.id}>
                <th scope="row" className={styles.identity}>{onRoomSelect ? <button type="button" aria-pressed={selectedRoomId === row.id} onClick={() => onRoomSelect(row.id)} className="text-left underline decoration-white/20 underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-300">{row.name}</button> : tr(row.name)}</th>
                <td>
                  <span className={styles.status} style={{ color: row.statusColor }}>
                    <span className={styles.stateIcon} aria-hidden="true"><StateIcon size={14} strokeWidth={2.4} fill={row.statusKind === 'paused' ? 'currentColor' : 'none'} /></span>
                    <span className={styles.stateLabel}>{tr(row.statusLabel)}</span>
                  </span>
                  {tr(row.flags.length > 0 && (
                    <span className={styles.flags} style={{ color: row.flagsColor }}>{tr(row.flags.join(' · '))}</span>
                  ))}
                </td>
                <td>
                  {tr(row.utilization === null ? <span className={styles.empty}>—</span> : (
                    <span className={styles.utilization}>
                      <span className={styles.percent} style={{ color: row.utilizationColor }}>{tr(row.utilization)}<span className={styles.unit}> %</span></span>
                      <span className={styles.track} data-meter="" aria-hidden="true">
                        <span style={{ width: `${Math.max(0, Math.min(100, row.utilization))}%`, background: row.utilizationColor }} />
                      </span>
                    </span>
                  ))}
                </td>
                <td className={`${styles.numeric} ${styles.operations}`} style={{ color: row.operations > 0 ? C.accent : C.muted }}>{tr(row.operations)}</td>
                <td className={styles.hours} style={{ color: row.closed ? C.muted : C.text }}>{tr(row.workingHours)}</td>
                <td className={styles.numeric}>
                  {tr(row.pausedMinutes > 0 ? <span style={{ color: C.yellow }}>{tr(row.pausedMinutes)}<span className={styles.unit}>{tr(" min")}</span></span> : <span className={styles.empty}>—</span>)}
                </td>
                <td className={`${styles.numeric} ${styles.capacity}`}>
                  {tr(row.activeMinutes)}<span className={styles.unit}> / </span>{tr(row.capacityMinutes ?? '—')}<span className={styles.unit}>{tr(" min")}</span>
                </td>
                <td className={styles.numeric}>
                  {tr(row.overtimeMinutes !== null && row.overtimeMinutes > 0 ? (
                    <span className={styles.overtime} style={{ color: C.red }}>+{tr(row.overtimeMinutes)}<span className={styles.unit}>{tr(" min")}</span></span>
                  ) : <span className={styles.empty}>—</span>)}
                </td>
              </tr>;
            }))}
            {tr(rows.length === 0 && (
              <tr><td colSpan={8} className={styles.emptyState}>{tr("Žádné sály k zobrazení.")}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
