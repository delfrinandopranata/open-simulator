/**
 * Runs in the page, for `assertFullHeight`, so it brings all that it needs. On a phone, `100vh` is the height of the screen without
 * the browser's address bar, also while the bar is there. This makes `vh` and `lvh` as much longer for a moment, without a paint, and tells what
 * lies beyond the edges then: under the lower one, or over the upper one in what is held at the bottom.
 */
export function fullHeightNow(bar) {
  const LENGTH = /(?<![\w.#-])(\d*\.?\d+)l?v[hb](?![\w-])/g;
  const CONTROL = 'button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=textbox], [contenteditable=true]';
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const nameOf = (el) => `${el.localName}${el.id ? `#${el.id}` : el.classList[0] ? `.${el.classList[0]}` : ''}`;
  const all = within(document);
  const root = document.documentElement;
  const roots = [document, ...all.flatMap((el) => (el.shadowRoot ? [el.shadowRoot] : []))];

  const styles = all.flatMap((el) => (el.style?.length ? [{ style: el.style }] : []));
  const collect = (rules, sheet) => {
    for (const rule of rules) {
      if (rule.style?.length) styles.push({ style: rule.style, name: rule.selectorText });
      if (rule.cssRules?.length) collect(rule.cssRules, sheet);
      if (rule.styleSheet) read(rule.styleSheet);
    }
  };
  let unread = 0;
  function read(sheet) {
    if (sheet.disabled) return;
    try {
      collect(sheet.cssRules);
    } catch {
      unread++; // a file of another site, which a page cannot read
    }
  }
  for (const one of roots) for (const sheet of [...one.styleSheets, ...(one.adoptedStyleSheets ?? [])]) read(sheet);
  const changes = styles.flatMap(({ style }) => [...style].flatMap((name) => {
    const value = style.getPropertyValue(name);
    const longer = value.replace(LENGTH, (_, count) => `${(Number(count) * (innerHeight + bar)) / 100}px`);
    return longer === value ? [] : [{ style, name, value, longer, weight: style.getPropertyPriority(name) }];
  }));
  if (!changes.length) return { uses: 0, unread, hidden: [] };

  const isRoot = (el) => el === root || el === document.body;
  /** How far people can still scroll down to what lies lower, in all boxes around it. */
  const roomFor = (el) => {
    let room = 0;
    for (let at = el; at; at = above(at)) {
      const style = getComputedStyle(at);
      if (!isRoot(at) && at !== el && /auto|scroll/.test(style.overflowY)) room += Math.max(0, at.scrollHeight - at.clientHeight - at.scrollTop);
      if (style.position === 'fixed') return room;
    }
    const held = getComputedStyle(root).overflowY;
    if (/hidden|clip/.test(held === 'visible' ? getComputedStyle(document.body ?? root).overflowY : held)) return room;
    return room + Math.max(0, root.scrollHeight - innerHeight - scrollY);
  };
  /** And how far up. */
  const roomOver = (el) => {
    let room = 0;
    for (let at = el; at; at = above(at)) {
      if (!isRoot(at) && at !== el) room += at.scrollTop;
      if (getComputedStyle(at).position === 'fixed') return room;
    }
    return room + scrollY;
  };
  const look = () => {
    const pageScrolls = root.scrollHeight > innerHeight + 2;
    return { pageScrolls, seen: items.map(({ el, box }) => {
      const { top, bottom, height } = box();
      const isLow = (top + bottom) / 2 > innerHeight;
      const isHigh = height > 0 && (top + bottom) / 2 < 0;
      return { isLow, by: Math.round(isHigh ? -top : bottom - innerHeight), isHigh, isLost: (isLow && roomFor(el) < bottom - innerHeight - height / 2) || (isHigh && roomOver(el) < -top - height / 2) };
    }) };
  };
  const items = [];
  for (const el of all) {
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || el.closest('[aria-hidden=true], [inert]')) continue;
    if (el.matches(CONTROL)) items.push({ el, isControl: true, isLink: el.matches('a[href]'), text: words(el.ariaLabel || el.labels?.[0]?.innerText || (el.isContentEditable ? el.dataset.placeholder : el.innerText) || el.placeholder || el.value || el.title) || nameOf(el), box: () => el.getBoundingClientRect() });
    else if (!el.closest(CONTROL)) for (const node of el.childNodes) {
      if (node.nodeType !== 3 || !node.data.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      if (range.getClientRects().length) items.push({ el, text: words(node.data), box: () => [...range.getClientRects()].at(-1) ?? { top: 0, bottom: 0, height: 0 } });
    }
  }
  const before = look();
  const places = all.filter((el) => el.scrollTop).map((el) => [el, el.scrollTop]);
  // A change that slides would begin where it was.
  const still = document.createElement('style');
  still.textContent = '*, ::before, ::after { transition: none !important }';
  root.append(still);
  let now;
  try {
    for (const { style, name, longer, weight } of changes) style.setProperty(name, longer, weight);
    now = look();
  } finally {
    for (const { style, name, value, weight } of changes) style.setProperty(name, value, weight);
    void root.offsetHeight; // the old sizes are back before anything may slide again
    still.remove();
    for (const [el, top] of places) if (el.scrollTop !== top) el.scrollTo({ top, behavior: 'instant' });
  }
  const hidden = items.flatMap(({ text, isControl, isLink }, i) => {
    const [was, is] = [before.seen[i], now.seen[i]];
    if (is.isLost && !was.isLost) return [{ text, isControl, by: is.by, isLost: true, isHigh: is.isHigh }];
    // A page that fitted the screen scrolls now, and what stood at its end is gone until somebody does. For a link in a footer, that is fine.
    return isControl && !isLink && is.isLow && !was.isLow && !before.pageScrolls ? [{ text, isControl, by: is.by }] : [];
  });
  return { uses: changes.length, unread, hidden };
}
