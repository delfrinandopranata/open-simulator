/** Dates that show a day too early in some places, for the step `assertSameDay`. */

/**
 * Three neighbours that keep their time all year: an hour behind Greenwich, Greenwich itself, and an hour ahead.
 * A moment lies on another day there only if it is within an hour of midnight, but a date without a time always does.
 */
export const ZONES = ['Atlantic/Cape_Verde', 'UTC', 'Africa/Lagos'];
const QUIET_TIME = 500;
const LOAD_TIME = 10_000;

/** Runs in the page: its texts, the dates in its fields, its language, and the day that it is there. */
export const textsOf = () => {
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const texts = [];
  for (const el of within(document.body ?? document)) {
    if (el.matches('script, style, noscript, template') || !el.checkVisibility({ visibilityProperty: true })) continue;
    if (el.matches('input[type=date], input[type=datetime-local], input[type=text], input:not([type])')) texts.push(words(el.value));
    const own = words([...el.childNodes].filter((node) => node.nodeType === 3).map((node) => node.data).join(''));
    if (!own) continue;
    // A day can stand in a box of its own, with its month below it.
    const around = /^\d{1,2}\.?$/.test(own) ? words(el.parentElement?.innerText) : '';
    texts.push(around && around.length < 60 ? around : own);
  }
  const now = new Date();
  return { texts: texts.filter((text) => /\d/.test(text)), language: document.documentElement.lang || navigator.language, today: Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) };
};

/**
 * Open the page in this new tab and return what it says once nothing changes any more. An app can show its name for a while
 * and ask for nothing meanwhile, so one that says less than half of the `usual` number of texts gets all the time there is.
 */
export async function readIn(tab, address, usual) {
  const open = new Set();
  tab.on('request', (request) => open.add(request));
  for (const end of ['requestfinished', 'requestfailed']) tab.on(end, (request) => open.delete(request));
  await tab.goto(address, { waitUntil: 'load', timeout: 30_000 });
  const until = Date.now() + LOAD_TIME;
  let last;
  let since = 0;
  for (;;) {
    const seen = await tab.evaluate(textsOf).catch(() => undefined); // it can lead to another page
    const now = JSON.stringify(seen);
    if (now !== last || open.size) [last, since] = [now, Date.now()];
    const isWhole = seen && seen.texts.length >= usual / 2;
    if (seen && ((isWhole && Date.now() - since >= QUIET_TIME) || Date.now() > until)) return seen;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

const DAY = 86_400_000;
const plain = (text) => text.toLowerCase().replace(/\.$/, '');

/** The names of the months in these languages, each with its number from 0. */
export function monthsIn(languages) {
  const months = new Map();
  for (const language of languages) for (const style of ['long', 'short']) for (const day of [undefined, 'numeric']) for (let i = 0; i < 12; i++) {
    let name;
    try {
      // Some languages write a month in another way beside a day.
      name = new Intl.DateTimeFormat(language, { month: style, day, timeZone: 'UTC' }).formatToParts(Date.UTC(2024, i, 1)).find(({ type }) => type === 'month').value;
    } catch {
      continue; // a page can name a language that does not exist
    }
    if (/\p{L}{3}/u.test(name)) months.set(plain(name), i);
  }
  return months;
}

/** The day that a text names, or nothing. 03/04/2026 is in April if the day comes first, `dmy`, and in March if the month does, `mdy`. */
export function dayAs(text, months, way) {
  const day = (year, month, date) => {
    const time = Date.UTC(year < 100 ? 2000 + year : year, month, date);
    return new Date(time).getUTCDate() === date && month < 12 ? time : undefined;
  };
  const numbers = text.match(/(?<!\d)(\d{1,4})\s?[./\-年]\s?(\d{1,2})\s?[./\-月]\s?(\d{1,4})(?!\d)/);
  if (numbers) {
    const [a, b, c] = numbers.slice(1).map(Number);
    if (a > 31) return day(a, b - 1, c);
    return way === 'dmy' ? day(c, b - 1, a) : day(c, a - 1, b);
  }
  const month = (text.match(/\p{L}+/gu) ?? []).map((word) => months.get(plain(word))).find((found) => found !== undefined);
  const date = text.match(/(?<!\d)(\d{1,2})(?!\d)/);
  if (month === undefined || !date) return undefined;
  return day(Number(text.match(/(?<!\d)\d{4}(?!\d)/)?.[0] ?? 2024), month, Number(date[1]));
}

/** All days that a text can mean. */
const daysIn = (text, months) => ['dmy', 'mdy'].map((way) => dayAs(text, months, way)).filter((day) => day !== undefined);

/** Those of `first` that are not in `second`, where each counts as often as it is there. */
const without = (first, second) => {
  const rest = [...second];
  return first.filter((text) => {
    const at = rest.indexOf(text);
    if (at >= 0) rest.splice(at, 1);
    return at < 0;
  });
};

/** The dates that show a day earlier behind or ahead of Greenwich: what stands there, and what stands in Greenwich. */
export function shiftedDays([behind, greenwich, ahead]) {
  const months = monthsIn(new Set([greenwich.language, 'en']));
  const shape = (text) => text.replace(/\p{L}+/gu, (word) => (months.has(plain(word)) ? '@' : word)).replace(/\d+/g, '#');
  const hasTime = (text) => /\d:\d\d|\d\s?[ap]\.?m\b/i.test(text);
  const compare = (there, place) => {
    const left = without(greenwich.texts, there.texts);
    return without(there.texts, greenwich.texts).flatMap((text) => {
      if (hasTime(text)) return [];
      const days = daysIn(text, months);
      const isBefore = (one, other) => one + DAY === other || (new Date(one).getUTCMonth() === 11 && new Date(one).getUTCDate() === 31 && new Date(other).getUTCMonth() === 0 && new Date(other).getUTCDate() === 1 && !/\d{4}/.test(text));
      const at = left.findIndex((other) => (shape(other) === shape(text) || isWeekday(other, text)) && daysIn(other, months).some((day) => day !== greenwich.today && days.some((one) => isBefore(one, day))));
      return at < 0 ? [] : [{ place, shows: text, instead: left.splice(at, 1)[0] }];
    });
  };
  // With its weekday, more than the month changes.
  const isWeekday = (one, other) => one.replace(/\p{L}+/gu, '@').replace(/\d+/g, '#') === other.replace(/\p{L}+/gu, '@').replace(/\d+/g, '#');
  return [...compare(behind, 'behind'), ...compare(ahead, 'ahead')];
}
