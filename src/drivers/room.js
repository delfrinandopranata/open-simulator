/**
 * Runs in the page: which texts are cut off or lie over others once they need more room, and leaves the page as it was.
 * `longer` is by how many percent a translation is longer. Without it the texts get the spacing that WCAG 1.4.12 names,
 * as people set it who read more easily that way.
 */
export function crampedTexts({ longer }) {
  const SLACK = 3; // pixels that letters may stick out
  const MOST = 3_000;
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const words = (text) => text.replace(/\s+/g, ' ').trim();
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const shows = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true });
  const isRoot = (el) => el === document.documentElement || el === document.body;

  const nodes = [];
  const roots = new Set([document]);
  for (const el of within(document)) {
    if (el.shadowRoot) roots.add(el.shadowRoot);
    if (el.closest('svg, script, style, noscript, template, head, textarea, select, [contenteditable], [aria-hidden="true"]') || !shows(el)) continue;
    for (const node of el.childNodes) if (node.nodeType === Node.TEXT_NODE && /\p{L}/u.test(node.data)) nodes.push({ el, node, text: node.data });
  }
  nodes.splice(MOST);

  const linesOf = (node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    return [...range.getClientRects()].filter((line) => line.width > 1 && line.height > 1);
  };
  /** How far a text sticks out of the closest box that cuts it off. What can be scrolled, or ends in "..." on purpose, is all there. */
  const cutOf = ({ el, node }) => {
    const lines = linesOf(node);
    let by = 0;
    let position = 'static';
    for (let box = el; box && !isRoot(box) && lines.length; box = above(box)) {
      const style = getComputedStyle(box);
      if (style.display === 'inline' || style.display === 'contents') continue;
      if (position === 'absolute' && style.position === 'static' && style.transform === 'none') continue;
      if (/auto|scroll/.test(style.overflowX + style.overflowY)) break;
      if (style.textOverflow === 'ellipsis' || !/^(none|)$/.test(style.webkitLineClamp ?? '')) break;
      const rect = box.getBoundingClientRect();
      if (/hidden|clip/.test(style.overflowX)) by = Math.max(by, ...lines.map((line) => Math.max(line.right - rect.right, rect.left - line.left)));
      if (/hidden|clip/.test(style.overflowY)) by = Math.max(by, ...lines.map((line) => Math.max(line.bottom - rect.bottom, rect.top - line.top)));
      position = style.position === 'static' ? position : style.position;
      if (position === 'fixed') break;
    }
    return by;
  };
  /** What a text lies in that floats over the page, such as a dialog or a menu. That it lies over other words is its purpose. */
  const layerOf = (el) => {
    let box = el;
    while (box && !/absolute|fixed|sticky/.test(getComputedStyle(box).position)) box = above(box);
    return box;
  };
  /** The pairs of texts that lie over each other. */
  const overlaps = () => {
    const lines = nodes.flatMap((one, i) => linesOf(one.node).map((line) => ({ i, line }))).sort((a, b) => a.line.top - b.line.top);
    const pairs = new Map();
    let open = [];
    for (const each of lines) {
      open = open.filter(({ line }) => line.bottom - each.line.top > SLACK);
      for (const other of open) {
        if (other.i === each.i) continue;
        const wide = Math.min(other.line.right, each.line.right) - Math.max(other.line.left, each.line.left);
        const high = Math.min(other.line.bottom, each.line.bottom) - each.line.top;
        // The boxes of two lines of one text can touch where the letters do not.
        if (wide > SLACK && high > Math.min(other.line.height, each.line.height) / 3 && layerOf(nodes[other.i].el) === layerOf(nodes[each.i].el)) pairs.set([other.i, each.i].sort((a, b) => a - b).join(), [other.i, each.i]);
      }
      open.push(each);
    }
    return pairs;
  };
  const sideways = () => document.scrollingElement.scrollWidth - document.scrollingElement.clientWidth;
  /** Whether a box of its own scrolls or cuts what sticks out, so that the page does not get wider. */
  const isHeld = (el) => {
    for (let box = el; box && !isRoot(box); box = above(box)) if (getComputedStyle(box).overflowX !== 'visible') return true;
    return false;
  };
  const edges = () => nodes.map(({ el, node }) => (isHeld(el) ? 0 : Math.max(0, ...linesOf(node).map((line) => line.right + scrollX))));
  const measure = () => ({ cuts: nodes.map(cutOf), pairs: overlaps(), wide: sideways(), edges: edges() });
  const nameOf = (el) => {
    const kind = el.getAttribute('class')?.trim().split(/\s+/)[0];
    return `${el.localName}${el.id ? `#${el.id}` : kind ? `.${kind}` : ''}`;
  };

  const before = measure();
  const places = nodes.map(({ el }) => el.getBoundingClientRect());
  const [left, top] = [scrollX, scrollY];
  const scrolled = within(document).filter((el) => el.scrollTop || el.scrollLeft).map((el) => [el, el.scrollLeft, el.scrollTop]);
  const sheets = [];
  /** Nothing may slide or fade into its new size, or it is measured too early. */
  const still = '*, ::before, ::after { transition: none !important; animation-play-state: paused !important; }';
  const spaced = '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }';
  let after;
  try {
    for (const root of roots) {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(longer ? still : still + spaced);
      root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
      sheets.push([root, sheet]);
    }
    if (longer) for (const { node, text } of nodes) {
      // Whole words of letters that the text has itself, so that lines break as they would, and every font has them.
      const own = text.trim();
      const more = Math.ceil((own.length * longer) / 100);
      const letters = own.replace(/[^\p{L}]/gu, '').toLowerCase();
      const extra = Array.from({ length: more }, (_, i) => (own.length > 12 && i % 7 === 0 ? ' ' : letters[i % letters.length])).join('');
      node.data = text.replace(/\s*$/, (end) => extra + end);
    }
    after = measure();
  } finally {
    if (longer) for (const { node, text } of nodes) node.data = text;
    for (const [root, sheet] of sheets) root.adoptedStyleSheets = root.adoptedStyleSheets.filter((one) => one !== sheet);
    for (const [el, x, y] of scrolled) el.scrollTo({ left: x, top: y, behavior: 'instant' });
    scrollTo({ left, top, behavior: 'instant' });
  }

  // A menu that waits beside the page is not what makes it wide.
  const width = document.scrollingElement.clientWidth + SLACK;
  const sticksOut = after.edges.map((edge, i) => (before.edges[i] <= width ? edge : 0));
  const widest = nodes[sticksOut.indexOf(Math.max(width, ...sticksOut))];
  const found = [];
  const reported = new Set();
  const add = (i, what) => {
    if (reported.has(i)) return;
    reported.add(i);
    found.push({ text: words(nodes[i].text), name: nameOf(nodes[i].el), at: { x: places[i].left, y: places[i].top }, ...what });
  };
  after.cuts.forEach((by, i) => {
    if (by > SLACK && before.cuts[i] <= SLACK) add(i, { kind: 'cut', by: Math.round(by) });
  });
  for (const [key, [one, other]] of after.pairs) if (!before.pairs.has(key) && !reported.has(other)) add(one, { kind: 'over', other: words(nodes[other].text) });
  return { found, count: nodes.length, wide: after.wide > SLACK && before.wide <= SLACK ? { by: Math.round(after.wide), text: words(widest?.text ?? ''), name: widest && nameOf(widest.el) } : undefined };
}
