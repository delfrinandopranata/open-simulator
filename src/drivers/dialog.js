/** All run in the page, for `assertDialog`, so each brings all that it needs. `state` lives in the page from the tap on. */

/** Before the tap: what gets it, and what shows already. */
export function beforeDialog([x, y]) {
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const shows = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  let hit = document.elementFromPoint(x, y);
  for (let inner; (inner = hit?.shadowRoot?.elementFromPoint(x, y)) && inner !== hit; ) hit = inner;
  const opener = hit?.closest('button, a[href], input, summary, [role=button], [role=menuitem], [tabindex]') ?? hit;
  return { opener, hit, before: new Set(within(document).filter(shows)) };
}

/** The dialog that has opened since, once it has come to rest: what is wrong with it from the start, or nothing if none is there. */
export function openedDialog(state) {
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const shows = (el) => {
    const box = el.getBoundingClientRect();
    return box.width > 1 && box.height > 1 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  };
  const holds = (outer, el) => {
    for (let at = el; at; at = above(at)) if (at === outer) return true;
    return false;
  };
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const CONTROLS = 'a[href], button, input:not([type=hidden]), select, textarea, [role=button], [tabindex]:not([tabindex="-1"])';

  const fresh = within(document).filter((el) => !state.before.has(el) && !holds(el, state.opener));
  const isDialog = (el) => el.matches('dialog[open], [role=dialog], [role=alertdialog]');
  // Of one in another, the inner one: some put the role on the dark layer too, and that has no name.
  // Headless UI puts it on a box without a size, around one that floats.
  let dialog = fresh.filter((el) => isDialog(el) && (shows(el) || within(el).some(shows))).at(-1);
  /** A box over most of the screen, such as the dark layer behind a dialog. */
  const isLayer = (el) => {
    const box = el.getBoundingClientRect();
    return /fixed|absolute/.test(getComputedStyle(el).position) && box.width >= innerWidth * 0.9 && box.height >= innerHeight * 0.9;
  };
  const layers = fresh.filter((el) => isLayer(el) && el.checkVisibility({ visibilityProperty: true }) && getComputedStyle(el).pointerEvents !== 'none');
  // One that only looks like a dialog: what floats and has something to tap.
  dialog ??= layers.length ? fresh.find((el) => shows(el) && !isLayer(el) && (/fixed|absolute/.test(getComputedStyle(el).position) || layers.some((layer) => holds(layer, el))) && el.querySelector(CONTROLS)) : undefined;
  if (!dialog) return undefined;
  // The role can stand on a box around it that was there before.
  for (let at = dialog; at && !isDialog(dialog) && !holds(at, state.opener); at = above(at)) if (at instanceof Element && isDialog(at)) dialog = at;
  if (document.getAnimations().some(({ effect, playState }) => playState === 'running' && effect?.target && Number.isFinite(effect.getComputedTiming().endTime) && (holds(effect.target, dialog) || holds(dialog, effect.target)))) return { isMoving: true };

  state.dialog = dialog;
  let root = dialog;
  for (let at = dialog; at && at !== document.body && at !== document.documentElement && !holds(at, state.opener); at = above(at)) root = at;
  state.root = root;
  const isModal = dialog.matches('dialog:modal, [aria-modal=true]') || layers.length > 0;
  const labelled = (dialog.getAttribute('aria-labelledby') ?? '').split(/\s+/).map((id) => id && dialog.getRootNode().getElementById?.(id)?.textContent).join(' ');
  const name = words(dialog.getAttribute('aria-label')) || words(labelled) || words(dialog.title);

  /** What lies beyond the edges of the screen, where nothing scrolls to it. A page scrolls to all that is not fixed to the screen. */
  const isLost = (el) => {
    const box = el.getBoundingClientRect();
    if (!shows(el) || (box.top >= -1 && box.bottom <= innerHeight + 1)) return false;
    for (let at = el; at && at !== document.body && at !== document.documentElement; at = above(at)) {
      const style = getComputedStyle(at);
      if (/auto|scroll/.test(style.overflowY) && at.scrollHeight > at.clientHeight + 1) return false;
      if (style.position === 'fixed') return true;
    }
    return false;
  };
  const nameOf = (el) => words(el.getAttribute('aria-label')) || words(el.innerText) || words(el.labels?.[0]?.innerText) || words(el.placeholder) || el.localName;
  const lost = within(dialog).filter((el) => el.matches(CONTROLS) && isLost(el)).map((el) => ({ text: nameOf(el), side: el.getBoundingClientRect().top < 0 ? 'above' : 'below' }));
  const heading = words([...dialog.querySelectorAll('h1, h2, h3, h4, h5, h6, [role=heading]')].find(shows)?.innerText);
  return { isDialog: isDialog(dialog), isModal, name, heading, lost };
}

/** Where the focus is: `in` the dialog, `out` on something behind it, or `nowhere`. `back` says whether the opener has it. */
export function focusOf(state) {
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const holds = (outer, el) => {
    for (let at = el; at; at = above(at)) if (at === outer) return true;
    return false;
  };
  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  const shows = (part) => part.getBoundingClientRect().height > 1 && part.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const isOpen = Boolean(state.dialog?.isConnected && [state.dialog, ...state.dialog.querySelectorAll('*')].some(shows));
  const isGone = !state.opener?.isConnected || !state.opener.checkVisibility({ visibilityProperty: true });
  if (!el || el === document.body || el === document.documentElement) return { place: 'nowhere', isOpen, isGone };
  const box = el.getBoundingClientRect();
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const text = words(el.getAttribute('aria-label')) || words(el.innerText) || words(el.labels?.[0]?.innerText) || words(el.placeholder) || el.localName;
  const isFirst = !state.seen?.has(el);
  (state.seen ??= new Set()).add(el);
  // The empty stops at both ends of a dialog only send the focus on.
  const isIn = holds(state.dialog, el) || holds(state.root, el) || box.width <= 1 || box.height <= 1;
  return { place: isIn ? 'in' : 'out', text, isFirst, isOpen, isGone, back: holds(state.opener, el) || holds(el, state.opener) };
}

/** How far the page behind is scrolled, and whether it can be at all. Puts it `to` a place first. */
export function pageScroll(to) {
  const page = document.scrollingElement ?? document.documentElement;
  if (to !== undefined) page.scrollTo({ top: to, behavior: 'instant' });
  return { at: Math.round(page.scrollTop), most: page.scrollHeight - page.clientHeight };
}
