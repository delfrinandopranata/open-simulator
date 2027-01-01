/** For `assertHighContrast`. What takes `things` or nothing runs in the page, so it brings all that it needs. */

/** The pictures without words, drawn controls, fields and bars in the page, for the functions below. */
export function partsHere() {
  const FIELDS = 'input:is([type=text], [type=search], [type=email], [type=tel], [type=url], [type=password], [type=number], [type=date], :not([type])), textarea, select';
  const CONTROLS = `a[href], button, summary, input:is([type=checkbox], [type=radio], [type=range]), ${'button,link,checkbox,radio,switch,tab,slider'.replace(/[^,]+/g, '[role=$&]')}`;
  const BARS = '[role=progressbar], [role=meter]';
  const PICTURES = 'img[alt]:not([alt=""]), svg[aria-label], svg:has(> title), [role=img]';
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const shows = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true });
  const isTiny = (el) => {
    const { width, height } = el.getBoundingClientRect();
    return width <= 2 || height <= 2;
  };
  const labelled = (el) => (el.getAttribute('aria-labelledby') ?? '').split(/\s+/).map((id) => id && el.getRootNode().getElementById?.(id)?.textContent).filter(Boolean).join(' ');
  const nameOf = (el) => [labelled(el), el.ariaLabel, el.labels?.[0]?.innerText, el.closest('label')?.innerText, el.matches('input, select, textarea') ? el.placeholder : el.innerText, el.alt, el.querySelector(':scope > title')?.textContent, el.querySelector('img[alt]')?.alt, el.querySelector('svg title')?.textContent, el.title].map(words).find(Boolean) ?? '';
  const tagOf = (el) => `${el.localName}${el.id ? `#${el.id}` : typeof el.className === 'string' && el.classList[0] ? `.${el.classList[0]}` : ''}`;
  const isOff = (el) => el.matches(':disabled') || el.closest('[aria-disabled=true], [inert], [aria-hidden=true]') !== null;

  const all = within(document);
  const things = [];
  const add = (el, kind, drawn = el) => things.push({ el, kind, drawn, name: nameOf(el), tag: tagOf(drawn) });
  for (const el of all) {
    if (isOff(el)) continue;
    if (el.matches(FIELDS)) {
      if (shows(el) && !isTiny(el)) add(el, 'field');
    } else if (el.matches(CONTROLS)) {
      if (el.parentElement?.closest('a[href], button')) continue;
      if (shows(el) && !isTiny(el)) {
        add(el, 'control');
        continue;
      }
      // Many pages hide the real box or switch, and draw one beside it.
      if (!el.matches('input')) continue;
      const box = el.closest('label') ?? el.parentElement;
      const drawn = box && [...box.querySelectorAll('*')].find((one) => one !== el && !words(one.textContent) && shows(one) && !isTiny(one) && one.getBoundingClientRect().width <= 120);
      if (drawn) add(el, 'control', drawn);
    } else if (el.matches(BARS)) {
      if (shows(el) && !isTiny(el)) add(el, 'bar');
    } else if (el.matches(PICTURES) && !el.parentElement?.closest('a[href], button, svg') && shows(el) && !isTiny(el)) add(el, 'picture');
  }

  // Which of them say that they are on or chosen, and another one of the same kind that says the opposite.
  const stateOf = (el) => {
    if (el.matches('input[type=checkbox], input[type=radio]')) return el.checked;
    for (const name of ['aria-checked', 'aria-pressed', 'aria-selected']) if (el.hasAttribute(name)) return el.getAttribute(name) === 'true';
    return el.hasAttribute('aria-current') && el.getAttribute('aria-current') !== 'false' ? true : undefined;
  };
  const isLike = (one, other) => one !== other && other.kind === 'control' && other.el.localName === one.el.localName && other.el.role === one.el.role && other.el.type === one.el.type;
  /** A button that is drawn with more parts when it is chosen, such as a tick, tells it by those. */
  const shape = (el) => [...el.querySelectorAll('*')].map((part) => part.localName).join(' ');
  for (const thing of things) {
    const { el, kind, drawn } = thing;
    if (kind !== 'control' || !stateOf(el)) continue;
    const isOff = (other) => isLike(thing, other) && !stateOf(other.el);
    // A box or a switch without words can be laid over one that is off.
    if (!words(drawn.innerText)) {
      const { width, height } = drawn.getBoundingClientRect();
      const sizeOf = (other) => other.drawn.getBoundingClientRect();
      thing.off = things.findIndex((other) => isOff(other) && !words(other.drawn.innerText) && Math.abs(sizeOf(other).width - width) < 1 && Math.abs(sizeOf(other).height - height) < 1);
      if (thing.off >= 0) continue;
      delete thing.off;
    }
    for (let box = el.parentElement, i = 0; box && i < 4 && !thing.twin; box = box.parentElement, i++) {
      const twin = things.find((other) => isOff(other) && box.contains(other.el))?.el;
      if (!twin) continue;
      if (shape(twin) === shape(el)) [thing.twin, thing.group] = [twin, box];
      break;
    }
  }
  return things;
}

