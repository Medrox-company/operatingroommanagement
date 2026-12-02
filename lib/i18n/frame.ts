import catalog from './catalog.json';

// This adapter belongs exclusively to the isolated, non-React planner document.
// The host validates the source, protocol and channel before delivering updates.
function installPlannerLanguage(dictionary: Record<string, [string, string]>, initial: string, data: unknown) {
  let language = ['cs', 'en', 'de'].includes(initial) ? initial : 'cs';
  const protectedText = new Set<string>();
  const collect = (value: any, key = '') => {
    if (typeof value === 'string' && /name|note|code|hospital/i.test(key)) protectedText.add(value);
    else if (Array.isArray(value)) value.forEach(item => collect(item, key));
    else if (value && typeof value === 'object') Object.entries(value).forEach(([k, v]) => collect(v, k));
  };
  collect(data);
  const normalize = (text: string) => text.replace(/\s+/g, ' ').trim();
  const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const patterns = Object.entries(dictionary).filter(([key]) => /\{\d+\}/.test(key)).map(([key, values]) => {
    const parts = key.split(/\{\d+\}/g);
    return { values, indices: [...key.matchAll(/\{(\d+)\}/g)].map(m => Number(m[1])),
      needle: [...parts].sort((a, b) => b.length - a.length)[0].trim(), regex: new RegExp('^' + parts.map(escape).join('([\\s\\S]*?)') + '$') };
  }).filter(p => p.needle.length >= 2).sort((a, b) => b.needle.length - a.needle.length);
  const translate = (text: string, depth = 0): string => {
    const key = normalize(text);
    if (language === 'cs' || !key || protectedText.has(key)) return text;
    const index = language === 'en' ? 0 : 1;
    let result = key === 'Ne' ? (language === 'en' ? 'Sun' : 'So') : dictionary[key]?.[index];
    if (result === undefined && key.length < 4096 && depth < 2) for (const p of patterns) {
      if (!key.includes(p.needle)) continue;
      const match = p.regex.exec(key); if (!match) continue;
      result = p.values[index].replace(/\{(\d+)\}/g, (_, position) => translate(match[p.indices.indexOf(Number(position)) + 1] ?? '', depth + 1)); break;
    }
    if (result === undefined && depth < 2 && / · |; |, /.test(key)) {
      const parts = key.split(/( · |; |, )/);
      const joined = parts.map((part, i) => i % 2 ? part : translate(part, depth + 1)).join('');
      if (joined !== key) result = joined;
    }
    return result === undefined ? text : (text.match(/^\s*/)?.[0] ?? '') + result + (text.match(/\s*$/)?.[0] ?? '');
  };
  const originals = new WeakMap<Node, { source: string; rendered: string }>();
  const attributes = new WeakMap<Element, Map<string, { source: string; rendered: string }>>();
  const blocked = (element: Element | null) => element?.closest('script,style,textarea,input,[contenteditable],[data-i18n-preserve]');
  const render = () => {
    document.documentElement.lang = language;
    const walker = document.createTreeWalker(document.documentElement, 4);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      if (blocked(node.parentElement)) continue;
      const value = node.textContent ?? ''; const previous = originals.get(node);
      const source = previous && previous.rendered === value ? previous.source : value;
      const rendered = translate(source); originals.set(node, { source, rendered });
      if (value !== rendered) node.textContent = rendered;
    }
    document.querySelectorAll('[title],[aria-label],[placeholder],[alt]').forEach(element => {
      if (element.closest('[data-i18n-preserve]')) return;
      let map = attributes.get(element); if (!map) { map = new Map(); attributes.set(element, map); }
      for (const attr of ['title', 'aria-label', 'placeholder', 'alt']) {
        const value = element.getAttribute(attr); if (value === null) continue;
        const previous = map.get(attr); const source = previous && previous.rendered === value ? previous.source : value;
        const rendered = translate(source); map.set(attr, { source, rendered });
        if (value !== rendered) element.setAttribute(attr, rendered);
      }
    });
  };
  // Inputs remain canonical; typing cannot trigger a translated value in a draft.
  document.addEventListener('input', event => {
    const target = event.target;
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) protectedText.add(target.value);
  }, true);
  let queued = false;
  new MutationObserver(() => {
    if (queued) return; queued = true;
    queueMicrotask(() => { queued = false; render(); });
  }).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['title', 'aria-label', 'placeholder', 'alt'] });
  render();
  return (next: unknown) => { if (typeof next === 'string' && ['cs', 'en', 'de'].includes(next)) { language = next; render(); } };
}

export function plannerLanguageInstaller(): string {
  const json = JSON.stringify(catalog).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  return `const setPlannerLanguage=(${installPlannerLanguage.toString()})(${json},host.language,host.data);`;
}
