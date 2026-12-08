@AGENTS.md

# OPERATINGROOM — kontext projektu

Systém řízení operačních sálů. Next.js 16 (App Router, Turbopack), React 19,
TypeScript, Tailwind v4, Supabase (Postgres + RLS + realtime), mobilní obal
přes Capacitor. Provoz na operatingroom.eu. **Jazyk kódu i rozhraní: čeština**
— komentáře, popisky i commity česky.

## Pravidla, která platí vždy

- **Jen reálná data z databáze.** Žádné vymyšlené hodnoty, žádné nuly místo
  chybějících měření. Když data nejsou, řekni to v rozhraní.
- **Přiřazení personálu se čte z databáze**, ne z lokální paměti.
- **SQL skripty se nespouštějí.** Připrav je do `scripts/`, spuštění je na
  uživateli — zásah do živé databáze je totéž co nasazení.
- **Nenasazovat bez výslovného pokynu.** Práce probíhá na větvi.

## Spouštění

```bash
# Použijte verzi z .nvmrc. Pokud chybí, nainstalujte ji příkazem nvm install.
nvm use

npx tsc --noEmit -p tsconfig.json      # typová kontrola
node --test "tests/**/*.test.js"       # sada testů (npm test)
npm run build                          # nutné před nasazením
```

`npm run build` v cloudovém prostředí agenta funguje (registr npm je
dostupný). Vizuální a běhové ověření s reálnými daty musí udělat
uživatel u sebe. Netvrdit, že něco „funguje", na základě samotné typové kontroly.

## Testy mají neobvyklý tvar — čtou zdrojový kód

Sada nepoužívá Jest ani Vitest. Testy načtou `.tsx` soubor, přeloží ho
TypeScriptem a spustí vybrané funkce, nebo kontrolují zdrojový text regulárními
výrazy. Důsledky:

- **Přesun kódu mezi soubory testy rozbije.** Testy jmenovitě vytahují
  deklarace (`handlePrint`, `resolveReport`, `tabLabelMap`…) a očekávají CSS
  třídy (`timeline-commandbar`, `timeline-scheduler-shell`) v konkrétním
  souboru. Po refaktoru je nutné testy upravit společně s kódem.
- **Atrapy mají seznam povolených závislostí.** Nový import do komponenty
  shodí test hláškou `Unexpected dependency`. Doplň ho do atrapy.
- **Sada je od 7. 12. 2026 celá zelená** (0 selhání). Nové selhání je
  regrese, ne známý stav.

**Před tvrzením „nezpůsobil jsem regresi" porovnej s `main`:** pusť sadu na
`main` ve worktree a odečti selhání. Absolutní počet sám o sobě nic neříká.

## Stav repozitáře a nasazení

- Aktuální vývojová větev je `medrox_op_room_ver_0_2` (na GitHubu od
  24. 10. 2026), lokální výchozí větev je `medrox_op_room_ver_0_1`. Názvy
  dodržují konvenci uživatele `medrox_op_room_ver_0_<číslo>` a neoznačují
  verzi vydání aplikace.
- **Merge do `main` = automatické produkční nasazení** na Vercel (projekt
  `operatingroom`, doména operatingroom.eu). Push do jiné větve vytvoří jen
  náhledové nasazení chráněné přihlášením do Vercelu.
