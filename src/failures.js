/** What a page does when one of its requests for data fails, for the step `assertHandlesErrors`. */
import { STATUS_CODES } from 'node:http';
import { untilGone } from './drivers/gone.js';
import { NO_ANSWER } from './flow.js';
import { trackerOf } from './tracking.js';

/** How many requests are tried, and how many tabs do so at the same time. */
export const MOST_TRIED = 12;
export const AT_ONCE = 3;
/** How long a page has to come to rest, and how much longer if it says that it still loads: many apps ask three times before they give up. In milliseconds. */
const REST_TIME = 5_000;
export const RETRY_TIME = 15_000;
const QUIET_TIME = 700;
export const LOADING = /^(still )?(loading|please wait|just a moment|fetching|memuat|mohon tunggu|harap tunggu|laden|lädt|wird geladen|bitte warten|chargement|cargando|carregando|caricamento|загрузка|読み込み中|加载中|로딩)\b.{0,30}$|^(loading|memuat|読み込み中|加载中|로딩)/i;

/** Runs in the page: its lines, and whether something turns that says it loads. */
export const readLines = () => ({
  lines: (document.body?.innerText ?? '').split('\n').map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean),
  turns: [...document.querySelectorAll('[aria-busy="true"], [role="progressbar"]:not([aria-valuenow]), progress:not([value])')].some((el) => el.checkVisibility?.() ?? el.getClientRects().length > 0),
  pictures: [...document.querySelectorAll('img, svg, canvas, video, iframe, input, button')].some((el) => el.getBoundingClientRect().height > 1),
});
/** Clocks, counters and dates change by themselves. */
const plain = (line) => line.replace(/\d+/g, '0');

/** Which request it is, without what differs from one load to the next. */
export const nameOf = (request) => `${request.method()} ${request.url().split(/[?#]/)[0]}`;

/** What a server says that broke, unless a flow asks for something else. */
const BROKEN = 500;
/** The session ran out, or somebody may not do this. */
const isRefused = (answer) => answer === 401 || answer === 403;
/** How a failure is told, after the word "fail". */
export const wayOf = (answer) => (answer === undefined || answer === BROKEN ? '' : answer === NO_ANSWER ? ' without an answer' : ` with ${answer}`);

/** Answer a request as a server does that broke. */
export async function fail(route, answer = BROKEN, more = {}) {
  if (answer === NO_ANSWER) return route.abort('internetdisconnected');
  const origin = (await route.request().headerValue('origin')) ?? '*';
  const headers = { 'access-control-allow-origin': origin, ...(origin !== '*' && { 'access-control-allow-credentials': 'true' }), ...more };
  await route.fulfill({ status: answer, contentType: 'application/json', headers, body: JSON.stringify({ error: STATUS_CODES[answer] ?? 'Error' }) });
}

/**
 * Open the page in this new tab, let the request with this name fail, and watch until the page rests. `prepare` can answer requests in
 * another way before that, and `finish` looks at the page once it rests.
 */
