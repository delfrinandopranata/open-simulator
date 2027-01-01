/** Both run in the page, for `assertStepper`, so each brings all that it needs. */

/** The button at this place that makes an amount larger, the one that makes it smaller and what can hold the amount, the likeliest first. */
export function stepperAt([x, y]) {
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const BUTTON = 'button, a[href], [role=button], input[type=button], input[type=submit]';
  const FIELD = 'input:not([type=button], [type=submit], [type=checkbox], [type=radio], [type=hidden]), [role=spinbutton]';
  const LESS = /^[-−–—]$|minus|decre|\bless\b|fewer|lower|reduce|subtract|remove one|weniger|verringer|kurang|menos|moins|meno|minder/i;
  const AMOUNT = /^(\p{L}[\p{L} ]{0,11}:? )?[-−]?\d+([.,]\d+)?( \p{L}{1,8}\.?)?$/u;
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  let more = document.elementFromPoint(x, y);
  for (let inner; (inner = more?.shadowRoot?.elementFromPoint(x, y)) && inner !== more; ) more = inner;
  const hit = more;
  while (more && !more.matches(BUTTON) && above(more)) more = above(more);
  if (!more?.matches(BUTTON)) more = hit;
  const nameOf = (el) => [el.ariaLabel, el.title, el.innerText, el.value, typeof el.className === 'string' ? el.className : '', el.querySelector('[class], title')?.getAttribute('class')].map((text) => (text ?? '').trim()).filter(Boolean);
  const amounts = [];
  let less;
  for (let box = above(more), n = 0; box && n < 7 && box !== document.documentElement; box = above(box), n++) {
    const all = within(box.shadowRoot ?? box).filter((el) => el !== more && !more.contains(el) && el.checkVisibility());
    less ??= all.find((el) => el.matches(`${BUTTON}, [class*=decrease i], [class*=minus i]`) && nameOf(el).some((name) => LESS.test(name)));
    const fits = (el) => el.matches(FIELD) || (!el.children.length && !el.closest(BUTTON) && AMOUNT.test(el.textContent.replace(/\s+/g, ' ').trim()));
    for (const el of [...all.filter((one) => one.matches(FIELD)), ...all.filter(fits)]) if (!amounts.includes(el)) amounts.push(el);
    if (amounts.length && (less || n > 3)) break;
  }
  return { more, less, amounts, at: [x, y] };
}

/** What each of them holds, and what is known about the buttons. `bring` brings one of the buttons into sight and tells where it is. */
export function stepperNow(state, { bring, focus } = {}) {
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const numberOf = (text) => {
    const [, sign, digits] = /([-−]?)\s?(\d+(?:[.,]\d+)?)/.exec(text ?? '') ?? [];
    return digits === undefined ? undefined : Number(digits.replace(',', '.')) * (sign ? -1 : 1);
  };
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const isHeard = (el) => {
    for (let at = el; at; at = above(at)) if (at.matches('output, [role=status], [role=alert], [role=spinbutton], [aria-live]:not([aria-live=off])')) return true;
    return false;
  };
  const isOff = (el) => !el?.isConnected || el.matches(':disabled, [aria-disabled=true], .disabled, [class*=-disabled]') || getComputedStyle(el).pointerEvents === 'none';
  const { more, less, amounts } = state;
  let at;
  if (bring) {
    const el = state[bring];
    el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    const box = el.getBoundingClientRect();
    at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }
  if (focus !== undefined) {
    amounts[focus].focus();
    amounts[focus].select?.();
  }
  return {
    at,
    isGone: !more.isConnected && !amounts.some((el) => el.isConnected),
    amounts: amounts.map((el) => {
      const isField = 'value' in el && el.localName !== 'li';
      const text = isField ? el.value : (el.getAttribute('aria-valuenow') ?? words(el.textContent));
      return { text: String(text), value: el.isConnected ? numberOf(String(text)) : undefined, isField: isField && !el.readOnly && !el.disabled, isHeard: isField || isHeard(el), isWrong: el.validity?.valid === false || el.ariaInvalid === 'true', hasStop: isField && el.tabIndex >= 0, max: Number.parseFloat(el.max || el.getAttribute('aria-valuemax')) || undefined, min: el.min === '' ? undefined : Number.parseFloat(el.min ?? el.getAttribute('aria-valuemin')) };
    }),
    more: { isOff: isOff(more), hasStop: more.tabIndex >= 0 },
    less: less && { isOff: isOff(less), hasStop: less.tabIndex >= 0 },
  };
}
