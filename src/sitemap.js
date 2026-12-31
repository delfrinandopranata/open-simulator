/** The pages that a site names in its map, for `check` with `pages`. */
import { gunzipSync } from 'node:zlib';
import { readRobots } from './findable.js';

/** How many maps are read, since a large site has one map of maps, and how large one can be. */
const MOST_MAPS = 10;
const MAX_SIZE = 50 * 1024 * 1024;
const CODES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function textOf(data) {
  try {
    return (data[0] === 0x1f && data[1] === 0x8b ? gunzipSync(data, { maxOutputLength: MAX_SIZE }) : data).toString();
  } catch {
    return ''; // broken, or larger than any map may be
  }
}

/** The addresses in a map, and whether they are maps themselves. */
export function readMap(text) {
  const addresses = [...text.matchAll(/<loc>([^<]+|<!\[CDATA\[[^\]]+\]\]>\s*)<\/loc>/gi)].map(([, inside]) =>
    inside.replace('<![CDATA[', '').replace(']]>', '').trim().replace(/&(amp|lt|gt|quot|apos);/g, (_, name) => CODES[name]));
  return { addresses, isIndex: /<sitemapindex[\s>]/i.test(text) };
}

/**
 * The addresses in the maps of the site that `page` belongs to, without a map none. A site on this computer names the
 * addresses that it has once it is published, so they are looked up here. `ask` resolves to `{status, data}` or `{error}`.
 */
export async function mappedPages(page, { ask, isLocal }) {
  const { origin } = new URL(page);
  const here = (address) => {
    if (!URL.canParse(address, origin)) return [];
    const { origin: of, pathname, search } = new URL(address, origin);
    return of === origin || isLocal(page) ? [origin + pathname + search] : [];
  };
  const robots = await ask(`${origin}/robots.txt`);
  const named = robots.status === 200 ? readRobots(textOf(robots.data)).maps.flatMap(here) : [];
  const maps = new Set(named.length ? named : [`${origin}/sitemap.xml`]);
  const pages = new Set();
  let read = 0;
  // A set also goes through what is added meanwhile.
  for (const map of maps) {
    if (read++ === MOST_MAPS) break;
    const { status, data } = await ask(map);
    if (status !== 200) continue;
    const { addresses, isIndex } = readMap(textOf(data));
    for (const address of addresses.flatMap(here)) (isIndex ? maps : pages).add(address);
  }
  return [...pages];
}
