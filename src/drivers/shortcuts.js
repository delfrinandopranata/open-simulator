/** All run in the page, for `assertShortcuts`, so each brings all that it needs. */

/** Starts to watch what changes on the page, for `keyHit`. What a clock or a picture changes until the first `settle` is passed over. */
export function watchChanges() {
  const quiet = new Set();
  const state = { isHit: false, isLearning: true };
  const hit = (node) => {
    if (state.isLearning) return void quiet.add(node);
    for (let at = node; at; at = at.parentNode ?? at.host) if (quiet.has(at)) return;
    state.isHit = true;
  };
  new MutationObserver((changes) => changes.forEach(({ target }) => hit(target))).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  addEventListener('focusin', () => { if (!state.isLearning) state.isHit = true; }, true);
  state.settle = () => { state.isLearning = false; };
  globalThis.__keys = state;
}

/** Whether something changed since the last look. */
export function keyHit() {
  const { isHit } = globalThis.__keys;
  globalThis.__keys.isHit = false;
  return isHit;
}

/** What has the focus, as a person would call it, and nothing for the page itself. */
export function inFocus() {
  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  if (!el || el === document.body || el === document.documentElement) return '';
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  return [el.ariaLabel, el.labels?.[0]?.innerText, el.placeholder, el.title, el.name, el.id, el.matches('input, textarea, [contenteditable]') ? '' : el.innerText, el.localName].map(words).find(Boolean).slice(0, 80);
}

/** Puts the cursor in the first field of this kind that shows, or nowhere with no kind. Resolves to whether there is one. */
export function cursorIn(kind) {
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const KINDS = {
    'a text field': (el) => el.matches('input:is([type=text], [type=search], [type=email], [type=tel], [type=url], [type=password], :not([type]))') && el.getRootNode() === document,
    'a larger text field': (el) => el.matches('textarea') && el.getRootNode() === document,
    'an editor': (el) => el.isContentEditable && !el.parentElement?.isContentEditable,
    'a list to choose from': (el) => el.matches('select'),
    'a field of a web component': (el) => el.matches('input:not([type=hidden], [type=checkbox], [type=radio], [type=button], [type=submit]), textarea') && el.getRootNode() !== document,
  };
  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  el?.blur?.();
  if (!kind) return Object.keys(KINDS).filter((name) => within(document).some((one) => KINDS[name](one) && !one.disabled && !one.readOnly && one.checkVisibility({ visibilityProperty: true })));
  const field = within(document).find((one) => KINDS[kind](one) && !one.disabled && !one.readOnly && one.checkVisibility({ visibilityProperty: true }));
  field?.focus();
  return Boolean(field);
}
