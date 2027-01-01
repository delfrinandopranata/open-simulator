/** All of it runs in the page, for `assertSelectsAll`, so each function brings all that it needs. */

/**
 * The box at the top of a list and those of its entries, as they are now. `state.el` is the box, as `switchAt` found it.
 * `bring`, "all" or the number of an entry, scrolls to that one and says where to tap it. `focus` puts the keyboard on the box.
 */
export function boxesNow(state, { bring, focus } = {}) {
  const BOX = 'input[type=checkbox], [role=checkbox]';
  // Libraries put a second box for the form beside the one that people use.
  const isReal = (el) => !el.matches('[aria-hidden=true], [role=switch]') && !el.parentElement?.closest('[role=checkbox]');
  const boxesIn = (root) => [...root.querySelectorAll(BOX)].filter(isReal);
  state.place ??= boxesIn(document).indexOf(state.el);
  // React can put a new one there.
  if (!state.el.isConnected) state.el = boxesIn(document)[state.place];
  const { el } = state;
  if (!el?.matches(BOX)) return { isNone: true };
  const othersIn = (root) => boxesIn(root).filter((one) => one !== el);
  let list = el.parentElement;
  while (list.parentElement && othersIn(list).length < 2) list = list.parentElement;
  const others = othersIn(list);
  const isOn = (one) => (one.localName === 'input' ? (one.indeterminate ? 'mixed' : one.checked) : { true: true, mixed: 'mixed' }[one.getAttribute('aria-checked')] ?? false);
  const rowOf = (one) => one.closest('tr, [role=row], li, [role=listitem], [role=option]') ?? one.closest('label') ?? one.labels?.[0] ?? one.parentElement;
  const isShown = (one) => {
    const { width, height } = rowOf(one).getBoundingClientRect();
    return width > 0 && height > 0 && rowOf(one).checkVisibility({ visibilityProperty: true });
  };
  const nameOf = (one) => (rowOf(one).innerText || one.ariaLabel || rowOf(one).textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40).trim();
  const entries = others.map((one) => ({ name: nameOf(one), on: isOn(one) === true, isShown: isShown(one), isOff: one.matches(':disabled, [aria-disabled=true]') }));
  // "3 selected", "3 of 10 rows selected", "Selected: 3", and the same in some other languages.
  const COUNTED = /\b(selected|ausgewählt|sélectionné|seleccionad|selecionad|selezionat|geselecteerd|dipilih|terpilih)/i;
  const line = document.body.innerText.split('\n').find((text) => text.length < 80 && /\d/.test(text) && COUNTED.test(text));
  const counted = line && { line: line.trim(), count: Number(/\d[\d.,]*/.exec(line)[0].replace(/\D/g, '')) };
  const wanted = bring === 'all' || focus ? el : others[bring];
  let at;
  if (wanted) {
    wanted.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    if (focus) wanted.focus();
    // A real box is often drawn by its label, and lies somewhere as a single point.
    const place = [wanted, wanted.closest('label') ?? wanted.labels?.[0], wanted.parentElement].map((one) => one?.getBoundingClientRect()).find((box) => box && box.width > 6 && box.height > 6);
    at = place && { x: place.x + Math.min(place.width, place.height) / 2, y: place.y + place.height / 2 };
  }
  let active = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  // In a grid the arrow keys lead to the cells and what is in them.
  const hasStop = (el.tabIndex >= 0 && !el.disabled) || Boolean(el.closest('[role=grid], [role=treegrid]'));
  return { on: isOn(el), entries, counted, at, hasStop, hasFocus: active === el };
}
