/** Both run in the page, for `assertStaysPut`. */

/** Notes what somebody reads, types and has open. `whatMoved` tells what became of it. */
export function beforeNews() {
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const up = (el) => el.parentElement ?? el.getRootNode().host;
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const page = document.scrollingElement ?? document.documentElement;
  const isShown = (el) => Boolean(el.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }));
  // A list with a scrollbar drawn by a script hides its own, and moves all the same.
  const scrolls = (el) => el.scrollHeight > el.clientHeight + 4 && (/auto|scroll|overlay/.test(getComputedStyle(el).overflowY) || el.scrollTop > 0);
  /** What the element moves with, or nothing if it stands still while the page scrolls. */
  const scrollerOf = (el) => {
    for (let at = el; at && at !== document.documentElement; at = up(at)) {
      if (at !== el && at !== document.body && scrolls(at)) return at;
      if (/fixed|sticky/.test(getComputedStyle(at).position)) return undefined;
    }
    return page;
  };
  const frameOf = (el) => (el === page ? { top: 0, bottom: innerHeight } : el.getBoundingClientRect());
  const nameOf = (el) => words(el.labels?.[0]?.innerText || el.ariaLabel || el.placeholder || el.innerText || el.name || el.id).slice(0, 60);
  const inFocus = () => {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    return el && el !== document.body && el !== document.documentElement ? el : undefined;
  };
  const fields = () => within(document).filter((el) => (el.matches('input:not([type=hidden], [type=button], [type=submit], [type=reset], [type=checkbox], [type=radio], [type=range]), textarea') || el.isContentEditable) && isShown(el));
  const typed = (el) => el.value ?? words(el.innerText);
  const opened = () => within(document).filter((el) => el.matches('details[open] > summary, [aria-expanded=true], dialog[open], [role=dialog], [role=alertdialog], [role=menu], [role=listbox]') && isShown(el));
  const lines = [];
  const places = new Map();
  for (const el of within(document)) {
    if (lines.length >= 300) break;
    if (![...el.childNodes].some((node) => node.nodeType === 3 && words(node.data).length > 1) || !isShown(el) || el.matches('script, style, option')) continue;
    const scroller = scrollerOf(el);
    if (!scroller) continue;
    const box = el.getBoundingClientRect();
    const frame = frameOf(scroller);
    if (!box.height || box.top < Math.max(0, frame.top) - 1 || box.bottom > Math.min(innerHeight, frame.bottom) + 1) continue;
    if (!places.has(scroller)) places.set(scroller, { at: scroller.scrollTop, height: scroller.scrollHeight, left: scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop });
    lines.push({ el, scroller, top: box.top, text: words(el.innerText) });
  }
  const focus = inFocus();
  return {
    within, words, isShown, frameOf, nameOf, inFocus, fields, typed, opened, page, lines, places,
    all: words(document.body?.innerText),
    focus: focus && { el: focus, name: nameOf(focus), tag: focus.localName },
    filled: fields().filter((el) => typed(el)).map((el) => ({ el, name: nameOf(el), value: typed(el) })),
    open: opened().map((el) => ({ el, name: nameOf(el) || `<${el.localName}>`, role: el.role ?? el.localName })),
  };
}

/** Whether the page says something else than before. A list that draws only what shows just gets longer. */
export const hasNews = (state) => state.words(document.body?.innerText) !== state.all || [...state.places].some(([scroller, { height }]) => scroller.isConnected && scroller.scrollHeight !== height);

/** What the news did to what somebody reads, types and has open. `once` is the text that came. */
export function whatMoved(state, { once, start, end }) {
  const { within, words, isShown, frameOf, nameOf, inFocus, fields, typed, opened, lines, places } = state;
  const moved = [];
  const reads = [];
  for (const [scroller, { at, left }] of places) {
    const own = lines.filter((line) => line.scroller === scroller);
    const isPage = scroller === state.page;
    // At its start a list may push down what it holds, and at its end it goes on with what is new.
    if (left <= end) {
      if (!once || left > 4 || !scroller.isConnected || at <= 0) continue;
      const wanted = words(once).toLowerCase();
      const found = within(isPage ? document : scroller).filter((el) => isShown(el) && words(el.innerText).toLowerCase().includes(wanted)).at(-1);
      const frame = frameOf(scroller);
      const box = found?.getBoundingClientRect();
      if (box && box.top >= Math.min(innerHeight, frame.bottom) - 4) moved.push({ kind: 'behind', isPage });
      continue;
    }
    if (at <= start) continue;
    reads.push(isPage);
    const ways = [];
    for (const { el, top, text } of own) {
      // A list that was drawn anew holds other elements with the same words.
      const now = el.isConnected ? [el] : within(document).filter((other) => other.localName === el.localName && words(other.innerText) === text);
      if (now.length === 1) ways.push({ by: now[0].getBoundingClientRect().top - top, text });
    }
    if (own.length && ways.length < own.length / 2) moved.push({ kind: 'gone', isPage });
    else if (ways.length) {
      const middle = ways.sort((a, b) => a.by - b.by)[Math.floor(ways.length / 2)];
      if (Math.abs(middle.by) > 8) moved.push({ kind: 'moved', isPage, by: Math.round(middle.by), text: middle.text.slice(0, 60) });
    }
  }
  const lost = [];
  const { focus } = state;
  const now = inFocus();
  if (focus && now !== focus.el && !(now && now.localName === focus.tag && nameOf(now) === focus.name)) lost.push({ kind: 'focus', name: focus.name || `<${focus.tag}>` });
  for (const { el, name, value } of state.filled) {
    const same = el.isConnected ? el : fields().find((other) => nameOf(other) === name);
    if (!same || typed(same) !== value) lost.push({ kind: 'typed', name });
  }
  const open = opened();
  for (const { el, name, role } of state.open) if (!open.includes(el) && !open.some((other) => (other.role ?? other.localName) === role && (nameOf(other) || `<${other.localName}>`) === name)) lost.push({ kind: 'closed', name });
  return { moved, lost, reads: reads.length, ends: [...places.values()].filter(({ at, left }) => at > 0 && left <= 4).length, holds: Number(Boolean(focus)) + state.filled.length + state.open.length };
}
