import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { exportDateRange, statisticsExportOperationalDate, type buildStatisticsPeriodExport, type StatisticsExportRange } from './statistics-export';

/**
 * Napojení statistik na Microsoft Power BI.
 *
 * Klíče se ukládají jen jako otisk SHA-256, a to na dvou místech:
 * - v tabulce `powerbi_keys` — spravuje je superadministrátor v Nastavení
 *   systému → Zařízení, zneplatnění platí okamžitě;
 * - v proměnné prostředí POWERBI_STATISTICS_KEYS ve tvaru
 *   „hospitalId:otisk,hospitalId:otisk“ — záloha mimo databázi, zneplatnění
 *   odebráním položky a novým nasazením.
 * Samotný klíč se nikde neukládá.
 */
export const POWERBI_KEYS_ENV = 'POWERBI_STATISTICS_KEYS';
export const POWERBI_MAX_DAYS = 366;
export const POWERBI_DEFAULT_DAYS = 90;
export const POWERBI_KEY_PREFIX = 'orpbi_';
export const POWERBI_MAX_ACTIVE_KEYS = 5;
export const POWERBI_LABEL_MAX = 80;

export interface PowerBiKeyEntry { hospitalId: string; hash: Buffer }

export function hashPowerBiKey(key: string): string {
  return createHash('sha256').update(key, 'utf8').digest('hex');
}

/** Neplatné položky se přeskočí — jedna chyba v konfiguraci nesmí otevřít ani zavřít ostatní nemocnice. */
export function parsePowerBiKeys(value: string | undefined | null): PowerBiKeyEntry[] {
  if (!value) return [];
  return value.split(/[,\n;]/).map(item => item.trim()).filter(Boolean).flatMap(item => {
    const separator = item.lastIndexOf(':');
    if (separator <= 0) return [];
    const hospitalId = item.slice(0, separator).trim();
    const hash = item.slice(separator + 1).trim().toLowerCase();
    if (!hospitalId || !/^[0-9a-f]{64}$/.test(hash)) return [];
    return [{ hospitalId, hash: Buffer.from(hash, 'hex') }];
  });
}

/** Klíč z hlavičky Authorization: „Bearer <klíč>“ nebo „Basic“ s klíčem jako heslem (jméno libovolné). */
export function powerBiKeyFromAuthorization(header: string | null | undefined): string | null {
  if (!header) return null;
  const [scheme, ...rest] = header.trim().split(/\s+/);
  const value = rest.join(' ');
  if (!value) return null;
  if (/^bearer$/i.test(scheme)) return value;
  if (!/^basic$/i.test(scheme)) return null;
  const decoded = Buffer.from(value, 'base64').toString('utf8');
  const separator = decoded.indexOf(':');
  const password = separator >= 0 ? decoded.slice(separator + 1) : '';
  return password || null;
}

/** Klíč z hlavičky, jen pokud má přijatelnou délku. Krátký klíč by šel uhodnout; generátor vydává delší. */
export function powerBiKeyCandidate(authorization: string | null | undefined): string | null {
  const key = powerBiKeyFromAuthorization(authorization);
  if (!key || key.length < 32 || key.length > 256) return null;
  return key;
}

/** Nový klíč: 32 náhodných bajtů. Ukládá se jen `hash` a `hint` (poslední 4 znaky pro rozlišení v seznamu). */
export function generatePowerBiKey(): { key: string; hash: string; hint: string } {
  const key = `${POWERBI_KEY_PREFIX}${randomBytes(32).toString('base64url')}`;
  return { key, hash: hashPowerBiKey(key), hint: key.slice(-4) };
}

/** Název klíče (např. „Power BI – vedení“): ořízne mezery, 1–80 znaků, bez řídicích znaků. */
export function normalizePowerBiLabel(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const label = value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return label.length >= 1 && label.length <= POWERBI_LABEL_MAX ? label : null;
}

/** Počet klíčů nemocnice v proměnné prostředí (pro přehled v nastavení; otisky se nevypisují). */
export function countPowerBiEnvKeys(configured: string | undefined | null, hospitalId: string): number {
  return parsePowerBiKeys(configured).filter(entry => entry.hospitalId === hospitalId).length;
}

