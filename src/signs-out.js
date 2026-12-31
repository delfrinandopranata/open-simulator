/** What the server gives to somebody who is signed in and to nobody else, for the steps `assertSignsOut` and `assertPrivate`. */
import { isData, nameOf } from './failures.js';

/** How many answers of the server are tried. */
const MOST_ASKED = 12;
/** A key that ends by itself this soon after the sign-out is usual for keys that no server can take back, in milliseconds. */
const SHORT_LIFE = 15 * 60_000;
/** Shorter texts, such as "Yes", say nothing about a person. */
const TELLS = /\p{L}/u;
const LEAST = 4;
/** What a browser adds by itself, or what makes a server answer only that nothing changed. */
const OWN_HEADERS = /^(:|host$|connection$|content-length$|accept-encoding$|if-|range$)/i;
/** Where the key of a session stands. A password for the whole server, as test servers have, is none. */
const isKey = (name, value) => name === 'cookie' || (name === 'authorization' && !/^basic /i.test(value)) || /(^|-)(access|auth|session|user|id)-?token$/i.test(name);

/** Each value of a JSON answer with its place in it. */
export function leavesOf(value, path = '') {
  if (value === null || typeof value !== 'object') return value === null || value === '' ? [] : [[path, String(value)]];
  return Object.entries(value).flatMap(([name, one]) => leavesOf(one, `${path}.${name}`));
}

export const jsonOf = (text) => {
  try {
    const data = JSON.parse(text);
    return data && typeof data === 'object' ? data : undefined;
  } catch {
    return undefined;
  }
};

/** What an answer says: the values of JSON, or those lines of the page that stand in an HTML page. */
export function factsOf(text, lines) {
  const data = jsonOf(text);
  if (data) return new Map(leavesOf(data).map(([path, value]) => [`${path}=${value}`, value]));
  return new Map(lines.filter((line) => text.includes(line)).map((line) => [line, line]));
}

/** Whether an answer has this text, in one of its values or in its page. */
export function holds(answer, text) {
  const data = jsonOf(answer);
  return data ? leavesOf(data).some(([, value]) => value.includes(text)) : answer.replace(/\s+/g, ' ').includes(text);
}