/** Where they are on the screen, and nothing for those that something covers or that lie outside of it. */
export function placesOf(things) {
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const isClear = (color) => /^transparent$|^rgba\(.*, 0\)$|\/ 0%?\)$/.test(color);
  const hitAt = (x, y) => {
    let hit = document.elementFromPoint(x, y);
    for (let inner; (inner = hit?.shadowRoot?.elementFromPoint(x, y)) && inner !== hit; ) hit = inner;
    return hit;
  };
  return things.map(({ el, drawn, kind, twin, off }) => {
    if (!drawn.isConnected) return undefined;
    const { left, top, width, height } = drawn.getBoundingClientRect();
    if (left < 0 || top < 0 || left + width > innerWidth || top + height > innerHeight || width < 3 || height < 3) return undefined;
    const hit = hitAt(left + width / 2, top + height / 2);
    const label = el.closest('label') ?? el.labels?.[0];
    let isSeen = false;
    for (let at = hit; at && !isSeen; at = above(at)) isSeen = at === drawn || at === el || (drawn !== el && at === label);
    // What lets the pointer through, such as a picture under the field of a card, is beside the one that takes it.
    if (!isSeen && !(hit && getComputedStyle(drawn).pointerEvents === 'none' && hit.contains(drawn))) return undefined;
    const style = getComputedStyle(drawn);
    const [t, r, b, l] = ['Top', 'Right', 'Bottom', 'Left'].map((side) => Number.parseFloat(style[`border${side}Width`]) || 0);
    /** A frame around the field that belongs to a box around it. */
    let isFramed = false;
    for (let at = above(drawn), i = 0; at && i < 4 && kind === 'field'; at = above(at), i++) {
      const box = at.getBoundingClientRect();
      if (box.height > height + 60 || box.width > width + 160) break;
      for (const part of [at, ...at.querySelectorAll('fieldset')]) {
        const look = getComputedStyle(part);
        if (part !== drawn && ['Top', 'Right', 'Bottom', 'Left'].some((side) => Number.parseFloat(look[`border${side}Width`]) && look[`border${side}Style`] !== 'none' && !isClear(look[`border${side}Color`]))) isFramed = true;
      }
    }
    return {
      box: { x: left, y: top, width, height },
      inner: { x: left + l + 1, y: top + t + 1, width: width - l - r - 2, height: height - t - b - 2 },
      hasWords: Boolean((drawn.innerText ?? '').trim()),
      isFramed,
      flips: Boolean(twin),
      off,
    };
  });
}

/** What draws a thing that is gone, for the advice. */
export function drawnBy(things, index) {
  const { drawn } = things[index];
  // The tick of a real box lies beside it.
  const beside = drawn.localName === 'input' ? [...drawn.parentElement.querySelectorAll('svg')] : [];
  const parts = [drawn, ...drawn.querySelectorAll('*'), ...beside].slice(0, 40);
  const tagOf = (el) => `${el.localName}${el.id ? `#${el.id}` : typeof el.className === 'string' && el.classList[0] ? `.${el.classList[0]}` : ''}`;
  for (const el of parts) {
    for (const part of [undefined, '::before', '::after']) {
      const style = getComputedStyle(el, part);
      if (part && style.content === 'none') continue;
      if (style.maskImage && style.maskImage !== 'none') return { by: 'mask', part: `${tagOf(el)}${part ?? ''}` };
    }
  }
  const svg = parts.find((el) => el.localName === 'svg');
  if (svg) return { by: 'svg', part: tagOf(svg) };
  const picture = parts.find((el) => el.localName === 'img' || getComputedStyle(el).backgroundImage.includes('url('));
  if (picture) return { by: 'img', part: tagOf(picture) };
  return { by: 'background', part: tagOf(drawn) };
}

