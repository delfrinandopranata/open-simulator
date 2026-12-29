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
