/**
 * Reads and scrolls a page with everything a person sees in it: web components,
 * embedded frames, and areas that scroll on their own.
 *
 * The functions marked "in the page" are sent to the browser, so they cannot use anything outside themselves.
 */
import { bare, plain, seen } from '../elements.js';

// A frame that is still loading must not hold up the rest of the screen.
const FRAME_TIMEOUT = 2_000;
/** Arrow keys that a drawn slider gets at most. */
const MOST_SLIDER_KEYS = 2_000;
const MOST_WHEEL_KEYS = 400;
const MOST_PULLS = 6;
const KNOB_TIME = 300; // for the knob to slide to its place

/** In the page: the elements a person can see, in the coordinates of this frame. `view` is the part of the frame that shows. */
function readElements(view) {
  const editor = '[contenteditable]:not([contenteditable=false])';
  const interactive = `a,button,input,select,textarea,summary,label,progress,meter,[role],[onclick],${editor}`;
  const control = 'a[href],button,input,select,textarea,summary,label,[onclick],[draggable=true],' + 'button,checkbox,combobox,link,menuitem,menuitemcheckbox,menuitemradio,option,radio,searchbox,slider,spinbutton,switch,tab,textbox,treeitem'.replace(/[^,]+/g, '[role=$&]');
  /** Whether a person types into it or chooses from it. */
  const taking = (el) => {
    if (el.matches('select')) return 'option';
    return el.editContext || el.matches(`textarea,${editor},[role=slider][aria-valuenow],[role=group] [role=spinbutton][tabindex]:not(input)`) || (el.matches('input') && !/^(button|checkbox|radio|submit|reset|image|file|hidden)$/.test(el.type)) ? 'text' : undefined;
  };
  /** A label that someone forgot to tie to its field, or tied to an id that is not there or on something else, as in Arco. A tap on it does nothing, so it is no more than words beside the field. */
  const isUntied = (el) => el.matches('label:not([onclick])') && !el.control;
  /** Whether a tap there is meant to do something, as far as a page tells. */
  const reacts = (el) => Boolean(el.closest(control) && !isUntied(el.closest(control))) || /^(pointer|grab|move)$/.test(getComputedStyle(el).cursor);
  // These hold other things, and can be far longer than what shows of them.
  const container = 'alertdialog,application,article,banner,complementary,contentinfo,dialog,document,feed,form,grid,group,list,listbox,main,menu,menubar,navigation,none,presentation,radiogroup,region,rowgroup,search,table,tablist,tabpanel,toolbar,tree,treegrid'.replace(/[^,]+/g, '[role=$&]');
  const shown = view ?? { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
  const parentOf = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const inside = (el, outer) => {
    for (let e = el; e; e = parentOf(e)) if (e === outer) return true;
    return false;
  };
  const styles = new Map();
  const styleOf = (el) => {
    if (!styles.has(el)) {
      const { position, overflowX, overflowY, display, transform } = getComputedStyle(el);
      styles.set(el, { position, clips: overflowX !== 'visible' && overflowY !== 'visible' && !/^(inline|contents)$/.test(display), transformed: transform !== 'none', isOnTop: el.matches(':popover-open,:modal') });
    }
    return styles.get(el);
  };
  /** The part of `el` that no scrolling area cuts off. */
  const visiblePart = (el, { left, top, right, bottom } = el.getBoundingClientRect()) => {
    const box = { left: Math.max(left, shown.left), top: Math.max(top, shown.top), right: Math.min(right, shown.right), bottom: Math.min(bottom, shown.bottom) };
    let { position, isOnTop } = styleOf(el);
    // The browser draws an open popover or dialog over all else, so nothing around it cuts it off.
    for (let e = parentOf(el); !isOnTop && e && e !== document.body && e !== document.documentElement; e = parentOf(e)) {
      const style = styleOf(e);
      // What is positioned escapes the areas around it that are not.
      const escapes = !style.transformed && (position === 'fixed' || (position === 'absolute' && style.position === 'static'));
      if (escapes) continue;
      isOnTop = style.isOnTop;
      if (style.clips) {
        const r = e.getBoundingClientRect();
        // A row that is just out of sight lies under the border, where a tap does not reach it. Drawings have no borders, and no `offsetWidth` either.
        const [across, down] = [e.offsetWidth ? r.width / e.offsetWidth : 0, e.offsetHeight ? r.height / e.offsetHeight : 0];
        const [x, y] = [r.left + e.clientLeft * across, r.top + e.clientTop * down];
        box.left = Math.max(box.left, x);
        box.top = Math.max(box.top, y);
        box.right = Math.min(box.right, across ? x + e.clientWidth * across : r.right);
        box.bottom = Math.min(box.bottom, down ? y + e.clientHeight * down : r.bottom);
      }
      position = style.position;
    }
    return box;
  };
  const name = (el) => {
    const words = (el.getAttribute('aria-label') || el.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    return `${el.tagName.toLowerCase()}${el.getAttribute('id') ? `#${el.getAttribute('id')}` : ''}${words ? ` "${words}"` : ''}`;
  };
  const hitAt = (x, y) => {
    let hit = document.elementFromPoint(x, y);
    // The real target can be inside a web component.
    for (let inner; (inner = hit?.shadowRoot?.elementFromPoint(x, y)) && inner !== hit; ) hit = inner;
    return hit;
  };
  /** What a tap on the middle of `el` would hit instead of it. */
  const cover = (el, x, y) => {
    const hit = hitAt(x, y);
    if (!hit || inside(hit, el) || inside(el, hit)) return undefined;
    // A label and its field act as one.
    const label = el.closest('label');
    if (el.control === hit || hit.control === el || (label && (inside(hit, label) || label.control === hit))) return undefined;
    // So do a label that floats over its field and the box of that field alone.
    if (el === label && el.control && inside(el.control, hit)) return undefined;
    // And so does a check box that nobody sees, laid over its own picture, as in Strapi.
    if (hit.matches('input[type=checkbox],input[type=radio]') && inside(el, hit.parentElement) && getComputedStyle(hit).opacity === '0') return undefined;
    // An empty, clear sheet over a row of its own only takes the taps for that row, as over the options of Varlet.
    const row = hit.parentElement;
    if (!hit.childNodes.length && row && inside(el, row) && row.offsetHeight <= 100 && getComputedStyle(row).cursor === 'pointer' && Math.abs(row.offsetWidth - hit.offsetWidth) < 5 && Math.abs(row.offsetHeight - hit.offsetHeight) < 5
      && getComputedStyle(hit).position === 'absolute' && getComputedStyle(hit).backgroundColor === 'rgba(0, 0, 0, 0)') return undefined;
    // Words that take no taps leave them to the card behind them, as in Home Assistant.
    if (getComputedStyle(el).pointerEvents === 'none') {
      const size = (e) => e.offsetWidth * e.offsetHeight;
      let card = parentOf(el);
      while (card && !inside(hit, card)) card = parentOf(card);
      // What is as large as the screen is no card, but lies behind an open question, as in Ionic.
      if (card && size(card) <= 1.5 * size(hit) && size(hit) < 0.9 * innerWidth * innerHeight) return undefined;
      // The box of a list can say itself that all of it is for taps, as in Varlet.
      if (card && card.offsetHeight <= 100 && [card, hit].every((e) => getComputedStyle(e).cursor === 'pointer')) return undefined;
    }
    return name(hit);
  };
  /** Browsers ignore a tap on these, and on what is inside them. */
  const isDisabled = (el) => {
    const label = el.closest('label');
    return Boolean(el.closest('button:disabled,input:disabled,select:disabled,textarea:disabled') || label?.control?.matches(':disabled'));
  };
  /** Whether `el` is what the web component `host` draws of itself, which then takes the taps for it. */
  const isDrawnBy = (host, el) => el.getRootNode().host === host && host.offsetWidth * host.offsetHeight <= 2 * el.offsetWidth * el.offsetHeight;
  /** A button or link, or the words in one, that is switched off by its style or by `inert`, so that a tap goes to what is behind it. Some dialogs do so while they open. */
  const letsThrough = (words, x, y) => {
    const el = words.closest('button,a[href],[role=button],[role=link]');
    if (!el) return false;
    const hit = hitAt(x, y);
    if (!hit || hit === el || !inside(el, hit) || hit.closest('a,button,label,summary,[role=button],[role=link],[onclick]')) return false;
    if (getComputedStyle(el).pointerEvents === 'none') return !isDrawnBy(hit, el);
    return reaches(el, (e) => e.inert);
  };
  // The menus and lists of Radix take all taps from the page while they are open, and so do those of Headless UI, by `inert`. A tap beside them only closes them.
  const KEEPER = '[role=menu],[role=listbox]';
  const keepsTaps = getComputedStyle(document.body ?? document.documentElement).pointerEvents === 'none';
  const hasInert = Boolean(document.querySelector('[inert]'));
  const reaches = (el, fits) => {
    for (let e = el; e; e = parentOf(e)) if (fits(e)) return true;
    return false;
  };
  const isInert = (el) => hasInert && reaches(el, (e) => e.inert);
  const isAbove = (el) => reaches(el, (e) => /absolute|fixed/.test(getComputedStyle(e).position));
  const keeper = (keepsTaps || hasInert) && [...document.querySelectorAll(KEEPER)].findLast((e) => getComputedStyle(e).pointerEvents !== 'none' && e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && e.offsetHeight > 0 && (keepsTaps || (!isInert(e) && isAbove(e))));
  const isShut = (el) => Boolean(keeper) && !el.closest(KEEPER) && ((keepsTaps && getComputedStyle(el).pointerEvents === 'none') || isInert(el));
  /** A choice in a menu, or a label, that takes no taps yet, because it is still opening. What is around it would get the tap and could close it. */
  const isAsleep = (el, x, y) => {
    if (!el.closest('label,[role=option],[role=listbox],[role=menu],[role^=menuitem],[role=treeitem],[role=tab]') || getComputedStyle(el).pointerEvents !== 'none') return false;
    const hit = hitAt(x, y);
    return Boolean(hit) && hit !== el && inside(el, hit) && !isDrawnBy(hit, el) && !hit.closest('[role=option],[role^=menuitem],[role=treeitem],[role=tab],a,button,label,[onclick]');
  };
  /** What slides or grows into its place right now, such as a sheet from the bottom. A tap would land where it was a moment ago. */
  const slides = new Set(
    document.getAnimations().flatMap(({ effect, playState, currentTime }) => {
      if (playState !== 'running' || !effect?.target || effect.pseudoElement) return [];
      const { progress, endTime } = effect.getComputedTiming();
      const isShort = progress !== null && endTime - currentTime < 2000; // not a banner that moves on and on
      return isShort && effect.getKeyframes().some((frame) => ['transform', 'translate', 'scale', 'clipPath', 'top', 'right', 'bottom', 'left', 'height', 'marginTop', 'marginBottom', 'marginLeft'].some((p) => p in frame)) ? [effect.target] : [];
    }),
  );
  const isSliding = (el) => {
    for (let e = slides.size && el; e; e = parentOf(e)) if (slides.has(e)) return true;
    return false;
  };
  const ownTaps = 'a[href],button,input,select,textarea,summary,[role=button],[role=link],[role=switch],[role=checkbox],[onclick]';
  /** A point on the words of `el` itself, where its middle belongs to a link or a button inside it, as in "I agree to the Terms". */
  const aimOn = (el, box) => {
    if (!el.matches(interactive) || el.matches(container)) return undefined;
    const taker = (x, y) => {
      const inner = hitAt(x, y)?.closest(ownTaps);
      return inner && inner !== el && inner !== el.control && inside(inner, el) ? inner : undefined;
    };
    if (!taker((box.x + box.right) / 2, (box.y + box.bottom) / 2)) return undefined;
    const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      if (!texts.currentNode.data.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(texts.currentNode);
      for (const r of range.getClientRects()) {
        const [left, top, right, bottom] = [Math.max(r.left, box.x), Math.max(r.top, box.y), Math.min(r.right, box.right), Math.min(r.bottom, box.bottom)];
        const [x, y] = [(left + right) / 2, (top + bottom) / 2];
        if (right > left && bottom > top && inside(hitAt(x, y), el) && !taker(x, y)) return { x: Math.round(x), y: Math.round(y) };
      }
    }
    return undefined;
  };
  const isBox = (el) => el.matches('input[type=checkbox],input[type=radio]');
  /** A box or a switch that is a web component. Some tell only scripts whether they are checked. */
  const isOwnBox = (el) => /-(checkbox|radio|switch)$/.test(el.localName) && [el.checked, el.selected].some((is) => typeof is === 'boolean');
  const isSeen = (el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  /** A transparent control that takes the taps for a picture of it. Behind a label, the label of a box or a file input is listed instead. */
  const isDrawnOver = (el, x, y) => {
    const picture = el.matches('input,select') && !(el.matches('input[type=checkbox],input[type=radio],input[type=file]') && el.closest('label')) && el.checkVisibility({ visibilityProperty: true }) && parentOf(el);
    if (!picture || !isSeen(picture)) return false;
    const hit = hitAt(x, y);
    return hit === el || (el.type === 'range' && hit === picture); // a slider inside its knob can leave the taps to it
  };
  /** Text for screen readers only, cut down to a dot, as beside the × that closes something. */
  const isForReaders = (el) => {
    const { width, height } = el.getBoundingClientRect();
    const { clip, clipPath } = getComputedStyle(el);
    return width <= 1 || height <= 1 || clip !== 'auto' || /^inset\((50|100)%/.test(clipPath);
  };
  /** Whether a plain button or link is the one in use of its row, where the page tells it by a class alone, as Payload's tabs do. */
  const isMarked = (el) => {
    const isInUse = (e) => /(^|[\s_-])(active|selected|current)(__[\w-]+)?(\s|$)/i.test(e.getAttribute('class') ?? '');
    if (!el.matches('a,button,[role=button]') || el.closest('[role=menu],[role=listbox],[role=grid]') || ['aria-selected', 'aria-current', 'aria-pressed', 'aria-expanded', 'aria-checked'].some((name) => el.hasAttribute(name))) return false;
    // Each can stand in an item of its own, which then has the class.
    const item = el.parentElement?.childElementCount === 1 ? el.parentElement : el;
    if (!isInUse(el) && !isInUse(item)) return false;
    const others = [...(item.parentElement?.children ?? [])].filter((e) => e !== item && e.localName === item.localName);
    return others.length > 0 && others.every((e) => (e.matches('a,button,[role=button]') || e.querySelector('a,button,[role=button]')) && !isInUse(e) && !(e.childElementCount === 1 && isInUse(e.firstElementChild)));
  };
  /** Where a slider or a progress bar stands. */
  const valueOf = (el) => {
    const own = el.matches('input[type=range],progress[value],meter');
    const [value, max] = own ? [el.value, el.max] : [el.getAttribute('aria-valuenow'), el.getAttribute('aria-valuemax')];
    if (value === null || (!own && !el.matches('[role=slider],[role=progressbar],[role=meter]'))) return undefined;
    return el.getAttribute('aria-valuetext') || (max ? `${value} of ${max}` : String(value));
  };
  /** What a person sees from the look of a control rather than from its text. */
  const statesOf = (el) => {
    const box = el.matches('label') && el.control;
    if (box && (isBox(box) || isOwnBox(box) || box.matches('[role=checkbox],[role=radio],[role=switch]'))) return statesOf(box); // the label has the name, and is often drawn instead of the box
    const aria = (name) => el.getAttribute(`aria-${name}`);
    // The words beside a box or a switch that a page draws, when it says that they are its name.
    if (boxNamedBy.get(el)) return statesOf(boxNamedBy.get(el));
    // The number in a badge belongs to the tab too, so its title alone would say nothing about it.
    const holder = !el.matches(interactive) && el.closest('[role=tab],[role=option],[role=radio],[role=checkbox],[role=switch],[role=treeitem]');
    if (holder && holder.innerText?.trim() !== el.innerText?.trim()) return statesOf(holder);
    // A label that is not tied to the box that it draws, as in Semantic UI.
    const [hiddenBox, another] = el.matches('label') && !box && el.parentElement ? el.parentElement.querySelectorAll('input[type=checkbox],input[type=radio]') : [];
    if (hiddenBox && !another && !el.contains(hiddenBox) && !isSeen(hiddenBox)) return statesOf(hiddenBox);
    const checked = isBox(el) || (isOwnBox(el) && !aria('checked')) ? (el.indeterminate ? 'mixed' : String(el.checked ?? el.selected)) : aria('checked');
    // Web Awesome says "not checked" of every plain entry in a menu, also of the one in use.
    const isPlain = checked === 'false' && el.getAttribute('role') === 'menuitem';
    // An entry with a box in it, as in Prefect's filters. The box itself has no name.
    const [boxIn, more] = !aria('checked') && el.matches('[role=menuitem],[role=option]') ? el.querySelectorAll('[role=checkbox],input[type=checkbox]') : [];
    // A day in a calendar is a button in a cell, and some say it of the cell only, as React DayPicker.
    const cell = el.matches('button,[role=button]') && el.closest('[role=gridcell][aria-selected=true]');
    const isChosen = Boolean(cell) && cell.innerText.trim() === el.innerText.trim();
    return [
      ...(boxIn && !more ? statesOf(boxIn).filter((state) => state.endsWith('checked')) : []),
      !isPlain && { true: 'checked', false: 'not checked', mixed: 'partly checked' }[checked],
      { true: 'pressed', false: 'not pressed', mixed: 'partly pressed' }[aria('pressed')],
      // A menu, a list of pages or a row of steps marks where the person is. A calendar marks today the same way, which nobody chose.
      (aria('selected') === 'true' || isChosen || isMarked(el) || (/-tab$/.test(el.localName) && !aria('selected') && el.active === true) || /^(page|step|location|true)$/.test(aria('current'))) && 'selected',
      { true: 'expanded', false: 'collapsed' }[aria('expanded')],
      valueOf(el),
      (el.matches(':disabled') || aria('disabled') === 'true') && 'disabled',
    ].filter(Boolean);
  };
  const namesOf = (el) => (el.getAttribute('aria-labelledby')?.split(/\s+/) ?? []).map((id) => id && el.getRootNode().getElementById(id)).filter(Boolean);
  const namedBy = (el) => namesOf(el).map((e) => e.textContent.trim()).filter(Boolean).join(' ');
  /** Texts that name a field without being its label, so a tap on them does nothing. */
  const names = new Set();
  /** A field in pieces, such as a date with a box each for month, day and year, and texts that name it, with the first of its pieces. */
  const piecesOf = new Map();
  /** Texts that name one drawn box, radio button or switch, and that one. Null for a text that names several. */
  const boxNamedBy = new Map();
  /** Which one of a row it is, such as "4 of 5", where a page says no more, as with the stars of Ant Design Vue. A screen reader says the same. */
  const placeInRow = (el) => {
    const [at, all] = el.matches('[role=radio]') ? [el.getAttribute('aria-posinset'), el.getAttribute('aria-setsize')] : [];
    return at && all && `${at} of ${all}`;
  };
  /** The names of boxes that the page puts beside them and does not tie to them. */
  const boxNames = new Map();
  /** The name of a control that shows only a picture. */
  const hiddenName = (el) => namedBy(el) || el.getAttribute('title') || el.querySelector('svg > title')?.textContent || (el.matches('[role=slider]') && trackName(el));
  /** The name of a slider that the page gave to the track around the knob. */
  const trackName = (el) => {
    const track = el.parentElement?.closest('[aria-label]:not([role])');
    return track?.querySelectorAll(interactive).length === 1 ? track.getAttribute('aria-label') : undefined;
  };
  /** The field that a label stands for on screen, because the field itself does not show: a drawn switch, or a hidden file input. */
  const drawnFor = (el) => {
    const field = el.matches('label') && el.control;
    if (!field) return undefined;
    const { width, height } = field.getBoundingClientRect();
    return isSeen(field) && width && height ? undefined : field;
  };
  /** The code editor or terminal around the field that it types into, which is too small or transparent to see. */
  const editorAround = (el) => {
    const holder = parentOf(el);
    const isSmall = (e) => e.offsetWidth <= 3 || e.offsetHeight <= 3;
    const isHidden = isSmall(el) || !isSeen(el) || (holder && isSmall(holder) && styleOf(holder).clips);
    if (!isHidden || el.isContentEditable || el.ariaHidden === 'true' || !el.checkVisibility({ visibilityProperty: true })) return undefined;
    for (let around = parentOf(el); around && !around.matches('form,fieldset,body'); around = parentOf(around)) {
      if (around.offsetWidth > 20 && around.offsetHeight > 10 && isSeen(around)) return around;
    }
    return undefined;
  };
  /** What draws a switch or a box that has no size itself and no label: the element around it, if that is about nothing else. */
  const drawnAround = (el) => {
    // CodeMirror 5, as in EasyMDE, gives its own no name.
    if (el.matches('textarea[aria-label],[role=textbox][aria-label]') || (el.matches('textarea') && !el.labels.length && parentOf(el)?.offsetHeight <= 3)) return editorAround(el);
    // React Aria hides the slider itself in its knob, as a dot.
    if (el.matches('input[type=range]') && Math.min(el.offsetWidth, parentOf(el)?.offsetWidth) <= 1 && el.checkVisibility({ visibilityProperty: true })) {
      for (let knob = parentOf(el), up = 0; knob && up < 3; knob = parentOf(knob), up++) if (knob.offsetWidth >= 8 && knob.offsetHeight >= 8) return isSeen(knob) ? knob : undefined;
    }
    if (!el.matches('input[type=checkbox],input[type=radio]') || el.labels.length || el.offsetWidth * el.offsetHeight || !el.checkVisibility({ visibilityProperty: true })) return undefined;
    const around = parentOf(el);
    return around?.querySelectorAll?.(interactive).length === 1 && isSeen(around) ? around : undefined;
  };
  /** What the page put into the slots of a control inside a web component, as in the button of `<x-button>Buy</x-button>`. */
  const slottedText = (el) => {
    if (!(el.getRootNode() instanceof ShadowRoot) || !el.matches(interactive) || el.matches(container)) return '';
    const nodes = [...el.querySelectorAll('slot')].flatMap((slot) => slot.assignedNodes({ flatten: true }));
    return nodes.map((n) => (n.nodeType === Node.TEXT_NODE ? n.data : (n.innerText ?? ''))).join(' ').replace(/\s+/g, ' ').trim();
  };
  /** Whether a control inside a web component has only words for screen readers itself, as a row of SAP's UI5 with "Is Active". */
  const saysOnlyForReaders = (el) => {
    if (!(el.getRootNode() instanceof ShadowRoot) || !el.querySelector('slot')) return false;
    const words = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (words.nextNode()) if (words.currentNode.data.trim() && !isForReaders(words.currentNode.parentElement)) return false;
    return true;
  };
  /** Whether all that `el` holds is in sight. Its text would tell of rows that are not. */
  const showsAll = (el, part) => {
    const { left, top, right, bottom } = el.getBoundingClientRect();
    if (part.left > left + 1 || part.top > top + 1 || part.right < right - 1 || part.bottom < bottom - 1) return false;
    const inner = [el];
    // With what web components draw, and what the page puts into them.
    for (let i = 0; i < inner.length && inner.length < 200; i++) {
      const e = inner[i];
      inner.push(...e.children, ...(e.shadowRoot?.children ?? []), ...(e.assignedElements?.() ?? []).filter((own) => !inner.includes(own)));
    }
    const isCut = (e) => (e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1) && styleOf(e).clips;
    const isWord = (e) => [...e.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.data.trim());
    return inner.length < 200 && !inner.some((e) => isCut(e) || (isWord(e) && isElsewhere(e) && isSeen(e)));
  };
  /** The words of a tall cell or row, as in the week of a calendar, without those that are scrolled out of sight above or below. */
  const wordsInView = (el, { top, bottom }) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    const words = [];
    for (let seen = 0; walker.nextNode() && seen < 500; seen++) {
      if (!walker.currentNode.data.trim()) continue;
      range.selectNodeContents(walker.currentNode);
      const { top: from, bottom: to, width } = range.getBoundingClientRect();
      if (width && (from + to) / 2 > top && (from + to) / 2 < bottom) words.push(walker.currentNode.data.trim());
    }
    return words.join('\n');
  };
  /**
   * Words that a style writes into an element that is empty otherwise, as in "Nothing here yet" or a badge, or beside the
   * text of one, as the names of the columns in a table made for phones. Not the signs of icon fonts.
   */
  const styledText = (el, hasOwn) => {
    // The value beside such a name is often an element of its own, as in changedetection.io.
    const hasText = hasOwn || Boolean(el.firstElementChild && el.matches('td,[role=cell],[data-label]'));
    if ((!hasText && (el.firstElementChild || el.shadowRoot || el.textContent.trim())) || el.matches('input,select,textarea,img,svg *,canvas,video,iframe,br')) return '';
    const { left, top, right, bottom } = el.getBoundingClientRect();
    if (right <= left || right <= shown.left || left >= shown.right || bottom <= shown.top || top >= shown.bottom) return ''; // styles take time to read
    const words = ['::before', '::after'].map((part) => {
      const style = getComputedStyle(el, part);
      if (hasText && (style.display === 'none' || style.visibility !== 'visible' || style.opacity === '0' || /icon|symbol/i.test(style.fontFamily))) return '';
      const [content] = style.content.split(/ \/ (?=")/); // what follows is for screen readers
      const strings = content.replace(/attr\(([\w-]+)\)/g, (_, name) => JSON.stringify(el.getAttribute(name) ?? '')).match(/"(\\.|[^"\\])*"/g) ?? [];
      return strings.map((quoted) => quoted.slice(1, -1).replace(/\\(.)/g, '$1')).join('');
    });
    const text = words.join(' ').replace(/[\ue000-\uf8ff]/g, '').trim();
    return /[\p{L}\p{N}]/u.test(text) ? text : '';
  };
  /** The hint in an empty text editor, which the common ones draw from one of these. */
  const placeholderOf = (el) => el.getAttribute('aria-placeholder') || (el.dataset.placeholder ?? el.querySelector('[data-placeholder]')?.dataset.placeholder);
  /** The name that the page gives an element for its tests. */
  const testIdOf = (el) => ['data-testid', 'data-test-id', 'data-test', 'data-cy', 'data-qa', 'flt-semantics-identifier'].map((name) => el?.getAttribute(name)).find(Boolean);
  /** Flutter numbers what it describes, anew each time. */
  // In a form with a field named "id", `form.id` is that field.
  const idOf = (el) => (el.getAttribute('id') ?? '').replace(/^flt-semantic-node-.*/s, '');
  /** Whether Flutter only says once more here what a button is called, as in a tooltip, which it does not mark. */
  const repeats = (el) => el.closest('flt-semantics')?.matches(':not([role],[flt-tappable])') && [...el.closest('flt-semantics-host').querySelectorAll('[role=button],[role=tab]')].some((e) => (e.ariaLabel ?? e.textContent) === el.textContent);
  const out = [];
  /** Text of an element that has no box of its own (`display: contents`, or an empty one), as in many dialogs that are web components. */
  const readBoxless = (el) => {
    for (const node of el.childNodes) {
      if (node.nodeType !== Node.TEXT_NODE || !node.data.trim()) continue;
      let around = node.assignedSlot ?? (el.shadowRoot ? null : el);
      while (around && getComputedStyle(around).display === 'contents') around = parentOf(around);
      const holder = around?.closest(interactive); // a button or a label has these words already
      if (!around || !isSeen(around) || (holder && !holder.matches(container))) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const { left: x, top: y, right, bottom } = visiblePart(around, range.getBoundingClientRect());
      if (right <= x || bottom <= y) continue;
      const coveredBy = cover(around, (x + right) / 2, (y + bottom) / 2);
      out.push({ text: node.data.trim().replace(/\s+/g, ' ').slice(0, 5000), id: '', role: 'text', x, y, width: right - x, height: bottom - y, ...(reacts(around) && { reacts: true }), ...(coveredBy && { coveredBy }) });
    }
  };
  /**
   * Name the box or switch of a component that holds nothing else but its words, and does not tie them, as in Bokeh and Panel.
   * Or the switch in a part of a page that is made the same way, where more words can explain it.
   */
  const nameBox = (root) => {
    const [inner, another] = [...root.querySelectorAll('a,button,input,select,textarea,summary,label,[role]:not([role=img]),[onclick]')].filter((el) => !isUntied(el));
    const box = inner ?? root.host;
    if (another || !box.matches('input[type=checkbox],input[type=radio],[role=switch]') || box.labels?.length || box.getAttribute('aria-label') || namedBy(box) || box.textContent.trim()) return;
    const drawn = [...root.querySelectorAll(':not(style,script,link)')].filter((el) => !box.contains(el) && el.offsetWidth);
    const [words, more] = drawn.filter((el) => [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.data.trim()));
    if (!words || (more && root.host) || (!root.host && reacts(words))) return;
    names.add(words);
    boxNamedBy.set(words, box);
    boxNames.set(box, words.textContent.trim());
    // Only what is drawn beside the words takes the tap.
    const picture = !inner && drawn.find((el) => !el.contains(words));
    if (picture) piecesOf.set(box, { group: box, piece: picture, isDrawnBox: true });
  };
  const fields = 'input:not([type=hidden]),textarea,select,[role=slider],[role=switch],[role=checkbox],[role=radio],[role=combobox],[contenteditable]:not([contenteditable=false])';
  // A code with a narrow box for each letter, as in Reka UI. Typing goes on from one to the next by itself.
  const isCode = (boxes) => boxes.length > 2 && boxes.every((e) => e.matches('input') && e.offsetWidth < 80 && e.offsetWidth === boxes[0].offsetWidth);
  // Materialize hides the browser's own list next to the one that it draws.
  const isReplaced = (el, row) => el.matches('select') && Boolean(row.querySelector('[role=combobox]'));
  const visit = (root) => {
    for (const el of root.querySelectorAll('[role=switch]')) {
      // Naive UI draws a form with the words in one box, and the switch in another.
      for (let around = el.parentElement, up = 0; around && around !== document.body && up < 3 && !boxNames.has(el); around = around.parentElement, up++) nameBox(around);
    }
    for (const field of root.querySelectorAll('input[aria-labelledby],textarea[aria-labelledby],select[aria-labelledby]')) {
      for (const el of namesOf(field)) {
        const holder = el.closest(interactive);
        if (!holder || holder.matches(container)) names.add(el);
      }
    }
    for (const box of root.querySelectorAll('[role=checkbox],[role=radio],[role=switch],input[type=checkbox],input[type=radio]')) {
      for (const el of namesOf(box)) if (el !== box && !box.contains(el)) boxNamedBy.set(el, boxNamedBy.has(el) ? null : box);
    }
    for (const group of root.querySelectorAll('[role=group][aria-labelledby],[role=group][aria-label]')) {
      // Or a code with a box for each digit.
      const piece = group.querySelector('[role=spinbutton]:is([contenteditable]:not([contenteditable=false]),[tabindex]:not(input)),input[maxlength="1"]');
      if (piece) for (const el of [group, ...namesOf(group)]) piecesOf.set(el, { group, piece });
    }
    // Dash ties a label to the box around the field, which browsers ignore. Its slider has a field for the number too.
    for (const el of root.querySelectorAll('label[for]')) {
      // Boxes for tags hide the field with the label, and draw another one right after it, as in Wagtail and Tagify.
      const isHidden = el.control?.matches('input:not([type=checkbox],[type=radio],[type=file]),textarea') && getComputedStyle(el.control).display === 'none';
      const group = isHidden ? el.control.nextElementSibling : !el.control && root.getElementById(el.htmlFor);
      const [piece, other, more] = group ? group.querySelectorAll('input:not([type=hidden],[type=checkbox],[type=radio],[type=file]),textarea,[role=slider]') : [];
      if (piece && !more && (!other || (!piece.matches('[role=slider]') && other.matches('[role=slider]')))) piecesOf.set(el, { group, piece });
    }
    // Around a phone number stands a button for the country as well, as with intl-tel-input. Being the first, it gets the taps on the label.
    for (const el of root.querySelectorAll('label:has(button)')) {
      const [piece, other] = el.control?.matches('button') ? [...el.querySelectorAll('input:not([type=hidden],[type=checkbox],[type=radio],[type=file]),textarea')].filter(isSeen) : [];
      if (piece && !other) piecesOf.set(el, { group: piece, piece });
    }
    // Or a label is tied to nothing, and only stands in one row with the field, as in Ant Design Mobile.
    for (const el of root.querySelectorAll('label:not([for])')) {
      if (el.control || reacts(el) || el.querySelector(interactive)) continue;
      let row = el.parentElement;
      for (let up = 0; row && up < 3 && !row.querySelector(fields); up++) row = row.parentElement;
      const inRow = row && row !== document.body ? [...row.querySelectorAll(fields)].filter((e) => !isReplaced(e, row)) : [];
      const [piece] = inRow;
      if (!piece || (inRow.length > 1 && !isCode(inRow.filter((e) => isSeen(e) && e.offsetWidth > 1))) || row.querySelectorAll('label').length > 1 || piece.labels?.length || namedBy(piece)) continue;
      if (piece.matches('[role=switch]')) boxNamedBy.set(el, piece);
      piecesOf.set(el, { group: piece, piece });
    }
    for (const el of root.querySelectorAll(root === document ? `body${editor},body *` : '*')) { // TinyMCE edits the body of a frame
      if (el.shadowRoot) nameBox(el.shadowRoot);
      read(el);
      if (el.shadowRoot) visit(el.shadowRoot);
    }
  };
  const parts = 'tr,li,article,section,nav,aside,form,fieldset,table,ul,ol,dl,dialog,[role=row],[role=listitem],[role=group],[role=region],[role=dialog]';
  /** Parts of the page that hold other things, for steps that look inside of one. By their names, and by all the words in them. */
  const readPart = (el) => {
    const { left: x, top: y, right, bottom } = visiblePart(el);
    if (right <= x || bottom <= y || !isSeen(el)) return;
    const names = [el.getAttribute('aria-label'), namedBy(el), el.matches('fieldset') && el.querySelector('legend')?.textContent].filter(Boolean);
    out.push({ part: [...names, el.textContent].map((t) => t.trim().replace(/\s+/g, ' ').slice(0, 5000)), text: '', id: '', role: '', x, y, width: right - x, height: bottom - y });
  };
  /** A text in pieces, such as a price with small cents or a title that comes in letter by letter. */
  const joinedText = (el) => {
    if (el.childElementCount < 2 || el.textContent.length > 200 || !/^(block|inline-block|list-item|table-cell)$/.test(getComputedStyle(el).display)) return '';
    const pieces = [...el.getElementsByTagName('*')];
    if (pieces.some((e) => !/^(span|b|i|em|strong|sup|sub|small|bdi|font|mark)$/.test(e.localName) || e.matches(interactive) || !/^inline(-block)?$/.test(getComputedStyle(e).display))) return '';
    return el.innerText.trim();
  };
  /** Most of a long page is out of sight, and its styles take time to read. */
  const isElsewhere = (el) => {
    const { left, top, right, bottom } = el.getBoundingClientRect();
    return right > left && bottom > top && (right <= shown.left || left >= shown.right || bottom <= shown.top || top >= shown.bottom);
  };
  /** A place in a picture that is a link of its own. Such an `<area>` has no box, only numbers that count from the corner of the picture. */
  const readArea = (el) => {
    const { name: map } = el.closest('map') ?? {};
    const picture = map && [...el.getRootNode().querySelectorAll('img[usemap]')].find((img) => img.useMap === `#${map}`);
    if (!picture || !isSeen(picture)) return;
    const { left, top, width: across, height: down } = picture.getBoundingClientRect();
    const [scaleX, scaleY] = [across / picture.offsetWidth || 1, down / picture.offsetHeight || 1];
    const at = el.coords.split(/[\s,;]+/).map(parseFloat).filter((n) => !Number.isNaN(n));
    const [xs, ys] = [0, 1].map((side) => at.filter((_, i) => i % 2 === side));
    const box = { circle: [at[0] - at[2], at[1] - at[2], at[0] + at[2], at[1] + at[2]], default: [0, 0, picture.offsetWidth, picture.offsetHeight] }[el.shape] ?? [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    if (!box.every(Number.isFinite)) return;
    const { left: x, top: y, right, bottom } = visiblePart(picture, { left: left + box[0] * scaleX, top: top + box[1] * scaleY, right: left + box[2] * scaleX, bottom: top + box[3] * scaleY });
    if (right <= x || bottom <= y) return;
    // The middle of a crooked place, such as a country, can belong to its neighbour.
    const spots = [0.5, 0.3, 0.7, 0.15, 0.85].flatMap((v, _, all) => all.map((u) => [x + (right - x) * u, y + (bottom - y) * v]));
    const holds = (u, v) =>
      el.shape !== 'poly' ||
      xs.reduce((within, x1, i) => {
        const [y1, x2, y2] = [ys[i], xs.at(i - 1), ys.at(i - 1)];
        return y1 > v !== y2 > v && u < ((x2 - x1) * (v - y1)) / (y2 - y1) + x1 ? !within : within;
      }, false);
    const spot = spots.find(([u, v]) => holds((u - left) / scaleX, (v - top) / scaleY) && [el, picture].includes(hitAt(u, v))); // not every browser tells the place
    const hit = hitAt(...spots[0]);
    const coveredBy = spot || !hit || hit === picture || hit.matches('area') ? undefined : name(hit);
    const text = el.getAttribute('aria-label') || el.alt || el.title;
    out.push({ text, id: el.getAttribute('id') || testIdOf(el) || '', role: el.getAttribute('role') || 'area', x, y, width: right - x, height: bottom - y, reacts: true, ...(spot && spot !== spots[0] && { aim: { x: Math.round(spot[0]), y: Math.round(spot[1]) } }), ...(coveredBy && { coveredBy }) });
  };
  /**
   * What React holds now of the table that draws itself into the picture `el`, as Glide Data Grid does: its columns and how far
   * it is scrolled. The page itself says nowhere where a cell is. An element can still point at what was drawn before.
   */
  const gridOf = (el) => {
    const path = [];
    for (let node = el[Object.keys(el).find((key) => key.startsWith('__reactFiber$'))]; node; node = node.return) path.push(node);
    let grid;
    for (let at = path.pop()?.stateNode?.current; at && path.length; ) {
      const next = path.pop();
      for (at = at.child; at && at !== next && at !== next.alternate; ) at = at.sibling;
      if (Array.isArray(at?.memoizedProps?.columns) && at.memoizedProps.rowHeight) grid = at.memoizedProps;
    }
    return grid;
  };
  /** A table that is painted. The one inside it for screen readers has the same cells, but not at once after scrolling. */
  const readPaintedTable = (el) => {
    const grid = isSeen(el) && gridOf(el);
    if (!grid) return;
    const { columns, rows = 0, rowHeight, headerHeight = 0, groupHeaderHeight = 0, enableGroups, freezeColumns = 0, cellXOffset = 0, cellYOffset = 0, translateX = 0, translateY = 0, getCellContent } = grid;
    const frame = el.getBoundingClientRect();
    const [scaleX, scaleY] = [frame.width / el.offsetWidth || 1, frame.height / el.offsetHeight || 1];
    const top = headerHeight + (enableGroups ? groupHeaderHeight : 0);
    const across = [];
    for (const [i, column] of columns.entries()) {
      if (i >= freezeColumns && i < cellXOffset) continue;
      const frozen = i < freezeColumns ? 0 : (across.findLast((c) => c.isFrozen)?.right ?? 0);
      const left = across.at(-1) && across.at(-1).isFrozen === i < freezeColumns ? across.at(-1).end : frozen + (i < freezeColumns ? 0 : translateX);
      across.push({ column: column.sourceIndex ?? i, title: column.title, isFrozen: i < freezeColumns, left: Math.max(left, frozen), right: left + column.width, end: left + column.width });
      if (left > el.offsetWidth) break;
    }
    const lines = [{ top: top - headerHeight, bottom: top }];
    for (let row = cellYOffset, y = top + translateY; row < rows && y < el.offsetHeight; row++) {
      const height = typeof rowHeight === 'function' ? rowHeight(row) : rowHeight;
      lines.push({ row, top: Math.max(y, top), bottom: y + height });
      y += height;
    }
    const holder = el.parentElement?.parentElement?.parentElement; // its own area for scrolling lies over the picture
    for (const { row, ...line } of lines) {
      const cells = [];
      for (const { column, title, left, right } of across) {
        const box = visiblePart(el, { left: frame.left + left * scaleX, top: frame.top + line.top * scaleY, right: Math.min(frame.left + right * scaleX, frame.right), bottom: Math.min(frame.top + line.bottom * scaleY, frame.bottom) });
        const { left: x, top: y } = box;
        if (box.right - x <= 1 || box.bottom - y <= 1) continue;
        const described = row !== undefined && el.querySelector(`[id="glide-cell-${column}-${row}"]`);
        const cell = row !== undefined && getCellContent?.([column, row]);
        const words = row === undefined ? title : (cell?.displayData ?? (typeof cell?.data === 'object' ? (Array.isArray(cell.data) ? cell.data.join(', ') : cell.copyData) : cell?.data) ?? described?.textContent);
        const hit = hitAt((x + box.right) / 2, (y + box.bottom) / 2);
        const coveredBy = hit && hit !== el && !(holder && inside(hit, holder)) ? name(hit) : undefined;
        const states = [cell?.kind === 'boolean' && (cell.data ? 'checked' : 'not checked'), described?.ariaSelected === 'true' && 'selected'].filter(Boolean);
        cells.push({ text: String(words ?? '').trim().slice(0, 5000), id: '', role: row === undefined ? 'columnheader' : 'gridcell', x, y, width: box.right - x, height: box.bottom - y, reacts: true, ...(states.length && { states }), ...(coveredBy && { coveredBy }) });
      }
      if (!cells.length) continue;
      const [first, last] = [cells[0], cells.at(-1)];
      out.push({ part: [cells.map((c) => c.text).join(' ')], text: '', id: '', role: '', x: first.x, y: first.y, width: last.x + last.width - first.x, height: first.height }, ...cells);
    }
  };
  const read = (el) => {
    if (el.localName === 'area') return readArea(el);
    if (el.localName === 'canvas' && el.firstElementChild?.matches('[role=grid]')) readPaintedTable(el);
    const around = drawnAround(el);
    if (!around && isElsewhere(el) && !el.parentElement?.closest(interactive)) return;
    // A web component shows its own text only where it has a slot for it.
    const ownText = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.data.trim() && (!el.shadowRoot || n.assignedSlot));
    if (ownText && (getComputedStyle(el).display === 'contents' || (el.shadowRoot && !(el.offsetWidth && el.offsetHeight)))) return readBoxless(el);
    if (el.matches(parts)) readPart(el);
    const styled = styledText(el, ownText);
    const joined = !ownText && !el.matches(interactive) && joinedText(el);
    if (!ownText && !styled && !joined && !el.matches(interactive) && !el.matches('img[alt]') && !idOf(el) && !testIdOf(el)) return;
    // Text for screen readers is somewhere beside what it names, so a tap belongs on the control around it.
    const holder = !around && !el.matches(interactive) && isForReaders(el) && el.parentElement?.closest(interactive);
    // So does a tap on a box that is cut down to a dot, with another one drawn in its label, as in Ark UI.
    const drawnIn = !around && isBox(el) && isForReaders(el) && el.labels?.[0];
    const place = around || drawnIn || (holder && !holder.matches(container) && holder) || el;
    const part = visiblePart(place);
    let { left: x, top: y, right, bottom } = part;
    if ((el.matches('option,select') || (el.localName === 'label' && el.control?.matches('[aria-hidden=true] select'))) && (right - x <= 1 || bottom - y <= 1)) return; // of a list that a drawn one stands in for
    if (right <= x || bottom <= y || !(around || isSeen(el) || isDrawnOver(el, (x + right) / 2, (y + bottom) / 2))) return;
    // Containers that only carry an id must not repeat all of their children's text.
    // A closed list shows the chosen option only.
    const rect = place.getBoundingClientRect();
    const size = rect.width * rect.height;
    const cut = size > (right - x) * (bottom - y) * 1.01 && { whole: size };
    const holdsMore = !ownText && (el.matches(container) || (el.matches('[role=treeitem]') && el.querySelector('[role=group]'))) && !el.matches('a,button,label,summary,[onclick]') && !showsAll(el, part);
    const isCutCell = !ownText && rect.height > bottom - y + 1 && el.matches('[role=row],[role=gridcell],[role=cell]');
    const visibleText = holdsMore ? '' : (isCutCell ? wordsInView(el, part) : el.matches('select') ? (el.selectedOptions[0]?.label ?? '') : ownText || el.matches(interactive) ? (el.innerText ?? (ownText ? el.textContent : '')) : '').replace(/^[\s\u200b\u2060]+|[\s\u200b\u2060]+$/g, ''); // a drawing has no innerText, and some editors keep a sign without a width in an empty field
    // Web components name their value for scripts, and show it in a field of their own.
    // The value of a box or a button, mostly "on", is for the server and not on screen. A bar shows no number either.
    const value = el.type === 'password' || isBox(el) || el.matches('progress,meter,button') || el.localName.includes('-') ? '' : el.matches('flt-semantics input[type=range]') ? el.ariaValueText : el.type === 'file' ? [...el.files].map((f) => f.name).join(', ') : el.value;
    const field = drawnFor(el);
    // A field with text in it keeps its name, as it does for a screen reader.
    // A button that shows no more than a sign or the key for it, as the tools of Excalidraw, says in its title what it does.
    const title = visibleText && visibleText.length <= 2 && el.matches('button,label,[role=button]') && (el.control?.getAttribute('aria-label') || el.getAttribute('title')?.trim());
    const givenName = (el.matches('[role=switch]') && namedBy(el)) || el.getAttribute('aria-label') || boxNames.get(el) || (el.matches('input,textarea,select') && !el.labels?.length && namedBy(el)) || (title && title.length > 2 && title);
    const text = givenName || (visibleText && saysOnlyForReaders(el) && slottedText(el)) || visibleText || slottedText(el) || (!ownText && styled) || joined || value || el.placeholder || (el.matches(editor) && placeholderOf(el)) || el.alt || (el.matches(interactive) && !el.matches('[role=tabpanel]') && hiddenName(el)) || (field && (field.getAttribute('aria-label') || hiddenName(field))) || placeInRow(el) || '';
    // A link that wraps has a part on each line, and the middle of them all can be outside every part.
    const lines = [...place.getClientRects()];
    // A finger on the edge between two lines can go to a field in the other one.
    if (lines.length > 1 && ![0, -5, 5].every((off) => inside(hitAt((x + right) / 2, (y + bottom) / 2 + off), place))) {
      const line = lines
        .map((r) => ({ x: Math.max(r.left, x), y: Math.max(r.top, y), right: Math.min(r.right, right), bottom: Math.min(r.bottom, bottom) }))
        .find((p) => p.right > p.x && p.bottom > p.y && inside(hitAt((p.x + p.right) / 2, (p.y + p.bottom) / 2), place));
      if (line) ({ x, y, right, bottom } = line);
    }
    // A tap on the name of a field in pieces belongs on the first of them, which can also lie over the name.
    const { group, piece, isDrawnBox } = piecesOf.get(el) ?? {};
    const at = piece && visiblePart(piece); // also where it shows only once the field has the focus
    const first = at && at.right > at.left && at.bottom > at.top && { x: (at.left + at.right) / 2, y: (at.top + at.bottom) / 2 };
    const isFree = first && inside(hitAt(first.x, first.y), piece);
    // Something else lies over that part, such as a list that is still open. It is a field all the same.
    const over = first && !isFree && !isDrawnBox ? hitAt(first.x, first.y) : null;
    const isUnder = Boolean(over) && !inside(over, group) && !inside(group, over);
    const coveredBy = isUnder ? name(over) : isFree && inside(hitAt((x + right) / 2, (y + bottom) / 2), group) ? undefined : cover(place, (x + right) / 2, (y + bottom) / 2);
    const aim = isUnder ? first : coveredBy ? undefined : isFree ? first : aimOn(place, { x, y, right, bottom });
    const width = right - x;
    const height = bottom - y;
    // A list where several can be chosen stays open, and can cover its own name.
    const list = el.matches('label') && (el.control ?? (el.id && el.getRootNode().querySelector(`[role=combobox][aria-labelledby~="${CSS.escape(el.id)}"]`)));
    const isOpenList = Boolean(list && list.matches('[role=combobox][aria-expanded=true]'));
    const states = [...statesOf(el), ...(isOpenList ? ['expanded'] : [])];
    const moving = isSliding(place) && { moving: true };
    const takes = (isFree || isUnder) && !isDrawnBox ? 'text' : taking((el.localName === 'label' && el.control) || el);
    // A field that takes no typing mostly shows the choice from a list that a script draws, as in TDesign.
    // The name of a list that takes typing as well belongs to that list, whatever else that is called.
    const isListName = Boolean(list && list.matches('input[role=combobox]'));
    const opens = (isOpenList || isListName || (el.matches('label') && piece?.matches('[role=combobox]')) || el.matches('[role=combobox],[aria-haspopup=listbox]') || (el.matches('input[readonly]') && el.type === 'text')) && { opens: true };
    out.push({
      text: String(text).trim().slice(0, 5000),
      id: idOf(el) || testIdOf(el) || field?.id || testIdOf(field) || '',
      ...(idOf(el) && testIdOf(el) && testIdOf(el) !== idOf(el) && { testId: testIdOf(el) }),
      role: el.getAttribute('role') || el.tagName.toLowerCase(),
      x,
      y,
      width,
      height,
      ...(aim && { aim }),
      ...(states.length && { states }),
      ...(text && reacts(place) ? { reacts: true } : isUntied(el) && { untied: true }),
      ...((isDisabled(el) || letsThrough(el, (x + right) / 2, (y + bottom) / 2)) && { disabled: true }),
      ...(el.closest('label')?.htmlFor && !el.closest('label').control && { loose: true }),
      ...(isShut(el) && { shutBy: name(keeper) }),
      ...(isAsleep(el, (x + right) / 2, (y + bottom) / 2) && { asleep: true }),
      ...((el.closest('[role=tooltip]') || repeats(el)) && { tooltip: true }),
      ...(names.has(el) && { names: true }),
      ...(el.matches('label[for]') && el.control && { labelFor: idOf(el.control) }),
      ...moving,
      ...cut,
      ...(takes && { takes }),
      ...(el.localName === 'option' && { isNative: true }),
      ...opens,
      ...((takes || opens) && (givenName || [...(el.labels ?? [])].some((l) => l.textContent.trim())) && { labelled: true }),
      ...((takes || opens) && givenName && givenName === (el.getAttribute('aria-label') || title) && !namedBy(el) && !el.labels?.length && { hushed: true }),
      ...(coveredBy && { coveredBy }),
    });
    // A name for screen readers is not on screen, but the text in a field is, or the 15 of "Tuesday, December 15th" in a calendar.
    const differs = ownText && !isForReaders(el) && visibleText.trim() !== el.getAttribute('aria-label')?.trim();
    // So is the text in an empty field that says what belongs there.
    const wanted = !visibleText && (el.matches(editor) ? placeholderOf(el) : el.matches(':placeholder-shown') && el.placeholder);
    const content = givenName && (el.matches('input,textarea,select') || differs || wanted) && (visibleText || (/^(checkbox|radio|range|color|file|password|hidden)$/.test(el.type) ? '' : el.value) || (wanted !== givenName && wanted));
    if (content) out.push({ text: content.trim().slice(0, 5000), id: '', role: 'text', x, y, width, height, ...(states.length && { states }), ...moving, ...cut, ...(takes && { takes, labelled: true }), ...(reacts(place) && { reacts: true }), ...(isDisabled(el) && { disabled: true }), ...(coveredBy && { coveredBy }) });
    // The hint of a field went away when somebody typed, and a flow that types once more still calls the field by it.
    const hint = takes === 'text' && el.matches('input,textarea') && !el.matches(':placeholder-shown') && el.placeholder.trim();
    if (hint && hint !== givenName) out.push({ ...out.at(-1), text: hint.slice(0, 5000), id: '', role: 'label', takes, reacts: true, unseen: true });
    if (styled && styled !== text) out.push({ text: styled.slice(0, 5000), id: '', role: 'text', x, y, width, height, ...moving, ...cut, ...(reacts(place) && { reacts: true }), ...(isDisabled(el) && { disabled: true }), ...(coveredBy && { coveredBy }) });
  };
  /** Text that stands in the page itself, as in a plain "Hello world" page. The page's own box would repeat everything else. */
  const readBareText = () => {
    const { body } = document;
    if (!body?.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return;
    for (const node of body.childNodes) {
      if (node.nodeType !== Node.TEXT_NODE || !node.data.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const r = range.getBoundingClientRect();
      const x = Math.max(r.left, shown.left);
      const y = Math.max(r.top, shown.top);
      const width = Math.min(r.right, shown.right) - x;
      const height = Math.min(r.bottom, shown.bottom) - y;
      if (width <= 0 || height <= 0) continue;
      const hit = document.elementFromPoint(x + width / 2, y + height / 2);
      const coveredBy = hit && !hit.contains(body) && name(hit);
      out.push({ text: node.data.trim().replace(/\s+/g, ' ').slice(0, 5000), id: '', role: 'text', x, y, width, height, ...(coveredBy && { coveredBy }) });
    }
  };
  readBareText();
  visit(document);
  return out;
}

/** In the page: where the content of a frame element is, and which part of it shows. Null when none does. */
function frameBox(el, view) {
  const shown = view ?? { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height || !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return null;
  const style = getComputedStyle(el);
  const scale = r.width / el.offsetWidth;
  const x = r.left + (el.clientLeft + parseFloat(style.paddingLeft)) * scale;
  const y = r.top + (el.clientTop + parseFloat(style.paddingTop)) * scale;
  const box = {
    left: Math.max(0, (shown.left - x) / scale),
    top: Math.max(0, (shown.top - y) / scale),
    right: Math.min(el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight), (shown.right - x) / scale),
    bottom: Math.min(el.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom), (shown.bottom - y) / scale),
  };
  return box.right > box.left && box.bottom > box.top ? { x, y, scale, view: box } : null;
}

/** In the page: how far to move a stroke from `from` to the side, so that it does not begin on a button beside what `at` lies in. */
export function clearSide([from, at, sides]) {
  const hitAt = ({ x, y }) => {
    let hit = document.elementFromPoint(x, y);
    for (let inner; (inner = hit?.shadowRoot?.elementFromPoint(x, y)) && inner !== hit; ) hit = inner;
    return hit;
  };
  const own = hitAt(at);
  const isForTaps = (el) => getComputedStyle(el).cursor === 'pointer';
  const isOther = (hit) => {
    const button = hit?.closest('button,a[href],input,select,textarea,[role=button],[role=link],[role=slider]') ?? (hit && isForTaps(hit) && !(own && isForTaps(own)) ? hit : null);
    return Boolean(button) && !button.contains(own);
  };
  // Browsers give a finger that comes down close to a button to that button.
  const isFree = ({ x, y }) => [[0, 0], [0, 12], [0, -12], [12, 0], [-12, 0]].every(([u, v]) => !isOther(hitAt({ x: from.x + x + u, y: from.y + y + v })));
  return sides.find(isFree) ?? { x: 0, y: 0 };
}

/** In the page: what covers the frame element at each point, or null. */
function coversOfFrame(el, points) {
  return points.map(([x, y]) => {
    let hit = document.elementFromPoint(x, y);
    for (let inner; (inner = hit?.shadowRoot?.elementFromPoint(x, y)) && inner !== hit; ) hit = inner;
    if (!hit || hit === el) return null;
    const words = (hit.getAttribute('aria-label') || hit.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    return `${hit.tagName.toLowerCase()}${hit.getAttribute('id') ? `#${hit.getAttribute('id')}` : ''}${words ? ` "${words}"` : ''}`;
  });
}

/** In the page: scroll the innermost area around `el` that can still move. */
function scrollAround(el, { x, y }) {
  const parentOf = (e) => e.assignedSlot ?? e.parentElement ?? e.getRootNode().host;
  /** How large `e` is drawn on a page that is zoomed or scaled. Its scroll position does not count that. */
  const scaleOf = (e) => {
    const { width, height } = e.getBoundingClientRect();
    const [across, down] = [width / e.offsetWidth, height / e.offsetHeight];
    return across > 0 && Math.abs(across - down) < 0.05 * down ? across : 1; // a turned one has other sides
  };
  /** `scrollBy` tells nothing, so compare the position before and after. */
  const moves = (target, read, scale = 1) => {
    const [left, top] = read();
    target.scrollBy({ left: x / scale, top: y / scale, behavior: 'instant' });
    const [newLeft, newTop] = read();
    return newLeft !== left || newTop !== top;
  };
  // Long lists draw their rows only once they are in sight. A tab in the background draws nothing.
  const drawn = () =>
    new Promise((resolve) => {
      setTimeout(resolve, 200, true);
      requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)));
    });
  for (let e = el; e; e = parentOf(e)) {
    const style = getComputedStyle(e);
    if (!/auto|scroll/.test(x ? style.overflowX : style.overflowY)) continue;
    if (moves(e, () => [e.scrollLeft, e.scrollTop], scaleOf(e))) return drawn();
  }
  return moves(window, () => [scrollX, scrollY]) && drawn();
}

/**
 * In the page: scroll the areas around an element, as fingers could, until it shows. `at` is the element, or the
 * document to look for one with this text or id in. Returns whether one shows now.
 */
function reveal(at, wanted) {
  const parentOf = (e) => e.assignedSlot ?? e.parentElement ?? e.getRootNode().host;
  const page = document.scrollingElement;
  /** How large `e` is drawn on a page that is zoomed or scaled. Its scroll position does not count that. */
  const scaleOf = (e) => {
    const { width, height } = e.getBoundingClientRect();
    const [across, down] = [width / e.offsetWidth, height / e.offsetHeight];
    return across > 0 && Math.abs(across - down) < 0.05 * down ? across : 1; // a turned one has other sides
  };
  const middle = (r) => ({ x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 });
  const show = (el) => {
    const moved = [];
    const move = (area, x, y) => {
      moved.push([area, area.scrollLeft, area.scrollTop]);
      const scale = area === page ? 1 : scaleOf(area);
      area.scrollBy({ left: x / scale, top: y / scale, behavior: 'instant' });
    };
    const reached = () => {
      for (let e = parentOf(el); e && e !== document.body && e !== document.documentElement; e = parentOf(e)) {
        const { overflowX, overflowY, display } = getComputedStyle(e);
        if ((overflowX === 'visible' && overflowY === 'visible') || /^(inline|contents)$/.test(display)) continue;
        const [from, r] = [middle(el.getBoundingClientRect()), e.getBoundingClientRect()];
        const to = middle(r);
        // Nobody can scroll what is only cut off, such as a menu that waits outside the screen. A long row of tabs has arrows for that.
        const isTabs = overflowX === 'hidden' && el.closest('[role=tab]') && e.querySelector('[role=tablist]');
        move(e, isTabs || /auto|scroll/.test(overflowX) ? from.x - to.x : 0, /auto|scroll/.test(overflowY) ? from.y - to.y : 0);
        const { x, y } = middle(el.getBoundingClientRect());
        if (x < r.left || x > r.right || y < r.top || y > r.bottom) return false;
      }
      const locked = [document.documentElement, document.body].some((e) => /hidden|clip/.test(getComputedStyle(e).overflowY));
      const { x, y } = middle(el.getBoundingClientRect());
      if (!locked) move(page, x < 0 || x > innerWidth ? x - innerWidth / 2 : 0, y - innerHeight / 2);
      const now = middle(el.getBoundingClientRect());
      return now.x >= 0 && now.x <= innerWidth && now.y >= 0 && now.y <= innerHeight;
    };
    const isOnTop = () => {
      const { x, y } = middle(el.getBoundingClientRect());
      const hit = document.elementFromPoint(x, y);
      return hit && (el.contains(hit) || hit.contains(el));
    };
    if (wanted?.onlyAsk && isOnTop()) return false; // it already shows
    if (reached()) {
      if (!wanted?.onlyAsk) return true;
      // One that something else covers now is still covered after scrolling.
      const helps = !wanted.enabled || isOnTop();
      for (const [area, left, top] of moved.reverse()) area.scrollTo({ left, top, behavior: 'instant' });
      return helps;
    }
    for (const [area, left, top] of moved.reverse()) area.scrollTo({ left, top, behavior: 'instant' });
    return false;
  };
  if (!wanted) return show(at);

  const look = (text) => (wanted.exact ? text.replace(/\s+/g, ' ').trim() : text.replace(/\s+/g, ' ').trim().toLowerCase());
  const want = wanted.text && look(wanted.text);
  /** The name that the page gives an element for its tests. */
  const testIdOf = (el) => ['data-testid', 'data-test-id', 'data-test', 'data-cy', 'data-qa', 'flt-semantics-identifier'].map((name) => el?.getAttribute(name)).find(Boolean);
  const found = [];
  const visit = (root) => {
    for (const el of root.querySelectorAll('*')) {
      if (el.shadowRoot) visit(el.shadowRoot);
      if (wanted.id && el.getAttribute('id') !== wanted.id && testIdOf(el) !== wanted.id) continue;
      if (wanted.enabled && el.closest(':disabled,[aria-disabled=true]')) continue;
      if (want) {
        const shows = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.data.trim()) || el.matches('a,button,label,summary,[role]');
        const texts = [el.getAttribute('aria-label'), el.getAttribute('placeholder'), shows && (el.innerText ?? el.textContent), el.matches('input[type=submit],input[type=button]') && el.value, el.getAttribute('alt')].filter(Boolean).map(look);
        const whole = texts.includes(want);
        if (!whole && (wanted.exact || !texts.some((text) => text.includes(want)))) continue;
        found.push({ el, whole });
      } else found.push({ el, whole: true });
    }
  };
  visit(at);
  const { width, height } = { width: innerWidth, height: innerHeight };
  const size = ({ el }) => {
    const r = el.getBoundingClientRect();
    return Math.min(r.width * r.height, width * height);
  };
  return found
    .filter(({ el }) => size({ el }) && el.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
    .sort((a, b) => b.whole - a.whole || size(a) - size(b))
    .slice(0, 20)
    .some(({ el }) => show(el));
}

/** Whether what is in the middle of each box stays in its place while the page scrolls, such as a bar at the top. */
export function staysInPlace(boxes) {
  return boxes.map(({ x, y, width, height }) => {
    for (let e = document.elementFromPoint(x + width / 2, y + height / 2); e; e = e.parentElement ?? e.getRootNode().host) {
      if (/fixed|sticky/.test(getComputedStyle(e).position)) return true;
    }
    return false;
  });
}

/** Scroll to an element that no swipe over the middle of the screen reaches, also in a frame. With `onlyAsk`, the page stays where it is, and the answer is whether scrolling helps, with `enabled` to one that takes a tap. */
export async function revealIn(frame, wanted) {
  const root = await frame.evaluateHandle(() => document);
  if (await root.evaluate(reveal, wanted)) {
    if (wanted.onlyAsk) return true;
    for (let inner = frame; inner.parentFrame(); inner = inner.parentFrame()) {
      if (!(await (await inner.frameElement()).evaluate(reveal))) return false;
    }
    return true;
  }
  for (const child of frame.childFrames()) if (await within(() => revealIn(child, wanted), false)) return true;
  return false;
}

/** In the page: the words beside something with this name that the page's styles show only under the pointer, such as the buttons of a row. An empty text when nothing stands beside it. */
function hoverPlace({ text, id }) {
  const plain = (words) => (words || '').replace(/\s+/g, ' ').trim();
  const look = (words) => plain(words).toLowerCase();
  const shows = (e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  const testIds = ['id', 'data-testid', 'data-test-id', 'data-test', 'data-cy', 'data-qa'];
  const isNamed = (e) => (!id || testIds.some((name) => e.getAttribute(name) === id)) && (!text || [e.getAttribute('aria-label'), e.getAttribute('title'), e.getAttribute('alt'), e.childElementCount < 5 && e.textContent].some((words) => look(words) === look(text)));
  const hidden = [...document.querySelectorAll('body *')].filter((e) => isNamed(e) && !shows(e)).slice(0, 20);
  if (!hidden.length) return null;
  const selectors = [];
  const keep = (selector, style) => {
    if (/(?<!\\):hover/.test(selector) && (Number(style.opacity) > 0 || style.visibility === 'visible' || (style.display && style.display !== 'none'))) selectors.push(selector.replace(/(?<!\\):hover/g, ''));
  };
  const read = (rules, around) => {
    for (const rule of rules) {
      const own = rule.selectorText;
      const selector = !own ? around : !around ? own : own.includes('&') ? own.replaceAll('&', `:is(${around})`) : `:is(${around}) ${own}`;
      if (selector && rule.style) keep(selector, rule.style);
      if (rule.cssRules) read(rule.cssRules, selector);
    }
  };
  for (const sheet of [...document.styleSheets, ...document.adoptedStyleSheets]) {
    try {
      read(sheet.cssRules);
    } catch {} // the sheet of another site cannot be read
  }
  const matches = (e, selector) => {
    try {
      return e.matches(selector);
    } catch {
      return false;
    }
  };
  for (const el of hidden) {
    let e = el;
    while (e && !selectors.some((selector) => matches(e, selector))) e = e.parentElement;
    if (!e) continue;
    for (let row = e.parentElement; row && row !== document.body; row = row.parentElement) {
      const texts = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
      let words;
      while (!words && texts.nextNode()) if (!texts.currentNode.parentElement.matches('script,style') && shows(texts.currentNode.parentElement)) words = plain(texts.currentNode.data);
      if (words) return words.slice(0, 40);
    }
    return '';
  }
  return null;
}

/** The words beside something that shows only under the pointer, also in a frame, or null. */
export async function hoverPlaceIn(frame, wanted) {
  const words = await within(() => frame.evaluate(hoverPlace, wanted), null);
  if (words !== null) return words;
  for (const child of frame.childFrames()) {
    const inner = await hoverPlaceIn(child, wanted);
    if (inner !== null) return inner;
  }
  return null;
}

/** In the page: the innermost element at a point. */
function elementAt({ x, y }) {
  let hit = document.elementFromPoint(x, y) ?? document.documentElement;
  for (let inner; (inner = hit.shadowRoot?.elementFromPoint(x, y)) && inner !== hit; ) hit = inner;
  return hit;
}

/**
 * Whether a script or a scroll moves this element right now, which was last seen as `seen` says and is tapped at `point`. Something
 * that never comes to rest, such as a floating button, does not count. 'left' when it rests, but nothing of its size is there any more.
 */
export async function isMovingIn(frame, point, seen) {
  const hit = await frame.evaluateHandle(elementAt, point);
  try {
    const child = await hit.contentFrame();
    const box = child && (await hit.evaluate(frameBox));
    const inside = box && within(() => isMovingIn(child, { x: (point.x - box.x) / box.scale, y: (point.y - box.y) / box.scale }, { x: (seen.x - box.x) / box.scale, y: (seen.y - box.y) / box.scale, width: seen.width / box.scale, height: seen.height / box.scale, whole: seen.whole / box.scale ** 2 }), false);
    const moves = await hit.evaluate(async (hit, { x, y, seen: { x: left, y: top, width, height, whole } }) => {
      const middle = (el) => {
        const { left, top, right, bottom } = el.getBoundingClientRect();
        return { x: (left + right) / 2, y: (top + bottom) / 2 };
      };
      // It can have left the point already. So watch what has its size close by, too.
      const isAlike = (el) => {
        const [across, down] = [el.offsetWidth, el.offsetHeight];
        // What comes in from outside the screen showed only a part of itself.
        if (whole ? Math.abs(across * down - whole) > whole * 0.05 : Math.abs(across - width) >= 2 || Math.abs(down - height) >= 2) return false;
        const at = middle(el);
        return Math.hypot(at.x - x, at.y - y) < 400;
      };
      const alike = [...document.querySelectorAll('body *')].slice(0, 5000).filter(isAlike);
      const watched = [hit, ...alike];
      const before = watched.map(middle);
      // How much of it shows. Syncfusion closes a list again that is tapped while it still fades in.
      const showing = () => {
        let share = 1;
        for (let e = hit; e; e = e.assignedSlot ?? e.parentElement ?? e.getRootNode().host) share *= Number(getComputedStyle(e).opacity);
        return share;
      };
      const shown = showing();
      // A page in the background draws nothing, and a busy machine takes its time.
      await Promise.race([new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))), new Promise((resolve) => setTimeout(resolve, 500))]);
      const isAppearing = showing() > shown;
      const moving = watched.filter((el, i) => {
        if (el === hit && isAppearing) return true;
        const at = middle(el);
        return Math.hypot(at.x - before[i].x, at.y - before[i].y) >= 0.5;
      });
      if (!moving.length) {
        const isThere = (el) => {
          const at = middle(el);
          return Math.hypot(at.x - left - width / 2, at.y - top - height / 2) < 2;
        };
        // Looked for from `document`, what a web component draws inside itself does not come up.
        const isInside = () => {
          for (let e = hit; e; e = e.assignedSlot ?? e.parentElement ?? e.getRootNode().host) if (e.offsetWidth && isAlike(e) && isThere(e)) return true;
          return false;
        };
        return !whole && alike.length > 0 && !alike.some(isThere) && !isInside() && 'left';
      }
      const endless = document.getAnimations().filter(({ effect, playState }) => playState === 'running' && effect?.target && effect.getComputedTiming().endTime === Infinity);
      return moving.some((el) => !endless.some(({ effect }) => effect.target.contains(el)));
    }, { ...point, seen });
    return moves || (await inside) || false;
  } finally {
    await hit.dispose().catch(() => {});
  }
}

const within = (work, fallback) => {
  let timer;
  const late = new Promise((resolve) => (timer = setTimeout(resolve, FRAME_TIMEOUT, fallback)));
  // A frame can go away while it is read; what it showed is gone then too.
  return Promise.race([work().catch(() => fallback), late]).finally(() => clearTimeout(timer));
};

/** In the page: ask an app made with Flutter to describe its screen, as a screen reader does. It paints itself into a picture, and has no elements before that. */
async function describeFlutter() {
  const find = (selector) => {
    const views = document.querySelectorAll('flutter-view,flt-glass-pane');
    const roots = [document, ...[...views].map((view) => view.shadowRoot).filter(Boolean)]; // older versions keep it in there
    return roots.flatMap((root) => [...root.querySelectorAll(selector)]);
  };
  // The page has loaded long before the app in it shows anything.
  while (window._flutter && performance.now() < 8000 && !find('flt-semantics-placeholder,flt-semantics').length) await new Promise((resolve) => setTimeout(resolve, 20));
  if (!document.querySelector('flutter-view,flt-glass-pane')) return;
  const buttons = find('flt-semantics-placeholder:not([data-asked])');
  for (const el of buttons) {
    el.setAttribute('data-asked', '');
    const { x, y, width, height } = el.getBoundingClientRect();
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: x + width / 2, clientY: y + height / 2 })); // on phones only its middle counts
  }
  // It comes in parts, the outer ones first.
  const until = performance.now() + 1500;
  for (let count = 0, since = until; buttons.length && performance.now() < Math.min(until, since + 150); ) {
    await new Promise((resolve) => setTimeout(resolve, 20));
    const now = find('flt-semantics').length;
    if (now !== count) [count, since] = [now, performance.now()];
  }
  // It lays nameless sheets over all of it, which take the focus from a field that is tapped.
  for (const host of find('flt-semantics-host:not(:has(> style))')) {
    const style = document.createElement('style');
    style.textContent = 'flt-semantics:not([role],[aria-label],[flt-tappable]):empty { pointer-events: none !important }';
    host.append(style);
  }
}