/** Whether a request only asks. GraphQL asks with POST too, and says in its words whether it changes something. */
export function isQuestion(request) {
  if (request.method() === 'GET') return true;
  const asked = request.method() === 'POST' && jsonOf(request.postData() ?? '');
  const all = asked ? [asked].flat() : [];
  return all.length > 0 && all.every(({ query } = {}) => typeof query === 'string' && /^\s*(query\b|\{|fragment\b)/.test(query) && !/\b(mutation|subscription)\b/.test(query));
}

/** What only somebody who is signed in gets: it came twice with the key of the session, and not without it. */
export function privateFacts(first, again, stranger, lines) {
  const [second, open] = [again, stranger].map((text) => factsOf(text ?? '', lines));
  return new Map([...factsOf(first, lines)].filter(([fact]) => second.has(fact) && !open.has(fact)));
}

/** Whether an answer still gives most of what is private. */
export function stillTells(facts, text, lines) {
  const now = factsOf(text ?? '', lines);
  const kept = [...facts.keys()].filter((fact) => now.has(fact)).length;
  return kept > 0 && kept >= facts.size / 2;
}

/** The lines of the page that hold something private. */
export function privateLines(lines, facts) {
  const values = new Set(facts.flatMap((one) => [...one.values()]).filter((value) => value.length >= LEAST && TELLS.test(value)));
  return [...new Set(lines)].filter((line) => [...values].some((value) => line.includes(value)));
}

/** When the key in these headers ends by itself, in milliseconds. Undefined if it does not say so. */
export function endOf(headers) {
  const ends = `${headers.authorization ?? ''} ${headers.cookie ?? ''}`.split(/[\s=;,"]+/).filter((part) => part.startsWith('eyJ')).map((part) => {
    const { exp } = jsonOf(Buffer.from(part.split('.')[1] ?? '', 'base64url').toString()) ?? {};
    return Number.isFinite(exp) ? exp * 1000 : undefined;
  }).filter(Boolean);
  return ends.length ? Math.max(...ends) : undefined;
}

/** What the page got from its server while somebody was signed in, to ask for it again later. */
export class Session {
  #waiting = [];
  #answers = [];
  /** What only somebody who is signed in gets. */
  kept = [];

  /** Remember what comes in this tab. Only questions are asked again, and nothing that could change something. */
  listen(tab) {
    tab.on('response', (response) => {
      const request = response.request();
      const isPage = request.isNavigationRequest() && request.frame() === tab.mainFrame();
      if (!isQuestion(request) || !response.ok() || !(isPage || isData(request))) return;
      this.#waiting.push(Promise.all([response.text(), request.allHeaders()]).then(([text, all]) => {
        const headers = Object.fromEntries(Object.entries(all).filter(([name]) => !OWN_HEADERS.test(name)));
        this.#answers.push({ name: nameOf(request), url: request.url(), headers, text, data: request.postData() ?? undefined });
      }, () => {})); // the page went on meanwhile
    });
  }

  /** Each question once, with its latest answer. An answer out of the browser's own cache does not say what was sent for it. */
  async #each(cookiesFor) {
    await Promise.all(this.#waiting);
    const each = [...new Map(this.#answers.map((one) => [`${one.url} ${one.data ?? ''}`, one])).values()];
    for (const one of each) one.headers.cookie ??= await cookiesFor(one.url);
    return each;
  }

  /** The questions whose answers have this text. */
  async withText(text, cookiesFor) {
    return (await this.#each(cookiesFor)).filter((one) => holds(one.text, text)).slice(0, MOST_ASKED);
  }

  /** The keys that this person sends to the site of an address. Cookies come with their own rules. */
  async keysFor(url, cookiesFor) {
    const { origin } = new URL(url);
    const own = (await this.#each(cookiesFor)).filter((one) => new URL(one.url).origin === origin).flatMap(({ headers }) => Object.entries(headers).filter(([name, value]) => name !== 'cookie' && isKey(name, value)));
    const cookie = await cookiesFor(url);
    return { ...Object.fromEntries(own), ...(cookie && { cookie }) };
  }

  /** Find out what is private. `ask` asks without the cookies of the browser, and `cookiesFor` tells which it sends to an address. */
  async sort(ask, lines, cookiesFor) {
    const each = (await this.#each(cookiesFor)).slice(0, MOST_ASKED);
    const all = await Promise.all(each.map(async (one) => {
      const [again, stranger] = await Promise.all([ask(one.url, one.headers, one.data), ask(one.url, withoutKeys(one.headers), one.data)]);
      return { ...one, facts: privateFacts(one.text, textIn(again), textIn(stranger), lines) };
    }));
    this.kept = all.filter(({ facts }) => facts.size);
  }

  /** The requests that the server still answers with the old key. `isBrief` says that this key ends by itself soon. */
  async stillAnswered(ask, lines) {
    const all = await Promise.all(this.kept.map(async ({ name, url, headers, data, facts }) => {
      if (!stillTells(facts, textIn(await ask(url, headers, data)), lines)) return undefined;
      return { name, isBrief: endOf(headers) - Date.now() < SHORT_LIFE };
    }));
    return all.filter(Boolean);
  }

  /** The keys that scripts put into requests themselves, so they are kept where scripts can read them. */
  get keys() {
    return [...new Set(this.kept.map(({ headers }) => headers.authorization?.split(' ').at(-1)).filter((key) => key?.length > 15))];
  }
}

/** What a request says without the key of a session. */
export const withoutKeys = (headers) => Object.fromEntries(Object.entries(headers).filter(([name, value]) => !isKey(name, value)));

export const textIn = ({ status, data }) => (status >= 200 && status < 300 ? data.toString() : '');

/** Runs in the page: the names under which it still keeps one of these keys, and the private answers that it saved for later. */
export async function leftovers({ keys, addresses }) {
  const left = [];
  for (const name of ['localStorage', 'sessionStorage']) {
    try {
      left.push(...Object.entries(window[name]).filter(([, value]) => keys.some((key) => value.includes(key))).map(([key]) => ({ key, in: name })));
    } catch {
      // the page may not keep anything
    }
  }
  const caches = await globalThis.caches?.keys().catch(() => []) ?? [];
  for (const name of caches) {
    const cache = await globalThis.caches.open(name);
    for (const address of addresses) if (await cache.match(address)) left.push({ address, in: name });
  }
  return left;
}
