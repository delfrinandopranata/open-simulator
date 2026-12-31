/** All run in the page, for `assertExplains`, so each brings all that it needs. */

/** Before the tap: listen for what the browser itself refuses. The page can prevent that, and then says it in its own way. */
export function hearRefusals([x, y]) {
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  let hit = document.elementFromPoint(x, y);
  for (let inner; (inner = hit?.shadowRoot?.elementFromPoint(x, y)) && inner !== hit; ) hit = inner;
  const opener = hit?.closest('button, a[href], input, [role=button]') ?? hit;
  const state = { opener, refusals: [] };
  for (const el of within(document)) if (el.willValidate) el.addEventListener('invalid', (event) => state.refusals.push(event));
  return state;
}

/** The field that the browser itself refuses first, or nothing. It tells people so, unless it cannot show that field. */
export function refusedByBrowser({ refusals }) {
  const event = refusals.find(({ defaultPrevented }) => !defaultPrevented);
  if (!event) return undefined;
  const el = event.target;
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const box = el.getBoundingClientRect();
  const isHidden = !el.checkVisibility({ visibilityProperty: true }) || (!box.width && !box.height);
  return { text: words(el.getAttribute('aria-label')) || words(el.labels?.[0]?.innerText) || words(el.placeholder) || el.name || el.localName, message: words(el.validationMessage), isHidden };
}

/**
 * The fields and the texts of the page. With a place to tap, the fields are those of the form that this button belongs to.
 * Without one they are all, and `before` is what this told then: the texts that came since are the messages.
 */