- Poslední produkční nasazení: 8. 12. 2026 z `main` (PR #205, commit
  `044ddd6`) — aplikace pro Apple Watch (vzhled upozornění, ovládání sálů).
  Vercel nasazení prošlo; `GET /api/watch/rooms` bez klíče vrací 401
  „Hodinky nejsou spárované.“, `POST /api/watch/pair/confirm` bez relace 401.
  Xcode Cloud build 33 (1.0.5) selhal na podepisování („Exporting for App
  Store Distribution failed“): identifikátor hodinek
  `operatingroom.eu.watchkitapp` nebyl v Apple Developer → Identifiers
  zaregistrovaný. Na pokyn uživatele zaregistrován (popis „Operatingroom
  Watch“, tým 2J4JJ3SYPV) a build 34 ze stejného commitu prošel; v
  TestFlightu je 1.0.5 (34) s hodinkami jako „Ready to Submit“, bez
  přiřazené skupiny testerů.
  Předtím 7. 12. 2026 z `main` (PR #204, commit
  `8494518`) — automatické ukončení úklidu po 30 min na serveru; Vercel
  nasazení prošlo, `GET /api/rooms/cleaning-auto-finish` bez tokenu vrací
  401. Týž večer na pokyn uživatele spuštěn v SQL Editoru
  `scripts/25-cleaning-auto-finish-scheduler.sql` (pg_cron úloha
  `medrox-cleaning-auto-finish`, jobid 2): první běhy 21:52 a 21:53 vrátily
  200 `{"checkedRooms":4,"finished":[],"failed":0}`. Znovu spuštěn i
  idempotentní `scripts/add-operational-thresholds.sql` — sloupce prahů už
  v produkci byly (spuštěn dříve, záznam chyběl); podmínka
  `app_settings_thresholds_positive` existuje, všechny 3 nemocnice mají
  limit úklidu 30 min. Předtím téhož dne
  PR #202 a #203 (commity `7656bde`, `85491d4`) z větve
  `medrox_op_room_ver_0_3` — nemocniční přihlášení přes Entra ID a AD FS.
  Předtím téhož dne PR #201 (commit `de2fdf1`) — iOS verze 1.0.5; Xcode Cloud build 29 prošel a je v
  TestFlightu („Ready to Submit“). Předtím téhož dne PR #200 (commit
  `3614f7f`) — údržba: knihovny aktualizované v rámci povolených verzí a
  `npm audit fix` (zbývá `tar` přes `@capacitor/cli`, jen vývojový nástroj),
  odstraněno 26 nepoužívaných souborů, sada testů celá zelená. Předtím
  téhož dne PR #199 (commit `eb12f41`) — iOS verze 1.0.2 (1.0.1 je v App Store uzavřená; Xcode Cloud
  build 26 selhal). Předtím téhož dne PR #198 (commit `9131056`) — světlý vzhled časové osy: štítek „Zbývá“ s tmavým podkladem
  a bílým písmem. Téhož dne předtím PR #197 (commit `5b048fc`) — časová osa opět od 7:00 do konce posledního statusu + 2 h
  (konec směny ji už neprodlužuje). Předtím 5. 12. 2026 (PR #196, commit
  `11726c7`) — Power BI: `GET /api/statistics/powerbi` (agregované
  statistiky, klíč na nemocnici, jen otisky) a správa klíčů v Nastavení →
  Zařízení. Otisky klíčů tří nemocnic jsou ve Vercelu v
  `POWERBI_STATISTICS_KEYS`; tabulka `powerbi_keys`
  (`scripts/24-powerbi-keys.sql`) je v produkční databázi od 5. 12. 2026
  (spuštěno v SQL Editoru se souhlasem uživatele; ověřeno RLS bez politik,
  bez práv anon/authenticated). U nemocnice Demo zůstává zneplatněný
  testovací klíč „Ověření nasazení (zneplatněno)“. Návod:
  `docs/powerbi-statistiky.md`.
- Předchozí nasazení 2. 12. 2026 (PR #195, commit `f5cbbd7`) — verze 0.2: Cliniq jako jediný mobilní vzhled (Klasický
  odstraněn), na ploše jen nová karta sálu (stará „workspace“ odstraněna),
  iOS push notifikace, Capacitor 8.6.3, Next.js 16.4.6. Obsahuje 5 migrací
  z `supabase/migrations` (push, živý stav sálů, srovnání statistik, přesčas
  ARO); uživatel před sloučením potvrdil, že jsou v produkční databázi.
  Předtím PR #193/#194 (iOS 1.0.1, iPhone jen na výšku), 25. 10. PR #192
  (tisk a PDF v rozpisu) a 24. 10. PR #190 (Next.js 16.4.3). Nasazovat jen z
  kódu, který je na GitHubu, jinak se produkce a repozitář rozejdou (stalo
  se 18. 10. ručním nasazením).
