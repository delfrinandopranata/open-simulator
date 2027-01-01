/** Both run in the page, for `assertAnnounces`, so each brings all that it needs. */

/** Before the tap: what is on the page already, and the button at this place. */
export function beforeMessage([x, y]) {
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  let hit = document.elementFromPoint(x, y);
  for (let inner; (inner = hit?.shadowRoot?.elementFromPoint(x, y)) && inner !== hit; ) hit = inner;
  const opener = hit?.closest('button, a[href], input, label, summary, [role]') ?? hit;
  const state = { opener, old: new WeakSet(), known: new Map(), entries: [] };
  const shows = (el) => {
    const box = el.getBoundingClientRect();
    return box.width > 1 && box.height > 1 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  };
  for (const el of within(document)) {
    if (shows(el)) state.old.add(el);
    const text = [...el.childNodes].filter((node) => node.nodeType === 3).map((node) => node.data).join(' ').replace(/\s+/g, ' ').trim();
    if (text && shows(el)) state.known.set(el, text);
  }
  state.look = opener ? ['aria-pressed', 'aria-expanded', 'aria-checked', 'aria-selected', 'aria-label', 'aria-disabled', 'disabled'].map((name) => opener.getAttribute(name)).join('|') : '';
  return state;
}

/**
 * After the tap, each time it is called: the texts that came since, each with whether a screen reader says it, where it lies, the buttons in
 * it, and how long it has shown or did show, in milliseconds. `button` tells that the button itself changed, which has the focus.
 */
export function messagesNow(state) {
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const closest = (el, fits) => {
    for (let at = el; at; at = above(at)) if (fits(at)) return at;
    return undefined;
  };
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const shows = (el) => {
    const box = el.getBoundingClientRect();
    return box.width > 1 && box.height > 1 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  };
  const ownText = (el) => words([...el.childNodes].filter((node) => node.nodeType === 3).map((node) => node.data).join(' '));
  const LIVE = '[role=alert], [role=status], [role=log], [aria-live=polite], [aria-live=assertive], output';
  const isLive = (el) => el.matches(LIVE) && el.getAttribute('aria-live') !== 'off';
  const CONTROL = 'button, [role=button], a[href]';
  const now = performance.now();
  const all = within(document);
  const fresh = all.filter((el) => {
    const text = ownText(el);
    return /\p{L}{2}|\p{Lo}/u.test(text) && state.known.get(el) !== text && !closest(el, (at) => at.matches('option, select, textarea, script, style, noscript, title, [contenteditable]')) && shows(el);
  });
  const ofButton = fresh.filter((el) => closest(el, (at) => at === state.opener));
  const look = state.opener ? ['aria-pressed', 'aria-expanded', 'aria-checked', 'aria-selected', 'aria-label', 'aria-disabled', 'disabled'].map((name) => state.opener.getAttribute(name)).join('|') : '';

  // What came together is one message, such as the title, the text and the button of a toast.
  const groups = new Map();
  for (const el of fresh) {
    if (ofButton.includes(el)) continue;
    let root = el;
    for (let up = above(el); up && !state.old.has(up) && up !== document.body && up !== document.documentElement; up = above(up)) root = up;
    groups.set(root, [...(groups.get(root) ?? []), el]);
  }
  let focus = document.activeElement;
  while (focus?.shadowRoot?.activeElement) focus = focus.shadowRoot.activeElement;
  if (focus === document.body || focus === document.documentElement) focus = null;
  const spoken = all.filter((el) => isLive(el) && !closest(el, (at) => at.matches('[aria-hidden=true]'))).map((el) => words(el.textContent));

  const seen = new Set();
  for (const [root, parts] of groups) {
    const said = parts.filter((el) => !closest(el, (at) => at.matches(CONTROL)));
    const text = words(said.map(ownText).join(' '));
    if (!text || /(\.\.\.|…)$/.test(text)) continue; // "Saving..." is not the end
    let entry = state.entries.find((one) => one.text === text && (one.root === root || one.gone === undefined || now - one.gone < 500));
    if (!entry) state.entries.push((entry = { text, since: now, isHeard: false, inSight: false, buttons: [], isFloating: false }));
    Object.assign(entry, { root, gone: undefined, last: now });
    seen.add(entry);
    const isHidden = Boolean(closest(said[0], (at) => at.matches('[aria-hidden=true]')));
    entry.isHeard ||= !isHidden && (Boolean(closest(said[0], isLive)) || Boolean(focus && closest(focus, (at) => at === root)) || Boolean(focus && closest(root, (at) => at === focus)));
    entry.isHeard ||= spoken.some((line) => said.every((el) => line.includes(ownText(el))));
    entry.isHeard ||= Boolean(focus && (focus.getAttribute('aria-describedby') ?? '').split(/\s+/).some((id) => id && words(focus.getRootNode().getElementById?.(id)?.textContent).includes(ownText(said[0]))));
    const box = said[0].getBoundingClientRect();
    entry.inSight ||= box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth;
    entry.side = box.bottom <= 0 ? 'above' : box.top >= innerHeight ? 'below' : 'beside';
    entry.isFloating ||= Boolean(closest(said[0], (at) => isLive(at) || at.matches(':popover-open') || getComputedStyle(at).position === 'fixed'));
    entry.buttons = [root, ...within(root)].filter((el) => el.matches(CONTROL) && shows(el)).map((el) => words(el.ariaLabel || el.innerText)).filter((name) => /\p{L}{2}|\p{Lo}/u.test(name) && !/^(close|dismiss|ok|okay|got it|schlie|tutup|fermer|cerrar)/i.test(name));
  }
  for (const entry of state.entries) if (!seen.has(entry)) entry.gone ??= now;
  return {
    button: look !== state.look || ofButton.length > 0,
    messages: state.entries.map(({ root, since, last, gone, ...entry }) => ({
      ...entry,
      lasted: (gone === undefined ? now : last) - since,
      isGone: gone !== undefined,
      // Another text in its place goes on with what it said.
      isReplaced: gone !== undefined && state.entries.some((other) => other.since > since && Math.abs(other.since - gone) < 500),
    })),
  };
}
