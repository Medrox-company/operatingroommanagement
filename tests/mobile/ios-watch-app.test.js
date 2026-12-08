import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';

// Aplikace pro Apple Watch je přibalená k aplikaci pro iPhone a Xcode Cloud ji
// archivuje spolu s ní. App Store odmítne sestavení, ve kterém se verze hodinek
// a iPhonu liší, a hodinky vykreslí vlastní vzhled jen pro kategorii, kterou
// posílá server. Tyto testy hlídají obě vazby.
const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const project = read('ios/App/App.xcodeproj/project.pbxproj');
const watchDir = 'ios/App/Watch';
const watchSources = readdirSync(new URL(`../../${watchDir}`, import.meta.url))
  .filter(name => name.endsWith('.swift'))
  .map(name => read(`${watchDir}/${name}`))
  .join('\n');

function settingsOf(targetName) {
  const configs = [...project.matchAll(/\/\* (Debug|Release) configuration for PBXNativeTarget "([^"]+)" \*\/ = \{[\s\S]*?buildSettings = \{([\s\S]*?)\n\t\t\t\};/g)]
    .filter(match => match[2] === targetName);
  assert.equal(configs.length, 2, `cíl ${targetName} má mít konfiguraci Debug i Release`);
  return configs.map(match => match[3]);
}
const setting = (block, key) => block.match(new RegExp(`\\n\\t+${key} = ("?)([^;\\n]*?)\\1;`))?.[2];

