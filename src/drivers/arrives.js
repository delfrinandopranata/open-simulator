/** All run in the page, for `assertArrives`, so each brings all that it needs. */

/** Scrolls down as far as what stands at this point stays within reach, as somebody who read the page to its end. Resolves to where it is then. */
export function readOn({ x, y }) {
  const inner = (root) => { const el = root.elementFromPoint(x, y); return el?.shadowRoot && el.shadowRoot.elementFromPoint(x, y) !== el ? inner(el.shadowRoot) ?? el : el; };
  const el = inner(document);
  const from = scrollY;
  const place = () => { const box = el.getBoundingClientRect(); return { x: box.left + Math.min(box.width / 2, 200), y: box.top + box.height / 2 }; };
  const isThere = () => {
    const at = place();
    if (at.y < 0 || at.y > innerHeight) return false;
    const top = (el.getRootNode() ?? document).elementFromPoint(at.x, at.y);
    return Boolean(top && (top === el || el.contains(top) || top.contains(el)));
  };
  if (!el) return { x, y, down: from };
  const most = document.documentElement.scrollHeight - innerHeight;
  for (const down of [most, from + el.getBoundingClientRect().top - 40, from + el.getBoundingClientRect().top - 160]) {
    if (down <= from) continue;
    scrollTo({ top: Math.min(down, most), behavior: 'instant' });
    if (isThere()) return { ...place(), down: scrollY };
  }
  scrollTo({ top: from, behavior: 'instant' });
  return { x, y, down: from };
}

/** Notes how the page is before a tap, and starts to listen for what screen readers would say. */
export function beforeArrival() {
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const state = { said: [], title: document.title };
  const regionOf = (node) => {
    for (let at = node; at; at = at.parentNode ?? at.host) if (at.nodeType === Node.ELEMENT_NODE && at.matches('[aria-live=polite], [aria-live=assertive], [role=status], [role=alert], [role=log], output')) return at;
    return undefined;
  };
  const listen = (root) => {
    new MutationObserver((changes) => {
      for (const { target, addedNodes } of changes) {
        const region = regionOf(target);
        if (region && words(region.textContent)) state.said.push(words(region.textContent));
        for (const el of addedNodes) if (el.shadowRoot) listen(el.shadowRoot);
      }
    }).observe(root, { subtree: true, childList: true, characterData: true });
  };
  listen(document);
  for (const el of document.querySelectorAll('*')) if (el.shadowRoot) listen(el.shadowRoot);
  addEventListener('click', () => { state.pressed = document.activeElement; }, { capture: true, once: true }); // before the page itself hears it
  globalThis.__arrival = state;
}

/** How the page is now. Without `isSame`, it is another one that the browser loaded, and reads from its start. */
export function arrivalNow() {
  const words = (text) => (text ?? '').replace(/[\s\u200B]+/g, ' ').trim();
  const shows = (el) => el.checkVisibility?.({ visibilityProperty: true }) && words(el.innerText);
  const state = globalThis.__arrival;
  const heading = [...document.querySelectorAll('h1, [role=heading][aria-level="1"]')].find(shows) ?? [...document.querySelectorAll('main h2, h2')].find(shows);
  const focus = document.activeElement;
  const isLost = !focus || focus === document.body || focus === document.documentElement;
  return {
    isSame: Boolean(state),
    title: words(document.title),
    heading: heading && words(heading.innerText),
    down: Math.round(scrollY),
    isAbove: heading ? heading.getBoundingClientRect().bottom < 0 : scrollY > innerHeight / 2,
    said: [...new Set(state?.said ?? [])],
    focus: isLost ? 'lost' : focus === state?.pressed ? 'stays' : 'moved',
  };
}
