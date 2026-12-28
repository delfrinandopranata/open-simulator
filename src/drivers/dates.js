/** Dates and times as flows write them, and as phones show them. */

/** The numbers in a text, also those written in Arabic or Hindi. */
export function numbersIn(text) {
  // The ten digits of a script follow each other, and its zero is the one without a digit before it.
  const digit = (letter) => {
    let value = 0;
    while (value < 9 && /\p{Nd}/u.test(String.fromCodePoint(letter.codePointAt(0) - value - 1))) value++;
    return value;
  };
  return (String(text ?? '').match(/\p{Nd}+/gu) ?? []).map((digits) => Number([...digits].map(digit).join('')));
}

/** How many days a month has, counted from 1. */
export const daysIn = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();

/** The date and the time in a text like 2026-12-25, 14:30 or 2026-12-25 14:30. */
export function whenOf(text) {
  const [, date, time] = /^(\d{4}-\d\d-\d\d)?(?:(?:^|T| +)((?:[01]?\d|2[0-3]):[0-5]\d))?$/.exec(text.trim()) ?? [];
  if (!date && !time) throw new Error('this field takes a date like 2026-12-25, a time like 14:30, or both: 2026-12-25 14:30');
  if (date && new Date(`${date}T00:00Z`).toJSON()?.slice(0, 10) !== date) throw new Error(`there is no day ${date}`);
  return { date, time };
}