/** Every element on screen in this frame and the frames inside it, in the coordinates of this frame. */
export async function readFrame(frame, view) {
  const [own, ...embedded] = await Promise.all([
    frame.evaluate(describeFlutter).then(() => frame.evaluate(readElements, view)),
    ...frame.childFrames().map((child) => within(() => readChild(child, view), [])),
  ]);
  return [...own, ...embedded.flat()];
}

async function readChild(child, parentView) {
  const el = await child.frameElement();
  const box = await el.evaluate(frameBox, parentView);
  if (!box) return [];
  const elements = (await readFrame(child, box.view)).map((e) => ({
    ...e,
    x: box.x + e.x * box.scale,
    y: box.y + e.y * box.scale,
    width: e.width * box.scale,
    height: e.height * box.scale,
    ...(e.whole && { whole: e.whole * box.scale ** 2 }),
    ...(e.aim && { aim: { x: Math.round(box.x + e.aim.x * box.scale), y: Math.round(box.y + e.aim.y * box.scale) } }),
  }));
  const covers = await el.evaluate(coversOfFrame, elements.map((e) => (e.aim ? [e.aim.x, e.aim.y] : [e.x + e.width / 2, e.y + e.height / 2])));
  return elements.map((e, i) => (covers[i] ? { ...e, coveredBy: covers[i] } : e));
}

