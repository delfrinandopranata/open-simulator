/** All run in the page, for `assertShowsPassword`, so each brings all that it needs. */

/** The password fields that show, each with what shows its text: a button with an eye, or a box such as "Show password". */
export function passwordFields() {
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const isSeen = (el) => {
    const box = el.getBoundingClientRect();
    return box.width > 1 && box.height > 1 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  };
  const SHOWS = /show|display|reveal|visib|unmask|toggle|\bview\b|\beye|eye\b|anzeigen|einblenden|afficher|mostrar|ver contraseña|tampilkan|lihat|mostra|tonen|表示|显示|표시/i;
  const signsOf = (el) => [el.ariaLabel, el.title, el.innerText, el.id, el.labels?.[0]?.innerText, ...[el, ...el.querySelectorAll('*')].map((one) => `${one.getAttribute('class') ?? ''} ${one.getAttribute('data-icon') ?? ''} ${one.getAttribute('data-testid') ?? ''} ${one.getAttribute('alt') ?? ''} ${one.localName === 'title' ? one.textContent : ''}`)].join(' ');
  const fields = within(document).filter((el) => el.matches('input[type=password]:not(:disabled, [readonly])') && isSeen(el));
  const isUsed = new Set();
  return fields.map((el) => {
    const frame = el.getBoundingClientRect();
    let eye;
    for (let box = above(el), n = 0; box && !eye && n < 6; box = above(box), n++) {
      const all = within(box.shadowRoot ?? box).filter((one) => one !== el && isSeen(one) && !isUsed.has(one));
      // A box for all fields of the form belongs to the last of them.
      const isShared = fields.some((other) => other !== el && box.contains(other));
      const taps = all.filter((one) => one.matches('button, [role=button], [role=switch], a, input[type=checkbox], input[type=button]') || (getComputedStyle(one).cursor === 'pointer' && getComputedStyle(one.parentElement ?? one).cursor !== 'pointer' && !one.matches('label, input')));
      const isOver = (one) => {
        const at = one.getBoundingClientRect();
        return at.top < frame.bottom && at.bottom > frame.top && at.left > frame.left + frame.width / 2 && at.left < frame.right + 60;
      };
      eye = taps.find((one) => isOver(one) && (SHOWS.test(signsOf(one)) || !(one.innerText ?? '').trim())) ?? (isShared ? undefined : taps.find((one) => SHOWS.test(signsOf(one)) && !/forg|vergess|oubli|olvid|lupa/i.test(signsOf(one))));
      if (box.localName === 'form') break;
    }
    if (eye) isUsed.add(eye);
    const names = [el.labels?.[0]?.innerText, el.ariaLabel, el.placeholder, el.name, el.id].map((text) => (text ?? '').replace(/\s+/g, ' ').trim());
    return { el, eye, box: above(el), before: el.value, text: names.find(Boolean) ?? '', isShown: false };
  });
}

/** Keeps forms from going out while the eye is tried, and notes that one would have. */
export function watchForms() {
  const seen = { sent: 0, refused: 0 };
  const stop = (name) => (event) => {
    seen[name] += 1;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  const handlers = { submit: stop('sent'), invalid: stop('refused') };
  for (const [name, handler] of Object.entries(handlers)) window.addEventListener(name, handler, true);
  return { seen, end: () => Object.entries(handlers).forEach(([name, handler]) => window.removeEventListener(name, handler, true)) };
}

/** How a field and its eye are now. `focus` and `bring` name the one to put the keyboard on or to bring into sight. */
export function passwordNow({ fields, i, focus, bring }) {
  const field = fields[i];
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  if (!field.el.isConnected) {
    // Some draw another field for the text that shows.
    const again = field.box.isConnected && field.box.querySelector('input[type=text], input[type=password]');
    if (!again) return { isGone: true };
    field.el = again;
  }
  const { el } = field;
  const frame = el.getBoundingClientRect();
  if (field.eye && !field.eye.isConnected && field.place) {
    // Some draw another picture for the other state.
    const [x, y] = [frame.x + field.place.x, frame.y + field.place.y];
    let other = el.getRootNode().elementFromPoint(x, y);
    while (other?.parentElement && !other.matches('button, [role=button], [role=switch], a') && getComputedStyle(other.parentElement).cursor === 'pointer') other = other.parentElement;
    if (other && other !== el && !other.contains(el)) field.eye = other;
  }
  const { eye } = field;
  const spot = eye?.getBoundingClientRect();
  if (eye?.isConnected) field.place = { x: spot.x + spot.width / 2 - frame.x, y: spot.y + spot.height / 2 - frame.y };
  if (!field.watch) {
    field.watch = new MutationObserver(() => { field.isShown ||= field.el.type !== 'password'; });
    field.watch.observe(el, { attributes: true, attributeFilter: ['type'] });
  }
  if (focus) field[focus].focus();
  if (focus === 'el') el.select();
  let at;
  if (bring) {
    const one = eye.matches('input[type=checkbox]') && eye.labels?.[0] && eye.getBoundingClientRect().width < 2 ? eye.labels[0] : eye;
    one.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    const box = one.getBoundingClientRect();
    at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }
  let active = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  const labelled = (eye?.getAttribute('aria-labelledby') ?? '').split(/\s+/).map((id) => id && eye.getRootNode().getElementById?.(id)?.textContent).join(' ');
  const name = eye && [labelled, eye.ariaLabel, eye.labels?.[0]?.innerText, eye.innerText, eye.querySelector('img[alt]')?.alt, eye.querySelector('svg[aria-label]')?.ariaLabel, eye.querySelector('svg title')?.textContent, eye.title].map(words).find(Boolean);
  return {
    at,
    isOpen: el.type !== 'password',
    wasOpen: field.isShown,
    value: el.value,
    capitals: !/^(off|none)$/.test(el.autocapitalize || el.form?.autocapitalize || ''),
    eye: eye && { name, state: ['aria-pressed', 'aria-checked', 'aria-expanded'].map((one) => eye.getAttribute(one)).join() + String(eye.checked), hasStop: eye.tabIndex >= 0, hasFocus: active === eye, isLink: eye.matches('a[href]') },
  };
}
