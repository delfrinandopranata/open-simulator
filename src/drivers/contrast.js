/**
 * Runs in the page: the words that are too pale for their background by the rules of WCAG 2.2 (1.4.3, level AA), and
 * how many cannot be judged, because they lie on a picture or on something that is drawn over their own box.
 */
export function paleWords(isFrame) {
  const LARGE = 24; // 18 points, in pixels
  const LARGE_BOLD = 18.66; // 14 points
  const PICTURES = 'img, picture, video, canvas, svg, iframe, object, embed';
  const VALUES = 'input:not([type=checkbox], [type=radio], [type=range], [type=color], [type=file], [type=hidden], [type=image], [type=password]), textarea, select';

  const pen = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
  const colors = new Map();
  /** Any CSS color as red, green, blue and alpha. The browser itself knows how to read oklch() and the others. */
  const read = (color) => {
    if (!colors.has(color)) {
      pen.clearRect(0, 0, 1, 1);
      pen.fillStyle = color;
      pen.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data;
      colors.set(color, [r, g, b, a / 255]);
    }
    return colors.get(color);
  };
  const over = ([r, g, b, a], [r2, g2, b2, a2]) => {
    const alpha = a + a2 * (1 - a);
    const mix = (top, below) => (alpha ? (top * a + below * a2 * (1 - a)) / alpha : 0);
    return [mix(r, r2), mix(g, g2), mix(b, b2), alpha];
  };
  const fade = ([r, g, b, a], opacity) => [r, g, b, a * opacity];
  const light = (color) => {
    const [r, g, b] = color.slice(0, 3).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const hex = (color) => `#${color.slice(0, 3).map((v) => v.toString(16).padStart(2, '0')).join('')}`;

  const styles = new Map();
  const styleOf = (el) => styles.get(el) ?? styles.set(el, getComputedStyle(el)).get(el);
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const isInside = (el, outer) => {
    for (let at = el; at; at = above(at)) if (at === outer) return true;
    return false;
  };
  /** The nearest place inside, a little away from the edge. */
  const within = (place, from, to) => Math.min(Math.max(place, from + 1), to - 1);
  const holds = (box, { x, y }) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
  const shows = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true });
  /** A layer that `::before` or `::after` lays over or under the words; where, nothing tells. */
  const hasLayer = (el) =>
    ['::before', '::after'].some((part) => {
      const style = getComputedStyle(el, part);
      return !['none', 'normal'].includes(style.content) && ['absolute', 'fixed'].includes(style.position) && style.display !== 'none' && style.visibility !== 'hidden' &&
        Number(style.opacity) > 0 && (style.backgroundImage !== 'none' || read(style.backgroundColor)[3] > 0);
    });

  const all = [];
  const collect = (root) => {
    for (const el of root.querySelectorAll('*')) {
      all.push(el);
      if (el.shadowRoot) collect(el.shadowRoot);
    }
  };
  collect(document);

  const painted = all.filter((el) => el !== document.documentElement && el !== document.body && !el.parentElement?.closest('svg'))
    .filter((el) => el.matches(PICTURES) || styleOf(el).backgroundImage !== 'none' || read(styleOf(el).backgroundColor)[3] > 0)
    .filter(shows)
    // Words with a color of their own can go on in the next line, and what lies between the two is not theirs.
    .map((el) => ({ el, boxes: [...el.getClientRects()] }));

  const scheme = `${styleOf(document.documentElement).colorScheme} ${document.querySelector('meta[name="color-scheme"]')?.content ?? ''}`;
  const isDark = /\bdark\b/.test(scheme) && (!/\blight\b/.test(scheme) || matchMedia('(prefers-color-scheme: dark)').matches);
  const canvas = isDark ? [18, 18, 18, 1] : [255, 255, 255, 1];

  /** Both colors as they end up on the screen, or nothing where that cannot be told. */
  const seen = (el, ink, at) => {
    let words = ink;
    let ground = [0, 0, 0, 0];
    let base; // what covers all that lies behind it
    let scroller; // the outermost box out of which the words have scrolled
    let outer = at; // where they come to show in it, for all that lies around it
    for (let box = el; box; box = above(box)) {
      const style = styleOf(box);
      const isRoot = box === document.documentElement || box === document.body;
      if (style.mixBlendMode !== 'normal' || style.filter !== 'none') return undefined;
      // What scrolls out of a box still belongs on its background.
      if (!base && (isRoot || !['visible', 'clip'].includes(style.overflowY) || [...box.getClientRects()].some((rect) => holds(rect, outer)))) {
        if (style.backgroundImage !== 'none' || hasLayer(box)) return undefined;
        const color = read(style.backgroundColor);
        words = over(words, color);
        ground = over(ground, color);
        if (ground[3] > 0.999) base = box;
      }
      const rect = !isRoot && !['visible', 'clip'].includes(style.overflowY) && style.display !== 'inline' && box.getBoundingClientRect();
      if (rect && !holds(rect, outer)) {
        scroller = box;
        outer = { x: within(outer.x, rect.left, rect.right), y: within(outer.y, rect.top, rect.bottom) };
      }
      words = fade(words, Number(style.opacity));
      ground = fade(ground, Number(style.opacity));
    }
    // Behind the page of a frame lies the page around it.
    if (!base && isFrame) return undefined;
    if (painted.some((other) => other.boxes.some((box) => holds(box, scroller && !isInside(other.el, scroller) ? outer : at)) && !isInside(el, other.el) && (!base || isInside(other.el, base)))) return undefined;
    return [over(words, canvas), over(ground, canvas)].map((color) => color.map(Math.round));
  };

  /** Whether a box around the words hides them, as with a closed panel or words for screen readers only. */
  const isCut = (el, at) => {
    for (let box = el; box; box = above(box)) {
      const style = styleOf(box);
      if (box === document.documentElement || box === document.body || style.display === 'contents' || style.display === 'inline') continue;
      const rect = box.getBoundingClientRect();
      const cuts = ['hidden', 'clip'].includes(style.overflowX) || ['hidden', 'clip'].includes(style.overflowY);
      if (cuts && (rect.width <= 1 || rect.height <= 1 || !holds(rect, at))) return true;
      if (style.position === 'absolute' && /^rect\(/.test(style.clip)) return true;
      if (/^inset\((50|100)%/.test(style.clipPath)) return true;
    }
    return false;
  };
  const isOff = (el) => {
    for (let box = el; box; box = above(box)) if (box.matches(':disabled, [aria-disabled="true"], [inert], a.disabled, [role=button].disabled')) return true;
    const label = el.closest('label');
    return Boolean(label?.control?.matches(':disabled, [aria-disabled="true"]'));
  };

  const found = [];
  let unclear = 0;
  const judge = (el, text, rect, style, opacity = 1) => {
    if (!rect || rect.width < 2 || rect.height < 2) return;
    const at = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    if (at.x + scrollX < 0 || at.y + scrollY < 0 || !shows(el) || isCut(el, at) || isOff(el)) return;
    const ink = read(style.webkitTextFillColor || style.color);
    // A shadow or an outline can make pale words readable.
    const colors = ink[3] > 0 && style.textShadow === 'none' && !Number.parseFloat(style.webkitTextStrokeWidth) && seen(el, fade(ink, opacity), at);
    if (!colors) {
      unclear++;
      return;
    }
    const [a, b] = colors.map(light).sort((one, other) => other - one);
    const ratio = (a + 0.05) / (b + 0.05);
    const size = Number.parseFloat(style.fontSize);
    const needs = size >= LARGE || (size >= LARGE_BOLD && Number(style.fontWeight) >= 700) ? 3 : 4.5;
    if (ratio >= needs) return;
    const [words, ground] = colors.map(hex);
    // Rounded down, so that 4.499 does not read like enough.
    found.push({ text, ratio: Math.floor(ratio * 100) / 100, needs, words, ground, at });
  };

  const words = (text) => text.replace(/\s+/g, ' ').trim();
  for (const el of all) {
    if (el.closest('svg, script, style, noscript, template')) continue;
    if (el.matches(VALUES)) {
      const isEmpty = !el.value;
      const text = words((el.localName === 'select' ? el.selectedOptions[0]?.text : el.value || el.placeholder) ?? '');
      const style = isEmpty && el.localName !== 'select' ? getComputedStyle(el, '::placeholder') : styleOf(el);
      if (text) judge(el, text, el.getBoundingClientRect(), style, style === styleOf(el) ? 1 : Number(style.opacity));
      continue;
    }
    if (el.closest('select, textarea')) continue;
    for (const node of el.childNodes) {
      if (node.nodeType !== Node.TEXT_NODE || !/[\p{L}\p{N}]/u.test(node.data)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      judge(el, words(node.data), [...range.getClientRects()].find((rect) => rect.width && rect.height), styleOf(el));
    }
  }
  return { found, unclear };
}
