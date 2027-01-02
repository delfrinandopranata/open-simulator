/** What a phone without a home button takes off the page, in points, as on an iPhone 15: the camera above, the bar for the thumb below, and the camera at a side once it is turned. */
export const UPRIGHT = { top: 59, bottom: 34 };
export const SIDEWAYS = { left: 59, right: 59, bottom: 21 };

/** Runs in the page, for `assertNotch`: whether it asks for the whole screen, and whether it also draws under the clock once it stands on the home screen. */
export function wholeScreen() {
  const metas = [...document.querySelectorAll('meta[name=viewport]')];
  const isTranslucent = document.querySelector('meta[name=apple-mobile-web-app-status-bar-style]')?.content === 'black-translucent';
  return { isWhole: /viewport-fit\s*=\s*cover/i.test(metas.at(-1)?.content ?? ''), isTranslucent };
}

/** Runs in the page: the texts and controls in the `insets` that no scrolling brings out of there, with how many points of each lie in them. */
export function underNotch({ insets, sides }) {
  /** A camera and a bar are a little smaller than what is kept free for them. */
  const SLACK = 12;
  const CONTROL = 'button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=tab], [role=switch]';
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const moves = (el, way) => {
    for (let at = above(el); at && at !== document.body && at !== document.documentElement; at = above(at)) {
      const style = getComputedStyle(at);
      if (way === 'x' ? /auto|scroll/.test(style.overflowX) && at.scrollWidth > at.clientWidth + 1 : /auto|scroll/.test(style.overflowY) && at.scrollHeight > at.clientHeight + 1) return true;
    }
    return false;
  };
  const found = [];
  for (const el of within(document.body ?? document)) {
    const own = [...el.childNodes].filter((node) => node.nodeType === 3 && words(node.data));
    const control = el.closest(CONTROL);
    const isBare = el === control && !words(el.innerText);
    if ((!own.length && !isBare) || el.matches('script, style, option, noscript') || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const boxes = isBare ? [el.getBoundingClientRect()] : own.flatMap((node) => {
      const range = document.createRange();
      range.selectNodeContents(node);
      return [...range.getClientRects()];
    });
    const text = words(el.innerText) || words(el.ariaLabel || el.labels?.[0]?.innerText || el.placeholder || el.title) || `<${el.localName}>`;
    for (const { left, right, top, bottom, width, height } of boxes) {
      // What only screen readers say, and what waits beyond the edge.
      if (width <= 2 || height <= 2 || left < -1 || right > innerWidth + 1) continue;
      const part = { left: insets.left - left, right: right - (innerWidth - insets.right), top: insets.top - top, bottom: bottom - (innerHeight - insets.bottom) };
      const isIn = {
        left: part.left > SLACK,
        right: part.right > SLACK,
        top: top > -1 && top + height / 2 < insets.top,
        bottom: bottom < innerHeight + 1 && top + height / 2 > innerHeight - insets.bottom,
      };
      for (const side of sides) {
        if (!isIn[side] || moves(el, /left|right/.test(side) ? 'x' : 'y')) continue;
        if (!found.some((one) => one.side === side && one.text === text)) found.push({ side, text: text.slice(0, 80), by: Math.round(part[side]), isControl: Boolean(control) });
      }
    }
  }
  return found;
}
