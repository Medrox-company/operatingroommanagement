# OperatingRoom — stručné předání pro nový chat

Stav ověřený 1. listopadu 2026. Tento soubor nahrazuje načítání celé dlouhé
konverzace pro pokračování posledních úprav. Není zálohou pracovního adresáře
ani potvrzením úplného auditu nebo produkčního nasazení.

## Oprava responzivity Karet — nejnovější doplněk 1. listopadu

- Samotný vzhled boxů `iosCards` neurčuje posouvatelný kontejner. Karty měří
  dostupnou výšku vnějšího modulu, iOS vnitřního obsahu. Hook dostává zvlášť
  `scrollContainer`, takže při přepnutí Karty/iOS obnoví měření a patičku.
- Mřížka, která se ani při čitelném minimu nevejde na výšku, využije dostupnou
  šířku sloupců a posouvá se; nezůstává zbytečně na minimu 275 × 220 px.
  Poměr 5:4, horní mez 500 px a rezerva akutních požadavků zůstávají.
- Prošlo 89 cílených testů včetně tří nových runtime regresí měření a kontrola
  typů. Skutečné Karty ověřeny při 1920 × 1149, 1920 × 1080, 1920 × 900,
  1440 × 900, 1024 × 768, 768 × 1024 a 3840 × 2160; mobil při 390 × 844.
  Bez vodorovného přesahu či překrytí názvu a rozpisu. iOS ověřen na desktopu
  i 1024 × 768, včetně posouvání k patičce a návratu do Karet.
- Běžný náhled byl obnoven na 1920 × 1149 v režimu Karty (15 boxů přibližně
  339 × 271 px). Klinické ovladače nebyly použity, nic nebylo nasazeno.
  Snímek: `/tmp/operatingroom-cards-responsive-desktop-2026-11-01.jpg`.

## Projekt a pracovní stav

- Pracovní adresář: `/Users/jaroslavjedlicka/COWORK/operatingroommanagement`.
- Větev: `medrox_op_room_ver_0_2`; HEAD při předání: `4fa3563`.
- Zachovat tuto větev i tento pracovní adresář. Je zde mnoho necommitovaných
  a dosud nesledovaných souborů z předchozího vývoje. Samotný nový checkout
  nebo worktree nezaručuje jejich přenos.
- Neprovádět reset, stash, čištění, hromadné mazání ani commit celého stromu.
  Před každou změnou zkontrolovat aktuální stav a zachovat ostatní práci.
- Místní aplikace se dosud ověřovala na `http://localhost:3000/`.
- Přečíst kořenový `AGENTS.md`; pro Next.js změny odpovídající lokální příručku
  v `node_modules/next/dist/docs/`.

## Poslední platný vzhled dashboardu a časové osy

Následující zadání z 1. listopadu má přednost před dřívějšími návrhy dvou
svislých lišt a světlého vykrojení menu:

- Volitelný desktopový/tabletový vzhled iOS zůstává součástí skutečné aplikace.
  Neměnit mobilní ani ostatní vzhledy při úpravě tohoto režimu.
- Nové výslovné zadání: také varianta **Karty** používá stejné iOS boxy
  (silueta, kruhy, personál, rozpis a klinické akce), včetně měření 5:4.
  Sdílená proměnná `iosCards` se zapíná pouze na desktopu pro cards/ios;
  `iosMode` dál samostatně řídí iOS záhlaví, rám a patičku. Karty si ponechávají
  své záhlaví, přepínač a levé menu. Scoped třída `dashboard-ios-cards-screen`
  přebírá jen proporce mřížky a styl rozpisu, bez změny mobilu či Carouselu.
  Prošlo 85 testů mřížky, karet a obnovení vzhledu a kontrola typů.
- Časová osa v iOS nabízí šipky **Předchozí / Následující den** a výběr
  data až v pravé horní nabídce `…`. `TimelineDayMenu` znovu používá skutečný
  `GlassCalendar` aplikace, s tlumeným skleněným povrchem, výběrem budoucích
  dnů a rychlými volbami Dnes/Včera. Datum pro kalendář normalizovat na půlnoc
  a držet stabilní, aby obnovování provozních dat nevracelo prohlížený měsíc.
  Vybraný historický/budoucí den je navíc v podnadpisu. Nabídka má omezenou
  výšku a vlastní posouvání; podnabídky se rozbalují uvnitř panelu.
  Původní vzhled si ponechává nativní datum se šipkami nad mřížkou.
  Zachovat živou osu jako výchozí.
  Minulé dny jsou samostatný záznam skutečných fází, budoucí dny jen uložené
  rezervace `schedules` ve stavu PLANNED (jemná modrá šrafura). Nezobrazovat
  dnešní zámky, nouzi, personál, odhady či čáru Teď jako historickou skutečnost.
  Neúplné hranice cyklu jsou označené; pozor na samostatné cykly vzdálené
  méně než dvě minuty. Bez uloženého plánu znamená neznámý plán, ne volný sál.
  Historická okna jsou 07:00–07:00 následujícího dne, skutečných 23/24/25 hodin
  při změně času; živé 17/24hodinové chování zůstává. Nativní datum používá
  onInput i onChange. Mobilní pohled nadále zobrazuje živý provoz.
  Implementace: `lib/timeline-day.ts`, `hooks/useTimelineDayData.ts`,
  `TimelineDayNavigation`, `TimelineDayMenu`, `TimelineDatedRows` a `timeline-day.css`.
- Jediný svislý sloupec hlavní navigace je vlevo **uvnitř tmavého vnitřního
  boxu**. Žádné světlé vykrojení a žádný druhý trvale viditelný sloupec ikon.
- V TV / celé obrazovce časové osy se titulky, horní nástroje, filtry a levé
  menu skryjí. Zůstane osa s názvy sálů a jediná 44px ikona **Ukončit TV režim**
  vpravo nahoře. Pod ikonou je bezpečný odstup od hodin osy; rám i místo pro
  levé menu zmizí. Zachovat původní osu, výběr filtru, rolování a klinická data.
  Tlačítko, F i nativní Escape vrací běžné zobrazení. Styly: `timeline-tv.css`.
- Tlačítka levé navigace jsou kruhová, se stejnou jemnou skleněnou výplní
  a hranou jako kruhové akce v kartách. Původní ikony a funkce zůstávají.
- Rozestupy ikon v iOS menu jsou větší: `clamp(12px, 2dvh, 24px)` podle
  výšky okna. Na nízké obrazovce zůstává nabídka posouvatelná.
- Kruh s počtem dokončených cyklů má stejný skutečný průměr jako kruh
  efektivity/volání/příjezdu nad ním; oba sdílejí responzivní rozměr `16cqw`.
- Dashboard i časová osa používají shodnou hlavičku: nadpis 40 px od horní
  hrany, počet sálů pod ním s mezerou 10 px, shodné responzivní písmo
  `clamp(28px, 3vw, 48px)` a stejnou polohu nabídky `…`.
  Dashboard má minimální výšku `clamp(144px, 17dvh, 206px)` a podle dlouhého
  názvu může přirozeně růst; nadpis zůstává uprostřed celé šířky obsahu.
  Hlavička osy se přirozeně přizpůsobuje textu, s horním odsazením 40 px
  a nejnověji jen 12 px pod podnadpisem. Dlouhý nadpis může prostor
  přiměřeně zvětšit. Poloha nadpisu a nabídky zůstává společná.
  Novější požadavek přesouvá živý čas do pravého horního rohu v řádku
  hlavního názvu obou modulů: drobné české datum nad lehkým HH:MM:SS,
  nabídka `…` vedle hodin vlevo. Symetrické rezervy po stranách nadpisu
  zabraňují překrytí při zúžení. Použít `LiveClock appearance="ios"`,
  memoizovaný se sdíleným sekundovým časovačem. Historický den má nadále
  vlastní výběr data, zatímco tyto hodiny ukazují aktuální datum a čas.
  V TV režimu jsou spolu s celou hlavičkou skryté. Mobilní ani původní
  vzhled hodin v ostatních modulech se nemění.
  Ověření této úpravy: kontrola typů a 54 souvisejících existujících testů
  prošly; skutečná aplikace ověřena při 1920 × 1149, 1024 × 768 a
  768 × 1024 bez překrytí nadpisu/hodin a bez vodorovného přesahu stránky.
  Tlumený název nemocnice se zobrazuje za názvem obou modulů.
