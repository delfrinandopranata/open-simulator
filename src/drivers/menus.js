/** Both run in the page, for `assertMenu`, so each brings all that it needs. The rules are those of WCAG 2.2: 2.1.1, 2.4.3 and 4.1.2. */

/** The button at this place, and what can be reached while its menu is closed. */
export function beforeMenu([x, y]) {
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  let hit = document.elementFromPoint(x, y);
  for (let inner; (inner = hit?.shadowRoot?.elementFromPoint(x, y)) && inner !== hit; ) hit = inner;
  const takesFocus = (el) => el.localName === 'summary' || (el.tabIndex >= 0 && !el.matches(':disabled, a:not([href], [tabindex])'));
  let button = hit;
  while (button && !takesFocus(button)) button = above(button);
  const hasStop = Boolean(button) && button !== document.body && button !== document.documentElement;
  if (!hasStop) button = hit;
  const ITEMS = 'a[href], button, input:not([type=hidden]), select, textarea, [role^=menuitem], [role=option], [tabindex]:not([tabindex="-1"])';
  /** How much of it shows within the boxes around it that cut off what is too long, and within the sides of the window. */
  const part = (el) => {
    const box = el.getBoundingClientRect();
    if (box.width <= 1 || box.height <= 1 || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return 0;
    let [left, right, top, bottom] = [Math.max(box.left, 0), Math.min(box.right, innerWidth), box.top, box.bottom];
    for (let up = above(el); up && up !== document.body && up !== document.documentElement; up = above(up)) {
      const { overflowX, overflowY } = getComputedStyle(up);
      const edge = up.getBoundingClientRect();
      if (/^(hidden|clip)$/.test(overflowX)) [left, right] = [Math.max(left, edge.left), Math.min(right, edge.right)];
      if (/^(hidden|clip)$/.test(overflowY)) [top, bottom] = [Math.max(top, edge.top), Math.min(bottom, edge.bottom)];
    }
    return Math.max(0, right - left) * Math.max(0, bottom - top) / (box.width * box.height);
  };
  const reachable = () => within(document).filter((el) => el.matches(ITEMS) && !button.contains(el) && part(el) >= 0.5);
  return { button, hasStop, above, within, reachable, ITEMS, old: new Set(reachable()) };
}

/**
 * The entries that came up with the menu, and where the keyboard is: `at` is the number of the entry, -1 for none, and `place` says "button",
 * "menu", "page" or "nowhere". `focus` puts the keyboard on the button first. `edges` also brings each entry into view and lists those that
 * nobody can reach there, and `outside` is a place beside the menu where a tap does nothing else.
 */
export function menuNow(state, { focus, edges } = {}) {
  const { button, above, within, reachable, ITEMS } = state;
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const nameOf = (el) => words(el.innerText || el.ariaLabel || el.placeholder || el.title) || `<${el.localName}>`;
  const holds = (outer, el) => {
    for (let up = el; up; up = above(up)) if (up === outer) return true;
    return false;
  };
  if (focus) button.focus();
  const fresh = reachable().filter((el) => !state.old.has(el));
  const LISTS = '[role=menu], [role=listbox]';
  let list = fresh.find((el) => el.matches('[role^=menuitem], [role=option]'))?.closest(LISTS);
  // Without a role, the menu is the smallest box around all that came.
  let box = list ?? fresh[0];
  while (box && !fresh.every((el) => holds(box, el)) && !list) box = above(box);
  if (box === document.body || box === document.documentElement) box = undefined;
  if (fresh.length === 1 && !list) box = above(fresh[0]);
  // One that sticks out counts as well, unless the button itself is in the box.
  const isShown = (el) => el.getBoundingClientRect().width > 1 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const inBox = box && !holds(box, button) ? within(box).filter((el) => el.matches(ITEMS) && isShown(el)) : [];
  const isInner = (el, all) => all.some((other) => other !== el && holds(other, el) && !other.matches(LISTS));
  const candidates = [...new Set([...fresh, ...inBox])].filter((el) => !el.matches(LISTS));
  const items = candidates.filter((el) => !isInner(el, candidates));
  let active = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  const pointed = active?.getAttribute('aria-activedescendant');
  const meant = (pointed && active.getRootNode().getElementById?.(pointed)) || active;
  const isNowhere = !active || active === document.body || active === document.documentElement;
  const marked = button.hasAttribute('aria-expanded') ? button : button.querySelector('[aria-expanded]') ?? button.closest('[aria-expanded]');
  const spot = button.getBoundingClientRect();
  const result = {
    items: items.map(nameOf),
    isList: Boolean(list),
    role: list?.getAttribute('role'),
    isDialog: Boolean(!list && box?.closest('dialog, [role=dialog], [role=alertdialog], [aria-modal=true]')),
    says: button.localName === 'summary' ? button.parentElement.open : marked ? marked.getAttribute('aria-expanded') === 'true' : undefined,
    at: items.findIndex((el) => holds(el, meant)),
    place: isNowhere ? 'nowhere' : holds(button, active) ? 'button' : box && !holds(box, button) && holds(box, active) ? 'menu' : items.some((el) => holds(el, active)) ? 'menu' : 'page',
    on: isNowhere ? undefined : nameOf(active),
    isGone: !button.isConnected,
    x: spot.x + spot.width / 2,
    y: spot.y + spot.height / 2,
  };
  if (!edges) return result;
  const topAt = (x, y) => {
    let hit = document.elementFromPoint(x, y);
    for (let inner; (inner = hit?.shadowRoot?.elementFromPoint(x, y)) && inner !== hit; ) hit = inner;
    return hit;
  };
  const isFree = (hit) => hit && !holds(button, hit) && !(box && holds(box, hit)) && !items.some((el) => holds(el, hit));
  const isQuiet = (hit) => {
    for (let up = hit; up; up = above(up)) if (up.matches('a, button, input, select, textarea, label, summary, iframe, video, audio, [role=button], [onclick], [contenteditable]')) return false;
    return getComputedStyle(hit).cursor !== 'pointer';
  };
  for (const [across, down] of [[0.5, 0.95], [0.03, 0.95], [0.97, 0.95], [0.5, 0.6], [0.03, 0.6], [0.97, 0.6], [0.03, 0.3], [0.97, 0.3], [0.5, 0.05], [0.03, 0.05], [0.97, 0.05]]) {
    const point = { x: Math.round(innerWidth * across), y: Math.round(innerHeight * down) };
    const hit = topAt(point.x, point.y);
    if (isFree(hit) && isQuiet(hit)) {
      result.outside = point;
      break;
    }
  }
  const scrolled = [scrollX, scrollY];
  /** What keeps people from an entry: nothing, or the edge of the window or something that lies over it. */
  const scrollsSideways = (el) => {
    for (let up = above(el); up && up !== document.body && up !== document.documentElement; up = above(up)) if (/^(auto|scroll)$/.test(getComputedStyle(up).overflowX) && up.scrollWidth > up.clientWidth + 1) return true;
    return false;
  };
  const wide = document.documentElement.clientWidth;
  const hiddenBy = (el) => {
    // A page that scrolls sideways for its menu alone hides it too.
    const start = el.getBoundingClientRect();
    if (Math.min(start.right, wide) - Math.max(start.left, 0) < start.width * 0.9 && !scrollsSideways(el)) return 'edge';
    el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    const { left, right, top, bottom, width, height } = el.getBoundingClientRect();
    const shown = Math.max(0, Math.min(right, innerWidth) - Math.max(left, 0)) * Math.max(0, Math.min(bottom, innerHeight) - Math.max(top, 0));
    if (shown < width * height * 0.9) return 'edge';
    const hit = topAt(left + width / 2, top + height / 2);
    // A disabled entry lets the pointer through.
    if (!hit || holds(el, hit) || holds(hit, el) || getComputedStyle(el).pointerEvents === 'none') return undefined;
    const label = [...(el.labels ?? [])].some((one) => holds(one, hit));
    return label ? undefined : box && holds(box, hit) ? undefined : nameOf(hit);
  };
  result.hidden = items.map((el) => ({ text: nameOf(el), by: hiddenBy(el) })).filter(({ by }) => by);
  scrollTo({ left: scrolled[0], top: scrolled[1], behavior: 'instant' });
  return result;
}
