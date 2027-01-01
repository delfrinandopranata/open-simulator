/** All run in the page, for `assertDecimals`, so each brings all that it needs. */

/** What the field is, and the first of these amounts that it has room for. */
export function amountField(field, amounts) {
  const isNumber = field.type === 'number';
  const step = Number(field.step);
  const fits = (amount) => {
    if (field.maxLength > 0 && amount.length > field.maxLength) return false;
    if (!isNumber) return true;
    const copy = field.cloneNode();
    copy.value = amount;
    // A field for whole numbers is found later. One that goes in halves is right to refuse 10.05.
    return !copy.validity.rangeOverflow && !copy.validity.rangeUnderflow && !(step % 1 && copy.validity.stepMismatch);
  };
  return { isNumber, amount: amounts.find(fits), keys: field.inputMode || (field.type === 'tel' ? 'tel' : ''), isIPhone: /iPhone/.test(navigator.userAgent), group: new Intl.NumberFormat(navigator.language).formatToParts(1e6).find(({ type }) => type === 'group')?.value, language: navigator.language, value: field.value ?? field.innerText };
}

/** What the field holds, whether the page says that it is wrong, and each text of the page outside of fields. */
export function amountNow(field) {
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const lines = [];
  const collect = (root) => {
    for (const el of root.querySelectorAll('*')) {
      if (el.shadowRoot) collect(el.shadowRoot);
      if (el === field || el.matches('script, style, template, noscript, option, textarea, [contenteditable=true]') || ![...el.childNodes].some((node) => node.nodeType === 3 && node.data.trim())) continue;
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      // "Total" and "12.50" can stand in elements of their own.
      lines.push(words(el.innerText).slice(0, 200));
    }
  };
  collect(document);
  const { validity } = field;
  return {
    value: field.value ?? field.innerText,
    isWhole: !!validity?.stepMismatch,
    isWrong: field.ariaInvalid === 'true' || (validity?.valid === false && !validity.stepMismatch && !validity.valueMissing),
    lines,
  };
}
