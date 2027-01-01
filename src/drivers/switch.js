/** Both run in the page, for `assertSwitch`, so each brings all that it needs. */

/** The switch at this place, or the one that the words there belong to. */
export function switchAt([x, y]) {
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const SWITCH = 'input[type=checkbox], [role=switch], [role=checkbox], [role=menuitemcheckbox], [aria-pressed]';
  let hit = document.elementFromPoint(x, y);
  for (let inner; (inner = hit?.shadowRoot?.elementFromPoint(x, y)) && inner !== hit; ) hit = inner;
  let el;
  for (let box = hit; box && !el; box = above(box)) {
    if (box.matches(SWITCH)) el = box;
    else if (box.localName === 'label' && box.control?.matches(SWITCH)) el = box.control;
    else if (box.shadowRoot?.querySelectorAll(SWITCH).length === 1) el = box.shadowRoot.querySelector(SWITCH);
  }
  // Some libraries hide a real checkbox, for the form only, beside what people use.
  if (el?.type === 'checkbox' && el.matches('[aria-hidden=true], [tabindex="-1"]')) el = (el.closest('label') ?? el.parentElement).querySelector('[role=switch], [role=checkbox]') ?? el;
  if (!el) for (el = hit; el && !el.matches('button, a[href], [role=button], [tabindex], label') && above(el); ) el = above(el);
  if (el?.localName === 'html' || el?.localName === 'body') el = hit;
  const isSwitch = Boolean(el?.matches(SWITCH));
  // What it looks like can be drawn on a box around the real one, which is often hidden.
  const around = isSwitch ? (el.closest('label') ?? el.labels?.[0] ?? el.parentElement) : el;
  const { id, localName } = el;
  const text = (around.innerText ?? '').trim();
  return { el, around, id, localName, text };
}

/** Whether it is on, as screen readers hear it, how it looks, and where it is. `focus` puts the keyboard on it. */
export function switchNow(state, { focus } = {}) {
  if (!state.el.isConnected) {
    const again = [...document.querySelectorAll(state.localName)].find((el) => (state.id && el.id === state.id) || (state.text && (el.closest('label') ?? el).innerText?.trim() === state.text));
    if (!again) return { isGone: true };
    state.around = state.around === state.el ? again : (again.closest('label') ?? again.labels?.[0] ?? again.parentElement);
    state.el = again;
  }
  const { el, around } = state;
  if (focus) el.focus();
  const said = el.type === 'checkbox' ? String(el.checked) : ['aria-checked', 'aria-pressed'].map((name) => el.getAttribute(name)).find((value) => value !== null);
  const looks = [around, ...around.querySelectorAll('*')].slice(0, 40).flatMap((one) => {
    const box = one.getBoundingClientRect();
    const frame = around.getBoundingClientRect();
    const style = getComputedStyle(one);
    return [Math.round(box.x - frame.x), Math.round(box.y - frame.y), style.backgroundColor, style.backgroundImage.slice(0, 80), style.fill, one.getAttribute('d')?.slice(0, 40), one === around ? '' : style.opacity];
  }).join();
  const name = [el.ariaLabel, around.innerText].join(' ');
  let active = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  let kept = '';
  try {
    kept = JSON.stringify([Object.entries(localStorage), document.cookie]);
  } catch {
    // a page from a file, or one that may not keep anything
  }
  return { on: said === undefined ? undefined : said === 'true', looks, name, kept, hasStop: el.tabIndex >= 0, hasFocus: active === el, isOff: el.matches(':disabled, [aria-disabled=true]') };
}
