/**
 * Runs in the page: what leaves people in the dark who hear a page with a screen reader. Names of buttons, links and
 * fields are not in here, because `assertLabels` looks for those. What is wrong with the page as a whole has no place.
 */
export function unheard() {
  const WORDY = 100; // from here on, a page needs headings to find the way
  const NO_WORDS = /^(image|img|picture|photo|foto|graphic|icon|logo|untitled|alt|alt text)$/i;
  const FILE_NAME = /^\S+\.(png|jpe?g|gif|webp|avif|svg|bmp)$/i;
  const STOPS = 'a[href], button, input:not([type=hidden]), select, textarea, summary, iframe, [tabindex], [contenteditable=""], [contenteditable=true]';
  /** Languages that are always written in letters other than ours, and those letters. */
  const LETTERS = {
    Latin: /\p{Script=Latin}/gu, Cyrillic: /\p{Script=Cyrillic}/gu, Greek: /\p{Script=Greek}/gu, Arabic: /\p{Script=Arabic}/gu, Hebrew: /\p{Script=Hebrew}/gu,
    Thai: /\p{Script=Thai}/gu, Devanagari: /\p{Script=Devanagari}/gu, Hangul: /\p{Script=Hangul}/gu, 'Chinese or Japanese': /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu,
  };
  /** Those that a template often leaves in a page of another language. */
  const LATIN = ['en', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'sv', 'da', 'fi', 'pl', 'id', 'vi', 'tr'];

  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const closest = (el, fits) => {
    for (let at = el; at; at = above(at)) if (fits(at)) return at;
    return undefined;
  };
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const shows = (el) => el.checkVisibility({ visibilityProperty: true, contentVisibilityAuto: true });
  /** Whether a screen reader comes past it. What lies off the screen for it alone counts. */
  const isHeard = (el) => shows(el) && !closest(el, (at) => at.getAttribute('aria-hidden') === 'true' || at.inert);
  const isDecor = (el) => ['none', 'presentation'].includes(el.getAttribute('role'));
  const referred = (el, name) => words(el.getAttribute(name)).split(' ').filter(Boolean);
  const said = (el) => {
    const texts = referred(el, 'aria-labelledby').map((id) => el.getRootNode().getElementById(id)?.textContent);
    return words(texts.join(' ')) || words(el.getAttribute('aria-label')) || words(el.getAttribute('title'));
  };
  const tagOf = (el) => {
    const own = ['id', 'class', 'src', 'href', 'name'].filter((name) => el.getAttribute(name)).slice(0, 2);
    // What follows ? or # in an address can be private, and a picture can stand in its own address.
    const value = (name) => el.getAttribute(name).replace(/^data:.*/s, 'data:...').split(/[?#]/)[0].slice(0, 80);
    return `<${[el.localName, ...own.map((name) => `${name}="${value(name)}"`)].join(' ')}>`;
  };

  const all = [];
  const collect = (root) => {
    for (const el of root.querySelectorAll('*')) {
      all.push(el);
      if (el.shadowRoot) collect(el.shadowRoot);
    }
  };
  collect(document);

  const page = [];
  const found = [];
  const add = (el, why) => {
    const box = el.getBoundingClientRect();
    found.push({ tag: tagOf(el), why, at: { x: box.left + box.width / 2, y: box.top + box.height / 2 } });
  };

  const text = document.body?.innerText ?? '';
  const lang = words(document.documentElement.lang);
  if (!lang) page.push('<html> has no lang, so a screen reader may read the page in the voice of another language. Write it as in <html lang="en">');
  else if (!/^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(lang)) page.push(`<html lang="${lang.slice(0, 40)}"> is no language. Write it as in <html lang="en">`);
  else if (LATIN.includes(lang.toLowerCase().split('-')[0]) && !/-(cyrl|arab|deva)/i.test(lang)) {
    const counts = Object.entries(LETTERS).map(([name, letters]) => [name, text.match(letters)?.length ?? 0]);
    const sum = counts.reduce((total, [, count]) => total + count, 0);
    const [name, most] = counts.sort((a, b) => b[1] - a[1])[0];
    if (name !== 'Latin' && sum >= 40 && most > sum * 0.7) page.push(`<html lang="${lang}"> does not fit the page, whose letters are mostly ${name}`);
  }
  if (!words(document.title)) page.push('the page has no <title>, which a screen reader says first');

  let level = 0;
  let headings = 0;
  for (const el of all) {
    const box = el.getBoundingClientRect();
    const isSeen = box.width >= 2 && box.height >= 2;
    const role = el.getAttribute('role');

    if (el.getAttribute('aria-hidden') === 'true' && !closest(above(el), (at) => at.getAttribute('aria-hidden') === 'true' || at.inert)) {
      const stops = [el, ...el.querySelectorAll('*')].filter((at) => at.matches(STOPS) && at.tabIndex >= 0 && !at.matches(':disabled') && shows(at) && !closest(at, (outer) => outer.inert));
      if (stops.length) add(stops[0], `the Tab key stops here, but ${stops[0] === el ? 'its' : `${tagOf(el)} around it has`} aria-hidden="true"${stops[0] === el ? ' keeps' : ', which keeps'} a screen reader silent`);
      continue;
    }
    if (!isHeard(el)) continue;

    const missing = referred(el, 'aria-labelledby').filter((id) => !el.getRootNode().getElementById(id));
    if (missing.length && missing.length === referred(el, 'aria-labelledby').length) add(el, `aria-labelledby names "${missing[0]}", which the page does not have`);

    if (el.localName === 'img' && isSeen && !isDecor(el)) {
      const alt = el.getAttribute('alt');
      if (alt === null && !said(el)) add(el, 'a picture without alt. Say what it shows, or write alt="" if it only decorates');
      else if (alt !== null && (NO_WORDS.test(words(alt)) || FILE_NAME.test(words(alt)))) add(el, `alt="${words(alt).slice(0, 60)}" does not say what the picture shows`);
    } else if (role === 'img' && isSeen && !said(el) && !words(el.querySelector(':scope > title')?.textContent)) {
      add(el, 'a picture (role="img") without aria-label. Say what it shows, or write aria-hidden="true" if it only decorates');
    }
    if (el.localName === 'iframe' && isSeen && !isDecor(el) && !said(el)) add(el, 'a frame without title. Say what is in it');

    const own = role === 'heading' ? Number(el.getAttribute('aria-level') ?? 2) : !role && /^h[1-6]$/.test(el.localName) ? Number(el.getAttribute('aria-level') ?? el.localName[1]) : 0;
    if (own > 0) {
      const says = words(el.textContent) || said(el) || [...el.querySelectorAll('img[alt], [aria-label]')].map((at) => words(at.getAttribute('alt') ?? at.getAttribute('aria-label'))).join('');
      if (!says && !el.querySelector('slot')) add(el, 'an empty heading');
      else {
        headings++;
        if (level && own > level + 1) add(el, `a heading of level ${own} right after one of level ${level}. Level ${level + 1} is missing between them`);
        level = own;
      }
    }
  }
  const count = text.split(/\s+/).filter(Boolean).length;
  if (!headings && count >= WORDY) page.push(`the page has ${count} words and no heading, such as <h1>. People who use a screen reader go from heading to heading`);
  return { page, found: found.sort((a, b) => a.at.y - b.at.y || a.at.x - b.at.x) };
}
