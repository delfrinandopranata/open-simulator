/**
 * Runs in the page, for `assertScrolls`: marks what could catch a finger or the wheel, such as maps, frames and boxes of their own, and says
 * how large they are. Kept beside the page and not in it. `wide` and `high` are the shares of the screen from which on nobody gets past it.
 */
export function findTraps({ wide, high, most }) {
  const root = document.scrollingElement ?? document.documentElement;
  const all = [...document.querySelectorAll('body *')];
  const style = (el) => getComputedStyle(el);
  const scrolls = (el) => el.scrollHeight > el.clientHeight + 4 && /auto|scroll|overlay/.test(style(el).overflowY);
  const isLonger = root.scrollHeight > innerHeight + 100;
  const size = (el) => el.clientWidth * el.clientHeight;
  // Some apps leave the page as it is and scroll one large box in it.
  const box = isLonger ? undefined : all.filter((el) => scrolls(el) && el.scrollHeight > el.clientHeight + 100 && el.clientWidth > innerWidth / 2 && el.checkVisibility()).sort((a, b) => size(b) - size(a))[0];
  const page = box ?? root;
  const isLocked = isLonger && [root, document.body].some((el) => /hidden|clip/.test(style(el).overflowY)) && !/auto|scroll/.test(style(root).overflowY)
    && !document.querySelector('dialog[open], [role=dialog]:not([hidden]), [aria-modal=true]')?.checkVisibility();
  const path = (el) => `${el.localName}${el.id ? `#${el.id}` : el.classList[0] ? `.${el.classList[0]}` : ''}`;
  const catches = (el) => el.matches('iframe, embed, object, canvas, [class*=map i], [id*=map i]') || scrolls(el) || !/^(auto|manipulation|.*pan-y.*)$/.test(style(el).touchAction);
  const found = [];
  for (const el of all) {
    if (el === page || el.contains(page) || !page.contains(el) || found.some((other) => other.contains(el))) continue;
    const { width, height } = el.getBoundingClientRect();
    if (width < innerWidth * wide || height < innerHeight * high || style(el).position === 'fixed' || !catches(el) || !el.checkVisibility({ visibilityProperty: true })) continue;
    found.push(el);
  }
  window.__traps = { page, found: found.slice(0, most), start: page.scrollTop };
  return { isLonger: isLonger || Boolean(box), isLocked, more: Math.max(0, found.length - most), names: window.__traps.found.map((el) => ({ name: path(el), label: el.title || el.ariaLabel || '', isMap: /map|leaflet/i.test(`${el.className} ${el.id} ${el.title} ${el.src ?? ''}`) })) };
}

/** Runs in the page: brings one of them to the middle, with its own content at its end, and says where the finger can go. */
export function bringTrap(i) {
  const { page, found } = window.__traps;
  const el = found[i];
  if (!el.isConnected) return undefined;
  el.scrollIntoView({ block: 'center', behavior: 'instant' });
  const { left, top, width, height } = el.getBoundingClientRect();
  const rest = page.scrollHeight - page.clientHeight - page.scrollTop;
  const isDown = rest >= page.scrollTop;
  if (Math.max(rest, page.scrollTop) < innerHeight / 5) return undefined; // it fills the page, and next to nothing lies beyond it
  // A box that still has something to show may move first.
  if (el.scrollHeight > el.clientHeight) el.scrollTop = isDown ? el.scrollHeight : 0;
  const upper = Math.max(top, 0);
  const lower = Math.min(top + height, innerHeight);
  const at = { x: Math.round(left + width / 2), y: Math.round((upper + lower) / 2) };
  const hit = document.elementFromPoint(at.x, at.y);
  return { ...at, isDown, before: page.scrollTop, reach: Math.round(Math.min((lower - upper) * 0.4, 150)), isFree: Boolean(hit && (el.contains(hit) || hit.contains(el))) };
}

/** Runs in the page: where it stands now. */
export const standsNow = () => window.__traps.page.scrollTop;
/** Runs in the page: puts it back. */
export const leaveTraps = () => {
  const { page, start } = window.__traps;
  page.scrollTop = start;
  delete window.__traps;
};