- Oprava iOS osy po doplnění hodin: její specifický přímý selektor hlavičky
  má přednost před minimální výškou dashboardu. Pod podnadpisem je jen 12 px
  a spodní vnitřní okraj také 12 px; odstraněný řádek data a prázdná výška
  posunuly mřížku přibližně o 118 px výše na 1920 × 1149. Dynamická výška
  viewportu a `min-height: 0` předků brání rolování celé stránky. Na tomto
  rozlišení se 15 sálů vejde najednou; na menším okně se posouvají jen řádky,
  jejich čitelné minimum 60 px zůstává. Výpočet výšky používá aktuální počet
  filtrovaných historických/živých řádků a akutní pruhy pouze u živého dne.
  Ověřeno v prohlížeči i při 1024 × 768, 768 × 1024 a 1180 × 480; šipky,
  výběr budoucího dne, Dnes, podnabídka řazení a Escape fungují.
  Prošlo 99 souvisejících testů, kontrola typů a produkční sestavení Webpack.
  Poslední drobná úprava stylu vnitřních podnabídek byla následně ověřena
  v běžícím prohlížeči; produkční nasazení se neprovádělo.
- Časová osa: uzavření a nouze jsou malé statické údaje s ikonou pod názvem
  sálu (oranžový zámek / růžové varování), bez rámečku přes osu, záře a blikání.
  Při souběhu příznaků má nouze přednost. Uzamčení nesmí skrývat dokončené
  cykly, aktuální fáze, události pacienta, souhrn ani časovou lupu/minimapu.
  Přesah se zobrazuje pouze jednou, ve společném rozložení s názvem fáze.
  V úzkém bloku jsou oba údaje pod sebou; velmi krátké úseky zachovávají
  podrobnosti při otevření nebo najetí. Nevracet druhý středový štítek ani
  duplicitní živý pruh pro cyklus pokračující z minulého dne.
- Barevné úseky osy mají jemnější průsvitný přechod, tenkou horní hranu
  v pravé barvě fáze a nově menší rádius 4 px. Rám osy má 12 px,
  filtry 8/6 px; kruhové ikony hlavní navigace zůstávají. Živý blok má 3px počáteční hranu,
  všechny bloky 6px horní/spodní odstup. Čas má klidnější podklad a v úzkém
  bloku větší 12px popis fáze. Bez nových animací a záře.
- Část od „teď“ do uloženého budoucího předpokládaného konce je jemně
  diagonálně šrafovaná pod popisy. Jediná vrstva projekce používá souřadnice
  viditelné osy, takže sedí i u cyklu začínajícího před 7:00. Končí na hranici
  viditelného dne; po překročení odhadu a při chybějícím/neplatném odhadu se
  nevykresluje. Náhradní výchozí délka sama o sobě není uložený odhad.
- Okna po najetí na živý i dokončený výkon používají jeden společný náhled:
  průsvitný tmavomodrý podklad, 6px rohy, jemná neutrální hrana a skutečná
  barva fáze v horní lince a bodu. Bez barevné záře. Název sálu se nezkracuje;
  časy jsou ve třech přehledných sloupcích. Překročení odhadu má popis Přesah,
  dokončený cyklus vždy používá svůj uložený začátek/konec. Okno se podle
  změřeného rozměru vejde do obrazovky, u dolního okraje se otočí nad kurzor.
- Horní nadpis i počet sálů jsou vždy vycentrované v celé šířce obsahového
  řádku, včetně menšího tabletu; nevracet zarovnání vlevo ani pravý odsazovač.
- Vnější modrošedý rám je rovnoměrný: 20 px na větším displeji, 12 px na
  menším displeji; zohledňují se bezpečné oblasti zařízení.
- Doplňkové stávající nástroje jsou pod jediným tlačítkem `…` vpravo nahoře.
  Zachovat jejich skutečné handlery a oprávnění. Nabídka časové osy se zalamuje,
  vnořené nabídky se otevírají doleva a Escape zavírá vnější nabídku.
- V nabídce `…` iOS dashboardu je nyní paleta **Barvy dashboardu**: jas,
  odstín, směr přechodu, čtyři vlastní barvy, připravené palety a tlačítko
  Výchozí. Změny se okamžitě zobrazují a ukládají jen v tomto zařízení pro
  konkrétní nemocnici (`or-dashboard-colors:v1:<id>`). Stavové barvy zamčení
  a nouze se nepřebarvují. Ovládání mění pouze místní CSS proměnné; při pohybu
  posuvníku nepřekresluje seznam sálů. Zablokované úložiště nebrání změně
  vzhledu, panel pouze oznámí, že volba platí v aktuálním zobrazení.
- Bílé logo Q a nápis OperatingRoom se zobrazují pouze v patičce dashboardu,
  vycentrované nad textem
  `OperatingRoom Management System · Medrox · Canada · Czech Republic`.
- Patička je u spodního okraje stránky, i když je málo obsahu; není přilepená
  hned pod kartami. U dlouhé stránky je až za obsahem a lze k ní odrolovat.
- Výchozí barevný základ celé aplikace je od poslední volby uživatele
  **jas 93 %, odstín +9°, směr přechodu 235°**. Vstupní barvy jsou
  `#4F80D8`, `#193058`, `#091C3B`, `#0A1226`; výsledek transformace:
  `radial-gradient(70% 60% at 50% -8%, #4964c9 0%, #172452 56%, #0000 100%), linear-gradient(235deg, #081337, #090d23)`.
  Společný podklad `--app-spatial-background` sdílí ostatní moduly, iOS
  dashboard a časová osa včetně fullscreen; výchozí vnější rám je `#9DA6C3`.
  Stejné parametry vrací Výchozí v Barvách dashboardu. Výslovné osobní volby
  zůstávají uložené. Světlé motivy, mobilní Orbit obrázek a klinické barevné
  vrstvy detailu sálu se nepřebarvují; nepoužívat globální CSS filtr.
- Karty mají uživatelem vybranou nepravidelnou iOS siluetu, jemný přechod a
  transparentní povrch; nevracet dřívější hranaté nebo jinak barevné návrhy.
- Zamčená iOS karta je oranžová (`#F59A45`) s průhledným přechodem,
  oranžovou hranou a bílým zámkem v kruhu místo počtu cyklů. Nápis UZAMČENO
  zůstává. Odemčení obnoví běžný vzhled; nouze má před zámkem přednost.
- Velikost iOS karet i počet sloupců se počítají z dostupné šířky a výšky
  pod hlavičkou a nad patičkou; přepočítají se při změně okna i otočení tabletu.
  **Vždy zachovat poměr stran 5:4**: zmenšovat šířku i výšku společně, nikdy
  kartu pouze vertikálně stlačit. Jinak obrys siluety protíná kruhová tlačítka.
  Minimální šířka je 275 px, výška 220 px a průměr tlačítek 44 px. S akutními
  požadavky se používá výška alespoň 360 px s odpovídající šířkou 450 px.
  Písmo, ikony i vnitřní mezery používají společné jednotky podle šířky karty;
  pravidla kompaktní hustoty původního vzhledu nesmí přepsat iOS typografii.
  Hygiena, zpráva a odpočet sdílejí vyhrazený řádek. Na krátké stránce lze
  rolovat. Řídká mřížka má běžné karty nejvýše 500 px široké. Mobilní vzhled
  se nemění.
- Zachovat skutečné nemocniční barvy statusů, klinické workflow, autorizaci,
  přepínání zařízení/nemocnic a stávající funkce detailu sálu.

## Hlavní místa v kódu

- `components/DashboardModule.tsx`: volba vzhledu, karty, patička s logem.
- `components/dashboard/DashboardIosHeader.tsx`: sdílená hlavička a nabídka `…`.
- `components/dashboard/DashboardAppearanceControls.tsx`,
  `dashboard-appearance-controls.css`, `lib/dashboard-colors.js`: ovládání,
  ověření a ukládání osobních barev dashboardu. Vlastní odstín neaplikovat
  globálním CSS filtrem na text nebo klinické barvy.
- `components/dashboard/dashboard-ios-header.css`: tokeny rámu, hlavní levá
  navigace, hlavička a doplňkové nabídky.
- `components/dashboard/dashboard-ios.css`: tmavý canvas, grid, karty,
  posouvání obsahu a spodní patička.
- `hooks/useDashboardGridLayout.ts`, `lib/dashboard-grid-layout.js`: společné
  měření a výpočet mřížky s oddělenými mezemi pro původní a iOS vzhled.
- `components/TimelineModule.tsx`, `components/timeline/TimelineCommandBar.tsx`:
  skutečné časové řízení a nástroje osy.
- `components/timeline/timeline-ios.css`, `timeline-ios-popups.css`: iOS vzhled
  časové osy a jejích oken.
- `components/timeline/TimelineRoomRow.tsx`, `timeline-room-row.css`: společný
  řádek všech stavů, čitelný popis fáze a času podle skutečné šířky úseku.
- `components/timeline/TimelineOperationTooltip.tsx`, `timeline-hover-card.css`:
  společný náhled po najetí, oddělený od klikacího `RoomDetailPopup`.
- `components/Sidebar.tsx`: skutečná navigace s centrálním řízením oprávnění.
- `hooks/useDashboardIosAppearance.ts`: nemocniční preference iOS vzhledu.
- `.21st/design.json`: delší historie rozhodnutí; poslední položky jsou nahoře.
- `docs/design/timeline-2026-10-21/README.md`: starší reference a předání osy;
  není poslední specifikací navigace.
