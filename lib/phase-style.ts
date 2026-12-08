/**
 * Vzhled fáze z nastavení nemocnice pro zařízení Apple (upozornění i aplikace
 * hodinek). Hodnoty z databáze se propouštějí jen v bezpečném tvaru.
 */

/** Barva fáze jako #RRGGBB velkými písmeny; jiný zápis se nepošle. */
export function normalizePhaseColor(value: string | null | undefined): string | undefined {
  const color = value?.trim() ?? '';
  if (/^#[\da-f]{6}$/i.test(color)) return color.toUpperCase();
  if (/^#[\da-f]{3}$/i.test(color)) return `#${[...color.slice(1)].map(digit => digit + digit).join('')}`.toUpperCase();
  return undefined;
}

/** Ikona statusu z nastavení nemocnice (název ikony Lucide). Výchozí „activity“ nenese význam, proto se neposílá. */
export function normalizePhaseIcon(value: string | null | undefined): string | undefined {
  const icon = value?.trim().toLowerCase() ?? '';
  return icon.length <= 40 && icon !== 'activity' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(icon) ? icon : undefined;
}
