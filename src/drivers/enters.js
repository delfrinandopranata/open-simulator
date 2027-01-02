/** All run in the page, for `assertEnter`. */

/** The button at this point and the one-line fields that it sends. `arm` listens for what an Enter does and keeps it from the page. */
export function formAt([x, y]) {
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const up = (el) => el.parentElement ?? el.getRootNode().host;
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const nameOf = (el) => words(el.labels?.[0]?.innerText || el.ariaLabel || el.placeholder || el.innerText || el.value || el.name || el.id || el.localName).slice(0, 60);
  const buttonOf = (el) => {
    for (let at = el; at; at = up(at)) if (at.matches?.('button, input, a, [role=button]')) return at;
    return el;
  };
  let hit = document.elementFromPoint(x, y);
  while (hit?.shadowRoot?.elementFromPoint(x, y) && hit.shadowRoot.elementFromPoint(x, y) !== hit) hit = hit.shadowRoot.elementFromPoint(x, y);
  const button = buttonOf(hit);
  // Where Enter chooses from a list, it has something else to do.
  const isLine = (el) => el.matches('input:not([type]), input[type=text], input[type=email], input[type=password], input[type=tel], input[type=url], input[type=search], input[type=number]')
    && !el.disabled && !el.readOnly && !el.matches('[role=combobox], [list], [aria-autocomplete=list], [aria-autocomplete=both]') && Boolean(el.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }));
  const form = button?.form ?? button?.closest?.('form');
  let fields = form ? [...form.elements].filter(isLine) : [];
  // Without a form, the fields beside the button are meant.
  if (!form) for (let at = button; at && at !== document.body && !fields.length; at = up(at)) fields = within(at).filter(isLine);
  const state = { button, fields, hits: undefined };
  const catches = (event) => {
    if (!state.hits || !event.isTrusted && event.type === 'click' && event.detail) return;
    if (event.type === 'click' && event.detail) return;
    const at = event.composedPath()[0];
    state.hits.push(event.type === 'click' ? { kind: 'click', isMeant: buttonOf(at) === button, name: nameOf(buttonOf(at)) } : { kind: 'submit' });
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  const keys = (event) => { if (state.hits && event.key === 'Enter' && event.defaultPrevented) state.hits.push({ kind: 'taken' }); };
  addEventListener('click', catches, true);
  addEventListener('submit', catches, true);
  addEventListener('keydown', keys);
  return Object.assign(state, {
    names: fields.map(nameOf),
    hasForm: Boolean(form),
    isOff: Boolean(button?.disabled || button?.ariaDisabled === 'true'),
    arm(i) {
      const el = fields[i];
      if (!el.isConnected || !el.checkVisibility() || el.disabled) return false;
      state.hits = [];
      el.focus();
      return el.getRootNode().activeElement === el;
    },
    take() {
      const { hits } = state;
      state.hits = undefined;
      return hits ?? [];
    },
    end() {
      removeEventListener('click', catches, true);
      removeEventListener('submit', catches, true);
      removeEventListener('keydown', keys);
    },
  });
}
