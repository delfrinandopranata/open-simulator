/** All run in the page, for `assertLetsGo`, so each brings all that it needs. The rule is WCAG 2.2, 2.5.2. */

/** The buttons and links in the window that a person could touch by mistake, one for each name, with the middle of each. */
export function pressables() {
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const labelOf = (el) => (el.getAttribute('aria-labelledby') ?? '').split(/\s+/).map((id) => el.getRootNode().getElementById?.(id)?.innerText).join(' ');
  const nameOf = (el) => words([el.ariaLabel, labelOf(el), el.innerText, el.value, el.title, el.querySelector('img[alt]')?.alt].find((text) => words(text)));
  const PRESSED = 'button, a[href], summary, input:is([type=submit], [type=button], [type=reset], [type=image]), [role=button], [role=link], [role=menuitem], [role=tab], [role=switch], [role=checkbox], [onclick], [ontouchstart], [ontouchend], [onmousedown], [onpointerdown], [onpointerup], [onmouseup]';
  /** What is made to be dragged, or to react for as long as a finger is on it. */
  const isHandle = (el) => el.draggable === true && !el.matches('a') || /^(grab|move|[a-z]+-resize)$/.test(getComputedStyle(el).cursor) || el.closest('[role=slider], [aria-roledescription*=sortable i], [aria-roledescription*=draggable i]') !== null;
  const names = new Set();
  const found = [];
  for (const el of within(document)) {
    if (!el.matches(PRESSED) || el.matches('body, :disabled, [aria-disabled=true]') || el.closest('[inert]') || isHandle(el)) continue;
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const box = el.getClientRects()[0];
    if (!box || box.width < 2 || box.height < 2) continue;
    const [x, y] = [(Math.max(box.left, 0) + Math.min(box.right, innerWidth)) / 2, box.top + box.height / 2];
    if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
    let hit = document.elementFromPoint(x, y);
    for (let inner; (inner = hit?.shadowRoot?.elementFromPoint(x, y)) && inner !== hit; ) hit = inner;
    let at = hit;
    while (at && at !== el && !at.matches(PRESSED)) at = above(at);
    if (at !== el) continue;
    const name = nameOf(el).slice(0, 80) || (el.id ? `#${el.id}` : '');
    if (!name || names.has(name)) continue;
    names.add(name);
    found.push({ name, x, y, height: box.height, opens: el.matches('[aria-haspopup]:not([aria-haspopup=false]), [aria-expanded], [role=tab], [role=combobox]') || el.closest('[role=menu], [role=menubar], [role=tablist]') !== null });
  }
  return found;
}

/** What is at this place: how it is called and whether it is on, and how far everything around it is scrolled, to put that back. */
export function pressedAt([x, y]) {
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  let hit = document.elementFromPoint(x, y);
  for (let inner; (inner = hit?.shadowRoot?.elementFromPoint(x, y)) && inner !== hit; ) hit = inner;
  const way = [];
  for (let at = hit; at; at = above(at)) way.push(at);
  const scrolled = way.map((el) => [el, el.scrollTop]);
  if (!way.includes(document.scrollingElement) && document.scrollingElement) scrolled.push([document.scrollingElement, scrollY]);
  const el = way.find((one) => one.matches('button, a, summary, input, [role], [onclick]')) ?? hit;
  return { el, scrolled, was: el && ['aria-label', 'aria-pressed', 'aria-checked', 'aria-selected', 'aria-expanded'].map((name) => el.getAttribute(name)).concat(String(el.checked)) };
}

/** Scroll what lies under this place, as a finger would that moves up by `by`. */
export function scrollThere({ scrolled }, by) {
  for (const [el] of scrolled) {
    if (el !== document.scrollingElement && !/auto|scroll/.test(getComputedStyle(el).overflowY)) continue;
    const before = el.scrollTop;
    el.scrollBy({ top: by, behavior: 'instant' });
    if (el.scrollTop !== before) return;
  }
}

/** Scroll back, and tell how the button changed: what it is called or whether it is on, each as before and now. */
export function afterPress({ el, scrolled, was }) {
  for (const [one, top] of scrolled) if (one.isConnected && Math.abs(one.scrollTop - top) > 1) one.scrollTo({ top, behavior: 'instant' });
  if (!el?.isConnected || !was) return undefined;
  const names = ['aria-label', 'aria-pressed', 'aria-checked', 'aria-selected', 'aria-expanded'];
  const now = names.map((name) => el.getAttribute(name)).concat(String(el.checked));
  const i = now.findIndex((value, at) => value !== was[at]);
  return i < 0 ? undefined : { what: names[i] ?? 'checked', from: was[i], to: now[i] };
}
