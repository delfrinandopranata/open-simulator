/** Runs in the page, for `assertSelectable`: marks what people copy from it, such as numbers, codes and longer texts, and says what would be on their clipboard. The clipboard stays as it is. */
export function selectHere(most) {
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  // IBANs, order and parcel numbers, keys and codes: in one piece or in groups, and with at least four digits.
  const NUMBER = /^[#№]?[\p{Lu}\d][\p{L}\d]*(?:[ \u00a0\u00ad\u200b\u2060._/-]{1,2}[\p{L}\d]{1,40}){0,12}$/u;
  const LONE = /^(?:\S{1,64}@[\w.-]{3,80}|https?:\/\/\S{4,300}|\+?\(?\d[\d\s()/.-]{6,24}\d)$/;
  const DATE = /\d{1,4}[./-]\d{1,2}[./-]\d{1,4}(?!\d)|\d{1,2}:\d{2}|[\p{L}.]{3,12} \d{1,2},? \d{4}|\d{1,2}\.? [\p{L}.]{3,12} \d{4}/gu;
  const isDate = (text) => text.replace(DATE, '').replace(/\D/g, '').length < 4;
  const kindOf = (el, text) => {
    if (el.matches('pre')) return 'code';
    if (el.matches('code') && text.length >= 6) return 'code';
    if (LONE.test(text) && !isDate(text)) return 'number';
    if (text.length <= 60 && (text.match(/\d/g) ?? []).length >= 4 && NUMBER.test(text) && !isDate(text) && text.replace(/\D/g, '').length >= text.replace(/[^\p{L}]/gu, '').length / 2) return 'number';
    return text.length > 80 ? 'text' : undefined;
  };
  const found = [];
  for (const el of document.querySelectorAll('body *')) {
    if (el.matches('script, style, noscript, template, svg *') || el.closest('button, [role=button], [role=tab], [role=menuitem], summary, label, select, textarea, [contenteditable], [aria-hidden=true], [inert]')) continue;
    if (found.some((one) => one.el.contains(el))) continue;
    if (!el.matches('pre') && ![...el.childNodes].some((node) => node.nodeType === 3 && words(node.data))) continue;
    if (!el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
    const text = words(el.innerText);
    const kind = kindOf(el, text);
    if (kind) found.push({ el, kind, text });
  }
  const order = ['number', 'code', 'text'];
  const tried = found.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind)).slice(0, most);
  const selection = getSelection();
  const before = selection.rangeCount ? selection.getRangeAt(0) : undefined;
  const path = (el) => `${el.localName}${el.id ? `#${el.id}` : el.classList[0] ? `.${el.classList[0]}` : ''}`;
  const results = tried.map(({ el, kind, text }) => {
    const isStopped = !el.dispatchEvent(new Event('selectstart', { bubbles: true, cancelable: true }));
    selection.selectAllChildren(el);
    const selected = selection.toString();
    let barrier;
    if (!words(selected)) {
      // The outermost one is where the line stands.
      for (let at = el; at; at = at.parentElement) if (getComputedStyle(at).userSelect === 'none' || getComputedStyle(at).webkitUserSelect === 'none') barrier = path(at);
      return { kind, text, isStopped: !barrier, barrier };
    }
    const event = new ClipboardEvent('copy', { clipboardData: new DataTransfer(), bubbles: true, cancelable: true });
    // A browser that gives such an event no clipboard would break the script that hears it.
    if (event.clipboardData) el.dispatchEvent(event);
    const copied = event.defaultPrevented ? event.clipboardData.getData('text/plain') : getSelection().toString();
    return { kind, text, isStopped, selected, copied };
  });
  selection.removeAllRanges();
  if (before) selection.addRange(before);
  return { results, more: found.length - tried.length };
}
