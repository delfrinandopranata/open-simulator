/** Whether the values of a column are in order, for the step `assertSorts`. */
import { dayAs, monthsIn } from './same-day.js';

const EMPTY = /^([-–—]*|n\/a)$/i;
/** How much one of a unit is, within its own kind. */
const UNITS = {
  b: 1, kb: 1e3, mb: 1e6, gb: 1e9, tb: 1e12, kib: 1024, mib: 1024 ** 2, gib: 1024 ** 3,
  ms: 1e-3, s: 1, sec: 1, min: 60, h: 3600,
  mg: 1e-3, g: 1, kg: 1e3, t: 1e6,
  mm: 1e-3, cm: 1e-2, m: 1, km: 1e3,
};
/** Units that also stand for thousands, millions and billions, as in 1.2K. */
const COUNTS = { k: 1e3, m: 1e6, bn: 1e9 };
const AGO = { second: 1, minute: 60, hour: 3600, day: 86_400, week: 604_800, month: 2_629_800, year: 31_557_600 };

/** A number as it is written with this sign before the decimals. */
export function numberIn(text, point) {
  const found = text.match(/^([-−+(]?)\s?(\p{Sc}|[A-Z]{3}\s|Rp\.?|kr\.?)?\s?([-−]?)(\d[\d.,'’\s]*)\s?(%|\p{Sc}|[A-Z]{3}|\p{L}{1,3})?\)?$/u);
  if (!found) return undefined;
  const [, sign, , inner, digits, unit = ''] = found;
  const plain = digits.replace(/['’\s]/g, '');
  const thousands = point === '.' ? ',' : '.';
  const [whole, ...decimals] = plain.split(point);
  if (decimals.length > 1 || decimals.join('').includes(thousands)) return undefined;
  if (whole.includes(thousands) && !/^\d{1,3}([.,]\d{3})+$/.test(whole)) return undefined;
  const number = Number(`${whole.replaceAll(thousands, '')}.${decimals[0] ?? 0}`);
  return { number: /[-−(]/.test(sign + inner) ? -number : number, unit: unit.toLowerCase() };
}

function numbersIn(texts, point) {
  const read = texts.map((text) => numberIn(text, point));
  if (read.some((one) => !one)) return undefined;
  const units = new Set(read.map(({ unit }) => unit));
  if (units.size < 2) return { values: read.map(({ number }) => number) };
  const table = [UNITS, COUNTS].find((known) => [...units].every((unit) => unit in known || (!unit && known === COUNTS)));
  // Such as "1 day" and "2 days".
  return table ? { values: read.map(({ number, unit }) => number * (table[unit] ?? 1)), bare: read.map(({ number }) => number) } : { values: read.map(({ number }) => number) };
}

const agoIn = (text) => {
  const found = text.toLowerCase().match(/\b(an?|\d+) (second|minute|hour|day|week|month|year)s? ago$/);
  return found ? -(Number(found[1]) || 1) * AGO[found[2]] : undefined;
};

const timeIn = (text) => {
  const found = text.match(/(\d{1,2}):(\d\d)(?::(\d\d))?\s?([ap])?/i);
  if (!found) return 0;
  const [, hour, minute, second = 0, half] = found;
  return (((half ? Number(hour) % 12 : Number(hour)) + (/p/i.test(half ?? '') ? 12 : 0)) * 3600 + Number(minute) * 60 + Number(second)) * 1000;
};

/** The ways to read these texts, best first: what each stands for, and how two of them compare. */
function readings(texts, language) {
  const byNumber = (a, b) => a - b;
  const numbers = ['.', ','].map((point) => numbersIn(texts, point)).filter(Boolean);
  if (numbers.length) return numbers.map(({ values, bare }) => ({ kind: 'numbers', values, bare, compare: byNumber }));
  const ago = texts.map(agoIn);
  if (ago.every((one) => one !== undefined)) return [{ kind: 'dates', values: ago, compare: byNumber }];
  const months = monthsIn(new Set([language, 'en']));
  // Without its year, nobody can tell whether January comes before December.
  const days = texts.every((text) => /\d{4}|\d\D+\d+\D+\d/.test(text)) ? ['dmy', 'mdy'].map((way) => texts.map((text) => dayAs(text, months, way))).filter((all) => all.every((day) => day !== undefined)) : [];
  if (days.length) return days.map((all) => ({ kind: 'dates', values: all.map((day, i) => day + timeIn(texts[i])), compare: byNumber }));
  let locale = language;
  try {
    Intl.Collator.supportedLocalesOf(locale);
  } catch {
    locale = 'en'; // a page can name a language that does not exist
  }
  return [{}, { numeric: true }, { ignorePunctuation: true }, { numeric: true, ignorePunctuation: true }].map((options) => ({ kind: 'texts', values: texts, compare: new Intl.Collator(locale, { sensitivity: 'base', ...options }).compare }));
}

const isUp = (values, compare) => values.every((value, i) => !i || compare(values[i - 1], value) <= 0);
const isDown = (values, compare) => values.every((value, i) => !i || compare(values[i - 1], value) >= 0);
const byCode = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * How this column is sorted: `up`, `down`, or neither, and then which two stand the wrong way round and what it looks like.
 * Fewer than three different values say nothing.
 */
export function orderOf(column, language) {
  const isEmpty = ({ by }) => EMPTY.test(by);
  const full = column.filter((cell) => !isEmpty(cell));
  if (new Set(full.map(({ by }) => by)).size < 3) return { tooFew: true };
  const texts = full.map(({ by }) => by);
  const ways = readings(texts, language);
  const up = ways.some(({ values, compare }) => isUp(values, compare));
  const down = ways.some(({ values, compare }) => isDown(values, compare));
  if (up || down) {
    const start = column.findIndex((cell) => !isEmpty(cell));
    const isSplit = column.slice(start, start + full.length).some(isEmpty);
    return isSplit ? { kind: 'texts', why: 'empty' } : { up, down };
  }
  const [{ kind, values, bare, compare }] = ways;
  const plain = new Intl.Collator('en', { sensitivity: 'base' }).compare;
  /** What the table compared by mistake: the list, and how. */
  const mistakes = [bare && ['units', bare, compare], kind !== 'texts' && ['text', texts, byCode], kind !== 'texts' && ['text', texts, plain], kind === 'texts' && ['capitals', texts, byCode]].filter(Boolean);
  const [why, ...by] = mistakes.find(([, list, how]) => isUp(list, how) || isDown(list, how)) ?? ['none'];
  const rises = values.filter((value, i) => i && compare(values[i - 1], value) < 0).length;
  const falls = values.filter((value, i) => i && compare(values[i - 1], value) > 0).length;
  const isRising = by.length ? isUp(...by) : rises >= falls;
  const at = values.findIndex((value, i) => i && (isRising ? compare(values[i - 1], value) > 0 : compare(values[i - 1], value) < 0));
  return { kind, why, pair: [full[at - 1].shown, full[at].shown] };
}
