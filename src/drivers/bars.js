/** Both run in the page, for `assertBars`, so each brings all that it needs. */

/** Scrolls what scrolls on this page to its `start`, its `middle`, its `end` or back to where it `was`, and tells how long it is. */
export function scrollPage({ to, was }) {
  const root = document.scrollingElement ?? document.documentElement;
  const all = [root, ...document.querySelectorAll('*')].filter((el, i) => (i === 0 || (el !== root && el.clientHeight > innerHeight / 2 && el.clientWidth > innerWidth / 2 && /auto|scroll/.test(getComputedStyle(el).overflowY))) && el.scrollHeight > el.clientHeight + 20);
  const places = all.map((el) => el.scrollTop);
  all.forEach((el, i) => el.scrollTo({ top: to === 'was' ? (was[i] ?? 0) : to === 'start' ? 0 : to === 'end' ? el.scrollHeight : (el.scrollHeight - el.clientHeight) / 2, behavior: 'instant' }));
  return { places, length: Math.max(0, ...all.map((el) => el.scrollHeight)) };
}

/**
 * The bars that stay at the top and at the bottom while the page scrolls, how much of the screen they leave free, and the texts and
 * buttons that lie behind them now. Dialogs and questions about cookies go away, so they are no bars.
 */
export function barsNow() {
  /** How far from the edge a bar can float, how much of the width it has, and how much of the height at most, since more is a layer over the page. */
  const FLOATS = 32;
  const WIDE = 0.5;
  const HIGH = 0.9;
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const hitAt = (x, y) => {
    let hit = document.elementFromPoint(x, y);
    for (let inner; (inner = hit?.shadowRoot?.elementFromPoint(x, y)) && inner !== hit; ) hit = inner;
    return hit;
  };
  const isIn = (el, box) => {
    for (let at = el; at; at = above(at)) if (at === box) return true;
    return false;
  };
  const isPainted = (el) => {
    const { backgroundColor, backgroundImage } = getComputedStyle(el);
    const alpha = backgroundColor === 'transparent' ? 0 : Number(/[,/] ?([\d.]+)\)$/.exec(backgroundColor.startsWith('rgb(') ? '' : backgroundColor)?.[1] ?? 1);
    return alpha > 0.5 || backgroundImage !== 'none';
  };
  const all = within(document.body ?? document);
  const found = all.filter((el) => {
    if (!/^(fixed|sticky)$/.test(getComputedStyle(el).position) || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    const box = el.getBoundingClientRect();
    if (box.width < innerWidth * WIDE || box.height < 16 || box.height > innerHeight * HIGH || box.bottom <= 0 || box.top >= innerHeight) return false;
    return !el.closest('dialog, [role=dialog], [role=alertdialog], [aria-modal=true]') && !/cookie/i.test(el.innerText ?? '') && [0.1, 0.3, 0.5, 0.7, 0.9].some((part) => isIn(hitAt(box.left + box.width * part, Math.min(innerHeight - 1, Math.max(0, box.top + box.height / 2))), el));
  }).filter((el, i, some) => !some.some((other) => other !== el && isIn(el, other)));
  const bars = [];
  let [top, bottom] = [0, innerHeight];
  // One bar can stand below another.
  for (const el of [...found].sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)) {
    const box = el.getBoundingClientRect();
    if (box.top > top + FLOATS || box.bottom > innerHeight - FLOATS / 2) continue;
    top = Math.max(top, box.bottom);
    bars.push({ el, side: 'top' });
  }
  for (const el of [...found].sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom)) {
    const box = el.getBoundingClientRect();
    if (box.bottom < bottom - FLOATS || bars.some((one) => one.el === el)) continue;
    bottom = Math.min(bottom, box.top);
    bars.push({ el, side: 'bottom' });
  }
  const nameOf = (el) => `${el.localName}${el.id ? `#${el.id}` : el.classList[0] ? `.${el.classList[0]}` : ''}`;
  const hidden = [];
  const check = (el, box, text, isControl) => {
    if (!text || box.width < 2 || box.height < 2) return;
    const middle = [box.left + box.width / 2, box.top + box.height / 2];
    if (middle[0] < 0 || middle[0] >= innerWidth || middle[1] < 0 || middle[1] >= innerHeight) return;
    const hit = hitAt(...middle);
    const bar = bars.find((one) => isIn(hit, one.el) && !isIn(el, one.el));
    if (!bar || isElsewhere(el)) return;
    let isSolid = false;
    for (let at = hit; at && !isSolid; at = at === bar.el ? undefined : above(at)) isSolid = isPainted(at);
    if (isSolid || isControl) hidden.push({ text, side: bar.side, bar: nameOf(bar.el), isControl });
  };
  const CONTROL = 'button, a[href], input:not([type=hidden]), select, textarea, [role=button]';
  /** What a small box of its own scrolls comes out there, and what is cut to nothing, such as a link to skip the menu, shows once it has the focus. */
  const isElsewhere = (el) => {
    for (let at = el; at && at !== document.body; at = above(at)) {
      const style = getComputedStyle(at);
      if ((style.clip !== 'auto' && style.position === 'absolute') || style.clipPath.startsWith('inset(')) return true;
      if (/auto|scroll/.test(style.overflowY) && at.scrollHeight > at.clientHeight + 2 && (at.clientHeight <= innerHeight / 2 || at.clientWidth <= innerWidth / 2)) return true;
    }
    return false;
  };
  for (const el of all) {
    if (found.some((one) => isIn(el, one)) || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || el.closest('[aria-hidden=true], [inert], dialog, [role=dialog]')) continue;
    if (el.matches(CONTROL)) check(el, el.getBoundingClientRect(), words(el.ariaLabel || el.labels?.[0]?.innerText || el.innerText || el.placeholder || el.value || el.title), true);
    else if (!el.closest(CONTROL)) for (const node of el.childNodes) {
      if (node.nodeType !== 3 || !node.data.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      // The last line of a text is the one at the end of the page.
      for (const line of [...range.getClientRects()].slice(-3)) check(el, line, words(node.data), false);
    }
  }
  const unique = hidden.filter(({ text }, i) => hidden.findIndex((one) => one.text === text) === i);
  return { hidden: unique, free: Math.max(0, bottom - top) / innerHeight, height: innerHeight, bars: bars.map(({ el, side }) => ({ name: nameOf(el), side, height: Math.round(el.getBoundingClientRect().height) })) };
}
