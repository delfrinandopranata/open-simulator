/** All run in the page, for `assertComposes`, so each brings all that it needs. */

/** The field that has the focus. */
export function fieldInUse() {
  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return el && (el.isContentEditable || el.matches('input, textarea')) ? el : null;
}

/** What the field holds, and how often the word stands elsewhere on the page. A field that was drawn anew is the one that has the focus now. */
export function composedNow(field, word) {
  const active = () => {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    return el;
  };
  const textOf = (el) => (el?.isContentEditable ? el.innerText : (el?.value ?? '')).replace(/[\u200b\ufeff]/g, '').trim();
  const at = field.isConnected ? field : active();
  const count = (text) => text.split(word).length - 1;
  return { value: textOf(at), shown: count(document.body.innerText) - (at?.isContentEditable ? count(at.innerText) : 0), isThere: field.isConnected };
}
