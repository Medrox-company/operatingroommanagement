/** Czech identity adapter for existing isolated TS/TSX loaders. Real locale
 * behavior is exercised separately by tests/i18n using the actual modules. */
export function LocalizedFunction(...parameters) {
  const body = parameters.pop();
  const adapters = `
    const tr = value => value;
    const t = (source, ...values) => source.replace(/\\{(\\d+)\\}/g, (_, index) => String(values[Number(index)] ?? ''));
    const getAppLocale = () => 'cs-CZ';
    const getAppLanguage = () => 'cs';
    const formatFixed = (value, digits = 0) => value.toFixed(digits);
    const weekdayLabel = value => value;
    const useAppLanguage = () => 'cs';
    const localizeFormatter = formatter => formatter;
    const localizePrintHtml = html => html;
    const plannerLanguageInstaller = () => 'const setPlannerLanguage=()=>{};';
    const __localeImports = { __esModule: true, default: () => null, LanguageProvider: ({children}) => children, tr, t, getAppLocale, getAppLanguage, formatFixed, weekdayLabel, useAppLanguage, localizeFormatter, localizePrintHtml, plannerLanguageInstaller };
  `;
  const intercept = parameters.includes('require') ? `
    const __originalRequire = require;
    require = name => /(?:^|\\/)i18n\\/(translate|language|html|frame|LanguageSwitcher)$|(?:^|\\/)contexts\\/LanguageContext$/.test(name)
      ? __localeImports : __originalRequire(name);
  ` : `const require = name => {
    if (/(?:^|\\/)i18n\\/(translate|language|html|frame)$/.test(name)) return __localeImports;
    throw new Error('Unexpected isolated dependency: ' + name);
  };`;
  return new Function(...parameters, adapters + intercept + body);
}
