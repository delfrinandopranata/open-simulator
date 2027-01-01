/** Both run in the page, for `assertRange`, so each brings all that it needs. */

/** The slider at this place or beside the words there, with all of its knobs. Resolves to a state without `knobs` if there is none. */
export function sliderNear([x, y]) {
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const boxOf = (el) => el.getBoundingClientRect();
  let hit = document.elementFromPoint(x, y);
  for (let inner; (inner = hit?.shadowRoot?.elementFromPoint(x, y)) && inner !== hit; ) hit = inner;
  const isSlider = (el) => el.matches('input[type=range], [role=slider]') && el.checkVisibility({ visibilityProperty: true });
  // Some draw a knob and do not say what it is.
  const isKnob = (el) => /(^|[-_\s])(thumb|handle|knob)(?![a-z])/i.test(el.getAttribute('class') ?? '') && boxOf(el).width > 5 && boxOf(el).width < 60 && boxOf(el).height < 60 && el.checkVisibility({ visibilityProperty: true });
  const all = (root) => {
    const parts = [root, ...(root.shadowRoot ? within(root.shadowRoot) : []), ...within(root)];
    const sliders = parts.filter(isSlider);
    return sliders.length ? sliders : parts.filter(isKnob);
  };
  const apart = (el) => {
    const box = boxOf(el);
    return Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom));
  };
  const label = hit?.closest?.('label')?.control;
  let found = label && isSlider(label) ? label : undefined;
  for (let up = hit, i = 0; !found && up && up !== document.body && i < 6; up = above(up), i++) found = all(up).filter((el) => apart(el) < 200).sort((a, b) => apart(a) - apart(b))[0];
  if (!found) return {};
  const isVertical = found.getAttribute('aria-orientation') === 'vertical' || found.closest('[data-orientation=vertical]') !== null || (found.matches('input') && boxOf(found).height > 2 * boxOf(found).width && boxOf(found).width > 1);
  const lengthOf = (box) => (isVertical ? box.height : box.width);
  // A slider of the browser's own is the track too. Others hide one in their knob, sometimes as a dot.
  const isDot = (el) => boxOf(el).width < 5 || boxOf(el).height < 5;
  const isCut = (el) => [above(el), above(above(el))].some((up) => up?.nodeType === 1 && isDot(up) && getComputedStyle(up).overflow !== 'visible');
  const isWhole = (el) => el.matches('input') && lengthOf(boxOf(el)) > 60 && !isCut(el);
  const pictureOf = (el) => {
    let knob = el;
    for (let i = 0; i < 2 && isCut(el) && !isDot(knob); i++) knob = above(knob);
    while (isDot(knob)) knob = above(knob);
    return knob;
  };
  let track = found;
  if (!isWhole(found)) {
    const knob = boxOf(pictureOf(found));
    const isTrack = (el) => lengthOf(boxOf(el)) >= Math.max(40, 3 * lengthOf(knob)) && boxOf(el).width > 1 && boxOf(el).height > 1;
    for (track = above(pictureOf(found)); track && track !== document.body && !isTrack(track); ) track = above(track);
    if (!track || track === document.body) return {};
  }
  // Two sliders of the browser that lie on each other make one with two knobs.
  const near = (a, b) => Math.abs(a.left - b.left) < 30 && Math.abs(a.right - b.right) < 30 && Math.abs(a.top - b.top) < 30 && Math.abs(a.bottom - b.bottom) < 30;
  let knobs = [found];
  for (let up = isWhole(found) ? above(found) : track, i = 0; up && up !== document.body && i < 3 && knobs.length < 2; up = above(up), i++) {
    knobs = all(up).filter((el) => isWhole(el) === isWhole(found) && (isWhole(found) ? near(boxOf(el), boxOf(found)) : track.contains(el) || track.shadowRoot?.contains(el) || el === found));
    if (!isWhole(found)) break;
  }
  return { knobs: knobs.length ? knobs : [found], track, isVertical, isWhole: isWhole(found), pictures: knobs.map((el) => (isWhole(el) ? el : pictureOf(el))) };
}

