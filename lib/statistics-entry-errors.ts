import type { StatisticsReportSection } from './statistics-print';
import { getAppLocale } from './i18n/language';
import { PAUSE_LABEL, UNRECORDED_LABEL, isShortEntry, operationPhaseTotals, type EntryOperation, type PhaseColumn } from './statistics-room-operations';

/**
 * Druhy chybného zadání, které jdou doložit ze záznamu:
 * fáze kratší než 1 min (`short`, s nulovou délkou `zero`) a vady celého cyklu:
 * všechny fáze proklikané pod 1 min, chybějící ukončení, chybějící zahájení, cyklus bez fází.
 */
export type EntryErrorKind = 'short' | 'zero' | 'clicked' | 'unterminated' | 'noStart' | 'noPhases';

export const ENTRY_ERROR_REASONS: Record<EntryErrorKind, string> = {
  short: 'Fáze kratší než 1 min',
  zero: 'Fáze s nulovou délkou – další fáze je zapnutá ve stejné vteřině',
  clicked: 'Všechny zapsané fáze cyklu jsou kratší než 1 min',
  unterminated: 'Cyklus nemá zapsané ukončení',
  noStart: 'Cyklus nemá zapsané zahájení',
  noPhases: 'Cyklus nemá zapsanou žádnou fázi',
};

export const entryErrorClock = (milliseconds: number) =>
  new Date(milliseconds).toLocaleTimeString(getAppLocale(), { hour: '2-digit', minute: '2-digit', second: '2-digit' });

export interface EntryErrorSource extends EntryOperation {
  id: string;
  label: string;
  startMs?: number;
  endMs?: number;
  running?: boolean;
  /** Cyklus bez události ukončení, který už neběží. */
  dimmed?: boolean;
  missingStart?: boolean;
}

export interface EntryError {
  kind: EntryErrorKind;
  /** Jen u chyby fáze. */
  phase?: PhaseColumn;
  milliseconds?: number;
  startMs?: number;
}

export const isPhaseError = (error: EntryError) => error.kind === 'short' || error.kind === 'zero';

/** Chyby jednoho cyklu; počítají se jen fáze, které mají v tabulce výkonů sloupec, takže počet odpovídá buňkám „<1“. */
export function operationEntryErrors(operation: EntryErrorSource, columns: PhaseColumn[]): EntryError[] {
  const totals = operationPhaseTotals(operation);
  const errors: EntryError[] = [];
  let recorded = 0;
  for (const column of columns) {
    const total = totals.get(column.key);
    if (!total) continue;
    if (column.label !== PAUSE_LABEL) recorded += 1;
    if (!isShortEntry(total.ms)) continue;
    errors.push({ kind: total.ms === 0 ? 'zero' : 'short', phase: column, milliseconds: total.ms, startMs: total.startMs });
  }
  errors.sort((a, b) => (a.startMs ?? 0) - (b.startMs ?? 0));

  const cycle = (kind: EntryErrorKind) => errors.push({ kind, startMs: operation.startMs });
  if (operation.missingStart) cycle('noStart');
  if (operation.dimmed) cycle('unterminated');
  const phaseErrors = errors.filter(error => isPhaseError(error) && error.phase?.label !== PAUSE_LABEL).length;
  if (!operation.running && recorded > 1 && phaseErrors === recorded) cycle('clicked');
  if (recorded === 0 && (operation.segments ?? []).some(segment => segment.label === UNRECORDED_LABEL)) cycle('noPhases');
  return errors;
}

export interface RoomEntryErrors<T extends EntryErrorSource = EntryErrorSource> {
  id: string;
  name: string;
  cycles: number;
  /** Cykly s aspoň jednou chybou, v pořadí, v jakém proběhly. */
  faulty: { operation: T; errors: EntryError[] }[];
  /** Počet chyb podle klíče fáze. */
  byPhase: Map<string, number>;
  phaseErrors: number;
  cycleErrors: number;
}

