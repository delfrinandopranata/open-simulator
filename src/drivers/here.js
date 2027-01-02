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
  /** The words of a label around a list are also those of its options. */
  const ownWords = (label) => {
    const copy = label?.querySelector('select') && label.cloneNode(true);
    for (const one of copy?.querySelectorAll('select') ?? []) one.remove();
    return copy ? copy.textContent : label?.innerText;
  };
  const fieldName = (el) => words([el.ariaLabel, labelOf(el), ownWords(el.labels?.[0]), el.placeholder].find((text) => words(text)));
  const isOn = (el) => !el.matches(':disabled, [aria-disabled=true]') && !el.closest('[aria-disabled=true], .disabled, [inert]');
  const buttons = all.filter((el) => el.matches('button, a[href], [role=button], input[type=submit], input[type=button]') && isOn(el));
  const names = buttons.map(nameOf);
  /** What languages call themselves. */
  const LANGUAGES = [...'ar bg bn cs da de el en es et fa fi fr he hi hr hu id it ja ko lt lv ms nb nl pl pt ro ru sk sl sr sv ta th tl tr uk ur vi zh'.split(' ').map((code) => [code, new Intl.DisplayNames([code], { type: 'language' }).of(code).toLowerCase()]), ['id', 'bahasa indonesia'], ['ms', 'bahasa melayu'], ['no', 'norsk'], ['zh', '简体中文'], ['zh', '繁體中文']];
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
  // A link to another page leads to an article as often as it narrows a list.
  const inEntry = (el) => el.closest('td, article, thead, form:has([type=submit], button:not([type=button])), nav, header, footer, [role=navigation], dialog') !== null;
  const chips = [...buttons.filter((el) => !el.matches('a[href]') || (el.origin === location.origin && el.pathname === location.pathname && el.search !== location.search)), ...all.filter((el) => el.matches('label') && /^(checkbox|radio)$/.test(el.control?.type) && isOn(el.control))];
  const filters = [
    ...chips.filter((el) => !inEntry(el)).map((el) => (el.matches('label') ? words(el.innerText) : alone(el))).filter((name) => name && name.length <= 30).map((name) => ({ name })),
    ...all.filter((el) => el.matches('select') && isOn(el) && !inEntry(el) && fieldName(el)).flatMap((el) => [...el.options].filter((option) => !option.selected && !option.disabled && option.value).slice(0, 20).map((option) => ({ name: words(option.text), list: fieldName(el) }))),
  ];
  // The browser itself draws the list of a field with `list`, and lets the keyboard choose from it.
  const suggesting = fields.filter((el) => (el.role === 'combobox' || /^(list|both)$/.test(el.getAttribute('aria-autocomplete')) || el.getAttribute('aria-haspopup') === 'listbox') && !el.list && !el.value && (fieldName(el) || el.id));
  // What people mostly copy from a message, a card or a password manager.
  const PASTED = /^(email|tel|password)$/;
  const isPasted = (el) => PASTED.test(el.type) || el.maxLength === 1 || /\b(one-time-code|cc-number|tel|email)\b/.test(el.autocomplete) || /\b(iban|otp|code|card number)\b/i.test(`${fieldName(el)} ${el.name} ${el.id}`);
  const COUNTER = /^\d+ ?\/ ?\d{2,}$|\b\d{2,} (characters?|letters) (left|remaining)\b/i;
  // What a browser keeps of a person and fills in at once.
  const isKept = (el) => /^(email|tel|password)$/.test(el.type) || /\b(name|given-name|family-name|username|email|tel|tel-national|organization|street-address|address-line[12]|address-level[12]|postal-code|country|country-name)$/.test(el.autocomplete);
  /** What the styles of the page show on hover only: the part of each such rule that the pointer has to be on. */
  const hoverRules = [...document.styleSheets].flatMap((sheet) => {
    const rulesOf = (list) => [...list].flatMap((rule) => (rule.selectorText ? [rule] : rule.cssRules ? rulesOf(rule.cssRules) : []));
    try {
      return rulesOf(sheet.cssRules);
    } catch {
      return []; // from another site
    }
  }).filter(({ selectorText, style }) => selectorText.includes(':hover') && ['display', 'visibility', 'opacity'].some((name) => style.getPropertyValue(name) && !/^(none|hidden|0)$/.test(style.getPropertyValue(name))))
    .flatMap(({ selectorText }) => selectorText.split(',')).map((one) => one.trim().split(':hover')).filter(([owner, part]) => owner && /^[\s>+~]/.test(part ?? '') && part.trim());
  const isHidden = (el) => !el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const bringsUp = (el) => hoverRules.some(([owner, part]) => {
    try {
      const at = el.closest(owner);
      return at && [...at.parentElement.querySelectorAll(`:scope > ${owner}${part}`)].some((one) => isHidden(one) && words(one.textContent) && (at.contains(one) || /^\s*[+~]/.test(part)));
    } catch {
      return false; // a selector with a comma in brackets is cut in two
    }
  });
  // A button that is only a picture mostly has a tooltip that a script shows.
  const isPicture = (el) => !words(el.innerText) && el.querySelector('svg, img, i') !== null;
  const opensMenu = (el) => /^(true|menu)$/.test(el.getAttribute('aria-haspopup'));
  const tabs = all.filter((el) => el.matches('[role=tab]'));
  const expands = all.filter((el) => (el.matches('summary') || (buttons.includes(el) && el.ariaExpanded === 'false' && !el.hasAttribute('aria-haspopup'))) && !el.closest('dialog'));
  const hovers = [bringsUp, (el) => isPicture(el) || opensMenu(el)].flatMap((fits) => buttons.filter((el) => fits(el) && el.tabIndex >= 0));
  // Only what has to be filled in makes a page refuse a form that is empty.
  const forms = all.filter((el) => el.matches('form') && !el.contains(search ?? null)).flatMap((form) => {
    const needed = [...form.elements].filter((el) => el.matches('[required], [aria-required=true]') && 'value' in el && !el.value && all.includes(el));
    const button = [...form.elements].find((el) => el.type === 'submit' && buttons.includes(el));
    return needed.length && button && alone(button) ? [alone(button)] : [];
  });
  // Libraries hide the real box or switch, and people see what its label draws.
  const labelFor = (el) => el.labels?.[0] ?? el.closest('label');
  const controls = (kind) => within(document).filter((el) => el.matches(kind) && !el.matches('[aria-hidden=true]') && isOn(el) && !el.closest('dialog') && [el, labelFor(el), el.parentElement].some((one) => all.includes(one)));
  const controlName = (el) => words(fieldName(el) || labelFor(el)?.innerText || el.innerText);
  /** The names of such controls, without those that two have. */
  const loneNames = (kind) => {
    const some = controls(kind).map(controlName);
    return some.filter((name) => name && name.length <= 60 && some.filter((other) => other === name).length === 1);
  };
  // A box in the head of a table, or one called "Select all" above others. What people see is often drawn beside it.
  const ALL = /^(select|check|choose|tick|mark) (all|every)|^(alle|alles) (aus)?wählen|^tout (sélectionner|cocher)|^(seleccionar|marcar) tod|^(selecionar|marcar) tod|^pilih semua|^seleziona tutt|^alles selecteren|^全选|^すべて選択|^모두 선택/i;
  const ticks = controls('input[type=checkbox]:not([role=switch]), [role=checkbox]');
  const isLone = (name) => name && ticks.filter((el) => controlName(el) === name).length === 1;
  const top = ticks.length > 2 && ticks.find((el) => el.closest('thead, [role=columnheader], tr:not(:has(td))') || ALL.test(controlName(el)));
  let beside = top && top.closest('th, [role=columnheader]')?.nextElementSibling;
  while (beside && !words(beside.innerText)) beside = beside.nextElementSibling;
  const selectAll = top && (isLone(controlName(top)) ? { text: controlName(top), exact: true } : top.id ? { id: top.id } : words(beside?.innerText) ? { leftOf: words(beside.innerText) } : undefined);
  const hasAmount = (el) => [el.parentElement, el.parentElement?.parentElement].some((box) => box && [...box.querySelectorAll('*')].some((one) => one !== el && !one.children.length && /^\d{1,4}$/.test(words('value' in one && one.localName === 'input' ? one.value : one.textContent))));
  const REFUSE = /^(reject|refuse|decline|deny)( all| cookies| optional| non-essential)*$|^(only|accept only|use only) (necessary|essential|required)|^necessary (cookies )?only$|^(alle )?ablehnen$|^nur (notwendige|erforderliche|essenzielle)|^(tout )?refuser|^rechazar|^(rejeitar|recusar)|^rifiuta|^(alles )?weigeren|^tolak/i;
  const ACCEPT = /^(accept|allow|agree)( all| cookies)*$|^i agree$|^alle(s)? (akzeptieren|zulassen|accepteren|toestaan)$|^akzeptieren$|^(tout )?accepter|^aceptar|^aceitar|^accetta|^terima|^setuju/i;
  const aboutCookies = (el) => {
    for (let box = el.parentElement; box && box !== document.body; box = box.parentElement) if (/cookie/i.test(box.innerText) && box.innerText.length < 2000) return true;
    return false;
  };
  const answerTo = (kind) => buttons.filter((el) => kind.test(nameOf(el)) && aboutCookies(el)).map(alone).find(Boolean);
  const refusal = answerTo(REFUSE);
  const agreement = answerTo(ACCEPT);
  /** How the page says that something was a while ago, in English and in its own language. */
  const AGO = [/\b(\d+|an?) ?([smhd]|secs?|mins?|hrs?|seconds?|minutes?|hours?|days?)\.? ago\b|\bjust now\b/i];
  try {
    const own = new Intl.RelativeTimeFormat(document.documentElement.lang || 'en');
    for (const unit of ['minute', 'hour', 'day']) AGO.push(new RegExp(own.format(-3, unit).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\p{Nd}+/gu, '\\p{Nd}+'), 'iu'));
  } catch {} // no language that there is
  return {
    selectAll,
    switches: loneNames('[role=switch]'),
    stepper: buttons.filter((el) => /^\+$|^(increase|increment|add one|one more|erhöhen|mehr|augmenter|aumentar|tambah)\b/i.test(nameOf(el)) && hasAmount(el)).map(alone).find(Boolean),
    counts: all.some((el) => !el.children.length && !el.closest('a, time, td, video, [class*=player i]') && words(el.innerText).length <= 60 && /^\d{1,2}( ?: ?\d{2}){1,3}$|\b\d{1,3} ?(s|secs?|seconds?|sekunden|detik|segundos?|secondes?|秒|초)(?!\p{L})/iu.test(words(el.innerText))),
    ranges: loneNames('input[type=range], [role=slider]'),
    consent: refusal && { text: refusal, ...(agreement && { accept: agreement }) },
    search: search && (fieldName(search) || search.id) ? { name: fieldName(search) || undefined, id: search.id || undefined } : undefined,
    filters,
    typing: fields.length > 0,
    decimals: fields.filter((el) => el.inputMode === 'decimal' || (el.type === 'number' && (el.step === 'any' || Number(el.step) % 1 > 0))).map(fieldName).find(Boolean),
    // A script of another site beside a form could listen in.
    hasListeners: fields.some((el) => /^(email|password)$/.test(el.type)) && [...document.scripts].some((one) => one.src && new URL(one.src).hostname !== location.hostname),
    hasPeople: fields.some((el) => el.type === 'email' || /\b(email|name|given-name|family-name)$/.test(el.autocomplete)),
    // An entry that looks as if it leads somewhere, and holds no link.
    cards: [...new Set(all.filter((el) => el.matches('li, article, tr, [class*=card i], [role=link]') && getComputedStyle(el).cursor === 'pointer' && getComputedStyle(el.parentElement).cursor !== 'pointer' && !el.closest('a[href], button, label, [role=menu], [role=listbox], [role=tablist]') && !el.querySelector('a[href], button, input')).map((el) => words([...el.querySelectorAll('*')].find((one) => !one.children.length && words(one.innerText))?.innerText ?? el.innerText)).filter((name) => name && name.length <= 60))].filter((name) => all.filter((el) => !el.children.length && words(el.innerText).toLowerCase() === name.toLowerCase()).length === 1),
    // Where people write to each other, Enter often sends. In a longer form it does not.
    writes: all.filter((el) => (el.matches('textarea') ? isText(el) : el.matches('[contenteditable=true]') && isOn(el)) && !(el.closest('form') && [...el.closest('form').elements].filter(isText).length > 1)).map((el) => fieldName(el) || el.ariaLabel || '').find(Boolean),
    suggesting: suggesting.map((el) => (fieldName(el) ? fieldName(el) : { id: el.id })),
    hovers: [...new Set(hovers.map(alone).filter(Boolean))],
    menus: [...new Set(buttons.filter((el) => /^(true|menu|listbox)$/.test(el.getAttribute('aria-haspopup')) && !el.closest('[role=menu], [role=menubar], dialog')).map(alone).filter(Boolean))],
    slides: buttons.filter((el) => /next|nächste|weiter|berikutnya|suivant|siguiente|próxim|successiv|volgende|次|下一|다음|след/i.test(nameOf(el)) && el.closest('[aria-roledescription=carousel], [class*=carousel], [class*=swiper], [class*=slider], [class*=splide], [class*=embla]')).map(alone).find(Boolean),
    exports: all.some((el) => el.matches('table, [role=grid], [role=table]')) ? buttons.filter((el) => /\b(csv|excel|xlsx)\b/i.test(nameOf(el)) && !/import|upload/i.test(nameOf(el))).map(alone).find(Boolean) : undefined,
    tabs: tabs.filter((el) => el.ariaSelected === 'false' && isOn(el)).map(nameOf).find((name) => name && name.length <= 60 && tabs.filter((other) => nameOf(other) === name).length === 1),
    expands: expands.map((el) => (el.matches('summary') ? words(el.innerText) : alone(el))).filter((name) => name && name.length <= 60),
    limits: fields.some((el) => el.matches('textarea') && el.maxLength >= 15) || (fields.some((el) => el.matches('textarea, input:is([type=text], :not([type]))')) && all.some((el) => !el.children.length && COUNTER.test(words(el.innerText)))),
    shows: fields.some((el) => el.type === 'password' && [el.parentElement, el.parentElement?.parentElement].some((box) => box && !box.matches('form, body') && [...box.querySelectorAll('button, [role=button], [role=switch], [class*=eye i]')].some((one) => all.includes(one)))),
    pastes: fields.some(isPasted),
    fills: fields.some((el) => fields.filter((one) => one.form === el.form && isKept(one)).length > 1),
    next: (next && alone(next)) || (hasPages && alone(second)) || undefined,
    sorted: heads.filter((el) => el.hasAttribute('aria-sort')).map((el) => words(el.innerText)),
    heads: [...new Set(heads.map((el) => words(el.innerText)).filter((name) => name && name.length <= 40))],
    dialogs: dialogs.map(alone).filter(Boolean),
    forms,
    links: all.filter((el) => el.matches('main a[href], [role=main] a[href], li a[href], td a[href], article a[href]') && !el.closest('nav, header, footer, [role=navigation]') && el.origin === location.origin && el.pathname !== location.pathname && !el.target && !el.hasAttribute('download')).map(alone).filter(Boolean),
    // Another part of the app. One that the server sends whole has no parts that a release could take away.
    area: all.filter((el) => el.matches('a[href]') && el.closest('nav, header, aside, [role=navigation]') && el.origin === location.origin && el.pathname !== location.pathname && !el.target && !el.hasAttribute('download') && !/log ?out|sign ?out|abmelden|keluar/i.test(nameOf(el))).map(alone).find(Boolean),
    // In such a language already, or with a link or a button that leads to one.
    hasRight: getComputedStyle(document.body).direction === 'rtl' || /^(ar|he|iw|fa|ur)\b/i.test(document.documentElement.lang) || /العربية|עברית|فارسی|اردو/.test(document.body.innerText) || Boolean(document.querySelector('link[hreflang^=ar], link[hreflang^=he], link[hreflang^=fa], link[hreflang^=ur]')),
    // What is often drawn with colors alone.
    hasDrawn: all.some((el) => el.matches('[role=switch], [role=tab], [role=checkbox], [role=radio], [role=progressbar], [aria-pressed]') || getComputedStyle(el).maskImage.includes('url(')),
    hasScroll: !matchMedia('(pointer: coarse)').matches && (document.documentElement.scrollHeight > innerHeight || all.some((el) => getComputedStyle(el).overflowY === 'scroll')),
    hasFonts: [...document.fonts].some((face) => face.status !== 'unloaded'),
    // Codes, IBANs and the numbers of orders and parcels.
    hasCopied: all.some((el) => el.matches('pre') && el.checkVisibility()) || /\b[A-Z]{2}\d{2}( ?[A-Z0-9]{4}){3,7}\b|\b[A-Z]{1,5}-?\d{5,20}\b|\b(order|invoice|parcel|tracking|booking|customer|bestellung|rechnung|pesanan|resi)\b.{0,20}\d{4}/i.test(document.body.innerText),
    hasTraps: all.some((el) => (el.matches('iframe, canvas, [class*=map i], [id*=map i]') || getComputedStyle(el).touchAction === 'none' || (el.scrollHeight > el.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(el).overflowY))) && el.clientWidth >= innerWidth / 2 && el.clientHeight >= innerHeight * 0.4),
    hasContacts: Boolean(document.querySelector('a[href^="tel:" i], a[href^="mailto:" i], a[href*="//wa.me/"]')),
    // Made by a server and taken over by scripts, as frameworks for it leave their marks.
    hasServed: Object.keys(window).some((key) => /^(__next_f|__NEXT_DATA__|__NUXT__|__sveltekit_\w+|__reactRouterContext|__remixContext|___gatsby|\$_TSR)$/.test(key)) || Boolean(document.querySelector('astro-island, [ng-server-context], [data-server-rendered], [data-reactroot]')),
    hasModules: [...document.scripts].some((one) => one.type === 'module' && one.src),
    hasStorage: (() => { try { return localStorage.length + sessionStorage.length > 0; } catch { return false; } })(),
    hasNotch: /viewport-fit\s*=\s*cover/i.test([...document.querySelectorAll('meta[name=viewport]')].at(-1)?.content ?? ''),
    hasBars: all.some((el) => /^(fixed|sticky)$/.test(getComputedStyle(el).position) && el.getBoundingClientRect().width > innerWidth / 2 && !el.closest('dialog, [role=dialog]')),
    language: buttons.filter((el) => LANGUAGES.some(([code, own]) => own === nameOf(el).toLowerCase() && !new RegExp(`^${code}\\b`, 'i').test(document.documentElement.lang))).map(alone).find(Boolean),
    hasJumps: all.filter((el) => el.matches('a[href*="#"]:not([role], [aria-expanded], [aria-controls])') && el.hash.length > 1 && el.href.split('#')[0] === location.href.split('#')[0] && document.getElementById(el.hash.slice(1)) && !document.getElementById(el.hash.slice(1)).contains(el)).length > 1,
    hasData: performance.getEntriesByType('resource').some(({ initiatorType }) => /^(fetch|xmlhttprequest)$/.test(initiatorType)),
    hasSpoken: buttons.some((el) => (el.ariaLabel || el.hasAttribute('aria-labelledby')) && /\p{L}{2}/u.test(el.innerText ?? '')),
    hasAgo: AGO.some((ago) => ago.test(document.body.innerText)),
    hasDates: all.some((el) => el.matches('time')) || /\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}[./]\d{1,2}[./]\d{4}\b|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* \d{1,2}, \d{4}\b/i.test(document.body.innerText),
  };
}