/** Where the knobs stand and what they say. `focus` puts the keyboard on the knob of this number. */
export function rangeNow(state, { focus, remember } = {}) {
  const { knobs, track, isVertical, isWhole } = state;
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const numberIn = (text) => (/\d/.test(text ?? '') ? Number(text.replace(/[^\d.-]/g, '')) : NaN);
  // The keys can go to another part than the one that says it is a slider.
  const stopOf = (el) => (el.tabIndex >= 0 ? el : (el.querySelector('[tabindex="0"]') ?? (track.tabIndex >= 0 ? track : track.querySelector('[tabindex="0"]:not([role=slider])'))));
  const line = track.getBoundingClientRect();
  const [start, length] = isVertical ? [line.top, line.height] : [line.left, line.width];
  const looks = knobs.map((el, i) => {
    const own = el.matches('input');
    const said = own ? el.value : el.getAttribute('aria-valuenow');
    const [min, max] = own ? [Number(el.min || 0), Number(el.max || 100)] : [el.getAttribute('aria-valuemin'), el.getAttribute('aria-valuemax')].map((text) => (text === null ? undefined : Number(text)));
    const box = state.pictures[i].getBoundingClientRect();
    const { direction, writingMode } = getComputedStyle(el);
    // One that stands upright because it was turned by a quarter has its start at the bottom.
    const isTurned = direction === 'rtl' || (isVertical && writingMode === 'horizontal-tb');
    const part = (Number(said) - min) / (max - min || 1);
    // The knob of the browser's own slider has no place that a page can ask for.
    const share = isWhole ? (isTurned ? 1 - part : part) : ((isVertical ? box.top + box.height / 2 : box.left + box.width / 2) - start) / length;
    const along = isWhole ? start + 8 + share * (length - 16) : start + share * length;
    const label = el.getAttribute('aria-labelledby')?.split(' ').map((id) => el.getRootNode().getElementById?.(id)).map((one) => one?.ariaLabel || one?.textContent).join(' ');
    return {
      share,
      at: isVertical ? { x: isWhole ? line.x + line.width / 2 : box.x + box.width / 2, y: along } : { x: along, y: isWhole ? line.y + line.height / 2 : box.y + box.height / 2 },
      said: said ?? undefined,
      min,
      max,
      isKnown: own || el.matches('[role=slider]'),
      name: words(label || el.ariaLabel || [...(el.labels ?? [])].map((one) => one.textContent).join(' ') || el.title),
      isOff: el.matches(':disabled, [aria-disabled=true], [data-disabled]:not([data-disabled=false])'),
      canFocus: Boolean(stopOf(el)),
    };
  });
  // What stands around it: the value in words, and what sets it without dragging.
  let around = track;
  for (let i = 0; i < 3 && above(around) && above(around) !== document.body && above(around) !== document.documentElement; i++) {
    const next = above(around);
    if (next.querySelectorAll('input[type=range], [role=slider]').length > knobs.length) break;
    around = next;
  }
  const inside = [...around.querySelectorAll('*')].filter((el) => el.checkVisibility({ visibilityProperty: true }) && !knobs.includes(el) && el.getBoundingClientRect().width > 1);
  if (remember) {
    const numbers = inside.filter((el) => !el.children.length && words(el.textContent).length < 24 && !Number.isNaN(numberIn(words(el.textContent))) && !el.matches('script, style, option'));
    const [first] = looks;
    // Some print a scale below, which stays as it is. At an end the number can be the name of that end.
    const same = numbers.length > 3 || Number(first.said) === first.min || Number(first.said) === first.max ? [] : numbers.filter((el) => numberIn(words(el.textContent)) === Number(first.said));
    state.shown = same.length === 1 ? { el: same[0], text: words(same[0].textContent) } : undefined;
  }
  if (focus !== undefined) stopOf(knobs[focus])?.focus();
  const { shown } = state;
  return {
    knobs: looks,
    stale: shown?.el.isConnected && words(shown.el.textContent) === shown.text ? shown.text : undefined,
    hasOther: inside.some((el) => el.matches('input:not([type=range], [type=hidden], [type=checkbox], [type=radio]), select, [role=spinbutton]') || (el.matches('button, [role=button]') && !el.matches('[role=slider]') && !el.contains(track))),
    scrolled: Math.round(scrollY + scrollX),
    // The line itself can be thin, or lie lower than what takes a tap.
    line: { start, length, across: isVertical ? looks[0].at.x : looks[0].at.y },
    isVertical,
  };
}
