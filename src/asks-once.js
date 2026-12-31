/** Which data a page asks its server for more often than it has to while it loads, for the step `assertAsksOnce`. */
import { isData } from './failures.js';
import { isQuestion, jsonOf, leavesOf } from './signs-out.js';

/** So many requests that differ in one value only are one for each entry of a list. */
export const SERIES = 5;
/** What comes again later than this looks for news, in milliseconds. */
const POLL_AFTER = 1_000;
/** The two calls of React's StrictMode come this close to one another, in milliseconds. */
const AT_ONCE = 100;
const ID = /^(\d+|[0-9a-f]{8}-[0-9a-f-]{20,}|[0-9a-f]{16,}|[A-Za-z][\w-]*\d[\w-]{5,})$/;
const plainly = (value) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};
const TIME = /^\d{10,}$/;

const isGood = ({ status }) => status >= 200 && status < 400;
/** A browser takes the second one out of its cache where the server allows it. */
const isKept = ({ cache = '' }) => !/no-store|no-cache/.test(cache) && Number(/max-age=(\d+)/.exec(cache)?.[1]) > 0;

/** A request in its parts: `parts` are the values that can differ from one entry to the next. */
function partsOf({ method, url, body }) {
  const { origin, pathname, searchParams } = new URL(url);
  const segments = pathname.split('/').map((value, i) => [`/${i}`, value]);
  const params = [...searchParams].filter(([name, value]) => name !== '_' && !TIME.test(value)).map(([name, value]) => [`?${name}`, value]);
  const asked = body === undefined ? undefined : jsonOf(body);
  const variables = asked?.variables ? leavesOf(asked.variables).map(([path, value]) => [`$${path}`, value]) : [];
  return { base: [method, origin, asked ? (asked.query ?? body) : (body ?? '')].join(' '), parts: [...segments, ...params, ...variables] };
}

const nameOf = ({ method, url, body }) => {
  const { origin, pathname } = new URL(url);
  const named = body === undefined ? undefined : jsonOf(body)?.operationName;
  return `${method} ${origin}${pathname}${named ? ` (${named})` : ''}`;
};

/** The same request again, although the first one had a good answer or was still on its way. */
function twice(all, isDevelopment) {
  const groups = new Map();
  for (const one of all) {
    const key = JSON.stringify(partsOf(one));
    groups.set(key, [...(groups.get(key) ?? []), one]);
  }
  const found = [];
  let doubled = 0;
  for (const group of groups.values()) {
    const again = group.filter((one, i) => i > 0 && one.at - group[i - 1].at < POLL_AFTER && isGood(group[i - 1]) && !isKept(group[i - 1]));
    if (!again.length) continue;
    if (isDevelopment && again.length === 1 && group.length === 2 && group[1].at - group[0].at < AT_ONCE) doubled++;
    else found.push({ kind: 'twice', name: nameOf(group[0]), count: again.length + 1 });
  }
  return { found, doubled };
}

/** Requests that differ in one value only, which is an id or stood in an answer before. */
function series(all) {
  const once = [...new Map(all.filter((one) => one.data && isGood(one)).map((one) => [JSON.stringify(partsOf(one)), one])).values()];
  const groups = new Map();
  for (const one of once) {
    const { base, parts } = partsOf(one);
    for (const [i, [place, value]] of parts.entries()) {
      const key = JSON.stringify([base, place, parts.map((part, j) => (i === j ? '' : part))]);
      groups.set(key, [...(groups.get(key) ?? []), { one, value, place }]);
    }
  }
  /** Whether this value names an entry: it is an id, or stood in an answer before. */
  const isEntry = ({ one, value }) => ID.test(value) || known.some(({ at, values }) => at < one.at && values.has(plainly(value)));
  const known = once.map(({ at, data }) => ({ at, values: new Set(leavesOf(data).map(([, value]) => value)) }));
  return [...groups.values()].filter((group) => group.length >= SERIES).map((group) => group.filter(isEntry)).filter((group) => group.length >= SERIES).map((group) => ({ kind: 'series', name: nameOf(group[0].one), count: group.length, differs: /^\//.test(group[0].place) ? 'the address' : group[0].place.replace(/^[?$]\.?/, '') }));
}

/** What is asked too often. `isDevelopment` is true for a page of a development server, where React asks for everything twice. */
export function judgeAsked(all, isDevelopment = false) {
  const inOrder = [...all].sort((a, b) => a.at - b.at);
  const { found, doubled } = twice(inOrder, isDevelopment);
  return { problems: [...found, ...series(inOrder)], doubled };
}

/** Remember in `all` what this tab asks for. */
export function listenTo(tab, all) {
  tab.on('request', (request) => {
    if (!isData(request) || !isQuestion(request)) return;
    const one = { method: request.method(), url: request.url(), body: request.postData() ?? undefined, at: Date.now() };
    all.push(one);
    one.done = request.response().then(async (response) => {
      if (!response) return;
      one.status = response.status();
      one.cache = response.headers()['cache-control'];
      one.data = jsonOf(await response.text());
    }).catch(() => {}); // it was called off, or the page is gone
  });
}

/** Runs in the page: whether a development server made it. */
export const isInDevelopment = () => [...document.scripts].some(({ src, textContent }) => /\/@vite\/client|\/@react-refresh|_next\/static\/development|webpack-hmr|\/_next\/.*hmr-client/.test(src || textContent));
