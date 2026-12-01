import React from 'react';
import { tr } from '../../lib/i18n/translate';
import { useAppLanguage } from '../../contexts/LanguageContext';
import { isShortEntry, operationPhaseTotals, type PhaseColumn } from '../../lib/statistics-room-operations';
import type { OrbitItem } from './AppCharts';
import tableStyles from './room-metrics-table.module.css';
import styles from './overview-room-operations.module.css';

/** Výkon sálu; `note` je jen tam, kde záznam není běžně ukončený. */
export interface RoomOperation extends OrbitItem {
  note?: string;
  running?: boolean;
  zeroPhases?: { name: string; startMs: number }[];
  missingStart?: boolean;
  /** Skutečná událost ukončení, bez prodloužení pro zobrazení. */
  recordedEndMs?: number;
}
export interface RoomOperations {
  id: string;
  name: string;
  /** „—“ u sálu bez určené pracovní doby. */
  utilization: string;
  percent: number;
  color: string;
  closed: boolean;
  operations: RoomOperation[];
}

const operationLength = (operation: RoomOperation) =>
  (operation.segments ?? []).reduce((sum, segment) => sum + segment.value, 0);

/** Chybné zadání (fáze kratší než 1 min) je v tabulce vždy „<1“, takže počet v pravém sloupci odpovídá buňkám. */
const minutes = (milliseconds: number) => isShortEntry(milliseconds) ? '<1' : Math.round(milliseconds / 60_000);

/** Posuzuje se zobrazená (zaokrouhlená) hodnota, aby červená vždy odpovídala číslu v buňce. */
const SHORT_MINUTES = 5;
const isShort = (milliseconds: number) => Math.round(milliseconds / 60_000) < SHORT_MINUTES;

/**
 * Sály a jejich výkony v daném dni v tabulce shodné s Časovými metrikami.
 * Každá fáze má vlastní sloupec s počtem minut a barvou statusu v hlavičce.
 */
export function OverviewRoomOperations({ title, rooms, columns, selectedId, onSelect, emptyText }: {
  title?: string;
  rooms: RoomOperations[];
  columns: PhaseColumn[];
  selectedId: string | null;
  onSelect: (roomId: string, operationId: string) => void;
  emptyText: string;
}) {
  useAppLanguage();
  return <div className={tableStyles.panel}>
    <div className={tableStyles.scroll} role="region" aria-label={tr('Výkony jednotlivých sálů')} tabIndex={0}
      onScroll={event => { event.currentTarget.toggleAttribute('data-scrolled', event.currentTarget.scrollLeft > 0); }}>
      <table className={`${tableStyles.table} ${styles.table}`} style={{ minWidth: 294 + (columns.length + 2) * 82 }}>
        <caption className={tableStyles.caption}>{title && <h3>{tr(title)}</h3>}{tr('Fáze výkonů v minutách · červeně méně než 5 min · „—“ fáze není zaznamenaná · výběrem zařadíte výkon do tiskového reportu.')}</caption>
        <thead><tr>
          <th scope="col" className={`${tableStyles.identity} ${styles.room}`}>{tr('Operační sál')}</th>
          <th scope="col" className={styles.share}>{tr('Využití')}</th>
          <th scope="col" className={styles.time}>{tr('Čas výkonu')}</th>
          {columns.map(column => <th key={column.key} scope="col" className={styles.phase}>
            <i aria-hidden="true" style={{ backgroundColor: column.color }} />{tr(column.label)}
          </th>)}
          <th scope="col" className={styles.total}>{tr('Celkem')}</th>
        </tr></thead>
        <tbody>
          {rooms.map((room, roomIndex) => {
            const rowSpan = Math.max(1, room.operations.length);
            const lastRoom = roomIndex === rooms.length - 1 ? ` ${styles.lastRoom}` : '';
            // Sál i jeho využití jsou sloučené přes všechny výkony sálu.
            const roomCells = <>
              <th scope="rowgroup" rowSpan={rowSpan} className={`${tableStyles.identity}${lastRoom}`}>{room.name}</th>
              <td rowSpan={rowSpan} className={`${styles.share}${lastRoom}${room.closed ? ` ${tableStyles.empty}` : ''}`}
                style={room.closed ? undefined : { color: room.color }}>{room.utilization}
                {!room.closed && <span className={styles.meter} data-meter="" aria-hidden="true">
                  <i style={{ width: `${Math.max(0, Math.min(100, room.percent))}%`, backgroundColor: room.color }} />
                </span>}</td>
            </>;
            if (room.operations.length === 0) return <tr key={room.id}>
              {roomCells}<td colSpan={columns.length + 2} className={tableStyles.empty}>{tr('Bez výkonu')}</td>
            </tr>;
            return room.operations.map((operation, index) => {
              const selected = selectedId === operation.id;
              const select = () => onSelect(room.id, operation.id);
              const totals = operationPhaseTotals(operation);
              return <tr key={operation.id} data-selected={selected || undefined}>
                {index === 0 && roomCells}
                <td className={styles.pick}>
                  <button type="button" className={styles.operation} aria-pressed={selected} onClick={select}>
                    {tr(operation.label)}{operation.note && <small>{tr(operation.note)}</small>}
                  </button>
                </td>
                {columns.map(column => {
                  const value = totals.get(column.key)?.ms;
                  return <td key={column.key} className={`${styles.value} ${styles.pick}${value !== undefined && isShort(value) ? ` ${styles.short}` : ''}`} onClick={select}>
                    {value === undefined ? <span className={tableStyles.empty}>—</span> : minutes(value)}
                  </td>;
                })}
                <td className={`${styles.value} ${styles.sum} ${styles.pick}${isShort(operationLength(operation)) ? ` ${styles.short}` : ''}`} onClick={select}>{minutes(operationLength(operation))}</td>
              </tr>;
            });
          })}
          {rooms.length === 0 && <tr><td colSpan={columns.length + 4} className={tableStyles.emptyState}>{tr(emptyText)}</td></tr>}
        </tbody>
      </table>
    </div>
  </div>;
}
