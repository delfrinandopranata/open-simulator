/** All run in the page, so each brings all that it needs. The rules are those of WCAG 2.2: 2.1.1, 2.1.2, 2.4.7 and 2.4.11. */

/** What a mouse or a finger can use and the Tab key never reaches, such as a <div> with a click handler. */
export function unreachable() {
  const CONTROLS = 'a[href], button, input:not([type=hidden]), select, textarea, summary, [onclick], ' + 'button,checkbox,combobox,link,radio,searchbox,slider,spinbutton,switch,tab,textbox'.replace(/[^,]+/g, '[role=$&]');
  const FIELDS = 'input:not([type=hidden], [type=checkbox], [type=radio], [type=button], [type=submit]), textarea, select, [role=combobox], [role=spinbutton]';
  /** One stop for all that is in them. From there, the arrow keys lead on. */
  const GROUPS = 'grid,listbox,menu,menubar,radiogroup,tablist,toolbar,tree,treegrid'.replace(/[^,]+/g, '[role=$&]');

  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const closest = (el, fits) => {
    for (let at = el; at; at = above(at)) if (fits(at)) return at;
    return undefined;
  };
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const shows = (el) => el.checkVisibility({ visibilityProperty: true, contentVisibilityAuto: true });
  const isOff = (el) => Boolean(closest(el, (at) => at.matches(':disabled, [aria-disabled="true"], [inert], [aria-hidden="true"]')));
  const points = (el) => getComputedStyle(el).cursor === 'pointer';

  const all = within(document);
  const modals = all.filter((el) => (el.matches('dialog:modal') || el.matches('[aria-modal="true"]')) && shows(el));
  // Behind an open dialog, nothing takes a tap or a key.
  const scope = modals.length ? all.filter((el) => closest(el, (at) => at === modals.at(-1))) : all;

  const stops = new Set(all.filter((el) => {
    const takesTab = el.tabIndex >= 0 ? !el.matches('a:not([href], [tabindex])') : el.isContentEditable && !el.parentElement?.isContentEditable && !el.hasAttribute('tabindex');
    return takesTab && shows(el) && !el.matches(':disabled') && !closest(el, (at) => at.matches('[inert]'));
  }));
  const leadsTo = new Set([...stops].flatMap((el) => {
    const around = [];
    closest(el, (at) => !around.push(at));
    return around;
  }));
  const addresses = new Set([...stops].map((el) => el.href).filter(Boolean));

  /** The part of a drawn scrollbar that a mouse drags. The keyboard scrolls what lies beside it. */
  const isScrollbar = (el) => /scrollbar|\bps__(rail|thumb)/i.test(el.getAttribute('class') ?? '') && !words(el.textContent);
  /** An arrow that opens and closes the same as the button beside it, and that the page left out of the order on purpose. */
  const isTwin = (el) => {
    const open = el.getAttribute('aria-expanded');
    return open !== null && el.getAttribute('tabindex') === '-1' && [...(el.parentElement?.children ?? [])].some((other) => other !== el && other.getAttribute('aria-expanded') === open && leadsTo.has(other));
  };

  /** An arrow without a name that scrolls the row of tabs beside it. The arrow keys do that from the tabs. */
  const isTabArrow = (el) => !words(el.textContent) && !el.ariaLabel && [...(el.parentElement?.children ?? [])].some((other) => other !== el && [other, ...other.querySelectorAll('[role=tablist]')].some((list) => list.matches('[role=tablist]') && leadsTo.has(list)));

  const isReached = (el) => {
    if (isScrollbar(el) || isTwin(el) || isTabArrow(el)) return true;
    if (leadsTo.has(el) || closest(el, (at) => stops.has(at))) return true;
    if (el.href && addresses.has(el.href)) return true;
    const label = el.closest('label');
    if (label?.control && (label.control === el ? [...el.labels] : [label.control]).some((other) => leadsTo.has(other))) return true;
    if (closest(el, (at) => at.matches(GROUPS) && leadsTo.has(at))) return true;
    // The cross or the arrow in a field. The keyboard clears and opens it from the field itself.
    let near = above(el);
    for (let i = 0; i < 3 && near; i++, near = above(near)) if (near.querySelectorAll(FIELDS).length === 1 && leadsTo.has(near) && near.getBoundingClientRect().height < 100) return true;
    return false;
  };

  return scope.flatMap((el) => {
    if (el === document.documentElement || el === document.body || el.closest('svg')?.parentElement?.closest('a, button')) return [];
    const isControl = el.matches(CONTROLS);
    const parent = above(el);
    // Of a card and all in it that shows a hand, only the card.
    if (!isControl && !(points(el) && !(parent && points(parent)))) return [];
    if (!shows(el) || isOff(el) || el.matches('option, [role=option]') || isReached(el)) return [];
    if (parent && closest(parent, (at) => at !== document.body && at !== document.documentElement && at.matches(CONTROLS))) return [];
    const box = el.getBoundingClientRect();
    if (box.width <= 1 || box.height <= 1 || box.right + scrollX <= 0 || box.bottom + scrollY <= 0) return [];
    const text = [el.ariaLabel, el.innerText, el.labels?.[0]?.innerText, el.placeholder, el.title, el.querySelector?.('img[alt]')?.alt, el.alt].map(words).find(Boolean) ?? '';
    // The dark layer behind a panel, which a tap closes.
    if (!text && box.width * box.height > (innerWidth * innerHeight) / 2) return [];
    const mark = el.id ? `#${el.id}` : el.classList[0] ? `.${el.classList[0]}` : '';
    return [{ tag: `${el.localName}${mark}`, text, at: { x: box.left + box.width / 2, y: box.top + box.height / 2 } }];
  });
}

