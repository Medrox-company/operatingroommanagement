import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import type { NotificationLogRow, StatusHistoryRow } from '@/lib/db';
import type { OperatingRoom, WeeklySchedule } from '@/types';
import { buildStatisticsPeriodExport } from '@/lib/statistics-export';
import {
  buildPowerBiTables, hashPowerBiKey, isPowerBiTable, parsePowerBiRange, powerBiKeyCandidate, POWERBI_KEYS_ENV, POWERBI_TABLES, resolvePowerBiHospital,
} from '@/lib/powerbi-statistics';
import { findPowerBiKeyInDatabase, markPowerBiKeyUsed } from '@/lib/powerbi-key-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// Roční období čte celou historii sálů po stránkách.
export const maxDuration = 60;

const headers = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' };
const PAGE_SIZE = 1_000;
const MAX_PAGES = 2_000;

/** Čte všechny stránky; při překročení limitu raději selže, než aby vrátil neúplná čísla. */
async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let index = 0; index < MAX_PAGES; index += 1) {
    const { data, error } = await page(rows.length, rows.length + PAGE_SIZE - 1);
    if (error) throw error;
    const chunk = (Array.isArray(data) ? data : []) as T[];
    rows.push(...chunk);
    if (chunk.length < PAGE_SIZE) return rows;
  }
  throw new Error('Příliš mnoho záznamů pro jedno načtení.');
}

function unauthorized() {
  return NextResponse.json({ error: 'Chybí nebo neplatí klíč pro Power BI.' }, {
    status: 401, headers: { ...headers, 'WWW-Authenticate': 'Basic realm="OPERATINGROOM Power BI", charset="UTF-8"' },
  });
}

/**
 * Agregované statistiky pro Microsoft Power BI (konektor Web).
 * GET /api/statistics/powerbi?od=RRRR-MM-DD&do=RRRR-MM-DD[&tabulka=dailyRooms][&kratkeFaze=vyloucit]
 * Výpočet je totožný s exportem statistik v aplikaci (buildStatisticsPeriodExport).
 */
export async function GET(request: NextRequest) {
  const authorization = request.headers.get('authorization');
  const key = powerBiKeyCandidate(authorization);
  if (!key) return unauthorized();

  // Nejdřív klíče z proměnné prostředí (záloha mimo databázi), potom klíče
  // spravované v nastavení zařízení. Obojí je jen otisk.
  let hospitalId = resolvePowerBiHospital(authorization, process.env[POWERBI_KEYS_ENV]);
  let databaseKeyId: string | null = null;
  if (!hospitalId) {
    let lookup: Awaited<ReturnType<typeof findPowerBiKeyInDatabase>>;
    try {
      lookup = await findPowerBiKeyInDatabase(getSupabaseAdmin(), hashPowerBiKey(key));
    } catch {
      lookup = { status: 'error' };
    }
    if (lookup.status === 'error') {
      return NextResponse.json({ error: 'Klíč se nepodařilo ověřit.' }, { status: 503, headers });
    }
    if (lookup.status === 'none') return unauthorized();
    hospitalId = lookup.hospitalId;
    databaseKeyId = lookup.keyId;
  }

  const params = request.nextUrl.searchParams;
  const parsed = parsePowerBiRange(params);
  if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400, headers });
  const table = params.get('tabulka');
  if (table !== null && !isPowerBiTable(table)) {
    return NextResponse.json({ error: `Neznámá tabulka. Dostupné: ${POWERBI_TABLES.join(', ')}.` }, { status: 400, headers });
  }
  const shortPhases = params.get('kratkeFaze');
  if (shortPhases !== null && shortPhases !== 'vyloucit' && shortPhases !== 'zahrnout') {
    return NextResponse.json({ error: 'Parametr kratkeFaze přijímá hodnoty vyloucit nebo zahrnout.' }, { status: 400, headers });
  }
  const { range } = parsed;

  try {
    const admin = getSupabaseAdmin();
    const [{ data: module, error: moduleError }, { data: hospital, error: hospitalError }] = await Promise.all([
      admin.from('app_modules').select('is_enabled').eq('hospital_id', hospitalId).eq('id', 'statistics').maybeSingle(),
      admin.from('hospitals').select('hospital_name').eq('id', hospitalId).maybeSingle(),
    ]);
    if (moduleError) throw moduleError;
    if (hospitalError) throw hospitalError;
    if (!hospital) return unauthorized();
    if (module?.is_enabled === false) {
      return NextResponse.json({ error: 'Modul statistik je v této nemocnici vypnutý.' }, { status: 403, headers });
    }

    const generatedAt = new Date();
    const upper = new Date(range.end.getTime() - 1);
    // Stejný rozsah jako export v aplikaci: celá historie do teď (dřívější
    // začátky i pozdější konce dokládají cykly a fáze uvnitř období).
    const [roomRows, history, notifications] = await Promise.all([
      readAll<{ id: string; name: string | null; weekly_schedule: WeeklySchedule | null; hourly_operating_cost: number | string | null }>((from, to) =>
        admin.from('operating_rooms').select('id, name, weekly_schedule, hourly_operating_cost')
          .eq('hospital_id', hospitalId).order('id', { ascending: true }).range(from, to)),
      readAll<StatusHistoryRow>((from, to) =>
        admin.from('room_status_history')
          .select('id, operating_room_id, event_type, step_index, step_name, duration_seconds, timestamp, metadata, created_at')
          .eq('hospital_id', hospitalId).lte('timestamp', generatedAt.toISOString())
          .order('timestamp', { ascending: false }).order('id', { ascending: false }).range(from, to)),
      readAll<Omit<NotificationLogRow, 'custom_reason'>>((from, to) =>
        // Volný text důvodu (custom_reason) se vůbec nenačítá.
        admin.from('notifications_log').select('id, notification_type, room_id, room_name, recipient_count, created_at')
          .eq('hospital_id', hospitalId).gte('created_at', range.start.toISOString()).lte('created_at', upper.toISOString())
          .order('created_at', { ascending: false }).order('id', { ascending: false }).range(from, to)),
    ]);

    const rooms = roomRows.map(row => ({
      id: row.id, name: row.name ?? '', weeklySchedule: row.weekly_schedule ?? undefined,
      hourlyOperatingCost: row.hourly_operating_cost === null || row.hourly_operating_cost === undefined ? null : Number(row.hourly_operating_cost),
    }) as OperatingRoom);
    const prepared = buildStatisticsPeriodExport({
      history, notifications: notifications.map(row => ({ ...row, custom_reason: null })), rooms, range,
      hospitalId, hospitalName: hospital.hospital_name ?? undefined,
      excludeShortPhases: shortPhases === 'vyloucit', generatedAt,
    });
    const tables = buildPowerBiTables(prepared.json);
    if (databaseKeyId) await markPowerBiKeyUsed(admin, databaseKeyId, generatedAt);
    return NextResponse.json(table ? tables[table] : tables, { headers });
  } catch (error) {
    console.error('[Power BI] Statistiky se nepodařilo připravit:', error instanceof Error ? error.message : error);
    // Chyba se nikdy nepromění v nuly — Power BI obnovení raději selže.
    return NextResponse.json({ error: 'Statistiky se nepodařilo připravit.' }, { status: 503, headers });
  }
}
