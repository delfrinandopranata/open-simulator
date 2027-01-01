/** Runs in the page: how many ways lead on from it, whether it asks for a password, and whether it hides from search engines. */
export function whereOn() {
  const shows = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && el.getBoundingClientRect().height > 1;
  const all = [];
  const collect = (root) => {
    for (const el of root.querySelectorAll('*')) {
      all.push(el);
      if (el.shadowRoot) collect(el.shadowRoot);
    }
  };
  collect(document);
  return {
    ways: all.filter((el) => el.matches('a[href], button, [role=button], [role=link], [onclick], input:not([type=hidden])') && shows(el)).length,
    asksIn: all.some((el) => el.matches('input[type=password]') && shows(el)),
    isHidden: all.some((el) => el.matches('meta[name=robots i], meta[name=googlebot i]') && /noindex|none/i.test(el.content)),
  };
}
