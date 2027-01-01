/** All run in the page, for `assertAutofills`, so each brings all that it needs. */

/** The fields of the page that a browser could fill in, by the form that they are in, and the button that sends each form. */
export function fillable() {
  const TEXT = ['text', 'email', 'tel', 'password', 'select-one', 'textarea'];
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const isAway = (el) => {
    const box = el.getBoundingClientRect();
    if (box.width <= 1 || box.height <= 1 || box.right + scrollX <= 0 || box.bottom + scrollY <= 0 || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return true;
    for (let at = el; at; at = above(at)) if (at.matches('[inert], [aria-hidden=true]')) return true;
    return false;
  };
  const els = [];
  const buttons = [];
  const collect = (root) => {
    for (const el of root.querySelectorAll('*')) {
      if (el.matches('input, textarea, select') && TEXT.includes(el.type) && !el.matches(':disabled, [readonly], [role=combobox]') && !isAway(el)) els.push(el);
      if (el.matches('button, input[type=submit], input[type=image], [role=button]') && !isAway(el)) buttons.push(el);
      if (el.shadowRoot) collect(el.shadowRoot);
    }
  };
  collect(document);
  const boxOf = (el) => {
    if (el.form) return el.form;
    let box = above(el);
    while (box && box !== document.body && !buttons.some((button) => box.contains(button))) box = above(box);
    return box ?? document.body;
  };
  const boxes = [];
  const list = els.map((el) => {
    const box = boxOf(el);
    if (!boxes.includes(box)) boxes.push(box);
    const label = [...(el.labels ?? [])].map((each) => [...each.childNodes].filter((node) => node !== el).map((node) => node.textContent).join(' ')).join(' ');
    const names = [label, el.ariaLabel, el.getAttribute('aria-labelledby')?.split(/\s+/).map((id) => el.getRootNode().getElementById?.(id)?.innerText).join(' '), el.placeholder, el.name, el.id].map(words).filter(Boolean);
    const mark = el.id ? `#${el.id}` : el.name ? `[name=${el.name}]` : el.classList[0] ? `.${el.classList[0]}` : '';
    return { el, form: boxes.indexOf(box), type: el.type, names, text: names[0] ?? '', tag: `<${el.localName}${mark}>`, room: el.maxLength > 0 ? el.maxLength : 1_000, fills: (el.getAttribute('autocomplete') ?? '').toLowerCase().split(/\s+/).filter(Boolean) };
  });
  const sends = boxes.map((box) => {
    const its = buttons.filter((button) => button.form === box || box.contains(button));
    return its.findLast((button) => button.form && /^(submit|image)$/.test(button.type)) ?? (its.length === 1 ? its[0] : undefined);
  });
  return { list, sends, errors: [] };
}

/**
 * Fills in several fields at once as Chromium does, with the events that it sends, whose `keydown` names no key. The first has the focus, since
 * somebody chose the address there, and loses it in the end.
 * `fills` holds for each the texts to try, of which a list of choices takes the first that it has. With `isMissing`, a list that holds one of them stays as it is. Resolves to which were filled in.
 */
export async function fillIn({ fields: { list, errors }, fills, isMissing }) {
  const plain = (text) => text.trim().toLowerCase();
  const note = (event) => errors.push(String(event.message ?? event.error ?? 'error'));
  addEventListener('error', note);
  const done = [];
  try {
    for (const { i, texts } of fills) {
      const { el } = list[i];
      if (!el.isConnected || el.disabled) continue;
      let value = texts[0];
      if (el.localName === 'select') {
        const fits = texts.flatMap((text) => [...el.options].filter((option) => [option.value, option.text].some((each) => plain(each) === plain(text))));
        value = fits[0]?.value;
        if (value === undefined || (isMissing && fits.some((option) => option.selected))) continue;
      } else if (el.maxLength > 0) value = value.slice(0, el.maxLength);
      // What a script sends runs at once; what the browser sends lets promises run between two events.
      const send = async (event) => {
        el.dispatchEvent(event);
        await undefined;
      };
      if (!done.length && !isMissing) el.focus();
      const hasFocus = el.matches(':focus');
      if (!hasFocus) await send(new FocusEvent('focus', { composed: true }));
      const key = (name) => el.localName !== 'select' && send(new Event(name, { bubbles: true, composed: true }));
      await key('keydown');
      // Past the setters of frameworks such as React, which would take the value for their own.
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, value);
      await send(new Event('input', { bubbles: true, composed: true }));
      await send(new Event('change', { bubbles: true }));
      await key('keyup');
      if (!hasFocus) await send(new FocusEvent('blur', { composed: true }));
      done.push(i);
    }
    await new Promise((resolve) => setTimeout(resolve, 100)); // nobody leaves a field at once
    if (done.length && !isMissing) list[done[0]].el.blur();
  } finally {
    removeEventListener('error', note);
  }
  return done;
}

/** How the fields and the button of one form are now. A page can draw a field anew, and then the one with the same name counts. */
export function autofilled({ fields: { list, sends, errors }, form }) {
  for (const field of list) {
    if (field.el.isConnected) continue;
    const { id, name, localName } = field.el;
    field.el = [...document.querySelectorAll(localName)].find((el) => (id && el.id === id) || (name && el.name === name)) ?? field.el;
  }
  const isOff = (el) => Boolean(el?.isConnected) && el.matches(':disabled, [aria-disabled=true]');
  return {
    fields: list.map(({ el }) => ({ value: el.localName === 'select' ? (el.selectedOptions[0]?.text.trim() ?? '') : el.value, isWrong: el.ariaInvalid === 'true', isThere: el.isConnected })),
    isOff: isOff(sends[form]),
    button: (sends[form]?.innerText || sends[form]?.value || sends[form]?.ariaLabel || '').trim(),
    errors,
  };
}