- `docs/integrations/ios-push-notifications.md`: podklady k iOS notifikacím.

## Poslední ověření a omezení

- Po posledních úpravách prošlo `npm run typecheck`.
- Prošlo 12 existujících testů spuštěných přes:
  `node --test tests/timeline/ios-command-bar.test.js tests/timeline/ios-appearance.test.js tests/dashboard/sidebar-project.test.js`.
- Prošla kontrola whitespace změněných souborů.
- V prohlížeči ověřen desktop 1920 × 1205 a tablet 1024 × 768: menu uvnitř
  tmavého rámu, žádné vykrojení, rozbalovací nabídky a patička. Na delší
  tabletové stránce byla patička viditelná po odrolování na konec; spodní mezera
  činila přibližně 25 px.
- Toto není tvrzení, že prošly všechny testy celého projektu. Poslední úpravy
  designu nebyly v této části konverzace nasazené do produkce ani do App Storu.
- Responzivní iOS mřížka byla ověřena při 1920 × 1205, 1920 × 1080,
  1440 × 900, 1024 × 768, 768 × 1024, 844 × 390 a 3840 × 2160:
  všechny karty zůstaly dostupné, bez vodorovného přesahu a bez překrytí
  názvu s rozpisem. Rolování nemění vypočtenou velikost. Při šířce 390 px
  se správně vrací stávající mobilní vzhled, bez vodorovného přesahu.
- Pro výpočet mřížky, obnovení vzhledu a funkce karet prošlo 84 testů:
  `node --test tests/dashboard/grid-layout.test.js tests/dashboard/view-restoration.test.js tests/dashboard/room-card.test.js`.
- Po opravě poměru stran znovu prošlo těchto 84 testů i kontrola typů.
  V prohlížeči ověřeny počítač, tablet na výšku, malé okno i 4K: shodné
  poměry velikosti písma a kruhů, žádné průsečíky obrysu s tlačítky ani
  překrývání sousedních karet. Po změně výpočtu v pomocném JS souboru bylo
  nutné náhled obnovit; samotná okamžitá výměna CSS ponechala starý výpočet.
- Doplněk barev dashboardu: prošlo 36 cílených testů (`colors`, `room-card`,
  `view-restoration`, `ios-appearance`, `ios-command-bar`) a kontrola typů.
  V prohlížeči ověřeny palety, krajní hodnoty posuvníků, vlastní barva,
  obnova po načtení stránky a po návratu z Timeline, reset, Escape i panel
  při 768 × 1024 a 844 × 390. Vlastní barvy používají událost `onInput`, aby
  se průběžně aplikovaly i u nativního výběru barvy. Po ověření byl obnoven
  původní modrý vzhled. Preference nepřebarvují Timeline.
- Sjednocení hlavičky osy: prošlo 26 existujících testů (`ios-command-bar`,
  `ios-appearance`, `landscape-layout`, `sidebar-project`, `view-restoration`)
  a kontrola typů. V reálném místním náhledu porovnána poloha nadpisu,
  podnadpisu a nabídky na desktopu, tabletu a při 844 × 390; shodné rozměry
  a zarovnání. Nabídka osy má kruhové ovládání alespoň 44 px, bez přesahu.
- Klidné stavy a odstranění překryvu osy: prošlo všech 69 testů složky
  `tests/timeline` a integrace akutních požadavků s osou, kontrola typů
  i produkční sestavení Webpack. Nové regresní případy skutečně vykreslují
  uzamčené/nouzové sály s historií i živými fázemi, otevírají správné cykly
  a kontrolují jediný údaj o přesahu. V místním náhledu ověřen desktop,
  1024 × 768, 768 × 1024 a 844 × 390: žádné překrytí fáze s časem, žádný
  vodorovný přesah, stavové řádky bez animace. Klinické stavy během ověření
  nebyly měněny; ve skutečném nouzovém řádku byla viditelná historie i živý
  průběh. Nejde o produkční nasazení.
- Externí kontrola přes 21st CLI byla naposledy automaticky odmítnuta kvůli
  možnému sdílení soukromého kódu. Nepokoušet se odmítnutí obcházet; k běžnému
  pokračování stačí místní kontroly a náhled aplikace.
- Po zjemnění barevných polí a zvednutí osy znovu prošlo 69 testů časové osy
  a akutní integrace i kontrola typů. Náhled ověřen na desktopu, 1024 × 768,
  768 × 1024 a 844 × 390: mezi podnadpisem a osou je 24 px, bez vodorovného
  přesahu, překrývání fáze s časem nebo ořezu viditelných časů. Nabídka
  nástrojů zůstala dostupná a přepínání klinických stavů nebylo součástí QA.
- Po úpravě hran a projekce prošlo 71 testů časové osy a akutní integrace
  i kontrola typů. Regrese pokrývají návaznost šrafování na aktuální čas,
  ořez začátku i konce dne, variantu s historií/bez historie a neplatný,
  překročený či chybějící odhad. V místním náhledu byly skutečně viditelné
  dva budoucí odhady se šrafováním; klinická data při QA nebyla měněna.
- Po sjednocení hover náhledu prošlo 76 testů osy/akutní integrace a kontrola
  typů. Nové testy skutečně vykreslují živý, dokončený, překročený i pozastavený
  cyklus a ověřují umístění u okrajů. V reálném místním náhledu ověřen živý
  i historický blok, obrácení okna nad spodní řádek a tablet 1024 × 768 bez
  přesahu. Nativní přesun kurzoru v náhledu lze ověřit tažením z tlačítka
  nabídky na blok; nezačínat tažení na textu, jinak se označí obsah stránky.

## Jak pokračovat svižně

Ověření výchozí palety: 82 cílených testů, kontrola typů a produkční Webpack
sestavení prošly. V místní aplikaci ověřen shodný vypočtený podklad dashboardu,
časové osy, Nastavení a Statistik; tablet 1024 × 768 bez přesahu. Tlačítkem
Výchozí byl v aktuálním náhledu obnoven nový základ (93 / +9 / 235), místo
dřívější osobní volby 83 / 0 / 180. Klinické stavy nebyly měněny. Snímek:
`/tmp/operatingroom-base-palette-2026-11-01.jpg`. Bez nasazení nebo commitu.

Neopakovat dokončené audity a nenačítat celý historický chat. Přečíst toto
předání, zkontrolovat konkrétní dotčené soubory a řešit nové zadání uživatele.
Ověření přizpůsobit rozsahu změny; drobná grafická úprava není důvodem ke
změně větve, aktualizaci závislostí ani produkčnímu nasazení.

TV režim: 76 testů osy/akutní integrace, kontrola typů a produkční Webpack
sestavení prošly. Ověřen skutečný nativní fullscreen z nabídky i klávesou F,
návrat ikonou i Escape, skryté titulky/menu, nezakrytá osa a 1024 × 768 bez
přesahu. Výchozí rozlišení náhledu bylo obnoveno. Bez klinických změn.

Listování po dnech: 98 cílených testů, kontrola typů a produkční sestavení
prošly. V reálné místní aplikaci ověřeny šipky dozadu/dopředu, přímé zadání
data, návrat Dnes, skutečná historie 31. 10., filtr se záznamem, otevření
uzavřeného cyklu, prázdný budoucí plán a tablet 1024 × 768 bez přesahu.
Budoucí naplněné rezervace, neplatná data, neúplné logy, duplicity, krátké
sousední cykly, změna času a selhání zdroje jsou pokryté izolovanými testy.
V tomto ověření prohlížeč další žádost o fullscreen odmítl (`not granted`);
denní ovládání proto bylo ověřeno v běžném zobrazení. Odmítnutí už nezpůsobí
nezachycenou chybu, zobrazí standardní toast. Nezaměňovat tuto okolnost za
ověření historického dne v nativním TV režimu. Klinická data beze změny.
Snímek: `/tmp/operatingroom-timeline-days-history-2026-11-01.jpg`.


## Timeline header — 2026-11-01

User requested the scheduling module heading/icon style, aligned with Dashboard. Standard desktop Timeline now uses ModulePageHeading and labelled 25px toolbar icons, with wrapping below the heading on smaller screens. Added timeline-page-header.css; retained handlers and optional iOS/mobile/TV renderers. Heading remains present for dated views. Verified at 1920×1149, 1024×768 and 768×1024, including tablet Tools menu. Typecheck and 25 relevant Timeline tests passed. Screenshot: /tmp/operatingroom-timeline-header-2026-11-01.jpg. No clinical writes or deployment.

Follow-up: Timeline now reuses Dashboard LiveClock (date and HH:MM:SS), replacing its compact clock. Title uses the same white/muted split. Browser measurements confirm both title and clock top=64px and clock right=1872px, exactly matching Dashboard at 1920px. Checked 1024px too; typecheck passed. Screenshot /tmp/operatingroom-timeline-clock-2026-11-01.jpg.

