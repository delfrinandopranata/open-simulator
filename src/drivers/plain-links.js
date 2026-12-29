/**
 * Runs in the page: links inside a text that only their color tells from the words around them, where the two colors
 * are less than 3:1 apart (WCAG 2.2, 1.4.1, technique G183). A line of links, such as a menu, is no text.
 */
export function plainLinks() {
  const NEEDS = 3;
  const LINKS = 'a[href], area[href], [role="link"]';
  const PICTURES = 'img, picture, svg, canvas, video';

  const pen = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
  /** Any CSS color as red, green, blue and alpha. */
  const read = (color) => {
    pen.clearRect(0, 0, 1, 1);
    pen.fillStyle = color;
    pen.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const light = (color) => {
    const [r, g, b] = color.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const hex = (color) => `#${color.map((v) => v.toString(16).padStart(2, '0')).join('')}`;

  const styles = new Map();
  const styleOf = (el) => styles.get(el) ?? styles.set(el, getComputedStyle(el)).get(el);
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const isInline = (el) => ['inline', 'contents', 'ruby'].includes(styleOf(el).display);
  const shows = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true });
  const isWord = (node) => /[\p{L}\p{N}]/u.test(node.data);
  const words = (text) => text.replace(/\s+/g, ' ').trim();

  /** What lies behind the words, as far as it matters for colors that let it through. */
  const groundOf = (el) => {
    for (let box = el; box; box = above(box)) {
      const color = read(styleOf(box).backgroundColor);
      if (color[3] > 0.999) return color;
    }
    return matchMedia('(prefers-color-scheme: dark)').matches && /\bdark\b/.test(styleOf(document.documentElement).colorScheme) ? [18, 18, 18, 1] : [255, 255, 255, 1];
  };
  const inkOf = (el) => {
    const style = styleOf(el);
    const [r, g, b, a] = read(style.webkitTextFillColor || style.color);
    if (!a) return undefined; // letters cut out of a picture or a gradient
    const ground = a < 1 ? groundOf(el) : [0, 0, 0, 1];
    return [r, g, b].map((v, i) => Math.round(v * a + ground[i] * (1 - a)));
  };

  /** The words of a block in order, cut at each line break that the page itself sets. */
  const linesOf = (block) => {
    const lines = [[]];
    const walk = (parent) => {
      const nodes = parent.localName === 'slot' && parent.assignedNodes().length ? parent.assignedNodes() : (parent.shadowRoot ?? parent).childNodes;
      for (const node of nodes) {
        if (node.nodeType === Node.TEXT_NODE) {
          if (isWord(node) && shows(parent)) lines.at(-1).push({ el: parent, text: words(node.data), node });
        } else if (node.nodeType === Node.ELEMENT_NODE) {
          if (node.localName === 'br') lines.push([]);
          else if (isInline(node) || node.matches(LINKS)) walk(node);
          else if (!styleOf(node).display.startsWith('inline')) lines.push([]);
        }
      }
    };
    walk(block);
    return lines;
  };
  const linkOf = (el, block) => {
    for (let at = el; at && at !== block; at = above(at)) if (at.matches(LINKS)) return at;
    return undefined;
  };
  const isInside = (el, outer) => {
    for (let at = el; at; at = above(at)) if (at === outer) return true;
    return false;
  };

  /** Whether a box draws something that the words beside it do not have. */
  const isDrawn = (el) => {
    const style = styleOf(el);
    const line = style.textDecorationLine !== 'none' && read(style.textDecorationColor)[3] > 0;
    const border = ['Top', 'Right', 'Bottom', 'Left'].some((side) => Number.parseFloat(style[`border${side}Width`]) > 0 && !['none', 'hidden'].includes(style[`border${side}Style`]) && read(style[`border${side}Color`])[3] > 0);
    const outline = !['none', 'auto'].includes(style.outlineStyle) && Number.parseFloat(style.outlineWidth) > 0 && read(style.outlineColor)[3] > 0;
    const sign = ['::before', '::after'].some((part) => {
      const { content, display } = getComputedStyle(el, part);
      return !['none', 'normal', '""'].includes(content) && display !== 'none';
    });
    const layer = ['::before', '::after'].some((part) => {
      const drawn = getComputedStyle(el, part);
      return drawn.content === '""' && drawn.display !== 'none' && (drawn.backgroundImage !== 'none' || read(drawn.backgroundColor)[3] > 0 || Number.parseFloat(drawn.borderBottomWidth) > 0);
    });
    return line || border || outline || sign || layer || style.boxShadow !== 'none' || style.backgroundImage !== 'none' || read(style.backgroundColor)[3] > 0;
  };
  const isMarked = (link, block, beside) => {
    const own = [link, ...link.querySelectorAll('*')];
    // What is wrapped around the link alone belongs to it.
    for (let box = above(link); box && box !== block && !isInside(beside, box); box = above(box)) own.push(box);
    return own.some((el) => (el.matches(PICTURES) || isDrawn(el)) && shows(el));
  };
  const looksOther = (one, other) => {
    const [a, b] = [styleOf(one), styleOf(other)];
    return ['fontWeight', 'fontStyle', 'fontFamily', 'fontSize', 'fontVariantCaps', 'textTransform', 'verticalAlign'].some((name) => a[name] !== b[name]);
  };

  const all = [];
  const collect = (root) => {
    for (const el of root.querySelectorAll('*')) {
      if (el.matches(LINKS)) all.push(el);
      if (el.shadowRoot) collect(el.shadowRoot);
    }
  };
  collect(document);

  const blocks = new Map();
  const found = [];
  for (const link of all) {
    if (!shows(link) || !styleOf(link).display.startsWith('inline') || link.closest('[aria-disabled="true"], [inert]')) continue;
    let block = above(link);
    while (block && isInline(block) && above(block)) block = above(block);
    if (!block) continue;
    if (!blocks.has(block)) blocks.set(block, linesOf(block));
    const line = blocks.get(block).find((parts) => parts.some((part) => isInside(part.el, link)));
    if (!line) continue;
    const size = (parts) => parts.reduce((sum, { text }) => sum + text.length, 0);
    const plain = line.filter(({ el }) => !linkOf(el, block));
    if (size(plain) <= size(line) - size(plain)) continue;

    const first = line.findIndex(({ el }) => isInside(el, link));
    const last = line.findLastIndex(({ el }) => isInside(el, link));
    const own = line[first];
    const ink = inkOf(own.el);
    if (!ink) continue;
    const isPlain = (part) => part && plain.includes(part);
    for (const beside of [line.slice(0, first).findLast(isPlain), line.slice(last + 1).find(isPlain)]) {
      const other = beside && inkOf(beside.el);
      if (!other || looksOther(own.el, beside.el) || isMarked(link, block, beside.el)) continue;
      const [a, b] = [ink, other].map(light).sort((x, y) => y - x);
      const ratio = (a + 0.05) / (b + 0.05);
      if (ratio >= NEEDS) continue;
      const range = document.createRange();
      range.selectNodeContents(own.node);
      const rect = [...range.getClientRects()].find((box) => box.width > 1 && box.height > 1);
      if (!rect) break;
      const at = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      if (at.x + scrollX < 0 || at.y + scrollY < 0) break; // words for screen readers only
      const text = words(line.slice(first, last + 1).map((part) => part.text).join(' '));
      found.push({ text, ratio: Math.floor(ratio * 100) / 100, needs: NEEDS, link: hex(ink), words: hex(other), at });
      break;
    }
  }
  return found;
}
