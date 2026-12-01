# iOS oznámení — 28. 10. 2026

## Dodané chování

Upozornění v existující přihlášené aplikaci umožňují pro každý sál samostatně vybrat fáze z konfigurace nemocnice a provozní události. Nastavení je vázané na účet, nemocnici a instalaci. Sdílená role neznamená sdílené nastavení telefonů. Webový prohlížeč může uložit vlastní výběr; do iPhonu se nepřenáší. Tato implementace je pro nativní aplikaci Capacitor, nikoli web push pro Safari.

Uživatel povoluje oznámení vlastním tlačítkem. Odhlášení zařízení odpojí; přepnutí účtu atomicky vypne předchozího příjemce. Platnost odběru končí s přihlášením (7 dní, po otevření přihlášené aplikace se obnoví). Změna hesla, role, odebrání členství nebo modulu se kontrolují i při doručování. Obnova registrace na pozadí nesmí přepsat nově uložená pravidla ani opět zapnout vypnutý odběr.

Kliknutí na oznámení otevírá sál pouze v aktuální oprávněné nemocnici. Zamčená obrazovka dostává jen název sálu a obecný typ události, nikdy jméno pacienta, zprávu na sál ani vlastní důvod zpoždění. Pozdní příchody se oznamují po jejich ručním nahlášení. Časové události zjišťuje server i při zavřené aplikaci. Pracovní doba se vyhodnocuje v Europe/Prague podle rozvrhu dne zahájení výkonu, včetně směny přes půlnoc.

## Databáze

Migrace `20261028113532_ios_device_push_notifications.sql` byla aplikována do projektu `krljrxescufmdtfvlaqm` a zapsaná do historie migrací. Přidává izolované tabulky `push_devices`, `push_events`, `push_deliveries`, soukromé zachycení událostí a serverové funkce. RLS a odebrané granty nepovolují klientům číst tokeny ani ovládat frontu. Nové triggery při chybě upozornění nezablokují klinickou změnu. Nemění existující klinické záznamy.

Fronta má jednorázové nároky s dvouminutovým pronájmem, nejvýše 5 pokusů a dobu platnosti události 5 minut. Události se čistí po 7 dnech. APNs kolaps omezuje opakování téže události; síť nemůže garantovat exactly-once ani potvrdit zobrazení člověku. Jedna dávka zpracuje nejvýše 30 oznámení s paralelismem 5; sledujte nevyřízenou frontu a při větším počtu odběratelů upravte kapacitu. APNs přijetí není potvrzení zobrazení na telefonu.

## Apple klíč uložen; spuštění doručování čeká

1. Po výslovném potvrzení uživatele byl vytvořen a stažen klíč **Medrox Operatingroom Push** (`UCZMSYHU8Q`), jen APNs, **Production**, **Topic Specific: operatingroom.eu**, tým `2J4JJ3SYPV`. Zkontrolován formát EC P-256. Soubor `.p8` je zálohovaný v ignorované `.local-secrets/apns/`, adresáře mají oprávnění 0700, klíč 0600; původní stažená kopie na ploše má také 0600. Hodnota byla uložena přímo ze souboru do Vercelu bez vypsání do chatu. Klíč nepatří do repozitáře ani mobilního balíčku.
2. Push Notifications u explicitního App ID `operatingroom.eu` ověřeno v Apple Developer jako zapnuté. Obnovit distribuční profil při novém podepsaném sestavení. Xcode projekt již má Push Notifications capability, APNs delegate a `aps-environment`: Debug development / Release production. Nová verze musí projít podepsaným sestavením a TestFlight/App Store; samotná aktualizace webu instalovaný nativní plugin nepřidá.
3. V projektu Vercel `operatingroom` (`prj_hxS8ADbM0R37UjYJzNkDi99Hfr1f`) je všech sedm proměnných uložených jako **Production Secret**. `PUSH_NOTIFICATIONS_ENABLED=false` ponechává doručování vypnuté. Při dokončení aktivace použít tyto serverové proměnné; žádná nesmí mít prefix `NEXT_PUBLIC_` nebo `VITE_`. Klíč a prostředí musí odpovídat aplikaci. Produkční topic-specific klíč nepoužívat proti sandboxu. Debug zařízení potřebuje samostatný sandbox klíč/backend nebo produkčně podepsaný TestFlight build.
4. Nasadit ověřený backend s `/api/notifications/push/device` a `/api/notifications/push/dispatch`. Až po kontrole rozsahu celé pracovní kopie; tato funkce sama neznamená souhlas s publikováním všech jiných rozpracovaných změn.
5. Ve stejném Supabase projektu spustit `supabase/operations/enable_ios_push_scheduler.sql` přes chráněné připojení. Vyžaduje shodný `PUSH_DISPATCH_SECRET`. Používá Vault pro šifrované uložení a pg_cron/pg_net pro volání pevné serverové adresy jednou za minutu. Scheduler zatím nebyl spuštěn. Při jeho použití je běžné zpoždění až přibližně minuta plus doručení Apple. Prověřit odpověď HTTP 200 a stav úlohy, ne pouze existenci cronu.
6. Nastavit `PUSH_NOTIFICATIONS_ENABLED=true` až při dokončeném nastavení. Ověřit skutečný iPhone: přihlášení → Upozornění → sál 5 / Ukončení výkonu + hygiena → uložit → povolit. Zavřít aplikaci a na testovacím sále provést vybrané události. Ověřit výběr jiného sálu, přepnutí účtu, odhlášení, zvuk, kliknutí i odmítnuté systémové oprávnění. Během dosavadního ověření se žádná skutečná APNs zpráva neposílala.