/** In the page: the box of the innermost area around `el` that scrolls this way, if it is not the page itself. Sideways also one that only cuts off its content, as a row that a script moves. */
function areaAround(el, sideways) {
  let clipping = null;
  let isMoved = false; // by a script, which writes the place into the style, as in a wheel to pick from
  for (let e = el; e && e !== document.body && e !== document.documentElement; e = e.assignedSlot ?? e.parentElement ?? e.getRootNode().host) {
    const { overflowX, overflowY } = getComputedStyle(e);
    const scrolls = /auto|scroll/.test(sideways ? overflowX : overflowY);
    const clips = !clipping && (sideways ? /hidden|clip/.test(overflowX) && e.scrollWidth > e.clientWidth + 20 : isMoved && /hidden|clip/.test(overflowY) && e.scrollHeight > e.clientHeight + 20);
    isMoved ||= /translate|matrix/.test(e.style?.transform);
    if (!scrolls && !clips) continue;
    if (sideways ? e.scrollWidth <= e.clientWidth : e.scrollHeight <= e.clientHeight) continue;
    // On a zoomed or scaled page the box is drawn larger or smaller than it counts itself.
    const { left, top, width, height } = e.getBoundingClientRect();
    const [across, down] = [(e.offsetWidth && width / e.offsetWidth) || 1, (e.offsetHeight && height / e.offsetHeight) || 1];
    const area = { x: left + e.clientLeft * across, y: top + e.clientTop * down, width: e.clientWidth * across, height: e.clientHeight * down };
    if (scrolls) return area;
    clipping = area;
  }
  return clipping;
}

