/** Runs in the page, for `assertServerChecks`, so it brings all that it needs. */

/**
 * The filled fields of the form that the button at this place sends, each with the values that the page itself would refuse there.
 * `given` holds more such values by the names of their fields, and `unknown` in the answer those names that no field has.
 */
export function rulesOf({ at, given = {} }) {
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const holds = (outer, el) => {
    for (let up = el; up; up = above(up)) if (up === outer) return true;
    return false;
  };
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  /** A label without the star or the colon at its end. */
  const bare = (text) => {
    let name = words(text);
    while (/[\s*:]$/.test(name)) name = name.slice(0, -1);
    return name;
  };
  const plain = (text) => bare(text).toLowerCase();
  const isField = (el) => el.matches('input:not([type=hidden], [type=submit], [type=button], [type=reset], [type=image], [type=file]), select, textarea') && !el.disabled;
  let opener = document.elementFromPoint(...at);
  for (let inner; (inner = opener?.shadowRoot?.elementFromPoint(...at)) && inner !== opener; ) opener = inner;
  opener = opener?.closest('button, a[href], input, [role=button]') ?? opener;
  const all = within(document).filter(isField);
  const writes = (el) => !/^(checkbox|radio)$/.test(el.type);
  let fields;
  if (opener?.form) fields = all.filter((el) => el.form === opener.form);
  else {
    let form = opener;
    while (form && !all.some((el) => writes(el) && holds(form, el))) form = above(form);
    fields = all.filter((el) => form && holds(form, el));
  }
  const byIds = (el) => (el.getAttribute('aria-labelledby') ?? '').split(/\s+/).map((id) => id && words(el.getRootNode().getElementById?.(id)?.textContent)).filter(Boolean).join(' ');
  // A list inside its label is no part of the words.
  const wordsOf = (label) => {
    const copy = label?.cloneNode(true);
    for (const el of copy?.querySelectorAll('select, textarea, script, style') ?? []) el.remove();
    return words(copy?.textContent);
  };
  const labelOf = (el) => (el.type === 'radio' && words(el.closest('fieldset')?.querySelector('legend')?.textContent)) || byIds(el) || words(el.getAttribute('aria-label')) || wordsOf(el.labels?.[0]) || words(el.placeholder) || el.name || el.id || el.localName;
  const names = Object.keys(given);
  const known = new Set();
  const found = [];
  for (const el of fields) {
    if (el.type === 'checkbox' || (el.type === 'radio' && !el.checked)) continue;
    const { value, type } = el;
    const label = bare(labelOf(el));
    const isChoice = el.localName === 'select' || type === 'radio';
    const wrong = [];
    const add = (kind, bad) => bad !== value && !wrong.some((one) => one.value === bad) && wrong.push({ kind, value: bad });
    for (const name of names) {
      if (![label, el.name, el.id].some((own) => own && plain(own) === plain(name))) continue;
      known.add(name);
      for (const bad of [given[name]].flat()) add('given', String(bad));
    }
    if (value !== '') {
      if (isChoice) add('choice', /^\d+$/.test(value) ? '999999999' : 'no-such-choice');
      if (el.required || el.getAttribute('aria-required') === 'true') add('empty', '');
      // No part of what was typed: reports hide it, and would not know a part of it.
      if (type === 'email') add('mail', value === 'nobody' ? 'no-address' : 'nobody');
      if (type === 'url') add('link', 'no link');
      if (el.maxLength > 0) {
        const more = Math.max(1, el.maxLength + 1 - value.length);
        add('long', `${(/^\d+$/.test(value) ? '1' : 'a').repeat(more)}${value}`);
      }
      if (el.minLength > 1 && value.length >= el.minLength) add('short', value.slice(0, el.minLength - 1));
      if (type === 'number' || type === 'range') {
        if (el.min !== '' && Number.isFinite(Number(el.min))) add('low', String(Number(el.min) - 1));
        if (el.max !== '' && Number.isFinite(Number(el.max))) add('high', String(Number(el.max) + 1));
      }
      if (type === 'date') {
        const beside = (day, by) => new Date(Date.parse(day) + by * 86_400_000).toISOString().slice(0, 10);
        if (!Number.isNaN(Date.parse(el.min))) add('low', beside(el.min, -1));
        if (!Number.isNaN(Date.parse(el.max))) add('high', beside(el.max, 1));
      }
      if (el.pattern && el.localName === 'input') {
        // The browser says itself what does not fit the pattern.
        const copy = el.cloneNode();
        const bad = [`${value}§`, '§'].find((one) => {
          copy.value = one;
          return copy.validity.patternMismatch;
        });
        if (bad) add('pattern', bad);
      }
    }
    found.push({ label, name: el.name, id: el.id, value, isSecret: type === 'password', isNumber: type === 'number' || type === 'range', wrong });
  }
  return { fields: found, unknown: names.filter((name) => !known.has(name)) };
}
