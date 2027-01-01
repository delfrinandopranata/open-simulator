/** All of this runs in the page, for `assertRightToLeft`. */

/**
 * With `turn`, lays the page out from right to left, as for Arabic or Hebrew, and back without. Resolves to what the page says about its direction.
 */
export function turnPage({ turn, was }) {
  const all = [document.documentElement, ...(document.body?.hasAttribute('dir') ? [document.body] : [])];
  const before = all.map((el) => el.getAttribute('dir'));
  all.forEach((el, i) => {
    if (turn) el.setAttribute('dir', 'rtl');
    else if (was[i] === null || was[i] === undefined) el.removeAttribute('dir');
    else el.setAttribute('dir', was[i]);
  });
  return before;
}

/** Whether the page is in a language that is written from right to left, and whether it is laid out that way. */
export function directionNow() {
  const text = document.body?.innerText ?? '';
  const some = text.match(/\p{L}/gu)?.length ?? 0;
  const right = text.match(/[\p{Script=Arabic}\p{Script=Hebrew}]/gu)?.length ?? 0;
  const { lang } = document.documentElement;
  const isNamed = /^(ar|he|iw|fa|ur|ps|yi|sd|ug|ckb|dv)\b/i.test(lang);
  // A button for another language is no page in it.
  const isMost = right > 40 && right > some / 2;
  return { lang: isNamed ? lang : /\p{Script=Hebrew}/u.test(text) ? 'he' : 'ar', isRight: isMost || (isNamed && (right > 0 || !some)), direction: getComputedStyle(document.body ?? document.documentElement).direction, root: getComputedStyle(document.documentElement).direction };
}

