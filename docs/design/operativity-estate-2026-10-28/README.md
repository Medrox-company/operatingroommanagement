# Operační sály 3D — noční prostorový přehled

28. října 2026, Europe/Prague. Místní implementace, bez produkčního nasazení.

Vybraná předloha: `/Users/jaroslavjedlicka/Desktop/3D budova/6a3ff10e761211c02b3ac2c990abdc5b.jpg`. Tento požadavek nahrazuje předchozí modrý prosklený směr. Převzata kompozice tmavé krajiny, velkého nadpisu vlevo, kapslové nabídky nahoře, prostorových popisků a plovoucí karty aktivního prostoru. Zachována navigace hlavní aplikace, editor, skutečná ID sálů, barvy stavů a dosavadní modelová simulace. Jde o vzhled existujícího editovatelného modelu, nikoli o fotorealistickou kopii továrny z fotografie či ověřený půdorys nemocnice.

## Implementace a ovládání

- `lib/operativity-frame.ts`: obálka budovy odvozená od rozměrů a podlaží modelu, exteriér se střechou, okny a technikou; původní vybavení se znovu zobrazí v průhledu/podlaží. Snížení počtu kreslených vnitřních prvků při pohledu zvenku.
- Přehled vrací celou budovu. Průhled odkrývá model. Karta otevírá podlaží svého skutečného prvku. Analýza otevírá původní nástroje, tabuli a detaily nad scénou. Editor navazuje na původní editor plánu.
- Lesní textura, komunikace, světla, auta a zeleň jsou dekorativní a schematické. Nemají klinická ID, nevytvářejí kapacity ani nezapisují do modelu nebo databáze.
- Textura je načtena z vlastní aplikace a vložena jako omezený WebP data URI. Izolovaný rámec nadále nemá síťový přístup.

## Rastrový asset

Soubor: `public/planning/woodland-ground-v1.webp`, 1024 × 1024, sRGB, neprůhledný. Generováno vestavěným ImageGen; následné zmenšení a WebP kódování pomocí Sharp.

Zdrojový PNG: `/Users/jaroslavjedlicka/.codex/generated_images/01a18006-bd6e-7651-8dbb-59a2c8a5ab3a/exec-eced0c32-1590-439b-8c0a-dbfa2f8be07b.png`.

Přesný prompt:

> Use case: photorealistic-natural.
> Asset type: seamless square terrain albedo texture for a Three.js hospital landscape, 1024 by 1024.
> Primary request: create an orthographic straight-down aerial texture of dark olive and evergreen woodland canopy interspersed with patchy natural grass clearings, varied realistic deciduous and conifer crowns at small scale, for surrounding a hospital digital twin.
> Input image: supplied image is a STYLE REFERENCE only for dark wooded dusk palette and fine realistic vegetation, not the UI or buildings.
> Composition: square evenly detailed tileable texture, continuous vegetation and grass at all four edges, no focal object, no horizon, no perspective, no vignette. Top-down texture, not an illustration or map diagram.
> Lighting: soft evenly lit dusk ambient, restrained contrast, very subtle small shadows only, muted dark forest greens, olive moss and brown earth.
> Constraints: no buildings, no roads, no vehicles, no people, no water, no text, no icons, no logo, no border, no UI, no sky. Photorealistic high-resolution natural texture.

## Ověření

87 testů plánovače, kontrola typů a finální produkční sestavení prošly. V prohlížeči ověřen přehled, průhled, karta → podlaží, analýza, editor a oba motivy. Scéna zůstává soumraková i ve světlé aplikaci; editor používá zvolený motiv. Podrobné výsledky a omezení jsou v kořenovém `design-qa.md`.

## Korekce palety — 28. října 2026

Na přímý požadavek uživatele je aktuální scéna a UI laděné do modré, místo původní olivově zelené. Aktuální náhled: `blue-final.png`. Stavové barvy, model a ovládání se nemění.

## Korekce světlého motivu a celé obrazovky — 28. října 2026

Scéna již není nuceně soumraková. Světlý motiv používá denní osvětlení, světlé materiály, mlhu, glass panely a tmavý text; tmavý motiv zachovává modrou noční scénu. Aktuální snímky jsou `light-fullscreen-fixed.png` a `dark-fullscreen-fixed.png`.

Celá obrazovka pokrývá celý viewport včetně prostoru levé navigace a záhlaví. Stávající iframe zůstává připojený a povyšuje se pomocí Popover API do horní vrstvy; nevytváří se druhý model. Podporován je návrat pomocí Zmenšit, záložního tlačítka, Escape i otevřením editoru. V prohlížeči ověřeno 1280×720 na pozici 0,0, obnovení původní navigace a obou motivů. 90 testů, kontrola typů a sestavení prošly. Bez nasazení.

## Tvar popisků — 28. října 2026

Uživatel preferuje obdélníkové popisky s mírně zaoblenými rohy místo pilulek. Běžné, kompaktní i rozbalené popisky mají rádius 8 px, stavový štítek v rozbaleném popisku 4 px. Platí v obou motivech; barevné stavové tečky jsou zachovány. Ověřeno v prohlížeči a 90 testy plánovače. Náhled: `rectangular-labels.png`.

## Zeleň za denního světla — 28. října 2026

Ve světlém motivu mají stromy přirozené zelené koruny a hnědé kmeny; lesní textura dostala neutrálně zelený tón. Tmavý motiv zachovává dosavadní modrou paletu. Změna je pouze dekorativní a nemění skutečné stavové barvy. Test všech instancí korun ověřuje převahu zelené složky za dne a modré v noci. Všech 91 testů plánovače prošlo. Vizuální důkaz: `green-daylight-trees.png`.

## Odstranění stromů — 28. října 2026

Na další pokyn uživatele odstraněny všechny dekorativní 3D koruny a kmeny v obou motivech; předchozí požadavek na barvu stromů je tím překonán. Auta jsou nadále odstraněna. Podklad areálu, budovy a ovládání zůstávají zachované. Odstraněn také neplatný test barev již neexistujících stromů. 90 zbývajících testů prošlo. Náhled: `estate-without-trees.png`.
