// ========== DESIGN TOKENS (Deep Navy Control Center — žlutý akcent, perwinkle) ==========
// Paleta inspirovaná moderními logistickými dashboardy: hluboká indigo-navy
// plocha, teplý žlutý primární akcent, perwinkle modrá pro informace a měkké
// pastelové statusové barvy, které na tmavém podkladu krásně září.
export const C = {
  // Scheduler accents — periwinkle pro navigaci, cyan pro živý provoz.
  accent: '#7181FF',
  primary: '#7181FF',
  primarySoft: '#9AA5FF',
  now: '#4DD9F5',
  cyan: '#36D9EC', // alias ponechán kvůli rozsáhlému použití v kódu

  // Status colors — chladné pastely ladící s teal podkladem
  green: '#34D399',       // Success — mint
  yellow: '#FBBF24',      // Warning — amber
  orange: '#FB923C',      // Alert — měkká oranžová
  red: '#F43F5E',         // Critical — rose
  purple: '#A78BFA',      // Planning — světlý violet
  pink: '#F472B6',        // Special — pastel pink
  blue: '#38BDF8',        // Info — sky blue
  slate: '#7E93A8',       // Completed — chladný slate

  // Surface & Glass Effects — navy „flow editor" podklad (dle referenčního obrázku)
  bgDeep: '#080D1A',                        // Deep navy black
  bgCanvas: '#0B1120',                      // Scheduler canvas
  bgRail: '#11182A',                        // Timeline rows / rails
  bgToolbar: 'rgba(17, 24, 42, 0.88)',      // Pill toolbar
  bgSurface: 'rgba(7, 10, 20, 0.99)',       // Navy surface — téměř černá (popup)
  bgElevated: 'rgba(17, 23, 46, 0.98)',     // Elevated cards — hluboká navy (popup)
  bgCard: 'rgba(13, 18, 38, 0.97)',         // Card background
  bgPanel: 'rgba(20, 29, 57, 0.95)',        // Sticky panely / toolbar (neprůhledné)

  // Borders & Lines
  border: 'rgba(125, 165, 185, 0.12)',      // Subtle border (chladná)
  borderStrong: 'rgba(125, 165, 185, 0.20)',// Definovanější hrana (toolbar, panely)
  borderHover: 'rgba(54, 217, 236, 0.35)',  // Cyan hover
  borderActive: 'rgba(54, 217, 236, 0.55)', // Active state
  gridLine: 'rgba(125, 165, 185, 0.07)',    // Timeline grid

  // Glass & Glow
  glass: 'rgba(255, 255, 255, 0.025)',
  glassHover: 'rgba(54, 217, 236, 0.08)',
  glowCyan: '0 0 20px rgba(54, 217, 236, 0.40)',
  glowGreen: '0 0 16px rgba(52, 211, 153, 0.4)',
  glowRed: '0 0 16px rgba(244, 63, 94, 0.5)',

  // Text
  textHi: 'rgba(255, 255, 255, 0.95)',
  text: 'rgba(255, 255, 255, 0.80)',
  muted: 'rgba(255, 255, 255, 0.45)',
  faint: 'rgba(255, 255, 255, 0.25)',
};

// ========== TIMELINE LAYOUT CONSTANTS ==========
export const TIMELINE_START_HOUR = 7;
export const TIMELINE_END_HOUR = 31; // 7:00 next day (7 + 24 = 31)
export const TIMELINE_HOURS = TIMELINE_END_HOUR - TIMELINE_START_HOUR; // 24 hours
export const ROOM_LABEL_WIDTH = 320;
/** Šířka sloupce sálů pro styly. Podle velikosti obrazovky ji upravuje
 *  CSS proměnná --tl-label-w; řádky, osa, mřížka i čára „teď"
 *  proto používají stejnou hodnotu a zůstávají zarovnané. */