/** Porovnání v konstantním čase přes všechny položky; vrací nemocnici, pro kterou je klíč vydán. */
export function resolvePowerBiHospital(authorization: string | null | undefined, configured: string | undefined | null): string | null {
  const key = powerBiKeyCandidate(authorization);
  if (!key) return null;
  const actual = Buffer.from(hashPowerBiKey(key), 'hex');
  let hospitalId: string | null = null;
  for (const entry of parsePowerBiKeys(configured)) {
    if (timingSafeEqual(entry.hash, actual) && hospitalId === null) hospitalId = entry.hospitalId;
  }
  return hospitalId;
}

export type PowerBiRangeResult = { ok: true; range: StatisticsExportRange } | { ok: false; error: string };

function shiftDate(value: string, days: number): string {
  const date = new Date(`${value}T12:00:00Z`);
  if (!Number.isFinite(date.getTime())) return value;
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Parametry `od` a `do` (RRRR-MM-DD, provozní dny 07:00–07:00 Europe/Prague). Bez nich posledních 90 dní. */
export function parsePowerBiRange(params: URLSearchParams, now = new Date()): PowerBiRangeResult {
  const to = params.get('do')?.trim() || statisticsExportOperationalDate(now);
  const from = params.get('od')?.trim() || shiftDate(to, -(POWERBI_DEFAULT_DAYS - 1));
  let range: StatisticsExportRange;
  try { range = exportDateRange('custom', from, from, to); } catch (cause) {
    return { ok: false, error: cause instanceof Error ? cause.message : 'Neplatné období.' };
  }
  if (range.days.length > POWERBI_MAX_DAYS) return { ok: false, error: `Období může mít nejvýše ${POWERBI_MAX_DAYS} dní.` };
  return { ok: true, range };
}

export const POWERBI_TABLES = [
  'meta', 'dailyFacility', 'dailyRooms', 'utilizationRooms', 'utilizationDaily', 'phases',
  'performance', 'notificationTypes', 'notificationRooms', 'roomCosts', 'quality',
] as const;
export type PowerBiTableName = typeof POWERBI_TABLES[number];
export const isPowerBiTable = (value: unknown): value is PowerBiTableName => POWERBI_TABLES.includes(value as PowerBiTableName);

type ExportJson = ReturnType<typeof buildStatisticsPeriodExport>['json'];
export type PowerBiRow = Record<string, string | number | boolean | null>;

const METRIC_NAMES: Record<string, string> = {
  aroStart: 'ARO úvod', surgery: 'Chirurgický výkon', aroEnd: 'ARO závěr', cleanup: 'Úklid', turnover: 'Obrátka sálu',
};
const finiteOrNull = (value: unknown): number | null => typeof value === 'number' && Number.isFinite(value) ? value : null;

/**
 * Výhradně agregované tabulky. Zdrojové řádky historie, podpůrné řádky
 * a jednotlivé dokončené cykly (časy konkrétních výkonů) se nepředávají —
 * každá tabulka se skládá z vyjmenovaných polí, nikoli z kopií objektů exportu.
 */
export function buildPowerBiTables(json: ExportJson): Record<PowerBiTableName, PowerBiRow[]> {
  const totals = (value: { events: number; phases: number; phaseSeconds: number; cycles: number; cycleSeconds: number; notifications: number }) => ({
    events: value.events, phases: value.phases, phaseSeconds: value.phaseSeconds,
    cycles: value.cycles, cycleSeconds: value.cycleSeconds, notifications: value.notifications,
  });
  const roomNames = new Map<string, string>();
  for (const row of json.daily.rooms) roomNames.set(row.roomId, row.roomName);
  for (const row of json.utilization.rooms) if (!roomNames.has(row.roomId)) roomNames.set(row.roomId, row.roomName);

  const performance: PowerBiRow[] = [];
  const metricRows = (scope: 'facility' | 'room', roomId: string | null, summaries: ExportJson['performance']['totals']) => {
    for (const [metric, value] of Object.entries(summaries)) {
      if (scope === 'room' && value.observed === 0 && value.rawCount === 0) continue;
      performance.push({
        scope, roomId, roomName: roomId === null ? null : roomNames.get(roomId) ?? null,
        metric, metricName: METRIC_NAMES[metric] ?? metric, availability: value.availability,
        observed: value.observed, count: value.count, rawCount: value.rawCount, excluded: value.excluded,
        coverage: finiteOrNull(value.coverage),
        averageMinutes: finiteOrNull(value.averageMinutes), medianMinutes: finiteOrNull(value.medianMinutes), p90Minutes: finiteOrNull(value.p90Minutes),
        rawAverageMinutes: finiteOrNull(value.rawAverageMinutes), rawMedianMinutes: finiteOrNull(value.rawMedianMinutes), rawP90Minutes: finiteOrNull(value.rawP90Minutes),
        missingDuration: value.quality.missingDuration, nonPositive: value.quality.nonPositive,
        underOneMinute: value.quality.underOneMinute, invalidTimestamp: value.quality.invalidTimestamp,
      });
    }
  };
  metricRows('facility', null, json.performance.totals);
  for (const [roomId, summaries] of Object.entries(json.performance.totalsByRoom)) metricRows('room', roomId, summaries);

  type UtilizationValues = Omit<ExportJson['utilization']['daily'][number], 'date'>;
  const utilizationValues = (value: UtilizationValues) => ({
    capacitySeconds: value.capacitySeconds, activeSeconds: value.activeSeconds, utilizationPercent: finiteOrNull(value.utilizationPercent),
    scheduledRecordedSeconds: value.scheduledRecordedSeconds, recordedSeconds: value.recordedSeconds,
    upsSeconds: finiteOrNull(value.upsSeconds), upsAvailableSeconds: finiteOrNull(value.upsAvailableSeconds),
    upsUtilizationPercent: finiteOrNull(value.upsUtilizationPercent), upsSharePercent: finiteOrNull(value.upsSharePercent),
    upsBasisComplete: value.upsBasisComplete, unknownScheduleRecordedSeconds: value.unknownScheduleRecordedSeconds,
  });

  return {
    meta: [{
      hospitalId: json.hospitalId, hospitalName: json.hospitalName ?? null, generatedAt: json.generatedAt,
      from: json.range.from, to: json.range.to, startUtc: json.range.start, endExclusiveUtc: json.range.endExclusive,
      timezone: json.range.timezone, operationalDayStartsAt: json.range.operationalDayStartsAt,
      excludeShortPhases: json.filter.excludeShortPhasesInSummaries, exportVersion: json.version,
      utilizationPercent: finiteOrNull(json.utilization.utilizationPercent), scheduleBasis: json.utilization.scheduleBasis,
      notificationsTotal: json.notifications.total, incidentCount: json.notifications.incidentCount,
      limitations: json.limitations,
    }],
    dailyFacility: json.daily.facility.map(row => ({ date: row.date, ...totals(row) })),
    dailyRooms: json.daily.rooms.map(row => ({ date: row.date, roomId: row.roomId, roomName: row.roomName, ...totals(row) })),
    utilizationRooms: json.utilization.rooms.map(row => ({
      roomId: row.roomId, roomName: row.roomName, ...utilizationValues(row), outsideWorkingSeconds: row.outsideWorkingSeconds,
    })),
    utilizationDaily: json.utilization.daily.map(row => ({ date: row.date, ...utilizationValues(row) })),
    phases: json.phaseSummaries.map(row => ({ phase: row.phase, count: row.count, seconds: row.seconds, rawCount: row.rawCount, rawSeconds: row.rawSeconds })),
    performance,
    notificationTypes: json.notifications.types.map(row => ({ type: row.type, label: row.label, count: row.count, sharePercent: row.sharePercent })),
    notificationRooms: json.notifications.rooms.map(row => ({
      roomName: row.roomName, count: row.count, lateSurgeon: row.lateSurgeon, lateAnesthesiologist: row.lateAnesthesiologist,
      lateArrival: row.lateArrival, patientNotReady: row.patientNotReady, emergency: row.emergency, other: row.other,
    })),
    roomCosts: json.financialReference.rooms.map(row => ({
      roomId: row.roomId, roomName: row.roomName, recordedPhaseCount: row.recordedPhaseCount, recordedPhaseSeconds: row.recordedPhaseSeconds,
      currentRateCzkPerHour: finiteOrNull(row.currentRateCzkPerHour), referenceCostCzk: finiteOrNull(row.referenceCostCzk),
    })),
    quality: json.quality.map(row => ({ check: String(row[0]), count: finiteOrNull(Number(row[1])) })),
  };
}
