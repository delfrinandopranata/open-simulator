/** What a field says about a day that was chosen in its calendar, for the step `assertCalendar`. */
import { numbersIn } from './drivers/dates.js';

/** Whether a text names this day of a month, such as 15 in "Jan 15, 2027", "15.01.2027" or "2027-01-15". */
export const holdsDay = (text, day) => numbersIn(text).includes(day);

/** The day in a date without a time, as a form sends it. One with a time stands for a moment, which has another day elsewhere. */
export function dateIn(text) {
  const found = /^(\d{4})[-/.](\d\d?)[-/.](\d\d?)$/.exec(text.trim());
  return found ? { day: Number(found[3]) } : undefined;
}

/** The same date with another day, or nothing where the day's number stands there twice. */
export function withDay(text, day, other) {
  const all = [...text.matchAll(/\d+/g)].filter(([digits]) => Number(digits) === day);
  // The name of a weekday would be wrong then, and a time of several days has more than one date.
  const isPlain = (text.match(/\p{L}{2,}/gu) ?? []).length < 2 && (text.match(/\d{4}/g) ?? []).length < 2;
  if (all.length !== 1 || !isPlain) return undefined;
  const [{ index, 0: digits }] = all;
  return text.slice(0, index) + String(other).padStart(digits.length, '0') + text.slice(index + digits.length);
}