export const ROOM_LABEL_WIDTH_CSS = `var(--tl-label-w, ${ROOM_LABEL_WIDTH}px)`;
/** Skutečná šířka sloupce sálů v px pro výpočty posunu a polohy ukazatele. */
export function roomLabelWidthPx(element: Element | null): number {
  if (!element || typeof getComputedStyle !== 'function') return ROOM_LABEL_WIDTH;
  const width = Number.parseFloat(getComputedStyle(element).getPropertyValue('--tl-label-w'));
  return Number.isFinite(width) && width > 0 ? width : ROOM_LABEL_WIDTH;
}
/** Combined width of the efficiency and idle-time columns. */
export const UTILIZATION_WIDTH_CSS = 'var(--tl-util-w, 152px)';
export function utilizationWidthPx(element: Element | null): number {
  if (!element || typeof getComputedStyle !== 'function') return 152;
  const width = Number.parseFloat(getComputedStyle(element).getPropertyValue('--tl-util-w'));
  return Number.isFinite(width) && width > 0 ? width : 152;
}
export const MIN_ROW_HEIGHT = 60; // Čitelný název na dva řádky a popis; více sálů se posouvá.
export const MAX_ROW_HEIGHT = 76; // Vzdušnější řádky při menším počtu sálů
export const ROW_GAP_PX = 6;      // gap-1.5 mezi řádky — musí korespondovat s JSX
export const ROW_PADDING_PX = 10; // py-2.5 vertikální padding kolem řádků
export const TIME_MARKERS = Array.from({ length: 25 }, (_, i) => i); // 0-24 for 24 hour markers

export const ROOM_COLOR_ORDER = ['orange', 'purple', 'pink', 'blue', 'green', 'red', 'cyan'] as const;

export const ROOM_COLORS: Record<string, { bg: string; border: string; stripe: string; text: string; glow: string }> = {
  orange: { bg: '#F97316', border: '#FB923C', stripe: '#FDBA74', text: '#FFF', glow: '0 0 20px rgba(249, 115, 22, 0.4)' },
  purple: { bg: '#8B5CF6', border: '#A78BFA', stripe: '#C4B5FD', text: '#FFF', glow: '0 0 20px rgba(139, 92, 246, 0.4)' },
  pink: { bg: '#EC4899', border: '#F472B6', stripe: '#F9A8D4', text: '#FFF', glow: '0 0 20px rgba(236, 72, 153, 0.4)' },
  blue: { bg: '#3B82F6', border: '#60A5FA', stripe: '#93C5FD', text: '#FFF', glow: '0 0 20px rgba(59, 130, 246, 0.4)' },
  green: { bg: '#10B981', border: '#34D399', stripe: '#6EE7B7', text: '#FFF', glow: '0 0 20px rgba(16, 185, 129, 0.4)' },
  red: { bg: '#EF4444', border: '#F87171', stripe: '#FCA5A5', text: '#FFF', glow: '0 0 20px rgba(239, 68, 68, 0.4)' },
  cyan: { bg: '#06B6D4', border: '#22D3EE', stripe: '#67E8F9', text: '#FFF', glow: '0 0 20px rgba(6, 182, 212, 0.4)' },
};

// Step colors podle step_index z databáze - dynamicky přepsáno z kontextu v renderování.
// Fallback paleta sladěná s navy/žlutým stylem — měkké pastely, které na tmavém
// podkladu příjemně září a jsou od sebe na první pohled rozlišitelné.
export const STEP_INDEX_COLORS: Record<number, string> = {
  0: '#8A94A6', // připraven — neutrální slate
  1: '#7C8CF8', // perwinkle
  2: '#F472B6', // pastel pink
  3: '#F43F5E', // rose — kritická fáze
  4: '#FFC83D', // signální žlutá
  5: '#A78BFA', // světlý violet
  6: '#34D399', // mint — dokončeno
  7: '#FB923C', // měkká oranžová
};