test('projekt obsahuje cíl hodinek přibalený k aplikaci pro iPhone', () => {
  assert.match(project, /\/\* OperatingroomWatch \*\/ = \{\n\t\t\tisa = PBXNativeTarget;/);
  assert.match(project, /isa = PBXFileSystemSynchronizedRootGroup;\n\t\t\tpath = Watch;/);
  assert.match(project, /dstPath = "\$\(CONTENTS_FOLDER_PATH\)\/Watch";\n\t\t\tdstSubfolderSpec = 16;/);
  const appTarget = project.match(/504EC3031FED79650016851F \/\* App \*\/ = \{[\s\S]*?\n\t\t\};/)[0];
  assert.match(appTarget, /Embed Watch Content/);
  assert.match(appTarget, /dependencies = \(\n\t+\w+ \/\* PBXTargetDependency \*\//);
});

test('hodinky patří k aplikaci pro iPhone a mají s ní stejnou verzi', () => {
  const [appDebug, appRelease] = settingsOf('App');
  const appBundle = setting(appRelease, 'PRODUCT_BUNDLE_IDENTIFIER');
  for (const block of settingsOf('OperatingroomWatch')) {
    assert.equal(setting(block, 'SDKROOT'), 'watchos');
    assert.equal(setting(block, 'TARGETED_DEVICE_FAMILY'), '4');
    assert.equal(setting(block, 'SKIP_INSTALL'), 'YES', 'vložená aplikace se nesmí instalovat samostatně do archivu');
    assert.equal(setting(block, 'PRODUCT_BUNDLE_IDENTIFIER'), `${appBundle}.watchkitapp`);
    assert.equal(setting(block, 'INFOPLIST_KEY_WKCompanionAppBundleIdentifier'), appBundle);
    for (const key of ['MARKETING_VERSION', 'CURRENT_PROJECT_VERSION']) {
      assert.equal(setting(block, key), setting(appDebug, key), `${key} hodinek musí být stejná jako u iPhonu`);
      assert.equal(setting(block, key), setting(appRelease, key), `${key} hodinek musí být stejná jako u iPhonu`);
    }
  }
});

test('kategorie a klíče zprávy se shodují mezi serverem a hodinkami', () => {
  const serverCategory = read('lib/apns.ts').match(/APNS_ROOM_EVENT_CATEGORY = '([^']+)'/)?.[1];
  const watchCategory = watchSources.match(/static let category = "([^"]+)"/)?.[1];
  assert.ok(serverCategory);
  assert.equal(watchCategory, serverCategory);
  assert.match(read('lib/apns.ts'), /kind: event\.kind/);
  assert.match(read('lib/apns.ts'), /phaseColor: color/);
  assert.match(watchSources, /userInfo\["kind"\]/);
  assert.match(watchSources, /userInfo\["phaseColor"\]/);
  assert.match(watchSources, /WKNotificationScene\(controller: RoomNotificationController\.self, category: RoomNotificationContent\.category\)/);
});

test('neutrální barva hodinek je stejná jako u karty sálu v mobilní aplikaci', () => {
  const mobile = read('lib/mobile-room-phase-visual.ts').match(/NEUTRAL_PHASE_COLOR = '(#[\dA-F]{6})'/i)?.[1];
  assert.equal(watchSources.match(/static let neutralHex = "(#[\dA-F]{6})"/i)?.[1], mobile);
});

test('hodinky se na oprávnění ptají jen v simulátoru', () => {
  const requests = watchSources.match(/requestAuthorization/g) ?? [];
  assert.equal(requests.length, 1);
  assert.match(watchSources, /#if DEBUG && targetEnvironment\(simulator\)\n[^#]*requestAuthorization[^#]*#endif/);
});

test('ověřovací sestavení nepřepisuje SDK, aby se cíl hodinek sestavil pro watchOS', () => {
  const verify = JSON.parse(read('package.json')).scripts['ios:verify'];
  assert.doesNotMatch(verify, /-sdk /);
  assert.match(verify, /-destination 'generic\/platform=iOS Simulator'/);
});

test('každá fáze a provozní událost má na hodinkách tematickou ikonu', () => {
  const dictionary = name => {
    const body = watchSources.match(new RegExp(`static let ${name}: \\[String: String\\] = \\[([\\s\\S]*?)\\n    \\]`))?.[1];
    assert.ok(body, `chybí slovník ${name}`);
    return new Set([...body.matchAll(/"([^"]+)": "[^"]+"/g)].map(match => match[1]));
  };
  const events = dictionary('eventSymbols');
  const eventKinds = [...read('lib/push-preferences.ts').matchAll(/\['([a-z_]+)', '/g)].map(match => match[1]);
  assert.ok(eventKinds.length >= 20);
  for (const kind of eventKinds) assert.ok(events.has(kind), `událost ${kind} nemá ikonu`);

  const phases = dictionary('phaseKindSymbols');
  const phaseKinds = [...read('lib/mobile-room-phase-visual.ts').match(/MobileRoomPhaseVisualKind =([\s\S]*?);/)[1].matchAll(/'([a-z-]+)'/g)].map(match => match[1]);
  for (const kind of phaseKinds.filter(kind => kind !== 'unknown')) assert.ok(phases.has(kind), `druh fáze ${kind} nemá ikonu`);

  const configured = dictionary('configuredIconSymbols');
  const seeded = [...read('scripts/03-create-workflow-statuses.sql').matchAll(/'#[0-9A-F]{6}', '([a-z0-9-]+)'\)/gi)].map(match => match[1]);
  assert.ok(seeded.length >= 10);
  for (const icon of seeded) assert.ok(configured.has(icon), `ikona statusu ${icon} z nastavení nemá obdobu na hodinkách`);
});

test('hodinky volají jen existující trasy app/api/watch a produkční adresu mění jen ladicí sestavení v simulátoru', () => {
  const api = read(`${watchDir}/WatchAPI.swift`);
  assert.match(api, /static let productionBaseURL = URL\(string: "https:\/\/www\.operatingroom\.eu"\)!/);
  const paths = [...api.matchAll(/request\("(api\/watch\/[a-z/]+)"/g)].map(match => match[1]);
  assert.deepEqual([...new Set(paths)].sort(), ['api/watch/advance', 'api/watch/device', 'api/watch/pair/poll', 'api/watch/pair/start', 'api/watch/rooms']);
  for (const path of paths) assert.ok(existsSync(new URL(`../../app/${path}/route.ts`, import.meta.url)), `chybí trasa ${path}`);
  const overrides = watchSources.match(/WatchAPIBaseURL/g) ?? [];
  assert.ok(overrides.length >= 1);
  assert.match(api, /#if DEBUG && targetEnvironment\(simulator\)\n[^#]*forKey: "WatchAPIBaseURL"[^#]*#endif/);
  assert.equal(api.match(/forKey: "WatchAPIBaseURL"/g).length, 1, 'adresa serveru se jinde přepsat nesmí');
});

test('klíč hodinek je jen v Klíčence tohoto zařízení a přechod fáze vždy potvrzuje uživatel', () => {
  const api = read(`${watchDir}/WatchAPI.swift`);
  assert.match(api, /kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly/);
  assert.doesNotMatch(watchSources, /UserDefaults[^\n]*(token|Token)/);
  const views = read(`${watchDir}/WatchViews.swift`);
  // Jediné volání přechodu je v akci potvrzovacího dialogu.
  assert.equal((views.match(/await advance\(room\)/g) ?? []).length, 1);
  assert.match(views, /confirmationDialog\("Posunout sál\?"[\s\S]*?Button\("Potvrdit"\) \{ Task \{ await advance\(room\) \} \}/);
  assert.equal((watchSources.match(/WatchAPI\.advance\(/g) ?? []).length, 1);
  // Hodinky posílají jen sál, fázi a revizi, kterou uživatel viděl; akutní stav, pauzu ani zámek nemění.
  assert.match(api, /let body: \[String: Any\] = \["roomId": room\.id, "fromIndex": room\.stepIndex, "stateRevision": revision\]/);
});