Timeline simplification: user requested removal of density, legend, summary and sorting. Removed command bar controls/menus and props for standard and iOS, associated module state and custom sorting, plus obsolete tutorial steps. Auto row sizing and default hospital room order remain; existing per-room clinical/statistical details remain. Remaining toolbar icons now share the title row (including tablet). Verified desktop and 768px tablet, typecheck and 21 Timeline tests passed; command-bar regression test checks removed controls are absent even with menus open. Screenshot /tmp/operatingroom-timeline-simplified-2026-11-01.jpg.

Timeline date/ARO follow-up: removed refresh control and standalone date navigation. History opens a Radix dialog containing the same TimelineDayMenu/GlassCalendar used in iOS, with daily/monthly navigation and Today. Dated views retain History and fullscreen, show selected date in heading. Standard ARO is icon-only left of LiveClock, green at zero, orange with count otherwise, using unchanged existing aroOvertimeRooms calculation and detail callback. No clinical or schedule writes during QA. Confirmed calendar day selection, previous-day navigation across month, returning Today, and 768px header. 16 relevant tests and typecheck passed. Screenshots /tmp/operatingroom-timeline-calendar-2026-11-01.jpg and /tmp/operatingroom-timeline-aro-2026-11-01.jpg.

Timeline icon graphics follow-up: standard header action icons now match planning navigation muted #96a2c2, active #5ec8e4, 25px icons with 1.65px stroke, 88px item width and 18px desktop gap. Tablet retains compact 64px items / 8px gaps. Scoped CSS overrides legacy toolbar inline colours; ARO colours untouched. Browser measured planning and Timeline colours/strokes/desktop spacing identical; verified 768px layout. Screenshot /tmp/operatingroom-timeline-icons-2026-11-01.jpg.

Header frame follow-up: user still saw coloured toolbar rectangle after background removal. Browser computed styles identified remaining backdrop-filter: blur(14px) on .timeline-toolbar-float from app/globals.css; header none declarations were missing in emitted CSS. Removed the underlying global blur declaration. Browser now confirms transparent background, zero border, no shadow and backdrop-filter:none. Screenshot /tmp/operatingroom-timeline-no-frame-2026-11-01.jpg.

Removed Time Lens at user request: toolbar/tablet menu control, scrub states/callbacks/Escape handler, pointer overlay and per-room phase marker removed from TimelineModule, TimelineCommandBar and TimelineRoomRow. Date history remains. Typecheck and 23 command-bar/room-row tests passed. Browser confirmed control absent from toolbar and Tools. Screenshot /tmp/operatingroom-timeline-without-scrub-2026-11-01.jpg.

Row overrun presentation removed at user request: removed ARO rank/minutes badge, overrun overlay/boundary and negative remaining-time text (including row aria-label). Positive remaining time and phase geometry remain. Header ARO tracking/count/detail unchanged. Removed unused per-row ARO lookup props/helpers. Typecheck and 19 row-render tests passed; browser found zero overrun labels/titles in rows. Screenshot /tmp/operatingroom-timeline-no-row-overrun-2026-11-01.jpg.

Tools menu glass follow-up: TimelineCommandBar now uses scoped timeline-tools-glass surface with iOS translucent gradient, 28px blur/135% saturation, 24px corners, subtle border/inset highlight, readable muted descriptions and 36px icon tiles. Toolbar remains bare. Verified rendered blur/gradient, desktop screenshot and 768px fit; four command-bar tests pass. Screenshot /tmp/operatingroom-timeline-glass-tools-2026-11-01.jpg.

Calendar/Tools background correction: both now use var(--app-spatial-background), matching the application gradient exactly. Tools dismiss overlay gets same rgba(4,10,26,.4)/blur(5px) as History. Verified computed styles, full viewport overlay and click-outside dismissal in browser. Screenshots /tmp/operatingroom-timeline-tools-app-background-2026-11-01.jpg and /tmp/operatingroom-timeline-calendar-app-background-2026-11-01.jpg.

Later background correction supersedes the gradient above: Calendar and Tools use uniform rgba(9,13,35,.78), with no glow.

Responsive tool dialogs: shared timeline-popup-layout.css reserves the 96px left navigation plus a 16px gap at desktop widths, constrains panel width and dynamic viewport height, and removes the navigation gutter in TV/fullscreen. PhaseOptimizer now wraps its heading/legend, reflows rows based on dialog container width, and scrolls its body while keeping the close control visible. Browser verified 1024×768, 768×600 and 1024×480: panel starts at x112 after sidebar right96; no horizontal overflow; last row reachable by keyboard with body scrolling. Restored original viewport. Typecheck and four command-bar tests pass. No clinical writes. Screenshot /tmp/operatingroom-timeline-responsive-optimizer-2026-11-01.jpg.

## Unified desktop header icons — 2026-11-01 late follow-up

The user's latest direction supersedes earlier wrapping: desktop/tablet header icons must stay in one row and shrink at narrower widths. Dashboard, Timeline, Statistics and Patient Flow already follow this. Settings, staff overview, staff management, workflow statuses, calendar month navigation, acute requests and planning navigation now share the same bare, thin, labelled icon treatment. Active controls are white in the dark design; planning retains readable ink in its independent light design. ARO keeps its meaningful green/orange status colours.

Shared sizes live in components/module-header-tools.css, loaded by ModulePageHeading. New desktop styles preserve callbacks, permissions and clinical data. Acute desktop tabs/actions move into the heading; mobile keeps the existing toolbar location and controls. Planning uses a single three-column header and no longer wraps at 900/1200px. Existing Dashboard/Timeline/Statistics/Flow headers remain scoped to their own layout rules. Timeline active toolbar colour is now white.

Verified main header rows at 768/1024px, planning at 1280px, and settings/staff/status headers at 768px. Typecheck and relevant settings, acute, calendar, statistics, planning and Timeline tests pass. Screenshot: /tmp/operatingroom-unified-module-icons-768.jpg. No clinical mutations, deployment or commit. CalendarManager is the legacy event calendar; the current Settings calendar entry opens ScheduleCalendarManager, which has no header action icons.

## Shared date and time in all modules — 2026-11-01

ModulePageHeading now includes LiveClock by default. Headers with separate control columns (Dashboard, Timeline, Statistics, Flow, Acute, planning, legacy calendar) opt out of that default and place exactly one LiveClock at the far right. RoomDetail opts out because it is a clinical detail, not a module header. The standard LiveClock now exposes a semantic timer/time and shares the same 16px date line height and top alignment everywhere; it continues to use the memoized shared clock hook. Desktop clocks are hidden in print and below the existing 768px desktop breakpoint, matching Dashboard.

At 768px every main module measured clock top=40, time top=64, right=720, font=23px; at 1024px top=40, time top=64, right=976, font=30.816px. Smaller Statistics/Flow/planning controls reserve room for the clock without wrapping. Simple administration headers inherit the same layout automatically. Existing mobile views, permissions, operations and ARO colours are retained. Typecheck and 64 relevant desktop-header/acute/statistics tests passed. Updated outdated test assumptions about Timeline's title and nested acute action labels to match the already authorized header design. No clinical writes or deployment.

## Shared module title geometry — 2026-11-02

All standard desktop ModulePageHeading titles now use one --module-heading-size in app/globals.css: Dashboard's fluid desktop scale and its existing 768–1023px compact scale. Removed per-module font-size overrides. Headings/copy align to the header top rather than the height of actions/clock; planning and acute wrapper elements also align to start. Titles remain on one line and truncate only if available space is exhausted. Standard Timeline no longer removes the kicker or uses smaller shell gutters at heights <=520px; alternate appearance retains its compact frame. Clock, toolbar, mobile and clinical handlers remain unchanged.

Browser measurements across all seven primary modules: at 768px title left=128, top=64, font=20.736px, weight=300; at 1280px left=128, top=64, font=40.032px. Dashboard and Timeline also match at 1024x480 (left=128, top=64, font=30.816px). 19 existing header/statistics/landscape checks pass; outdated landscape assertions for removed scrub/status tiles were replaced with the current standard-header geometry contract. Screenshot /tmp/operatingroom-unified-module-titles-2026-11-02.jpg. No clinical writes, deployment or commit.

## Shared header icon height — 2026-11-02

Standard desktop headings now reserve the same minimum height as Dashboard, including its title/help row. This also sets the height of nested action rows, so short module titles cannot pull adjacent icons upward. Statistics tabs use the common button height, icon size, bottom padding and absolute caption placement. Timeline's clock/ARO wrapper stretches to the shared row while the clock stays at the top and ARO aligns with the tools.