/** What `ask`, a function for the page, says about the innermost element at `point`. */
async function askAt(frame, point, ask, otherwise) {
  const hit = await frame.evaluateHandle(elementAt, point);
  try {
    const child = await hit.contentFrame();
    const box = child && (await hit.evaluate(frameBox));
    if (box) return await within(() => askAt(child, { x: (point.x - box.x) / box.scale, y: (point.y - box.y) / box.scale }, ask, otherwise), otherwise);
    return await hit.evaluate(ask);
  } finally {
    await hit.dispose().catch(() => {});
  }
}

/** Whether the browser itself drags what is at `point`, as HTML's `draggable` asks for. */
export const isDraggableAt = (frame, point) =>
  askAt(
    frame,
    point,
    (el) => {
      for (let e = el; e; e = e.assignedSlot ?? e.parentElement ?? e.getRootNode().host) if (e.getAttribute('draggable') === 'true') return true;
      return false;
    },
    false,
  );

/** Whether the page keeps every movement of a finger at `point` for itself, as a drawing board does, so that none can scroll. */
export const takesFingersAt = (frame, point) =>
  askAt(
    frame,
    point,
    (el) => {
      for (let e = el; e; e = e.assignedSlot ?? e.parentElement ?? e.getRootNode().host) if (getComputedStyle(e).touchAction === 'none') return true;
      return false;
    },
    false,
  );

