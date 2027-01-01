/** Both run in the page, for `assertJumps`, so each brings all that it needs. */

/** The links of the page that lead to a part of it, each part once. */
export function jumpLinks() {
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const isHere = (el) => el.hash.length > 1 && !/^#[/!]/.test(el.hash) && el.href.split('#')[0] === location.href.split('#')[0];
  // Those open something, and do not lead to it.
  const opens = (el) => el.matches('[role]:not([role=link], [role^=doc-]), [aria-expanded], [aria-controls], [aria-haspopup], [data-toggle], [data-bs-toggle], [target=_blank], [download]');
  const partOf = (el) => {
    const id = decodeURIComponent(el.hash.slice(1));
    return document.getElementById(id) ?? document.getElementsByName(id)[0];
  };
  const all = [...document.querySelectorAll('a[href*="#"]')].filter((el) => {
    try {
      return isHere(el) && !opens(el) && el.checkVisibility({ visibilityProperty: true }) && partOf(el)?.checkVisibility({ visibilityProperty: true });
    } catch {
      return false; // a % in the address that stands for nothing
    }
  });
  // A sign beside a heading leads to the heading that it stands in. People take its address and do not go there.
  const isOwn = (el) => partOf(el).contains(el);
  all.sort((a, b) => isOwn(a) - isOwn(b));
  const named = (text) => (/[\p{L}\p{N}]/u.test(text ?? '') ? words(text) : '');
  const first = all.filter((el, i) => all.findIndex((other) => other.hash === el.hash) === i);
  return first.map((el) => ({ el, part: partOf(el), hash: el.hash, isOwn: isOwn(el), name: named(el.innerText) || named(el.ariaLabel) || named(el.title) || el.hash }));
}

/** Waits until the page has drawn where it stands and did not scroll for `ms`. */
export async function scrollSettled(ms) {
  let last = scrollY;
  let since = performance.now();
  for (const until = since + 1_000; performance.now() < until; ) {
    await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
    if (scrollY !== last) [last, since] = [scrollY, performance.now()];
    else if (performance.now() - since >= ms) return;
  }
}

/** Where the part is that this address or link leads to, and what lies on it. `go` brings the link to the screen first and puts the keyboard on it. */
export function jumpNow(links, { i, go, hash }) {
  const link = links?.[i];
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const id = decodeURIComponent((hash ?? link.hash).slice(1));
  // Some draw the page anew on the way.
  const part = link?.part.isConnected ? link.part : (document.getElementById(id) ?? document.getElementsByName(id)[0]);
  const look = { top: Math.round(scrollY), hash: location.hash };
  if (go) {
    document.activeElement?.blur();
    scrollTo({ top: 0, behavior: 'instant' });
    link.el.scrollIntoView({ block: 'center', behavior: 'instant' });
    const box = link.el.getClientRects()[0] ?? link.el.getBoundingClientRect();
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    const hit = document.elementFromPoint(x, y);
    // One for the keyboard alone, such as "Skip to content", shows only once it has the focus.
    const canTap = hit && box.width > 4 && (link.el.contains(hit) || hit.contains(link.el)) && hit !== document.body && hit !== document.documentElement;
    if (!canTap) link.el.focus({ preventScroll: true });
    return { ...look, at: canTap ? { x, y } : undefined };
  }
  if (!part) return look;
  // Its first words, or those right after it where it is an empty mark.
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  walker.currentNode = part;
  let holder, line;
  for (let node; !line && (node = walker.nextNode()); ) {
    if (!node.data.trim() || !node.parentElement.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || node.parentElement.closest('script, style, noscript')) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    line = [...range.getClientRects()].find(({ width, height }) => width > 4 && height > 4);
    holder = node.parentElement;
  }
  if (!line) return look;
  const middle = line.top + line.height / 2;
  const isIn = middle >= 0 && middle <= innerHeight;
  const active = document.activeElement;
  const isOn = link?.isOwn || !active || active === document.body || active === part || part.contains(active) || Boolean(part.compareDocumentPosition(active) & Node.DOCUMENT_POSITION_FOLLOWING);
  let over;
  const hit = isIn && document.elementFromPoint(Math.min(Math.max(line.left + Math.min(line.width, 40) / 2, 1), innerWidth - 1), middle);
  if (hit && !holder.contains(hit) && !hit.contains(holder)) {
    for (let up = hit; up && up !== document.body && !over; up = up.parentElement) if (/fixed|sticky/.test(getComputedStyle(up).position) && !up.contains(holder)) over = up;
  }
  const box = over?.getBoundingClientRect();
  return {
    ...look,
    place: Math.round(line.top),
    isIn,
    over: over && { name: words(over.innerText).slice(0, 40), isBar: box.top <= 5 && box.height < innerHeight / 2, bottom: Math.ceil(box.bottom) },
    focus: isOn ? undefined : words(active.innerText || active.ariaLabel || active.value || active.localName),
  };
}