Browser verification: Dashboard, Flow, Timeline, Statistics, planning and Settings icon top=53px at 768px and 48.9297px at 1280px; Dashboard/planning/Statistics match at 60.0156px at 1024px. Titles remain at y64 and clocks at y40. All 19 existing header/statistics/landscape tests and diff whitespace checks pass. Screenshot /tmp/operatingroom-header-icon-alignment-2026-11-02.png. Restored viewport and Dashboard. No clinical writes, deployment or commit.

## Notifications iOS appearance — 2026-11-02

PushNotificationSettings now imports scoped push-notification-ios.css and uses push-ios-screen. Dashboard's existing translucent blue-grey gradient, fine borders and circular controls inform the device panel, room picker, event editor and save bar. Rounded segmented category/room filters replace the underline tabs, selection indicators are circular, and sound uses a 51x31 native-proportioned green/white switch. Phase cards receive their actual configured accent as --push-phase for a faint tint. Shared title/date/clock geometry remains intact. Tablet <=1100px uses 2x2 category tabs and single-column choices; phone retains its expandable room picker and stacked layout.

Verified browser at 390, 768, 1280 and normal desktop widths: no horizontal overflow, category switching and ArrowRight/Home keyboard navigation work. No preference toggles or saves were performed. Typecheck and 35 existing push/header/mobile-settings tests pass; diff whitespace check passes. Screenshot /tmp/operatingroom-notifications-ios-2026-11-02.png. Restored viewport and left Upozornění open. No deployment or commit.

## Notifications Rondesignlab reference iteration — 2026-11-02

User supplied https://rondesignlab.com/cases/hubspot-crm-saas-ux-ui-design . Inspected its desktop workspace/UI-kit and mobile schedule images. Revised the scoped iOS stylesheet to matte blue-grey cards with lime selected categories/actions, an off-white selected room, and two overview cards showing real current preference counts. Counts show a dash before settings load; event count sums room-specific selections rather than implying delivered notifications. Category controls are four rounded cards with counts, collapsing to 2x2 on compact screens; the editor's outer glass box is removed. Actual hospital phase dots, all callbacks/permissions, shared title/date/time and existing mobile navigation remain intact.

Browser checked 390/768/1280 and normal desktop widths with no horizontal overflow; ArrowRight/Home category navigation works. Typecheck, 35 push/header/mobile-settings tests and diff whitespace check passed. No preference toggles, saves or clinical writes. Restored normal viewport, left Upozornění open, and closed the temporary reference tab. No deployment or commit.

## Notifications arrangement revision — 2026-11-02

User requested a different, better organized iOS design. Removed the intervening large overview tiles and moved existing device/sound/permission controls into a native details/summary Delivery disclosure below the searchable room sidebar. The main editor now starts beside the room list immediately below the shared header. Categories are compact segmented tabs; event options are one grouped list with separators and native-shaped switches (semantic role=switch). Hospital phase colours remain in the dots. Existing data loading, saving, permission, event selection and error handling callbacks remain intact. Desktop sidebar scrolls internally, tablet categories use 2x2, and phone uses the existing expandable room picker.

Browser checked normal desktop, 768 and 390px without horizontal overflow. Delivery disclosure opens correctly. Existing unsaved user preferences were present and preserved: no reload, module navigation, switch toggles or saves were performed. Restored viewport and closed the disclosure opened for QA. Typecheck and 35 existing push/header/mobile-settings checks pass. Screenshot /tmp/operatingroom-notifications-settings-layout-2026-11-02.png. No deployment or commit.

## Notifications minimal single sheet — 2026-11-02

Latest request supersedes the split sidebar and intermediate compact two-column version. One centered max-860px sheet now contains the active room selector, segmented event categories, unboxed switch rows, selected-rule disclosure, Delivery disclosure and explicit Save footer. Reused roomPickerOpen for desktop and phone; search/filters/list appear inline only when expanded, as two columns on desktop and one on phone. Selecting a room closes the picker and focuses the editor; Escape closes it and focuses the trigger. No hooks were added, preserving Fast Refresh preference state. Removed repeated visible room headings; accessible headings still label picker/editor regions.

Browser tested selecting room 2 and returning to room 1 (two existing checked phases retained, Save still disabled), plus Escape on phone. No preference toggles or saves. No horizontal overflow at 768/390px. Typecheck and 35 push/header/mobile-settings tests passed. Restored original viewport and room 1. Screenshot /tmp/operatingroom-notifications-minimal-2026-11-02.png. No deployment or commit.

## Notifications four simultaneous cards — 2026-11-02

Repeated request for a different, better organized iOS design: replaced the single-sheet tabbed editor with four simultaneously rendered category cards. Room selector and Delivery sit in a compact top row. Cards have tinted decorative icons, selected/available counts, category-specific bulk buttons and existing iOS switches. Four columns >=1440px, two at 768–1439px and one on phones; hospital phase dots and explicit save remain. Bulk actions now receive their category explicitly instead of relying on the active tab. Removed obsolete tab state/styles. Page initially had no unsaved changes; Fast Refresh reloaded saved preferences (two phases in room 1). User continued interacting during QA; current unsaved edits were left untouched.

Typecheck and 35 existing push/header/mobile-settings tests pass. Two new mocked component tests verify simultaneous groups and category/room isolation through bulk select/deselect and explicit Save (no live writes). Browser no horizontal overflow at 1280/768/390px, four cards present at all widths. Restored normal viewport. Screenshot /tmp/operatingroom-notifications-four-cards-2026-11-02.png. No notification saves, deployment or commit.

## Notifications always-visible room boxes — 2026-11-02

Replaced the collapsible room selector with a permanently visible wrapping grid of compact name buttons. Selected room has a pale border/fill and white label. Search and All/Followed filters remain. Room selection keeps focus on the button and no longer closes or scrolls the picker. Desktop gives the grid available width beside a 280px Delivery panel; below 1100px these stack. Removed the obsolete iOS hiding selector and explicitly override the legacy mobile collapse rule. Retained the unused roomPickerOpen hook slot temporarily to preserve the user's unsaved preferences through Fast Refresh; remove during a future safe cold restart.

Browser confirmed 15 boxes on desktop, visible grid and no horizontal overflow at 390/768px, then restored viewport. User interacted with room/filter controls during QA; no switches, Save, reload or navigation were used. Typecheck, all 37 push/header/mobile-settings/component tests and diff whitespace checks pass. Screenshot /tmp/operatingroom-notification-room-boxes-2026-11-02.png. No deployment or commit.

## Acute header status matches ARO — 2026-11-02

Compact AcuteTimelineStatusTile now renders a direct bare Siren icon, one caption and a compact count badge. Removed its nested coloured icon surface and second waiting-count line in compact mode. Shares ARO height/padding/caption rules, with additional width for the longer name; preserves counts, error/loading labels, permissions and navigation. Normal noncompact component remains unchanged. Browser confirmed matching icon/caption positions at 1543px and 768px without overlap; restored viewport. Screenshot /tmp/operatingroom-acute-status-aligned-2026-11-02.png.

Typecheck and diff whitespace checks pass. Targeted rendering checks cover compact counts 0/5, loading, error and navigation. Existing tests/acute/timeline-integration.test.js cannot start because its pre-existing setup expects a noncompact desktop status tile removed by an earlier header redesign (originalTileUses length 0 vs expected 1); left that unrelated suite unchanged. No clinical actions, deployment or commit.

## Dashboard vertically centered responsive cards — 2026-11-02

User reported excessive empty space below the Cards grid on a tall display. Cards/iOS content now grows into available space and centers its proportional grid vertically between the shared heading and brand footer; short viewports retain intrinsic grid height and scrolling. Grid measurement uses the stable parent content top rather than the moving centered grid top, preventing resize feedback and keeping scroll-offset cancellation. No card proportions, clinical fields, controls, palette or mobile layout changed.

Browser at 1920x1200: 15 rooms in 5x3, 45.789px equal free space above/below within the card area, no vertical overflow. At 768x900: readable two columns, all 15 rooms accessible, no artificial top offset or horizontal overflow. At 390x844: mobile overview intact without horizontal overflow. Restored original viewport. Typecheck and 84 layout/measurement/header/mobile tests pass, including a new regression assertion for centered-grid measurement stability. Screenshot /tmp/operatingroom-dashboard-centered-2026-11-02.png. Initial navigation auto-review was rejected due to hypothetical unsaved edits; a fresh read confirmed the active Timeline had no open editor, and the subsequent navigation was approved. No clinical writes, deployment or commit.

## Dynamic timeline range — 2026-11-02

User approved implementation of the proposed automatic range. New lib/timeline-visible-range.ts derives one timestamp scale from all rooms: one hour before the earliest relevant completed/live cycle, two hours after the latest active estimate (at least now), rounded outwards to quarter-hours. Before the first cycle it uses the first plan or enabled shift start while retaining the current time. Overnight active cycles retain their actual start; operational-day membership and queries remain unchanged. Recorded/planned days use their own first/last records; empty dated views retain the selected operational day.

