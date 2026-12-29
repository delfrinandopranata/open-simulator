/**
 * Runs in the page: what moves by itself while nobody touches it. It looks at where everything is for `time` milliseconds.
 * What moves only once, such as a part that makes room for a picture, is not meant.
 */
export async function restless(time) {
  const LOOKS_EVERY = 250;
  /** How far something has to go between two looks, in pixels, and for how long it goes on at least, in milliseconds. */
  const MOVES = 4;
  const LASTS = 2_000;
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const describe = (el) => ({
    name: `${el.localName}${el.id ? `#${el.id}` : el.classList[0] ? `.${el.classList[0]}` : ''}`,
    text: words(el.ariaLabel || el.alt || el.innerText),
  });
  const shows = (el) => {
    const style = getComputedStyle(el);
    return style.visibility === 'visible' && style.opacity !== '0';
  };

  const all = [];
  const collect = (from) => {
    for (const el of from.querySelectorAll('*')) {
      if (el.parentElement?.closest('svg') || el.closest('script, style, noscript, template, head')) continue;
      all.push(el);
      if (el.shadowRoot) collect(el.shadowRoot);
    }
  };
  if (document.body) collect(document.body);

  const known = new Map();
  const start = performance.now();
  const videos = new Map([...all].filter((el) => el.localName === 'video').map((el) => [el, el.currentTime]));
  for (;;) {
    const now = performance.now() - start;
    for (const el of all) {
      const box = el.getBoundingClientRect();
      const isSeen = box.width > MOVES && box.height > MOVES && box.right > 0 && box.bottom > 0 && box.left < innerWidth && box.top < innerHeight;
      const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
      const last = known.get(el);
      if (!last) {
        known.set(el, { x, y, isSeen });
        continue;
      }
      if (Math.hypot(x - last.x, y - last.y) > MOVES) {
        // On its way out of sight or into it, it is seen as well.
        if ((isSeen || last.isSeen) && shows(el)) {
          last.first ??= now;
          last.latest = now;
        }
        Object.assign(last, { x, y });
      }
      last.isSeen = isSeen;
    }
    if (now >= time) break;
    await new Promise((resolve) => setTimeout(resolve, LOOKS_EVERY));
  }

  const moves = (el) => {
    const { first, latest } = known.get(el) ?? {};
    return latest - first >= LASTS;
  };
  // What moves takes along everything in it, and the slides of a carousel move as one.
  const moving = all.filter((el) => moves(el) && !moves(above(el)));
  const groups = new Map();
  for (const el of moving) groups.set(above(el), [...(groups.get(above(el)) ?? []), el]);
  const parts = [...groups].map(([holder, list]) => (list.length > 1 && holder && holder !== document.body ? describe(holder) : describe(list[0])));

  const playing = [...videos].filter(([el, from]) => {
    const box = el.getBoundingClientRect();
    return !el.paused && !el.controls && el.currentTime !== from && box.width > MOVES && box.height > MOVES && box.bottom > 0 && box.top < innerHeight && shows(el);
  });
  return { moving: parts, playing: playing.map(([el]) => describe(el)) };
}