export async function watchLoad(tab, address, failing, answer, { prepare, finish } = {}) {
  const asked = new Map();
  const seen = new Set();
  const errors = [];
  let last = Date.now();
  let open = 0;
  let spoke = false;
  if (failing) await tab.route((url) => url.href.split(/[?#]/)[0] === failing.slice(failing.indexOf(' ') + 1), untilGone(async (route) => {
    if (nameOf(route.request()) !== failing || !isData(route.request())) return route.fallback();
    await fail(route, answer);
  }));
  await prepare?.(tab);
  tab.on('request', (request) => {
    last = Date.now();
    if (!isData(request)) return;
    open++;
    asked.set(nameOf(request), request.url());
  });
  for (const end of ['requestfinished', 'requestfailed']) tab.on(end, (request) => {
    last = Date.now();
    if (isData(request)) open--;
  });
  tab.on('pageerror', (err) => errors.push(String(err.message ?? err).split('\n')[0]));
  tab.on('dialog', (dialog) => {
    spoke = true;
    dialog.dismiss().catch(() => {}); // the flow may have answered it
  });
  await tab.goto(address, { waitUntil: 'load', timeout: 2 * RETRY_TIME });
  const started = Date.now();
  let now = { lines: [], turns: false };
  let loads = false;
  for (;;) {
    const next = await tab.evaluate(readLines).catch(() => undefined); // it can go on to another page
    if (next) {
      if (next.lines.join('\n') !== now.lines.join('\n')) last = Date.now();
      now = next;
      for (const line of now.lines) if (!LOADING.test(line)) seen.add(plain(line));
      loads = now.turns || now.lines.some((line) => LOADING.test(line));
    }
    const isEmpty = !now.lines.length && !now.pictures;
    const passed = Date.now() - started;
    if (!loads && !isEmpty && !open && Date.now() - last > QUIET_TIME) break;
    if (passed > (loads || isEmpty ? RETRY_TIME : REST_TIME)) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const more = await finish?.(tab);
  return { ...more, asked: [...asked.keys()], lines: now.lines, isEmpty: !now.lines.length && !now.pictures, loads, seen, spoke, errors };
}

/** Whether a page asks its server for data with this, and not a service that counts visits. */
export const isData = (request) => /^(fetch|xhr)$/.test(request.resourceType()) && !trackerOf(request.url()) && /^https?:/.test(request.url());

/** What is wrong with the page after a request failed, compared with the page as it should be. Undefined if it copes. */
export function judgeFailure(usual, failed) {
  const why = failed.errors.find((error) => !usual.errors.includes(error));
  const because = why ? `: ${why}` : '';
  if (failed.isEmpty && !usual.isEmpty) return `the page stays empty${because}`;
  if (failed.loads && !usual.loads) return `the page goes on loading for more than ${RETRY_TIME / 1000} seconds${because}`;
  if (failed.spoke) return undefined;
  const there = new Set(failed.lines.map(plain));
  const lost = usual.lines.filter((line) => !LOADING.test(line) && !there.has(plain(line)));
  const isNew = [...failed.seen].some((line) => !usual.seen.has(line));
  if (!lost.length || isNew) return undefined;
  const more = lost.length > 1 ? ` and ${lost.length - 1} more` : '';
  return `the page leaves out "${lost[0].slice(0, 60)}"${more}, and does not say why${because}`;
}

/** How long a failed answer waits, in milliseconds, so that words such as "Sending" are seen before it and do not count as a message. */
const ANSWER_AFTER = 500;

/** The handler of a route that lets what a tap asks for fail. It writes what failed into `state`. */
export const failWith = (state, answer) => async (route) => {
  const request = route.request();
  const name = nameOf(request);
  // A form without a script leaves the page. The server must not get it, and its answer would be a page of its own.
  if (request.isNavigationRequest() && request.method() !== 'GET') {
    state.isPlain = true;
    return route.fulfill({ status: 204 });
  }
  // What the page asks for by itself meanwhile goes on.
  if (state.isOver || !isData(request) || (request.method() === 'GET' && state.failed.size && !state.failed.has(name))) return route.fallback();
  state.failed.add(name);
  await new Promise((resolve) => setTimeout(resolve, ANSWER_AFTER));
  state.answeredAt = Date.now();
  await fail(route, answer);
};

/** Watch the page after such a tap, until it rests. `isOff` tells whether the button is switched off. */
export async function watchAnswer(tab, state, { before, isOff }) {
  const known = new Set(before.lines.map(plain));
  const said = [];
  const started = Date.now();
  let last = started;
  let shown = '';
  for (;;) {
    const now = await tab.evaluate(readLines).catch(() => undefined);
    const off = await isOff();
    if (now) {
      const text = now.lines.join('\n');
      if (text !== shown) last = Date.now();
      shown = text;
      for (const line of now.lines) {
        if (known.has(plain(line)) || LOADING.test(line)) continue;
        known.add(plain(line));
        if (state.answeredAt) said.push(line);
      }
    }
    const loads = Boolean(now) && ((now.turns && !before.turns) || now.lines.some((line) => LOADING.test(line) && !before.lines.includes(line)));
    const isEmpty = Boolean(now) && !now.lines.length && !now.pictures;
    const passed = Date.now() - started;
    const isAnswered = Date.now() - Math.max(last, state.answeredAt ?? Infinity) > 2 * QUIET_TIME;
    if (state.isPlain || (isAnswered && !loads && !off && !isEmpty)) return { said, loads, off, isEmpty };
    if (passed > (state.failed.size ? RETRY_TIME : REST_TIME)) return { said, loads, off, isEmpty };
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

const SORRY = /\b(errors?|fail(ed|ure|s)?|sorry|try again|went wrong|(could|can|did)(n['’]t| ?not)|unable|unavailable|offline|gagal|maaf|fehler|erreur)\b/i;
/** Of the new lines, the one that most likely tells people about the failure, because buttons and names can come with it. */
export const mostSaid = (lines) => lines.find((line) => SORRY.test(line)) ?? lines.reduce((longest, line) => (line.length > longest.length ? line : longest), '');

/** Some apps write the page that is open behind the #. */
const pageAt = ({ address }) => address.split(/[?#]/)[0] + (/#!?\/[^?]*/.exec(address)?.[0] ?? '');
export const isElsewhere = (before, after) => pageAt(before) !== pageAt(after);

/** What is wrong with a page after what a tap sent was refused: `before` and `after` are the places where people were. */
export function judgeRefusal({ before, after, said, loads, off, isEmpty, spoke, answer }) {
  if (isEmpty) return ['the page is empty after that'];
  // Who is no longer signed in is right on the page that signs them in.
  if (isElsewhere(before, after)) return isRefused(answer) ? [] : [`the page goes on to ${after.address} as if it had worked`];
  const problems = [];
  if (loads) problems.push(`the page goes on loading for more than ${RETRY_TIME / 1000} seconds`);
  else if (!said.length && !spoke) problems.push('the page does not say that it did not work');
  const now = new Map(after.fields.map(({ key, mark }) => [key, mark]));
  // A box that somebody checked counts, and so does a text. An empty field has nothing to lose.
  const lost = before.fields.filter(({ key, mark, isFilled }) => isFilled && now.get(key) !== mark).map(({ name }) => `"${name}"`);
  if (lost.length) problems.push(`people have to fill in ${lost.slice(0, 5).join(', ')}${lost.length > 5 ? ` and ${lost.length - 5} more` : ''} again`);
  if (off && !loads) problems.push('the button stays switched off, so nobody can try again');
  return problems;
}
