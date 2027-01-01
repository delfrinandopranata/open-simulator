/** Both run in the page, for `assertReorders`, so each brings all that it needs. */

/** The entries of one list that stand at two places. Resolves to a state without `list` if they are in no list together. */
export function entriesAt([from, to]) {
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const at = ([x, y]) => {
    let hit = document.elementFromPoint(x, y);
    for (let inner; (inner = hit?.shadowRoot?.elementFromPoint(x, y)) && inner !== hit; ) hit = inner;
    return hit;
  };
  const way = (el) => (el ? [el, ...way(above(el))] : []);
  const [first, second] = [way(at(from)), way(at(to))];
  const i = first.findIndex((el) => second.includes(el));
  const entry = first[i - 1];
  const target = second[second.indexOf(first[i]) - 1];
  if (!entry || !target) return {};
  return { list: first[i], entry, target, names: [entry, target].map((el) => words(el.innerText)) };
}

/**
 * Where the two entries stand now among the others, where to take the first one, and what moves it without dragging.
 * `names` are words that tell the two apart. `focus` puts the keyboard on the part of this number that takes it.
 */
export function orderNow(state, { names, focus } = {}) {
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const shows = (el) => el.getBoundingClientRect().height > 1 && el.checkVisibility({ visibilityProperty: true });
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const boxOf = (el) => el.getBoundingClientRect();
  const entries = [...state.list.children].filter((el) => shows(el) && words(el.innerText)).map((el) => ({ el, box: boxOf(el), lines: el.innerText.split('\n').map(words), text: words(el.innerText) }));
  // Some move the entries into place without changing their order in the page.
  entries.sort((a, b) => (Math.abs(a.box.top - b.box.top) > Math.min(a.box.height, b.box.height) / 2 ? a.box.top - b.box.top : a.box.left - b.box.left));
  const having = (name) => {
    const exact = entries.filter(({ lines, text }) => text === name || lines.includes(name));
    return exact.length ? exact : entries.filter(({ text }) => text.toLowerCase().includes(name.toLowerCase()));
  };
  const [all, others] = names.map(having);
  const [one, other] = [all[0], others[0]];
  const look = { at: entries.indexOf(one), to: entries.indexOf(other), copies: all.length, count: entries.length };
  if (!one) return look;
  const parts = [one.el, ...within(one.el)];
  const isHandle = (el) => /\b(sortable|draggable)\b/i.test(el.ariaRoleDescription ?? '') || /(^|[-_\s])(drag|grip|handle|sort)(?![a-z])|(drag|sort)[-_]?handle/i.test(`${el.getAttribute('class') ?? ''} ${Object.keys(el.dataset).join(' ')}`) || /^(drag|reorder|move)\b(?!.*\b(up|down|left|right|to)\b)/i.test(words(el.ariaLabel || el.title));
  const isGrab = (el) => /^(grab|move|ns-resize|row-resize)$/.test(getComputedStyle(el).cursor);
  const inner = parts.slice(1).filter((el) => boxOf(el).width > 1 && boxOf(el).height > 1 && boxOf(el).width < one.box.width * 0.9);
  const handle = isGrab(one.el) ? undefined : (inner.find(isHandle) ?? inner.find(isGrab));
  const center = (el) => {
    const box = boxOf(el);
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const stops = parts.filter((el) => el.tabIndex >= 0 && !el.matches(':disabled, a[href], input, select, textarea') && shows(el));
  const nameOf = (el) => words(el.ariaLabel || el.innerText || el.title);
  const MOVES = /\b(move|up|down|left|right|earlier|later|hoch|runter|nach (oben|unten)|naik|turun|monter|descendre|subir|bajar|descer|omhoog|omlaag)\b|[↑↓←→▲▼⬆⬇]/i;
  const buttons = stops.filter((el) => el !== one.el && el !== handle && MOVES.test(nameOf(el)));
  // The handle first, since the entry itself can be a button that opens it.
  const keyed = [...new Set([handle, ...stops.filter((el) => !buttons.includes(el) && (el === one.el || el.contains(handle ?? null) || isHandle(el) || isGrab(el)))])].filter((el) => stops.includes(el));
  if (focus !== undefined) keyed[focus]?.focus();
  const [a, b] = [center(one.el), other ? center(other.el) : center(one.el)];
  const box = boxOf(other?.el ?? one.el);
  return {
    ...look,
    from: center(one.el),
    handle: handle && center(handle),
    by: { x: b.x - a.x, y: b.y - a.y },
    isRow: Math.abs(b.x - a.x) > Math.abs(b.y - a.y),
    keyed: keyed.length,
    buttons: buttons.map(nameOf),
    hasMenu: stops.some((el) => /^(true|menu|dialog)$/.test(el.getAttribute('aria-haspopup'))),
    top: Math.round(window.scrollY),
    room: document.documentElement.scrollHeight - innerHeight - window.scrollY,
    below: { x: box.x + box.width / 2, y: box.y + box.height / 2 },
  };
}