export function formNow({ at, before }) {
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const holds = (outer, el) => {
    for (let up = el; up; up = above(up)) if (up === outer) return true;
    return false;
  };
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const all = within(document);
  const shows = (el) => {
    const box = el.getBoundingClientRect();
    return box.width > 1 && box.height > 1 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  };
  const byIds = (el, name) => (el.getAttribute(name) ?? '').split(/\s+/).map((id) => id && words(el.getRootNode().getElementById?.(id)?.textContent)).filter(Boolean).join(' ');

  const FIELDS = 'input:not([type=hidden], [type=submit], [type=button], [type=reset], [type=image]), select, textarea, [contenteditable=""], [contenteditable=true], [role=textbox], [role=combobox], [role=checkbox], [role=radiogroup], [role=spinbutton]';
  // The box of a drawn check box is there but not to be seen, so what a field looks like does not count.
  const isField = (el) => el.matches(FIELDS) && el.checkVisibility({ visibilityProperty: true }) && !el.closest('[aria-hidden=true]') && !(el.type === 'radio' && el.closest('[role=radiogroup]'));
  let fields = all.filter(isField);
  let opener;
  if (at) {
    opener = document.elementFromPoint(...at);
    for (let inner; (inner = opener?.shadowRoot?.elementFromPoint(...at)) && inner !== opener; ) opener = inner;
    opener = opener?.closest('button, a[href], input, [role=button]') ?? opener;
    let form = opener?.form ?? opener;
    // Without a <form>, a box to tick can stand right beside the button, such as "Show password". The fields to write in are what counts.
    const isBox = (el) => /^(checkbox|radio)$/.test(el.type ?? '') || el.matches('[role=checkbox], [role=radiogroup]');
    const counts = opener?.form || fields.every(isBox) ? () => true : (el) => !isBox(el);
    while (form && !fields.some((el) => el !== opener && counts(el) && holds(form, el))) form = above(form);
    fields = fields.filter((el) => form && holds(form, el));
  }
  const count = {};
  const told = fields.map((el) => {
    const labels = words([...(el.labels ?? [])].map((label) => label.innerText).join(' '));
    const label = words(el.getAttribute('aria-label')) || byIds(el, 'aria-labelledby') || labels || words(el.placeholder) || el.getAttribute('name') || el.localName;
    const name = el.getAttribute('name') || el.id || label;
    const isChoice = el.type === 'radio' || el.type === 'checkbox';
    count[name] = (count[name] ?? 0) + 1;
    return {
      el,
      label,
      key: el.type === 'radio' ? `${name} ${el.value}` : `${name} ${count[name]}`,
      group: el.type === 'radio' ? `radio ${name}` : `${name} ${count[name]}`,
      // Pages empty a password on purpose, and no page can fill in a file again.
      value: isChoice ? (el.checked ? 'on' : '') : /password|file/.test(el.type) || /one-time-code/.test(el.autocomplete) ? '' : (el.value ?? words(el.innerText)),
      isInvalid: el.getAttribute('aria-invalid') === 'true',
      says: [byIds(el, 'aria-describedby'), byIds(el, 'aria-errormessage'), byIds(el, 'aria-labelledby'), labels, words(el.closest('fieldset')?.querySelector('legend')?.innerText), byIds(el.closest('fieldset') ?? el, 'aria-describedby')].join(' '),
    };
  });

  const ownText = (el) => words([...el.childNodes].filter((node) => node.nodeType === 3).map((node) => node.data).join(' '));
  const inButton = (el) => el.closest('button, [role=button], option, select, textarea, script, style, noscript, title, [contenteditable]');
  const written = all.filter((el) => /\p{L}{2}|\p{Lo}/u.test(ownText(el)) && !inButton(el) && shows(el));
  const texts = written.map(ownText);
  if (!before) return { fields: told.map(({ el, ...field }) => field), texts, address: location.href };

  const known = new Map();
  for (const text of before.texts) known.set(text, (known.get(text) ?? 0) + 1);
  let fresh = written.filter((el, i) => {
    const left = known.get(texts[i]) ?? 0;
    if (left) known.set(texts[i], left - 1);
    return !left;
  });
  fresh = fresh.filter((el) => !fresh.some((other) => other !== el && holds(other, el)));

  const keys = new Set(before.fields.map(({ key }) => key));
  const mine = told.filter(({ key }) => keys.has(key));
  let focus = document.activeElement;
  while (focus?.shadowRoot?.activeElement) focus = focus.shadowRoot.activeElement;
  if (focus === document.body || focus === document.documentElement) focus = null;
  const LIVE = '[role=alert], [role=status], [role=log], [aria-live=polite], [aria-live=assertive], output';
  const spoken = all.filter((el) => el.matches(LIVE) && el.getAttribute('aria-live') !== 'off').map((el) => words(el.innerText) + words(el.textContent));
  const focused = told.find(({ el }) => el === focus);

  const describe = (el) => {
    const text = words(el.innerText);
    const box = el.getBoundingClientRect();
    // The field that it stands at: the only one in the smallest box around both.
    let up = above(el);
    while (up && !mine.some((field) => holds(up, field.el))) up = above(up);
    const near = mine.filter((field) => up && holds(up, field.el));
    const field = new Set(near.map(({ group }) => group)).size === 1 ? near[0] : undefined;
    const isLive = spoken.some((said) => said.includes(text)) || Boolean(el.closest(LIVE));
    return {
      text,
      side: box.bottom <= 0 ? 'above' : box.top >= innerHeight ? 'below' : '',
      isLive,
      isHeard: isLive || Boolean(focused?.says.includes(text)) || Boolean(focus && holds(focus, el)),
      field: field?.label,
      isTied: isLive || near.some(({ says }) => says.includes(text)),
    };
  };
  /** Some say it as soon as a field is left, so it stood there before the tap. */
  const isRed = (el) => {
    const [r, g, b] = (getComputedStyle(el).color.match(/[\d.]+/g) ?? []).map(Number);
    return r > 120 && r > 1.6 * Math.max(g, b);
  };
  const invalid = mine.filter(({ isInvalid }) => isInvalid);
  const old = fresh.length ? [] : written.filter((el) => isRed(el) || invalid.some((field) => byIds(field.el, 'aria-errormessage').includes(ownText(el))));
  const values = new Map(mine.map(({ key, value }) => [key, value]));
  return {
    isGone: !mine.length,
    messages: fresh.map(describe),
    earlier: old.map((el) => words(el.innerText)),
    focused: mine.find(({ el }) => el === focus)?.label,
    marked: invalid.map(({ label }) => label),
    emptied: before.fields.filter(({ key, value }) => value && values.get(key) === '').map(({ label }) => label),
    address: location.href,
  };
}
