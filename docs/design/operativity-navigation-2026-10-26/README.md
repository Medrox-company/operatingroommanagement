# Kruhová navigace rozpisu — 26. 10. 2026

Uživatel vybral první návrh vějíře a následně jeho úpravu bez vnějšího boxu, s rozostřením pouze za nabídkou. Implementaci schválil zprávou „ano pracuj“.

## Výsledek

Původní levé menu zůstává transparentní a široké 96 px. Po otevření pracovního rozpisu se mezi standardní moduly přidá jediná ikona „Navigace rozpisu“, za Timeline; pokud tento modul není povolený, za první dostupný modul. Standardní moduly, zprávy a odhlášení zůstávají dostupné. Rozšířený 300px panel a odsazení obsahu 324 px jsou odstraněné.

Nabídka má čtyři výseče: Provoz, Plánování, Přehledy a Systém. Výběr skupiny mění pouze podnabídku. Sekce se otevírá až výběrem konkrétní položky. Zobrazené položky vycházejí ze stejného `allowedViews` jako ověřená navigace hostitele; inventář zůstává v `lib/operativity-navigation.ts`.

Hledání prochází všechny povolené sekce i bez diakritiky. Zůstávají počty a administrační akce Hromadná úprava / Nový požadavek. Otevření přes existující Radix Dialog zajistí klávesnici, fokus, Escape a kliknutí mimo. Zavření vrací fokus na spouštěč. Přesun myši mezi vějířem a položkami nabídku nezavírá.

Pod nabídkou je po poslední korekci uživatele transparentní podklad a `backdrop-filter: blur(32px)` bez barevného tónování, s měkkou maskou a vynecháním globálního sidebaru. Nabídka nemá vnější rámeček, plochu boxu ani stín panelu. Jednotlivé ovládací prvky zachovávají kontrast a výběr. Světlý vzhled používá původní paletu plánovače; barvy oborů a klinických statusů se nemění. Na nízké obrazovce se posouvá vnitřek nabídky. Pod 768 px zůstává původní mobilní řádková navigace.

## Soubory a ověření

- `components/planning/OperativityNavigation.tsx`: původní mobilní navigace a nový vějíř, existující Radix a Lucide.
- `components/planning/operativity-radial-navigation.css`: výseče skutečných tlačítek, glass a responzivita.
- `components/Sidebar.tsx`, `components/sidebar-project.css`: místo pro jedinou kontextovou ikonu, zachované standardní menu.
- `components/OperativityPlanningWorkspace.tsx`: stejný ověřený most do plánovače, vyčleněná navigace.
- 130 cílených testů, kontrola typů a produkční sestavení prošly. Browser QA: skutečná přihlášená aplikace, 1580×996, 1024×768, 1024×560, 1024×400 a 390×844. Podrobnosti v kořenovém `design-qa.md`.

## Vizuální podklady

- [Schválený návrh](assets/reference.png)
- [Skutečná implementace](assets/implementation.png)
- [Porovnání celku, návrh vlevo](assets/comparison.png)
- [Porovnání detailu, návrh vlevo](assets/comparison-detail.png)
- [Světlý režim](assets/light.png)

Návrh je výtvarná reference, nikoli zdroj dat. Implementace používá původní skutečný obsah a dovoluje pohodlné minimálně 44px cíle; zachované administrační akce jsou navíc pod nabídkou. Označení aktuální sekce odpovídá skutečně otevřenému pohledu, ne ilustračnímu výběru v obrázku.
