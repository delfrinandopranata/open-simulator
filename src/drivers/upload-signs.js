/** Runs in the page, for `assertUploads`, so it brings all that it needs: what people see that a picked file can change. */
export function uploadSigns() {
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const shows = (el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  const isSeen = (el) => shows(el) && el.getBoundingClientRect().width > 4 && el.getBoundingClientRect().height > 4;
  const all = within(document);
  const texts = [document, ...all.map((el) => el.shadowRoot).filter(Boolean)].flatMap((root) => {
    const found = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node; (node = walker.nextNode()); ) {
      const parent = node.parentElement;
      if (words(node.data) && parent && !parent.closest('script, style, noscript, template, datalist, textarea') && shows(parent)) found.push(words(node.data));
    }
    return found;
  });
  // A name can stand in a field as well.
  for (const el of all) if (el.matches('input:not([type=file], [type=password], [type=hidden]), textarea') && el.value.trim() && shows(el)) texts.push(words(el.value));
  const pictures = all.filter((el) => el.matches('img, canvas, video, embed, object, iframe') || getComputedStyle(el).backgroundImage.startsWith('url(')).filter(isSeen)
    .map((el) => el.currentSrc || el.src || (el.localName === 'canvas' ? `canvas ${el.width} ${el.height}` : getComputedStyle(el).backgroundImage));
  return {
    texts,
    pictures,
    holdsFile: all.some((el) => el.matches('input[type=file]') && el.files.length > 0 && isSeen(el)),
    invalid: all.filter((el) => el.matches('input:invalid, select:invalid, textarea:invalid, [aria-invalid=true]')).length,
  };
}
