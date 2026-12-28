/**
 * Runs in the page, for `explore`: what a person could tap, and enough about the page to notice that a tap changed it.
 * With `wanted`, the key of one control, it brings that one into sight and says where to tap it.
 */
export function lookAround(wanted) {
  const CONTROLS =
    'a[href], button, summary, input:is([type=submit], [type=button], [type=image], [type=checkbox], [type=radio]), [onclick], ' +
    '[role=button], [role=link], [role=tab], [role=menuitem], [role=switch], [role=checkbox], [role=radio], [role=option], [aria-haspopup]';
  const FILE = /\.(pdf|zip|gz|tgz|dmg|exe|msi|apk|csv|xlsx?|docx?|pptx?|png|jpe?g|gif|webp|svg|mp[34]|webm|ics|xml|json|txt)$/i;
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const shows = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true });

  const all = [];
  const collect = (root) => {
    for (const el of root.querySelectorAll('*')) {
      if (el.matches(CONTROLS)) all.push(el);
      if (el.shadowRoot) collect(el.shadowRoot);
    }
  };
  collect(document);

  const labelOf = (el) => {
    const named = (el.getAttribute('aria-labelledby') ?? '').split(/\s+/).map((id) => id && el.getRootNode().getElementById?.(id)?.textContent).filter(Boolean).join(' ');
    const isPlain = el.localName === 'input' && ['submit', 'button'].includes(el.type);
    return words(named || el.getAttribute('aria-label') || (isPlain ? el.value || 'Submit' : el.labels?.[0]?.innerText) || el.innerText || el.getAttribute('alt') || el.querySelector?.('img[alt]')?.alt || el.title);
  };
  /** Where it is in the page, by the names of the boxes around it and without their numbers, so that it stays the same after a reload. */
  const placeOf = (el) => {
    const path = [];
    for (let box = el; box && box !== document.body; box = above(box)) path.push(box.id && !/\d/.test(box.id) ? `${box.localName}#${box.id}` : box.localName);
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
  const fields = [...document.querySelectorAll('input, select, textarea')].map((el) => `${el.value}${el.validationMessage && el === document.activeElement ? '!' : ''}`).join(';');
  const looks = `${document.documentElement.className} ${document.documentElement.dataset.theme ?? ''} ${document.body?.className}`;
  const isEmpty = !text.trim() && !controls.length && ![...document.querySelectorAll('img, svg, canvas, video, iframe, input, textarea, select, object, embed')].some((el) => el.getBoundingClientRect().height > 1);
  return { controls, isBlocked: controls.length > 0 && controls.every((control) => control.isCovered), address: location.href, scroll: Math.round(scrollY), isEmpty, look: `${location.href}\n${looks}\n${text}\n${states}\n${fields}\n${document.querySelectorAll('*').length}` };
}
