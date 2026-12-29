/** Whether a web app still opens without a network, for the step `assertWorksOffline`. */
import { trackerOf } from './tracking.js';

/** How long a page may take to set up its service worker, and then to show something without a network, in milliseconds. */
const WORKER_TIME = 10_000;
const SHOW_TIME = 5_000;
/** How long nothing new has to load until a page counts as complete. */
const QUIET_TIME = 500;
const PARTS = { stylesheet: 'design', script: 'script', image: 'picture', font: 'font', media: 'video or sound' };

/** Runs in the page: wait for its service worker. Most pages set it up only after they have loaded. */
export const awaitWorker = async (time) => {
  const { serviceWorker } = navigator;
  if (!serviceWorker) return isSecureContext ? 'none' : 'unsafe';
  const end = Date.now() + time;
  for (;;) {
    const known = await serviceWorker.getRegistration();
    if (known?.active?.state === 'activated') return 'ready';
    if (Date.now() > end) return known ? 'stuck' : 'none';
    // A page that has finished and still has none by then will hardly get one.
    if (!known && document.readyState === 'complete' && performance.now() > performance.timing.loadEventEnd - performance.timing.navigationStart + time / 2) return 'none';
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
};

/** Runs in the page: whether somebody would see anything. */
const showsSomething = () => {
  const { body } = document;
  if (body?.innerText?.trim()) return true;
  return [...document.querySelectorAll('img, svg, canvas, video, iframe, input, button')].some((el) => el.getBoundingClientRect().height > 1 && (el.localName !== 'img' || el.naturalWidth));
};

export const WHY_NOT = {
  unsafe: 'the page came over http, where browsers allow no service worker. Send it over https',
  none: 'the page has no service worker, so without a network the browser shows its own error page. Register one that saves the page. If it has one, that one could not install, as when a file that it wants to save is missing',
  stuck: `the service worker did not start within ${WORKER_TIME / 1000} seconds`,
};
export { WORKER_TIME };

/** Open an address in this new tab, which has no network, and return what is wrong with it and what it is called. */
export async function openCut(tab, address, readable) {
  const problems = [];
  const lost = new Set();
  let data = 0;
  let last = Date.now();
  const missing = (request, why) => {
    const type = request.resourceType();
    if (request.isNavigationRequest() || trackerOf(request.url())) return;
    if (/^(fetch|xhr)$/.test(type)) data++;
    else if (PARTS[type]) lost.add(`the ${PARTS[type]} ${readable(request.url())} ${why}`);
  };
  tab.on('request', () => (last = Date.now()));
  tab.on('requestfailed', (request) => {
    if (!/abort|cancel/i.test(request.failure()?.errorText ?? '')) missing(request, 'is not saved');
  });
  tab.on('response', (response) => response.status() >= 400 && missing(response.request(), `answers ${response.status()}`));
  let answer;
  try {
    answer = await tab.goto(address, { waitUntil: 'load', timeout: 3 * WORKER_TIME });
  } catch (err) {
    const why = /timeout/i.test(err.message) ? 'does not finish loading' : 'does not open: the service worker has no answer for it';
    return { problems: [`${readable(address)} ${why}`] };
  }
  if (answer?.status() >= 400) return { problems: [`${readable(address)} does not open: the service worker answers ${answer.status()}`] };
  const started = Date.now();
  let shows = false;
  while (Date.now() - started < SHOW_TIME) {
    shows ||= await tab.evaluate(showsSomething).catch(() => false); // it can go on to another page
    if (shows && Date.now() - last > QUIET_TIME) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (!shows) problems.push(`${readable(address)} opens, but stays empty`);
  return { problems: [...problems, ...lost], data, name: (await tab.title().catch(() => '')).trim() };
}
