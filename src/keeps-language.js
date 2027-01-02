import { CHANGING_ADDRESS, LEAVES, LEAVING_ADDRESS } from './explore.js';

/** What stands for a language in an address, such as the "de" of /de/cart and the "pt-BR" of ?lang=pt-BR. */
const LOCALE = /^[a-z]{2}([-_][a-z]{2,4})?$/i;
/** What names the language, and what only counts visitors. */
const NO_PLACE = /^(lang|language|locale|lng|hl|l)$|^utm_|^(gclid|fbclid|msclkid|ref)$/i;
const FILE = /\.(pdf|zip|csv|xlsx?|docx?|png|jpe?g|svg|webp|gif|mp[34]|xml|json|txt|ics)$/i;

/** The address without its language: the path, or the part behind #/ of an app that keeps its page there, and what is asked for. */
function placeIn(address) {
  const { pathname, search, hash } = new URL(address);
  const inHash = /^#!?\//.test(hash);
  const [path, query = ''] = inHash ? hash.replace(/^#!?/, '').split('?') : [pathname, search.slice(1)];
  const parts = path.split('/').filter(Boolean);
  const locale = LOCALE.test(parts[0] ?? '') ? parts.shift().toLowerCase() : undefined;
  return { path: `/${parts.join('/')}`.replace(/\/index\.\w+$/, '/'), locale, keys: [...new URLSearchParams(query).keys()].filter((key) => !NO_PLACE.test(key)) };
}

/** What the switch of the language lost of the place where somebody was. The words of an address can be translated too, so another path alone says nothing. */
export function lostPlace(before, after) {
  const [was, is] = [placeIn(before), placeIn(after)];
  if (was.path !== '/' && is.path === '/') return { home: true };
  const lost = was.keys.filter((key) => !is.keys.includes(key));
  return lost.length ? { lost } : {};
}

/** Tells by the texts of both languages which one a page speaks. Parts such as the menu stand on most pages of a site. */
export function speakerOf(first, second) {
  const old = first.filter((line) => !second.includes(line));
  const fresh = second.filter((line) => !first.includes(line));
  const has = (lines, all) => lines.filter((line) => all.includes(line)).length;
  return { changed: fresh.length, isOld: (lines) => has(old, lines) > has(fresh, lines) };
}

/** Links of the page to follow, first those whose address names another language than the page or none. Never one that could sign out or change something. */
export function linksToFollow(links, address, most) {
  const here = placeIn(address);
  const seen = new Set([here.path]);
  const fit = links.filter(({ name, href }) => {
    const { origin, pathname } = new URL(href);
    const { path } = placeIn(href);
    if (origin !== new URL(address).origin || seen.has(path) || FILE.test(pathname) || LEAVES.test(name) || LEAVING_ADDRESS.test(href) || CHANGING_ADDRESS.test(href)) return false;
    seen.add(path);
    return true;
  });
  const isOdd = ({ href }) => placeIn(href).locale !== here.locale;
  return [...fit.filter(isOdd), ...fit.filter((link) => !isOdd(link))].slice(0, most);
}
