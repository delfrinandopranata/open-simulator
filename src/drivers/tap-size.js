/**
 * Runs in the page: the buttons, links and fields that a finger hardly hits, by the rules of WCAG 2.2 (2.5.8, level AA).
 * Less than 24 by 24 pixels is too small, unless a circle of that width around the middle touches nothing else to tap.
 * Links in a sentence may be as low as their line. With `min`, everything else has to be that large, however much room it has.
 */
export function smallTargets(min) {
  const USUAL = 24;
  const needs = min ?? USUAL;
  const ROLES = ['button', 'link', 'checkbox', 'radio', 'switch', 'tab', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'option', 'slider', 'spinbutton', 'combobox', 'textbox', 'searchbox', 'treeitem'];
  const TARGETS = `a[href], area[href], button, input:not([type=hidden]), select, textarea, summary, [onclick], ${ROLES.map((role) => `[role=${role}]`).join(', ')}`;
  /** What does something else than the small button inside it, such as a card that opens when its "remove" is missed. */
  const OWN_WAY = 'a[href], button, [role=button], [role=link]';

  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const closest = (el, fits) => {
    for (let at = el; at; at = above(at)) if (fits(at)) return at;
    return undefined;
  };
  const isInside = (el, outer) => Boolean(closest(el, (at) => at === outer));
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const isRoot = (el) => el === document.documentElement || el === document.body;
  const shows = (el) => el.checkVisibility({ visibilityProperty: true, contentVisibilityAuto: true });
  /** The nearest box that stays in place while the page scrolls below it. */
  const layerOf = (el) => closest(el, (at) => ['fixed', 'sticky'].includes(getComputedStyle(at).position));

  /** Whether a box around it hides this point, as with a closed panel or a link for screen readers only. */
  const isCut = (el, { x, y }) =>
    Boolean(closest(el, (box) => {
      const style = getComputedStyle(box);
      if (isRoot(box) || ['contents', 'inline'].includes(style.display)) return false;
      const rect = box.getBoundingClientRect();
      const cuts = ['hidden', 'clip'].includes(style.overflowX) || ['hidden', 'clip'].includes(style.overflowY);
      if (cuts && (rect.width <= 1 || rect.height <= 1 || x < rect.left || x > rect.right || y < rect.top || y > rect.bottom)) return true;
      return (style.position === 'absolute' && /^rect\(/.test(style.clip)) || /^inset\((50|100)%/.test(style.clipPath);
    }));

  /** The box of a `::before` or `::after` that is laid over a small button to make it easier to hit. */
  const layers = (el) =>
    ['::before', '::after'].flatMap((part) => {
      const style = getComputedStyle(el, part);
      if (['none', 'normal'].includes(style.content) || !['absolute', 'fixed'].includes(style.position) || style.display === 'none' || style.pointerEvents === 'none') return [];
      const holder = style.position === 'fixed' ? undefined : closest(el, (at) => getComputedStyle(at).position !== 'static');
      const from = holder ? holder.getBoundingClientRect() : { left: 0, top: 0 };
      const size = (name) => Number.parseFloat(style[name]) || 0;
      const extra = (...sides) => (style.boxSizing === 'border-box' ? 0 : sides.reduce((sum, side) => sum + size(`padding${side}`) + size(`border${side}Width`), 0));
      const move = style.transform === 'none' ? { e: 0, f: 0 } : new DOMMatrix(style.transform);
      const left = from.left + (holder?.clientLeft ?? 0) + size('left') + size('marginLeft') + move.e;
      const top = from.top + (holder?.clientTop ?? 0) + size('top') + size('marginTop') + move.f;
      return [new DOMRect(left, top, size('width') + extra('Left', 'Right'), size('height') + extra('Top', 'Bottom'))];
    });

  const all = [];
  const collect = (root) => {
    for (const el of root.querySelectorAll('*')) {
      if (el.matches(TARGETS)) all.push(el);
      if (el.shadowRoot) collect(el.shadowRoot);
    }
  };
  collect(document);
  const known = new Set(all);

  /** Everything that takes a tap for this control: its lines, what it holds, such as a picture, and its labels. */
  const boxesOf = (el) => {
    const boxes = [];
    const add = (part) => {
      if (!shows(part)) return;
      boxes.push(...part.getClientRects(), ...layers(part));
      // A link around a picture or a block is itself only as high as a line of text.
      for (const child of part.querySelectorAll('*')) if (closest(child, (at) => at === part || known.has(at)) === part && shows(child)) boxes.push(...child.getClientRects(), ...layers(child));
    };
    if (el.localName === 'area') {
      const picture = document.querySelector(`img[usemap="#${CSS.escape(el.closest('map')?.name ?? '')}"]`);
      const corner = picture?.getBoundingClientRect();
      const [a, b, c, d] = el.coords.split(',').map(Number);
      if (corner && el.shape === 'rect') boxes.push(new DOMRect(corner.left + a, corner.top + b, c - a, d - b));
      return boxes;
    }
    add(el);
    for (const label of el.labels ?? []) add(label);
    // What only a screen reader finds is a pixel large.
    return boxes.filter((box) => box.width > 1 && box.height > 1);
  };

  /** One box around those that touch, so that a picture and the words below it count as one button. */
  const around = (boxes) => {
    const left = Math.min(...boxes.map((box) => box.left));
    const top = Math.min(...boxes.map((box) => box.top));
    return new DOMRect(left, top, Math.max(...boxes.map((box) => box.right)) - left, Math.max(...boxes.map((box) => box.bottom)) - top);
  };

  /** Whether it stands in a line of other words, which gives it its height. */
  const isInSentence = (el) => {
    if (getComputedStyle(el).display !== 'inline') return false;
    const block = closest(above(el), (at) => !['inline', 'contents'].includes(getComputedStyle(at).display));
    if (!block) return false;
    const walk = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const node = walk.currentNode;
      const holder = node.parentElement;
      if (!/[\p{L}\p{N}]/u.test(node.data) || holder.closest('script, style') || !shows(holder)) continue;
      if (closest(holder, (at) => at === block || known.has(at)) !== block) continue;
      if (closest(holder, (at) => !['inline', 'contents'].includes(getComputedStyle(at).display)) === block) return true;
    }
    return false;
  };

  const isOff = (el) => Boolean(closest(el, (at) => at.matches(':disabled, [aria-disabled="true"], [inert]'))) || getComputedStyle(el).pointerEvents === 'none';
  /** Something in the same layer lies over it, such as an open menu. */
  const isCovered = (el, { x, y }, layer) => {
    let top = document.elementFromPoint(x, y);
    while (top?.shadowRoot?.elementFromPoint(x, y) && top.shadowRoot.elementFromPoint(x, y) !== top) top = top.shadowRoot.elementFromPoint(x, y);
    if (!top || isInside(top, el) || isInside(el, top) || [...(el.labels ?? [])].some((label) => isInside(top, label))) return false;
    return layerOf(top) === layer;
  };

  const targets = all.flatMap((el) => {
    if (isOff(el)) return [];
    const boxes = boxesOf(el);
    if (!boxes.length) return [];
    const box = around(boxes);
    const at = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    const layer = layerOf(el);
    if (box.right + scrollX <= 0 || box.bottom + scrollY <= 0 || isCut(el, at) || isCovered(el, at, layer)) return [];
    // Half a pixel is a matter of rounding.
    return [{ el, box, at, layer, isSmall: (size) => box.width < size - 0.5 || box.height < size - 0.5 }];
  });

  const isSame = (a, b) => {
    if (a.el.href && a.el.href === b.el.href) return true;
    if (isInside(a.el, b.el)) return !b.el.matches(OWN_WAY) || (Math.abs(a.box.width - b.box.width) < 2 && Math.abs(a.box.height - b.box.height) < 2);
    return isInside(b.el, a.el);
  };
  /** What a finger hits when it just misses this one. */
  const neighbor = (one) =>
    targets.find((other) => {
      if (other === one || other.layer !== one.layer || isSame(one, other)) return false;
      if (other.isSmall(USUAL) && Math.hypot(other.at.x - one.at.x, other.at.y - one.at.y) < USUAL - 0.5) return true;
      const { left, right, top, bottom } = other.box;
      return Math.hypot(Math.max(left - one.at.x, one.at.x - right, 0), Math.max(top - one.at.y, one.at.y - bottom, 0)) < USUAL / 2 - 0.5;
    });

  const nameOf = (el) => {
    const kind = el.getAttribute('role') || { a: 'link', area: 'link', select: 'list', textarea: 'field', summary: 'button', button: 'button' }[el.localName]
      || (el.localName === 'input' ? { checkbox: 'checkbox', radio: 'radio', range: 'slider', button: 'button', submit: 'button', reset: 'button', image: 'button' }[el.type] ?? 'field' : 'button');
    const value = kind === 'button' && el.localName === 'input' ? el.value : '';
    const text = [el.ariaLabel, value, el.matches('input, select, textarea') ? '' : el.innerText, el.labels?.[0]?.innerText, el.placeholder, el.title, el.alt, el.querySelector('img[alt]')?.alt].map(words).find(Boolean);
    const mark = el.id ? `#${el.id}` : el.classList[0] ? `.${el.classList[0]}` : '';
    return { kind, text: text ?? '', tag: `<${el.localName}${mark}>` };
  };

  return targets.flatMap((one) => {
    if (!one.isSmall(needs) || isInSentence(one.el)) return [];
    const near = min === undefined ? neighbor(one) : undefined;
    if (min === undefined && !near) return [];
    return [{ ...nameOf(one.el), width: Math.round(one.box.width), height: Math.round(one.box.height), at: one.at, near: near && nameOf(near.el) }];
  });
}
