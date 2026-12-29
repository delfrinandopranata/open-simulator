/** Choosing from a list in an app: a tap opens it, over the screen or as a screen of its own, and a tap on the option closes it. */
import { aimAt, edgeOf, plain, seen } from './elements.js';
import { sleep } from './exec.js';

const placeOf = (e) => `${e.role} ${e.text} ${Math.round(e.x)} ${Math.round(e.y)}`;
const MOST_SWIPES = 40;
/** How many looks in a row have to show the same before a list counts as at its end. */
const LOOKS_AT_END = 2;

/**
 * Tap `option` in the list that a tap on `list` just opened. `before` is what the screen showed until then, because the
 * same words can stand there too: as the choice so far, for example. Returns what is left to do: a list can stay open.
 */
export async function chooseOnPhone(driver, option, { list, before, timeout, signal }) {
  const known = new Set(before.map(placeOf));
  const look = async () => {
    const elements = await driver.elements();
    // A list can lie over the screen or take its place.
    const isOver = elements.some((e) => placeOf(e) === placeOf(list));
    const shown = elements.filter((e) => e.text && !e.coveredBy && e.width > 0 && e.height > 0 && !(isOver && known.has(placeOf(e))));
    const same = shown.filter((e) => seen(e.text) === seen(option));
    // The button of an option comes before the words in it.
    const wanted = (same.length ? same : shown.filter((e) => plain(e.text) === plain(option))).sort((a, b) => b.width * b.height - a.width * a.height)[0];
    const edge = wanted && edgeOf(wanted, shown);
    return { shown, edge, wanted, found: edge ? undefined : wanted, places: JSON.stringify(shown.map(placeOf)) };
  };
  const waitForRest = async () => {
    const until = Date.now() + timeout;
    for (let last = await look(); ; ) {
      await sleep(200, signal);
      const now = await look();
      if (now.shown.length && now.places === last.places) return now;
      if (Date.now() >= until) {
        if (now.shown.length) return now;
        throw new Error('the tap opened no list');
      }
      last = now;
    }
  };
  let now = await waitForRest();
  const names = new Set();
  const note = () => now.shown.forEach((e) => /^(Image|Slider)$/.test(e.role) || names.add(seen(e.text)));
  note();
  // A list opens where the choice so far is, so the option can lie further up too.
  for (const direction of now.edge === 'top' ? ['down', 'up'] : ['up', 'down']) {
    for (let swipes = 0, still = 0; !now.found && swipes < MOST_SWIPES && still < LOOKS_AT_END; swipes++) {
      const [left, top] = [Math.min(...now.shown.map((e) => e.x)), Math.min(...now.shown.map((e) => e.y))];
      const [right, bottom] = [Math.max(...now.shown.map((e) => e.x + e.width)), Math.max(...now.shown.map((e) => e.y + e.height))];
      const { places } = now;
      await driver.swipe(direction, { x: left, y: top, width: right - left, height: bottom - top, inside: true });
      now = await waitForRest();
      note();
      still = now.places === places ? still + 1 : 0;
    }
  }
  now.found ??= now.wanted;
  if (!now.found) throw new Error(`the list has no option "${option}". It has: ${[...names].slice(0, 30).join(', ')}`);
  let { x, y } = aimAt(now.found);
  // The last rows can lie where the phone keeps touches to itself.
  if (await driver.approach?.(x, y)) ({ x, y } = aimAt((await waitForRest()).found ?? now.found));
  await driver.tap(x, y);
  // Until it has closed, the next step could take the list for its own.
  const chosen = placeOf(now.found);
  for (const until = Date.now() + 3_000; Date.now() < until; await sleep(200, signal)) {
    if (!(await driver.elements()).some((e) => placeOf(e) === chosen)) return {};
  }
  return { text: `the list with "${seen(now.found.text)}" is still open` };
}
