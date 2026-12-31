/**
 * Runs in the page, for `explore`: what a person could tap, and enough about the page to notice that a tap changed it.
 * With `tap`, the key of one control, it brings that one into sight and says where to tap it. With `fill`, the key of
 * one form, it fills in what is still empty there, and says what it wrote. `answers` are for text fields, by a word in their name.
 */
export function lookAround({ tap: wanted, fill, answers, otherwise } = {}) {
  const CONTROLS =
    'a[href], button, summary, input:is([type=submit], [type=button], [type=image], [type=checkbox], [type=radio]), [onclick], ' +
    '[role=button], [role=link], [role=tab], [role=menuitem], [role=switch], [role=checkbox], [role=radio], [role=option], [aria-haspopup]';
  const FILE = /\.(pdf|zip|gz|tgz|dmg|exe|msi|apk|csv|xlsx?|docx?|pptx?|png|jpe?g|gif|webp|svg|mp[34]|webm|ics|xml|json|txt)$/i;
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const shows = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true });

  const all = [];
  const fields = [];
  const collect = (root) => {
    for (const el of root.querySelectorAll('*')) {
      if (el.matches(CONTROLS)) all.push(el);
      if (el.matches('input, select, textarea')) fields.push(el);
      if (el.shadowRoot) collect(el.shadowRoot);
    }
  };
  collect(document);

  const labelOf = (el) => {
    const named = (el.getAttribute('aria-labelledby') ?? '').split(/\s+/).map((id) => id && el.getRootNode().getElementById?.(id)?.textContent).filter(Boolean).join(' ');
    const isPlain = el.localName === 'input' && ['submit', 'button'].includes(el.type);
    return words(named || el.getAttribute('aria-label') || (isPlain ? el.value || 'Submit' : el.labels?.[0]?.innerText) || el.innerText || el.getAttribute('alt') || el.querySelector?.('img[alt]')?.alt || el.title);
  };
  /** Where it is in the page, by the names of the boxes around it and without their numbers, so that it stays the same after a reload. Ids that React made up do not. */
  const placeOf = (el) => {
    const path = [];
    for (let box = el; box && box !== document.body; box = above(box)) path.push(box.id && !/\d|[:«]r[a-z]*[:»]|_r_[a-z]+_/i.test(box.id) ? `${box.localName}#${box.id}` : box.localName);
    return path.slice(0, 12).join('<');
  };
  const isOff = (el) => {
    for (let box = el; box; box = above(box)) if (box.matches(':disabled, [aria-disabled="true"], [inert]')) return true;
    return false;
  };

  /** What a tap at this place would hit, also inside web components. */
  const hitAt = ({ x, y }) => {
    let hit = document.elementFromPoint(x, y);
    for (let inner; (inner = hit?.shadowRoot?.elementFromPoint(x, y)) && inner !== hit; ) hit = inner;
    return hit;
  };
  const isPartOf = (el, target) => {
    for (let box = el; box; box = above(box)) if (box === target || [...(target.labels ?? [])].includes(box)) return true;
    return false;
  };
  const middleOf = (el) => {
    // A link over two lines has nothing in the middle of its box.
    const rect = [...el.getClientRects()].find((box) => box.width > 1 && box.height > 1) ?? el.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  };
  const isInSight = ({ x, y }) => x >= 0 && y >= 0 && x < innerWidth && y < innerHeight;
  /** What lies over the whole screen, and so over what is further down as well. */
  let veil = [...document.querySelectorAll('dialog[open]')].findLast((el) => el.matches(':modal'));
  const isBehind = (el) => {
    if (veil && !isPartOf(el, veil)) return true;
    const at = middleOf(el);
    if (!isInSight(at)) return false;
    const hit = hitAt(at);
    if (!hit || isPartOf(hit, el)) return false;
    for (let box = hit; box && !isPartOf(el, box); box = above(box)) {
      const { width, height } = box.getBoundingClientRect();
      if (getComputedStyle(box).position === 'fixed' && width >= innerWidth * 0.9 && height >= innerHeight * 0.9) veil = box;
    }
    return true;
  };

  // What a person fills in, and the box that holds it: the form, or the closest box that has a button as well.
  const NOT_TYPED = /^(hidden|file|submit|button|image|reset|range|color|checkbox|radio)$/;
  const isOpen = (el) => !isOff(el) && !el.readOnly && [el, ...(el.labels ?? [])].some(shows) && !/^cc-/.test(el.autocomplete);
  const isButton = (el) => el.matches('button, input, [role=button]') && !/^(checkbox|radio)$/.test(el.type);
  const buttons = all.filter(isButton);
  const isIn = (el, box) => el.form === box || box.contains(el);
  const boxOf = (el) => {
    if (el.form) return el.form;
    let box = above(el);
    while (box && box !== document.body && !buttons.some((button) => box.contains(button))) box = above(box);
    return box;
  };
  const boxes = new Map();
  for (const el of fields) {
    if (!isOpen(el) || (NOT_TYPED.test(el.type) && !(el.required && /checkbox|radio/.test(el.type)))) continue;
    const box = boxOf(el);
    if (box) boxes.set(box, [...(boxes.get(box) ?? []), el]);
  }
  const optionOf = (el) => [...el.options].find((option) => option.value && !option.disabled && option.text.trim());
  const isEmptyField = (el) => {
    if (el.type === 'radio') return !fields.some((each) => each.type === 'radio' && each.name === el.name && each.form === el.form && (each.checked || (each !== el && fields.indexOf(each) < fields.indexOf(el))));
    if (el.type === 'checkbox') return !el.checked;
    return !el.value && (el.localName !== 'select' || Boolean(optionOf(el)));
  };
  /** Its label without the options of a list that stands inside it. */
  const fieldName = (el) => {
    const label = el.labels?.[0]?.cloneNode(true);
    label?.querySelectorAll('select, textarea, button, script, style').forEach((each) => each.remove());
    return (el.hasAttribute('aria-label') || el.hasAttribute('aria-labelledby') ? labelOf(el) : words(label?.textContent)) || words(el.placeholder) || words(el.title);
  };
  const forms = [...boxes].map(([box, its], i) => {
    const inside = buttons.filter((button) => isIn(button, box));
    const sending = inside.filter((button) => button.form && /^(submit|image)$/.test(button.type));
    return { box, key: `fill|${placeOf(box)}|${i}`, open: its.filter(isEmptyField), buttons: sending.length ? sending : inside };
  });

  /** Something that a field like this one takes. */
  const answerFor = (el) => {
    const today = new Date().toISOString().slice(0, 10);
    const hint = `${el.autocomplete} ${el.name} ${el.id} ${fieldName(el)} ${el.placeholder ?? ''}`.toLowerCase();
    const known = {
      email: 'ada@example.com', url: 'https://example.com', tel: '2025550123', password: 'Correct-horse-7', time: el.min || '10:30', week: el.min || `${today.slice(0, 4)}-W10`,
      date: el.min || el.max || today, month: el.min || el.max || today.slice(0, 7), 'datetime-local': el.min || el.max || `${today}T10:30`,
      number: String(el.min !== '' ? el.min : el.max !== '' && Number(el.max) < 1 ? el.max : 1),
    }[el.type];
    if (known) return known;
    const text = answers.find(([words]) => new RegExp(words).test(hint))?.[1] ?? (/numeric|decimal/.test(el.inputMode) ? '12' : el.localName === 'textarea' ? 'Hello from Ada' : otherwise);
    const long = el.minLength > text.length ? text.repeat(Math.ceil(el.minLength / text.length)) : text;
    return el.maxLength > 0 ? long.slice(0, el.maxLength) : long;
  };
  if (fill !== undefined) {
    const form = forms.find((each) => each.key === fill);
    if (!form) return { isGone: true };
    const names = fields.filter(isOpen).map(fieldName);
    const filled = [];
    for (const el of form.open) {
      // What was written before can have closed this one, or filled it in.
      if (!el.isConnected || !isOpen(el) || !isEmptyField(el)) continue;
      const name = fieldName(el);
      const about = { name, isAmbiguous: names.filter((each) => each === name).length > 1 };
      if (/^(checkbox|radio)$/.test(el.type)) {
        el.click();
        filled.push({ ...about, kind: 'tap' });
        continue;
      }
      const isList = el.localName === 'select';
      const answer = isList ? optionOf(el) : answerFor(el);
      el.focus();
      // Past the setters of frameworks such as React, which would take the value for their own.
      const { set } = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value');
      set.call(el, isList ? answer.value : answer);
      el.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      filled.push({ ...about, kind: isList ? 'select' : 'type', value: isList ? words(answer.text) : answer });
    }
    document.activeElement?.blur();
    return { filled };
  }

  const counts = new Map();
  const controls = [];
  let target;
  for (const el of all) {
    const rect = el.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2 || !shows(el) || isOff(el)) continue;
    const label = labelOf(el);
    const kind = el.getAttribute('role') || (el.localName === 'a' ? 'link' : el.localName === 'input' ? el.type : el.localName);
    const base = `${kind}|${label}|${placeOf(el)}`;
    const count = counts.get(base) ?? 0;
    counts.set(base, count + 1);
    const key = `${base}|${count}`;
    if (key === wanted) target = el;
    const control = { key, kind, label, id: el.id, isCovered: isBehind(el), isChosen: el.matches('[aria-current]:not([aria-current="false"]), [aria-selected="true"], input[type=radio]:checked') };
    if (el.localName === 'a' && el.protocol) {
      const isHere = el.origin === location.origin && el.pathname === location.pathname && el.search === location.search;
      if (/^https?:$/.test(el.protocol)) {
        // "#" alone and "#menu" are for scripts, or go to a part of this page.
        const isScript = isHere && /^#?$/.test(el.hash) && el.getAttribute('href').startsWith('#');
        if (!isScript) {
          control.href = el.href;
          control.isPart = isHere && el.hash.length > 1 && !/^#[!/]/.test(el.hash);
          control.isFile = el.hasAttribute('download') || FILE.test(el.pathname);
          control.isOutside = el.origin !== location.origin;
        }
      } else if (el.protocol === 'data:') control.isFile = true;
      else if (!/^(javascript|vbscript):$/.test(el.protocol)) control.isOutside = true; // such as mailto:
    }
    // The browser itself says in a bubble what is missing in the form.
    control.isRefused = /^(submit|image)$/.test(el.type) && Boolean(el.form) && !el.form.noValidate && !el.formNoValidate && !el.form.matches(':valid');
    control.form = forms.find((form) => form.buttons.includes(el))?.key;
    control.isOver = Boolean(veil && isPartOf(el, veil));
    controls.push(control);
  }

  if (wanted !== undefined) {
    if (!target) return { isGone: true };
    target.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    const at = middleOf(target);
    if (isPartOf(hitAt(at), target)) return { ...at, scroll: Math.round(scrollY) };
    return { isCovered: true };
  }

  // Of those before the veil was found, the ones out of sight.
  if (veil) for (const control of controls) control.isCovered ||= !control.isOver;

  const text = document.body?.innerText ?? '';
  const states = all.map((el) => ['aria-expanded', 'aria-pressed', 'aria-checked', 'aria-selected', 'open'].map((name) => el.getAttribute(name) ?? '').join() + Boolean(el.checked)).join(';');
  const values = fields.map((el) => `${el.value}${el.validationMessage && el === document.activeElement ? '!' : ''}`).join(';');
  const looks = `${document.documentElement.className} ${document.documentElement.dataset.theme ?? ''} ${document.body?.className}`;
  // A drawing that was zoomed or moved, and an icon that is another one now.
  const drawn = [...document.querySelectorAll('svg, svg [transform], svg use, i[class]')].map((el) => ['transform', 'viewBox', 'width', 'height', 'href', 'class'].map((name) => el.getAttribute(name) ?? '').join()).join(';');
  /** Something still slides or grows, such as a card that leaves the page. Not a banner that moves on and on. */
  const isMoving = document.getAnimations().some(({ effect, playState, currentTime }) => {
    if (playState !== 'running' || !effect?.target) return false;
    const { progress, endTime } = effect.getComputedTiming();
    return progress !== null && endTime - currentTime < 2000 && effect.getKeyframes().some((frame) => ['transform', 'translate', 'scale', 'top', 'right', 'bottom', 'left', 'width', 'height', 'marginLeft', 'marginRight', 'marginTop'].some((part) => part in frame));
  });
  const isEmpty = !text.trim() && !controls.length && ![...document.querySelectorAll('img, svg, canvas, video, iframe, input, textarea, select, object, embed')].some((el) => el.getBoundingClientRect().height > 1);
  const toFill = forms.filter((form) => form.open.length && form.buttons.length).map(({ key, open }) => ({ key, kind: 'form', names: open.map(fieldName), isCovered: open.every(isBehind) }));
  return { controls, forms: toFill, isBlocked: controls.length > 0 && controls.every((control) => control.isCovered), address: location.href, scroll: Math.round(scrollY), isEmpty, isOpened: Boolean(window.opener), isMoving, drawn, look: `${location.href}\n${looks}\n${text}\n${states}\n${values}\n${document.querySelectorAll('*').length}` };
}
