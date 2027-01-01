/** All run in the page, for `assertTyping` and `assertPastes`, so each brings all that it needs. */

/** The text fields of the page, for `fieldNow`, with what is known about each. */
export function typingFields() {
  const TEXT = ['text', 'email', 'tel', 'number', 'password', 'search', 'url'];
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const isAway = (el) => {
    const box = el.getBoundingClientRect();
    if (box.width <= 1 || box.height <= 1 || box.right + scrollX <= 0 || box.bottom + scrollY <= 0 || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return true;
    for (let at = el; at; at = above(at)) if (at.matches('[inert], [aria-hidden=true]')) return true;
    return false;
  };
  const els = [];
  const collect = (root) => {
    for (const el of root.querySelectorAll('*')) {
      const isField = el.matches('textarea, [contenteditable=""], [contenteditable=true], [contenteditable=plaintext-only]') || (el.localName === 'input' && TEXT.includes(el.type));
      if (isField && !el.matches(':disabled, [readonly], [aria-readonly=true], [aria-disabled=true]') && !isAway(el)) els.push(el);
      if (el.shadowRoot) collect(el.shadowRoot);
    }
  };
  collect(document);
  return els.map((el) => {
    const box = el.getBoundingClientRect();
    const names = [...[...(el.labels ?? [])].map((label) => label.innerText), el.ariaLabel, el.getAttribute('aria-labelledby')?.split(/\s+/).map((id) => el.getRootNode().getElementById?.(id)?.innerText).join(' '), el.placeholder, el.title, el.name, el.id].map(words);
    const isEditor = !('value' in el);
    const mark = el.id ? `#${el.id}` : el.name ? `[name=${el.name}]` : el.classList[0] ? `.${el.classList[0]}` : '';
    return {
      el,
      isEditor,
      text: names.find(Boolean) ?? '',
      tag: `<${el.localName}${mark}>`,
      room: el.maxLength > 0 ? el.maxLength : 1_000,
      limit: el.maxLength > 0 ? el.maxLength : undefined,
      type: el.type ?? 'text',
      place: { y: Math.round(box.y + scrollY), width: Math.round(box.width), height: Math.round(box.height) },
      names: names.filter(Boolean),
      fills: (el.getAttribute('autocomplete') ?? '').toLowerCase().split(/\s+/).filter(Boolean),
      isNumber: ['tel', 'number'].includes(el.type) || ['numeric', 'decimal', 'tel'].includes(el.inputMode),
      // Words with a space between them make no sense in these.
      isOneWord: ['email', 'url', 'password'].includes(el.type) || /user|mail|pass|code|zip|post|slug|url|link|domain|host|iban|coupon|voucher|handle|token|key|sku|phone|number|\bid\b|\btag/i.test(names.join(' ')),
      before: isEditor ? el.innerText.trim() : el.value,
    };
  });
}

/** Gives a field the focus with all that is in it chosen, or with the cursor `behind` its first letter. Resolves to false if it does not take it. */
export function focusField({ fields, i, behind }) {
  const { el, isEditor } = fields[i];
  if (!el.isConnected) return false;
  if (!behind) {
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    el.focus();
    if (isEditor) getSelection().selectAllChildren(el);
    else el.select();
  }
  let at = document.activeElement;
  while (at?.shadowRoot?.activeElement) at = at.shadowRoot.activeElement;
  if (at !== el) return false;
  if (!behind) return true;
  const place = el.value?.search(/[\p{L}\p{N}]/u) + 1;
  try {
    el.setSelectionRange(place, place);
    return true;
  } catch {
    return 'keys'; // fields for numbers and addresses do not tell where the cursor is
  }
}

/** Pastes a text into the field with the focus, as Ctrl+V does: the page gets it first, and can refuse it or write it itself. The clipboard stays as it is. */
export function pasteText(text) {
  let at = document.activeElement;
  while (at?.shadowRoot?.activeElement) at = at.shadowRoot.activeElement;
  const clipboardData = new DataTransfer();
  clipboardData.setData('text/plain', text);
  if (at.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, composed: true, clipboardData }))) document.execCommand('insertText', false, text);
}

/** What stands in a field, and whether it still has the focus. A page can draw it anew after each letter. */
export function fieldNow({ fields, i }) {
  const field = fields[i];
  let at = document.activeElement;
  while (at?.shadowRoot?.activeElement) at = at.shadowRoot.activeElement;
  const isAnew = !field.el.isConnected;
  if (isAnew && at?.localName === field.el.localName && at.name === field.el.name && at.type === field.el.type) field.el = at;
  const { el } = field;
  return { value: field.isEditor ? el.innerText.trim() : el.value, hasFocus: at === el, isAnew, isWrong: el.validity?.valid === false || el.ariaInvalid === 'true', isPassedOn: !isAnew && at !== el && fields.some((other) => other.el === at) };
}
