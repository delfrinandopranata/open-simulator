/**
 * Reads and scrolls a page with everything a person sees in it: web components,
 * embedded frames, and areas that scroll on their own.
 *
 * The functions marked "in the page" are sent to the browser, so they cannot use anything outside themselves.
 */

// A frame that is still loading must not hold up the rest of the screen.
const FRAME_TIMEOUT = 2_000;

/** In the page: the elements a person can see, in the coordinates of this frame. `view` is the part of the frame that shows. */
function readElements(view) {
  const interactive = 'a,button,input,select,textarea,summary,label,[role],[onclick]';
  const shown = view ?? { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
  const parentOf = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const inside = (el, outer) => {
    for (let e = el; e; e = parentOf(e)) if (e === outer) return true;
    return false;
  };
  const styles = new Map();
  const styleOf = (el) => {
    if (!styles.has(el)) {
      const { position, overflowX, overflowY, display, transform } = getComputedStyle(el);
      styles.set(el, { position, clips: overflowX !== 'visible' && overflowY !== 'visible' && !/^(inline|contents)$/.test(display), transformed: transform !== 'none' });
    }
    return styles.get(el);
  };
  /** The part of `el` that no scrolling area cuts off. */
  const visiblePart = (el) => {
    const { left, top, right, bottom } = el.getBoundingClientRect();
    const box = { left: Math.max(left, shown.left), top: Math.max(top, shown.top), right: Math.min(right, shown.right), bottom: Math.min(bottom, shown.bottom) };
    let { position } = styleOf(el);
    for (let e = parentOf(el); e && e !== document.body && e !== document.documentElement; e = parentOf(e)) {
      const style = styleOf(e);
      // What is positioned escapes the areas around it that are not.
      const escapes = !style.transformed && (position === 'fixed' || (position === 'absolute' && style.position === 'static'));
      if (escapes) continue;
      if (style.clips) {
        const r = e.getBoundingClientRect();
        box.left = Math.max(box.left, r.left);
        box.top = Math.max(box.top, r.top);
        box.right = Math.min(box.right, r.right);
        box.bottom = Math.min(box.bottom, r.bottom);
      }
      position = style.position;
    }
    return box;
  };
  const name = (el) => {
    const words = (el.getAttribute('aria-label') || el.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${words ? ` "${words}"` : ''}`;
  };
  /** What a tap on the middle of `el` would hit instead of it. */
  const cover = (el, x, y) => {
    let hit = document.elementFromPoint(x, y);
    // The real target can be inside a web component.
    for (let inner; (inner = hit?.shadowRoot?.elementFromPoint(x, y)) && inner !== hit; ) hit = inner;
    if (!hit || inside(hit, el) || inside(el, hit)) return undefined;
    // A label and its field act as one.
    const label = el.closest('label');
    if (el.control === hit || hit.control === el || (label && (inside(hit, label) || label.control === hit))) return undefined;
    return name(hit);
  };
  const out = [];
  const visit = (root) => {
    for (const el of root.querySelectorAll(root === document ? 'body *' : '*')) {
      read(el);
      if (el.shadowRoot) visit(el.shadowRoot);
    }
  };
  const read = (el) => {
    const ownText = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.data.trim()) && !el.shadowRoot;
    if (!ownText && !el.matches(interactive) && !el.matches('img[alt]') && !el.id) return;
    const { left: x, top: y, right, bottom } = visiblePart(el);
    if (right <= x || bottom <= y || !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return;
    // Containers that only carry an id must not repeat all of their children's text.
    // A closed list shows the chosen option only.
    const visibleText = el.matches('select') ? (el.selectedOptions[0]?.label ?? '') : ownText || el.matches(interactive) ? el.innerText : '';
    const value = el.type === 'password' ? '' : el.value;
    const text = el.getAttribute('aria-label') || visibleText || value || el.placeholder || el.alt || '';
    const width = right - x;
    const height = bottom - y;
    const coveredBy = cover(el, x + width / 2, y + height / 2);
    out.push({
      text: String(text).trim().slice(0, 5000),
      id: el.id || el.dataset?.testid || '',
      role: el.getAttribute('role') || el.tagName.toLowerCase(),
      x,
      y,
      width,
      height,
      ...(coveredBy && { coveredBy }),
    });
  };
  visit(document);
  return out;
}

/** In the page: where the content of a frame element is, and which part of it shows. Null when none does. */
function frameBox(el, view) {
  const shown = view ?? { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height || !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return null;
  const style = getComputedStyle(el);
  const scale = r.width / el.offsetWidth;
  const x = r.left + (el.clientLeft + parseFloat(style.paddingLeft)) * scale;
  const y = r.top + (el.clientTop + parseFloat(style.paddingTop)) * scale;
  const box = {
    left: Math.max(0, (shown.left - x) / scale),
    top: Math.max(0, (shown.top - y) / scale),
    right: Math.min(el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight), (shown.right - x) / scale),
    bottom: Math.min(el.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom), (shown.bottom - y) / scale),
  };
  return box.right > box.left && box.bottom > box.top ? { x, y, scale, view: box } : null;
}

/** In the page: what covers the frame element at each point, or null. */
function coversOfFrame(el, points) {
  return points.map(([x, y]) => {
    let hit = document.elementFromPoint(x, y);
    for (let inner; (inner = hit?.shadowRoot?.elementFromPoint(x, y)) && inner !== hit; ) hit = inner;
    if (!hit || hit === el) return null;
    const words = (hit.getAttribute('aria-label') || hit.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    return `${hit.tagName.toLowerCase()}${hit.id ? `#${hit.id}` : ''}${words ? ` "${words}"` : ''}`;
  });
}

/** In the page: scroll the innermost area around `el` that can still move. */
function scrollAround(el, { x, y }) {
  const parentOf = (e) => e.assignedSlot ?? e.parentElement ?? e.getRootNode().host;
  /** `scrollBy` tells nothing, so compare the position before and after. */
  const moves = (target, read) => {
    const [left, top] = read();
    target.scrollBy({ left: x, top: y, behavior: 'instant' });
    const [newLeft, newTop] = read();
    return newLeft !== left || newTop !== top;
  };
  for (let e = el; e; e = parentOf(e)) {
    const style = getComputedStyle(e);
    if (!/auto|scroll/.test(x ? style.overflowX : style.overflowY)) continue;
    if (moves(e, () => [e.scrollLeft, e.scrollTop])) return true;
  }
  return moves(window, () => [scrollX, scrollY]);
}

/** In the page: the innermost element at a point. */
function elementAt({ x, y }) {
  let hit = document.elementFromPoint(x, y) ?? document.documentElement;
  for (let inner; (inner = hit.shadowRoot?.elementFromPoint(x, y)) && inner !== hit; ) hit = inner;
  return hit;
}

const within = (work, fallback) => {
  let timer;
  const late = new Promise((resolve) => (timer = setTimeout(resolve, FRAME_TIMEOUT, fallback)));
  // A frame can go away while it is read; what it showed is gone then too.
  return Promise.race([work().catch(() => fallback), late]).finally(() => clearTimeout(timer));
};

/** Every element on screen in this frame and the frames inside it, in the coordinates of this frame. */
export async function readFrame(frame, view) {
  const [own, ...embedded] = await Promise.all([
    frame.evaluate(readElements, view),
    ...frame.childFrames().map((child) => within(() => readChild(child, view), [])),
  ]);
  return [...own, ...embedded.flat()];
}

async function readChild(child, parentView) {
  const el = await child.frameElement();
  const box = await el.evaluate(frameBox, parentView);
  if (!box) return [];
  const elements = (await readFrame(child, box.view)).map((e) => ({
    ...e,
    x: box.x + e.x * box.scale,
    y: box.y + e.y * box.scale,
    width: e.width * box.scale,
    height: e.height * box.scale,
  }));
  const covers = await el.evaluate(coversOfFrame, elements.map((e) => [e.x + e.width / 2, e.y + e.height / 2]));
  return elements.map((e, i) => (covers[i] ? { ...e, coveredBy: covers[i] } : e));
}

/** Scroll what is at `point`, from the inside out, as a finger does. Returns whether anything moved. */
export async function scrollAt(frame, point, by) {
  const hit = await frame.evaluateHandle(elementAt, point);
  try {
    const child = await hit.contentFrame();
    if (child) {
      const box = await hit.evaluate(frameBox);
      const inner = box && { x: (point.x - box.x) / box.scale, y: (point.y - box.y) / box.scale };
      if (inner && (await within(() => scrollAt(child, inner, by), false))) return true;
    }
    return await hit.evaluate(scrollAround, by);
  } finally {
    await hit.dispose().catch(() => {});
  }
}

/** In the page: whether what is typed now would go into a text field. */
export function isEditing() {
  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  // What happens inside a frame is for the frame to know.
  return Boolean(el) && (el.isContentEditable || el.matches('input,textarea,iframe'));
}

/** Choose an option of the list at `point`, or of the list whose label is there. */
export async function selectAt(frame, point, option) {
  const hit = await frame.evaluateHandle(elementAt, point);
  const list = await hit.evaluateHandle((el) => el.closest('select') ?? (el.closest('label')?.control?.matches('select') ? el.closest('label').control : null));
  try {
    const child = await hit.contentFrame();
    const box = child && (await hit.evaluate(frameBox));
    if (box) return await selectAt(child, { x: (point.x - box.x) / box.scale, y: (point.y - box.y) / box.scale }, option);
    const el = list.asElement();
    if (!el) throw new Error('this is not a list of options. If the page draws its own list, tap it and then tap the option');
    const options = await el.evaluate((e) => [...e.options].map((o) => ({ label: o.label.trim(), value: o.value, off: o.disabled || Boolean(o.parentElement.disabled) })));
    const index = [(o) => o.label === option, (o) => o.label.toLowerCase() === option.toLowerCase(), (o) => o.value === option].map((fits) => options.findIndex(fits)).find((i) => i >= 0);
    if (index === undefined) throw new Error(`the list has no option "${option}". It has: ${options.slice(0, 20).map((o) => o.label).join(' | ')}`);
    if (options[index].off || (await el.isDisabled())) throw new Error(`the option "${options[index].label}" cannot be chosen`);
    await el.selectOption({ index });
  } finally {
    await Promise.all([hit, list].map((h) => h.dispose().catch(() => {})));
  }
}
