/** What people get who load a page again, or keep it open until tomorrow, for the step `assertReloads`. */

/** How long the page has to show the same again, and how long it has to stay so: some apps send people away only after a moment. In milliseconds. */
const AGAIN_TIME = 10_000;
const STAY_TIME = 700;
const MAX_SHOWN = 80;

/** Runs in the page: what tells it from other pages. */
export function readView() {
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const isSeen = (el) => el.checkVisibility?.({ visibilityProperty: true }) ?? el.getClientRects().length > 0;
  return {
    address: location.href,
    headings: [...document.querySelectorAll('h1, [role=heading][aria-level="1"]')].filter(isSeen).map((el) => words(el.innerText)).filter(Boolean),
    text: words(document.body?.innerText),
  };
}

/** Runs in a new tab before its page does: what the browser keeps of a tab that is loaded again. */
export function giveBack({ address, origin, entries, state }) {
  if (location.origin !== origin) return;
  if (!sessionStorage.length) for (const [name, value] of entries) sessionStorage.setItem(name, value);
  if (top === self && location.href === address && state !== null && history.state === null) history.replaceState(state, '');
}

/** The place without its query, which apps tidy up, and without what counts for nothing. */
const placeOf = (address) => {
  const { origin, pathname, hash } = new URL(address);
  return `${origin}${pathname.replace(/\/+$/, '')}${hash.replace(/^#\/?$/, '')}`;
};
/** Clocks, prices and counters change by themselves. */
const wordsOf = (text) => new Set(text.toLowerCase().match(/[\p{L}\p{M}]{2,}/gu) ?? []);
const plain = (text) => text.replace(/\d+/g, '0');
const cut = (text) => (text.length > MAX_SHOWN ? `${text.slice(0, MAX_SHOWN)}...` : text);

/** What is different, a line for each. */
export function viewDiffers(before, after, readable = (address) => address) {
  const lines = [];
  if (placeOf(before.address) !== placeOf(after.address)) lines.push(`it leads to ${readable(after.address)} instead`);
  if (!after.text && before.text) return [...lines, 'it stays empty'];
  const shown = after.headings.map(plain);
  const isGone = before.headings.length > 0 && !before.headings.some((heading) => shown.includes(plain(heading)));
  if (isGone) lines.push(`the heading "${cut(before.headings[0])}" is gone${after.headings.length ? `, and it shows "${cut(after.headings[0])}"` : ''}`);
  const words = [...wordsOf(before.text)];
  const now = wordsOf(after.text);
  const kept = words.filter((word) => now.has(word)).length;
  if (kept < words.length / 2) lines.push(`${kept} of its ${words.length} words are left. It shows "${cut(after.text)}"`);
  return lines;
}

/** Open the address in this new tab, and tell what is not as it was. */
export async function openAgain(tab, before, readable) {
  const answer = await tab.goto(before.address, { waitUntil: 'load', timeout: 30_000 });
  const status = answer?.status() ?? 200;
  if (status >= 400) return [`the server answers ${status}. An app that changes the address by itself needs a server that sends its first page for every address`];
  const until = Date.now() + AGAIN_TIME;
  let since;
  let problems = [];
  for (;;) {
    const now = await tab.evaluate(readView).catch(() => undefined); // it can go on to another page
    problems = now ? viewDiffers(before, now, readable) : problems;
    since = now && !problems.length ? (since ?? Date.now()) : undefined;
    if (since && Date.now() - since > STAY_TIME) return [];
    if (Date.now() > until) return problems;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}