hooks/useTimelineVisibleRange.ts expands immediately, delays contraction until bounds remain stable for 30 seconds, freezes during details/tooltips/dialogs, and resets on hospital/day/mode changes. Live targets update per minute and on data changes. TimelineModule, TimelineAxisHeader and TimelineRoomRow now share the same scale for ticks, grid, phases, projections, current time, warnings, acute proposals and shift-end markers. Fractional-edge and narrow-screen hour labels avoid overlap. Existing clinical handlers, colours and independent mobile view remain intact.

Typecheck, diff whitespace and 40 focused calculation/render/history tests pass, including midnight, DST, missing/expired estimates, stabilization, nested projection alignment and tick labels. Browser verified live range 06:30–14:45, unchanged bounds under room filtering, history with an overnight cycle, and 768px without horizontal overflow or overlapping labels. Restored all-room live view and original 1543x1109 viewport. Screenshot /tmp/operatingroom-timeline-dynamic-range-2026-11-02.png. No clinical writes, deployment or commit.

## Timeline header surface matches room rail — 2026-11-02

The hour track now shares the exact room-label/room-rail background rule in timeline-refinement.css and timeline-ios.css. The optional iOS header wrapper is transparent to avoid stacking a second tint. Browser verified identical rgba(8, 15, 38, 0.38) on all three standard surfaces; geometry and timing remain unchanged. Diff whitespace check passes. Screenshot /tmp/operatingroom-timeline-matched-header-background-2026-11-02.png. No UI navigation, clinical writes, deployment or commit.

## Compact iOS room and cycle detail sheets — 2026-11-02

User requested more compact, better arranged iOS popups for room labels and individual cycles. The shared popup-layout max-width rule was overriding the Tailwind maximums and stretching both across the workspace. Added timeline-detail-sheet.css and scoped classes to the daily statistics panel in TimelineModule and the desktop RoomDetailPopup: 680px width, 28px corners, calm nearly opaque navy surface, sticky heading/round close control, compact summary, grouped vertical phase rows with full names/durations/shares, and two-row facts. Configured phase colours remain in circular markers and the composition bar; neutral text improves contrast. Cycle headline now displays its existing measured duration instead of step-index completion percentage. Recommendations use a native expandable disclosure. Mobile detail, clinical callbacks and all calculations are unchanged.

Browser verified 680px panel at 1543px, 640px panel with sidebar gutter at 768px, and internal scrolling at 1024x600 with close/header remaining visible; no horizontal overflow. Live and recorded cycle views plus day summary and disclosure inspected. Restored normal viewport, left the recorded room-5 cycle open (user was inspecting it during QA). Typecheck, 39 cycle/history/row-render checks and diff whitespace checks pass. Screenshots /tmp/operatingroom-cycle-ios-detail-2026-11-02.png and /tmp/operatingroom-day-ios-detail-2026-11-02.png. No clinical writes, deployment or commit.

## Softer iOS detail refinement — reverted 2026-11-02

Further refined the same two detail panels at the user's request. Kept their 680px maximum and navy surface, with 30px outer corners, quieter inset surfaces, 48px primary metrics and a small shared TimelinePhaseDistribution SVG. The ring uses measured shares and the original configured workflow colours; it explicitly labels an empty measurement and never implies cycle completion. Phase rows now place the duration above the smaller percentage, with soft tinted circular markers and inset separators. Native recommendation disclosure and grouped facts remain; the close button has a 44px target and stays in the sticky header. All clinical data calculations and the separate mobile cycle detail are unchanged.

Typecheck and 41 scoped tests passed, including new rendered-graph checks for configured colours, omission of future/invalid measurements and empty states. Browser checked 1543px, 768x900 and 1024x600: no horizontal overflow; phase rows fit, the recommendation disclosure works, and the close button remains visible while scrolling. Restored normal viewport and left the day summary open. Screenshots /tmp/operatingroom-cycle-soft-ios-2026-11-02.png and /tmp/operatingroom-day-soft-ios-2026-11-02.png. No clinical writes, deployment or commit.

User then requested one step back. Reverted only this refinement: restored the preceding compact detail stylesheet, composition bars and phase markers in both panels, and removed the newly introduced distribution component and its tests. The earlier compact 680px iOS detail implementation remains current.

## Timeline track background matches the room rail — 2026-11-02

Extended the shared axis/room-label background rule to timeline-room-track in both standard and optional iOS appearance. Removed the live track's inline transparent override and kept the room label on the same surface during row hover. This also covers dated rows; workflow blocks, emergency banners and timeline geometry are unchanged. Browser verified all 15 visible label/track pairs and the axis use rgba(8, 15, 38, 0.38). All 22 row-render checks and diff whitespace checks pass. Screenshot /tmp/operatingroom-timeline-unified-background-2026-11-02.png. No clinical writes, navigation, deployment or commit.

## Opaque, uniform timeline surface — 2026-11-02

User clarified that the application gradient must not show through as a coloured veil. Replaced the translucent backgrounds with one --timeline-surface: #080f26 token on the desktop workspace. Scheduler shell (including empty space), axis header, hour track, room labels and tracks all use the same opaque surface in standard and optional iOS appearance. Clinical phase colours and the application header remain intact. Browser verified all 34 rendered surfaces have rgb(8, 15, 38) and background-image: none; screenshot /tmp/operatingroom-timeline-solid-background-2026-11-02.png. Diff whitespace check passed. No clinical writes, navigation, deployment or commit.

## Visible row dividers on opaque canvas — 2026-11-02

The new opaque child surfaces covered the parent row's inset separator shadow. Added a non-interactive 1px ::after divider above each row's label and track, spanning the full width without affecting layout. Uses rgba(174,195,232,.28) in standard and optional iOS desktop views, including dated rows. Browser confirmed all 15 dividers are 1px high, full-width, above the opaque surfaces and pointer-events:none. Visual check and diff whitespace check passed. Screenshot /tmp/operatingroom-timeline-row-dividers-2026-11-02.png. No clinical writes or navigation.

## Softer dividers and subtle timeline transparency — 2026-11-02

At the user's request, reduced the horizontal divider alpha from .28 to .16 and changed the shared navy surface token to rgba(8,15,38,.8). Existing layered surfaces retain a restrained, nearly uniform appearance with slight transparency. Row geometry, clinical colours and controls are unchanged. Browser confirmed the shared colour and all 15 dividers, and visually checked the result at the normal viewport. Diff whitespace check passed. Screenshot /tmp/operatingroom-timeline-subtle-surface-2026-11-02.png. No clinical writes or navigation.

## Additional timeline transparency — 2026-11-02

Reduced the shared navy background alpha from .8 to .65 at the user's request. Verified the rendered track uses rgba(8,15,38,.65), and visually checked the normal viewport. Dividers, phase colours and layout remain unchanged. Diff whitespace check passed. Screenshot /tmp/operatingroom-timeline-more-transparent-2026-11-02.png. No clinical writes or navigation.

### 2026-11-05 — Omezení zbytečné práce při startu
- App již po přihlášení automaticky neimportuje Timeline s vynuceným idle timeoutem 1,5 s. Modul zůstává dynamicky načítaný při otevření.
- Dashboard již automaticky nezahřívá Three.js/3D projekt při zobrazení Karet. Zachované načtení při ukázání na přepínač, focusu a skutečném výběru 3D; odmítnutý předběžný import je ošetřen.
- RoomCard používá existující sdílený čas po minutách, pokud nemá aktivní odhad konce nebo je pauza/zámek/nouze. Karty s odhadem a bez prioritního stavu nadále používají sekundy pro přesný odpočet. Data/realtime ani vzhled nezměněny.
- TypeScript prošel. Cílené testy room-card a view-restoration prošly, včetně nové regrese časové granularity. Širší dashboard sada 433/436; tři nesouvisející neúspěchy v mobile-alerts-orbit, mobile-card-consistency a mobile-overview-orbit očekávají starší mobilní design. Jejich produkční soubory v této úpravě nezměněny.
- Browser ověřil 15 karet bez horizontálního přesahu. Přesná časová metrika zrychlení nebyla dostupná; žádný procentní slib. Lokální Next dev navíc kompiluje moduly na požádání. Bez restartu, nasazení či zásahu do ostatní rozpracované práce.

## 2026-11-07 — Omezení datových přenosů bez omezení provozu