/** The options of the list at `point` that a tap opens. The browser draws them outside the page. */
export const optionsAt = (frame, point) =>
  askAt(
    frame,
    point,
    (el) => {
      const list = el.closest('select:enabled');
      return list && !list.multiple && list.size <= 1 ? [...list.options].map((o) => o.label) : [];
    },
    [],
  );

/**
 * In the page: an empty place close to the element with this box, for a tap that closes the list or calendar that lies
 * over it, as a person would. Null where nothing of that kind covers it, or no place is empty.
 */
function emptySpot({ x, y, width, height, aim, control, shutBy }, keeper) {
  if (shutBy) {
    // The page takes no taps while this menu is open, and would not say what lies where. By the time the finger leaves, it does again.
    const own = document.body.getAttribute('style');
    const open = [...document.querySelectorAll('[role=menu],[role=listbox]')].findLast((e) => getComputedStyle(e).pointerEvents !== 'none' && e.offsetHeight > 0 && !e.closest('[inert]'));
    const inert = [...document.querySelectorAll('[inert]')];
    document.body.style.setProperty('pointer-events', 'auto', 'important');
    for (const e of inert) e.inert = false;
    try {
      return emptySpot({ x, y, width, height, aim, control }, open);
    } finally {
      for (const e of inert) e.inert = true;
      if (own === null) document.body.removeAttribute('style');
      else document.body.setAttribute('style', own);
    }
  }
  const parentOf = (e) => e.assignedSlot ?? e.parentElement ?? e.getRootNode().host;
  const inside = (e, outer) => {
    for (; e; e = parentOf(e)) if (e === outer) return true;
    return false;
  };
  // Inside a web component the answer holds the elements around it, too.
  const stackAt = (root, at) => root.elementsFromPoint(at.x, at.y).filter((e) => root.contains(e)).flatMap((e) => (e.shadowRoot ? [...stackAt(e.shadowRoot, at), e] : [e]));
  const isMeant = (e) => {
    const r = e.getBoundingClientRect();
    return Math.abs(r.left - x) < 2 && Math.abs(r.top - y) < 2 && Math.abs(r.width - width) < 2 && Math.abs(r.height - height) < 2;
  };
  const target = stackAt(document, { x: x + width / 2, y: y + height / 2 }).find(isMeant);
  const [cover] = keeper ? [keeper] : stackAt(document, aim);
  if (!target || !cover || inside(cover, target)) return null;
  // What opened over the page, such as a list, a calendar or a menu. A question over the whole page stays.
  let popup;
  for (let e = cover; e && !inside(target, e); e = parentOf(e)) if (/absolute|fixed/.test(getComputedStyle(e).position) || e.matches(':popover-open')) popup = e;
  const size = popup?.getBoundingClientRect();
  if (!popup || size.width * size.height > (innerWidth * innerHeight) / 2 || popup.matches('[aria-modal=true],:modal')) return null;
  const isEmpty = (at, around) => {
    const [hit] = stackAt(document, at);
    if (!hit || inside(hit, popup) || inside(hit, target) || !inside(hit, around) || hit.matches('html,iframe,canvas,video,img,svg,svg *')) return false;
    // What is around the element as well gets the tap that is meant, too.
    for (let e = hit; e && !inside(target, e); e = parentOf(e)) if (e.matches(control) || e.isContentEditable) return false;
    return !/^(pointer|grab|move|text|crosshair)$/.test(getComputedStyle(hit).cursor);
  };
  const STEP = 12;
  for (let around = parentOf(target); around; around = parentOf(around)) {
    const r = around.getBoundingClientRect();
    const spots = [];
    for (let v = Math.max(r.top, 0) + STEP; v < Math.min(r.bottom, innerHeight) - STEP; v += STEP) {
      for (let u = Math.max(r.left, 0) + STEP; u < Math.min(r.right, innerWidth) - STEP; u += STEP) spots.push({ x: u, y: v });
    }
    const far = (at) => Math.hypot(at.x - x - width / 2, at.y - y - height / 2);
    // A finger is wide, and browsers move its tap to what is close by.
    const spot = spots.sort((a, b) => far(a) - far(b)).find((at) => [[0, 0], [STEP, 0], [-STEP, 0], [0, STEP], [0, -STEP]].every(([u, v]) => isEmpty({ x: at.x + u, y: at.y + v }, around)));
    if (spot) return spot;
    // Around a dialog, a tap can close it.
    if (around.matches('dialog,[role=dialog],[role=alertdialog],[popover]')) return null;
  }
  return null;
}
const CONTROL = `a[href],button,input,select,textarea,summary,label,[onclick],[draggable=true],${'button,checkbox,combobox,link,menuitem,menuitemcheckbox,menuitemradio,option,radio,searchbox,slider,spinbutton,switch,tab,textbox,treeitem'.replace(/[^,]+/g, '[role=$&]')}`;
export const emptySpotBeside = (frame, { x, y, width, height, shutBy }, aim) => frame.evaluate(emptySpot, { x, y, width, height, shutBy, aim, control: CONTROL });

/**
 * In the page: where these words begin, end and have their middle, in the text around `el`. Null where they are not. With `show`,
 * scroll to them instead where a list or the edge of the screen hides them all, and return whether that moved anything.
 */
function findWords(el, { words, show }) {
  const chars = (text) => [...text.replace(/\s/g, ' ')].flatMap((c) => [...c.toLowerCase()].map((lower) => ({ lower, length: c.length })));
  const want = words.replace(/\s+/g, ' ').trim().toLowerCase();
  for (let around = el; around && around !== document.documentElement; around = around.parentElement ?? around.getRootNode().host) {
    const spots = [];
    const walker = document.createTreeWalker(around, NodeFilter.SHOW_TEXT);
    for (let node; (node = walker.nextNode()); ) {
      let offset = 0;
      for (const { lower, length } of chars(node.data)) {
        if (lower !== ' ' || (spots.length && spots.at(-1).lower !== ' ')) spots.push({ lower, node, offset, length });
        offset += length;
      }
    }
    const text = spots.map(({ lower }) => lower).join('');
    const linesAt = (start) => {
      const [first, last] = [spots[start], spots[start + want.length - 1]];
      const range = document.createRange();
      range.setStart(first.node, first.offset);
      range.setEnd(last.node, last.offset + last.length);
      return [...range.getClientRects()].filter((r) => r.width > 0);
    };
    const start = text.indexOf(want);
    if (start < 0) continue;
    if (show) {
      const areas = [];
      for (let e = around; e; e = e.parentElement ?? e.getRootNode().host) {
        const { overflowX, overflowY } = getComputedStyle(e);
        if (e === document.documentElement) areas.push({ e, left: 0, top: 0, right: innerWidth, bottom: innerHeight });
        else if (/auto|scroll/.test(overflowX + overflowY) && e !== document.body) {
          const { left, top } = e.getBoundingClientRect();
          areas.push({ e, left: left + e.clientLeft, top: top + e.clientTop, right: left + e.clientLeft + e.clientWidth, bottom: top + e.clientTop + e.clientHeight });
        }
      }
      const isOut = (r, a) => ({ x: r.left < a.left - 1 || r.left + Math.min(r.width, 20) > a.right + 1, y: r.top < a.top - 1 || r.bottom > a.bottom + 1 });
      for (let at = start; at >= 0; at = text.indexOf(want, at + 1)) {
        const [line] = linesAt(at);
        if (!line || areas.every((a) => !isOut(line, a).x && !isOut(line, a).y)) return false;
      }
      let moved = false;
      for (const { e } of areas) {
        const [line] = linesAt(start);
        const box = e === document.documentElement ? { left: 0, top: 0, right: innerWidth, bottom: innerHeight } : e.getBoundingClientRect();
        const out = isOut(line, box);
        const from = [e.scrollLeft, e.scrollTop];
        e.scrollBy({ left: out.x ? (line.left + line.right - box.left - box.right) / 2 : 0, top: out.y ? (line.top + line.bottom - box.top - box.bottom) / 2 : 0, behavior: 'instant' });
        moved ||= e.scrollLeft !== from[0] || e.scrollTop !== from[1];
      }
      return moved;
    }
    const lines = linesAt(start);
    if (!lines.length) return null;
    const row = lines.filter((r) => Math.abs(r.top - lines[0].top) < lines[0].height / 2); // a line can be in several pieces
    const [top, bottom] = [lines[0], lines.at(-1)];
    const places = {
      start: { x: top.left + 0.5, y: (top.top + top.bottom) / 2 },
      end: { x: bottom.right - 0.5, y: (bottom.top + bottom.bottom) / 2 },
      middle: { x: (top.left + row.at(-1).right) / 2, y: (top.top + top.bottom) / 2 },
    };
    // Something else can lie over them, though not over the middle of the text.
    const isFree = ({ x, y }) => {
      const hit = around.getRootNode().elementFromPoint(x, y);
      return hit && (around.contains(hit) || hit.contains(around));
    };
    return Object.values(places).every(isFree) ? places : null;
  }
  return null;
}

/**
 * In the page: scroll what is at this point out from under a bar that stays in its place, as the one with "Save" below a
 * long form or a hint about cookies. Returns whether anything moved.
 */
function scrollFromUnder({ x, y }) {
  const stack = document.elementsFromPoint(x, y);
  let bar;
  for (let e = stack[0]; e && e !== document.body; e = e.parentElement) if (/fixed|sticky/.test(getComputedStyle(e).position)) bar = e;
  const isPopup = '[role=dialog],[role=alertdialog],[role=menu],[role=listbox],[role=grid],[role=tree],[role=tooltip],[popover],dialog';
  if (!bar || bar.closest(isPopup) || bar.querySelector(isPopup)) return false;
  const { width, height } = bar.getBoundingClientRect();
  if (height > innerHeight / 2 || width < innerWidth / 3) return false;
  const scrolls = (e) => e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY);
  let area = stack.find((e) => !bar.contains(e));
  while (area && area !== document.body && !scrolls(area)) area = area.parentElement;
  if (!area || area === document.body || area.contains(document.body)) area = document.scrollingElement;
  const { top, bottom } = area === document.scrollingElement ? { top: 0, bottom: innerHeight } : area.getBoundingClientRect();
  const before = area.scrollTop;
  area.scrollBy({ top: y - (Math.max(top, 0) + Math.min(bottom, innerHeight)) / 2, behavior: 'instant' });
  return Math.abs(area.scrollTop - before) >= 1;
}

export const uncoverAt = (frame, point) => frame.evaluate(scrollFromUnder, point);

/** Where words stand in the text at `point`, also in a frame. With `show`, scroll to them, and return whether that moved anything. */
export async function wordsAt(frame, point, words, { show = false } = {}) {
  const hit = await frame.evaluateHandle(elementAt, point);
  try {
    const child = await hit.contentFrame();
    const box = child && (await hit.evaluate(frameBox));
    if (!box) return await hit.evaluate(findWords, { words, show });
    const inner = await within(() => wordsAt(child, { x: (point.x - box.x) / box.scale, y: (point.y - box.y) / box.scale }, words, { show }), null);
    return show ? inner : inner && Object.fromEntries(Object.entries(inner).map(([name, { x, y }]) => [name, { x: box.x + x * box.scale, y: box.y + y * box.scale }]));
  } finally {
    await hit.dispose().catch(() => {});
  }
}

/** The box of the list at `point`, so that a swipe is no longer than what shows of it. Null when only the page scrolls there. */
export async function scrollAreaAt(frame, point, sideways) {
  const hit = await frame.evaluateHandle(elementAt, point);
  try {
    const child = await hit.contentFrame();
    const box = child && (await hit.evaluate(frameBox));
    const inner = box && (await within(() => scrollAreaAt(child, { x: (point.x - box.x) / box.scale, y: (point.y - box.y) / box.scale }, sideways), null));
    if (inner) return { x: box.x + inner.x * box.scale, y: box.y + inner.y * box.scale, width: inner.width * box.scale, height: inner.height * box.scale };
    return await hit.evaluate(areaAround, sideways);
  } finally {
    await hit.dispose().catch(() => {});
  }
}

/** In the page: the lists in sight that can still move down, the largest first. */
function movableLists() {
  const lists = [];
  const visit = (root) => {
    for (const el of root.querySelectorAll('*')) {
      if (el.shadowRoot) visit(el.shadowRoot);
      if (el.scrollTop + el.clientHeight >= el.scrollHeight - 1 || el === document.body || el === document.documentElement || el.matches('textarea')) continue;
      if (!/auto|scroll/.test(getComputedStyle(el).overflowY)) continue;
      const r = el.getBoundingClientRect();
      const [left, top] = [Math.max(r.left, 0), Math.max(r.top, 0)];
      const [width, height] = [Math.min(r.right, innerWidth) - left, Math.min(r.bottom, innerHeight) - top];
      if (width < 20 || height < 20) continue;
      // A person cannot scroll what something else covers.
      let hit = root.elementFromPoint(left + width / 2, top + height / 2);
      while (hit && hit !== el) hit = hit.assignedSlot ?? hit.parentElement ?? hit.getRootNode().host;
      if (hit) lists.push({ el, size: width * height });
    }
  };
  visit(document);
  return lists.sort((a, b) => b.size - a.size).map(({ el }) => el);
}

export async function listsInSight(frame) {
  const found = await frame.evaluateHandle(movableLists);
  const lists = [...(await found.getProperties()).values()].map((list) => list.asElement()).filter(Boolean);
  await found.dispose();
  return lists;
}

/**
 * In the page: where a tap opens the next closed branch of a tree, or null. Only the row of one of these `words` counts,
 * and each comes once: some trees say in a class that a branch is closed, or nowhere. A tap on the words could choose them.
 */
function closedBranch(words) {
  const KEY = Symbol.for('open-simulator branches');
  const known = (globalThis[KEY] ??= new WeakSet());
  const says = (el, what) => what.test(el.getAttribute('class') ?? '');
  const isArrow = (e) => {
    const { width, height } = e.getBoundingClientRect();
    return e instanceof HTMLElement && width >= 8 && height >= 8 && width <= 40 && !e.textContent.trim() && !e.matches('input,label,[role=checkbox]') && !e.querySelector('input')
      && Boolean(e.querySelector('svg,i,img')) && getComputedStyle(e).cursor === 'pointer' && e.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  };
  const visit = (root) => {
    for (const el of root.querySelectorAll('*')) {
      const inner = el.shadowRoot && visit(el.shadowRoot);
      if (inner) return inner;
      if (known.has(el) || el.ariaExpanded === 'true') continue;
      if (!el.matches('[role=treeitem]') && !says(el, /(^|\s)[\w-]*tree[\w-]*(node|item)(\s|$)/i)) continue;
      const row = el.getBoundingClientRect();
      if (!words.some(({ x, y }) => x >= row.left && x <= row.right && y >= row.top && y <= row.bottom)) continue;
      const arrow = [...el.querySelectorAll('*')].find(isArrow);
      if (!arrow || [arrow, el].some((e) => says(e, /[-_](open|opened|expanded|active)(\s|$)/i))) continue;
      const { left, top, width, height } = arrow.getBoundingClientRect();
      const at = { x: left + width / 2, y: top + height / 2 };
      if (!arrow.contains(root.elementFromPoint(at.x, at.y))) continue;
      known.add(el);
      return at;
    }
    return null;
  };
  return visit(document);
}

export const closedBranchIn = (frame, words) => frame.evaluate(closedBranch, words);

/** In the page: move a list on by most of what shows of it, and let it draw. Returns whether it moved. */
export function scrollList(el) {
  const before = el.scrollTop;
  el.scrollBy({ top: el.clientHeight * 0.7, behavior: 'instant' });
  if (Math.abs(el.scrollTop - before) < 1) return false;
  return new Promise((resolve) => {
    setTimeout(resolve, 200, true); // a tab in the background draws nothing
    requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)));
  });
}

/** Scroll what is at `point`, from the inside out, as a finger does. Returns whether anything moved. */
export async function scrollAt(frame, point, by) {
  const hit = await frame.evaluateHandle(elementAt, point);
  try {
    const child = await hit.contentFrame();
    if (child) {
      const box = await hit.evaluate(frameBox);
      const inner = box && { x: (point.x - box.x) / box.scale, y: (point.y - box.y) / box.scale };
      if (inner && (await within(() => scrollAt(child, inner, by), false))) return true;
    }
    return await hit.evaluate(scrollAround, by);
  } finally {
    await hit.dispose().catch(() => {});
  }
}

/** In the page: drop files on `el`, as from a folder beside the browser. Returns whether it takes any. */
function drop(el, files) {
  const dataTransfer = new DataTransfer();
  for (const { name, type, content } of files) {
    dataTransfer.items.add(new File([Uint8Array.from(atob(content), (sign) => sign.charCodeAt(0))], name, { type }));
  }
  // The words above the area are not a part of it, and the page around it can take the files and do nothing with them.
  const words = el.closest('label');
  const [field, another] = words && !words.control ? (words.nextElementSibling?.querySelectorAll('input[type=file]:enabled') ?? []) : [];
  if (field && !another) {
    if (files.length > 1 && !field.multiple) return 'one';
    field.files = dataTransfer.files;
    for (const kind of ['input', 'change']) field.dispatchEvent(new Event(kind, { bubbles: true }));
    return true;
  }
  const send = (kind) => !el.dispatchEvent(new DragEvent(kind, { dataTransfer, bubbles: true, cancelable: true, composed: true }));
  send('dragenter');
  // A place that takes files says so here, by stopping what the browser would do.
  if (!send('dragover')) {
    send('dragleave');
    return false;
  }
  send('drop');
  return true;
}

/** In the page: tell `el` what a right click or a long press tells it. A menu of the browser itself does not show here. */
function openMenu(el, { x, y }) {
  el.dispatchEvent(new PointerEvent('contextmenu', { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerType: 'touch' }));
}

