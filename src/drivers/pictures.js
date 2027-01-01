/** Both run in the page, for `assertPictures`, so each brings all that it needs. */

/** Goes down the page once and back, since many pictures load only when somebody comes near them. */
export async function passBy({ most, rest }) {
  const scroller = document.scrollingElement;
  const from = scroller.scrollTop;
  const wait = (time) => new Promise((resolve) => setTimeout(resolve, time));
  for (let i = 0; i < most; i++) {
    const before = scroller.scrollTop;
    scroller.scrollBy({ top: innerHeight * 0.8, behavior: 'instant' });
    await wait(rest);
    if (scroller.scrollTop <= before) break;
  }
  scroller.scrollTo({ top: from, behavior: 'instant' });
}

/**
 * The pictures that did not load, that are drawn in another shape than their own, or that are drawn larger than they are. `patience` is how long
 * they may take to load. What is enlarged up to `soft` times looks fine.
 */
export async function poorPictures({ patience, soft }) {
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const closest = (el, fits) => {
    for (let at = el; at; at = above(at)) if (fits(at)) return at;
    return undefined;
  };
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const shows = (el) => {
    const box = el.getBoundingClientRect();
    return box.width > 4 && box.height > 4 && box.right + scrollX > 0 && box.bottom + scrollY > 0 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  };
  const late = Symbol('late');
  const until = new Promise((resolve) => setTimeout(resolve, patience, late));
  const isDrawing = (address) => /^data:image\/svg|\.svgz?([?#]|$)/i.test(address);
  const fileOf = (address) => {
    if (/^(data|blob):/.test(address)) return address.slice(0, address.search(/[:;,]/));
    try {
      const { pathname, search } = new URL(address, document.baseURI);
      // A server that makes pictures smaller names the file behind the question mark.
      return decodeURIComponent((new URLSearchParams(search).get('url') ?? pathname).split('/').filter(Boolean).at(-1) ?? address);
    } catch {
      return address;
    }
  };
  /** What a file holds by itself, without what srcset says about it. Resolves to nothing if it does not load. */
  const files = new Map();
  const load = (address, like) => {
    if (!files.has(address)) {
      files.set(address, new Promise((resolve) => {
        const file = new Image();
        if (like?.crossOrigin) file.crossOrigin = like.crossOrigin;
        if (like?.referrerPolicy) file.referrerPolicy = like.referrerPolicy;
        file.onload = () => resolve({ width: file.naturalWidth, height: file.naturalHeight });
        file.onerror = () => resolve(undefined);
        file.src = address;
      }));
    }
    return Promise.race([files.get(address), until]);
  };
  const isBlurred = (el) => Boolean(closest(el, (at) => /blur\(/.test(getComputedStyle(at).filter)));
  const found = [];
  const say = (el, address, kind, why) => {
    const box = el.getBoundingClientRect();
    const mark = el.id ? `#${el.id}` : el.classList[0] ? `.${el.classList[0]}` : '';
    found.push({ el, kind, why, text: words(el.alt || el.ariaLabel), file: fileOf(address), tag: `<${el.localName}${mark}>`, at: { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) } });
  };
  const sized = (width, height) => `${Math.round(width)} x ${Math.round(height)}`;

  const all = within(document).filter(shows);
  const look = async (el) => {
    const isImage = el.localName === 'img' || (el.localName === 'input' && el.type === 'image');
    const style = getComputedStyle(el);
    if (isImage) {
      const address = el.currentSrc || el.src;
      if (!address) return;
      if (el.localName === 'img' && !el.complete) {
        if (el.loading === 'lazy') return; // nobody came near it, as at the end of a carousel
        if ((await Promise.race([new Promise((resolve) => ['load', 'error'].forEach((name) => el.addEventListener(name, resolve, { once: true }))), until])) === late) return void say(el, address, 'broken', `is not there after ${Math.round(patience / 1000)} s`);
        // The page can have put another picture in its place.
        return look(el);
      }
      const own = el.localName === 'img' && el.naturalWidth && !el.srcset && !el.closest('picture') ? { width: el.naturalWidth, height: el.naturalHeight } : await load(address, el);
      if (own === late || !shows(el) || (el.currentSrc || el.src) !== address) return;
      if (!own) return void say(el, address, 'broken', 'does not load, so people see an empty place or a broken picture');
      // A dot that is drawn wide is a line, and a drawing has no dots.
      if (isDrawing(address) || own.width <= 2 || own.height <= 2) return;
      const px = (name) => Number.parseFloat(style[name]) || 0;
      const width = el.clientWidth - px('paddingLeft') - px('paddingRight');
      const height = el.clientHeight - px('paddingTop') - px('paddingBottom');
      if (width < 2 || height < 2) return;
      const [across, down] = [width / own.width, height / own.height];
      const fit = style.objectFit;
      const bend = across / down;
      if (fit === 'fill' && (bend > 1.05 || bend < 1 / 1.05) && Math.min(Math.abs(width - own.width * down), Math.abs(height - own.height * across)) > 2) {
        say(el, address, 'bent', `is ${sized(own.width, own.height)} and drawn ${sized(width, height)}, so it looks ${bend > 1 ? 'flattened' : 'squeezed'}. Give it only one size, or object-fit: cover`);
        return;
      }
      const scale = fit === 'none' ? 1 : fit === 'cover' ? Math.max(across, down) : fit === 'scale-down' ? Math.min(across, down, 1) : Math.min(across, down);
      if (scale > soft && !/pixelated|crisp-edges/.test(style.imageRendering) && !isBlurred(el)) say(el, address, 'small', `has only ${sized(own.width, own.height)} dots and is drawn ${sized(own.width * scale, own.height * scale)}, so it looks blurry. Use a larger one`);
      return;
    }
    // Of several backgrounds one on the other, none is the picture.
    const layer = style.backgroundImage;
    const address = layer.startsWith('url("') && layer.indexOf('")') === layer.length - 2 ? layer.slice(5, -2) : '';
    if (!address || address.startsWith('data:') || address.startsWith('#')) return;
    const own = await load(address);
    if (own === late) return;
    if (!own) return void say(el, address, 'broken', 'is the background and does not load');
    if (isDrawing(address) || own.width <= 2 || own.height <= 2 || style.backgroundSize !== 'cover' || isBlurred(el)) return;
    const scale = Math.max(el.clientWidth / own.width, el.clientHeight / own.height);
    if (scale > soft && !/pixelated|crisp-edges/.test(style.imageRendering)) say(el, address, 'small', `has only ${sized(own.width, own.height)} dots and fills a background of ${sized(el.clientWidth, el.clientHeight)}, so it looks blurry. Use a larger one`);
  };
  await Promise.all(all.map(look));
  // In the order of the page, and not in the order in which they loaded.
  return found.sort((a, b) => all.indexOf(a.el) - all.indexOf(b.el)).map(({ el: _, ...one }) => one);
}
