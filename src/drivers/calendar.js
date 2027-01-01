/** Both run in the page, for `assertCalendar`, so each brings all that it needs. */

/** The field or button at this place, and the numbers that show before its calendar opens. */
export function calendarField([x, y]) {
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  let hit = document.elementFromPoint(x, y);
  for (let inner; (inner = hit?.shadowRoot?.elementFromPoint(x, y)) && inner !== hit; ) hit = inner;
  const fits = (el) => el.matches('input, button, [role=button], [role=combobox], [tabindex]');
  let field = hit;
  while (field && !fits(field)) field = above(field);
  // A name can lie over the field that it belongs to.
  const label = hit?.closest?.('label')?.control;
  field = field && field !== document.body ? field : (label ?? hit);
  // One box for the day, one for the month and one for the year.
  const parts = field.closest('[role=group]:has([role=spinbutton])');
  if (parts) field = parts;
  return { field, above, isParts: Boolean(parts), isNative: field.matches('input[type=date], input[type=datetime-local], input[type=month]'), old: new Set() };
}

/**
 * The days of the calendar that is open, what the field shows and what its form would send. `remember` takes what shows now for what was there
 * before, `focus` puts the keyboard on the field.
 */
export function calendarNow(state, { remember, focus } = {}) {
  const { field, above } = state;
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  // Without the marks for the direction of writing, which nobody sees.
  const words = (text) => (text ?? '').replace(/[\u200b\u200e\u200f\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
  const shows = (el) => {
    const box = el.getBoundingClientRect();
    return box.width > 1 && box.height > 1 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  };
  const all = within(document);
  const texts = all.filter((el) => /^\s*(0?[1-9]|[12]\d|3[01])\s*$/.test(el.textContent) && ![...el.children].some((inner) => inner.textContent.trim()) && shows(el));
  if (remember) state.old = new Set(texts);
  if (focus) field.focus();
  const fresh = texts.filter((el) => !state.old.has(el));
  // The days of the month before and of the next one stand around those from 1 on.
  const values = fresh.map((el) => Number(el.textContent));
  const first = values.indexOf(1);
  const last = values.indexOf(1, first + 1);
  const month = first < 0 ? [] : fresh.slice(first, last < 0 ? undefined : last);
  let active = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  const pointed = active?.getAttribute('aria-activedescendant');
  const meant = (pointed && active.getRootNode().getElementById?.(pointed)) || active;
  const isOff = (el) => {
    for (let up = el, i = 0; up && i < 4; up = above(up), i++) {
      if (up.matches(':disabled, [aria-disabled=true], [data-disabled]:not([data-disabled=false])') || /(^|[-_\s])(disabled|unavailable)([-_\s]|$)/i.test(up.getAttribute('class') ?? '')) return true;
      if (up.matches('button, td, [role=gridcell]') && getComputedStyle(up).pointerEvents === 'none') return true;
    }
    return false;
  };
  const isMarked = (el) => {
    const cell = el.closest('td, [role=gridcell], button') ?? el;
    return [cell, el, cell.parentElement].some((one) => one?.ariaSelected === 'true' || /(^|[-_\s])selected([-_\s]|$)/.test(one?.getAttribute('class') ?? ''));
  };
  // Some open their calendar only by the button with a picture beside the field.
  const nearby = field.matches('button') ? undefined : [state.isParts && field, field.parentElement, field.parentElement?.parentElement, field.parentElement?.parentElement?.parentElement].map((box) => box && box !== document.body && [...box.querySelectorAll('button, [role=button]')].find((el) => shows(el) && (state.isParts || !field.contains(el)) && el.querySelector('svg, img, i') && !words(el.innerText))).find(Boolean);
  const beside = nearby?.getBoundingClientRect();
  const isOpen = new Set(month.map((el) => Number(el.textContent))).size >= 20;
  const days = isOpen ? month.map((el) => {
    const box = el.getBoundingClientRect();
    return { day: Number(el.textContent), x: box.x + box.width / 2, y: box.y + box.height / 2, isOff: isOff(el), isHere: meant.contains(el) && words(meant.textContent) === words(el.textContent), isMarked: isMarked(el), isIn: box.top >= 0 && box.bottom <= innerHeight };
  }) : [];
  const valueOf = (el) => ('value' in el && el.localName !== 'button' ? el.value : words(el.innerText));
  const form = field.form ?? field.closest('form');
  const sent = form ? [...form.elements].filter((el) => el !== field && el.name && typeof el.value === 'string').map((el) => ({ name: el.name, value: el.value })) : [];
  const confirm = isOpen && all.find((el) => el.matches('button, [role=button]') && shows(el) && !state.field.contains(el) && /^(ok|okay|apply|done|set|select|confirm|choose|fertig|übernehmen|pilih|terapkan|appliquer|valider|aceptar|aplicar)$/i.test(words(el.innerText)) && !el.matches(':disabled'));
  const spot = confirm && confirm.getBoundingClientRect();
  return {
    days,
    at: days.find(({ isHere }) => isHere)?.day,
    marked: days.find(({ isMarked }) => isMarked)?.day,
    beside: beside && { x: beside.x + beside.width / 2, y: beside.y + beside.height / 2 },
    // Some put each part of the date into an element of its own, or show it beside the field.
    value: state.isParts ? [...field.querySelectorAll('[role=spinbutton]')].map((el) => words(el.innerText)).join('/') : valueOf(field) || (field.matches('input') ? '' : words(field.textContent)),
    isText: field.matches('input') && !field.readOnly && !field.disabled,
    isField: field.matches('input'),
    hasStop: field.tabIndex >= 0,
    isParts: state.isParts,
    sent,
    confirm: spot && { x: spot.x + spot.width / 2, y: spot.y + spot.height / 2 },
    place: !active || active === document.body ? 'nowhere' : active === field || field.contains(active) ? 'field' : 'page',
    onButton: Boolean(active?.matches('button, [role=button]')),
  };
}