/** Run `act` in the page on what is at `point`, also in a frame. It gets `value`, or else the point as that frame counts it. */
async function actAt(frame, point, act, value) {
  const hit = await frame.evaluateHandle(elementAt, point);
  try {
    const child = await hit.contentFrame();
    const box = child && (await hit.evaluate(frameBox));
    if (box) return await actAt(child, { x: (point.x - box.x) / box.scale, y: (point.y - box.y) / box.scale }, act, value);
    return await hit.evaluate(act, value ?? point);
  } finally {
    await hit.dispose().catch(() => {});
  }
}

export const OTHER_APP = 'open-simulator: link to another app: ';

/** In the page: stop links that belong to another app, such as `tel:` or `myapp://`, and tell which kind it was. */
export function keepOutOfApps(mark) {
  window.navigation?.addEventListener('navigate', (event) => {
    const { protocol } = new URL(event.destination.url);
    if (!event.cancelable || /^(https?|file|about|data|blob|javascript|view-source|chrome.*):$/.test(protocol)) return;
    event.preventDefault();
    console.debug(mark + protocol);
  });
}

/** Drop files, as `{ name, type, content }` with the content in base64. */
export const dropAt = (frame, point, files) => actAt(frame, point, drop, files);
export const openMenuAt = (frame, point) => actAt(frame, point, openMenu);

/** In the page: a finger that rested taps nothing when it leaves. The emulated one, and the mouse in its place, would click. */
function keepFromTapping() {
  const stop = (event) => {
    if (event.type === 'click') event.stopImmediatePropagation();
    if (event.type !== 'pointerdown') event.preventDefault();
    for (const type of ['touchend', 'click', 'pointerdown']) removeEventListener(type, stop, true);
  };
  for (const type of ['touchend', 'click', 'pointerdown']) addEventListener(type, stop, { capture: true, passive: false });
}

export const keepFromTappingAt = (frame, point) => actAt(frame, point, keepFromTapping);

export const ASKED = 'open-simulator: the page asked for ';

/** In the page: keep a full Chrome from going back a page when a finger or a wheel moves right over something that does not scroll. */
export function stayOnPage() {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(':root { overscroll-behavior-x: none }');
  document.adoptedStyleSheets.push(sheet);
}

/**
 * In the page: say no, as a person would who closes the question, when the page wants a passkey, to record the screen and the like.
 * A full Chrome waits for a person here, and takes no input meanwhile. Nobody can answer.
 */
export function declineQuestions(mark) {
  const decline = (owner, name, what, asks = () => true, error = 'NotAllowedError') => {
    const own = owner?.prototype[name];
    if (!own) return;
    owner.prototype[name] = function (...args) {
      if (!asks(...args)) return own.apply(this, args);
      console.debug(mark + what);
      return Promise.reject(new DOMException('The question was closed.', error));
    };
  };
  // With "conditional", passkeys only wait in the list below a field.
  const wantsPasskey = (options) => Boolean(options?.publicKey) && options.mediation !== 'conditional';
  decline(globalThis.CredentialsContainer, 'create', 'a passkey', wantsPasskey);
  decline(globalThis.CredentialsContainer, 'get', 'a passkey', wantsPasskey);
  decline(globalThis.CredentialsContainer, 'get', 'a digital ID', (options) => Boolean(options?.digital));
  decline(globalThis.MediaDevices, 'getDisplayMedia', 'a recording of the screen');
  decline(globalThis.USB, 'requestDevice', 'a USB device', undefined, 'NotFoundError');
  decline(globalThis.Serial, 'requestPort', 'a serial port', undefined, 'NotFoundError');
  const ask = globalThis.MediaDevices?.prototype.getUserMedia;
  if (!ask) return;
  globalThis.MediaDevices.prototype.getUserMedia = function (want) {
    const answer = ask.call(this, want);
    answer.catch(() => console.debug(mark + (want?.video ? 'a camera' : 'a microphone')));
    return answer;
  };
}

export const SHARED = 'open-simulator: the page shared ';

/**
 * In the page: a share button works as on a real phone, whose browser opens a list of apps. The browsers for Linux have
 * none, so a page would hide the button or do something else. Whoever taps it here always picks an app.
 */
export function shareHere(mark) {
  if (!globalThis.isSecureContext || 'share' in Navigator.prototype) return;
  /** What there is to share. Throws for what a real browser refuses. */
  const read = (data) => {
    const { title, text, url, files } = data ?? {};
    const names = files === undefined ? [] : [...files].map((file) => file.name);
    const there = { title, text, url };
    for (const name of Object.keys(there)) there[name] = there[name] === undefined ? undefined : String(there[name]);
    if (!names.length && Object.values(there).every((value) => value === undefined)) throw new TypeError('There is nothing to share.');
    if (there.url !== undefined) {
      const { href, protocol } = new URL(there.url, document.baseURI);
      if (!/^https?:$/.test(protocol)) throw new TypeError('This address cannot be shared.');
      there.url = href;
    }
    return { ...there, files: names.length ? names.join(', ') : undefined };
  };
  const define = (name, value) => Object.defineProperty(Navigator.prototype, name, { value, configurable: true, enumerable: true, writable: true });
  define('canShare', function canShare(data) {
    try {
      return Boolean(read(data));
    } catch {
      return false;
    }
  });
  define('share', async function share(data) {
    const shared = read(data);
    if (navigator.userActivation?.isActive === false) throw new DOMException('Sharing needs a tap.', 'NotAllowedError');
    console.debug(mark + JSON.stringify(shared));
  });
}

/**
 * In the page: let the flow answer pages that open and save files themselves, as editors do in Chrome. No event of the
 * browser tells of these pickers. What is saved becomes a download.
 */
export function pickHere(mark) {
  const KEY = Symbol.for('open-simulator picker');
  if (!globalThis.showOpenFilePicker || !navigator.storage?.getDirectory) return;
  /** A handle that a page can read, write and keep, like one from a picker. Each has a folder of its own, for its own name. */
  const keep = async (name) => {
    const root = await navigator.storage.getDirectory();
    const folder = await root.getDirectoryHandle(`open-simulator-${crypto.randomUUID()}`, { create: true });
    return folder.getFileHandle(name, { create: true });
  };
  globalThis.showOpenFilePicker = async (options) => {
    const files = await new Promise((resolve) => {
      globalThis[KEY] = { answer: resolve, multiple: Boolean(options?.multiple) };
      console.debug(`${mark}a file`);
    });
    if (!files) throw new DOMException('The user aborted a request.', 'AbortError');
    return Promise.all(
      files.map(async ({ name, content }) => {
        const handle = await keep(name);
        const writable = await handle.createWritable();
        await writable.write(Uint8Array.from(atob(content), (sign) => sign.charCodeAt(0)));
        await writable.close();
        return handle;
      }),
    );
  };
  globalThis.showSaveFilePicker = async (options) => {
    const handle = await keep(options?.suggestedName || 'Untitled');
    const open = handle.createWritable.bind(handle);
    handle.createWritable = async (...args) => {
      const writable = await open(...args);
      const close = writable.close.bind(writable);
      writable.close = async () => {
        await close();
        const link = document.createElement('a');
        link.href = URL.createObjectURL(await handle.getFile());
        link.download = handle.name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
      };
      return writable;
    };
    return handle;
  };
}

/** In the page: what its picker wants, or nothing if none is open. */
export function openPicker() {
  const { multiple } = globalThis[Symbol.for('open-simulator picker')] ?? {};
  return multiple === undefined ? undefined : { multiple };
}

/** In the page: pick these files, or close the picker without any. */
export function answerPicker(files) {
  const KEY = Symbol.for('open-simulator picker');
  globalThis[KEY]?.answer(files);
  delete globalThis[KEY];
}

/**
 * In the page: answer requests for a camera with one that shows a picture, and for a microphone with one that hears a
 * sound, each once. Called again, it changes the picture, or plays the sound to the microphones that are open.
 * The browsers' own stand-ins are no help: Firefox and Safari's engine take no files, and Playwright's Chromium has none.
 */
export function playDevices({ picture, sound }) {
  const KEY = Symbol.for('open-simulator devices');
  const bytes = (base64) => Uint8Array.from(atob(base64), (sign) => sign.charCodeAt(0));
  const known = globalThis[KEY];
  const devices = known ?? { heard: new Set() };
  if (picture) {
    // Not through an address, which the page's own rules can forbid.
    devices.image = createImageBitmap(new Blob([bytes(picture)]));
    devices.image.catch(() => {});
  }
  if (sound) {
    devices.sound = bytes(sound).buffer;
    for (const play of devices.heard) play().catch(() => {});
  }
  if (known) return;
  Object.defineProperty(globalThis, KEY, { value: devices });
  const { mediaDevices, permissions } = navigator;
  if (!mediaDevices) return; // Browsers give these to https and localhost only.
  const own = { ask: mediaDevices.getUserMedia.bind(mediaDevices), list: mediaDevices.enumerateDevices.bind(mediaDevices), query: permissions?.query.bind(permissions) };
  const wanted = (size, usual) => Math.round((typeof size === 'number' ? size : (size?.exact ?? size?.ideal ?? size?.max)) || usual);

  const film = async (want) => {
    const canvas = document.createElement('canvas');
    canvas.width = wanted(want.width, 1280);
    canvas.height = wanted(want.height, 720);
    const paint = canvas.getContext('2d');
    const draw = async () => {
      const shown = await devices.image;
      const scale = Math.min(canvas.width / shown.width, canvas.height / shown.height);
      const [width, height] = [shown.width * scale, shown.height * scale];
      // White, because a scanner needs a light edge around a code.
      paint.fillStyle = '#fff';
      paint.fillRect(0, 0, canvas.width, canvas.height);
      paint.drawImage(shown, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
    };
    await draw();
    const [video] = canvas.captureStream(30).getVideoTracks();
    const timer = setInterval(() => (video.readyState === 'ended' ? clearInterval(timer) : draw().catch(() => {})), 100);
    return video;
  };

  /** Silent before and after the sound. Without a sound, a page that films with sound as well still gets what it asked for. */
  const listen = async () => {
    const studio = new AudioContext();
    const out = studio.createMediaStreamDestination();
    const [audio] = out.stream.getAudioTracks();
    let last;
    const play = async () => {
      if (!devices.sound) return;
      const buffer = await studio.decodeAudioData(devices.sound.slice(0));
      last?.stop();
      last = new AudioBufferSourceNode(studio, { buffer });
      last.connect(out);
      last.start();
    };
    // Browsers play nothing before the first tap on a page.
    const wake = () => studio.resume().catch(() => {});
    const taps = ['pointerup', 'keydown'];
    for (const tap of taps) addEventListener(tap, wake, true);
    wake();
    await play();
    devices.heard.add(play);
    const timer = setInterval(() => {
      if (audio.readyState !== 'ended') return;
      clearInterval(timer);
      devices.heard.delete(play);
      for (const tap of taps) removeEventListener(tap, wake, true);
      studio.close();
    }, 200);
    return audio;
  };

  mediaDevices.getUserMedia = async (want) => {
    if ((want?.video && !devices.image) || (want?.audio && !want.video && !devices.sound) || (!want?.video && !want?.audio)) return own.ask(want);
    return new MediaStream(await Promise.all([want.audio && listen(), want.video && film(want.video)].filter(Boolean)));
  };
  mediaDevices.enumerateDevices = async () => {
    const here = [devices.sound && ['audioinput', 'Microphone'], devices.image && ['videoinput', 'Camera']].filter(Boolean);
    const others = (await own.list()).filter((device) => !here.some(([kind]) => kind === device.kind));
    return [...others, ...here.map(([kind, label]) => {
      const device = { deviceId: 'open-simulator', groupId: 'open-simulator', kind, label };
      return { ...device, toJSON: () => device };
    })];
  };
  if (own.query) {
    permissions.query = async (what) => {
      const here = (what?.name === 'camera' && devices.image) || (what?.name === 'microphone' && devices.sound);
      return here ? Object.assign(new EventTarget(), { name: what.name, state: 'granted', onchange: null }) : own.query(what);
    };
  }
}

/** In the page: whether this browser can play a sound. */
export function canPlay(sound) {
  const { buffer } = Uint8Array.from(atob(sound), (sign) => sign.charCodeAt(0));
  return new OfflineAudioContext(1, 1, 44100).decodeAudioData(buffer).then(() => true, () => false);
}

/** How a page keeps the value of these fields. What a person types there depends on the language, and each part has its own place. */
const VALUES = {
  date: { form: /^\d{4}-\d\d-\d\d$/, example: '2026-12-25' },
  month: { form: /^\d{4}-\d\d$/, example: '2026-12' },
  week: { form: /^\d{4}-W\d\d$/, example: '2026-W52' },
  time: { form: /^\d\d:\d\d(:\d\d)?$/, example: '14:30' },
  'datetime-local': { form: /^\d{4}-\d\d-\d\d[T ]\d\d:\d\d(:\d\d)?$/, example: '2026-12-25T14:30' },
  // Keys cannot give a color.
  color: { form: /^/, example: '#ff0000' },
  range: { form: /^-?\d+(\.\d+)?$/, example: '7' },
};

/** Give the slider at a point the focus. A finger only moves its knob. With `isQuestion` it only says whether there is one. */
export async function focusSlider(frame, point, { isQuestion = false } = {}) {
  const hit = await frame.evaluateHandle(elementAt, point);
  try {
    return await hit.evaluate(async (el, isQuestion) => {
      // Flutter switches its own off for a moment after each tap.
      for (const until = performance.now() + 1500; !isQuestion && el?.matches('flt-semantics input[type=range]:disabled') && performance.now() < until; ) await new Promise((resolve) => setTimeout(resolve, 20));
      // Some draw a knob, with the slider itself inside it that takes only keys.
      const inner = el?.querySelectorAll('input[type=range]');
      // The slider of Shiny apps, ionRangeSlider, draws itself before the field that keeps its value, and says nothing about it.
      const kept = el?.closest('label')?.control ?? el?.closest('.irs:not(.irs .irs)')?.nextElementSibling;
      const drawn = kept?.matches('.irs-hidden-input') && kept.previousElementSibling?.querySelector('.irs-line');
      // Or the component around what it draws is the slider, as the stars of Web Awesome.
      const around = (e) => e && (e.closest('input[type=range],[role=slider]') ?? around(e.getRootNode().host));
      // Its label can stand before it and not say so, as in PrimeReact.
      const label = el?.closest('label');
      const next = label && (!label.control ? label.nextElementSibling : !label.control.checkVisibility() && label.control.parentElement);
      // DevExtreme's fields have their words in a box before them, which is no label.
      const words = !label && el?.innerText?.trim() && !el.closest('a,button,[role=button],[contenteditable]') && !el.querySelector('input,textarea,select,[tabindex]') ? el.nextElementSibling : null;
      const [beside, another] = next || words ? [...(next || words).querySelectorAll('input,select,textarea,button,[role=slider]')].filter((e) => e.type !== 'hidden' && e.checkVisibility()) : [];
      const named = !another && beside?.matches('[role=slider]') ? beside : null;
      const slider = drawn || (around(el) ?? (inner?.length === 1 ? inner[0] : named));
      if (isQuestion) return Boolean(slider);
      // In Vuestic the keys go to the knob, and what says that it is a slider is drawn around it.
      const [knob, more] = slider?.matches('[role=slider]:not([tabindex],input)') ? slider.querySelectorAll('[tabindex="0"]') : [];
      if (knob && !more) return Boolean(knob.focus() ?? true);
      // A knob that only a finger moves cannot have the focus, as in antd-mobile.
      if (slider?.matches('[role=slider]:not([tabindex],input)')) slider.tabIndex = -1;
      slider?.focus();
      return Boolean(slider);
    }, isQuestion);
  } finally {
    await hit.dispose().catch(() => {});
  }
}

/** What has the focus, also inside a frame. */
export async function focused(frame) {
  const handle = await frame.evaluateHandle(() => {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    return el;
  });
  const child = await handle.asElement()?.contentFrame();
  if (child) {
    await handle.dispose().catch(() => {});
    return focused(child);
  }
  return handle;
}

/** Mark all the text in the field that has the focus, as before writing over it. */
export async function markText(frame) {
  const handle = await focused(frame);
  try {
    return await handle.evaluate((el) => Boolean(el?.matches('input,textarea') && (el.select() ?? true)));
  } finally {
    await handle.dispose().catch(() => {});
  }
}

/** The text field that has the focus: what it holds, and whether a person can change it. Null when none has. */
export async function textField(frame) {
  const handle = await focused(frame);
  try {
    return await handle.evaluate((el) => {
      const noText = 'button,checkbox,radio,submit,reset,image,file,range'.split(',');
      if (el?.isContentEditable || el?.editContext || el?.matches('[role=group] [role=spinbutton][tabindex]:not(input)')) return { text: el.editContext?.text ?? el.innerText, fixed: false };
      if (!el?.matches('input,textarea') || noText.includes(el.type)) return null;
      return { text: el.value, fixed: el.readOnly || el.disabled, single: el.maxLength === 1, isLine: el.localName === 'input' && !el.validity.badInput };
    });
  } finally {
    await handle.dispose().catch(() => {});
  }
}

/** Wait until the focus moves on, for `ms` at most. Returns at once where it is already in a text field, a dialog or a menu. */
export async function focusMoves(frame, ms) {
  const handle = await focused(frame);
  try {
    await handle.evaluate(async (el, until) => {
      const goal = 'input:not([type=button],[type=submit],[type=reset],[type=image],[type=file],[type=checkbox],[type=radio]),textarea,select,iframe,dialog,dialog *,[role$=dialog] *,[role=menu] *,[role=listbox] *';
      const inside = () => {
        let at = document.activeElement;
        while (at?.shadowRoot?.activeElement) at = at.shadowRoot.activeElement;
        return at;
      };
      if (el?.isContentEditable || el?.editContext || el?.matches(goal)) return;
      for (const end = performance.now() + until; performance.now() < end && inside() === el; ) await new Promise((resolve) => setTimeout(resolve, 20));
    }, ms);
  } finally {
    await handle.dispose().catch(() => {});
  }
}

/** What has the focus, when it is one of `VALUES` and can be changed. */
async function specialField(frame) {
  const handle = await focused(frame);
  const type = await handle.evaluate((el) => (el?.localName === 'input' && !el.readOnly && !el.disabled ? el.type : ''));
  if (Object.hasOwn(VALUES, type)) return { field: handle, type };
  await handle.dispose().catch(() => {});
  return null;
}

/**
 * Give a date, a time or a color its value. Returns false when keys have to do it: in any other field, and
 * for a date as a person types it. `text` is not in the error, because it can be private. `press` presses a key.
 */
export async function fillSpecial(frame, text, press) {
  const special = await specialField(frame);
  if (!special) return false;
  const { field, type } = special;
  try {
    if (text.endsWith('\n') && VALUES[type].form.test(text.slice(0, -1))) {
      const isDone = await fillSpecial(frame, text.slice(0, -1), press);
      if (isDone) await press('Enter');
      return isDone;
    }
    if (!VALUES[type].form.test(text)) return false;
    const value = type === 'datetime-local' ? text.replace(' ', 'T') : text;
    // React Aria's slider, a dot in its knob, tells the page where it ends up only after a key or a finger. So the last step is a key.
    const nextTo = type === 'range' && (await field.evaluate((el, goal) => {
      const [min, max, step] = [Number(el.min || 0), Number(el.max || 100), Number(el.step) || 1];
      return el.parentElement?.offsetWidth <= 1 && goal >= min && goal <= max && max - min >= step ? (goal - step >= min ? { from: goal - step, key: 'ArrowRight' } : { from: goal + step, key: 'ArrowLeft' }) : null;
    }, Number(value)));
    if (nextTo) {
      await field.fill(String(Number(nextTo.from.toFixed(9))), { timeout: FRAME_TIMEOUT }).catch(() => {});
      await press(nextTo.key);
      if (Number(await field.evaluate((el) => el.value)) === Number(value)) return true;
    }
    // Cloudscape's slider has no height, which counts as hidden otherwise.
    // A day that does not exist, like February 30, leaves the field empty without an error.
    const taken = await field.fill(value, { timeout: FRAME_TIMEOUT, force: type === 'range' }).then(() => field.evaluate((el) => el.value), () => '');
    // A slider moves to the nearest value that it has.
    if (!taken || (type === 'range' && Number(taken) !== Number(value))) throw new Error(`this ${type} field does not take that value. Example: ${VALUES[type].example}`);
    return true;
  } finally {
    await field.dispose().catch(() => {});
  }
}

/** Empty a date or a time as a whole, not only the part that has the focus. Returns false for any other field. */
export async function clearSpecial(frame) {
  const special = await specialField(frame);
  if (!special) return false;
  try {
    if (special.type === 'color') throw new Error('a color field cannot be empty');
    await special.field.fill('', { timeout: FRAME_TIMEOUT });
    return true;
  } finally {
    await special.field.dispose().catch(() => {});
  }
}

/** Where the text editor is that hides the field whose label is at `point`, and draws its own around or beside it, as EasyMDE, Jodit and Summernote do. */
export async function editorNamedAt(frame, point) {
  const hit = await frame.evaluateHandle(elementAt, point);
  try {
    return await hit.evaluate((el) => {
      const field = el?.closest('label')?.control;
      if (!field?.matches('textarea') || field.checkVisibility()) return undefined;
      const editor = '[contenteditable]:not([contenteditable=false]),.CodeMirror';
      const isShown = (e) => e.checkVisibility({ visibilityProperty: true }) && e.offsetWidth > 1 && !e.parentElement.closest(editor);
      for (let around = field.parentElement, up = 0; around && around !== document.body && up < 3; around = around.parentElement, up++) {
        const [body, another] = [...around.querySelectorAll(editor)].filter(isShown);
        if (another) return undefined;
        if (!body) continue;
        body.scrollIntoView({ block: 'nearest', behavior: 'instant' });
        const { left, top, width, height } = body.getBoundingClientRect();
        return { x: left + width / 2, y: top + Math.min(height / 2, 20) };
      }
      return undefined;
    });
  } finally {
    await hit.dispose().catch(() => {});
  }
}

/** Put the focus into the field whose label is at `point`. Some pages send a tap on the label elsewhere, as Angular Material does beside chips. */
export async function focusLabelled(frame, point) {
  const hit = await frame.evaluateHandle(elementAt, point);
  try {
    return await hit.evaluate((el, { x, y }) => {
      // A label can let the tap through to what is behind it, as in Syncfusion.
      const isHere = (label) => {
        const { left, top, right, bottom } = label.getBoundingClientRect();
        return label.control && x >= left && x <= right && y >= top && y <= bottom;
      };
      const label = el?.closest('label') ?? [...(el?.querySelectorAll('label') ?? [])].find(isHere);
      // Or stand before its field and not say so, as in Semi Design.
      const beside = label && !label.control ? [...(label.nextElementSibling?.querySelectorAll('input,select,textarea,button,[role=slider]') ?? [])].filter((e) => e.type !== 'hidden' && e.checkVisibility()) : [];
      const isOne = beside.length === 1 || beside.every((e, i) => e.maxLength === 1 || e.ariaLabel?.endsWith(` ${i + 1}`)); // or one for each digit
      // Material UI moves the label of an empty field that loses the focus, so a press on it lets go over the field, and that is no click.
      const field = label?.control ?? (isOne ? beside[0] : null) ?? (label ? null : el);
      if (field?.matches('input:not([type=checkbox],[type=radio],[type=file],[type=button],[type=submit],[readonly]),textarea')) field.focus();
      // Or belong to a field that hides until its words are tapped, as in Chakra UI.
      if (!label || !field || field.type === 'hidden' || field.checkVisibility()) return;
      const shown = [...field.parentElement.children].filter((e) => e.checkVisibility());
      if (shown.length !== 1 || shown[0].contains(label)) return;
      const { left, top, width, height } = shown[0].getBoundingClientRect();
      return { x: left + width / 2, y: top + height / 2 };
    }, { x: point.x, y: point.y });
  } finally {
    await hit.dispose().catch(() => {});
  }
}

/** Where the slider with the focus stands, when a page draws it itself. Null for anything else. */
async function drawnSlider(frame) {
  const handle = await focused(frame);
  try {
    return await handle.evaluate(async (own) => {
      const el = own?.closest('[role=slider]') ?? own;
      // This one has a word for each of its places, such as S, M and L.
      if (el?.matches('input[type=range][aria-valuetext]:not(flt-semantics *)') && /\p{L}/u.test(el.ariaValueText)) return { now: NaN, words: el.ariaValueText, isNative: true };
      const kept = el?.matches('.irs-line') && el.closest('.irs:not(.irs .irs)')?.nextElementSibling;
      if (!kept && !el?.matches('[role=slider][aria-valuenow]')) return null;
      // A page can draw what a key did only in its next picture.
      await Promise.race([new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))), new Promise((resolve) => setTimeout(resolve, 100))]);
      const read = (name) => (el.hasAttribute(name) ? Number(el.getAttribute(name)) : undefined);
      if (kept) {
        // It counts each key, but shows them only every tenth of a second or so.
        for (let value, until = performance.now() + 3000; kept.value !== value && performance.now() < until; ) {
          value = kept.value;
          await new Promise((resolve) => setTimeout(resolve, 300));
        }
        const knobs = [...el.parentElement.parentElement.querySelectorAll('.irs-handle')];
        if (knobs.length !== 1 || !kept.value) return null;
        const { x, y, width, height } = knobs[0].getBoundingClientRect();
        const pull = window === top && { x: x + width / 2, y: y + height / 2, length: el.getBoundingClientRect().width - width, isUpright: false };
        return { now: Number(kept.value), min: Number(kept.dataset.min ?? -Infinity), max: Number(kept.dataset.max ?? Infinity), pull };
      }
      const { x, y, width, height } = el.getBoundingClientRect();
      const isUpright = el.ariaOrientation === 'vertical';
      const lengthOf = (e) => e.getBoundingClientRect()[isUpright ? 'height' : 'width'];
      let track = el.parentElement;
      while (track && lengthOf(track) < Math.max(width, height) * 2) track = track.parentElement;
      // Places in a frame count from its own corner.
      const pull = window === top && track && { x: x + width / 2, y: y + height / 2, length: lengthOf(track), isUpright };
      // Flutter tells only in words where it stands, as in "20%", or "May" on a wheel. The numbers mean that it can go both ways.
      if (el.closest('flt-semantics')) {
        const words = el.getAttribute('aria-valuetext') ?? '';
        return { now: parseFloat(words), min: words.includes('%') ? 0 : -Infinity, max: words.includes('%') ? 100 : Infinity, pull: null, words };
      }
      return { now: read('aria-valuenow'), min: read('aria-valuemin') ?? 0, max: read('aria-valuemax') ?? 100, pull };
    });
  } finally {
    await handle.dispose().catch(() => {});
  }
}