- Otevřené body revize PR #192 (Sourcery), čekají na rozhodnutí uživatele:
  stránkování podle klíče `(allocation_date, id)` místo offsetu v
  `/api/room-specialty-allocations` (souběžné smazání může při načítání
  vynechat blok do dalšího obnovení), limit 100 stránek, korelace tisků
  v plánovači.
- Cloudový agent pushuje jen do své přidělené větve; merge a nasazení dělá
  uživatel.
- `output/` a `tmp/` jsou generované soubory — necommitovat.
- **iOS (Xcode Cloud) sestavuje z `main`.** `@capacitor/ios`, `core` a
  `android` mají v `package.json` přesnou verzi. Při jejich změně je nutné na
  Macu spustit `npm run ios:sync`, v Xcode File → Packages → Resolve Package
  Versions a commitnout `ios/App/CapApp-SPM/Package.swift` i `Package.resolved`;
  jinak Xcode Cloud selže na „out-of-date resolved file“ (stalo se 24. 10. po
  posunu na 8.5.3). Hlídá to `tests/mobile/ios-package-resolved.test.js`.
- **Verze iOS (`MARKETING_VERSION` v `project.pbxproj`) musí být vyšší než
  poslední verze v App Store Connect**, a to i té nahrané mimo repozitář.
  Jinak Xcode Cloud skončí jen hláškou „Preparing build for App Store Connect
  failed“ bez dalšího popisu (žlutá varování o neregistrovaných zařízeních
  jsou neškodná). 7. 12. 2026 byla v App Store vydaná 1.0.4 (verze 1.0.2–1.0.4
  vznikly mimo repozitář), proto projekt přešel z 1.0.2 na 1.0.5 (build 29
  prošel). Číslo buildu
  přiděluje Xcode Cloud sám. Před dalším vydáním ověř verzi v App Store
  Connect → TestFlight.
