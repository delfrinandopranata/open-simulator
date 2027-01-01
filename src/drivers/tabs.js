/** Both run in the page, for `assertTabs`, so each brings all that it needs. */

/** The tab at this place with the others of its row. Resolves to a state without `tabs` if it stands alone. */
export function tabsAt([x, y]) {
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  let hit = document.elementFromPoint(x, y);
  for (let inner; (inner = hit?.shadowRoot?.elementFromPoint(x, y)) && inner !== hit; ) hit = inner;
  const TABS = '[role=tab], button, a[href], [role=button]';
  const isChoice = (el) => el.localName === 'label' && el.control?.type === 'radio';
  const fits = (el) => el.matches(TABS) || isChoice(el);
  let tab = hit;
  while (tab && !tab.matches('[role=tab]')) tab = above(tab);
  if (!tab) for (tab = hit; tab && !fits(tab); ) tab = above(tab);
  tab ??= hit;
  const shows = (el) => el.getBoundingClientRect().width > 1 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  // The arrow keys go from one to the next in both.
  const isTab = tab.matches('[role=tab]');
  const alike = (el) => (isTab ? el.matches('[role=tab]') : el.localName === tab.localName && (fits(el) || el.parentElement === tab.parentElement));
  let row = above(tab);
  const inRow = () => [...row.querySelectorAll('*')].filter((el) => alike(el) && shows(el));
  while (row && row !== document.body && inRow().length < 2) row = above(row);
  const tabs = row && row !== document.body ? inRow() : [];
  return { tab, tabs: tabs.includes(tab) && tabs.length > 1 ? tabs : undefined, isTab: isTab || isChoice(tab), isVertical: (row?.closest?.('[role=tablist]') ?? row)?.ariaOrientation === 'vertical', page: document.documentElement };
}

/**
 * What shows now besides the tabs, with the text fields among it, and what each tab says about itself. `focus` puts the keyboard on the tab of this
 * number, and `field` on the text field of this number.
 */
export function tabsNow(state, { focus, field } = {}) {
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const ownText = (el) => words([...el.childNodes].filter((node) => node.nodeType === 3).map((node) => node.data).join(' '));
  const shows = (el) => {
    const box = el.getBoundingClientRect();
    return box.width > 1 && box.height > 1 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  };
  const all = within(document);
  // Some pages draw the tabs anew with each tap.
  const like = (old) => all.find((el) => el.localName === old.localName && el.role === old.role && words(el.innerText) === words(old.innerText) && shows(el));
  state.tabs = state.tabs.map((el) => (el.isConnected ? el : (like(el) ?? el)));
  const { tabs } = state;
  if (focus !== undefined) (tabs[focus].control ?? tabs[focus]).focus();
  const rest = all.filter((el) => !tabs.some((tab) => tab.contains(el)) && shows(el));
  const fields = rest.filter((el) => el.matches('textarea, input:is([type=text], [type=search], [type=email], [type=tel], [type=url], [type=password], :not([type]))') && !el.disabled && !el.readOnly);
  if (field !== undefined) fields[field]?.focus();
  let active = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  const said = (el) => ['aria-selected', 'aria-current', 'aria-pressed', 'aria-checked', 'aria-expanded'].map((name) => el.getAttribute(name) ?? undefined).find((value) => value !== undefined) ?? (el.control?.type === 'radio' ? String(el.control.checked) : undefined);
  const nameOf = (el, i) => words(el.labels?.[0]?.innerText || el.ariaLabel || el.placeholder || el.name) || `number ${i + 1}`;
  const names = fields.map(nameOf);
  return {
    texts: rest.filter((el) => !el.matches('script, style, noscript, title, option')).map(ownText).filter(Boolean),
    fields: fields.map((el, i) => ({ name: names[i], nth: names.slice(0, i).filter((name) => name === names[i]).length, value: el.value })),
    tabs: tabs.map((el) => {
      el === tabs[focus] && el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
      const box = el.getBoundingClientRect();
      const value = said(el);
      return { name: words(el.ariaLabel || el.innerText), says: value === undefined ? undefined : value !== 'false', isStop: (el.control ?? el).tabIndex >= 0, isOff: el.matches(':disabled, [aria-disabled=true]'), x: box.x + box.width / 2, y: box.y + box.height / 2 };
    }),
    at: tabs.findIndex((el) => el === active || el.contains(active) || el.control === active),
  };
}
