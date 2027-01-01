/** Both run in the page, for `assertHover`, so each brings all that it needs. The rules are those of WCAG 2.2: 1.4.13 and 2.1.1. */

/** Before the pointer comes: the texts that show already, and what stands at this place. */
export function beforeHover([x, y]) {
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  let hit = document.elementFromPoint(x, y);
  for (let inner; (inner = hit?.shadowRoot?.elementFromPoint(x, y)) && inner !== hit; ) hit = inner;
  const shows = (el) => {
    const box = el.getBoundingClientRect();
    return box.width > 1 && box.height > 1 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  };
  let title = '';
  for (let at = hit; at && !title; at = above(at)) title = at.title?.trim() ?? '';
  const takesFocus = (el) => el.tabIndex >= 0 && !el.matches(':disabled, a:not([href], [tabindex])');
  let stop = hit;
  while (stop && !takesFocus(stop)) stop = above(stop);
  // The pointer can stand on the row around a button that is what the tooltip is about.
  if (!stop || stop === document.body || stop === document.documentElement) stop = [...(hit?.querySelectorAll('*') ?? [])].find(takesFocus);
  const old = new Set(within(document).filter(shows));
  return { hit, title, stop, old };
}

/** The texts that the pointer or the focus brought up, as one box for each, the one next to what was pointed at first. `covers` tells that it lies over other words. */
export function hoverNow({ hit, old }) {
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const ownText = (el) => words([...el.childNodes].filter((node) => node.nodeType === 3).map((node) => node.data).join(' '));
  const shows = (el) => {
    const box = el.getBoundingClientRect();
    return box.width > 1 && box.height > 1 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  };
  const all = within(document);
  const groups = new Map();
  for (const el of all) {
    if (old.has(el) || !ownText(el) || !shows(el) || el.matches('script, style, noscript, title, option')) continue;
    let root = el;
    for (let up = above(el); up && !old.has(up) && up !== document.body && up !== document.documentElement; up = above(up)) root = up;
    groups.set(root, [...(groups.get(root) ?? []), el]);
  }
  const from = hit?.getBoundingClientRect() ?? { left: 0, right: 0, top: 0, bottom: 0 };
  const boxOf = (els) => {
    const boxes = els.map((el) => el.getBoundingClientRect());
    return { left: Math.min(...boxes.map((b) => b.left)), top: Math.min(...boxes.map((b) => b.top)), right: Math.max(...boxes.map((b) => b.right)), bottom: Math.max(...boxes.map((b) => b.bottom)) };
  };
  const far = (b) => Math.hypot(Math.max(b.left - from.right, from.left - b.right, 0), Math.max(b.top - from.bottom, from.top - b.bottom, 0));
  const meets = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  return [...groups].map(([root, parts]) => {
    const box = boxOf(parts);
    return {
      text: words(parts.map(ownText).join(' ')),
      box,
      far: far(box),
      covers: all.some((el) => old.has(el) && ownText(el) && el !== hit && !el.contains(hit) && !hit?.contains(el) && shows(el) && meets(el.getBoundingClientRect(), root.getBoundingClientRect())),
      beyond: [box.left < -1 && 'left', box.right > innerWidth + 1 && 'right', box.top < -1 && 'upper', box.bottom > innerHeight + 1 && 'lower'].filter(Boolean),
    };
  }).sort((a, b) => a.far - b.far);
}