/** Where everything on the page is. With `before`, a handle on an earlier look, it tells what is wrong with the page that was turned since. */
export function sidesNow({ before } = {}) {
  /** How far from its place something can be, how small a gap is none, and how much of one text another covers at least, in pixels. */
  const NEAR = 4;
  const NONE = 1;
  const OVER = 3;
  /** What stays from left to right in every language. */
  const LEFT = 'pre, code, kbd, samp, video, audio, canvas, iframe, math, svg *, input[type=tel], input[type=email], input[type=url], input[type=number], select *, textarea, [dir=ltr], [aria-hidden=true] *';
  const root = document.documentElement;
  const wide = root.clientWidth;
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const nameOf = (el) => `<${el.localName}${el.id ? `#${el.id}` : el.classList[0] ? `.${el.classList[0]}` : ''}>`;
  const inner = (el) => {
    const box = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    const side = (name) => parseFloat(style[`padding${name}`]) + parseFloat(style[`border${name}Width`]);
    return { left: box.left + side('Left'), right: box.right - side('Right'), top: box.top + side('Top'), bottom: box.bottom - side('Bottom') };
  };
  const isShown = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  /** What a text, a picture or a field takes of the screen, as a whole and in parts: words of two directions in one line stand apart. */
  const placeOf = (el) => {
    if (el.matches('img, svg, button, input, select, textarea')) return { box: el.getBoundingClientRect(), parts: [el.getBoundingClientRect()] };
    const range = document.createRange();
    range.selectNodeContents(el);
    return { box: range.getBoundingClientRect(), parts: [...range.getClientRects()] };
  };
  const isPainted = (el) => !/^(transparent|rgba\(.*, 0\))$/.test(getComputedStyle(el).backgroundColor) || getComputedStyle(el).backgroundImage !== 'none';
  /** The bar or card that something stands on. */
  const groundOf = (el) => {
    for (let at = el; at && at !== document.body; at = at.parentElement) if (isPainted(at)) return at;
    return undefined;
  };
  /** Words in a line with others keep their order in a language of their own, also on a page from right to left. */
  const isInLine = (el) => getComputedStyle(el).display === 'inline' && !el.matches('img, svg') && [...el.parentElement.childNodes].some((node) => node !== el && (node.nodeType === 1 ? node.getBoundingClientRect().width > 0 : node.nodeType === 3 && node.data.trim()));
  const hasText = (el) => [...el.childNodes].some((node) => node.nodeType === 3 && node.data.trim());
  const isLeaf = (el) => el.matches('img, svg, button, input:not([type=hidden]), select, textarea') || hasText(el);
  const isMoved = (el) => /^(fixed|absolute)$/.test(getComputedStyle(el).position);
  const frameOf = (el) => (isMoved(el) ? el.offsetParent : el.parentElement);
  const spots = new Map();
  for (const el of document.body?.querySelectorAll('*') ?? []) {
    if (el.matches(`script, style, template, ${LEFT}`) || el.closest('[dir=ltr]:not(html, body), pre, code, [aria-hidden=true]:not(svg, i, span)') || !isShown(el)) continue;
    const own = el.getBoundingClientRect();
    if (own.width < 2 || own.height < 2) continue;
    const frame = frameOf(el);
    const isFree = isMoved(el) && (!frame || frame === document.body);
    const around = isFree ? { left: 0, right: wide } : frame && (isMoved(el) ? frame.getBoundingClientRect() : inner(frame));
    if (!around) continue;
    const { box, parts } = placeOf(el);
    const ground = hasText(el) && groundOf(el)?.getBoundingClientRect();
    const content = inner(el);
    spots.set(el, {
      own, box, parts, content,
      out: ground ? Math.max(0, ground.left - box.left, box.right - ground.right) : 0,
      left: own.left - around.left,
      right: around.right - own.right,
      // The texts of a block stand at one of its sides, or in the middle.
      text: hasText(el) ? { left: box.left - content.left, right: content.right - box.right } : undefined,
    });
  }
  const look = { spots, width: root.scrollWidth, wide };
  if (!before) return look;

  const found = [];
  const say = (el) => words(el.ariaLabel || el.labels?.[0]?.innerText || el.innerText || el.placeholder || el.alt || el.title || '');
  const add = (el, kind, more) => found.push({ text: say(el), tag: nameOf(el), kind, ...more });
  /** What keeps an element at its side: the property and its value. */
  const why = (el) => {
    const style = getComputedStyle(el);
    if (isMoved(el)) return { css: 'left and right', use: 'inset-inline-start and inset-inline-end' };
    if (/^(left|right)$/.test(style.float)) return { css: `float: ${style.float}`, use: `float: inline-${style.float === 'left' ? 'start' : 'end'}` };
    if (el.parentElement && /^(left|right)$/.test(getComputedStyle(el.parentElement).textAlign) && style.display.startsWith('inline')) return why.align(el.parentElement);
    return { css: 'margin-left and margin-right', use: 'margin-inline-start and margin-inline-end' };
  };
  /** The alignment comes from the outermost one that has the same. */
  why.align = (el) => {
    const { textAlign } = getComputedStyle(el);
    let from = el;
    while (from.parentElement && getComputedStyle(from.parentElement).textAlign === textAlign) from = from.parentElement;
    return { from: from === root ? '<html>' : nameOf(from), css: `text-align: ${textAlign}`, use: `text-align: ${textAlign === 'left' ? 'start' : 'end'}` };
  };
  /** Whether something that stood nearer to one side is at that side still, and not at the other. */
  const stays = (was, now) => Math.abs(was.left - was.right) > 2 * NEAR && Math.abs(now.left - was.left) <= NEAR && Math.abs(now.right - was.right) <= NEAR;
  const known = before.spots;
  const isOn = ({ own }) => own.right > 0 && own.left < wide;
  for (const [el, now] of spots) {
    const was = known.get(el);
    if (!was || !isOn(was)) continue;
    if (now.out > 2 * NEAR && was.out <= NEAR) add(el, 'out', { more: Math.round(now.out), ground: nameOf(groundOf(el)) });
    else if (isInLine(el)) continue;
    else if (stays(was, now)) add(el, 'side', { side: was.left < was.right ? 'left' : 'right', ...why(el) });
    else if (was.text && now.text && /^(left|right)$/.test(getComputedStyle(el).textAlign) && stays(was.text, now.text)) add(el, 'text', { side: was.text.left < was.text.right ? 'left' : 'right', ...why.align(el) });
  }

  const rows = (a, b) => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  const across = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left);
  // Two that stood apart on one line, and touch now: the space is at the wrong side.
  for (const [el, now] of spots) {
    const next = el.nextElementSibling;
    const [was, then, there] = [known.get(el), known.get(next), spots.get(next)];
    if (!was || !then || !there || !isLeaf(el) || !isLeaf(next) || rows(was.box, then.box) < OVER || rows(now.box, there.box) < OVER) continue;
    const gap = -across(was.box, then.box);
    if (gap >= NEAR && Math.abs(across(now.box, there.box)) <= NONE) add(next, 'gap', { gap: Math.round(gap), other: say(el) || nameOf(el) });
  }
  // What lies over each other now, such as an icon over the words of a field.
  const leaves = [...spots].filter(([el]) => isLeaf(el));
  const areas = (el, spot) => (el.matches('input, select, textarea') ? [spot.content] : spot.parts);
  const covers = (el, a, other, b) => areas(el, a).some((one) => areas(other, b).some((two) => rows(one, two) >= OVER && across(one, two) >= OVER));
  for (const [i, [el, now]] of leaves.entries()) {
    for (const [other, there] of leaves.slice(i + 1)) {
      if (el.contains(other) || other.contains(el) || !known.has(el) || !known.has(other)) continue;
      if (covers(el, now, other, there) && !covers(el, known.get(el), other, known.get(other))) add(other, 'over', { other: say(el) || nameOf(el) });
    }
  }
  const more = look.width - wide;
  if (more > NEAR && before.width - before.wide <= NEAR) {
    const [far] = [...spots].filter(([el]) => !/^(fixed)$/.test(getComputedStyle(el).position)).sort(([, a], [, b]) => a.own.left - b.own.left);
    found.push({ kind: 'wide', more, text: far ? say(far[0]) : '', tag: far ? nameOf(far[0]) : '' });
  }
  return found;
}