/**
 * After each press of Tab: `unseen` is the stop before if its styles were the same with the focus as without. `trail`
 * holds the stops so far. Answers `done` when the way starts again, and `stuck` when Tab does not leave a field.
 */
export function atStop(trail) {
  const PARTS = ['backgroundColor', 'backgroundImage', 'color', 'opacity', 'transform', 'filter', 'textDecorationLine', 'visibility', 'width', 'height', 'clipPath', 'fontWeight', 'fill', 'stroke'];
  const isClear = (color) => /^transparent$|[,/] ?0(\.0+)?%?\)$/.test(color);
  /** Tailwind and others draw outlines and shadows without a color, which nobody sees. */
  const drawn = (style) => {
    const outline = style.outlineStyle === 'none' || Number.parseFloat(style.outlineWidth) === 0 || isClear(style.outlineColor) ? '' : `${style.outlineStyle} ${style.outlineWidth} ${style.outlineColor}`;
    const shadows = style.boxShadow.split(/,(?![^(]*\))/).filter((shadow) => !isClear(shadow.match(/\w+\([^)]*\)/)?.[0] ?? '') && /[1-9]/.test(shadow.replace(/\w+\([^)]*\)/, '')));
    const borders = ['Top', 'Right', 'Bottom', 'Left'].map((side) => (Number.parseFloat(style[`border${side}Width`]) && !isClear(style[`border${side}Color`]) ? `${style[`border${side}Width`]} ${style[`border${side}Style`]} ${style[`border${side}Color`]}` : ''));
    return [outline, shadows, borders, PARTS.map((part) => style[part])];
  };
  /**
   * The control and the boxes around it. Of what lies beside it, only next to a hidden field, which many pages replace
   * with a drawn one: another control there shows the focus as soon as it has it.
   */
  const lookOf = (el) => {
    for (const animation of document.getAnimations()) if (animation instanceof CSSTransition) animation.finish();
    const around = [];
    for (let at = el.parentElement ?? el.getRootNode().host, i = 0; at && i < 4; at = at.parentElement, i++) around.push(at);
    const { width, height } = el.getBoundingClientRect();
    const isHidden = width <= 1 || height <= 1 || Number(getComputedStyle(el).opacity) === 0;
    const beside = isHidden ? [...(el.parentElement?.querySelectorAll('*') ?? [])].slice(0, 30) : [];
    const parts = new Set([el, ...[...el.querySelectorAll('*')].slice(0, 30), ...beside, ...(el.labels ?? []), ...around]);
    return JSON.stringify([...parts].map((part) => [undefined, '::before', '::after'].map((name) => drawn(getComputedStyle(part, name)))));
  };
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const describe = (el) => {
    const box = el.getBoundingClientRect();
    const mark = el.id ? `#${el.id}` : el.classList[0] ? `.${el.classList[0]}` : '';
    const text = [el.ariaLabel, el.matches('input, select, textarea') ? '' : el.innerText, el.labels?.[0]?.innerText, el.placeholder, el.title, el.querySelector('img[alt]')?.alt].map(words).find(Boolean) ?? '';
    return { tag: `${el.localName}${mark}`, text, at: { x: box.left + box.width / 2, y: box.top + box.height / 2 } };
  };

  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  if (el === document.body || el === document.documentElement) el = null;
  const last = trail.at(-1);
  // In a frame, the keys go on by themselves, and nothing here tells how far.
  if (el && last?.el === el && el.localName === 'iframe') return {};
  if (el && last?.el === el) {
    last.stays = (last.stays ?? 0) + 1;
    // Date fields have a stop for the day, the month and the year.
    return last.stays > 6 ? { done: true, stuck: describe(el) } : {};
  }
  const answer = {};
  if (last?.look && last.el.isConnected && lookOf(last.el) === last.look) answer.unseen = trail.length - 1;
  if (!el) return trail.push({}) > 1 && !last?.el ? { ...answer, done: true } : answer;
  if (trail.some((stop) => stop.el === el)) return { ...answer, done: true };
  // A field shows its cursor. Embedded pages and players show the focus in their own way.
  const showsItself = el.isContentEditable || el.matches('textarea, iframe, embed, object, audio, video') || (el.localName === 'input' && !/^(checkbox|radio|range|button|submit|reset|image|file|color)$/.test(el.type));
  trail.push({ el, name: describe(el), look: showsItself ? undefined : lookOf(el) });
  return answer;
}