Serverové proměnné (hodnoty nevkládat do dokumentace):

- `APNS_KEY_ID`: desetimístné ID vytvořeného klíče.
- `APNS_TEAM_ID=2J4JJ3SYPV`.
- `APNS_BUNDLE_ID=operatingroom.eu`.
- `APNS_ENVIRONMENT=production` (sandbox jen oddělený vývoj).
- `APNS_PRIVATE_KEY`: obsah PKCS#8 EC P-256 `.p8`, PEM s novými řádky nebo escaped `\n`.
- `PUSH_DISPATCH_SECRET`: náhodné tajemství nejméně 32 znaků, shodné na serveru a ve Vault.
- `PUSH_NOTIFICATIONS_ENABLED=true`: výslovný finální přepínač; jinak odesílání selže zavřené.

## Oprava obnovy odběru

Doplňující migrace `20261028163439_preserve_ios_push_subscription_on_refresh.sql` byla po transakčních testech aplikována a zapsána do historie. Běžná obnova registrace zachovává čas uživatelské změny, zapnutí i preference a při prázdném tokenu nevymaže existující registraci. Ověřeno zachování události zařazené před otevřením aplikace a závod staré obnovy s novým zapnutím i vypnutím. Původní aplikovaná migrace zůstala beze změny.

## Vypnutí a ověření

Okamžité vypnutí: `PUSH_NOTIFICATIONS_ENABLED=false` na serveru a obnovení nasazení. Scheduler lze zastavit `select cron.unschedule('medrox-ios-push-dispatch');`. To zachová uživatelské preference. Při kompromitaci klíč odvolat u Apple a nahradit tajemství na serveru.

`tests/push/ios-push.test.js` pokrývá validaci, autorizaci, token proof, ES256, minimální payload a odpovědi APNs. `tests/push/database.integration.sql` spouštět pouze uvnitř BEGIN/ROLLBACK s ON_ERROR_STOP. Používá náhodného syntetického tenanta, ověřuje i revokaci a závod obnovy nastavení; žádná data po testu nezůstávají. Provedeno na skutečném Postgresu před aplikací přesné migrace. Bez Apple klíče, aktivního serveru, scheduleru a nového podepsaného iOS buildu nelze doručování označit za zprovozněné.

Závěrečné ověření: `npm run typecheck`, produkční Next.js build, mobilní Vite build + Capacitor sync a Xcode simulator build prošly. Regresní sada: 1374 úspěšných testů, 1 volitelný test spuštěný samostatně (všech jeho 7 kontrol prošlo). Nových 13 push testů je součástí této sady. 21st review: pouze 4 informační upozornění na fallback barvy, žádná automatická oprava. Kontrola React: efekty mají odstranění listenerů/abort, formulář je oddělený klíčem účet+nemocnice, nastavovací stránka se načítá až při otevření. Prohlížečem ověřeno skutečné uložení a znovunačtení sálu 5 se dvěma událostmi a mobilní rozložení 393 × 852. Skutečné APNs doručení, podpis distribučním profilem a vizuální světlý režim dosud nejsou ověřené.


## Aktivace 2026-10-29

Server nasazen a povýšen na produkci: `dpl_4XFy7pRZXLvArKGNnntenwpnSZFn`. `PUSH_NOTIFICATIONS_ENABLED=true`. Ověřeno autorizované volání veřejné domény HTTP 200 (`ready=true`, nulová fronta) a odmítnutí nepřihlášeného přístupu HTTP 401. Scheduler `medrox-ios-push-dispatch` běží každou minutu; ověřeny skutečné HTTP 200 odpovědi, ne jen existence úlohy. Tajemství je ve Vault.

Nasazena izolovaná kopie základního commitu `4fa356344da5aae92373b35601592bf9ef0b6345` s push integrací a závislými opravami původního/Cliniq vzhledu a mobilního textu. Ostatní rozpracované změny plánování/3D nebyly publikovány. Zdrojový archiv bez tajemství a manifest: `output/releases/ios-push-2026-10-29/`. Produkční build prošel; 1399 testů prošlo, volitelných 7 kontrol prošlo samostatně.

