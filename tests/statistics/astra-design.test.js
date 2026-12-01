import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import postcss from 'postcss';

const url = path => new URL(path, import.meta.url);
const read = path => readFileSync(url(path), 'utf8');
const source = read('../../components/StatisticsModule.tsx');
const css = postcss.parse(read('../../components/statistics/statistics-astra.css'));

test('design Astra Hub platí na počítači pro všechny záložky statistik', () => {
  assert.match(source, /import '\.\/statistics\/statistics-astra\.css'/);
  assert.match(source, /statistics-desktop hidden md:block[^>]*data-stats-design=\{tab === 'prehled' \|\| navigationTab === 'finance' \|\| sectionTab \? 'astra' : undefined\}/);
  assert.equal((source.match(/data-stats-design/g) ?? []).length, 1);
  css.walkRules(rule => rule.parent.name !== 'keyframes' && assert.match(rule.selector, /\.statistics-desktop\[data-stats-design='astra'\]/));
});

test('nepůsobí v tisku a používá systémové písmo jako předloha', () => {
  css.walkRules(rule => rule.parent.name !== 'keyframes' && assert.match(rule.parent.name === 'media' ? rule.parent.params : '', /^screen\b/));
  assert.doesNotMatch(css.toString(), /@font-face|Geist/);
});

