/** Runs in the page while it looks as in print: the sheet that its design asks for with `@page`, or A4, in pixels. Bootstrap 4 asks for A3. */
export function sheetOf() {
  const NAMED = { a5: [559, 794], a4: [794, 1123], a3: [1123, 1587], b5: [665, 945], b4: [945, 1334], letter: [816, 1056], legal: [816, 1344], ledger: [1056, 1632] };
  const UNITS = { px: 1, in: 96, cm: 96 / 2.54, mm: 9.6 / 2.54, q: 2.4 / 2.54, pt: 4 / 3, pc: 16 };
  let size = '';
  const read = (rules) => {
    for (const rule of rules) {
      // A name or :first is for some sheets only.
      if (rule instanceof CSSPageRule) size = (!rule.selectorText && rule.style.getPropertyValue('size')) || size;
      else if (rule.cssRules && !(rule instanceof CSSStyleRule) && (!(rule instanceof CSSMediaRule) || matchMedia(rule.conditionText).matches)) read(rule.cssRules);
      else if (rule.styleSheet) readSheet(rule.styleSheet);
    }
  };
  const readSheet = (sheet) => {
    try {
      if (!sheet.disabled && (!sheet.media.mediaText || matchMedia(sheet.media.mediaText).matches)) read(sheet.cssRules);
    } catch {} // a file of another site, which the page may not read
  };
  [...document.styleSheets].forEach(readSheet);
  const words = size.toLowerCase().split(/\s+/);
  const paper = words.find((word) => Object.hasOwn(NAMED, word));
  const lengths = words.map((word) => /^([\d.]+)([a-z]+)$/.exec(word)).filter((found) => found && UNITS[found[2]]).map(([, count, unit]) => count * UNITS[unit]);
  const [short, long] = NAMED[paper ?? 'a4'];
  if (!paper && lengths.length) return { width: lengths[0], height: lengths[1] ?? lengths[0], name: 'its own size' };
  const isWide = words.includes('landscape');
  const name = (paper ?? 'a4').replace(/^./, (letter) => letter.toUpperCase());
  return { width: isWide ? long : short, height: isWide ? short : long, name: isWide ? `${name}, laid across` : name };
}

/**
 * Runs in the page, which is as wide and high as a sheet and looks as its design says for print: what paper loses. A part
 * that scrolls prints only what shows in it, and what stays in its place on the screen is drawn on every sheet.
 */
export function paperLosses() {
  const SLACK = 4;
  /** Browsers make a page a little smaller to fit it on the sheet. What is wider than this gets cut off or tiny. */
  const SHRINKS = 1.33;
  const root = document.documentElement;
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const nameOf = (el) => `${el.localName}${el.id ? `#${el.id}` : el.classList[0] ? `.${el.classList[0]}` : ''}`;
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const shows = (el) => {
    if (getComputedStyle(el).visibility !== 'visible') return false;
    for (let box = el; box; box = above(box)) if (getComputedStyle(box).opacity === '0') return false;
    return true;
  };

  const all = [];
  const collect = (from) => {
    for (const el of from.querySelectorAll('*')) {
      if (el.closest('script, style, noscript, template, head')) continue;
      all.push(el);
      if (el.shadowRoot) collect(el.shadowRoot);
    }
  };
  collect(document);

  const texts = [];
  for (const el of all) {
    for (const node of el.childNodes) {
      if (node.nodeType !== Node.TEXT_NODE || !/[\p{L}\p{N}]/u.test(node.data)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const box = range.getBoundingClientRect();
      if (box.width > 1 && box.height > 1 && shows(el)) texts.push({ el, box, text: words(node.data) });
    }
  }

  // The design of the page itself scrolls on the screen and goes on on the next sheet.
  const isPage = (el) => el === root || (el === document.body && getComputedStyle(root).overflowY === 'visible');
  const scrolls = (el) => {
    const { overflowX, overflowY } = getComputedStyle(el);
    return [overflowX, overflowY].some((value) => value === 'auto' || value === 'scroll');
  };
  const cut = new Map();
  for (const { el, box, text } of texts) {
    for (let holder = el; holder; holder = above(holder)) {
      if (isPage(holder) || !scrolls(holder)) continue;
      const edge = holder.getBoundingClientRect();
      const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
      if (x > edge.left - SLACK && x < edge.right + SLACK && y > edge.top - SLACK && y < edge.bottom + SLACK) continue;
      cut.set(holder, [...(cut.get(holder) ?? []), text]);
      break;
    }
  }
  for (const el of all) if (el.localName === 'textarea' && el.value && el.clientHeight && el.scrollHeight > el.clientHeight + SLACK && shows(el)) cut.set(el, []);

  const isFixed = (el) => getComputedStyle(el).position === 'fixed';
  const fixed = all.filter((el) => {
    if (!isFixed(el) || !shows(el)) return false;
    const box = el.getBoundingClientRect();
    if (!box.width || !box.height || box.right <= 0 || box.bottom <= 0 || box.left >= root.clientWidth || box.top >= innerHeight) return false;
    for (let holder = above(el); holder; holder = above(holder)) if (isFixed(holder)) return false;
    return words(el.innerText) || el.matches('button, img') || el.querySelector('button, img');
  });

  const width = Math.max(root.scrollWidth, document.body?.scrollWidth ?? 0);
  const widest = width > root.clientWidth * SHRINKS && all.filter((el) => el.getBoundingClientRect().right >= width - SLACK).at(-1);
  return {
    texts: texts.length,
    sheets: Math.max(1, Math.ceil((root.scrollHeight - SLACK) / innerHeight)),
    cut: [...cut].map(([el, lost]) => ({ name: nameOf(el), count: lost.length, first: lost[0] })),
    fixed: fixed.map((el) => ({ name: nameOf(el), text: words(el.innerText) || words(el.ariaLabel) })),
    ...(widest && { wide: { name: nameOf(widest), times: width / root.clientWidth } }),
  };
}
