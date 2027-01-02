/** Runs in the page, for `assertContacts`: the links that call, write a mail or open WhatsApp, and the numbers among the contact details that are no link. */
export function contactsNow() {
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const all = within(document);
  const links = all.filter((el) => el.matches('a[href], area[href]') && (/^(tel|mailto):$/i.test(el.protocol) || /^(wa\.me|api\.whatsapp\.com|web\.whatsapp\.com)$/.test(el.hostname)))
    .map((el) => ({ href: el.getAttribute('href').trim(), text: words(el.innerText || el.textContent), name: words(el.ariaLabel || el.title || el.querySelector('img[alt]')?.alt) }));
  const PLACES = 'footer, address, [class*=contact i], [id*=contact i]';
  const texts = all.filter((el) => el.closest(PLACES) && !el.closest('a[href], button, [role=button], input, textarea, select, script, style, code, pre') && [...el.childNodes].some((node) => node.nodeType === 3 && /\d/.test(node.data)) && el.checkVisibility())
    .map((el) => words(el.innerText));
  return { links, texts };
}