const luminance = rgb => {
  const [r, g, b] = rgb.map(part => part / 255)
    .map(value => value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
};
const hex = value => [1, 3, 5].map(index => parseInt((value.length === 4 ? `#${[...value.slice(1)].map(c => c + c).join('')}` : value).slice(index, index + 2), 16));
// Průhledná barva položená na daný podklad.
const over = (value, base) => {
  if (value.startsWith('#')) return hex(value);
  const [r, g, b, alpha] = value.match(/^rgb\((\d+) (\d+) (\d+) \/ (\d+)%\)$/).slice(1).map(Number);
  return base.map((part, index) => part + ([r, g, b][index] - part) * alpha / 100);
};
// Nejtmavší místo přechodu (nahoře, se stínem uprostřed) a nejsvětlejší dole; panel hlavičky i karty jsou nad ním průsvitné.
const BACKGROUNDS = [hex('#9bb2c0'), hex('#e9ecee')];
const HEADER = BACKGROUNDS.map(base => over('rgb(238 243 246 / 46%)', base));
const tokens = {};
css.walkDecls(/^--(stats|astra|color)-/, declaration => { tokens[declaration.prop] ??= declaration.value; });

test('světlé pozadí zůstává na obalu aplikace i během výměny modulu', () => {
  const text = css.toString();
  const app = read('../../App.tsx');
  const globals = read('../../app/globals.css');
  const timeline = read('../../components/timeline/timeline-light.css');
  assert.match(app, /className="app-mobile-shell [^"]+" data-app-view=\{currentView\}/);
  const backdrop = app.indexOf('className="app-navigation-backdrop ');
  assert.ok(backdrop >= 0 && backdrop < app.indexOf('<main key={currentView}'));
  assert.match(globals, /html\[data-app-theme='light'\] \.app-mobile-shell\[data-app-view\][^{}]+\{\s*--app-navigation-background: var\(--app-light-background\)/);
  assert.match(globals, /\.app-navigation-backdrop > :is\(\.app-module-background, \.app-timeline-background\) \{\s*background: var\(--app-navigation-background, var\(--app-spatial-background\)\)/);
  assert.match(globals, /--app-light-background:[^;]*linear-gradient\(180deg, #a9bdc9 0%[^;]*#e9ecee 100%\)/);
  assert.doesNotMatch(text, /\.app-module-background/);
  assert.doesNotMatch(timeline, /\.app-navigation-backdrop/);
  assert.doesNotMatch(text, /\.sidebar-project\b/);
  assert.match(text, /color-scheme: light;/);
  assert.equal(tokens['--astra-canvas'], '#e2e8ec');
});

test('text na průsvitných kartách má kontrast alespoň 4,5:1', () => {
  const calendar = read('../../components/statistics/overview-calendar.module.css');
  const chips = [...calendar.matchAll(/\.foot > span[^{]*\{[^}]*background: (rgb\([^)]*\)); color: (#\w{6});/g)];
  assert.equal(chips.length, 3);
  for (const base of BACKGROUNDS) {
    const card = over(tokens['--astra-card'], base);
    for (const surface of [null, '--astra-tint', '--stats-surface-2', '--stats-surface-hover', '--stats-surface-active']) {
      const background = surface ? over(tokens[surface], card) : card;
      for (const name of ['--stats-text', '--stats-text-strong', '--stats-muted', '--stats-faint', '--astra-quiet', '--color-primary']) {
        assert.ok(contrast(hex(tokens[name]), background) >= 4.5, `${name} na ${surface ?? 'kartě'}`);
      }
    }
    for (const name of ['--astra-danger', '--color-success', '--color-warning']) assert.ok(contrast(hex(tokens[name]), card) >= 4.5, name);
    for (const [, background, color] of chips) assert.ok(contrast(hex(color), over(background, over(tokens['--astra-tint'], card))) >= 4.5, color);
  }
});

test('text v hlavičce má kontrast alespoň 4,5:1', () => {
  for (const base of HEADER) for (const name of ['--stats-text-strong', '--stats-muted', '--astra-on-background']) {
    assert.ok(contrast(hex(tokens[name]), base) >= 4.5, `${name} v hlavičce`);
  }
  // Změna proti předchozímu dni leží na světlejším pruhu srovnání.
  for (const base of HEADER) for (const name of ['--astra-danger', '--color-success']) {
    assert.ok(contrast(hex(tokens[name]), over('rgb(255 255 255 / 48%)', base)) >= 4.5, name);
  }
});

test('akcent a červená upozornění mají kontrast alespoň 4,5:1', () => {
  // Tlačítka jsou indigová podle přání uživatele.
  assert.equal(tokens['--astra-brand'], '#3f51b5');
  for (const name of ['--astra-brand', '--astra-brand-hover']) assert.ok(contrast([255, 255, 255], hex(tokens[name])) >= 4.5, name);
  for (const base of BACKGROUNDS) {
    assert.ok(contrast(hex(tokens['--astra-danger']), over(tokens['--astra-danger-fill'], over(tokens['--astra-card'], base))) >= 4.5);
  }
  const rooms = read('../../components/statistics/overview-room-operations.module.css');
  assert.match(rooms, /\.short\.short\.short \{[^}]*background: transparent; color: var\(--astra-danger\);[\s\S]*\.short::before \{[^}]*background: var\(--astra-danger-fill\);/);
});

test('čísla na světlé kartě nejsou ve světlých barvách stavu, barvu nese pruh a ikona', () => {
  const metrics = read('../../components/statistics/room-metrics-table.module.css');
  const rooms = read('../../components/statistics/overview-room-operations.module.css');
  assert.match(metrics, /\.percent, [^{]*\.operations, [^{]*\{ color: var\(--stats-text-strong\) !important; \}/);
  assert.match(rooms, /\.table\.table tbody \.share \{ color: var\(--stats-text-strong\) !important; \}/);
  assert.doesNotMatch(metrics + rooms, /#ff8080/);
});

test('tabulky mají úplnou mřížku a každá je zaoblená karta', () => {
  const table = read('../../components/statistics/room-metrics-table.module.css');
  assert.match(table, /\.table tr > :not\(:last-child\) \{\s*border-right: 1px solid var\(--stats-border\)/);
  assert.match(table, /\.table th,\s*\.table td \{[^}]*border-bottom: 1px solid var\(--stats-border\)/);
  assert.doesNotMatch(table.slice(table.indexOf('Design Astra Hub')), /border-(right|bottom)(-width)?: /);
  assert.match(table, /\.panel \{ overflow: hidden; border: 0; border-radius: 6px; box-shadow: var\(--astra-edge\); background: var\(--astra-card\); \}/);
});

test('řádky postupně najedou, pruhy dorostou a omezený pohyb vše vypne', () => {
  const text = css.toString();
  assert.match(text, /tbody tr \{ animation: astra-rise [^}]*backwards; \}/);
  assert.match(text, /\[data-meter\] > \* \{[^}]*astra-grow/);
  assert.match(text, /inset 2px 0 0 var\(--astra-brand\)/);
  // Po skončení nesmí řádku zůstat posun: rozbil by přilepený název sálu.
  assert.doesNotMatch(text, /animation:[^;]*\b(both|forwards)\b/);
  // Jediný trvalý pohyb je značka sálu, kde se operuje nebo platí nouze.
  assert.deepEqual([...text.matchAll(/animation: ([\w-]+)[^;]*\binfinite\b/g)].map(match => match[1]), ['astra-live']);
  assert.match(text, /prefers-reduced-motion: reduce\) \{\s*\.statistics-desktop\[data-stats-design='astra'\] \*,/);
  assert.match(text, /prefers-reduced-motion: reduce\) \{[\s\S]*animation: none !important/);
  for (const name of ['OverviewRoomOperations', 'RoomMetricsTable']) {
    assert.match(read(`../../components/statistics/${name}.tsx`), /data-meter="" aria-hidden="true"/);
  }
});

test('Přehled nemá výběr období a přepínač sekcí je v řádku s tiskem a exportem', () => {
  const start = source.indexOf('statistics-tabs stats-commandbar');
  const bar = source.slice(start, source.indexOf('stats-tab-panel', start));
  // Místo období (Den, Týden, Měsíc, Rok) má Přehled přepínač sekcí dne; ostatní záložky si období nechávají.
  assert.match(bar, /\{tab === 'prehled' \? \(\s*<>\s*<div className="stats-day-title">[\s\S]*<div className=\{`\$\{overviewStyles\.switch\}[\s\S]*Sály[\s\S]*Souhrn dne[\s\S]*Časové metriky[\s\S]*\) : \(\s*<div className="stats-commandbar-period">/);
  assert.match(bar, /handlePrint/);
  assert.equal((source.match(/overviewStyles\.switch/g) ?? []).length, 1);
  // Období zvolené jinde se do Přehledu nesmí skrytě přenést.
  assert.match(source, /const period: Period = tab === 'prehled' && !isMobileViewport \? 'den' : selectedPeriod;/);
});

const rule = selector => {
  let found;
  css.walkRules(node => { if (node.selector.replaceAll(/\.statistics-desktop\[[^\]]*\] /g, '').replace(/\s+/g, ' ') === selector) found ??= node; });
  assert.ok(found, selector);
  return Object.fromEntries(found.nodes.filter(node => node.type === 'decl').map(node => [node.prop, node.value]));
};

test('pohledy jsou tlačítka s ikonou a skutečným počtem, zvolený je indigový', () => {
  const button = rule('.stats-commandbar-filters button');
  assert.equal(button['min-height'], 'var(--astra-control)');
  assert.equal(button['border-radius'], '6px');
  const selected = rule(".stats-commandbar-filters button[aria-pressed='true']");
  assert.equal(selected.background, 'var(--astra-brand)');
  assert.equal(selected.color, '#fff');
  for (const [label, count] of [['Sály', 'dayRooms.length'], ['Souhrn dne', 'dayPhaseSummary.phases.length'], ['Časové metriky', 'dayRooms.length']]) {
    assert.ok(source.includes(`{tr("${label}")}<span aria-hidden="true">{${count}}</span></button>`), label);
  }
  // Vlastní vzhled přepínače ve sdíleném modulu by design přebil.
  assert.doesNotMatch(read('../../components/statistics/overview-calendar.module.css'), /data-stats-design='astra'\]\) \.switch/);
});

test('tisk a export jsou průsvitná tlačítka, Export období je jediná plná akce', () => {
  const button = rule('.stats-commandbar-actions button, aside button:not([aria-label])');
  assert.equal(button['min-height'], 'var(--astra-control)');
  // Myší drobné prvky podle předlohy, prstem vždy aspoň 44 px.
  assert.match(css.toString(), /--astra-control: 34px;[\s\S]*@media screen and \(pointer: coarse\) \{[^}]*--astra-control: 44px;/);
  assert.equal(button.background, 'rgb(255 255 255 / 62%)');
  assert.equal(button.border, '0');
  assert.equal(button.color, 'var(--stats-text-strong)');
  const day = rule('aside button:not([aria-label])');
  assert.equal(day.background, button.background);
  assert.equal(day.color, 'var(--stats-text-strong)');
  const chosen = rule('aside button:not([aria-label]):disabled');
  assert.equal(chosen.background, 'var(--astra-brand)');
  assert.equal(chosen.opacity, '1');
  // Nedostupné je jen tlačítko právě vybraného dne, proto smí vypadat jako zvolené.
  assert.match(read('../../components/statistics/AppCharts.tsx'), /onChange\(today\)\}\s*disabled=\{selected && sameDay\(value, today\)\}/);
  const primary = rule('.stats-commandbar-actions button.stats-period-export');
  assert.equal(primary.background, 'var(--astra-brand)');
  assert.equal(primary.color, '#fff');
  assert.match(source, /stats-period-export/);
});

test('panel leží pod hlavičkou i ovládacím řádkem', () => {
  assert.equal(rule(".statistics-desktop[data-stats-design='astra']::before")['grid-area'], '1 / 1 / 3 / 2');
  assert.equal(rule('> .stats-commandbar')['grid-area'], '2 / 1');
  assert.equal(rule('> .stats-tab-panel')['grid-area'], '3 / 1');
});

test('data, kalendář i doporučení jsou samostatné průsvitné karty', () => {
  const calendar = read('../../components/statistics/overview-calendar.module.css');
  // Přehled má vlastní blok ve stylu Upozornění; zbytek designu Astra Hub platí pro ostatní záložky.
  const alertsStyle = calendar.indexOf('Přehled ve stylu Upozornění');
  const design = calendar.slice(calendar.indexOf('Design Astra Hub'), alertsStyle);
  const overview = calendar.slice(alertsStyle);
  assert.ok(alertsStyle > 0);
  assert.doesNotMatch(design, /--stats-surface/);
  assert.match(design, /\.tableCard \{[^}]*border: 0;[^}]*background: transparent;/);
  for (const name of ['\\.dayMeasures > div \\+ div', '\\.daySidebar > \\.calendar', '\\.insights']) assert.match(design, new RegExp(`${name} \\{[^}]*border-radius: 6px;[^}]*background: var\\(--astra-card\\)`));
  // Rohy nikdy víc než 10 px (rámečky mají 6 px jako tlačítka).
  for (const [, radius] of (css.toString() + design).matchAll(/border-radius: (\d+)px/g)) assert.ok(Number(radius) <= 10, radius);
  // Přilepený sloupec při posunu kryje čísla podkladem shodným s kartou.
  for (const file of ['room-metrics-table', 'overview-room-operations']) {
    assert.match(read(`../../components/statistics/${file}.module.css`), /background: var\(--astra-canvas\) fixed;/);
  }
  // Karty mají jen společný jemný obrys.
  assert.doesNotMatch(css.toString() + design, /backdrop-filter/);
  for (const [, shadow] of design.matchAll(/box-shadow: ([^;]+);/g)) assert.equal(shadow, 'var(--astra-edge)');
  // Styl Přehledu pro všechny záložky: skleněné karty 14 px, štítky a tečky; bez rozostření.
  assert.match(overview, /pro všechny záložky/);
  assert.match(source, /import '\.\/statistics\/statistics-glass\.css'/);
  assert.doesNotMatch(overview, /backdrop-filter/);
  for (const [, radius] of overview.matchAll(/border-radius: (\d+)(px|%)/g)) assert.ok(['0', '5', '6', '10', '14', '999', '50'].includes(radius), radius);
  for (const [, shadow] of overview.matchAll(/box-shadow: ([^;]+);/g)) assert.ok(['var(--astra-edge)', 'none'].includes(shadow), shadow);
});

test('Přehled nemá filtr krátkých fází a nepřevezme ho z jiné záložky', () => {
  assert.match(source, /const excludeShortPhases = tab === 'prehled' && !isMobileViewport \? false : selectedExcludeShortPhases;/);
  assert.match(source, /\{tab !== 'prehled' && tab !== 'sazby' && tab !== 'notifikace' && tab !== 'zarizeni' && \(\s*<>\s*<label className="stats-phase-filter"/);
  assert.equal((source.match(/className="stats-phase-filter"/g) ?? []).length, 1);
});

test('ukazatele dne stojí nad daty ve všech pohledech', () => {
  const start = source.indexOf('className={overviewStyles.tableCard}');
  const card = source.slice(start, source.indexOf('overviewStyles.daySidebar', start));
  assert.match(card, /overviewStyles\.dayHeader[\s\S]*<OverviewMeasures inline[\s\S]*Výkony[\s\S]*Vytížení sálů[\s\S]*Sály s provozem[\s\S]*<RoomMetricsTable[\s\S]*<OverviewDayCourse[\s\S]*<OverviewRoomCards[\s\S]*<OverviewPhaseTable[\s\S]*<OverviewRoomOperations/);
  assert.equal((source.match(/overviewStyles\.dayHeader/g) ?? []).length, 1);
});

test('nadpis tabulky stojí před vysvětlivkou ve všech sekcích Přehledu', () => {
  for (const [table, title] of [['RoomMetricsTable', 'Provozní metriky jednotlivých sálů'], ['OverviewPhaseTable', 'Fáze operačního cyklu'], ['OverviewRoomOperations', 'Výkony jednotlivých sálů']]) {
    assert.match(source, new RegExp(`<${table} key=\\{metricsDay\\.getTime\\(\\)\\} title="${title}"`));
    assert.match(read(`../../components/statistics/${table}.tsx`), /<caption className=\{(?:tableS|s)tyles\.caption\}>\{title && <h3>\{tr\(title\)\}<\/h3>\}/);
  }
});

test('datum i srovnání jsou v hlavičce a srovnání je označené jako posledních 24 hodin', () => {
  const start = source.indexOf('statistics-tabs stats-commandbar');
  const header = source.slice(start, source.indexOf('className="stats-tab-panel', start));
  assert.match(header, /className="stats-day-title">[\s\S]*weekday: 'long'[\s\S]*\{tab === 'prehled' && <StatisticsTrendStrip period=\{period\} palette=\{C\} windowLabel="24 h" \/>\}/);
  assert.doesNotMatch(source, /overviewStyles\.periodOverview/);
  // Počítač má srovnání jednou (v hlavičce), mobil svoje vlastní.
  assert.equal((source.match(/<StatisticsTrendStrip/g) ?? []).length, 2);
  const strip = read('../../components/StatisticsTrendStrip.tsx');
  assert.match(strip, /\{windowLabel && <small> \{tr\(windowLabel\)\}<\/small>\}/);
  assert.match(strip, /\{!\(windowLabel && lastYearChange === null\) && <span/);
  assert.match(strip, /windowLabel \? \[\] : \[\{ label: 'Nouzové režimy'/, 'řádek Přehledu nouzové režimy neukazuje');
  // Zkrácený popisek je jen pro oči, čtečka dostane celý text.
  assert.match(strip, /<span className="stats-long">\{tr\(full\)\}<\/span><span className="stats-short" aria-hidden="true">/);
  assert.doesNotMatch(rule('.stats-long').display ?? '', /none/);
  assert.match(read('../../hooks/useStatisticsComparison.ts'), /const currentFrom = new Date\(now\.getTime\(\) - days \* DAY_MS\);/);
});

test('ikony v horním menu nemají box, zvolenou pozná barva ikony', () => {
  const boxes = [];
  css.walkRules(/\.stats-section-tabs \[role='tab'\]/, node => node.walkDecls(/^(background|box-shadow)/, declaration => boxes.push(declaration.value)));
  assert.ok(boxes.length > 0);
  for (const value of boxes) assert.match(value, /^(transparent|none)$/);
  for (const base of [...BACKGROUNDS, ...HEADER]) assert.ok(contrast(hex('#3f51b5'), base) >= 3, 'ikona');
});

test('Přehled nemá tematické značky u fází, ukazatelů, nadpisů ani doporučení', () => {
  const files = ['StatisticsModule.tsx', 'StatisticsTrendStrip.tsx', 'statistics/OverviewDayMetrics.tsx', 'statistics/OverviewPhaseTable.tsx', 'statistics/OverviewRoomOperations.tsx', 'statistics/statistics-astra.css'];
  for (const file of files) assert.doesNotMatch(read(`../../components/${file}`), /stats-mark|stats-pulse|PhaseMark/, file);
});

test('na menším monitoru se tabulky vejdou bez posunu do strany', () => {
  const metrics = read('../../components/statistics/room-metrics-table.module.css');
  const rooms = read('../../components/statistics/overview-room-operations.module.css');
  assert.match(metrics, /max-width: 1399px[\s\S]*:has\(td:nth-child\(8\)\) \{ min-width: 0; table-layout: auto; \}/);
  assert.match(rooms, /\.table\.table \{ min-width: 0 !important; \}/);
  // Barva statusu je horní hrana celého sloupce.
  assert.match(rooms, /\.phase i \{ position: absolute; inset: 0 0 auto; height: 3px;/);
});

test('podbarvení dne v kalendáři nezakryje obsah a nepohltí kliknutí', () => {
  // Pole je absolutní: bez polohovaného tlačítka by se u šipek měsíce roztáhlo přes tabulku i kalendář.
  let positioned = false;
  css.walkRules(/aside button\[aria-label\]$/, node => node.walkDecls('position', declaration => { positioned ||= declaration.value === 'relative'; }));
  assert.ok(positioned);
  const field = rule('aside button[aria-label]::before');
  assert.equal(field.position, 'absolute');
  assert.equal(field['pointer-events'], 'none');
});

test('kalendář Přehledu listuje i do dalších měsíců, budoucí dny zvolit nejde', () => {
  assert.match(source, /<GlassCalendar className=\{`\$\{overviewStyles\.calendar\}[^>]*browseFuture \/>/s);
  const charts = read('../../components/statistics/AppCharts.tsx');
  assert.match(charts, /const canGoNext = !noFuture \|\| browseFuture \|\|/);
  assert.match(charts, /const disabled = \(noFuture && d\.getTime\(\) > today\.getTime\(\)\)/);
});

test('název modulu má písmo ostatních modulů, Přehled mění jen barvu', () => {
  const css = readFileSync(new URL('../../components/statistics/statistics-astra.css', import.meta.url), 'utf8');
  const rules = [...css.matchAll(/([^{}]*app-module-title[^{}]*)\{([^}]*)\}/g)];
  assert.ok(rules.length > 0);
  for (const [, , body] of rules) assert.doesNotMatch(body, /font|letter-spacing|text-transform/);
});
