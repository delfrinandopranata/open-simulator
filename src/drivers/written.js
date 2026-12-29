/**
 * Runs in the page: every text that people see or that a screen reader says, as `{text, at}`, also below the screen.
 * `place` names one that does not show as words, `isField` stands on what a field holds, `isControl` on the
 * words of a button or a label, and `isFixed` on what the page itself says is not to be translated. Code is left out, because
 * there `undefined` and `{{name}}` are meant.
 */
export function written() {
  const CODE = 'pre, code, kbd, samp, var, svg, script, style, noscript, template, [contenteditable]:not([contenteditable="false"]), .monaco-editor, .cm-editor, .CodeMirror, .ace_editor';
  const SAID = { 'aria-label': 'the label', alt: 'the alt text', title: 'the title' };
  const SPLIT = '\u0001';
  const found = [];
  const shows = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true });
  const CONTROL = 'button, label, legend, th, nav a, input, textarea, [role="button"], [role="tab"], [role="menuitem"], [role="switch"], [role="checkbox"], [role="radio"]';
  /** A part in a language of its own, such as a quote or the name of a language in a list of them, stays as it is. */
  const isFixed = (el) => {
    const said = el.closest('[translate], .notranslate');
    if (said && (said.matches('.notranslate') || said.getAttribute('translate') === 'no')) return true;
    const part = el.closest('[lang]');
    return Boolean(part && part !== document.documentElement && part !== document.body);
  };
  const add = (el, text, more) => {
    if (!text?.trim()) return;
    const box = el.getBoundingClientRect();
    found.push({ text, at: { x: box.left + box.width / 2, y: box.top + box.height / 2 }, ...(el.closest(CONTROL) && { isControl: true }), ...(isFixed(el) && { isFixed: true }), ...more });
  };
  const visit = (root) => {
    for (const el of root.querySelectorAll('*')) {
      if (el.shadowRoot) visit(el.shadowRoot);
      if (el.localName === 'head' || el.closest('head') || el.closest(CODE) || !shows(el)) continue;
      const nameOf = (what) => `${what} of <${el.localName}${el.id ? ` id="${el.id}"` : ''}>`;
      for (const [name, what] of Object.entries(SAID)) add(el, el.getAttribute(name), { place: nameOf(what) });
      if (el.matches('input, textarea')) {
        if (el.matches('[type=submit], [type=button], [type=reset]')) add(el, el.value);
        else if (!el.matches('[type=password], [type=hidden], [type=checkbox], [type=radio], [type=file]')) add(el, el.value, { isField: true });
        add(el, el.placeholder, { place: nameOf('the hint') });
        continue;
      }
      if (el.localName === 'option' && !el.closest('select')) continue;
      // React writes "Hello " and the name as two pieces of text.
      let words = '';
      for (const node of el.childNodes) {
        if (node.nodeType === Node.TEXT_NODE) words += node.data;
        else if (node.nodeType === Node.ELEMENT_NODE) words += SPLIT;
      }
      for (const line of words.split(SPLIT)) add(el, line);
    }
  };
  visit(document);
  return found;
}
