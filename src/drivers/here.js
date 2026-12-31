/** Runs in the page, for `suggest`: what is on it that a step can try, each by the name that a person sees. */
export function whatIsHere() {
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const all = within(document).filter((el) => {
    const box = el.getBoundingClientRect();
    return box.width > 1 && box.height > 1 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  });
  const labelOf = (el) => (el.getAttribute('aria-labelledby') ?? '').split(/\s+/).map((id) => el.getRootNode().getElementById?.(id)?.innerText).join(' ');
  const nameOf = (el) => words([el.ariaLabel, labelOf(el), el.innerText, el.value, el.title].find((text) => words(text)));
  const fieldName = (el) => words([el.ariaLabel, labelOf(el), el.labels?.[0]?.innerText, el.placeholder].find((text) => words(text)));
  const isOn = (el) => !el.matches(':disabled, [aria-disabled=true]') && !el.closest('[aria-disabled=true], .disabled, [inert]');
  const buttons = all.filter((el) => el.matches('button, a[href], [role=button], input[type=submit], input[type=button]') && isOn(el));
  const names = buttons.map(nameOf);
  /** A name that only one button has, since a step would take the first of several. */
  const alone = (el) => {
    const name = nameOf(el);
    return name && name.length <= 60 && names.filter((other) => other.toLowerCase() === name.toLowerCase()).length === 1 ? name : undefined;
  };
  const isText = (el) => el.matches('textarea, input:is([type=text], [type=search], [type=email], [type=tel], [type=url], [type=password], [type=number], :not([type]))') && isOn(el) && !el.readOnly;
  const fields = all.filter(isText);
  const SEARCH = /search|find|filter|cari|suche|buscar|recherche|cerca|zoek|検索|搜索|검색/i;
  const searches = fields.filter((el) => el.type === 'search' || el.role === 'searchbox' || el.closest('[role=search], search') || SEARCH.test(`${fieldName(el)} ${el.name} ${el.id}`));
  // The one for the content, and not for a long menu.
  const search = searches.find((el) => !el.closest('nav, aside, [role=navigation]')) ?? searches[0];
  const NEXT = /^(go to )?(next( page)?|load more|show more|view more|more results|see more|older( posts)?|weiter|nächste( seite)?|mehr (laden|anzeigen)|suivante?|page suivante|(voir|afficher|charger) plus|siguiente|(cargar|ver|mostrar) más|próxim[ao]|carregar mais|berikutnya|selanjutnya|muat lebih banyak|volgende|meer laden|次へ|もっと見る|下一页|加载更多|다음)[\s›»→>]*$/i;
  const next = buttons.find((el) => NEXT.test(nameOf(el)) && alone(el) && !el.closest('form:has(input:not([type=hidden])), [aria-roledescription=carousel]'));
  // "2" beside "1" or "3" leads to the second page.
  const second = buttons.find((el) => el.innerText?.trim() === '2');
  const hasPages = second && [second.parentElement, second.parentElement?.parentElement].some((box) => box && [...box.querySelectorAll('*')].some((one) => !one.children.length && ['1', '3'].includes(one.textContent.trim())));
  const heads = all.filter((el) => el.matches('thead th, [role=columnheader], tr:not(:has(td)) > th:not([scope=row])') && (el.hasAttribute('aria-sort') || el.querySelector('button, a[href], [role=button]') || getComputedStyle(el).cursor === 'pointer') && isOn(el));
  const dialogs = buttons.filter((el) => el.getAttribute('aria-haspopup') === 'dialog' || el.dataset.bsToggle === 'modal');
  // Only what has to be filled in makes a page refuse a form that is empty.
  const forms = all.filter((el) => el.matches('form') && !el.contains(search ?? null)).flatMap((form) => {
    const needed = [...form.elements].filter((el) => el.matches('[required], [aria-required=true]') && 'value' in el && !el.value && all.includes(el));
    const button = [...form.elements].find((el) => el.type === 'submit' && buttons.includes(el));
    return needed.length && button && alone(button) ? [alone(button)] : [];
  });
  return {
    search: search && (fieldName(search) || search.id) ? { name: fieldName(search) || undefined, id: search.id || undefined } : undefined,
    typing: fields.length > 0,
    next: (next && alone(next)) || (hasPages && alone(second)) || undefined,
    sorted: heads.filter((el) => el.hasAttribute('aria-sort')).map((el) => words(el.innerText)),
    heads: [...new Set(heads.map((el) => words(el.innerText)).filter((name) => name && name.length <= 40))],
    dialogs: dialogs.map(alone).filter(Boolean),
    forms,
    links: all.filter((el) => el.matches('main a[href], [role=main] a[href], li a[href], td a[href], article a[href]') && !el.closest('nav, header, footer, [role=navigation]') && el.origin === location.origin && el.pathname !== location.pathname && !el.target && !el.hasAttribute('download')).map(alone).filter(Boolean),
    hasData: performance.getEntriesByType('resource').some(({ initiatorType }) => /^(fetch|xmlhttprequest)$/.test(initiatorType)),
    hasDates: all.some((el) => el.matches('time')) || /\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}[./]\d{1,2}[./]\d{4}\b|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* \d{1,2}, \d{4}\b/i.test(document.body.innerText),
  };
}
