/**
 * Runs in the page, for `assertScrollbars`, in a browser that gives scrollbars room as Windows does. Looks at the page without them and then with them.
 * Resolves to how wide a bar is, how far the page moves sideways only because of them and what sticks out then, and the boxes with bars that nobody needs.
 */
export async function besideScrollbars() {
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const all = within(document);
  const root = document.documentElement;
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const nameOf = (el) => {
    const mark = el.id ? `#${el.id}` : el.classList.length ? `.${[...el.classList].slice(0, 2).join('.')}` : '';
    const says = words(el.ariaLabel) || words(el.innerText).slice(0, 40);
    return `<${el.localName}${mark}>${says ? ` "${says}"` : ''}`;
  };
  const isShown = (el) => el.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) && el.clientWidth > 20 && el.clientHeight > 10;
  const settled = () => new Promise((resolve) => { requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 100))); });
  const isClipped = (el) => {
    for (let at = el.parentElement ?? el.getRootNode().host; at && at !== root && at !== document.body; at = at.parentElement ?? at.getRootNode().host) if (getComputedStyle(at).overflowX !== 'visible') return true;
    return false;
  };
  const over = (el) => el.scrollWidth - el.clientWidth;

  const probe = document.createElement('div');
  probe.style.cssText = 'position: fixed; top: 0; left: 0; width: 100px; height: 100px; overflow: scroll; visibility: hidden';
  root.append(probe);
  const bar = probe.offsetWidth - probe.clientWidth;
  probe.remove();
  if (!bar) return { bar };

  const sheet = new CSSStyleSheet();
  sheet.replaceSync('* { scrollbar-width: none !important; scrollbar-gutter: auto !important; }');
  const roots = [document, ...all.filter((el) => el.shadowRoot).map((el) => el.shadowRoot)];
  for (const one of roots) one.adoptedStyleSheets = [...one.adoptedStyleSheets, sheet];
  await settled();
  const before = new Map(all.map((el) => [el, over(el)]));
  const sticksOut = (el) => el.getBoundingClientRect().right + scrollX > root.clientWidth + 1;
  const outBefore = new Set(all.filter(sticksOut));
  for (const one of roots) one.adoptedStyleSheets = one.adoptedStyleSheets.filter((other) => other !== sheet);
  await settled();

  const cannotMove = [root, document.body].some((el) => /hidden|clip/.test(getComputedStyle(el).overflowX));
  const aside = !cannotMove && before.get(root) <= 1 && over(root) > 1 ? over(root) : 0;
  // What holds something that sticks out is as wide as that, so the innermost says more only where its parent fits.
  const outside = aside ? all.filter((el) => !outBefore.has(el) && sticksOut(el) && isShown(el) && !isClipped(el) && !(el.parentElement && el.parentElement !== document.body && el.parentElement !== root && sticksOut(el.parentElement))).slice(0, 5).map(nameOf) : [];
  const clear = (color) => color === 'transparent' || /,\s*0\)$/.test(color);
  /** Many pages push the bar of a box behind an edge, or draw it in no color while there is nothing to scroll. */
  const isBarSeen = (el, style) => {
    if (/\s/.test(style.scrollbarColor) && clear(style.scrollbarColor.replace(/^.*\)\s+(?=\S)/, ''))) return false;
    const own = getComputedStyle(el, '::-webkit-scrollbar');
    if (own.width !== 'auto' && style.scrollbarColor === 'auto' && clear(own.backgroundColor) && clear(getComputedStyle(el, '::-webkit-scrollbar-track').backgroundColor)) return false;
    const { right, bottom } = el.getBoundingClientRect();
    for (let at = el.parentElement; at && at !== document.body; at = at.parentElement) {
      if (getComputedStyle(at).overflowX === 'visible') continue;
      const edge = at.getBoundingClientRect();
      if (right > edge.right + 2 || bottom > edge.bottom + 2) return false;
    }
    return right <= innerWidth + 2;
  };
  const boxes = [];
  for (const el of all) {
    if (el === root || el === document.body || !isShown(el) || el.matches('textarea, select, iframe')) continue;
    const style = getComputedStyle(el);
    const px = (...names) => names.reduce((sum, name) => sum + parseFloat(style[name]), 0);
    const upright = el.offsetWidth - el.clientWidth - px('borderLeftWidth', 'borderRightWidth') > 4;
    const level = el.offsetHeight - el.clientHeight - px('borderTopWidth', 'borderBottomWidth') > 4;
    if (!isBarSeen(el, style)) continue;
    if (upright && style.overflowY === 'scroll' && el.scrollHeight <= el.clientHeight) boxes.push({ name: nameOf(el), what: 'empty', way: 'overflow-y' });
    if (level && style.overflowX === 'scroll' && el.scrollWidth <= el.clientWidth) boxes.push({ name: nameOf(el), what: 'empty', way: 'overflow-x' });
    if (level && upright && before.get(el) <= 1 && over(el) > 1) boxes.push({ name: nameOf(el), what: 'aside', by: over(el) });
  }
  return { bar, aside, outside, boxes };
}
