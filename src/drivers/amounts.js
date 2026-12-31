/**
 * Runs in the page, for `assertAddsUp`, so it brings all that it needs: every text of the page with its place, also out of sight.
 * `table` numbers the table that a text stands in, `isHead` and `isFoot` tell its rows apart, and `entry` is which one of a list it belongs to, if `list` names a text of that list, and `named` which entry has it.
 */
export function textsNow({ list } = {}) {
  const within = (root) => [...root.children].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : []), ...within(el)]);
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const isInline = (el) => /^(inline|contents|ruby)/.test(getComputedStyle(el).display) && !/^inline-/.test(getComputedStyle(el).display) && !el.matches('input, select, textarea, button');
  const isStruck = (el) => {
    for (let at = el; at; at = at.parentElement) if (getComputedStyle(at).textDecorationLine.includes('line-through')) return true;
    return false;
  };
  const shows = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && el.getBoundingClientRect().width > 1 && el.getBoundingClientRect().height > 1;
  const tables = [];
  const texts = [];
  /** Its words without a price that is crossed out. */
  const own = (el) => {
    const read = (node) => (node.nodeType === 3 ? node.data : node.nodeType !== 1 || node.matches('script, style, noscript, template, svg') || !shows(node) || isStruck(node) ? ' ' : node.matches('br') ? ' ' : [...node.childNodes].map(read).join(''));
    return words([...el.childNodes].map(read).join(''));
  };
  for (const el of within(document.body)) {
    if (el.matches('script, style, noscript, template, option, svg, svg *') || !shows(el) || isStruck(el)) continue;
    const isField = el.matches('input:not([type=checkbox], [type=radio], [type=hidden], [type=password]), select, textarea');
    // The largest part of the page that is one run of text.
    if (!isField && (isInline(el) || ![...el.childNodes].some((node) => (node.nodeType === 3 ? node.data.trim() : node.nodeType === 1 && isInline(node) && words(node.textContent))))) continue;
    const text = isField ? words(el.matches('select') ? el.selectedOptions[0]?.text : el.value) : own(el);
    if (!text || text.length > 200) continue;
    const cell = el.closest('td, th, [role=cell], [role=gridcell], [role=columnheader], [role=rowheader]');
    const box = el.closest('table, [role=table], [role=grid], [role=treegrid]');
    if (box && !tables.includes(box)) tables.push(box);
    const { left, top, width, height } = (cell ?? el).getBoundingClientRect();
    texts.push({ el, text, x: left + scrollX, y: top + scrollY, width, height, isField, table: box ? tables.indexOf(box) : undefined, isHead: Boolean(cell?.matches('thead *, [role=columnheader], tr:not(:has(td)) > th')), isFoot: Boolean(cell?.closest('tfoot')) });
  }
  let named;
  if (list) {
    const plain = (text) => words(text).toLowerCase();
    const hasAmount = (el) => texts.some((one) => /\d/.test(one.text) && el.contains(one.el));
    const isEntry = (el) => hasAmount(el) && (el.matches('li, tr, [role=listitem], [role=row]') || [...(el.parentElement?.children ?? [])].filter((other) => other.tagName === el.tagName && hasAmount(other)).length > 1);
    let entry = texts.find(({ text }) => plain(text) === plain(list))?.el ?? texts.find(({ text }) => plain(text).includes(plain(list)))?.el;
    while (entry && !isEntry(entry)) entry = entry.parentElement;
    const entries = entry ? [...entry.parentElement.children].filter((other) => other.tagName === entry.tagName) : [];
    named = entries.indexOf(entry);
    for (const one of texts) {
      const i = entries.findIndex((other) => other.contains(one.el));
      if (i >= 0) one.entry = i;
    }
  }
  return { named, texts: texts.map(({ el: _, ...rest }) => rest), language: document.documentElement.lang || navigator.language, isLeftwards: getComputedStyle(document.body).direction === 'rtl' };
}
