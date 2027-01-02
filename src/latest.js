/** Whether a page shows the answer that came last instead of the one to what people did last, for the step `assertLatestWins`. */
import { holdBack } from './drivers/hold-back.js';
import { isData, readLines } from './failures.js';

/** How long a page may take for the data that it asks for as it opens, which belongs to no step, in milliseconds. */
const OPEN_TIME = 5_000;
/** How long the first step has to ask the server for something, and the later ones. */
const ASKS_WITHIN = 3_000;
/** How long nothing may change until the page counts as at rest, and how long that may take. */
const REST = 700;
const REST_TIME = 10_000;
/** How long an answer that comes late may take. */
const LATE_TIME = 15_000;
const LOOKS = 100;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** Clocks and counters change by themselves. */
const plain = (line) => line.replace(/\d+/g, '0');

/**
 * Do the `first` step and hold back what it asks for, do the `later` ones, and let the answers to the first arrive after
 * theirs. Resolves to what was held back, and to the lines that the late answer brought and took away.
 */
export async function answerLate(page, first, later) {
  const held = new Set();
  const asked = []; // by the later steps
  const open = new Set();
  let stage = 'first';
  let release;
  let last = Date.now();
  const gate = new Promise((resolve) => { release = resolve; });
  const handler = async (route) => {
    const request = route.request();
    if (stage === 'first' && isData(request)) {
      held.add(request);
      await gate;
    }
    // A page can give up a request that waits.
    await route.fallback().catch(() => {});
  };
  const onRequest = (request) => {
    if (!isData(request)) return;
    last = Date.now();
    open.add(request);
    if (stage !== 'first') asked.push({ request, stage });
  };
  const onEnd = (request) => {
    if (open.delete(request)) last = Date.now();
  };
  const look = async () => (await page.evaluate(readLines).catch(() => ({ lines: [] }))).lines;
  /** The lines once nothing changes any more and `isOpen` waits for no answer. */
  const rest = async (time, isOpen) => {
    const until = Date.now() + time;
    let lines = await look();
    while (Date.now() < until) {
      await sleep(LOOKS);
      const now = await look();
      if (now.map(plain).join('\n') !== lines.map(plain).join('\n')) last = Date.now();
      lines = now;
      if (!isOpen() && Date.now() - last > REST) break;
    }
    return lines;
  };
  const start = page.url().split(/[?#]/)[0];
  page.on('request', onRequest);
  page.on('requestfinished', onEnd);
  page.on('requestfailed', onEnd);
  try {
    await page.waitForLoadState('networkidle', { timeout: OPEN_TIME }).catch(() => {}); // a page can ask without end
    await holdBack(page, handler);
    await first();
    for (const until = Date.now() + ASKS_WITHIN; !held.size && Date.now() < until; ) await sleep(50);
    if (!held.size) return { held: [] };
    stage = 'later';
    await later();
    for (const until = Date.now() + ASKS_WITHIN; !asked.length && Date.now() < until; ) await sleep(50);
    const before = await rest(REST_TIME, () => [...open].some((request) => !held.has(request)));
    const names = [...held].map((request) => `${request.method()} ${request.url()}`);
    const waiting = [...held].filter((request) => open.has(request));
    if (page.url().split(/[?#]/)[0] !== start) return { held: names, hasLeft: true };
    if (!waiting.length) return { held: names, isCancelled: true };
    // What still ticks says nothing.
    await sleep(1_100);
    const again = await look();
    const ticks = new Set([...before.filter((line) => !again.includes(line)), ...again.filter((line) => !before.includes(line))].map(plain));
    stage = 'late';
    last = Date.now();
    release();
    const after = await rest(LATE_TIME, () => open.size > 0);
    // It asks for the next only once it has the first.
    if (!asked.some((one) => one.stage === 'later') && asked.some((one) => one.stage === 'late')) return { held: names, isOneByOne: true };
    const fresh = (lines, others) => lines.filter((line) => !others.includes(line) && !ticks.has(plain(line)));
    return { held: names, came: fresh(after, again), went: fresh(again, after) };
  } finally {
    stage = 'over';
    release();
    page.off('request', onRequest);
    page.off('requestfinished', onEnd);
    page.off('requestfailed', onEnd);
    await page.unroute('**/*', handler).catch(() => {}); // the page can be closed
  }
}