/** Pull the knob of a slider that takes no keys, as in Vant. How far it has to go shows only after the first pull. */
async function pullSlider(frame, goal, at, drag) {
  let perUnit = at.pull && at.pull.length / (at.max - at.min);
  for (let pulls = 0; at?.pull && at.now !== goal && pulls < MOST_PULLS; pulls++) {
    const { x, y, isUpright } = at.pull;
    const way = (goal - at.now) * perUnit;
    const by = Math.abs(way) < 1 ? Math.sign(way) : way;
    await drag({ x, y }, isUpright ? { x, y: y - by } : { x: x + by, y });
    await new Promise((resolve) => setTimeout(resolve, KNOB_TIME));
    const before = at.now;
    at = await drawnSlider(frame);
    if (at && at.now !== before) perUnit = Math.abs(by / (at.now - before));
    else if (at) perUnit *= 1.5;
  }
  return !at || at.now === goal;
}

/** Move Flutter's slider with the focus on by one, as a screen reader does. On a phone, not all of its sliders take the arrow keys. */
async function stepFlutter(frame, key) {
  const handle = await focused(frame);
  try {
    await handle.evaluate(async (el, by) => {
      el.value = Number(el.value) + by;
      el.dispatchEvent(new Event('change', { bubbles: true }));
      await Promise.race([new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))), new Promise((resolve) => setTimeout(resolve, 100))]);
    }, key === 'ArrowRight' ? 1 : -1);
  } finally {
    await handle.dispose().catch(() => {});
  }
}

/** Turn a wheel of words, as in Flutter's pickers, until `text` is in the middle: to its end or once around, and then the other way. */
async function turnWheel(frame, text, press, at) {
  const plain = (words) => words.replace(/\s+/g, ' ').trim().toLowerCase();
  const start = at.words;
  for (const key of ['ArrowRight', 'ArrowLeft']) {
    for (let pressed = 0, before; pressed < MOST_WHEEL_KEYS; pressed++) {
      if (plain(at.words) === plain(text)) return true;
      if (at.words === before || (pressed && key === 'ArrowRight' && at.words === start)) break;
      before = at.words;
      await press(key);
      at = await drawnSlider(frame);
      if (!at) return true; // the page took it away
    }
  }
  throw new Error(`this ${at.isNative ? 'slider' : 'wheel'} has no "${text}". It stands at "${at.words}"`);
}

/**
 * Move a slider that a page draws itself to a value, with the arrow keys. `press` presses one, and `drag` pulls the knob where
 * keys do nothing. Returns false when none has the focus.
 */
export async function setDrawnSlider(frame, text, press, drag) {
  let at = await drawnSlider(frame);
  if (!at || (at.isNative && VALUES.range.form.test(text))) return false;
  if (at.words !== undefined && !at.isNative) press = (key) => stepFlutter(frame, key);
  if (at.words && (Number.isNaN(at.now) || !VALUES.range.form.test(text))) return turnWheel(frame, text, press, at);
  if (!VALUES.range.form.test(text)) throw new Error(`this slider does not take that value. Example: ${VALUES.range.example}`);
  const goal = Number(text);
  if (goal < at.min || goal > at.max) throw new Error(`this slider goes from ${at.min} to ${at.max}`);
  const isThere = () => Math.abs(at.now - goal) < 1e-9;
  let [more, less] = ['ArrowRight', 'ArrowLeft'];
  let step;
  for (let pressed = 0; !isThere() && pressed < MOST_SLIDER_KEYS; ) {
    const before = at.now;
    // The first key tells how far one goes, and which way.
    const times = step ? Math.min(Math.floor(Math.abs(goal - before) / step + 1e-9), MOST_SLIDER_KEYS - pressed) : 1;
    if (!times) throw new Error(`this slider moves in steps of ${step}, so it stops at ${before}`);
    for (let i = 0; i < times; i++) await press(goal > before ? more : less);
    pressed += times;
    at = await drawnSlider(frame);
    if (!at) return true; // the page took it away
    const moved = Number((at.now - before).toFixed(9));
    if (!moved && !step && (await pullSlider(frame, goal, at, drag))) return true;
    if (!moved) throw new Error(`this slider stays at ${before} when an arrow key is pressed`);
    // From right to left, the left arrow means more.
    if (moved > 0 !== goal > before) [more, less] = [less, more];
    step = Math.abs(moved) / times;
  }
  if (!isThere()) throw new Error(`this slider is still at ${at.now} after ${MOST_SLIDER_KEYS} arrow keys`);
  return true;
}

/** Whether the focus is on a color or a slider. They always have a value, so nothing can empty them. */
export async function keepsValue(frame) {
  const special = await specialField(frame);
  await special?.field.dispose().catch(() => {});
  if (/^(color|range)$/.test(special?.type)) return true;
  // The pieces of a date take a new number as it is, and some go wrong when the old one is deleted first.
  const piece = await focusedPiece(frame);
  await piece?.dispose().catch(() => {});
  return Boolean(piece ?? (await drawnSlider(frame)));
}

/** Whether the focus is in a field of Flutter's description of the screen. It can build another one after the first letter, and lose the rest. */
export async function isInFlutter(frame) {
  const handle = await focused(frame);
  try {
    return await handle.evaluate((el) => Boolean(el?.closest('flt-semantics')));
  } finally {
    await handle.dispose().catch(() => {});
  }
}

/** The piece of a date or time that has the focus, in a field with a box each for month, day and year. */
async function focusedPiece(frame) {
  const handle = await focused(frame);
  // Some take only the keys, as in Web Awesome.
  if (await handle.evaluate((el) => Boolean(el?.matches('[role=spinbutton]') && (el.isContentEditable || (el.matches('[tabindex]:not(input)') && el.closest('[role=group]')))))) return handle;
  await handle.dispose().catch(() => {});
  return null;
}

/** The parts of a date or time such as 2026-12-25, 14:30 or both, in the order in which a field shows its pieces. `most` has the highest number of each. */
export function inTheirOrder(text, most) {
  const [, date, time] = text.trim().match(/^(\d{4}-\d\d-\d\d)?[T ]?(\d\d:\d\d(?::\d\d)?)?$/) ?? [];
  if (!date && !time) return undefined;
  const [year, month, day] = date?.split('-') ?? [];
  const [hour, minute, second] = time?.split(':') ?? [];
  const kinds = most.map((max, i) => (max === 59 ? (most[i - 1] === 59 ? 'second' : 'minute') : most[i + 1] === 59 ? 'hour' : max > 1900 ? 'year' : max >= 28 ? 'day' : max === 12 && most[i - 1] !== 59 ? 'month' : 'half'));
  const byHalves = kinds.includes('half');
  const bySeconds = kinds.includes('second');
  const parts = { year, month, day, hour: hour && byHalves ? String(hour % 12 || 12) : hour, minute, second: second ?? (bySeconds && hour && '00'), half: hour && (hour < 12 ? 'a' : 'p') };
  const words = kinds.map((kind) => parts[kind]);
  const given = words.filter(Boolean);
  // Each part once, and none left over: a date alone also fits the beginning of a field for a date and a time.
  const isFit = new Set(kinds).size === kinds.length && given.length === (date ? 3 : 0) + (time ? 2 + byHalves + (bySeconds || Boolean(second)) : 0) && words.slice(0, given.length).every(Boolean);
  return isFit ? given : undefined;
}

/** A date such as 2026-12-25 in the way that an empty field asks for: 12/25/2026 for "mm/dd/yyyy", 25.12.2026 for "TT.MM.JJJJ". */
export function asWanted(text, placeholder) {
  const [, year, month, day] = text.trim().match(/^(\d{4})-(\d\d)-(\d\d)$/) ?? [];
  const groups = placeholder?.trim().match(/^(\p{L}+)[-/. ]+(\p{L}+)[-/. ]+(\p{L}+)$/u)?.slice(1).map((s) => s.toLowerCase());
  if (!year || !groups?.every((s) => new Set(s).size === 1)) return undefined;
  const isMonth = (s) => /^[mμм]{1,2}$/.test(s);
  const parts = groups.map((s) => (isMonth(s) ? month : s.length === 4 ? year : s.length < 3 ? day : undefined));
  if (new Set(groups.map((s) => (isMonth(s) ? 'm' : s.length === 4 ? 'y' : 'd'))).size < 3 || !parts.every(Boolean)) return undefined;
  return placeholder.trim().replace(/\p{L}+/gu, () => parts.shift());
}

/** Write a date or time such as 2026-12-25 into small number fields that stand in a row, one for each part, as in React Date Picker. Returns whether these were such fields. */
export async function fillNumberParts(frame, text) {
  const start = await focused(frame);
  const found = await start.evaluateHandle((el) => {
    const isPart = (e) => e.matches('input[type=number][max]:not([hidden]),select') && !e.disabled && !e.readOnly;
    const parts = el?.matches('input[type=number][max]') ? [...el.parentElement.children].filter(isPart) : [];
    return parts.length > 1 ? parts : [];
  });
  const parts = [...(await found.getProperties()).values()].map((part) => part.asElement()).filter(Boolean);
  try {
    // A list among them is that for AM and PM.
    const most = await found.evaluate((all) => all.map((e) => (e.matches('select') ? 1 : Number(e.max))));
    const words = most.length ? inTheirOrder(text, most) : undefined;
    for (const [i, word] of (words ?? []).entries()) {
      if (most[i] > 1) await parts[i].fill(String(Number(word)), { timeout: FRAME_TIMEOUT });
      else await parts[i].selectOption({ index: await parts[i].evaluate((e, back) => e.options.length - back, word === 'a' ? 2 : 1) }, { timeout: FRAME_TIMEOUT });
    }
    return Boolean(words);
  } finally {
    await Promise.all([start, found, ...parts].map((handle) => handle.dispose().catch(() => {})));
  }
}

/** Type a date or time such as 1/8/2026 into a field in pieces. They go on by themselves only after a number that cannot get longer. Returns false in any other field. */
export async function typeInPieces(frame, text, { type, press }) {
  let words = text.match(/[\p{L}\p{N}]+/gu) ?? [];
  const start = words.length > 1 && (await focusedPiece(frame));
  if (!start) return false;
  const most = await start.evaluate((el) => [...(el.closest('[role=group]')?.querySelectorAll('[role=spinbutton]') ?? [])].map((e) => Number(e.getAttribute('aria-valuemax'))));
  await start.dispose().catch(() => {});
  if (most.length < 2) return false;
  words = inTheirOrder(text, most) ?? words;
  for (const [i, word] of words.entries()) {
    const piece = await focusedPiece(frame);
    if (!piece) break;
    await type(word);
    if (i < words.length - 1 && (await piece.evaluate((el) => el === el.getRootNode().activeElement).catch(() => false))) {
      await press((await piece.evaluate((el) => getComputedStyle(el.closest('[role=group]') ?? el).direction)) === 'rtl' ? 'ArrowLeft' : 'ArrowRight');
    }
    // Inside a web component, as in marimo, React Aria goes back to the first one instead of on to the next.
    await piece.evaluate((el) => {
      const all = [...(el.closest('[role=group]')?.querySelectorAll('[role=spinbutton]') ?? [])];
      const at = all.indexOf(el);
      if (el.getRootNode() instanceof ShadowRoot && all.indexOf(el.getRootNode().activeElement) <= at) all[at + 1]?.focus();
    }).catch(() => {});
    await piece.dispose().catch(() => {});
  }
  return true;
}

