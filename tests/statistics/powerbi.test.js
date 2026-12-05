import { LocalizedFunction } from '../helpers/localized-function.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const root = new URL('../../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
function load(path, imports = {}) {
  const module = { exports: {} };
  const compiled = ts.transpileModule(read(path), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  new LocalizedFunction('require', 'exports', 'module', compiled)(name => {
    assert.ok(Object.hasOwn(imports, name), `Unexpected ${path} dependency: ${name}`);
    return imports[name];
  }, module.exports, module);
  return module.exports;
}
const performance = load('lib/statistics-performance.ts');
const exporter = load('lib/statistics-export.ts', { './statistics-performance': performance,
  './statistics-export-utilization': load('lib/statistics-export-utilization.ts'),
  './statistics-export-notifications': load('lib/statistics-export-notifications.ts'),
});
const powerbi = load('lib/powerbi-statistics.ts', { 'node:crypto': crypto, './statistics-export': exporter });
const { resolvePowerBiHospital, parsePowerBiKeys, parsePowerBiRange, buildPowerBiTables, POWERBI_TABLES, isPowerBiTable,
  generatePowerBiKey, normalizePowerBiLabel, countPowerBiEnvKeys, powerBiKeyCandidate, hashPowerBiKey } = powerbi;
const store = load('lib/powerbi-key-store.ts');

const key = 'orpbi_' + 'A'.repeat(43);
const other = 'orpbi_' + 'B'.repeat(43);
const hash = value => createHash('sha256').update(value).digest('hex');
const env = `hospital-a:${hash(key)}, hospital:b:${hash(other)}`;
const basic = (password, user = 'powerbi') => `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}`;

test('klíč pro Power BI určuje jedinou nemocnici a přijímá Bearer i Basic', () => {
  assert.equal(resolvePowerBiHospital(`Bearer ${key}`, env), 'hospital-a');
  assert.equal(resolvePowerBiHospital(basic(key), env), 'hospital-a');
  assert.equal(resolvePowerBiHospital(basic(key, ''), env), 'hospital-a');
  // ID nemocnice smí obsahovat dvojtečku; otisk je za poslední.
  assert.equal(resolvePowerBiHospital(`bearer ${other}`, env), 'hospital:b');
});

test('neplatný, krátký, chybějící nebo odvolaný klíč nic neotevře', () => {
  assert.equal(resolvePowerBiHospital(`Bearer ${'orpbi_' + 'C'.repeat(43)}`, env), null);
  assert.equal(resolvePowerBiHospital('Bearer short', `hospital-a:${hash('short')}`), null);
  assert.equal(resolvePowerBiHospital(null, env), null);
  assert.equal(resolvePowerBiHospital(`Token ${key}`, env), null);
  assert.equal(resolvePowerBiHospital(basic(''), env), null);
  // Odvolání = odebraná položka.
  assert.equal(resolvePowerBiHospital(`Bearer ${key}`, `hospital:b:${hash(other)}`), null);
  assert.equal(resolvePowerBiHospital(`Bearer ${key}`, undefined), null);
  // Klíč v čitelné podobě v konfiguraci neplatí, platí jen otisk.
  assert.equal(resolvePowerBiHospital(`Bearer ${key}`, `hospital-a:${key}`), null);
});

test('chybné položky konfigurace se přeskočí, platné zůstanou', () => {
  const entries = parsePowerBiKeys(`broken, :${hash(key)}, x:nothex, hospital-a:${hash(key).toUpperCase()}`);
  assert.deepEqual(entries.map(entry => entry.hospitalId), ['hospital-a']);
});

test('období: výchozích 90 provozních dní, nejvýše 366 dní, chybné datum odmítne', () => {
  const now = new Date('2026-12-04T10:00:00Z');
  const fallback = parsePowerBiRange(new URLSearchParams(), now);
  assert.equal(fallback.ok, true);
  assert.equal(fallback.range.to, '2026-12-04');
  assert.equal(fallback.range.days.length, 90);
  const explicit = parsePowerBiRange(new URLSearchParams('od=2026-01-01&do=2026-12-31'), now);
  assert.equal(explicit.range.days.length, 365);
  assert.equal(explicit.range.start.toISOString(), '2026-01-01T06:00:00.000Z');
  assert.equal(parsePowerBiRange(new URLSearchParams('od=2025-01-01&do=2026-12-31'), now).ok, false);
  assert.equal(parsePowerBiRange(new URLSearchParams('od=2026-02-30&do=2026-03-01'), now).ok, false);
  assert.equal(parsePowerBiRange(new URLSearchParams('od=2026-03-02&do=2026-03-01'), now).ok, false);
});

const event = (id, type, at, seconds = null, metadata = {}, stepName = 'Chirurgický výkon') => ({
  id, event_type: type, operating_room_id: 'room-a', timestamp: at, created_at: at,
  duration_seconds: seconds, step_index: 2, step_name: stepName, metadata,
});

test('tabulky jsou agregované a neobsahují zdrojové řádky, cykly ani osobní údaje', () => {
  const room = { id: 'room-a', name: 'Sál A', hourlyOperatingCost: 1200, currentPatient: { name: 'PRIVATE PATIENT' },
    weeklySchedule: { monday: { enabled: true, startHour: 7, endHour: 15, startMinute: 0, endMinute: 0 } } };
  const prepared = exporter.buildStatisticsPeriodExport({
    hospitalId: 'hospital-a', hospitalName: 'Nemocnice', rooms: [room],
    history: [
      event('s', 'operation_start', '2020-07-06T07:00:00Z', null, { patient: 'PRIVATE PATIENT', doctor: 'PRIVATE DOCTOR' }),
      event('p', 'step_change', '2020-07-06T08:00:00Z', 3600, { previous_step: 'Chirurgický výkon', note: 'PRIVATE NOTE' }),
      event('e', 'operation_completed', '2020-07-06T09:00:00Z', 600, {}, 'PRIVATE PROCEDURE LABEL'),
    ],
    notifications: [{ id: 'n', notification_type: 'late_surgeon', room_id: 'room-a', room_name: 'Sál A', recipient_count: 1,
      created_at: '2020-07-06T08:30:00Z', custom_reason: 'PRIVATE REASON' }],
    range: exporter.exportDateRange('custom', '2020-07-06', '2020-07-06', '2020-07-07'), excludeShortPhases: false,
    generatedAt: new Date('2026-10-13T12:00:00Z'),
  });
  const tables = buildPowerBiTables(prepared.json);
  assert.deepEqual(Object.keys(tables), [...POWERBI_TABLES]);
  const text = JSON.stringify(tables);
  for (const secret of ['PRIVATE', 'sourceRows', 'supportingRows', 'completedCycles', 'custom_reason']) assert.ok(!text.includes(secret), secret);
  for (const [name, rows] of Object.entries(tables)) {
    assert.ok(Array.isArray(rows), name);
    for (const row of rows) for (const value of Object.values(row)) {
      assert.ok(value === null || ['string', 'number', 'boolean'].includes(typeof value), `${name}: ploché hodnoty`);
    }
  }
  // Čísla jsou přesně ta z exportu aplikace.
  assert.deepEqual(tables.dailyFacility.map(row => row.cycles), prepared.json.daily.facility.map(row => row.cycles));
  assert.equal(tables.dailyFacility[0].cycles, 1);
  assert.equal(tables.dailyFacility[0].cycleSeconds, 7200);
  assert.equal(tables.dailyRooms.find(row => row.date === '2020-07-06').roomName, 'Sál A');
  assert.equal(tables.roomCosts[0].currentRateCzkPerHour, 1200);
  assert.equal(tables.notificationRooms[0].lateSurgeon, 1);
  assert.equal(tables.meta[0].hospitalId, 'hospital-a');
  assert.ok(tables.performance.some(row => row.scope === 'facility' && row.metric === 'surgery'));
  assert.ok(isPowerBiTable('dailyRooms'));
  assert.ok(!isPowerBiTable('sourceRows'));
});

test('route ověří klíč před čtením databáze a nenačítá volný text ani celé řádky', () => {
  const source = read('app/api/statistics/powerbi/route.ts');
  // Bez klíče přijatelné délky se databáze vůbec neptá; proměnná prostředí má přednost.
  assert.ok(source.indexOf('powerBiKeyCandidate(') < source.indexOf('getSupabaseAdmin()'));
  assert.ok(source.indexOf('resolvePowerBiHospital(') < source.indexOf('findPowerBiKeyInDatabase('));
  assert.match(source, /findPowerBiKeyInDatabase\(getSupabaseAdmin\(\), hashPowerBiKey\(key\)\)/);
  assert.ok(!/select\(\s*['"]\*/.test(source));
  assert.ok(!/select\([^)]*custom_reason/.test(source));
  assert.match(source, /buildStatisticsPeriodExport\(/);
  assert.match(source, /'Cache-Control': 'private, no-store'/);
  assert.match(source, /WWW-Authenticate/);
});

test('nový klíč je náhodný, uloží se jen otisk a poslední 4 znaky', () => {
  const first = generatePowerBiKey();
  const second = generatePowerBiKey();
  assert.match(first.key, /^orpbi_[A-Za-z0-9_-]{43}$/);
  assert.notEqual(first.key, second.key);
  assert.equal(first.hash, hash(first.key));
  assert.equal(first.hash, hashPowerBiKey(first.key));
  assert.equal(first.hint, first.key.slice(-4));
  // Vygenerovaný klíč projde kontrolou délky a platí přes otisk.
  assert.equal(powerBiKeyCandidate(`Bearer ${first.key}`), first.key);
  assert.equal(resolvePowerBiHospital(basic(first.key), `h:${first.hash}`), 'h');
  assert.equal(powerBiKeyCandidate('Bearer short'), null);
});

test('název klíče: ořez, sloučení mezer, 1–80 znaků, bez řídicích znaků', () => {
  assert.equal(normalizePowerBiLabel('  Power BI \n  vedení '), 'Power BI vedení');
  assert.equal(normalizePowerBiLabel('   '), null);
  assert.equal(normalizePowerBiLabel(42), null);
  assert.equal(normalizePowerBiLabel('x'.repeat(81)), null);
  assert.equal(normalizePowerBiLabel('x'.repeat(80)).length, 80);
});

test('přehled klíčů z proměnné prostředí počítá jen dané zařízení', () => {
  assert.equal(countPowerBiEnvKeys(env, 'hospital-a'), 1);
  assert.equal(countPowerBiEnvKeys(env, 'hospital:b'), 1);
  assert.equal(countPowerBiEnvKeys(env, 'other'), 0);
  assert.equal(countPowerBiEnvKeys(undefined, 'hospital-a'), 0);
});

function fakeClient(result) {
  const calls = [];
  const chain = {
    select: (...args) => { calls.push(['select', ...args]); return chain; },
    eq: (...args) => { calls.push(['eq', ...args]); return chain; },
    is: (...args) => { calls.push(['is', ...args]); return chain; },
    maybeSingle: async () => result,
  };
  return { calls, client: { from: table => { calls.push(['from', table]); return chain; } } };
}

test('klíč z databáze platí jen nezneplatněný; chybějící tabulka neznamená chybu', async () => {
  const found = fakeClient({ data: { id: 'k1', hospital_id: 'hospital-a' }, error: null });
  assert.deepEqual(await store.findPowerBiKeyInDatabase(found.client, 'abc'), { status: 'found', hospitalId: 'hospital-a', keyId: 'k1' });
  assert.deepEqual(found.calls, [['from', 'powerbi_keys'], ['select', 'id,hospital_id'], ['eq', 'key_hash', 'abc'], ['is', 'revoked_at', null]]);
  assert.deepEqual(await store.findPowerBiKeyInDatabase(fakeClient({ data: null, error: null }).client, 'abc'), { status: 'none' });
  assert.deepEqual(await store.findPowerBiKeyInDatabase(fakeClient({ data: null, error: { code: 'PGRST205', message: 'x' } }).client, 'abc'), { status: 'none' });
  assert.deepEqual(await store.findPowerBiKeyInDatabase(fakeClient({ data: null, error: { code: '42P01', message: 'x' } }).client, 'abc'), { status: 'none' });
  // Jiná chyba databáze se nesmí tvářit jako neplatný klíč.
  assert.deepEqual(await store.findPowerBiKeyInDatabase(fakeClient({ data: null, error: { code: '57014', message: 'timeout' } }).client, 'abc'), { status: 'error' });
  assert.ok(!store.POWERBI_KEY_COLUMNS.includes('key_hash'), 'výpis klíčů nevrací otisk');
});

test('správa klíčů: jen superadministrátor, ochrana proti CSRF, klíč jen v odpovědi na vytvoření', () => {
  const source = read('app/api/admin/powerbi-keys/route.ts');
  assert.match(source, /requireAdmin\(\)/);
  assert.match(source, /isSuperAdminRole\(auth\.user\.role\)/);
  assert.match(source, /requireHospitalIdAccess\(/);
  for (const method of ['POST', 'DELETE']) {
    const body = source.slice(source.indexOf(`export async function ${method}`));
    assert.match(body.slice(0, 200), /assertSameOrigin\(request\)/, method);
  }
  assert.match(source, /key_hash: generated\.hash/);
  assert.ok(!/key: generated\.key,\s*\n?\s*(label|hospital_id)/.test(source), 'čitelný klíč se nezapisuje do databáze');
  assert.equal((source.match(/generated\.key/g) ?? []).length, 1, 'čitelný klíč jen v odpovědi');
  assert.match(source, /revoked_at: new Date\(\)\.toISOString\(\)/);
  assert.match(source, /'Cache-Control': 'private, no-store'/);
});

test('SQL skript: jen otisk, RLS bez politik a bez práv pro klienta', () => {
  const sql = read('scripts/24-powerbi-keys.sql');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.powerbi_keys/);
  assert.match(sql, /key_hash ~ '\^\[0-9a-f\]\{64\}\$'/);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /REVOKE ALL ON public\.powerbi_keys FROM anon, authenticated/);
  assert.ok(!/CREATE POLICY/i.test(sql));
  assert.ok(!/\bkey text\b|plain/i.test(sql));
});
