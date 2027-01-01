/** What a site shows at an address that does not exist, for the step `assertNotFound`. */
import { LOADING } from './failures.js';
import { slipIn } from './slips.js';

const MADE_UP = 'no-such-page-7f3a';
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
/** What stands for one entry: a number or a UUID that is not a part of a word, such as the 17 in /teas/17. */
const ENTRY = new RegExp(`(?<=/)(?:${UUID.source}|\\d+)(?=$|/)`, 'gi');

/** Another entry that there cannot be. */
const other = (id) => (UUID.test(id) ? '00000000-0000-4000-8000-000000000000' : '999999999');

/** Addresses of the same site at which there is nothing: a page, and an entry such as the open one if its address names one. */
export function wrongAddresses(address) {
  const url = new URL(address);
  // An app that keeps its pages behind "#/" never asks the server for them.
  if (/^#!?\//.test(url.hash)) {
    const start = address.slice(0, address.indexOf('#'));
    const entry = swapLast(url.hash);
    return [`${start}${/^#!?\//.exec(url.hash)[0]}${MADE_UP}`, ...(entry ? [start + entry] : [])];
  }
  const byId = [...url.searchParams].find(([name, value]) => value && /(^|[_-])id$|Id$|^(p|post|item|product|article|slug|sku)$/.test(name));
  const inQuery = byId && new URL(address);
  inQuery?.searchParams.set(byId[0], other(byId[1]));
  const entry = swapLast(url.pathname)?.concat(url.search) ?? (inQuery ? inQuery.pathname + inQuery.search : beside(url.pathname));
  return [...new Set([url.origin + `/${MADE_UP}`, ...(entry ? [url.origin + entry] : [])])];
}

function swapLast(text) {
  const last = [...text.matchAll(ENTRY)].at(-1);
  return last && text.slice(0, last.index) + other(last[0]) + text.slice(last.index + last[0].length);
}

/** The place of a page such as /teas/sencha, with another name. */
function beside(path) {
  const parts = path.split('/').filter(Boolean);
  return parts.length > 1 ? `/${[...parts.slice(0, -1), MADE_UP].join('/')}` : undefined;
}

/** What the address of a page for what is missing holds. */
const SAYS_MISSING = /(?<!\d)404(?!\d)|not.?found|error|missing/i;
/** An address without its host and port: 40447 is no 404. */
const pageOf = (address) => {
  const { pathname, search, hash } = new URL(address);
  return pathname + search + hash;
};

const plain = (line) => line.replace(/\d+/g, '0');

/**
 * What is wrong with what shows at a wrong address, one line each. `usual` is the right page, `shown` what came: `status` of the server,
 * `landed` where the browser ended, `there` what that shows by itself if it is another address, `isHidden` for search engines, `asksIn` for a password, and how many `ways` lead on.
 */
export function judgeMissing(asked, usual, shown) {
  if (shown.failed) return [`shows no page at all: ${shown.failed}`];
  const place = (address) => address.replace(/\/$/, '');
  const isElsewhere = place(shown.landed) !== place(asked);
  // Strangers have to sign in first, and learn nothing about what there is.
  if (shown.asksIn && (isElsewhere || !usual.asksIn)) return [];
  const why = shown.errors.find((error) => !usual.errors.includes(error));
  const because = why ? `: ${why}` : '';
  if (shown.isEmpty) return [`stays empty${because}`];
  const lines = [];
  // One that leads to the list can still say there what is missing, which is gone when that is opened once more.
  const known = new Set((shown.there ?? usual).lines.map(plain));
  const isMoved = isElsewhere && !SAYS_MISSING.test(pageOf(shown.landed));
  const saysNothing = !shown.loads && shown.lines.every((line) => known.has(plain(line)) || LOADING.test(line));
  if (shown.loads) lines.push(`goes on loading${because}`);
  else if (isMoved && saysNothing) lines.push(`leads to ${shown.landed} and does not say that the page is missing`);
  else if (saysNothing) lines.push(`says nothing about it: all that it shows stands on the right page as well${because}`);
  else if (why) lines.push(`has an error in its script${because}`);
  const slip = shown.lines.filter((line) => !known.has(plain(line))).map((line) => ({ line, ...slipIn(line) })).find(({ part }) => part);
  if (slip) lines.push(`shows "${slip.line.slice(0, 60)}": ${slip.why}`);
  if (!shown.ways) lines.push('has no link that leads on, so people are stuck there');
  if (shown.status === 200 && !isMoved && !shown.isHidden && !usual.isHidden) lines.push('is "200 OK" for the server, so search engines keep it. Answer with 404, or where the server cannot know, write <meta name="robots" content="noindex"> into the page');
  return lines;
}
