
// i18n-presentation-enabled
import { tr } from '../../lib/i18n/translate';
import { useAppLanguage } from '../../contexts/LanguageContext';
import React from 'react';
import { C } from './statistics-theme';
import styles from './room-metrics-table.module.css';

export type OverviewWorkingHoursRow = {
  id: string;
  name: string;
  operations: number;
  utilization: number | null;
};

/** Presentation only: schedule, counts and utilization come from the existing Overview. */
export function OverviewWorkingHours({ rows }: { rows: OverviewWorkingHoursRow[] }) {
  useAppLanguage();
  return <div className={styles.panel}>
    <div className={styles.scroll}>
      <table className={`${styles.table} ${styles.summary}`}>
        <caption className={styles.caption}>{tr("Operace a využití sálů")}</caption>
        <thead><tr>
          <th scope="col" className={styles.identity}>{tr("Operační sál")}</th>
          <th scope="col" className={styles.numeric}>{tr("Operace")}</th>
          <th scope="col">{tr("Využití")}</th>
        </tr></thead>
        <tbody>
          {rows.map(row => {
            const color = row.utilization == null ? C.muted : row.utilization >= 80 ? C.green : row.utilization >= 50 ? C.yellow : C.orange;
            return <tr key={row.id}>
              <th scope="row" className={styles.identity}>{tr(row.name)}</th>
              <td className={styles.numeric} style={{ color: row.operations > 0 ? C.accent : C.muted }}>{row.operations}</td>
              <td><span className={styles.utilization}>
                <span className={styles.percent} style={{ color }}>{row.utilization == null ? '—' : `${row.utilization}%`}</span>
                {row.utilization != null && <span className={styles.track} aria-hidden="true">
                  <span style={{ width: `${Math.max(0, Math.min(100, row.utilization))}%`, background: color }} />
                </span>}
              </span></td>
            </tr>;
          })}
          {!rows.length && <tr><td colSpan={3} className={styles.emptyState}>{tr("Nejsou dostupné žádné operační sály.")}</td></tr>}
        </tbody>
      </table>
    </div>
  </div>;
}
