/** Runs in the page, for `assertSaves` and `assertNoOverwrite`, so it brings all that it needs. */

/**
 * What stands in the fields of the page, and all of its text. With a place to tap, the fields are only those of the form
 * that this button belongs to. A field to `show` is scrolled to, and `place` is where it is then. Fields for passwords and files are left out: no page shows again what was in them.
 */
export function savedFields({ at, show } = {}) {
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const holds = (outer, el) => {
    for (let up = el; up; up = above(up)) if (up === outer) return true;
    return false;
  };
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const bare = (text) => {
    let name = words(text);
    while (/[\s*:]$/.test(name)) name = name.slice(0, -1);
    return name;
  };
  const FIELDS = 'input:not([type=hidden], [type=submit], [type=button], [type=reset], [type=image], [type=file], [type=password], [type=search]), select, textarea, [contenteditable=""], [contenteditable=true], [role=switch], [role=checkbox]';
  const isBox = (el) => /^(checkbox|radio)$/.test(el.type ?? '') || el.matches('[role=switch], [role=checkbox]');
  const all = within(document).filter((el) => el.matches(FIELDS));
  let fields = all;
  if (at) {
    let opener = document.elementFromPoint(...at);
    for (let inner; (inner = opener?.shadowRoot?.elementFromPoint(...at)) && inner !== opener; ) opener = inner;
    opener = opener?.closest('button, a[href], input, [role=button]') ?? opener;
    if (opener?.form) fields = all.filter((el) => el.form === opener.form || holds(opener.form, el));
    else {
      // Without a <form>, a box to tick can stand right beside the button.
      const counts = all.every(isBox) ? () => true : (el) => !isBox(el);
      let form = opener;
      while (form && !all.some((el) => counts(el) && holds(form, el))) form = above(form);
      fields = all.filter((el) => form && holds(form, el));
    }
  }
  // A list inside its label is no part of the words.
  const wordsOf = (label) => {
    const copy = label?.cloneNode(true);
    for (const el of copy?.querySelectorAll('select, textarea, script, style') ?? []) el.remove();
    return bare(copy?.textContent);
  };
  const byIds = (el) => bare((el.getAttribute('aria-labelledby') ?? '').split(/\s+/).map((id) => id && el.getRootNode().getElementById?.(id)?.textContent).filter(Boolean).join(' '));
  const nameOf = (el) => byIds(el) || bare(el.getAttribute('aria-label')) || wordsOf(el.labels?.[0]) || bare(el.placeholder) || (el.matches('[role]') && bare(el.textContent)) || el.name || el.id || el.localName;
  /** What a person can write there: words, a number, or nothing that is easy to guess. */
  const takesOf = (el) => {
    if (el.getAttribute('pattern') || el.getAttribute('list') || el.matches('[role=combobox], [aria-autocomplete]')) return '';
    if (el.localName === 'textarea' || el.isContentEditable) return 'lines';
    return { text: 'words', number: 'number' }[el.localName === 'input' && el.type] ?? '';
  };
  const seen = {};
  let place;
  const found = [];
  const groups = new Set();
  for (const el of fields) {
    let one;
    if (el.type === 'radio') {
      const group = all.filter((other) => other.type === 'radio' && other.name === el.name && other.form === el.form);
      if (!el.name || groups.has(group[0])) continue;
      groups.add(group[0]);
      const chosen = group.find((other) => other.checked);
      one = { label: bare(el.closest('fieldset')?.querySelector('legend')?.textContent) || el.name, kind: 'choice', value: chosen ? nameOf(chosen) : '' };
    } else if (isBox(el)) one = { label: nameOf(el), kind: 'box', value: (el.localName === 'input' ? el.checked : el.ariaChecked === 'true') ? 'on' : 'off' };
    else if (el.localName === 'select') one = { label: nameOf(el), kind: 'choice', value: [...el.selectedOptions].filter((option) => option.value !== '').map((option) => words(option.textContent)).join(', ') };
    else one = { label: nameOf(el), kind: 'text', value: el.localName === 'input' || el.localName === 'textarea' ? el.value : el.innerText };
    // The label finds it again. An id can be made up anew each time.
    const key = `${one.kind} ${one.label}`;
    seen[key] = (seen[key] ?? 0) + 1;
    if (show && show.kind === one.kind && show.label === one.label && show.nth === seen[key]) {
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      const { x, y, width, height } = el.getBoundingClientRect();
      place = [x + width / 2, y + height / 2];
    }
    found.push({ ...one, name: el.getAttribute('name') ?? '', nth: seen[key], isOff: el.disabled === true || el.readOnly === true, takes: takesOf(el), most: el.maxLength > 0 ? el.maxLength : 0, max: el.max ?? '' });
  }
  // What a list offers is no sign that it was chosen.
  const shown = [document, ...within(document).map((el) => el.shadowRoot).filter(Boolean)].flatMap((root) => {
    const texts = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node; (node = walker.nextNode()); ) {
      const parent = node.parentElement;
      if (words(node.data) && parent && !parent.closest('script, style, noscript, template, select, datalist, textarea') && parent.checkVisibility({ visibilityProperty: true })) texts.push(node.data);
    }
    return texts;
  });
  return { fields: found, text: words(shown.join(' ')), place };
}
