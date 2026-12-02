import React from 'react';
import { tr } from '../../lib/i18n/translate';
import { getAppLocale } from '../../lib/i18n/language';
import { useAppLanguage } from '../../contexts/LanguageContext';
import type { DayPhaseShare } from '../../lib/statistics-day-phases';
import tableStyles from './room-metrics-table.module.css';
import styles from './overview-phase-table.module.css';

/** Naměřená fáze kratší než minuta není nula ani celá minuta. */
const minutes = (milliseconds: number) => milliseconds > 0 && milliseconds < 60_000
  ? '<1' : Math.round(milliseconds / 60_000).toLocaleString(getAppLocale());

/** Souhrn dne po fázích v tabulce shodné se Sály a Časovými metrikami. */
export function OverviewPhaseTable({ title, phases, totalMilliseconds, pause, note, emptyText }: {
  title?: string;
  phases: DayPhaseShare[];
  totalMilliseconds: number;
  /** Pauza má řádek vždy; bez zaznamenané pauzy je v něm pomlčka. */
  pause: { label: string; color: string };
  note: string;
  emptyText: string;
}) {
  useAppLanguage();
  const unit = <span className={tableStyles.unit}>{tr(' min')}</span>;
  const percent = <span className={tableStyles.unit}> %</span>;
  const empty = <span className={tableStyles.empty}>—</span>;
  const recordedPause = phases.find(phase => phase.label === pause.label);
  const rows: { label: string; color: string; milliseconds?: number; percent?: number }[] = phases.length === 0 ? []
    : [...phases.filter(phase => phase !== recordedPause), recordedPause ?? pause];
  return <div className={tableStyles.panel}>
    <div className={tableStyles.scroll} role="region" aria-label={tr('Fáze operačního cyklu')} tabIndex={0}>
      <table className={`${tableStyles.table} ${styles.table}`}>
        {(title || phases.length > 0) && <caption className={tableStyles.caption}>{title && <h3>{tr(title)}</h3>}{phases.length > 0 && tr(note)}</caption>}
        <thead><tr>
          <th scope="col">{tr('Fáze')}</th>
          <th scope="col" className={tableStyles.numeric}>{tr('Celkem')}</th>
          <th scope="col" className={tableStyles.numeric}>{tr('Podíl')}</th>
        </tr></thead>
        <tbody>
          {rows.map(phase => <tr key={phase.label}>
            <th scope="row"><span className={styles.phase}>
              <i aria-hidden="true" style={{ backgroundColor: phase.color }} />{tr(phase.label)}
            </span></th>
            <td className={tableStyles.numeric}>{phase.milliseconds === undefined ? empty : <>{minutes(phase.milliseconds)}{unit}</>}</td>
            <td className={tableStyles.numeric}>{phase.percent === undefined ? empty : <>{phase.percent}{percent}</>}</td>
          </tr>)}
          {phases.length > 0 && <tr className={styles.sum}>
            <th scope="row">{tr('Celkem')}</th>
            <td className={tableStyles.numeric}>{minutes(totalMilliseconds)}{unit}</td>
            <td className={tableStyles.numeric}>100{percent}</td>
          </tr>}
          {phases.length === 0 && <tr><td colSpan={3} className={tableStyles.emptyState}>{tr(emptyText)}</td></tr>}
        </tbody>
      </table>
    </div>
  </div>;
}
