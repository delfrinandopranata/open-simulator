/**
 * Runs in the page: what does not fit on the screen. `screenWidth` is what the device has, and `isPhone` whether it
 * shows a page without a viewport line as a small copy of the desktop page.
 *
 * What can be scrolled inside a box of its own fits, and so do words that end in "..." on purpose.
 */
export function misfits({ screenWidth, isPhone }) {
  const CONTROLS = 'button, input:not([type=hidden]), select, textarea, [role=button]';
  const HOLDS_ONE_TEXT = 'button, a, label, th, td, h1, h2, h3, h4, h5, h6, [role=button], [role=tab]';
  const SLACK = 2; // pixels that letters such as an italic f may stick out

  const root = document.documentElement;
  const width = root.clientWidth;
  const isRoot = (el) => el === root || el === document.body;
  const styles = new Map();
  const styleOf = (el) => styles.get(el) ?? styles.set(el, getComputedStyle(el)).get(el);
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const words = (text) => text.replace(/\s+/g, ' ').trim();
  const isInline = (el) => ['inline', 'contents'].includes(styleOf(el).display);
  const blockOf = (el) => {
    let box = el;
    while (isInline(box) && above(box)) box = above(box);
    return box;
  };
  /** Whether elements with `position: absolute`, or also `fixed`, stay inside this box. */
  const holdsPlaced = (el, isFixed) => {
    const style = styleOf(el);
    return (!isFixed && style.position !== 'static') || style.transform !== 'none' || style.filter !== 'none' || /paint|layout|strict|content/.test(style.contain);
  };
  /** The box that cuts off or scrolls sideways what sticks out of it, if it is not the page itself. */
  const clipperOf = (el, isText) => {
    let position = isText ? 'static' : styleOf(el).position;
    for (let box = isText ? el : above(el); box && !isRoot(box); box = above(box)) {
      if (['absolute', 'fixed'].includes(position)) {
        if (!holdsPlaced(box, position === 'fixed')) continue;
        position = 'static';
      }
      const style = styleOf(box);
      if (!isInline(box) && (style.overflowX !== 'visible' || /paint|strict|content/.test(style.contain))) return { box };
      if (['absolute', 'fixed'].includes(style.position)) position = style.position;
    }
    return { isFixed: position === 'fixed' };
  };

  const all = [];
  const collect = (from) => {
    for (const el of from.querySelectorAll('*')) {
      if (el.parentElement?.closest('svg') || el.closest('script, style, noscript, template, head')) continue;
      all.push(el);
      if (el.shadowRoot) collect(el.shadowRoot);
    }
  };
  collect(document);

  const textsOf = (el) =>
    [...el.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE && /[\p{L}\p{N}]/u.test(node.data)).map((node) => {
      const range = document.createRange();
      range.selectNodeContents(node);
      return { text: words(node.data), lines: [...range.getClientRects()].filter((line) => line.width > SLACK && line.height > SLACK) };
    });
  const nameOf = (el) => {
    const kind = typeof el.className === 'string' && el.className.trim().split(/\s+/)[0];
    return `${el.localName}${el.id ? `#${el.id}` : kind ? `.${kind}` : ''}`;
  };
  const labelOf = (el) => words(el.getAttribute('aria-label') || el.getAttribute('alt') || el.innerText || el.getAttribute('placeholder') || '');

  const found = [];
  const meta = document.querySelector('meta[name="viewport" i]');
  if (isPhone && (width > screenWidth * 1.05 || !meta)) found.push({ kind: 'small', width, hasLine: Boolean(meta) });

  // The page scrolls with the style of `html`, or with that of `body` if `html` has none.
  const flow = styleOf(root).overflowX === 'visible' && document.body ? styleOf(document.body).overflowX : styleOf(root).overflowX;
  const scrolls = !['hidden', 'clip'].includes(flow);
  const isMirrored = styleOf(root).direction === 'rtl';
  const full = Math.max(root.scrollWidth, document.scrollingElement?.scrollWidth ?? 0);
  const isWide = scrolls && full > width + 1;
  /** How far a box sticks out on the side to which the page scrolls. */
  const out = (box) => (isMirrored ? -(box.left + scrollX) : box.right + scrollX - width);

  if (isWide) {
    const before = found.length;
    for (const el of all) {
      if (isRoot(el)) continue;
      const box = el.getBoundingClientRect();
      const isOut = box.width > 0 && out(box) > 1;
      const add = (rect, text) => found.push({ kind: 'wide', name: nameOf(el), text, width: rect.width, by: out(rect), at: { x: rect.left, y: rect.top } });
      if (isOut) {
        // What is inside a wide box is not what makes the page wide.
        const outer = above(el);
        if (outer && !isRoot(outer) && out(outer.getBoundingClientRect()) > 1) continue;
        const { box: clipper, isFixed } = clipperOf(el);
        if (!clipper && !isFixed) add(box, labelOf(el));
        continue;
      }
      for (const { text, lines } of textsOf(el)) {
        const line = lines.find((rect) => out(rect) > 1);
        const { box: clipper, isFixed } = line ? clipperOf(el, true) : {};
        if (line && !clipper && !isFixed) add(line, text);
      }
    }
    if (found.length === before) found.push({ kind: 'wide', width: full, by: full - width });
  }

  const shows = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true });
  /** On which side the edges cut a part off, and how much. What lies outside as a whole waits there on purpose. */
  const cutBy = (rect, left, right) => {
    if (rect.right <= left + 1 || rect.left >= right - 1) return undefined;
    const [before, after] = [left - rect.left, rect.right - right];
    if (Math.max(before, after) <= SLACK) return undefined;
    return { side: after >= before ? 'right' : 'left', by: Math.max(before, after) };
  };
  /** The same for the edges of the page. What the page can scroll to is not cut off. */
  const cutByPage = (rect, isFixed) => {
    const box = isFixed ? rect : { left: rect.left + scrollX, right: rect.right + scrollX };
    if (!isFixed && rect.bottom + scrollY <= 0) return undefined;
    const isOpen = isWide && !isFixed;
    return cutBy(box, isOpen && isMirrored ? -Infinity : 0, isOpen && !isMirrored ? Infinity : width);
  };

  /** Words for screen readers, which a style cuts away as a whole. */
  const isCutAway = (el) => {
    for (let box = el; box && !isRoot(box); box = above(box)) {
      const style = styleOf(box);
      if ((['absolute', 'fixed'].includes(style.position) && /^rect\(/.test(style.clip)) || /^inset\((50|100)%/.test(style.clipPath)) return true;
    }
    return false;
  };

  const reported = new Set();
  const isReported = (el) => {
    for (let box = el; box; box = above(box)) if (reported.has(box)) return true;
    return false;
  };
  for (const el of all) {
    if (el.matches(CONTROLS) && shows(el)) {
      const rect = el.getBoundingClientRect();
      const { box, isFixed } = clipperOf(el);
      const cut = !box && rect.width > SLACK && rect.height > SLACK && cutByPage(rect, isFixed);
      if (cut) {
        reported.add(el);
        found.push({ kind: 'cut', name: nameOf(el), text: labelOf(el), width: rect.width, ...cut, at: { x: rect.left, y: rect.top } });
      }
    }
    if (el.matches('select, textarea') || el.closest('select, svg') || isReported(el)) continue;
    for (const { text, lines } of textsOf(el)) {
      if (!lines.length || !shows(el) || isCutAway(el)) continue;
      const { box, isFixed } = clipperOf(el, true);
      let cut;
      let line;
      if (!box) line = lines.find((rect) => (cut = cutByPage(rect, isFixed)));
      else {
        const style = styleOf(box);
        // Only the box that belongs to the words: in one around it, they may be a slide that waits for its turn.
        const isOwn = box === blockOf(el) || box.matches(HOLDS_ONE_TEXT) || words(box.textContent) === text;
        if (!isOwn || ['auto', 'scroll'].includes(style.overflowX) || style.textOverflow !== 'clip') continue;
        const edge = box.getBoundingClientRect();
        const left = edge.left + box.clientLeft;
        const right = left + box.clientWidth;
        if (box.clientWidth <= SLACK || box.clientHeight <= SLACK) continue; // words for screen readers
        line = lines.find((rect) => {
          const middle = (rect.top + rect.bottom) / 2;
          return middle > edge.top && middle < edge.bottom && (cut = cutBy(rect, left, right));
        });
      }
      if (line) found.push({ kind: 'cut', name: nameOf(el), text, width: line.width, ...cut, at: { x: line.left, y: line.top } });
    }
  }
  return found;
}
