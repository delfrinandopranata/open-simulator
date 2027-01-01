/** Runs in the page, for `assertLimits`, so it brings all that it needs. */

/** What a field holds, the short texts around it and what screen readers hear of them. */
export function limitNow({ fields, i }) {
  /** How far from the field a counter can stand, in pixels, and how long a text can be that holds one. */
  const AWAY = 90;
  const SHORT = 120;
  const field = fields[i];
  const { el, isEditor } = field;
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const FIELDS = 'input, textarea, select, button, [contenteditable=""], [contenteditable=true], [contenteditable=plaintext-only]';
  const above = (at) => at.assignedSlot ?? at.parentElement ?? at.getRootNode().host;
  const isLive = (at) => {
    for (; at; at = above(at)) {
      const live = at.getAttribute('aria-live');
      if (live) return live !== 'off';
      if (at.localName === 'output' || ['status', 'alert', 'log'].includes(at.getAttribute('role'))) return true;
    }
    return false;
  };
  const box = el.getBoundingClientRect();
  const about = ['aria-describedby', 'aria-errormessage', 'aria-labelledby'].flatMap((name) => (el.getAttribute(name) ?? '').split(/\s+/)).map((id) => id && el.getRootNode().getElementById?.(id)).concat(...(el.labels ?? [])).filter(Boolean);
  const near = new Map();
  const live = [];
  const collect = (root) => {
    for (const at of root.querySelectorAll('*')) {
      if (at.shadowRoot) collect(at.shadowRoot);
      if (at.matches('[aria-live]:not([aria-live=off]), [role=status], [role=alert], [role=log], output')) live.push(words(at.textContent));
      if (at === el || at.matches('script, style, template, option') || el.contains(at) || ![...at.childNodes].some((node) => node.nodeType === 3 && node.data.trim())) continue;
      if (at.contains(el)) {
        // Only the words of its own, and not what the field holds.
        const own = words([...at.childNodes].filter((node) => node.nodeType === 3).map((node) => node.data).join(' '));
        if (own.length <= SHORT) near.set(at, own);
        continue;
      }
      // "0" and "/ 200" can stand in elements of their own.
      let whole = at;
      while (whole.parentElement && !whole.parentElement.matches('body, form, label, fieldset') && !whole.parentElement.contains(el) && !whole.parentElement.querySelector(FIELDS) && words(whole.parentElement.textContent).length <= SHORT) whole = whole.parentElement;
      const place = at.getBoundingClientRect(); // one that holds it can have no size
      if (place.width <= 1 || place.height <= 1 || place.bottom < box.top - AWAY || place.top > box.bottom + AWAY || place.right < box.left - AWAY || place.left > box.right + AWAY) continue;
      if (words(whole.textContent).length > SHORT || !at.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      near.set(whole, words(whole.textContent));
    }
  };
  collect(document);
  const value = isEditor ? el.innerText.replace(/\n$/, '') : el.value;
  return {
    value,
    isWhole: value.isWellFormed?.() ?? true,
    isWrong: el.validity?.valid === false || el.ariaInvalid === 'true',
    near: [...near].map(([at, text]) => ({ text, isHeard: isLive(at) || (!at.contains(el) && about.some((one) => one.contains(at) || at.contains(one))) })),
    live,
  };
}
