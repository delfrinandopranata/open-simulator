/**
 * Runs in the page, for `assertVoiceControl`: the controls that are called otherwise than the words that show on them or beside them, each as
 * `{ shown, name, at }`. The rule is WCAG 2.2, 2.5.3. Only `aria-label` and `aria-labelledby` can take the place of the words that show.
 */
export function misnamed() {
  const CONTROLS = 'a[href], button, summary, input:not([type=hidden]), select, textarea, [role=button], [role=link], [role=tab], [role=menuitem], [role=menuitemcheckbox], [role=menuitemradio], [role=checkbox], [role=radio], [role=switch], [role=option], [role=textbox], [role=searchbox]';
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const said = (el) => {
    const texts = words(el.getAttribute('aria-labelledby')).split(' ').filter(Boolean).map((id) => el.getRootNode().getElementById?.(id)).map((one) => one && (one.getAttribute('aria-label') ?? one.textContent));
    return words(texts.join(' ')) || words(el.getAttribute('aria-label'));
  };
  /** What is there for screen readers alone, in a box of one pixel or cut away. */
  const isCut = (el) => {
    const style = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    return (style.overflow !== 'visible' && (box.width <= 1 || box.height <= 1)) || /^rect\(0(px)?, 0(px)?, 0(px)?, 0(px)?\)|rect\(1px/.test(style.clip) || /inset\((50|100)%/.test(style.clipPath);
  };
  /** Fonts that draw a picture for a word, such as "shopping_cart". */
  const isPicture = (node, width) => {
    const style = getComputedStyle(node.parentElement);
    const text = node.data.trim();
    return /icon|symbol|awesome|glyph/i.test(style.fontFamily) || (text.length > 3 && !/\s/.test(text) && width < parseFloat(style.fontSize) * 1.3);
  };
  const shownIn = (top) => {
    let text = '';
    const walk = (el) => {
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || isCut(el) || el.matches('select, textarea, script, style, svg')) return;
      const isBlock = !/^(inline|contents)$/.test(getComputedStyle(el).display);
      if (isBlock) text += ' ';
      for (const node of (el.shadowRoot ?? el).childNodes) {
        if (node.nodeType === 1) walk(node);
        else if (node.nodeType === 3 && node.data.trim()) {
          const range = document.createRange();
          range.selectNodeContents(node);
          const { width, height } = range.getBoundingClientRect();
          text += width > 1 && height > 1 && !isPicture(node, width) ? node.data : ' ';
        } else if (node.nodeType === 3) text += ' ';
      }
      if (isBlock) text += ' ';
    };
    walk(top);
    return words(text);
  };
  const found = [];
  for (const el of within(document)) {
    if (!el.matches(CONTROLS) || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || el.closest('[aria-hidden=true], [inert]')) continue;
    // These show what was chosen, and not how they are called.
    if (el.matches('[role=combobox], [aria-haspopup=listbox]')) continue;
    const name = said(el);
    if (!name) continue;
    const isField = el.matches('input, select, textarea');
    const shown = isField ? (el.matches('[type=submit], [type=button], [type=reset]') ? words(el.value) : [...(el.labels ?? [])].map(shownIn).join(' ').trim()) : shownIn(el);
    const box = el.getBoundingClientRect();
    if (shown && box.width > 1 && box.height > 1) found.push({ shown, name, at: { x: Math.round(box.left + box.width / 2 + scrollX), y: Math.round(box.top + box.height / 2 + scrollY) } });
  }
  return found;
}