- `lib/db.ts` nový `fetchOperatingRoomsSnapshot`: každá kontrola stáhne úplný stránkovaný seznam `id,state_revision`; data/archiv se dočtou jen pro změněné, nové nebo nově požadované detailní sály. Nezměněné DB řádky zůstávají v soukromém snapshotu hooku. Personál se při kontrole znovu ověří, takže fungují i změny/smazání členů týmu. Prázdný seznam je platný, chyba dotazu nikoliv.
- Revizní trigger `operating_rooms_bump_state_revision` byl přímo read-only dotazem na katalog skutečného projektu operatingroom ověřen: zapnutý BEFORE UPDATE, vždy zvýší state_revision a updated_at. Bez úprav schématu, RLS, účtu či plateb. Starší instalace při chybě revizního dotazu použijí původní plné načtení.
- `hooks/useOperatingRoomsData.ts`: snapshot vázaný na nemocnici/tokenRevision, žádná sdílená cache mezi přihlášeními. Zachované intervaly 120 s s realtime / 15 s bez něj, focus/reconnect a všechny klinické akce. Souběžná načtení jsou seřazená; upgrade na plnou historii ji nesmí ztratit. Novější realtime revize má přednost před starším dotazem. DELETE během dotazu nezpůsobí obnovení smazaného sálu. Pozdní detaily po změně scope se zahodí. Síťová chyba nevymaže viditelné sály.
- `lib/db.ts` historie: jen shodné právě běžící dotazy na historii sdílí požadavek; po dokončení i chybě se záznam odstraní. Zachované všechny stránky/metadata/progress, izolace nemocnice/filtrů/klienta/tokenové generace. `lib/supabase.ts` přidal číselnou revizi přístupu, obsah tokenu se neloguje ani neukládá do klíče. Žádná dlouhodobá cache historie, která by mohla skrýt pozdní opravy či smazání.
- `contexts/RealtimeContext.tsx`: callback z již zrušeného kanálu nic nepředává. Počet tabulek, realtime topologie a doručování klinických změn/oznámení nezměněny. Zúžení payloadu samotných Postgres Changes by vyžadovalo samostatný návrh databázového broadcastu; zde bez změn.
- Ověření: 32 cílených runtime testů (snapshot, hook, realtime teardown, historie) prošlo; TypeScript a diff whitespace prošly. Syntetický test dvou nezměněných sálů s velkou historií měří následný přenos pod 1 % prvního načtení — NENÍ to změřená celková produkční úspora. Nové soubory `tests/operating-rooms/bandwidth-snapshot.test.js`, `bandwidth-hook.test.js`, `realtime-teardown.test.js`; doplněn `tests/statistics/performance-history.test.js`.
- Celé `npm test`: 1428 prošlo, 14 selhalo, 1 přeskočeno (běh před přidáním 7 hook testů). Čtyři PostgreSQL integrační testy blokovalo prostředí (`shmget Operation not permitted`); ostatní selhání jsou testy očekávající dřívější mobilní/plánovací vzhled nebo chybějící testovací náhrady novějších komponent (`LiveClock`, hook hodin). Neprohlašovat celé testy za zelené.
- Browser: nové načtení dashboardu 15 sálů, otevření Timeline a návrat, beze změn klinických dat. Snímek `/tmp/operatingroom-bandwidth-2026-11-07.png`. Po nočním přerušení byly ve starých konzolových záznamech chyby expirovaného JWT; nové načtení obnovilo session a živý kanál. Nic nebylo nasazeno; produkční úspora nastane až po nasazení změn.

## 2026-11-07 — Upřesnění: hlavní problém je počet Realtime zpráv

Uživatel výslovně ukázal Realtime Messages 6 794 835 / 5 000 000 a denní špičky kolem 2,2 milionu. Úsporu JSON přenosů ze snapshot testu NEZAMĚŇOVAT za úsporu počtu Realtime zpráv.

Read-only šetření na skutečném projektu:
- `pg_stat_user_tables`: operating_rooms 919 424 UPDATE, oproti 6 740 vloženým room_status_history. Jde o kumulativní počitadla, přesný interval resetu není známý.
- `pg_stat_statements`: dvě nejčastější normalizované operace nastavují/mažou `aro_overtime_since` (837 475 a 612 405 volání). Počty calls nejsou měřením doručených Realtime zpráv ani přesným počtem změněných řádků.
- Dosavadní Timeline každých 10 sekund znovu rozhodovala v každé záložce z lokálního času, dne a načteného stavu; přímé SET-if-null a CLEAR-if-not-null chránily proti souběhu ve stejném směru, nikoliv proti opačným rozhodnutím různých klientů. To vytvářelo podmínky pro zpětnovazební smyčku plných operating_rooms UPDATE a jejich rozesílání.

Připravená lokální oprava:
- `lib/aro-overtime.ts` sdílí čistý výpočet ARO v pevné zóně zařízení (default Europe/Prague, volitelně NEXT_PUBLIC_OPERATINGROOM_TIMEZONE). Nezávisí na TZ počítače. Ukotvuje směnu k začátku výkonu a řeší půlnoc/letní čas.
- Nový POST `/api/rooms/aro-overtime` přijímá jen roomId/hospitalId, nikoliv požadovaný příznak či klientský čas. Ověří session, nemocnici a CSRF; přečte úzký aktuální stav a rozhodne serverovým časem. Shodný stav znamená žádný UPDATE. Změnu chrání revize a původní příznak; nepřepisuje fázi, pacienty ani historii.
- Timeline již přímo nevolá SET/CLEAR z view. Žádost o ověření stejného pozorovaného stavu po úspěchu neopakuje při každém tiknutí; chyby mají 60s retry, nová klinická změna smí ověření spustit ihned. Historické zobrazení nic nepersistuje. Kompatibilní mark/clear exporty v lib/db.ts také nově volají kanonický endpoint, žádný přímý zápis flagu z klienta.
- Testy ověřují 200 opakovaných požadavků s jediným potřebným zápisem, zakázané opačné klientské příznaky, 600 tiknutí se stejným stavem jen s jednou žádostí, retry, CAS/auth/CSRF/tenant a skutečné procesy s TZ Praha/Toronto/UTC. TypeScript prošel; neautentizovaný POST na běžícím localhost endpointu vrací 401 bez zápisu.
- Nic nebylo nasazeno ani změněno v produkční databázi. Staré běžící klienty je nutné po nasazení obnovit, u zabalené iOS verze vydat odpovídající aktualizaci. Nelze slíbit procento celkové produkční úspory před měřením po nasazení.

## 2026-11-07 — Schválená optimalizace a produkční nasazení

Uživatel schválil provedení celého navrženého postupu. Předchozí odstavec „nic nebylo nasazeno“ platil před tímto krokem; nyní jsou níže uvedené změny aplikované.