/** Whether the page scrolls below something that stays in its place, such as a bar at the top or a question about cookies. */
export function hasBars() {
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  return within(document).some((el) => /^(fixed|sticky)$/.test(getComputedStyle(el).position) && el.checkVisibility({ visibilityProperty: true }));
}

/** What lies over all of the control that has the focus, and stays there while the page scrolls. Nothing if a part of the control shows, and `isAway` if it lies outside of the screen, where the page may still scroll to. */
export function hiddenBehind() {
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const chain = (el) => {
    const all = [];
    for (let at = el; at; at = above(at)) all.push(at);
    return all;
  };
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const nameOf = (el) => {
    const mark = el.id ? `#${el.id}` : el.classList[0] ? `.${el.classList[0]}` : '';
    const text = [el.ariaLabel, el.matches('input, select, textarea') ? '' : el.innerText, el.labels?.[0]?.innerText, el.placeholder, el.title, el.querySelector('img[alt]')?.alt].map(words).find(Boolean) ?? '';
    return { tag: `${el.localName}${mark}`, text };
  };
  const isPainted = (el) => {
    const { backgroundColor, backgroundImage, opacity } = getComputedStyle(el);
    const alpha = /^transparent$/.test(backgroundColor) ? 0 : Number(/[,/] ?([\d.]+)%?\)$/.exec(backgroundColor.startsWith('rgb(') ? '' : backgroundColor)?.[1] ?? 1);
    return Number(opacity) > 0.5 && (alpha > 0.5 || backgroundImage !== 'none' || el.matches('img, video, canvas, iframe'));
  };
  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  if (!el || el === document.body || el === document.documentElement) return undefined;
  const own = new Set(chain(el));
  const box = el.getBoundingClientRect();
  const [left, top, right, bottom] = [Math.max(0, box.left), Math.max(0, box.top), Math.min(innerWidth, box.right), Math.min(innerHeight, box.bottom)];
  if (right - left < 2 || bottom - top < 2) return box.width > 1 && box.height > 1 ? { isAway: true } : undefined;
  let bar;
  for (const across of [0.1, 0.5, 0.9]) for (const down of [0.1, 0.5, 0.9]) {
    const [x, y] = [left + (right - left) * across, top + (bottom - top) * down];
    let hit = document.elementFromPoint(x, y);
    for (let inner; (inner = hit?.shadowRoot?.elementFromPoint(x, y)) && inner !== hit; ) hit = inner;
    if (!hit || own.has(hit)) return undefined;
    const over = chain(hit);
    if (over.includes(el)) return undefined;
    const at = over.findIndex((one) => /^(fixed|sticky)$/.test(getComputedStyle(one).position));
    if (at < 0 || own.has(over[at]) || !over.slice(0, at + 1).some(isPainted)) return undefined;
    bar = over[at];
  }
  const { x, y, width, height } = box;
  return { ...nameOf(el), at: { x: x + width / 2, y: y + height / 2 }, bar: nameOf(bar) };
}

/** Gives a stop of the trail the focus once more, and answers with the part of the screen where that should show. */
export function focusAgain(trail, index) {
  const { el } = trail[index];
  el.focus({ focusVisible: true });
  const ROOM = 8; // for an outline
  const boxes = [el, ...(el.labels ?? [])].map((part) => part.getBoundingClientRect()).filter((box) => box.width && box.height);
  if (!boxes.length) return undefined;
  const left = Math.max(0, Math.floor(Math.min(...boxes.map((box) => box.left)) - ROOM));
  const top = Math.max(0, Math.floor(Math.min(...boxes.map((box) => box.top)) - ROOM));
  const right = Math.min(innerWidth, Math.ceil(Math.max(...boxes.map((box) => box.right)) + ROOM));
  const bottom = Math.min(innerHeight, Math.ceil(Math.max(...boxes.map((box) => box.bottom)) + ROOM));
  return right > left && bottom > top ? { x: left, y: top, width: right - left, height: bottom - top } : undefined;
}