/** Whether a field that shows a date in one line, such as yyyy-MM-dd, went on to its next part by itself. The `sign` between the two would then skip that part, as in rsuite. */
export async function isPast(frame, sign) {
  const handle = await focused(frame);
  try {
    return await handle.evaluate((el, sign) => Boolean(el?.matches('input') && el.selectionStart > 0 && el.selectionEnd > el.selectionStart && el.value[el.selectionStart - 1] === sign), sign);
  } finally {
    await handle.dispose().catch(() => {});
  }
}

/** Whether a field lost the first letters of `text` or has them at its end, as when the page moved the cursor or the focus a moment after the tap. */
export function isMixedUp(value, text) {
  const [has, wanted] = [value, text].map((s) => [...s].filter((c) => /[\p{L}\p{N}]/u.test(c)).join(''));
  if (wanted.length < 4 || has === wanted) return false;
  return [1, 2, 3].some((n) => wanted.slice(n) === has) || (has.length === wanted.length && `${wanted}${wanted}`.includes(has));
}

/** Whether a field for a date took only some of the digits, in whatever order it shows them. */
export function lacksDigits(value, text) {
  const left = [...value];
  return [...text].some((c) => /[1-9]/.test(c) && !left.splice(left.indexOf(c), left.includes(c) ? 1 : 0).length);
}

/** Whether a field that got the date `text` shows another day, in whatever order. Not where it is no date in numbers alone. */
export function isOtherDay(value, text) {
  const [has, wanted] = [value, text].map((s) => s.match(/^\s*(\d{1,4})[-/.\s]+(\d{1,2})[-/.\s]+(\d{1,4})\.?\s*$/)?.slice(1).map((n) => n % 100).sort((a, b) => a - b));
  return Boolean(has && wanted) && has.join() !== wanted.join();
}

/** What to write instead, when a date or time has no value yet. */
export async function missingValue(frame) {
  const special = await specialField(frame);
  if (!special) return undefined;
  try {
    if (await special.field.evaluate((el) => el.value)) return undefined;
    return `the ${special.type} field has no complete value yet. Example: ${VALUES[special.type].example}`;
  } finally {
    await special.field.dispose().catch(() => {});
  }
}

/** Say so when `field` still has the focus and is empty after the typing, as where it takes digits only, or has no room for all of `text`. One for numbers never has room for words, of which it may show an "e". */
export async function untaken(field, text) {
  const { type, value, room } = (await field.evaluate((el) => el.getRootNode().activeElement === el && { type: el.type, value: el.value, room: el.maxLength }).catch(() => null)) || {};
  if (value) return room > 0 && value.length === room && text.length > room ? `the field takes ${room} character${room > 1 ? 's' : ''} at most, so the rest is missing` : undefined;
  if (type === 'number' && /^[-+]?\d*[.,]?\d*(e[-+]?\d*)?$/i.test(text.trim())) return undefined; // the rest can come with the next step
  if (type === 'number') throw new Error('this number field does not take that text. Example: 12.5');
  return type ? 'the field is still empty. The page may take only some characters there, or have used the text already' : undefined;
}

/** In the page: where to tap for the list that the page draws itself and that `el` belongs to or names, and whether it is open. Null when there is none. `unmarked` when only a tap can tell that it is a list. */
function drawnListAt(el, { x, y }) {
  const list = '[role=combobox],[aria-haspopup=listbox]';
  const within = (e) => (e.matches(list) ? [e] : [...e.querySelectorAll(list)]);
  const middle = (e) => {
    const { left, top, right, bottom } = e.getBoundingClientRect();
    return { x: (left + right) / 2, y: (top + bottom) / 2, open: isOpen(e) };
  };
  const isOpen = (e) => e.ariaExpanded === 'true';
  // React Aria opens its list for a finger only on the arrow beside the field, and PrimeReact always where the field takes text.
  const arrowBeside = (field) => {
    // Downshift marks the box around both, as in Evergreen.
    const [own, more] = field.matches('input') ? [] : field.querySelectorAll('input ~ button[aria-haspopup]');
    if (own && !more) return { arrow: middle(own) };
    for (let e = field.matches('input') && field.parentElement, up = 0; e && up < 3; e = e.parentElement, up++) {
      const [arrow, another] = e.querySelectorAll('button[aria-haspopup=listbox],[role=button][aria-haspopup=listbox]');
      if (arrow) return another ? {} : { arrow: middle(arrow) };
    }
    // DevExtreme shows its options only for the first letters, and so does Lion, which marks the box around the field.
    const typesIn = field.matches('input') ? field : field.querySelector('input[aria-autocomplete]');
    const looksUp = Boolean(typesIn?.matches('input[aria-autocomplete=list],input[aria-autocomplete=both]')) && !typesIn.readOnly;
    return typesIn && field.matches('[role=combobox][aria-expanded=false]') ? { byKey: true, search: looksUp && !typesIn.value, holds: looksUp && Boolean(typesIn.value) } : {};
  };
  const opener = `${list},[aria-haspopup=menu],[aria-haspopup=true],[aria-haspopup=dialog],flt-semantics[aria-expanded]`; // Flutter says no more
  // Beside the choices so far, the field is often too narrow to hit, and the sign that takes a choice away lies right there.
  const freeSpot = (field, holder, or = { x, y }) => {
    if (field.offsetWidth >= 10) return or;
    for (let e = field.parentElement; e; e = e.parentElement) {
      const { left, top, width, height } = e.getBoundingClientRect();
      const spots = width > 60 ? [0.6, 0.75, 0.9, 0.45].map((share) => ({ x: left + width * share, y: top + height / 2 })) : [];
      // Chromium moves a finger to a button up to 10 points away.
      const spot = spots.find((at) => [0, -12, 12].every((aside) => {
        const hit = e.getRootNode().elementFromPoint(at.x + aside, at.y);
        return e.contains(hit) && !hit.closest('button,a,[role=button]');
      }));
      if (spot || e === holder) return spot ?? or;
    }
    return or;
  };
  const around = el.closest(opener);
  // Vuestic draws the label inside the box, and a tap on it opens nothing.
  if (around) return { ...(el.closest('label') && around !== el && around.contains(el.closest('label')) ? middle(around) : { x, y, open: isOpen(around) }), ...arrowBeside(around) };
  // A tap on the label only moves the focus to the list.
  const label = el.closest('label,[id]');
  // The label can be a web component itself, and so can the list, as in Spectrum.
  let tied;
  for (let e = el; e && !tied; e = e.assignedSlot ?? e.parentElement ?? e.getRootNode().host) tied = e.localName.includes('-') && e.getAttribute('for') && e.getRootNode().getElementById?.(e.getAttribute('for'));
  const drawnIn = tied && tied.shadowRoot?.querySelector(opener);
  if (drawnIn) return { ...middle(drawnIn), ...arrowBeside(drawnIn) };
  const named = label?.control || (label?.htmlFor && label.getRootNode().getElementById(label.htmlFor)) || (label?.id && label.getRootNode().querySelector(`[aria-labelledby~="${CSS.escape(label.id)}"]`));
  // One that stays open has nothing to open, as in React Widgets.
  if (named && named.matches('[role=listbox]') && named.checkVisibility({ visibilityProperty: true })) {
    const { left, top, width, height } = named.getBoundingClientRect();
    return { ...middle(named), open: true, box: { x: left, y: top, width, height } };
  }
  // Vue Select and Vue Multiselect mark the box around the named field.
  const [own] = named && named.matches(opener) ? [named] : named ? [...within(named), named.matches('input') && named.closest('[role=combobox]')].filter(Boolean) : [];
  if (own) return { ...middle(own), ...freeSpot(own, own.parentElement, middle(own)), ...arrowBeside(own) };
  // A field that offers words says so without being marked as a list in Svelte Select.
  const field = named || el;
  if (field.matches('input[aria-autocomplete=list]:not([readonly])')) return { ...(named ? middle(named) : { x, y }), open: false, unmarked: true };
  // Many pages draw a list and say so nowhere. Its label is beside it, before or after.
  const free = el.closest('label');
  const beside = free && !free.control && !free.htmlFor && [free.nextElementSibling, free.previousElementSibling].find((e) => e?.checkVisibility({ visibilityProperty: true }) && e.offsetWidth && e.offsetHeight);
  // Further up can be all the other lists of the form.
  const [next, more] = beside ? within(beside) : [];
  if (next && !more) return { ...middle(next), ...arrowBeside(next) };
  for (let e = el, up = 0; e && e !== document.body && up < 6; up++, e = e.assignedSlot ?? e.parentElement ?? e.getRootNode().host) {
    // A field with a label of its own is not that of a list elsewhere in the form.
    if (field.labels?.length && e.querySelectorAll('label').length > 1) break;
    const inner = within(e);
    if (inner.length > 1 && beside) break;
    if (inner.length) return inner.length > 1 ? null : { ...(e.matches('label') || el.closest('label') ? middle(inner[0]) : { ...freeSpot(inner[0], e), open: isOpen(inner[0]) }), ...arrowBeside(inner[0]) };
  }
  if (beside) return { ...middle(beside), open: false, unmarked: true };
  // Or they stand in two boxes of one row, as in TDesign. A list that takes typing looks like any field, and one with choices in it hides its own.
  for (let row = free && !free.control && !free.htmlFor && free.parentElement, up = 0; row && row !== document.body && up < 3; up++, row = row.parentElement) {
    const [field, another] = row.querySelectorAll('input:not([type=hidden],[type=checkbox],[type=radio]),textarea,select');
    if (!field) continue;
    if (another || !field.matches('input[type=text],input:not([type])')) break;
    const { x: left, y: top } = middle(field);
    return { x: left, y: top, open: false, unmarked: true };
  }
  // A field to search in stands above the list that is open already, as in Syncfusion.
  const listsHere = el.closest('input') && el.closest('[role=dialog]')?.querySelectorAll('[role=listbox]');
  if (listsHere?.length === 1 && listsHere[0].checkVisibility({ visibilityProperty: true })) return { x, y, open: true };
  // Flutter's list that can be searched is a field with a button in it.
  if (el.matches('flt-semantics > input') && el.parentElement.querySelector('[role=button]')) return { x, y, open: false, unmarked: true };
  // Semantic UI says in a class only that a field to search in belongs to a list.
  if (el.matches('input:not([readonly])') && [el.parentElement, el.parentElement?.parentElement].some((e) => /(^|[\s_-])dropdown(\s|$)/i.test(e?.getAttribute('class') ?? ''))) return { x, y, open: false, unmarked: true };
  // A tap on one of these can send, pay or change something, so it has to say that it opens a list. A field takes text.
  if (el.closest('a,button,[role=button],input:not([readonly]),textarea,[contenteditable],[role=checkbox],[role=radio],[role=switch],[role=tab],[role=slider]')) return null;
  return { x, y, open: false, unmarked: true };
}

/** The list that a page draws beside its own hidden one. Select2 gets the options only once it opens, as for the related entries in Django's admin. */
function standInOf(select) {
  const { width, height } = select.getBoundingClientRect();
  const drawn = (width <= 1 || height <= 1) && select.nextElementSibling;
  const field = drawn && (drawn.matches('[role=combobox]') ? drawn : drawn.querySelector('[role=combobox]'));
  if (!field) return null;
  const { left, top, right, bottom } = field.getBoundingClientRect();
  return { x: (left + right) / 2, y: (top + bottom) / 2, open: field.ariaExpanded === 'true' };
}

/** In the page: where a script draws a list of its own right after one that it hides altogether, as Chosen does, or around it, as Semantic UI. */
function drawnBeside(select) {
  const shows = (e) => e && e.offsetWidth >= 40 && e.offsetHeight >= 15 && e.offsetHeight <= 100 && e.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  const [next, around] = [select.nextElementSibling, select.parentElement];
  const isAround = shows(around) && getComputedStyle(around).cursor === 'pointer' && !around.querySelector('label') && around.querySelectorAll('select').length === 1;
  // Select2 3 draws its list before the hidden one, as in Flask-Admin.
  const before = select.previousElementSibling;
  const drawn = isAround ? around : before?.id.startsWith('s2id_') && shows(before) ? before : shows(next) && !next.matches('label,select,input,button,a') ? next : null;
  if (!drawn) return null;
  const { left, top, width, height } = drawn.getBoundingClientRect();
  return { x: left + width / 2, y: top + height / 2, open: false, unmarked: true };
}

/** Fill a field with one of the words that its `datalist` suggests. The browser draws that list itself, where no tap reaches it. */
async function chooseSuggestion(hit, option) {
  const handle = await hit.evaluateHandle((el) => [el.closest('input'), el.closest('label')?.control].find((e) => e?.list && !e.disabled && !e.readOnly));
  try {
    const field = handle.asElement();
    if (!field) return false;
    const words = await field.evaluate((el) => [...el.list.options].filter((o) => !o.disabled).map((o) => ({ label: o.label || o.value, value: o.value })));
    const found = words.find((o) => o.value === option) ?? words.find((o) => [o.label, o.value].some((s) => plain(s) === plain(option)));
    if (!found) throw new Error(`the list has no option "${option}". It has: ${words.slice(0, 20).map((o) => seen(o.label)).join(' | ')}`);
    await field.fill(found.value, { timeout: FRAME_TIMEOUT });
    await field.evaluate((el) => el.dispatchEvent(new Event('change', { bubbles: true })));
    return true;
  } finally {
    await handle.dispose().catch(() => {});
  }
}

/** Where `look` finds a list. When only its label shows, at the edge of the screen, the page scrolls first. `point`, on the label, goes along. Says `under` when a calendar or another list that is open lies there. */
async function onScreen(hit, look, point = {}) {
  let drawn = await look();
  if (!drawn) return drawn;
  const moved = await hit.evaluate(async (el, { x, y }) => {
    if (x >= 0 && x < innerWidth && y >= 0 && y < innerHeight) return null;
    const before = el.getBoundingClientRect();
    el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    await new Promise((done) => setTimeout(done, 100)); // what floats on the page follows a moment later
    const now = el.getBoundingClientRect();
    return { x: now.left - before.left, y: now.top - before.top };
  }, drawn);
  if (moved) {
    point.x += moved.x;
    point.y += moved.y;
    drawn = await look();
  }
  const under = !drawn.open && (await hit.evaluate((el, { x, y }) => {
    for (let e = document.elementFromPoint(x, y); e && !e.contains(el); e = e.parentElement) {
      if (/absolute|fixed/.test(getComputedStyle(e).position) && e.querySelector('[role=option],[role=gridcell]')) return true;
    }
    return false;
  }, drawn));
  return under ? { ...drawn, under } : drawn;
}

/** Choose an option of the list at `point`, or of the list whose label is there. */
export async function selectAt(frame, point, option) {
  const hit = await frame.evaluateHandle(elementAt, point);
  const list = await hit.evaluateHandle((el) => {
    const own = el.closest('label')?.control;
    // Choices.js hides the list that it stands in for, and keeps only the chosen options in it.
    return el.closest('select') ?? (own?.matches('select') && (own.checkVisibility({ opacityProperty: true }) || !own.closest('[role=combobox]')) ? own : null);
  });
  try {
    const child = await hit.contentFrame();
    const box = child && (await hit.evaluate(frameBox));
    if (box) {
      return await selectAt(child, { x: (point.x - box.x) / box.scale, y: (point.y - box.y) / box.scale }, option).catch((err) => {
        const outside = ({ x, y }) => ({ x: box.x + x * box.scale, y: box.y + y * box.scale });
        if (err.drawn) err.drawn = { ...err.drawn, ...outside(err.drawn), ...(err.drawn.arrow && { arrow: outside(err.drawn.arrow) }), ...(err.drawn.box && { box: { ...outside(err.drawn.box), width: err.drawn.box.width * box.scale, height: err.drawn.box.height * box.scale } }) };
        throw err;
      });
    }
    const el = list.asElement();
    if (!el) {
      if (await chooseSuggestion(hit, option)) return undefined;
      const drawn = await onScreen(hit, () => hit.evaluate(drawnListAt, point), point);
      const asked = drawn && (await hit.evaluate((e) => Boolean(e.closest('[role=dialog],[role=alertdialog],dialog'))));
      throw Object.assign(new Error('this is not a list of options. If the page draws its own list, tap it and then tap the option'), { drawn: drawn && { ...drawn, asked } });
    }
    const options = await el.evaluate((e) => [...e.options].map((o) => ({ label: o.label, value: o.value, off: o.disabled || Boolean(o.parentElement.disabled) })));
    const index = [(o) => seen(o.label) === seen(option), (o) => plain(o.label) === plain(option), (o) => o.value === option, (o) => bare(o.label) && bare(o.label) === bare(option)].map((fits) => options.findIndex(fits)).find((i) => i >= 0);
    if (index === undefined) {
      const missing = new Error(`the list has no option "${option}". It has: ${options.slice(0, 20).map((o) => seen(o.label)).join(' | ')}`);
      throw Object.assign(missing, { drawn: (await onScreen(hit, () => el.evaluate(standInOf))) ?? undefined });
    }
    const instead = !(await el.isVisible()) && (await onScreen(hit, () => el.evaluate(drawnBeside)));
    if (instead) throw Object.assign(new Error('the page hides this list and draws one of its own beside it'), { drawn: instead });
    if (options[index].off || (await el.isDisabled())) throw new Error(`the option "${options[index].label}" cannot be chosen`);
    // Where several can be chosen, those from before stay, as on a phone and in a list that a page draws.
    const chosen = await el.evaluate((e) => (e.multiple ? [...e.options].flatMap((o, i) => (o.selected ? [i] : [])) : []));
    await el.selectOption([...new Set([...chosen, index])].map((i) => ({ index: i })), { timeout: FRAME_TIMEOUT }).catch(async (err) => {
      if (await el.isVisible()) throw err;
      throw new Error('the page hides this list, and what it shows instead has no name. Tap that by x and y, or by a word in it, and then tap the option', { cause: err });
    });
    // A page can turn a choice down, or put its list back to "Move to..." once it has used it.
    const now = await el
      .evaluate((e) => new Promise((done) => {
        const look = () => done(e.isConnected && !e.multiple ? { index: e.selectedIndex, label: e.selectedOptions[0]?.label ?? '' } : null);
        requestAnimationFrame(look);
        setTimeout(look, 100);
      }))
      .catch(() => null); // the choice can open another page
    if (now && now.index !== index && seen(now.label) !== seen(options[index].label)) return `the page went back to "${seen(now.label)}" after that`;
    return undefined;
  } finally {
    await Promise.all([hit, list].map((h) => h.dispose().catch(() => {})));
  }
}