- Produkce Supabase `krljrxescufmdtfvlaqm`: aplikovány migrace `20261107202209_guard_aro_overtime_realtime_feedback.sql`, `20261107210115_room_live_state_projection.sql`, `20261107211631_statistics_comparison_summary.sql`. Názvy místních souborů po aplikaci sjednoceny se skutečnými verzemi historie Supabase. ARO ochrana běží BEFORE revizním triggerem pouze pro samostatné ARO zápisy; skutečné změny klinických polí se nepřeskakují. První aktivace zůstává zachovaná. SQL používá Europe/Prague stejně jako současný výchozí server/klient; při změně této zóny je nutná společná úprava.
- Nová RLS tabulka `operating_room_live_state` je chráněná stejným nemocničním JWT jako původní tabulka; klienti mají jen SELECT. Interní trigger s pevným search_path a bez klientského EXECUTE zrcadlí aktuální stav v téže transakci. Vynechává `completed_operations`, ponechává aktivní fáze/status_history. `archive_changed` vyvolá dočtení právě jednoho sálu. Původní publication pro staré App Store/TV klienty zůstává. Nový klient přes `lib/room-live-transport.ts` bezpečně zvolí jediný zdroj, při chybě sondy původní tabulku; nepřihlašuje oba současně.
- `useOperatingRoomsData`: archiv se nevyprázdní úzkou událostí. Opožděný detail nepřepíše novější revizi ani neobnoví smazaný sál. Předchozí snapshot optimalizace a stejné obnovovací intervaly zůstávají.
- `RealtimeContext`: klinické tabulky rooms/history/staff/workflow/settings stále trvale živé; devices/logs/departments/allocations podle skutečných odběratelů, reference counting, jednorázové dočtení po připojení/reconnectu a unikátní názvy kanálů proti SDK opětovnému použití při rychlém zavření/otevření. Všechny dotčené pomocné zdroje mají catch-up callback. Historický standardní Timeline header již nepředkládá dnešní ARO/akutní dlaždice jako historický stav.
- `statistics_period_summary` vrací přesné tři metriky pro jedno období namísto řádků historie. RPC SECURITY INVOKER pouze service_role, HTTP endpoint `/api/statistics/comparison` ověřuje session/nemocnici/práva modulu a vrací private,no-store. Hook zahrnuje tokenRevision, změny historie a reconnect obnovují úzký souhrn s 150ms sloučením dávky. Starší server/RPC používá původní přesný výpočet; tento fallback se NEopakoval při každé události. Optimalizováno konkrétně srovnání období (devět čísel); detailní analytické grafy/exporty nadále dostávají potřebnou úplnou historii.
- Všechny 1 518 testy prošly, 0 chyb a 0 přeskočených; log `/tmp/orm-optimization-all-checks.log`. Včetně posledního původně přeskočeného e-mailového SQL testu. Skutečné PostgreSQL testy běžely na samostatných dočasných databázích/unikátních rolích přes volbu ORM_TEST_LOCAL_SERVER, protože nové initdb clustery vyčerpaly macOS SysV IPC. Existující aplikace/data se nepoužila ani nepřepsala. Výchozí izolovaný cluster zůstává podporovaný. Po zarovnání názvů migrací znovu 18 cílených SQL/API testů prošlo.
- TypeScript, kontrola whitespace i kontrola tajemství prošly. Produkční Next.js build a mobilní Vite build prošly. Opraveny zastaralé testovací mocky a kontrakty již přijatého designu; nebyly vynechány klinické kontroly.
- Vercel projekt `operatingroom`, ID `prj_hxS8ADbM0R37UjYJzNkDi99Hfr1f`, tým `team_672PomBaMNzwMVeUo8CT9uQ2`. Nasazení ze současného necommitovaného pracovního stromu `medrox_op_room_ver_0_2` (HEAD `4fa356344da5aae92373b35601592bf9ef0b6345` NEpopisuje všechny nasazené změny). Deployment `dpl_EEao3yCCJM5E3gNxmjKr1sirFbpb`, URL `https://operatingroom-kzsftp59u-jaroslav-jedlickas-projects.vercel.app`, READY. Nejdříve --prod --skip-domain, kontrola homepage200 a nových API401 bez přihlášení, pak promote. Ověřené aliasy `www.operatingroom.eu`, `operatingroom.eu`, `v0-software-ecru.vercel.app`. Veřejná homepage200 a comparison401 po přepnutí. Lokální zastaralý projectName v .vercel je v0-software, ale ID odpovídá ověřenému operatingroom; vercel.json určuje Next.js přes starší Vite preset projektu. Nic nebylo commitováno ani resetováno.
- `.vercelignore` doplněno o *.p8, .local-secrets a supabase/.temp; dry deploy potvrdil vyloučení lokálních tajemství/.env/native projektů. Webová produkce je vydaná; nový nativní balíček nebyl nahrán do App Store. Databázová ARO ochrana už pomáhá starým klientům, úzký transport potřebuje nový web nebo příští nativní balíček. Skutečné doručení APNs na fyzický iPhone v tomto kroku neověřováno; klinické akce ani testovací oznámení nebyly odesílány.
- Před opravou 20:18:28 UTC operating_rooms n_tup_upd=950621; po opravě 22:09:30 UTC=950622. Jde o krátké období a jinou provozní aktivitu, NENÍ to procento produkční úspory. Všech 34 skutečných sálů zrcadleno, nulové nekonzistence. Porovnání reprezentace aktuálního snapshotu: 906857 B plně / 62313 B bez archivu (~93 % méně), nikoliv pokles celkové fakturované spotřeby. Read-only měřicí skript `supabase/operations/measure-bandwidth-optimization.sql`; skutečné denní GB/zprávy porovnat po 24–72 h podle projektu a služeb, při srovnatelném klinickém provozu a počtu klientů. Zpětně již vyčerpané kvóty neklesnou. Automatické budoucí sledování nevytvořeno.
- Supabase security advisors před/po: žádné nové nálezy pro tyto funkce/tabulku. Stávající upozornění starších triggerů/search_path a interních RLS tabulek nebyla součástí této změny.
- Finální produkční browser QA: obnovena existující přihlášená karta www.operatingroom.eu, nový dashboard načetl všech 15 sálů dané nemocnice a statistické srovnání zobrazilo skutečné hodnoty. Lokální Timeline/detailní historie/statistiky také ověřeny bez klinických zápisů; obě karty vráceny na dashboard. Kontrola nové Vercel deployment: za posledních 30 min žádné chybové runtime záznamy a žádné HTTP 5xx (výstup pouze summary, žádné záznamy). Poslední DB kontrola 22:36 UTC: source/live obě 34, 0 nesouladů revizí/nemocnice, source n_tup_upd 950626. Fyzický iPhone ani nové App Store vydání nebyly součástí této kontroly.


## 2026-11-08 — iOS optimalizace 1.0.3 (24), čeká na přihlášení Xcode

- Uživatel výslovně zvolil „App Store – odeslat Apple ke schválení a vydání“. Odeslání a automatické veřejné vydání po schválení je autorizované; neptej se znovu bez nového konkrétního důvodu. Webová produkce zůstává dpl_EEao3yCCJM5E3gNxmjKr1sirFbpb.
- Vite mobilní sestavení chybějícím define pro NEXT_PUBLIC_OPERATINGROOM_TIMEZONE ponechávalo process.env v klientském ARO helperu. Opraveno ve vite.mobile.config.ts, nový skutečný Vite regresní test tests/mobile/aro-timezone-bundle.test.js ověřuje běh bez globálního process, výchozí zónu/Prahu/Toronto. Mobilní build a cap sync ios prošly.
- Kompletní testy se všemi PostgreSQL opt-in volbami: 1519 PASS, 0 fail, 0 skip; /tmp/orm-ios-release-24-tests-all.log. Typecheck PASS. Archiv obsahuje všech 185 mobilních souborů s přesnou SHA shodou, bez process.env.
- Vytvořen a podepsán archive-time override 1.0.3 (24), bez změny výchozího project.pbxproj version/build: output/releases/ios-optimization-2026-11-08/Operatingroom-1.0.3-24.xcarchive. Bundle operatingroom.eu, team 2J4JJ3SYPV, profile 90b83d3f-fcf2-491a-865b-4fbf5bdf16a0 obsahuje aps-environment production. Použít konkrétní signing SHA F0DC348AC17593912FD1DFE98E25D31B536D29B0; druhý certifikát se stejným názvem profilu neodpovídá. codesign --verify --deep --strict PASS mimo omezený filesystem. IPA export prošel; soubory a SHA v release.json vedle archivu.
- App Store Connect app 6768817906: existující public 1.0.2 (23) Ready for Distribution, nejnovější TestFlight také23. Vytvořen draft1.0.3 Prepare for Submission, uložené české release notes o přenosech dat, statistikách, timeline a stabilitě; doplněna review poznámka, stávající credentials/screenshots/privacy ponechány. Automatically release this version bylo přeneseno jako vybrané. URL https://appstoreconnect.apple.com/apps/6768817906/distribution/ios/version/inflight .
- Upload přes xcodebuild -exportArchive destination=upload selhal Failed to Use Accounts: u účtu jedlicka.jaroslav@gmail.com chybí Xcode-Token, další starý účet missing Xcode-Username. Archiv i IPA jsou v pořádku; zatím NIC NENAHRÁNO A NEODESLÁNO KE KONTROLE. Nepředstírat dokončení. Browser ASC login funguje. Xcode Settings → Apple Accounts ukazuje účet a team, ale CLI credentials nefungují. Uživatel požádán o obnovení přihlášení přímo v Xcode, nikdy nežádat heslo/OTP v chatu. Po odpovědi zopakovat připravený upload, ověřit zpracování24, přiřadit build do1.0.3 a dokončit Add for Review/Submit v ASC.
- Aktuální zdrojový pracovní strom zůstává necommitovaný ve stejné větvi, žádný reset/stash. Fyzické doručení APNs ani klinické změny se při vydání netestovaly.

### 2026-11-08 — iOS 1.0.3 (24) nyní úspěšně odeslána ke kontrole Apple

Předchozí blok o přihlášení byl vyřešen: uživatel potvrdil „Přihlášeno v Xcode“. Připravené xcodebuild -exportArchive destination=upload proběhlo úspěšně 04:56 Europe/Prague. App Store Connect potvrdil Complete / Ready to Submit, build ID bb8a8ab5-779c-447e-8500-43021f0e4973.

Build24 byl přiřazen k1.0.3, uložen a přes Add for Review → Submit for Review finálně odeslán. Apple UI potvrdilo „1 Item Submitted“ dne8.11.2026 kolem05:11Europe/Prague. Submission835b34bb-c18a-4075-9b2b-a043d0d97b71; URL https://appstoreconnect.apple.com/apps/6768817906/distribution/reviewsubmissions/details/835b34bb-c18a-4075-9b2b-a043d0d97b71 . Automatické vydání po schválení bylo vybrané AFTER_APPROVAL, okamžitě všem uživatelům bez phased release. Apple teprve provede review, veřejné vydání1.0.3 NENÍ ještě potvrzené.

Doklad UI /tmp/operatingroom-1.0.3-24-submitted.png i kopie vedle archivu; finální manifest output/releases/ios-optimization-2026-11-08/release.json. 1519testůPASS,0fail/skip, typecheckPASS, podpis/productionAPNsPASS,185assetsSHAexact. Příprava nepozměnila clinicaldata, žádné skutečné oznámení/physicaliPhone delivery test nebyly provedeny.
