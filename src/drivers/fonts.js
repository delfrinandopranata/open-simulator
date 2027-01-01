/** Runs in the page, for `assertFonts`, so it brings all that it needs: each text that shows, and each icon that is a letter of a font, with the font that it waits for. */
export function textsWithFonts() {
  const plain = (name) => name.trim().replace(/^["']|["']$/g, '');
  const faces = new Map();
  for (const face of document.fonts) {
    const family = plain(face.family);
    faces.set(family.toLowerCase(), [...(faces.get(family.toLowerCase()) ?? []), face]);
  }
  /** The first font of the page in this list, and how far it is. */
  const fontOf = (style) => {
    for (const name of style.fontFamily.split(',').map(plain)) {
      const all = faces.get(name.toLowerCase());
      if (!all) continue;
      const has = (status) => all.some((face) => face.status === status);
      const status = ['loaded', 'loading', 'error'].find(has) ?? 'unloaded';
      return { family: plain(all[0].family), status, waits: all.some((face) => face.status === 'loading' && /^(auto|block)$/.test(face.display)) };
    }
    return {};
  };
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const PRIVATE = /[\u{E000}-\u{F8FF}\u{F0000}-\u{10FFFD}]/u; // what no script of the world uses, so icon fonts do
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const seen = [];
  for (const el of document.body ? [document.body, ...within(document)] : []) {
    if (el.matches('script, style, noscript, template, option') || !el.checkVisibility?.({ visibilityProperty: true, opacityProperty: true })) continue;
    const box = el.getBoundingClientRect();
    if (box.width < 3 || box.height < 3 || box.right <= 0) continue; // for screen readers only, or off the screen
    const style = getComputedStyle(el);
    const nodes = [...el.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE && node.data.trim());
    const own = words(nodes.map((node) => node.data).join(' '));
    for (const pseudo of ['::before', '::after']) {
      const drawn = getComputedStyle(el, pseudo);
      if (drawn.display !== 'none' && PRIVATE.test(drawn.content)) seen.push({ isIcon: true, ...fontOf(drawn), ...ownerOf(el) });
    }
    if (!own) continue;
    if (PRIVATE.test(own)) {
      seen.push({ isIcon: true, ...fontOf(style), ...ownerOf(el) });
      continue;
    }
    const range = document.createRange();
    range.selectNodeContents(nodes[0]);
    const size = parseFloat(style.fontSize);
    seen.push({ text: own, ems: range.getBoundingClientRect().width / (size || 1), ...fontOf(style) });
  }
  return seen;

  /** The button or link that an icon stands in, if no words or pictures say what it is. */
  function ownerOf(el) {
    const control = el.closest('button, a[href], summary, [role=button], [role=link], [role=menuitem], [role=tab]');
    if (!control) return {};
    const shown = words(control.innerText).replace(/[\u{E000}-\u{F8FF}\u{F0000}-\u{10FFFD}]/gu, '').trim();
    if (shown || control.querySelector('img, svg, canvas')) return {};
    return { owner: words(control.ariaLabel) || words(control.title) || words(control.textContent).replace(/[\u{E000}-\u{F8FF}\u{F0000}-\u{10FFFD}]/gu, '').trim() || words(control.getAttribute('href')) || control.id || control.localName };
  }
}
