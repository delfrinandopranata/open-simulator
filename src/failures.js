/** What a page does when one of its requests for data fails, for the step `assertHandlesErrors`. */
import { trackerOf } from './tracking.js';

/** How many requests are tried, and how many tabs do so at the same time. */
export const MOST_TRIED = 12;
export const AT_ONCE = 3;
/** How long a page has to come to rest, and how much longer if it says that it still loads: many apps ask three times before they give up. In milliseconds. */
const REST_TIME = 5_000;
const RETRY_TIME = 15_000;
const QUIET_TIME = 700;
const LOADING = /^(still )?(loading|please wait|just a moment|fetching|memuat|mohon tunggu|harap tunggu|laden|lädt|wird geladen|bitte warten|chargement|cargando|carregando|caricamento|загрузка|読み込み中|加载中|로딩)\b.{0,30}$|^(loading|memuat|読み込み中|加载中|로딩)/i;

/** Runs in the page: its lines, and whether something turns that says it loads. */
const readLines = () => ({
  lines: (document.body?.innerText ?? '').split('\n').map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean),
  turns: [...document.querySelectorAll('[aria-busy="true"], [role="progressbar"]:not([aria-valuenow]), progress:not([value])')].some((el) => el.checkVisibility?.() ?? el.getClientRects().length > 0),
  pictures: [...document.querySelectorAll('img, svg, canvas, video, iframe, input, button')].some((el) => el.getBoundingClientRect().height > 1),
});
/** Clocks, counters and dates change by themselves. */
const plain = (line) => line.replace(/\d+/g, '0');

/** Which request it is, without what differs from one load to the next. */
export const nameOf = (request) => `${request.method()} ${request.url().split(/[?#]/)[0]}`;

/** Open the page in this new tab, let the request with this name fail, and watch until the page rests. */
export async function watchLoad(tab, address, failing) {
  const asked = new Map();
  const seen = new Set();
  const errors = [];
  let last = Date.now();
  let open = 0;
  let spoke = false;
  if (failing) await tab.route((url) => url.href.split(/[?#]/)[0] === failing.slice(failing.indexOf(' ') + 1), async (route) => {
    if (nameOf(route.request()) !== failing || !isData(route.request())) return route.fallback();
    const origin = (await route.request().headerValue('origin')) ?? '*';
    const headers = { 'access-control-allow-origin': origin, ...(origin !== '*' && { 'access-control-allow-credentials': 'true' }) };
    await route.fulfill({ status: 500, contentType: 'application/json', headers, body: '{"error":"Internal Server Error"}' });
  });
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
  return { asked: [...asked.keys()], lines: now.lines, isEmpty: !now.lines.length && !now.pictures, loads, seen, spoke, errors };
}

const isData = (request) => /^(fetch|xhr)$/.test(request.resourceType()) && !trackerOf(request.url()) && /^https?:/.test(request.url());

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
