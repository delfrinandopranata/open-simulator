/**
 * Runs in the page: where somebody is in it, which is the address, how far everything is scrolled, what is filled in and
 * which dialogs are open. Of what is filled in, only a number that changes with it leaves the page.
 */
export function placeHere() {
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const isSeen = (el) => {
    const box = el.getBoundingClientRect();
    return box.width > 0 && box.height > 0 && getComputedStyle(el).visibility === 'visible';
  };
  const mark = (text) => {
    let sum = 7;
    for (const letter of text) sum = (sum * 31 + letter.codePointAt(0)) % 2_147_483_647;
    return sum;
  };
  /** Pages make their elements anew, so that only what they are called tells that two are the same. */
  const keyed = (list, nameOf) => {
    const count = new Map();
    return list.map((el) => {
      const name = nameOf(el);
      count.set(name, (count.get(name) ?? 0) + 1);
      return { el, name, key: `${name}|${count.get(name)}` };
    });
  };

  const root = document.scrollingElement ?? document.documentElement;
  const lists = [...document.querySelectorAll('body *')].filter((el) => {
    if (el.scrollHeight <= el.clientHeight + 1 || el.clientWidth * el.clientHeight < (innerWidth * innerHeight) / 4) return false;
    return /auto|scroll/.test(getComputedStyle(el).overflowY);
  });
  const nameOf = (el) => `${el.localName}${el.id ? `#${el.id}` : el.classList[0] ? `.${el.classList[0]}` : ''}`;
  const fields = [...document.querySelectorAll('input:not([type=hidden], [type=password], [type=submit], [type=button], [type=reset], [type=image], [type=file]), select, textarea')].filter(isSeen);
  const labelOf = (el) => words(el.ariaLabel || el.labels?.[0]?.innerText || el.placeholder || el.name || el.id) || nameOf(el);
  return {
    address: location.href,
    scrolls: [{ key: 'page', name: 'the page', at: Math.round(root.scrollTop) }, ...keyed(lists, nameOf).map(({ el, name, key }) => ({ key, name, at: Math.round(el.scrollTop) }))],
    fields: keyed(fields, labelOf).map(({ el, name, key }) => ({ key, name, isFilled: /^(checkbox|radio)$/.test(el.type) ? el.checked : el.localName !== 'select' && el.value !== '', mark: mark(/^(checkbox|radio)$/.test(el.type) ? `${el.value} ${el.checked}` : el.value) })),
    dialogs: keyed([...document.querySelectorAll('dialog[open], [role=dialog], [role=alertdialog], [aria-modal=true]')].filter(isSeen), nameOf).map(({ el, name, key }) => ({ key, name, text: words(el.ariaLabel || el.innerText) })),
  };
}
