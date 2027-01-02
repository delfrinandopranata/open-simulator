/** All run in the page, for `assertBusy`, so each brings all that it needs. */

/** Notes what shows at this point and everywhere else, before a tap. `waitingNow` tells what differs. */
export function beforeWaiting([x, y]) {
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const shows = (el) => {
    const { width, height, bottom, right, top, left } = el.getBoundingClientRect();
    return width >= 4 && height >= 2 && bottom > 0 && right > 0 && top < innerHeight && left < innerWidth && Boolean(el.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }));
  };
  const button = (() => {
    let el = document.elementFromPoint(x, y);
    while (el?.shadowRoot?.elementFromPoint(x, y) && el.shadowRoot.elementFromPoint(x, y) !== el) el = el.shadowRoot.elementFromPoint(x, y);
    return el?.closest('button, input, a, label, [role=button], [role=switch], [role=menuitem]') ?? el;
  })();
  const isOff = () => Boolean(button?.isConnected && (button.matches(':disabled') || button.ariaDisabled === 'true' || button.ariaBusy === 'true'));
  const opacity = () => (button?.isConnected ? Number(getComputedStyle(button).opacity) : 0);
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const text = () => words(document.body?.innerText) + within(document).filter((el) => el.shadowRoot && shows(el)).map((el) => words(el.shadowRoot.textContent)).join();
  const values = () => within(document).filter((el) => el.matches('input, select, textarea')).map((el) => [el.value, el.checked].join()).join('|');
  const moving = () => document.getAnimations().filter((one) => one.playState === 'running' && one.effect?.getComputedTiming().iterations === Infinity && one.effect.target && shows(one.effect.target)).map(({ effect }) => effect.target);
  return { within, shows, button, isOff, opacity, text, values, moving, before: { all: new Set(within(document).filter(shows)), isOff: isOff(), opacity: opacity(), text: text(), values: values(), moving: new Set(moving()) } };
}

/** What shows that the page is at work, in words, or nothing. What the browser draws around a button that was pressed is not meant. */
export function waitingNow(state) {
  const { within, shows, button, isOff, opacity, text, values, moving, before } = state;
  const nameOf = (el) => `<${el.localName}${el.id ? `#${el.id}` : el.classList?.length ? `.${el.classList[0]}` : ''}>`;
  const turning = moving().find((el) => !before.moving.has(el));
  if (turning) return { what: 'moves', name: nameOf(turning) };
  if (document.body && text() !== before.text) return { what: 'text' };
  const fresh = within(document).find((el) => !before.all.has(el) && shows(el));
  if (fresh) return { what: 'new', name: nameOf(fresh) };
  if (button && !button.isConnected) return { what: 'gone' };
  if (values() !== before.values) return { what: 'value' };
  // A button that is off looks the same in some designs, so only what people see counts.
  if (opacity() < before.opacity - 0.1) return { what: 'pale' };
  if (isOff() && !before.isOff) return { what: 'off' };
  return undefined;
}
