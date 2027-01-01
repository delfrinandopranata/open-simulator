/** All run in the page, for `assertPages` and `assertFilters`, so each brings all that it needs. */

/** The button at a place, as `listsNow` finds it again: on the next page, it is often another element or stands elsewhere. */
export function pagerAt([x, y]) {
  let hit = document.elementFromPoint(x, y);
  for (let inner; (inner = hit?.shadowRoot?.elementFromPoint(x, y)) && inner !== hit; ) hit = inner;
  const el = hit?.closest('button, a, [role=button], [role=link], [role=menuitem], input, li, [onclick]') ?? hit;
  if (!el) return undefined;
  const within = (root) => [...root.querySelectorAll('*')].flatMap((one) => [one, ...(one.shadowRoot ? within(one.shadowRoot) : [])]);
  // How many are left to load often stands in the button.
  const nameOf = (one) => (one.getAttribute('aria-label') || one.innerText || one.value || one.title || one.className || '').toString().replace(/\d+/g, '0').replace(/\s+/g, ' ').trim();
  // "2" leads on to "3".
  const number = /^\d+$/.test(el.innerText?.trim()) ? Number(el.innerText) : undefined;
  const name = nameOf(el);
  const alike = within(document).filter((one) => one.tagName === el.tagName && nameOf(one) === name);
  return { tag: el.tagName, name, number, hasLink: el.hasAttribute('href'), nth: alike.indexOf(el), of: alike.length };
}

/**
 * The lists of the page with the entries in each, the numbers that stand together in a text, as in "1-10 of 47", and the button:
 * where it is, or nothing if it is gone or off. With `only`, the place of a list, just that one. `least` is how many
 * parts a list has at least.
 */
export function listsNow({ button, only, least = 2 }) {
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const words = (text) => (text ?? '').toString().replace(/\s+/g, ' ').trim();
  const shows = (el) => el.getBoundingClientRect().height > 1 && el.checkVisibility({ visibilityProperty: true });
  const all = within(document);
  const nameOf = (el) => words((el.getAttribute('aria-label') || el.innerText || el.value || el.title || el.className || '').toString().replace(/\d+/g, '0'));
  let pager;
  if (button) {
    const alike = all.filter((el) => el.tagName === button.tag && nameOf(el) === button.name);
    let el = alike.length === button.of ? alike[button.nth] : alike.at(-1);
    if (button.number !== undefined) {
      const numbered = all.filter((one) => one.tagName === button.tag && one.innerText?.trim() === String(button.number) && shows(one));
      // The number of a page stands beside those of others, and not in an entry.
      el = numbered.find((one) => [one.parentElement, one.parentElement?.parentElement].some((box) => box && [...box.querySelectorAll('*')].some((other) => !one.contains(other) && !other.contains(one) && !other.children.length && [button.number - 1, button.number + 1].includes(Number(other.textContent.trim() || NaN)))));
    }
    const isOff = !el || !shows(el) || el.matches(':disabled, [aria-disabled=true]') || el.closest('[aria-disabled=true], .disabled, [inert]') || (button.hasLink && !el.hasAttribute('href')) || getComputedStyle(el).pointerEvents === 'none';
    pager = { el, isOff: Boolean(isOff) };
  }
  const isNavigation = (el) => el.closest('nav, [role=navigation], select, datalist, [role=tablist], [role=menu], header, footer') !== null;
  /** Where an element stands, so that the same list is found again after the page has drawn or loaded it anew. */
  const placeOf = (el) => {
    const steps = [];
    for (let at = el; at && at !== document.documentElement; at = at.parentElement ?? at.getRootNode().host) {
      if (at.id && !/\d/.test(at.id)) {
        steps.unshift(`#${at.id}`);
        break;
      }
      const same = [...(at.parentNode?.children ?? [])].filter((other) => other.tagName === at.tagName);
      steps.unshift(`${at.tagName}${same.indexOf(at)}`);
    }
    return steps.join(' ');
  };
  const entryOf = (el) => {
    const isEmpty = [...el.children].length === 1 && el.firstElementChild.colSpan > 1;
    const pictures = [...el.querySelectorAll('img[alt], [aria-label]')].map((one) => one.alt || one.ariaLabel).join(' ').trim();
    const text = words(el.innerText) || pictures;
    if (!text || isEmpty) return undefined;
    // What tells two entries with the same words apart.
    const link = (el.matches('a[href]') ? el : el.querySelector('a[href]'))?.getAttribute('href') ?? '';
    const id = el.dataset.id ?? el.dataset.rowKey ?? el.dataset.key ?? el.getAttribute('row-id') ?? '';
    return { text, mark: [link.length > 1 ? link : '', id].filter(Boolean).join(' '), pictures };
  };
  const lists = [];
  for (const el of all) {
    if (!el.children.length || (pager?.el && (el.contains(pager.el) || pager.el.contains(el))) || isNavigation(el) || el.matches('thead, tfoot, svg, svg *')) continue;
    const place = placeOf(el);
    if (only ? place !== only : el.children.length < least) continue;
    const kinds = new Map();
    for (const child of el.children) kinds.set(child.tagName, [...(kinds.get(child.tagName) ?? []), child]);
    const [rows] = [...kinds.values()].sort((a, b) => b.length - a.length);
    const isHead = (row) => row.querySelector('[role=columnheader]') || (row.tagName === 'TR' && ![...row.children].some((cell) => cell.tagName === 'TD'));
    const entries = rows.filter((row) => shows(row) && !isHead(row)).map(entryOf).filter(Boolean);
    if (only || entries.length) lists.push({ place, entries });
  }
  const numbers = [];
  for (const el of all) {
    if (el.children.length > 12 || el.closest('select, option, script, style, table, input')) continue;
    const text = el.textContent.length < 200 && shows(el) ? words(el.innerText) : '';
    if (!text || text.length > 80) continue;
    const found = text.match(/\d+(?:[.,\u00a0\u202f' ]\d{3})*(?!\d)/g)?.map((number) => Number(number.replace(/\D/g, '')));
    if (found?.length > 1 && found.length < 6) numbers.push(found);
  }
  if (!pager || pager.isOff) return { lists, numbers };
  const at = () => pager.el.getBoundingClientRect();
  if (at().top < 0 || at().bottom > innerHeight) pager.el.scrollIntoView({ block: 'center', behavior: 'instant' });
  const { left, top, width, height } = at();
  return { lists, numbers, button: [left + width / 2, top + height / 2] };
}

/** Scrolls the page and every large box in it to the end. */
export function toTheEnd() {
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const isLarge = (el) => el.clientWidth * el.clientHeight > innerWidth * innerHeight * 0.15;
  for (const el of within(document)) if (el.scrollHeight > el.clientHeight + 1 && isLarge(el) && /auto|scroll/.test(getComputedStyle(el).overflowY)) el.scrollTo({ top: el.scrollHeight, behavior: 'instant' });
  scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
}

/** All texts that the page shows, one for each line. What stands in fields is not among them. */
export function linesNow() {
  const texts = [];
  const read = (root) => {
    for (const el of root.children) if (el.innerText && el.checkVisibility?.({ visibilityProperty: true })) texts.push(el.innerText);
  };
  read(document.body ? { children: [document.body] } : { children: [] });
  const roots = (root) => [...root.querySelectorAll('*')].flatMap((el) => (el.shadowRoot ? [el.shadowRoot, ...roots(el.shadowRoot)] : []));
  for (const root of roots(document)) read(root);
  return texts.join('\n').split('\n').map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean);
}