/** For a page that is laid out from right to left already: its texts that stand at the left, and icons that lie over the words of a field. */
export function slipsNow() {
  const RIGHT = /[\p{Script=Arabic}\p{Script=Hebrew}]/u;
  const FAR = 12;
  /** A short text at the far side, such as the amount on a card, can be meant so. */
  const LONG = 40;
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const nameOf = (el) => `<${el.localName}${el.id ? `#${el.id}` : el.classList[0] ? `.${el.classList[0]}` : ''}>`;
  const found = [];
  const pad = (el, style = getComputedStyle(el), box = el.getBoundingClientRect()) => ({ left: box.left + parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth), right: box.right - parseFloat(style.paddingRight) - parseFloat(style.borderRightWidth), top: box.top, bottom: box.bottom });
  const shown = [...(document.body?.querySelectorAll('*') ?? [])].filter((el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !el.closest('pre, code, script, style, svg *'));
  for (const el of shown) {
    const style = getComputedStyle(el);
    const node = [...el.childNodes].find((one) => one.nodeType === 3 && one.data.trim());
    if (!node || style.display.startsWith('inline') || !RIGHT.test(/\p{L}/u.exec(node.data)?.[0] ?? '')) continue;
    const range = document.createRange();
    range.selectNodeContents(el);
    const [box, room] = [range.getBoundingClientRect(), pad(el, style)];
    if (box.width < 2 || box.left - room.left > 4 || room.right - box.right < FAR) continue;
    const key = style.textAlign === 'left' ? 'textAlign' : style.direction === 'ltr' ? 'direction' : undefined;
    if (!key) continue;
    let from = el;
    while (from.parentElement && getComputedStyle(from.parentElement)[key] === style[key]) from = from.parentElement;
    if (key === 'textAlign' && words(el.innerText).length < LONG && !from.matches('html, body')) continue;
    found.push({ kind: 'text', side: 'left', text: words(el.innerText), tag: nameOf(el), from: nameOf(from), ...(key === 'textAlign' ? { css: 'text-align: left', use: 'text-align: start' } : { css: 'direction: ltr', use: 'dir="rtl"' }) });
  }
  const icons = shown.filter((el) => el.matches('svg, img, i, button, [class*=icon i]'));
  for (const field of shown.filter((el) => el.matches('input:not([type=checkbox], [type=radio], [type=range], [type=submit], [type=button], [type=image], [type=file], [type=color]), textarea'))) {
    const room = pad(field);
    for (const icon of icons) {
      const box = icon.getBoundingClientRect();
      if (box.width < 4 || box.width > 64 || icon.contains(field) || Math.min(box.bottom, room.bottom) - Math.max(box.top, room.top) < 4 || Math.min(box.right, room.right) - Math.max(box.left, room.left) < 4) continue;
      // Words begin at the right here, so an icon at the other end is in nobody's way until the field is full.
      if (getComputedStyle(field).direction !== 'rtl' || (box.left + box.right) / 2 < (room.left + room.right) / 2) continue;
      found.push({ kind: 'over', text: words(field.ariaLabel || field.labels?.[0]?.innerText || field.placeholder), tag: nameOf(field), other: words(icon.ariaLabel || icon.title) || nameOf(icon) });
      break;
    }
  }
  const root = document.documentElement;
  if (root.scrollWidth - root.clientWidth > 4) {
    const [far] = shown.filter((el) => getComputedStyle(el).position !== 'fixed').sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
    found.push({ kind: 'wide', more: root.scrollWidth - root.clientWidth, text: words(far?.innerText), tag: far ? nameOf(far) : '' });
  }
  return found;
}
