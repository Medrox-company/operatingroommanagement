import messages from './catalog.json';
import { getAppLanguage, type AppLanguage } from './language';

export const translationCatalog = messages as unknown as Record<string, [string, string]>;
const foldedCatalog = new Map<string, [string, string]>();
for (const [source, values] of Object.entries(translationCatalog)) {
  const key = source.toLocaleLowerCase('cs');
  // Prefer natural sentence case for labels transformed to lower case by UI.
  if (!foldedCatalog.has(key) || source !== source.toLocaleUpperCase('cs')) foldedCatalog.set(key, values);
}
const normalize = (value: string) => value.replace(/\s+/g, ' ').trim();
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const patterns = Object.entries(translationCatalog).filter(([source]) => /\{\d+\}/.test(source)).map(([source, translations]) => {
  const literals = source.split(/\{\d+\}/g);
  const needle = [...literals].sort((a, b) => b.length - a.length)[0].trim();
  const indices = [...source.matchAll(/\{(\d+)\}/g)].map(match => Number(match[1]));
  return { translations, needle, indices, regex: new RegExp('^' + literals.map(escape).join('([\\s\\S]*?)') + '$') };
}).filter(pattern => pattern.needle.length >= 2).sort((a, b) => b.needle.length - a.needle.length);
const cache = new Map<string, string>();

/** Translate presentation copy only. Unknown text (names, notes, identifiers)
 * is returned intact. No translated value is written into clinical data.
 */
export function translateText(text: string, language: AppLanguage = getAppLanguage(), depth = 0): string {
  if (language === 'cs' || !text.trim()) return text;
  const key = normalize(text);
  // A configured numbered room name is data, including in report cells and
  // compound accessibility descriptions. Explicit t('Sál {0}', n) still works.
  if (/^(?:operační\s+)?sál(?:\s+č\.?)?\s*\d+[a-z]?$/iu.test(key)) return text;
  const cacheKey = `${language}:${key}`;
  let result = cache.get(cacheKey);
  if (result === undefined) {
    const index = language === 'en' ? 0 : 1;
    result = (translationCatalog[key] ?? foldedCatalog.get(key.toLocaleLowerCase('cs')))?.[index];
    if (result === undefined && depth < 2 && key.length <= 4096) {
      for (const pattern of patterns) {
        if (!key.includes(pattern.needle)) continue;
        const match = pattern.regex.exec(key);
        if (!match) continue;
        const values = new Map(pattern.indices.map((position, i) => [position, match[i + 1]]));
        result = pattern.translations[index].replace(/\{(\d+)\}/g, (placeholder, position) => {
          const value = values.get(Number(position));
          return value === undefined ? placeholder : translateText(value, language, depth + 1);
        });
        break;
      }
    }
    if (result === undefined) return text;
    if (cache.size >= 5000) cache.clear();
    cache.set(cacheKey, result);
  }
  if (result === text || result === key) return text;
  return (text.match(/^\s*/)?.[0] ?? '') + result + (text.match(/\s*$/)?.[0] ?? '');
}

/** React presentation values retain their types, element identities and callbacks. */
export function tr<T>(value: T): T {
  if (typeof value === 'string') return translateText(value) as T;
  if (Array.isArray(value)) return value.map(item => tr(item)) as T;
  return value;
}

/** Explicit interpolation keeps supplied names/notes as data, even when a name
 * happens to be identical to a translated interface label. */
export function t(source: string, ...values: unknown[]): string {
  return translateText(source).replace(/\{(\d+)\}/g, (placeholder, index) =>
    Number(index) < values.length ? String(values[Number(index)] ?? '') : placeholder);
}

/** Chart libraries call these outside React's JSX text rendering. */
export function localizeFormatter<T extends (...args: any[]) => any>(formatter: T): T {
  return ((...args: Parameters<T>) => tr(formatter(...args))) as T;
}