- **Aplikace pro Apple Watch** (větev `medrox_op_room_ver_0_4`, v `main` od
  8. 12. 2026, PR #205): cíl `OperatingroomWatch` ve složce `ios/App/Watch`,
  identifikátor `operatingroom.eu.watchkitapp`, přibalená k aplikaci pro
  iPhone. Vlastní vzhled upozornění, která iPhone přeposílá na hodinky
  (kategorie `MEDROX_ROOM_EVENT` z `lib/apns.ts`, barva a ikona fáze z
  `workflow_statuses`, druh fáze z `mobileRoomPhaseVisual`), funguje i bez
  spárování. Vzhled podle aplikace Cvičení: černé pozadí se
  září v barvě fáze, tematická ikona, název sálu vždy na jednom řádku.
  Statusy mají ve všech nemocnicích stejná `id` (primární klíč je `id` +
  `hospital_id`) a každá nemocnice vlastní barvu: barvu a ikonu fáze vždy
  hledat i podle nemocnice (rozesílání upozornění to do 8. 12. 2026 nedělalo).
  **Ovládání z hodinek** (8. 12. 2026): hodinky ukážou šestimístný kód,
  uživatel ho zadá v aplikaci (Upozornění → Apple Watch,
  `components/WatchPairingCard.tsx`) a hodinky dostanou vlastní klíč na
  30 dní (v DB jen otisk, `scripts/26-apple-watch.sql`). Server
  (`lib/watch-server.ts`) při každém požadavku znovu ověří účet (aktivní,
  stejná role, heslo nezměněné od spárování), přístup k nemocnici a modul
  `dashboard`. Hodinky vidí přehled sálů (fáze, barva, ikona, doba fáze —
  nic o pacientech) a smí jen „Další fáze“ s potvrzením: stejná pravidla
  jako detail sálu (`lib/watch-rooms.ts`), stejný zápis
  (`lib/room-step-transition.ts`), podmíněný revizí, kterou uživatel viděl.
  Akutní stav, pauzu ani zámek hodinky nemění. Zkouška v simulátoru jen
  proti místnímu serveru se smyšlenými daty (klíč `WatchAPIBaseURL` platí
  jen v ladicím sestavení pro simulátor). Tabulky `watch_pairings` a
  `watch_devices` (`scripts/26-apple-watch.sql`) jsou v produkční databázi
  od 8. 12. 2026 (spuštěno v SQL Editoru na pokyn uživatele; ověřeno: RLS
  zapnuté bez politik, žádná práva anon/authenticated, service_role plná
  práva, 6 indexů, 0 řádků).
  Identifikátor hodinek je v Apple Developer → Identifiers zaregistrovaný
  od 8. 12. 2026 (Xcode Cloud ho sám nevytvoří).
  `MARKETING_VERSION` a
  `CURRENT_PROJECT_VERSION` musí být u hodinek stejné jako u iPhonu, hlídá to
  `tests/mobile/ios-watch-app.test.js`. Ověřovací sestavení používá
  `-destination`, ne `-sdk iphonesimulator` (ten by hodinky sestavil pro
  iPhone).

## Nespuštěné skripty

| skript | co dělá |
|---|---|
| `scripts/cleanup-anesthesiologist-column.sql` | odstranění `anesthesiologist_id`; **až po nasazení** verze, která ho nečte |
| `scripts/check-schedules-usage.sql` | pouze čtení — ověří, jestli se rozpis sálů plní |
| `scripts/check-security-grants.sql` | pouze čtení — vypíše práva a RLS politiky; podklad pro zpřísnění (audit 2026-10) |

## Domluvená rozhodnutí

- **Automatické ukončení úklidu (7. 12. 2026).** Úklid delší než práh
  nemocnice (`threshold_cleaning_warning_minutes`, výchozí 30 min) + 10 s
  se ukončí, jako by ho personál odklikl. Zapisuje jen server
  (`lib/cleaning-auto-finish-server.ts`) podmíněně podle `state_revision`;
  spouští ho plánovač v DB a pobídka z otevřené aplikace. Výpočet zápisu
  sdílí s ručním přechodem (`lib/room-step-transition.ts`). Úklid se pozná
  podle názvu fáze (`isCleaningWorkflowStatus`) — workflow statusy nemají
  příznak typu. Pauza a zámek na poslední fázi přechod blokují jako ručně.
- **Anesteziolog a lékař jsou tatáž role.** Platné pole je `doctor_id`.
  Sloupec `anesthesiologist_id` je pozůstatek vývoje, aplikace ho už nečte
  ani do něj nezapisuje; jména v něm jsou zastaralá.
- Statistiky mají devět záložek a jsou obsahově bohaté. Chybí **manažerský
  pohled**: cíle a skóre proti nim, srovnání sálů s kvartily, přesahy
  pracovní doby, teplotní mapa, skladba odborností, úplnost dat.
- Design statistik dnes stylují tři nezávislé systémy (`shared.tsx`,
  `AppCharts.tsx`, `performance-tab.css`). Sjednotit na jednu vrstvu tokenů
  a sadu primitivů.

## Mrtvý kód

Odstraněn 7. 12. 2026 se souhlasem uživatele (26 souborů, mj. starý `CalendarManager.tsx` nahrazený
`ScheduleCalendarManager.tsx`, `TimelineHistory`, `statistics-helpers`,
`EmailTemplate`, `FlowMapView`, `components/ui/index.ts` s `Tooltip` a
`DropdownMenu`). Kdyby bylo něco potřeba, je v historii gitu před tímto datem.

## Přístupnost

Rozhraní se čte z provozní vzdálenosti. Kontrast textu minimálně 4,5:1
(nad černou to znamená bílou s krytím alespoň 50 %), písmo nejméně 9 px,
zásahové plochy 44 px.