Obnoven distribuční profil s `aps-environment=production`. Podepsaná iOS verze **1.0.2 (23)** úspěšně nahrána do App Store Connect; Apple ji zpracovává. Veřejné vydání App Store zatím nebylo odesláno. Skutečné doručení na iPhone není potvrzeno: zatím žádné aktivované zařízení. Následuje TestFlight, povolení oznámení na telefonu a kontrolovaný test.

### TestFlight pozvánka

Apple dokončil zpracování verze 1.0.2 (23). Vytvořena interní skupina „Medrox iOS – test notifikací“ (`8079be2c-77de-4b6d-aa47-bc1e3c4ac7f2`) s ruční distribucí. Build 23 přiřazen a doplněny české testovací pokyny. Po opětovném potvrzení vyžádaném automatickou kontrolou byl přidán jediný uživatelem schválený účet jedlicka.jaroslav@gmail.com; ověřen stav **Invited**, 1 tester, 1 build. Přijetí pozvánky, instalace a skutečné doručení na telefonu zatím nejsou ověřeny.

### Název zdrojového sálu v oznámení

Každé iOS oznámení uvádí skutečný název zdrojového sálu v `aps.alert.title` a popis události v `aps.alert.body`, například „TRAUMATOLOGIE – 1“ / „Ukončení výkonu“. Stejný formát platí pro změny fází i všechny provozní a časové události. Identifikátor sálu v datové části i seskupení oznámení zůstávají shodné se zdrojem. Nativní klient nadpis nepřepisuje.

Toto chování je už součástí nasazeného serveru a TestFlight 1.0.2 (23); nevyžaduje další vydání. Doplněn regresní test skutečně serializovaného APNs požadavku: tři různé názvy sálů × fáze a všech 20 provozních událostí, celkem 63 kombinací. Všech 14 lokálních push testů prošlo. Test používá simulovanou síť a neposílá skutečná oznámení; zobrazení na fyzickém iPhonu musí být ověřeno samostatně.

### App Store aktualizace 1.0.2

V App Store Connect vytvořena veřejná aktualizace 1.0.2, přiřazen zpracovaný build 23, uloženy české novinky o nastavitelných oznámeních s názvem zdrojového sálu a doplněny pokyny pro Apple Review. Existující review přihlašovací údaje zachovány. Odstraněn starý pracovní text o regionálním potvrzení a tvrzení o nepřiloženém videu z poznámek této verze. Stav: Prepare for Submission. Podání Add for Review zastavila automatická kontrola kvůli nejednoznačnému souhlasu s automatickou veřejnou publikací po schválení; vyžádán výslovný finální souhlas. Skutečné doručení na iPhonu není potvrzeno.

### Odesláno Apple Review — 29. 10. 2026

Po výslovném souhlasu uživatele s podáním a automatickým veřejným vydáním po schválení byla aktualizace **1.0.2 (23)** odeslána Apple. Potvrzeno „1 Item Submitted“ a stav **Waiting for Review** v detailu podání. ID podání: `74895d36-5cf7-4261-8e43-0bd7c4ac45c3`. Datum v App Store Connect: 29. 10. 2026, 18:40 (Europe/Prague). Automatické vydání po schválení zůstalo zapnuté; okamžité vydání všem uživatelům, stávající hodnocení zachováno. Veřejná aktualizace zatím čeká na kontrolu Apple. Přijetí podání není schválení ani potvrzení doručení push na fyzickém telefonu.

### Ověření TestFlight po požadavku na opravu notifikací

Testovací skupina stále obsahuje build 1.0.2 (23), jeho APNs formát odpovídá nasazené verzi (název zdrojového sálu v nadpisu, událost v těle). App Store Connect nyní potvrzuje u schváleného testera **Installed 1.0.2 (23)** na iPhone 14 Pro Max, iOS 26.0.1. Všech 14 push testů prošlo. Není potřeba další identické sestavení pro formát oznámení; skutečné zobrazení přijaté notifikace na telefonu nadále vyžaduje samostatné potvrzení.

### Ověřené doručení na iPhone — 11. 11. 2026

V produkci byla ověřena aktivní registrace pro Demo s pravidlem **Operatingroom 1 → Aktivace hygienického režimu**. Označená testovací událost prošla běžným výběrem příjemce a odesláním přes APNs bez změny stavu sálu. Fronta evidovala právě jedno doručení přijaté službou APNs a uživatel potvrdil zobrazení zprávy s názvem sálu na fyzickém iPhonu.

Oddělený databázový test se dvěma instalacemi stejného účtu v jedné nemocnici ověřil nezávislou volbu sálu a událostí i nezávislé vypnutí. App Store Connect současně potvrdil dostupnost verze **1.0.3 (24)** v českém App Storu. Při tomto ověření se nevydával nový build ani nenasazovala změna serveru.
