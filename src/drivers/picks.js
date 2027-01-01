/** Both run in the page, for `assertPicks`, so each brings all that it needs. */

/** Before somebody taps the field at this place, which can open its list already: the field, and what shows already. A form that is sent from now on is held back and counted. */
export function beforePicks([x, y]) {
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  let field = document.elementFromPoint(x, y);
  for (let inner; (inner = field?.shadowRoot?.elementFromPoint(x, y)) && inner !== field; ) field = inner;
  const shows = (el) => {
    const box = el.getBoundingClientRect();
    return box.width > 1 && box.height > 1 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  };
  const ownText = (el) => [...el.childNodes].filter((node) => node.nodeType === 3).map((node) => node.data).join(' ').replace(/\s+/g, ' ').trim();
  const state = { field, sent: 0, old: new Map(within(document).filter(shows).map((el) => [el, ownText(el)])) };
  state.hold = (event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
    state.sent += 1;
  };
  window.addEventListener('submit', state.hold, true);
  return state;
}

/**
 * The suggestions that came up since, each with its place, and which of them is marked: `said` if screen readers are told so. `values` are the
 * texts outside of them that came since, and what stands in the field. A list that the browser itself draws shows as `isNative`.
 */
export function picksNow(state) {
  const { sent, old } = state;
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const ownText = (el) => words([...el.childNodes].filter((node) => node.nodeType === 3).map((node) => node.data).join(' '));
  const shows = (el) => {
    const box = el.getBoundingClientRect();
    return box.width > 1 && box.height > 1 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  };
  let focus = document.activeElement;
  while (focus?.shadowRoot?.activeElement) focus = focus.shadowRoot.activeElement;
  // The place can have been the box around the field, and a tap can draw it anew.
  if (!state.isFixed && focus?.matches('input, textarea, [contenteditable]')) state.field = focus;
  const { field } = state;
  const fresh = within(document).filter((el) => !old.has(el) && shows(el) && !el.matches('script, style, option'));
  const marked = ['[role=option]', '[role=menuitem], [role=row], [role=treeitem]', 'li'].map((kind) => fresh.filter((el) => el.matches(kind) && words(el.innerText))).find((some) => some.length);
  // Without any mark, suggestions are boxes of one kind, one below the other, or a single one that the pointer takes.
  const drawn = () => {
    const columns = new Map();
    for (const el of fresh) {
      const { height } = el.getBoundingClientRect();
      if (height < 12 || height > 150 || !words(el.innerText)) continue;
      const kind = `${el.localName}.${el.classList[0] ?? ''}`;
      const column = columns.get(el.parentElement) ?? new Map();
      columns.set(el.parentElement, column.set(kind, [...(column.get(kind) ?? []), el]));
    }
    const all = [...columns.values()].flatMap((column) => [...column.values()]).filter((some) => new Set(some.map((el) => Math.round(el.getBoundingClientRect().y))).size === some.length);
    return all.sort((a, b) => b.length - a.length).find((some) => some.length > 1 || some[0].matches('a[href], button') || getComputedStyle(some[0]).cursor === 'pointer') ?? [];
  };
  const list = marked ?? drawn();
  state.isFixed ||= list.length > 0;
  const active = field?.getRootNode().getElementById?.(field.getAttribute('aria-activedescendant') ?? '') ?? (focus !== field ? list.find((el) => el === focus || el.contains(focus)) : undefined);
  const at = (el) => {
    // A row can be wider than the link in it.
    const box = (el.querySelector('a[href], button') ?? el).getBoundingClientRect();
    return { text: words(el.innerText), x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2), isActive: el === active || Boolean(active && (el.contains(active) || (!list.includes(active) && [active.ariaLabel, active.textContent].some((text) => words(text) === words(el.innerText))))) };
  };
  return {
    options: list.map(at),
    isSaid: Boolean(active),
    isNative: Boolean(field?.list),
    sent,
    value: words(field?.value ?? field?.innerText),
    values: within(document).filter((el) => shows(el) && old.get(el) !== ownText(el) && !el.matches('script, style, option') && !list.some((row) => row === el || row.contains(el))).map(ownText).filter(Boolean),
    isThere: Boolean(field?.isConnected),
  };
}

/** Lets forms be sent again. */
export function afterPicks({ hold }) {
  window.removeEventListener('submit', hold, true);
}
