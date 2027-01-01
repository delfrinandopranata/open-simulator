/** Runs in the page, for `assertNewTab`, so it brings all that it needs: the link at this place, or what is there in place of one. */
export function linkAt({ x, y }) {
  let el = document.elementFromPoint(x, y);
  while (el?.shadowRoot?.elementFromPoint(x, y) && el.shadowRoot.elementFromPoint(x, y) !== el) el = el.shadowRoot.elementFromPoint(x, y);
  const above = (at) => at.assignedSlot ?? at.parentElement ?? at.getRootNode().host;
  for (let at = el; at; at = above(at)) {
    if (!at.matches('a, area')) continue;
    const href = at.getAttribute('href');
    return { href, isReal: href !== null && /^https?:$/.test(at.protocol) && !(href.trim() === '' || /^#/.test(href.trim())), tag: '<a>' };
  }
  const button = el?.closest('button, input');
  if (button?.form && /^(submit|image)$/.test(button.type)) return { isForm: true };
  const own = el?.closest('button, [role=link], [role=button], [onclick], li, article, tr') ?? el;
  return { tag: own ? `<${own.localName}${own.id ? `#${own.id}` : own.classList[0] ? `.${own.classList[0]}` : ''}>` : '' };
}