/** Shows each that is chosen as if it was not, only by its looks: no script of the page hears of it. With `back`, all is as it was. */
export function flipAll(things, back) {
  if (back) {
    for (const undo of (things.undo ?? []).reverse()) undo();
    things.undo = [];
    return;
  }
  const undo = (things.undo = []);
  const set = (el, name, value) => {
    const was = el.getAttribute(name);
    if (was === value) return;
    undo.push(() => (was === null ? el.removeAttribute(name) : el.setAttribute(name, was)));
    if (value === null) el.removeAttribute(name);
    else el.setAttribute(name, value);
  };
  /** Gives one the looks of the other, part by part. */
  const copy = (one, other) => {
    for (const name of new Set([...one.getAttributeNames(), ...other.getAttributeNames()])) if (name === 'class' || name === 'style' || /^(data-|aria-(checked|pressed|selected|current)$)/.test(name)) set(one, name, other.getAttribute(name));
    [...one.children].forEach((child, i) => copy(child, other.children[i]));
  };
  for (const { el, twin, group } of things) {
    if (!twin || !el.isConnected || !twin.isConnected) continue;
    const box = el.getBoundingClientRect();
    if (el.parentElement?.localName === 'li' && twin.parentElement?.localName === 'li') set(el.parentElement, 'class', twin.parentElement.getAttribute('class'));
    copy(el, twin);
    // A line under the one that is chosen, which lies beside the tabs.
    for (const line of group.querySelectorAll('*')) {
      const { left, right, top, bottom } = line.getBoundingClientRect();
      if (line.children.length || line.textContent.trim() || line.closest('a, button, [role=tab], [role=radio], svg') || right - left > box.width + 40 || right <= box.left + 2 || left >= box.right - 2 || bottom < box.top - 6 || top > box.bottom + 6) continue;
      const was = line.style.visibility;
      undo.push(() => (line.style.visibility = was));
      line.style.visibility = 'hidden';
    }
  }
}

const light = ([r, g, b]) => {
  const [x, y, z] = [r, g, b].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * x + 0.7152 * y + 0.0722 * z;
};
/** So many pixels make something that people can see. */
const ENOUGH = 6;

function* pixelsIn({ width, height, pixels }, box) {
  for (let y = Math.max(0, Math.round(box.y)); y < Math.min(height, Math.round(box.y + box.height)); y++) {
    for (let x = Math.max(0, Math.round(box.x)); x < Math.min(width, Math.round(box.x + box.width)); x++) {
      const from = (y * width + x) * 3;
      yield [x, y, from, pixels[from], pixels[from + 1], pixels[from + 2]];
    }
  }
}

/** How much something in this box stands out from what most of it shows, from 1 for nothing. `edge` looks only at so many pixels around the edge of the box. */
export function standsOut(picture, box, { edge } = {}) {
  const counts = new Map();
  const around = edge ? { x: box.x - edge, y: box.y - edge, width: box.width + 2 * edge, height: box.height + 2 * edge } : box;
  for (const [x, y, , r, g, b] of pixelsIn(picture, around)) {
    if (edge && x >= box.x + edge && x < box.x + box.width - edge && y >= box.y + edge && y < box.y + box.height - edge) continue;
    const key = (r << 16) | (g << 8) | b;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const colors = [...counts].map(([key, count]) => ({ count, light: light([key >> 16, (key >> 8) & 255, key & 255]) }));
  if (!colors.length) return 1;
  const ground = colors.reduce((a, b) => (b.count > a.count ? b : a)).light;
  const ratios = colors.map(({ count, light: own }) => ({ count, ratio: (Math.max(own, ground) + 0.05) / (Math.min(own, ground) + 0.05) })).sort((a, b) => b.ratio - a.ratio);
  // An edge is a line along a side, and not the last letter of the words beside the field.
  const enough = edge ? box.width / 3 : ENOUGH;
  let seen = 0;
  for (const { count, ratio } of ratios) if ((seen += count) >= enough) return ratio;
  return 1;
}

/** Whether this box looks different in two pictures. What differs in `again` as well moves by itself. `there` is its place in the other picture. */
export function looksOther(one, other, box, { again = one, there = box } = {}) {
  const ROOM = there === box ? 5 : 0; // for a line around it
  const [right, down] = [Math.round(there.x) - Math.round(box.x), Math.round(there.y) - Math.round(box.y)];
  let count = 0;
  for (const [x, y, from, r, g, b] of pixelsIn(one, { x: box.x - ROOM, y: box.y - ROOM, width: box.width + 2 * ROOM, height: box.height + 2 * ROOM })) {
    const differs = ({ pixels }, at) => Math.max(Math.abs(pixels[at] - r), Math.abs(pixels[at + 1] - g), Math.abs(pixels[at + 2] - b)) > 16;
    if (differs(other, ((y + down) * other.width + x + right) * 3) && !differs(again, from)) count++;
  }
  return count >= ENOUGH;
}
