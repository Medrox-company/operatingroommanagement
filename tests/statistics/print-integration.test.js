import { readCzechPresentationFile } from '../helpers/presentation-source.js';
import { LocalizedFunction } from '../helpers/localized-function.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import { roomScope } from './load-room-scope.js';

// Exercise the real module callbacks with explicit dependencies. These tests
// cover report selection and value forwarding, not React scheduling or PDF layout.
const source = readCzechPresentationFile(new URL('../../components/StatisticsModule.tsx', import.meta.url), 'utf8');
const parsed = ts.createSourceFile('StatisticsModule.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

function initializer(name) {
  let result;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === name) {
      assert.equal(result, undefined, `Expected one declaration of ${name}`);
      result = node.initializer;
    }
    ts.forEachChild(node, visit);
  }
  visit(parsed);
  assert.ok(result, `Missing declaration ${name}`);
  return result;
}

function loadExpression(node, scope = {}) {
  const { outputText } = ts.transpileModule(`exports.value = (${node.getText(parsed)});`, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new LocalizedFunction('exports', ...Object.keys(scope), outputText)(exports, ...Object.values(scope));
  return exports.value;
}

const tabLabelMap = loadExpression(initializer('tabLabelMap'));
const periodLabelMap = loadExpression(initializer('periodLabelMap'));
const labels = ['Přehled', 'Finance', 'Nastavení sazby', 'Sály', 'Fáze', 'Výkonnost', 'Notifikace', 'Zařízení'];
const payload = marker => ({ context: marker, metrics: [], sections: [] });
const phaseFilter = {};
new LocalizedFunction('exports', ts.transpileModule(readCzechPresentationFile(new URL('../../lib/statistics-phase-filter.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText)(phaseFilter);

function printer(overrides = {}) {
  const opened = [];
  const exported = [];
  const errors = [];
  let overviewBuilds = 0;
  const overview = payload('CURRENT OVERVIEW');
  const reports = Object.fromEntries(Object.keys(tabLabelMap).map(tab => [tab, payload(tab)]));
  const scope = {
    tab: 'finance', period: 'týden', tabLabelMap, periodLabelMap,
    reportData: { current: reports }, isStatisticsLoading: false, statisticsError: undefined,
    specialtySchedule: { allocations: [], departments: [] }, specialtyScheduleError: undefined,
    isMobileViewport: true, activeReportView: undefined,
    performance: { isLoading: false, error: null },
    dayHistoryCoverageStart: '2026-08-14T10:00:00.000Z',
    activeHospital: { hospital_name: 'Nemocnice Žďár', hospital_short_name: 'NŽ' },
    setPrintError: error => errors.push(error),
    buildOverviewReport: () => { overviewBuilds += 1; return overview; },
    openStatisticsPrintReport: (...args) => opened.push(args),
    downloadStatisticsCsv: (...args) => exported.push(args),
    ...overrides,
  };
  scope.activeReportLabel = overrides.activeReportLabel ?? tabLabelMap[scope.tab];
  // Tisk i CSV stojí na týchž dvou pomocnících — načítáme je z modulu, ne
  // jako atrapy, aby test pokrýval skutečné rozhodování o připravenosti dat.
  scope.resolveReport = loadExpression(initializer('resolveReport'), scope);
  scope.reportMetadata = loadExpression(initializer('reportMetadata'), scope);
  const print = loadExpression(initializer('handlePrint'), scope);
  const exportCsv = loadExpression(initializer('handleExportCsv'), scope);
  const exportDay = loadExpression(initializer('handleDayExport'), scope);
  return { print, exportCsv, exportDay, opened, exported, errors, reports, overview, overviewBuilds: () => overviewBuilds };
}

test('the exact local calendar filter labels both PDF and CSV instead of the outer rolling period', () => {
  const fixture = printer({ tab: 'vykonnost' });
  fixture.reports.vykonnost.periodLabel = '7. září 2026 · Europe/Prague · kalendářní den';
  fixture.print();
  fixture.exportCsv();
  assert.equal(fixture.opened[0][1].periodLabel, fixture.reports.vykonnost.periodLabel);
  assert.equal(fixture.exported[0][1].periodLabel, fixture.reports.vykonnost.periodLabel);
});

test('desktop overview exports the selected day view without relying on the specialty schedule', () => {
  const startMs = +new Date(2026, 8, 10, 7);
  for (const [view, label] of [['rooms', 'Sály'], ['summary', 'Souhrn dne'], ['metrics', 'Časové metriky'], ['errors', 'Chybné zadání']]) {
    const report = { ...payload(label), view, periodLabel: '10. září 2026 · 07:00–07:00' };
    const fixture = printer({
      tab: 'prehled', isMobileViewport: false, specialtySchedule: null,
      activeReportView: { value: view, label }, activeReportLabel: `Přehled · ${label}`,
      dayCourseBounds: { startMs },
      operationalDayKey: date => {
        assert.equal(date.getTime(), startMs);
        return '2026-09-10';
      },
      buildDayViewReport: () => report,
    });
    fixture.print();
    fixture.exportCsv();
    assert.equal(fixture.overviewBuilds(), 0);
    for (const [[result, metadata]] of [fixture.opened, fixture.exported]) {
      assert.equal(result, report);
      assert.equal(metadata.tabLabel, `Přehled · ${label}`);
      assert.equal(metadata.periodLabel, report.periodLabel);
      assert.equal(metadata.filename, `Statistiky_prehled_${view}_2026-09-10`);
    }
  }
});

test('a section change cannot export an older committed section of the same tab', () => {
  const fixture = printer({
    tab: 'saly', isMobileViewport: false, activeReportView: { value: 'rooms', label: 'Sály' },
    reportData: { current: { saly: { ...payload('OLD PHASES'), view: 'phases' } } },
  });
  fixture.print();
  fixture.exportCsv();
  assert.equal(fixture.opened.length, 0);
  assert.equal(fixture.exported.length, 0);
  assert.match(fixture.errors[0], /ještě nejsou připravena/);
});

test('Export dne uses the selected operating day independently of the active section and mobile rolling report', () => {
  const start = new Date(2026, 8, 10, 7);
  const report = { ...payload('DAY'), view: 'all', periodLabel: '10. září 2026 · 07:00–07:00', requiredHistoryFrom: start.toISOString() };
  for (const isMobileViewport of [false, true]) {
    const fixture = printer({ tab: 'prehled', isMobileViewport, specialtySchedule: null,
      activeReportView: isMobileViewport ? undefined : { value: 'errors', label: 'Chybné zadání' },
      metricsDay: start, dayExportDate: '2026-09-10', timelineDateKey: date => date.toISOString().slice(0, 10),
      dayCourseBounds: { startMs: +start }, operationalDayKey: () => '2026-09-10',
      buildDayViewReport: view => { assert.equal(view, 'all'); return report; },
    });
    fixture.exportDay('pdf');
    fixture.exportDay('csv');
    assert.equal(fixture.overviewBuilds(), 0);
    for (const [[result, metadata]] of [fixture.opened, fixture.exported]) {
      assert.equal(result, report);
      assert.equal(metadata.tabLabel, 'Statistiky dne');
      assert.equal(metadata.periodLabel, report.periodLabel);
      assert.equal(metadata.filename, 'Statistiky_dne_2026-09-10');
    }
  }
});

test('registry cleanup cannot remove a newer report or another tab', () => {
  const reportData = { current: {} };
  const callback = initializer('registerReport');
  assert.ok(ts.isCallExpression(callback));
  const register = loadExpression(callback.arguments[0], { reportData });
  const oldReport = payload('old finance');
  const newReport = payload('new finance');
  const deviceReport = payload('devices');
  const cleanupOld = register('finance', oldReport);
  const cleanupNew = register('finance', newReport);
  const cleanupDevice = register('zarizeni', deviceReport);
  cleanupOld();
  assert.equal(reportData.current.finance, newReport);
  assert.equal(reportData.current.zarizeni, deviceReport);
  cleanupNew();
  assert.equal('finance' in reportData.current, false);
  assert.equal(reportData.current.zarizeni, deviceReport);
  const cleanupLoading = register('zarizeni', null);
  cleanupDevice();
  assert.equal(reportData.current.zarizeni, null);
  cleanupLoading();
  assert.deepEqual(reportData.current, {});
});

test('all eight tab handlers open exactly the active payload with current metadata', () => {
  assert.deepEqual(Object.values(tabLabelMap), labels);
  for (const [tab, label] of Object.entries(tabLabelMap)) {
    const fixture = printer({ tab });
    fixture.print();
    assert.equal(fixture.opened.length, 1);
    const [report, metadata] = fixture.opened[0];
    assert.equal(report, tab === 'prehled' ? fixture.overview : fixture.reports[tab]);
    assert.equal(fixture.overviewBuilds(), tab === 'prehled' ? 1 : 0);
    assert.equal(metadata.tabLabel, label);
    assert.equal(metadata.periodLabel, tab === 'vykonnost' ? 'Posledních 12 kalendářních měsíců' : periodLabelMap['týden']);
    assert.equal(metadata.hospitalName, 'Nemocnice Žďár');
    assert.ok(metadata.generatedAt instanceof Date);
    assert.match(metadata.filename, new RegExp(`^Statistiky_${tab}_\\d{4}-\\d{2}-\\d{2}$`));
    assert.deepEqual(fixture.errors, [null]);
  }
  assert.equal(initializer('handleExportPdf').getText(parsed), 'handlePrint');
});

test('performance report follows its own history loading state, not unrelated statistics sources', () => {
  const independent = printer({
    tab: 'vykonnost',
    isStatisticsLoading: true,
    statisticsError: 'Jiná statistická data nejsou dostupná.',
  });
  independent.print();
  assert.equal(independent.opened.length, 1);
  assert.deepEqual(independent.errors, [null]);

  const loading = printer({ tab: 'vykonnost', performance: { isLoading: true, error: null } });
  loading.print();
  assert.equal(loading.opened.length, 0);
  assert.match(loading.errors[0], /ještě načítají/);

  const failed = printer({ tab: 'vykonnost', performance: { isLoading: false, error: 'Historie se nenačetla.' } });
  failed.exportCsv();
  assert.equal(failed.exported.length, 0);
  assert.match(failed.errors[0], /Data se nepodařilo úplně načíst/);
});

test('source errors block only dependent tabs, so missing Devices permission cannot block other reports', () => {
  const reportSources = loadExpression(initializer('reportSources'));
  const affectedTabs = {
    statusHistory: ['prehled', 'finance', 'saly', 'faze', 'notifikace'],
    dayHistory: ['prehled', 'finance', 'saly'],
    notifications: ['finance', 'notifikace'],
    devices: ['zarizeni'],
  };
  assert.deepEqual(reportSources.sazby, [], 'Rates do not require activity or device data');
  for (const [failedSource, blockedTabs] of Object.entries(affectedTabs)) {
    const reportSourceErrors = { statusHistory: null, dayHistory: null, notifications: null, devices: null };
    reportSourceErrors[failedSource] = `Zdroj ${failedSource} se nepodařilo načíst.`;
    for (const tab of Object.keys(tabLabelMap)) {
      const needsWorkflow = loadExpression(initializer('needsWorkflow'), { tab });
      const statisticsError = loadExpression(initializer('statisticsError'), { reportSources, reportSourceErrors, tab, needsWorkflow, workflowError: null });
      const blocked = blockedTabs.includes(tab);
      assert.equal(statisticsError, blocked ? reportSourceErrors[failedSource] : null, `${failedSource} → ${tab}`);
      const fixture = printer({ tab, statisticsError });
      fixture.print();
      assert.equal(fixture.opened.length, blocked ? 0 : 1, `${tab} print eligibility after ${failedSource} failure`);
      if (blocked) assert.match(fixture.errors[0], /Data se nepodařilo úplně načíst/);
    }
  }
  const reportSourceErrors = Object.fromEntries(Object.keys(affectedTabs).map(key => [key, 'Nedostupný zdroj']));
  assert.equal(loadExpression(initializer('statisticsError'), { reportSources, reportSourceErrors, tab: 'sazby', needsWorkflow: false, workflowError: null }), null);
});

test('workflow loading and failures block only reports that depend on phase definitions', () => {
  const reportSources = loadExpression(initializer('reportSources'));
  const reportSourceErrors = { statusHistory: null, dayHistory: null, notifications: null, devices: null };
  const reportSourceLoading = { statusHistory: false, dayHistory: false, notifications: false, devices: false };
  for (const tab of Object.keys(tabLabelMap)) {
    const needsWorkflow = loadExpression(initializer('needsWorkflow'), { tab });
    const blocked = ['prehled', 'saly', 'faze'].includes(tab);
    assert.equal(needsWorkflow, blocked);
    const statisticsError = loadExpression(initializer('statisticsError'), {
      reportSources, reportSourceErrors, tab, needsWorkflow, workflowError: 'Definice fází se nepodařilo načíst.',
    });
    assert.equal(statisticsError, blocked ? 'Definice fází se nepodařilo načíst.' : null);
    const isStatisticsLoading = loadExpression(initializer('isStatisticsLoading'), {
      reportSources, reportSourceLoading, tab, needsWorkflow, workflowLoading: true,
    });
    assert.equal(isStatisticsLoading, blocked);
    for (const state of [{ statisticsError }, { isStatisticsLoading }]) {
      const fixture = printer({ tab, ...state });
      fixture.print();
      fixture.exportCsv();
      assert.equal(fixture.opened.length, blocked ? 0 : 1, `${tab}: print requires its own workflow definitions only`);
      assert.equal(fixture.exported.length, blocked ? 0 : 1, `${tab}: CSV uses the same readiness gate`);
    }
  }
});

test('loading, source errors, missing reports and null reports block preview creation', () => {
  for (const overrides of [
    { isStatisticsLoading: true },
    { statisticsError: new Error('Unavailable') },
    { reportData: { current: {} } },
    { reportData: { current: { finance: null, saly: payload('inactive') } } },
  ]) {
    const fixture = printer(overrides);
    fixture.print();
    assert.equal(fixture.opened.length, 0);
    assert.equal(fixture.overviewBuilds(), 0);
    assert.equal(fixture.errors.length, 1);
    assert.equal(typeof fixture.errors[0], 'string');
    assert.ok(fixture.errors[0].length > 20);
  }
});

test('an empty valid report remains printable and popup failures surface to the user', () => {
  const empty = payload('No matching rows');
  const fixture = printer({ reportData: { current: { finance: empty } }, activeHospital: { hospital_short_name: 'NŽ' } });
  fixture.print();
  assert.equal(fixture.opened[0][0], empty);
  assert.equal(fixture.opened[0][1].hospitalName, 'NŽ');
  const failed = printer({ openStatisticsPrintReport: () => { throw new Error('Povolte náhled reportu.'); } });
  failed.print();
  assert.deepEqual(failed.errors, [null, 'Povolte náhled reportu.']);
});

test('reports requiring historical coverage block missing or too-old data, but accept the loaded boundary', () => {
  const requiredHistoryFrom = '2026-08-14T10:00:00.000Z';
  const report = { ...payload('Requires a complete selected day'), requiredHistoryFrom };
  for (const [dayHistoryCoverageStart, allowed] of [
    [null, false],
    ['2026-08-14T10:00:00.001Z', false],
    [requiredHistoryFrom, true],
    ['2026-08-14T09:59:59.999Z', true],
  ]) {
    const fixture = printer({ reportData: { current: { finance: report } }, dayHistoryCoverageStart });
    fixture.print();
    assert.equal(fixture.opened.length, allowed ? 1 : 0);
    if (!allowed) assert.match(fixture.errors[0], /mimo úplně načtenou historii/);
  }
});

function overviewFixture(overrides = {}) {
  const rooms = Array.from({ length: 15 }, (_, index) => ({ id: `room-${index}`, name: `Sál č. ${index + 1}` }));
  const scope = {
    period: 'týden', periodLabelMap, rooms,
    statisticsPhaseFilterNote: phaseFilter.statisticsPhaseFilterNote, excludeShortPhases: false,
    STATISTICS_ROOM_SCOPE_NOTE: roomScope.STATISTICS_ROOM_SCOPE_NOTE,
    totalOps: 17, hasPeriodCapacity: true, avgUtil: 61, busyCount: 3, freeCount: 12,
    overviewPeriodRoomRows: rooms.map((room, index) => ({ ...room, operations: 12 + index, utilization: 77 + index })),
    specialtyCounts: Array.from({ length: 9 }, (_, index) => ({ label: `Obor ${index + 1}`, count: index })),
    dbStats: { operationsByDay: Object.fromEntries(Array.from({ length: 12 }, (_, index) => [`2026-09-${String(12 - index).padStart(2, '0')}`, 12 - index])) },
    intervalCompare: ['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne'].map((t, v) => ({ t, v })),
    ...overrides,
  };
  return { report: loadExpression(initializer('buildOverviewReport'), scope)(), scope };
}

test('Overview summary and historical report share clipped phase shares with a 100 percent total', () => {
  const dayPhases = {};
  new LocalizedFunction('exports', ts.transpileModule(readCzechPresentationFile(new URL('../../lib/statistics-day-phases.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText)(dayPhases);
  const start = new Date(2026, 8, 10, 7);
  const end = new Date(2026, 8, 11, 7);
  const room = { id: 'measured-room' };
  const history = [
    { id: 'phase-a', operating_room_id: room.id, event_type: 'step_change', timestamp: new Date(2026, 8, 10, 8).toISOString(), duration_seconds: 3600, step_name: 'A' },
    { id: 'phase-b', operating_room_id: room.id, event_type: 'step_change', timestamp: new Date(2026, 8, 10, 9).toISOString(), duration_seconds: 3600, step_name: 'B' },
    { id: 'phase-c', operating_room_id: room.id, event_type: 'step_change', timestamp: new Date(2026, 8, 11, 8).toISOString(), duration_seconds: 7200, step_name: 'C' },
    { id: 'idle', operating_room_id: room.id, event_type: 'step_change', timestamp: new Date(2026, 8, 10, 7).toISOString(), duration_seconds: 86400, step_name: 'Sál připraven' },
  ];
  const memo = fn => fn();
  const summary = loadExpression(initializer('dayPhaseSummary'), {
    useMemo: memo, // Atrapa doplňuje jen hodiny; volby z aplikace (pauzy) zachovává.
    statisticsDayPhaseSummary: (events, rooms, steps, bounds, options) => dayPhases.statisticsDayPhaseSummary(events, rooms, steps, bounds, { ...options, now: end }),
    dayHistory: history, dayRooms: [room], WORKFLOW_STEPS: [], dayBounds: () => ({ start, end }), metricsDay: start, dayPhasePauses: undefined,
  });
  // A known completion can end after the selected day, while only its overlap counts.
  // Allow that completion's timestamp in the shared helper's clock.
  const completeSummary = dayPhases.statisticsDayPhaseSummary(history, [room], [], { start, end }, { now: new Date(2026, 8, 11, 12) });
  assert.equal(summary.totalMilliseconds, 7200000);
  assert.equal(completeSummary.totalMilliseconds, 10800000);
  const rings = loadExpression(initializer('dayPhaseRings'), {
    useMemo: memo, dayPhaseSummary: completeSummary, fmtDurationMin: min => `${min} min`,
  });
  const note = loadExpression(initializer('dayPhaseNote'), { dayPhaseSummary: completeSummary });
  const selectedDayReport = loadExpression(initializer('buildDayViewReport'), {
    metricsDay: start, dayView: 'summary', dayCourseBounds: { startMs: +start, endMs: +end },
    dayStats: { totalOps: 5, openRooms: 1, avgUtil: 42, activeRooms: 1 },
    dayRooms: [room], dayCourseRooms: [room], dayMetricsRows: () => [],
    dayPhaseRings: rings, dayPhaseNote: note, dayEntryErrors: [], operationPhaseColumns: [],
    STATISTICS_ROOM_SCOPE_NOTE: roomScope.STATISTICS_ROOM_SCOPE_NOTE,
    buildStatisticsDayReport: inputs => inputs,
  })();
  assert.equal(rings.reduce((total, phase) => total + phase.percent, 0), 100);
  assert.deepEqual(selectedDayReport.phaseShares, rings);
  assert.equal(selectedDayReport.phaseNote, note);
  assert.match(note, /součet 100 %/);
  assert.match(note, /bez určené pracovní doby/);
  assert.match(source, /\{dayPhaseNote\}/, 'The visible summary uses the same explanation as the report');
});

test('mobile Overview exports its rolling period without the desktop day sections', () => {
  const { report, scope } = overviewFixture();
  assert.equal(report.periodLabel, periodLabelMap['týden']);
  assert.equal(report.requiredHistoryFrom, undefined);
  assert.equal(report.timeline, undefined);
  assert.equal(report.metrics.find(metric => metric.label === 'Výkony').value, 17);
  assert.equal(report.metrics.find(metric => metric.label === 'Využití').value, '61 %');
  const section = title => report.sections.find(item => item.title === title);
  assert.deepEqual(section('Souhrn za období').rows[0], ['Sál č. 1', 12, '77 %']);
  assert.equal(section('Souhrn za období').rows.length, 15);
  assert.deepEqual(section('Výkony podle oborů').rows, scope.specialtyCounts.map(({ label, count }) => [label, count]));
  assert.deepEqual(section('Dokončené výkony podle dne').rows.map(row => row[1]), Array.from({ length: 12 }, (_, index) => index + 1));
  assert.deepEqual(section('Průměrný počet výkonů podle dne v týdnu').rows, scope.intervalCompare.map(day => [day.t, day.v]));
  assert.doesNotMatch(JSON.stringify(report), /Chybná zadání|denní detail|Fáze vybraného výkonu|Nouzový režim/);
  assert.equal(overviewFixture({ hasPeriodCapacity: false }).report.metrics.find(metric => metric.label === 'Využití').value, '—');
  const daily = overviewFixture({ period: 'den' }).report;
  assert.match(daily.sections[0].description, /posledních 24 hodin; využití se vztahuje k aktuálnímu provoznímu dni od 07:00/);
});

test('Overview report callback has no current clinical-state access and documents the active measurement filter', () => {
  const callback = initializer('buildOverviewReport');
  const forbidden = new Set(['status', 'isEmergency', 'isLocked', 'isPaused', 'currentStepIndex', 'staff', 'currentPatient']);
  const accesses = [];
  function visit(node) {
    if (ts.isPropertyAccessExpression(node) && forbidden.has(node.name.text)) accesses.push(node.getText(parsed));
    if (ts.isCallExpression(node) && ['roomStatusLabel', 'roomStatusColor'].includes(node.expression.getText(parsed))) accesses.push(node.getText(parsed));
    ts.forEachChild(node, visit);
  }
  visit(callback);
  assert.deepEqual(accesses, []);
  for (const excludeShortPhases of [false, true]) {
    const { report } = overviewFixture({ excludeShortPhases, roomStatusLabel: () => assert.fail('A historical report must not read the current status') });
    assert.ok(report.context.includes(phaseFilter.statisticsPhaseFilterNote(excludeShortPhases)));
  }
});

test('print shortcut routes Ctrl/Cmd+P to the latest handler without hijacking unrelated keys', () => {
  let calls = 0;
  let prevented = 0;
  const printHandlerRef = { current: () => { calls += 1; } };
  const shortcut = loadExpression(initializer('onPrintShortcut'), { printHandlerRef });
  const event = overrides => ({ key: 'p', ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => { prevented += 1; }, ...overrides });
  shortcut(event({ ctrlKey: true }));
  shortcut(event({ metaKey: true, key: 'P' }));
  assert.equal(calls, 2);
  assert.equal(prevented, 2);
  printHandlerRef.current = () => { calls += 10; };
  shortcut(event({ metaKey: true }));
  assert.equal(calls, 12);
  for (const unrelated of [event({}), event({ ctrlKey: true, key: 's' }), event({ ctrlKey: true, altKey: true })]) shortcut(unrelated);
  assert.equal(calls, 12);
  assert.equal(prevented, 3);
});

test('CSV export uses the same readiness checks and metadata as printing', () => {
  // Export nesmí obejít kontroly, které brání tisku nedopočítaných dat —
  // jinak by z aplikace odešel soubor s tichými nulami místo chybějících hodnot.
  for (const [tab, label] of Object.entries(tabLabelMap)) {
    const fixture = printer({ tab });
    fixture.exportCsv();
    assert.equal(fixture.exported.length, 1);
    const [report, metadata] = fixture.exported[0];
    assert.equal(report, tab === 'prehled' ? fixture.overview : fixture.reports[tab]);
    assert.equal(metadata.tabLabel, label);
    assert.equal(metadata.periodLabel, tab === 'vykonnost' ? 'Posledních 12 kalendářních měsíců' : periodLabelMap['týden']);
    assert.match(metadata.filename, new RegExp(`^Statistiky_${tab}_\\d{4}-\\d{2}-\\d{2}$`));
    assert.deepEqual(fixture.errors, [null]);
  }

  const loading = printer({ isStatisticsLoading: true });
  loading.exportCsv();
  assert.equal(loading.exported.length, 0);
  assert.match(loading.errors[0], /ještě načítají/);
  assert.match(loading.errors[0], /zkuste export znovu/, 'Hláška pojmenuje akci, kterou uživatel spustil');

  const broken = printer({ statisticsError: 'Zdroj se nepodařilo načíst.' });
  broken.exportCsv();
  assert.equal(broken.exported.length, 0);
  assert.match(broken.errors[0], /Data se nepodařilo úplně načíst/);

  const stale = printer({
    tab: 'saly',
    dayHistoryCoverageStart: '2026-09-01T05:00:00.000Z',
    reportData: { current: { saly: { context: 'saly', metrics: [], sections: [], requiredHistoryFrom: '2026-07-01T05:00:00.000Z' } } },
  });
  stale.exportCsv();
  assert.equal(stale.exported.length, 0);
  assert.match(stale.errors[0], /mimo úplně načtenou historii/);

  const failing = printer({ downloadStatisticsCsv: () => { throw new Error('Zápis souboru selhal.'); } });
  failing.exportCsv();
  assert.deepEqual(failing.errors, [null, 'Zápis souboru selhal.']);
});
