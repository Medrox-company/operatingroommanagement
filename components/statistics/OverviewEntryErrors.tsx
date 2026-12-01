import React from 'react';
import { t, tr } from '../../lib/i18n/translate';
import { useAppLanguage } from '../../contexts/LanguageContext';
import type { PhaseColumn } from '../../lib/statistics-room-operations';
import { ENTRY_ERROR_REASONS, entryErrorClock, type EntryError, type RoomEntryErrors } from '../../lib/statistics-entry-errors';
import type { RoomOperation } from './OverviewRoomOperations';
import tableStyles from './room-metrics-table.module.css';
import styles from './overview-entry-errors.module.css';

/** Chybná zadání vybraného dne: kolikrát na kterém sále a fázi, pod tím každé zadání jednotlivě. */
export function OverviewEntryErrors({ rooms, columns, selectedId, onSelect }: {
  rooms: RoomEntryErrors<RoomOperation>[];
  columns: PhaseColumn[];
  selectedId: string | null;
  onSelect: (roomId: string, operationId: string) => void;
}) {
  useAppLanguage();
  const faultyRooms = rooms.filter(room => room.faulty.length > 0);
  const cycles = rooms.reduce((sum, room) => sum + room.cycles, 0);
  const sum = (value: (room: RoomEntryErrors<RoomOperation>) => number) => rooms.reduce((total, room) => total + value(room), 0);
  const empty = <span className={tableStyles.empty}>—</span>;
  /** Sál bez cyklu nemá co kontrolovat, není to nula. */
  const count = (value: number, checked: number, strong = false) => checked === 0 ? empty
    : value === 0 ? <span className={tableStyles.empty}>0</span> : <span className={strong ? styles.strong : styles.bad}>{value}</span>;
  const share = (faulty: number, checked: number) => checked === 0 ? empty
    : faulty === 0 ? <span className={tableStyles.empty}>0 %</span> : `${Math.round(faulty / checked * 100)} %`;
  const faultyTotal = sum(room => room.faulty.length);

  const errorCells = (error: EntryError) => <>
    <td><span className={styles.phase}>{error.phase ? <><i aria-hidden="true" style={{ backgroundColor: error.phase.color }} />{tr(error.phase.label)}</> : tr('Celý cyklus')}</span></td>
    <td className={tableStyles.numeric}>{error.startMs === undefined ? empty : entryErrorClock(error.startMs)}</td>
    <td className={tableStyles.numeric}>{error.milliseconds === undefined ? empty
      : <span className={styles.bad}>{Math.floor(error.milliseconds / 1000)} s</span>}</td>
    <td>{tr(ENTRY_ERROR_REASONS[error.kind])}</td>
  </>;

  return <>
    <div className={tableStyles.panel}>
      <div className={tableStyles.scroll} role="region" aria-label={tr('Chybná zadání po sálech')} tabIndex={0}
        onScroll={event => { event.currentTarget.toggleAttribute('data-scrolled', event.currentTarget.scrollLeft > 0); }}>
        <table className={`${tableStyles.table} ${styles.table} ${styles.counts}`}>
          <caption className={tableStyles.caption}><h3>{tr('Chybná zadání po sálech')}</h3>{tr('Počet zadání fáze kratších než 1 min · vadný cyklus nemá zahájení, ukončení nebo fáze, nebo jsou všechny jeho fáze kratší než 1 min · cyklus bez dokončené fáze se zatím nepočítá · „—“ sál bez cyklu.')}</caption>
          <thead><tr>
            <th scope="col" className={tableStyles.identity}>{tr('Operační sál')}</th>
            <th scope="col" className={tableStyles.numeric}>{tr('Cyklů')}</th>
            <th scope="col" className={tableStyles.numeric}>{tr('Cykly s chybou')}</th>
            <th scope="col" className={tableStyles.numeric}>{tr('Podíl')}</th>
            {columns.map(column => <th key={column.key} scope="col" className={`${tableStyles.numeric} ${styles.phaseHead}`}>
              <i aria-hidden="true" style={{ backgroundColor: column.color }} />{tr(column.label)}</th>)}
            <th scope="col" className={tableStyles.numeric}>{tr('Fáze celkem')}</th>
            <th scope="col" className={tableStyles.numeric}>{tr('Vadné cykly')}</th>
          </tr></thead>
          <tbody>
            {rooms.map(room => <tr key={room.id}>
              <th scope="row" className={tableStyles.identity}>{room.name}</th>
              <td className={tableStyles.numeric}>{room.cycles === 0 ? empty : room.cycles}</td>
              <td className={tableStyles.numeric}>{count(room.faulty.length, room.cycles)}</td>
              <td className={tableStyles.numeric}>{share(room.faulty.length, room.cycles)}</td>
              {columns.map(column => <td key={column.key} className={tableStyles.numeric}>{count(room.byPhase.get(column.key) ?? 0, room.cycles)}</td>)}
              <td className={tableStyles.numeric}>{count(room.phaseErrors, room.cycles, true)}</td>
              <td className={tableStyles.numeric}>{count(room.cycleErrors, room.cycles)}</td>
            </tr>)}
            {rooms.length === 0 && <tr><td colSpan={columns.length + 6} className={tableStyles.emptyState}>{tr('Žádné sály k zobrazení.')}</td></tr>}
          </tbody>
          {rooms.length > 0 && <tfoot><tr>
            <th scope="row" className={tableStyles.identity}>{tr('Celkem')}</th>
            <td className={tableStyles.numeric}>{cycles === 0 ? empty : cycles}</td>
            <td className={tableStyles.numeric}>{count(faultyTotal, cycles)}</td>
            <td className={tableStyles.numeric}>{share(faultyTotal, cycles)}</td>
            {columns.map(column => <td key={column.key} className={tableStyles.numeric}>{count(sum(room => room.byPhase.get(column.key) ?? 0), cycles)}</td>)}
            <td className={tableStyles.numeric}>{count(sum(room => room.phaseErrors), cycles, true)}</td>
            <td className={tableStyles.numeric}>{count(sum(room => room.cycleErrors), cycles)}</td>
          </tr></tfoot>}
        </table>
      </div>
    </div>

    <div className={tableStyles.panel}>
      <div className={tableStyles.scroll} role="region" aria-label={tr('Výpis chybných zadání')} tabIndex={0}
        onScroll={event => { event.currentTarget.toggleAttribute('data-scrolled', event.currentTarget.scrollLeft > 0); }}>
        <table className={`${tableStyles.table} ${styles.table}`}>
          <caption className={tableStyles.caption}><h3>{tr('Výpis chybných zadání')}</h3>{tr('Každé chybné zadání dne podle sálu a cyklu · začátek je čas, kdy byla fáze zapnuta · výběrem zařadíte výkon do tiskového reportu.')}</caption>
          <thead><tr>
            <th scope="col" className={tableStyles.identity}>{tr('Operační sál')}</th>
            <th scope="col">{tr('Cyklus')}</th>
            <th scope="col">{tr('Fáze')}</th>
            <th scope="col" className={tableStyles.numeric}>{tr('Začátek')}</th>
            <th scope="col" className={tableStyles.numeric}>{tr('Zapsaná délka')}</th>
            <th scope="col">{tr('Proč je zadání chybné')}</th>
          </tr></thead>
          <tbody>
            {faultyRooms.map(room => room.faulty.map(({ operation, errors }, cycleIndex) => errors.map((error, index) => {
              const selected = selectedId === operation.id;
              const roomRows = room.faulty.reduce((rows, cycle) => rows + cycle.errors.length, 0);
              return <tr key={`${operation.id} ${error.kind} ${error.phase?.key ?? ''}`} data-selected={selected || undefined}>
                {cycleIndex === 0 && index === 0 && <th scope="rowgroup" rowSpan={roomRows} className={tableStyles.identity}>{room.name}
                  <small>{t('Chybných zadání: {0}', room.phaseErrors + room.cycleErrors)}</small></th>}
                {index === 0 && <td rowSpan={errors.length}>
                  <button type="button" className={styles.cycle} aria-pressed={selected} onClick={() => onSelect(room.id, operation.id)}>
                    {tr(operation.label)}{operation.note && <small>{tr(operation.note)}</small>}</button></td>}
                {errorCells(error)}
              </tr>;
            })))}
            {faultyRooms.length === 0 && <tr><td colSpan={6} className={tableStyles.emptyState}>
              {tr(cycles === 0 ? 'Pro vybraný den nejsou zaznamenané žádné cykly.' : 'Ve vybraném dni není žádné chybné zadání.')}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  </>;
}
