/** Both run in the page, for `assertSlides`, so each brings all that it needs. The rules are those of WCAG 2.2: 2.1.1, 2.2.2 and 2.4.11. */

/** The button at this place, which shows the next slide. */
export function slidesAt([x, y]) {
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  let hit = document.elementFromPoint(x, y);
  for (let inner; (inner = hit?.shadowRoot?.elementFromPoint(x, y)) && inner !== hit; ) hit = inner;
  const takesFocus = (el) => el.tabIndex >= 0 && !el.matches(':disabled, a:not([href], [tabindex])');
  let button = hit;
  while (button && !takesFocus(button)) button = above(button);
  const hasStop = Boolean(button) && button !== document.body && button !== document.documentElement;
  if (!hasStop) button = hit;
  const holds = (outer, el) => {
    for (let up = el; up; up = above(up)) if (up === outer) return true;
    return false;
  };
  /** How much of it shows within the boxes around it that cut off what is too long, and within the sides of the window. */
  const part = (el) => {
    const box = el.getBoundingClientRect();
    if (box.width <= 1 || box.height <= 1 || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return 0;
    let [left, right, top, bottom] = [Math.max(box.left, 0), Math.min(box.right, innerWidth), box.top, box.bottom];
    for (let up = above(el); up && up !== document.body && up !== document.documentElement; up = above(up)) {
      const { overflowX, overflowY } = getComputedStyle(up);
      const edge = up.getBoundingClientRect();
      if (overflowX !== 'visible') [left, right] = [Math.max(left, edge.left), Math.min(right, edge.right)];
      if (overflowY !== 'visible') [top, bottom] = [Math.max(top, edge.top), Math.min(bottom, edge.bottom)];
    }
    return Math.max(0, right - left) * Math.max(0, bottom - top) / (box.width * box.height);
  };
  const ownText = (el) => words([...el.childNodes].filter((node) => node.nodeType === 3).map((node) => node.data).join(' '));
  const content = (root) => within(root).filter((el) => !holds(button, el) && !el.matches('script, style, noscript, template, option') && (el.matches('img, video, canvas') || ownText(el)) && part(el) >= 0.6);
  /** What shows, each with the words or the picture in it. A page can also put the next slide into the same place. */
  const look = (root = document) => new Map(content(root).map((el) => [el, el.matches('img, video') ? el.currentSrc || el.src : ownText(el)]));
  return { button, hasStop, above, within, holds, part, look, words, early: new Set() };
}

/**
 * What changed since the last `mark`. `watch` keeps it as something that moved by itself. `learn` takes the smallest box around what changed and
 * the button for the carousel. `focus` puts the keyboard on the button, and `stop` on the hidden link or button of this number.
 */
export function slidesNow(state, { mark, watch, learn, focus, stop } = {}) {
  const { button, above, within, holds, part, look, words } = state;
  const now = look(state.box);
  const changed = state.old ? [...[...now].filter(([el, what]) => state.old.get(el) !== what).map(([el]) => el), ...[...state.old.keys()].filter((el) => !now.has(el))] : [];
  if (watch) for (const el of changed) state.early.add(el);
  const common = (all) => {
    let box = all[0];
    while (box && !all.every((el) => holds(box, el))) box = above(box);
    return box;
  };
  const isPage = (el) => !el || el === document.body || el === document.documentElement;
  if (learn && changed.length) {
    const near = changed.filter((el) => el.isConnected);
    const box = common([...near, button]);
    // The button can stand apart from its slides.
    state.box = isPage(box) ? common(near) : box;
    if (isPage(state.box)) state.box = undefined;
    const root = state.box ?? document;
    state.stops = within(root).filter((el) => el.matches('a[href], button, input:not([type=hidden]), select, textarea, [tabindex]') && el.tabIndex >= 0 && !el.matches(':disabled') && !holds(button, el) && !el.closest('[inert]') && el.getClientRects().length > 0 && getComputedStyle(el).visibility === 'visible');
  }
  if (mark) state.old = look(state.box);
  if (focus) button.focus();
  const nameOf = (el) => words(el.innerText || el.ariaLabel || el.querySelector?.('img')?.alt || el.title) || `<${el.localName}>`;
  const hidden = (state.stops ?? []).filter((el) => el.isConnected && !el.closest('[inert]') && el.tabIndex >= 0);
  if (stop !== undefined) hidden[stop]?.focus();
  const slides = [...now.keys()];
  const edges = slides.map((el) => el.getBoundingClientRect());
  const frame = edges.length ? { left: Math.max(0, Math.min(...edges.map((one) => one.left))), right: Math.min(innerWidth, Math.max(...edges.map((one) => one.right))), top: Math.max(0, Math.min(...edges.map((one) => one.top))), bottom: Math.min(innerHeight, Math.max(...edges.map((one) => one.bottom))) } : undefined;
  // What is hidden moves with its box, so a finger goes over the largest thing that shows.
  const size = ({ width, height }) => width * height;
  const largest = edges.filter((one) => one.top + one.height / 2 > 0 && one.top + one.height / 2 < innerHeight).sort((a, b) => size(b) - size(a))[0];
  const PAUSE = /pause|stop|anhalten|stopp|jeda|hentikan|arrêter|pausar|detener|parar|ferma|pauzeren|停止|暂停|일시정지|пауза/i;
  const spot = button.getBoundingClientRect();
  return {
    changed: changed.length,
    isPage: !state.box,
    frame,
    row: largest ? largest.top + largest.height / 2 : undefined,
    moves: state.box ? [...state.early].some((el) => holds(state.box, el)) : false,
    canPause: within((state.box && common([state.box, button])) ?? document).some((el) => el.matches('button, [role=button]') && PAUSE.test(`${el.ariaLabel ?? ''} ${el.innerText} ${el.title}`)),
    stops: hidden.map((el) => ({ name: nameOf(el), part: part(el), has: el === el.getRootNode().activeElement })),
    isOff: !button.isConnected || button.matches(':disabled, [aria-disabled=true]'),
    top: (state.box ?? button).getBoundingClientRect().top,
    room: document.documentElement.scrollHeight - innerHeight - scrollY,
    x: spot.x + spot.width / 2,
    y: spot.y + spot.height / 2,
  };
}
