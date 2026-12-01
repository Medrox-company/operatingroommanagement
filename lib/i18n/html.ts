import { getAppLanguage } from './language';
import { translateText } from './translate';

/** Only standalone, generated print documents. Never rewrites React's DOM. */
export function localizePrintHtml(html: string): string {
  if (getAppLanguage() === 'cs' || typeof DOMParser === 'undefined') return html;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const walker = doc.createTreeWalker(doc.documentElement, 4);
  let node: Node | null;
  while ((node = walker.nextNode())) {
    if (!node.parentElement?.closest('script,style,textarea,code,[data-i18n-preserve]')) {
      node.textContent = translateText(node.textContent ?? '');
    }
  }
  doc.querySelectorAll('[title],[aria-label],[placeholder],[alt]').forEach(element => {
    if (element.closest('[data-i18n-preserve]')) return;
    for (const attribute of ['title', 'aria-label', 'placeholder', 'alt']) {
      if (element.hasAttribute(attribute)) element.setAttribute(attribute, translateText(element.getAttribute(attribute)!));
    }
  });
  doc.documentElement.lang = getAppLanguage();
  return '<!doctype html>\n' + doc.documentElement.outerHTML;
}
