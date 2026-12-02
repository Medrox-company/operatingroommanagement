import React from 'react';
import { tr } from '../../lib/i18n/translate';
import { useAppLanguage } from '../../contexts/LanguageContext';
import type { RoomOperation } from './OverviewRoomOperations';
import type { RoomMetricsRow } from './RoomMetricsTable';
import styles from './overview-room-cards.module.css';

/**
 * Karta každého sálu: totéž, co řádek Časových metrik, na jeden pohled.
 * Stav sálu je vždy aktuální, proto je na kartě jen u dnešního provozního dne.
 */
export function OverviewRoomCards({ rows, operationsByRoom, showStatus }: {
  rows: RoomMetricsRow[];
  operationsByRoom: Map<string, RoomOperation[]>;
  showStatus: boolean;
}) {
  useAppLanguage();
  return <section className={styles.cards} aria-label={tr('Sály ve vybraném dni')}>
    {rows.map(row => {
      const operations = (operationsByRoom.get(row.id) ?? []).map(operation => ({
        operation, length: (operation.segments ?? []).reduce((sum, segment) => sum + segment.value, 0),
      }));
      const peak = Math.max(1, ...operations.map(({ length }) => length));
      return <article key={row.id} className={styles.card}>
        <header><h3 title={row.name}>{row.name}</h3><p>{tr(row.workingHours)}</p></header>
        <div className={styles.numbers}>
          <p><b>{row.operations}</b>{tr('výkony')}</p>
          <p><b>{row.utilization === null ? '—' : <>{row.utilization} %</>}</b>{tr('využití')}</p>
          {/* Délky výkonů v pořadí, jak šly za sebou; poslední je zvýrazněný. */}
          {operations.length > 0 && <span className={styles.bars} aria-hidden="true">
            {operations.map(({ operation, length }, index) => <i key={operation.id} title={tr(operation.label)}
              data-last={index === operations.length - 1 || undefined} style={{ height: `${length / peak * 100}%` }} />)}
          </span>}
        </div>
        <footer>
          {showStatus
            ? <span className={styles.status} style={{ color: row.statusColor }}><i aria-hidden="true" /><b>{tr(row.statusLabel)}</b></span>
            : <span className={styles.plain}>{row.closed ? tr('Zavřeno') : tr('Otevřeno')}</span>}
          {row.overtimeMinutes !== null && row.overtimeMinutes > 0
            ? <span className={styles.overtime}>{tr('Přesah')} +{row.overtimeMinutes} min</span>
            : <span className={styles.plain}>{tr('Aktivní')} {row.activeMinutes} min</span>}
        </footer>
      </article>;
    })}
  </section>;
}