export function roomEntryErrors<T extends EntryErrorSource>(room: { id: string; name: string }, operations: T[], columns: PhaseColumn[]): RoomEntryErrors<T> {
  const faulty = operations
    .map(operation => ({ operation, errors: operationEntryErrors(operation, columns) }))
    .filter(entry => entry.errors.length > 0)
    .sort((a, b) => (a.operation.startMs ?? 0) - (b.operation.startMs ?? 0));
  const errors = faulty.flatMap(entry => entry.errors);
  const byPhase = new Map<string, number>();
  for (const error of errors) if (error.phase) byPhase.set(error.phase.key, (byPhase.get(error.phase.key) ?? 0) + 1);
  const phaseErrors = errors.filter(isPhaseError).length;
  return { id: room.id, name: room.name, cycles: operations.length, faulty, byPhase, phaseErrors, cycleErrors: errors.length - phaseErrors };
}

/** Tytéž údaje jako v sekci Chybné zadání pro tisk, PDF a CSV. */
export function entryErrorSections(rooms: RoomEntryErrors[], columns: PhaseColumn[], dayLabel: string, excludeShortPhases: boolean): StatisticsReportSection[] {
  const title = 'Chybná zadání po sálech';
  const roomColumns: StatisticsReportSection['columns'] = [{ label: 'Operační sál', wrap: 'words' }, { label: 'Cykly', align: 'right', wrap: 'words' }, { label: 'Cykly s chybou', align: 'right', wrap: 'words' },
    { label: 'Vadné cykly', align: 'right', wrap: 'words' }, { label: 'Chybné fáze', align: 'right', wrap: 'words' }, { label: 'Rozpis podle fází', wrap: 'words' }];
  // Se zapnutým filtrem krátké fáze v datech nejsou; nula by tvrdila, že se nechybovalo.
  if (excludeShortPhases) return [{ title, columns: roomColumns, rows: [],
    emptyMessage: 'Filtr vynechává fáze kratší než 1 minutu, chybná zadání proto nelze vykázat.' }];
  const sum = (value: (room: RoomEntryErrors) => number) => rooms.reduce((total, room) => total + value(room), 0);
  const breakdown = (count: (key: string) => number) =>
    columns.filter(column => count(column.key) > 0).map(column => `${column.label} ${count(column.key)}×`).join(', ') || '—';
  const cycles = sum(room => room.cycles);
  return [
    {
      title,
      description: `Provozní den ${dayLabel}. Chybná fáze je zadání kratší než 1 min; vadný cyklus nemá zahájení, ukončení nebo fáze, nebo jsou všechny jeho fáze kratší než 1 min. Cyklus bez dokončené fáze se nepočítá.`,
      columns: roomColumns,
      rows: cycles === 0 ? [] : [
        ...rooms.map(room => room.cycles === 0 ? [room.name, '—', '—', '—', '—', '—']
          : [room.name, room.cycles, room.faulty.length, room.cycleErrors, room.phaseErrors, breakdown(key => room.byPhase.get(key) ?? 0)]),
        ['Celkem', cycles, sum(room => room.faulty.length), sum(room => room.cycleErrors), sum(room => room.phaseErrors),
          breakdown(key => sum(room => room.byPhase.get(key) ?? 0))],
      ],
      emptyMessage: 'Pro vybraný den nejsou zaznamenané žádné cykly.',
    },
    {
      title: 'Výpis chybných zadání',
      description: 'Každé chybné zadání dne podle sálu a cyklu; začátek je čas, kdy byla fáze zapnuta.',
      columns: [{ label: 'Operační sál', wrap: 'words' }, { label: 'Cyklus', wrap: 'none' }, { label: 'Fáze', wrap: 'words' }, { label: 'Začátek', align: 'right', wrap: 'none' },
        { label: 'Zapsaná délka (s)', align: 'right', wrap: 'words' }, { label: 'Proč je zadání chybné', wrap: 'words' }],
      rows: rooms.flatMap(room => room.faulty.flatMap(({ operation, errors }) => errors.map(error => [
        room.name,
        // Živý stav rozpracovaného výkonu se netiskne, jen jeho zapsaný začátek.
        operation.running && operation.startMs !== undefined ? `${entryErrorClock(operation.startMs).slice(0, 5)} –` : operation.label,
        error.phase?.label ?? 'Celý cyklus',
        error.startMs === undefined ? '—' : entryErrorClock(error.startMs),
        error.milliseconds === undefined ? '—' : Math.floor(error.milliseconds / 1000),
        ENTRY_ERROR_REASONS[error.kind],
      ]))),
      emptyMessage: cycles === 0 ? 'Pro vybraný den nejsou zaznamenané žádné cykly.' : 'Ve vybraném dni není žádné chybné zadání.',
    },
  ];
}
