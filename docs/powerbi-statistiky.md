# Statistiky v Microsoft Power BI

Aplikace vydává agregované statistiky sálů ve formátu JSON na adrese

```
https://operatingroom.eu/api/statistics/powerbi
```

Čísla se počítají stejnou funkcí jako export statistik v aplikaci
(`buildStatisticsPeriodExport`), takže souhlasí s PDF/CSV/JSON exportem
za stejné období a se stejným filtrem krátkých fází.

## Co odpověď obsahuje a co ne

Jen agregace: denní souhrny za zařízení a sály, vytížení podle rozpisu,
ÚPS, fáze, výkonnost (průměr, medián, P90), notifikace podle typu a sálu,
referenční náklady a kontrolu kvality záznamů.

Odpověď **neobsahuje** jména personálu ani pacientů, výkony, volný text
důvodů notifikací, zdrojové řádky historie ani jednotlivé dokončené
cykly (časy konkrétních operací). Endpoint `custom_reason` z databáze
ani nenačítá.

## Klíč pro nemocnici

Každá nemocnice má vlastní klíč. Klíč samotný aplikace nikde neuchovává,
ukládá jen jeho otisk (SHA-256). Platí klíče ze dvou míst:

### A) Správa v aplikaci (doporučeno)

Předpoklad: jednou spuštěný `scripts/24-powerbi-keys.sql` (tabulka
`powerbi_keys`, přístupná jen serveru — RLS bez politik, bez práv pro
`anon` a `authenticated`).

1. Superadministrátor otevře **Nastavení systému → Zařízení** (na
   počítači), vybere nemocnici a v části **Klíče pro Power BI** zadá název
   klíče (např. „Power BI – vedení“) a zvolí **Vytvořit klíč**.
2. Klíč se zobrazí **jen jednou** i s adresou endpointu. Zkopírujte ho a
   předejte správci Power BI bezpečnou cestou. Po zavření ho aplikace už
   neukáže.
3. Seznam ukazuje název, poslední 4 znaky, autora, datum vytvoření a
   **poslední použití** — nepoužívané klíče jsou tak dobře vidět.

**Zneplatnění:** tlačítko **Zneplatnit** u klíče. Platí okamžitě, bez
nasazení. Záznam zůstává v seznamu kvůli dohledatelnosti. Zařízení může
mít nejvýše 5 platných klíčů najednou.

### B) Proměnná prostředí na Vercelu (záloha)

Otisky v `POWERBI_STATISTICS_KEYS` platí dál a mají přednost — fungují i
bez tabulky v databázi. V nastavení se u zařízení zobrazí jen jejich počet.

1. Vygenerujte klíč (nic nezapisuje do databáze ani na Vercel):
   ```bash
   node scripts/powerbi-key.mjs <id-nemocnice>
   ```
2. Vypsaný **klíč** předejte správci Power BI bezpečnou cestou. Znovu se
   nezobrazí.
3. Vypsanou **položku** `id-nemocnice:otisk` vložte na Vercelu do proměnné
   `POWERBI_STATISTICS_KEYS` (prostředí Production). Více nemocnic nebo
   klíčů oddělte čárkou. Po změně je nutné nové nasazení.

**Zneplatnění:** odeberte položku z `POWERBI_STATISTICS_KEYS` a nasaďte
znovu. Power BI pak dostane odpověď 401.

## Parametry

| parametr | význam | výchozí |
|---|---|---|
| `od`, `do` | provozní dny `RRRR-MM-DD` (07:00–07:00 Europe/Prague), oba včetně, nejvýše 366 dní | posledních 90 dní do dneška |
| `tabulka` | vrátí jen jednu tabulku (pole řádků) | všechny tabulky v jednom objektu |
| `kratkeFaze` | `vyloucit` = souhrny fází jen ≥ 1 min, `zahrnout` = všechny | `zahrnout` |

## Tabulky

| tabulka | řádek = | hlavní sloupce |
|---|---|---|
| `meta` | jeden řádek | období, časové pásmo, celkové vytížení, počet notifikací, omezení výpočtu |
| `dailyFacility` | den | `events`, `phases`, `phaseSeconds`, `cycles`, `cycleSeconds`, `notifications` |
| `dailyRooms` | den × sál | totéž za sál, `roomId`, `roomName` |
| `utilizationRooms` | sál | `capacitySeconds`, `activeSeconds`, `utilizationPercent`, ÚPS |
| `utilizationDaily` | den | totéž po dnech |
| `phases` | fáze | `count`, `seconds` (s filtrem), `rawCount`, `rawSeconds` |
| `performance` | metrika × (zařízení nebo sál) | `averageMinutes`, `medianMinutes`, `p90Minutes`, `observed`, `coverage` |
| `notificationTypes` | typ notifikace | `count`, `sharePercent` |
| `notificationRooms` | sál | počty podle důvodu |
| `roomCosts` | sál | `recordedPhaseSeconds`, `currentRateCzkPerHour`, `referenceCostCzk` |
| `quality` | kontrola | `count` |

Doby jsou v sekundách, procenta 0–100. Chybějící hodnota je `null`
(např. sál bez rozpisu nemá procento vytížení) — nikdy se nenahrazuje nulou.

## Napojení v Power BI Desktop

1. **Získat data → Web → Upřesnit.**
2. Adresa, např.
   `https://operatingroom.eu/api/statistics/powerbi?tabulka=dailyRooms&od=2026-01-01&do=2026-12-31`
3. Při dotazu na přihlášení zvolte **Základní (Basic)**: uživatelské jméno
   libovolné (např. `powerbi`), heslo = klíč. Úroveň oprávnění: adresa
   `https://operatingroom.eu/api/statistics/powerbi`.
4. V Power Query: **Do tabulky** (seznam záznamů) → rozbalit sloupce →
   nastavit typy (`date` jako datum, `…Seconds` jako desetinné číslo).
5. Pro každou další tabulku přidejte dotaz se stejnou adresou a jiným
   parametrem `tabulka`.

Pevné období lze nahradit klouzavým: parametry `od` a `do` vynechte
(posledních 90 dní), nebo je v M sestavte z `DateTime.LocalNow()`.

Ukázkový dotaz v M (Upřesňující editor):

```m
let
    Zdroj = Json.Document(Web.Contents("https://operatingroom.eu/api/statistics/powerbi",
        [Query = [tabulka = "dailyRooms", od = "2026-01-01", do = "2026-12-31"]])),
    Tabulka = Table.FromRecords(Zdroj),
    Typy = Table.TransformColumnTypes(Tabulka, {{"date", type date}, {"cycleSeconds", type number}, {"phaseSeconds", type number}})
in
    Typy
```

Základní adresa v `Web.Contents` je pevná a období je v `Query` — tak
Power BI Service povolí plánované obnovení bez brány.

## Plánované obnovení v Power BI Service

Po publikování sestavy: **Sémantický model → Nastavení → Přihlašovací
údaje ke zdroji dat → Upravit**: ověřování *Základní*, jméno `powerbi`,
heslo = klíč, úroveň ochrany osobních údajů *Organizační*. Poté zapněte
plánované obnovení. Brána není potřeba.

## Chybové odpovědi

| kód | význam |
|---|---|
| 400 | chybné období, tabulka nebo parametr |
| 401 | chybějící, neplatný nebo odvolaný klíč |
| 403 | modul Statistiky je v nemocnici vypnutý |
| 503 | data se nepodařilo načíst; obnovení raději selže, než aby vrátilo nuly |
