/**
 * Runs in a page or a frame: where a text with `mark` in it shows, and whether the page made an element of its own out of
 * the tag that the text held. The tag does nothing by itself, so that looking for it changes no page.
 */
export function echoes(mark) {
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const nameOf = (el) => (el ? `${el.localName}${el.id ? `#${el.id}` : el.classList[0] ? `.${el.classList[0]}` : ''}` : 'the page');
  const isSeen = (el) => el?.checkVisibility?.({ visibilityProperty: true }) ?? Boolean(el?.getClientRects().length);
  const found = { elements: [], texts: [] };
  const lookIn = (root) => {
    for (const node of root.querySelectorAll('*')) {
      // An attribute that the text broke out of can leave rests in the name.
      if (node.localName.startsWith(`osp-${mark}`)) found.elements.push(nameOf(node.parentElement ?? node.getRootNode().host));
      if (/^(input|textarea)$/.test(node.localName) && node.value.includes(mark)) {
        if (isSeen(node)) found.texts.push({ place: nameOf(node), text: words(node.value), isField: true });
      }
      if (node.shadowRoot) lookIn(node.shadowRoot);
      if (/^(script|style|textarea|noscript|template)$/.test(node.localName)) continue;
      // Bold or marked words split a text into several nodes.
      const own = [...node.childNodes].some((child) => child.nodeType === Node.TEXT_NODE && child.data.includes(mark));
      if (own && isSeen(node)) found.texts.push({ place: nameOf(node), text: words(node.innerText ?? node.textContent), isField: Boolean(node.isContentEditable) });
    }
  };
  lookIn(document);
  return found;
}
