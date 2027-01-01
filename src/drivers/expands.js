/** Both run in the page, for `assertExpands`, so each brings all that it needs. The rules are those of WCAG 2.2: 2.1.1, 2.4.3 and 4.1.2. */

/** What opens and closes at this place. */
export function beforeExpand([x, y]) {
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  let hit = document.elementFromPoint(x, y);
  for (let inner; (inner = hit?.shadowRoot?.elementFromPoint(x, y)) && inner !== hit; ) hit = inner;
  const takesFocus = (el) => el.localName === 'summary' || (el.tabIndex >= 0 && !el.matches(':disabled, a:not([href], [tabindex])'));
  let control = hit;
  while (control && !takesFocus(control)) control = above(control);
  const isPage = !control || control === document.body || control === document.documentElement;
  // The row around a button can be what takes the tap.
  if (isPage) control = [...(hit?.querySelectorAll('*') ?? [])].find(takesFocus) ?? hit;
  return { control, hasStop: takesFocus(control) };
}

/**
 * What came up since it was closed: `texts` that people see now and did not before, those of them that are `cut` off, and `stops`, the links,
 * buttons and fields that came with them and that Tab reached before. `gone` counts the texts that showed when it was closed and no longer do. It
 * also tells what the control says about itself, and where it is. `mark` takes what is there now for closed, and `focus` puts the keyboard on the control.
 */
export function expandNow(state, { mark, focus } = {}) {
  const { control } = state;
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const ownText = (el) => words([...el.childNodes].filter((node) => node.nodeType === 3).map((node) => node.data).join(' '));
  // A "Show more" can take itself away.
  const isGone = !control.isConnected;
  if (!isGone) control.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  if (focus) control.focus();
  const hides = (el) => /^(hidden|clip)$/.test(getComputedStyle(el).overflowY);
  const boxesAround = (el) => {
    const boxes = [];
    for (let up = above(el); up && up !== document.body && up !== document.documentElement; up = above(up)) if (hides(up)) boxes.push(up);
    return boxes;
  };
  const isThere = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  /** How much of its height still shows within the boxes around it that cut off what is too long, from 0 to 1. */
  const part = (el) => {
    const box = el.getBoundingClientRect();
    if (box.width <= 1 || box.height <= 1 || !isThere(el)) return 0;
    let [top, bottom] = [box.top, box.bottom];
    for (const up of boxesAround(el)) {
      const edge = up.getBoundingClientRect();
      if (edge.width <= 1) return 0;
      [top, bottom] = [Math.max(top, edge.top), Math.min(bottom, edge.bottom)];
    }
    // A text can also be cut off after some lines by its own box.
    const own = hides(el) && el.scrollHeight > el.clientHeight + 4 ? el.clientHeight / el.scrollHeight : 1;
    return (Math.max(0, bottom - top) / box.height) * own;
  };
  const isStop = (el) => el.matches('a[href], button, input:not([type=hidden]), select, textarea, [tabindex]') && el.tabIndex >= 0 && !el.matches(':disabled') && !el.closest('[inert]') && el.getClientRects().length > 0 && getComputedStyle(el).visibility === 'visible' && !(el.closest('details:not([open])') && !el.closest('summary'));
  const nameOf = (el) => words(el.innerText || el.ariaLabel || el.placeholder || el.name) || `<${el.localName}>`;
  const all = within(document).filter((el) => !control.contains(el));
  const seen = new Map(all.filter((el) => ownText(el) && !el.matches('script, style, noscript, title, option')).map((el) => [el, { shown: part(el), text: ownText(el), isThere: isThere(el), sizes: boxesAround(el).map((box) => box.clientHeight).join() }]));
  if (mark) {
    state.closed = seen;
    state.stops = all.filter((el) => isStop(el) && part(el) < 0.1);
  }
  const marked = control.hasAttribute('aria-expanded') ? control : (control.closest('[aria-expanded]') ?? control.querySelector('[aria-expanded]'));
  const holder = control.localName === 'summary' ? control.parentElement : undefined;
  const says = holder?.localName === 'details' ? holder.open : marked ? marked.getAttribute('aria-expanded') === 'true' : undefined;
  /** What slid into or out of a box that is as large as before only made room, as the rest of a long menu does. */
  const onlyMoved = (old, one) => says === false && old?.isThere && one.isThere && old.text === one.text && old.sizes !== '' && old.sizes === one.sizes;
  const fresh = [...seen].filter(([el, one]) => {
    const { shown, text } = one;
    const old = state.closed.get(el);
    return !onlyMoved(old, one) && shown >= 0.1 && (!old || old.shown < 0.1 || (old.shown < 0.8 && shown > old.shown + 0.1) || (old.text !== text && text.length > old.text.length));
  }).map(([el]) => el);
  // What is cut off wholly belongs to the text that came if the same box holds both.
  const boxes = new Set(fresh.flatMap(boxesAround).filter((box) => box.scrollHeight > box.clientHeight + 4));
  const cut = [...seen].filter(([el, { shown }]) => shown < 0.8 && isThere(el) && (fresh.includes(el) || boxesAround(el).some((box) => boxes.has(box) && !box.contains(control))));
  const box = control.getBoundingClientRect();
  return {
    isGone,
    texts: fresh.map(ownText),
    cut: cut.map(([, { text }]) => text),
    stops: state.stops.filter((el) => el.isConnected && part(el) >= 0.1).map(nameOf),
    gone: [...state.closed].filter(([el, { shown }]) => shown >= 0.8 && !(el.isConnected && part(el) >= 0.1)).length,
    says,
    isFixed: control.ariaDisabled === 'true',
    x: box.x + box.width / 2,
    y: box.y + box.height / 2,
  };
}
