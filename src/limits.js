/** What is wrong with the longest text that a field takes and with the counter beside it, for the step `assertLimits`. */

const numbersIn = (text) => [...text.matchAll(/(?<![\p{L}\d])[-−]?\d+(?:[.,\u00a0\u202f’' ]\d{3})*(?!\d)/gu)].map(([number]) => Number(number.replace('−', '-').replace(/[^\d-]/g, '')));

/** How far a counter can be off after the first few letters and still be taken for one, so that one that lags a letter behind is found. */
const NEAR = 2;

/** The counter of a field: the text beside it in which a number went up or down with the letters that were typed. `before` and `after` are the texts at the field when it held nothing and when it held `length` letters. */
export function counterOf({ before, after, length, room }) {
  for (const [place, { text }] of after.entries()) {
    const now = numbersIn(text);
    // A page can add a text of its own above the counter.
    const then = [before[place], ...before].filter(Boolean).map((one) => numbersIn(one.text)).find((list) => list.length === now.length && list.filter((number, n) => number !== now[n]).length === 1);
    const n = then?.findIndex((number, k) => number !== now[k]) ?? -1;
    if (n < 0) continue;
    const moved = now[n] - then[n];
    if (Math.abs(Math.abs(moved) - length) > NEAR) continue;
    const isDown = moved < 0;
    const limit = isDown ? then[n] : (now.find((number, k) => k > n && number > length) ?? room);
    return { place, n, isDown, limit };
  }
  return undefined;
}

/** What the counter says now, or undefined if it says something else than a number now. */
export const counted = ({ place, n }, texts) => numbersIn(texts[place]?.text ?? '')[n];

/** Whether the counter fits to this text. Some leave out the spaces at the ends, and some say how many letters are too many. */
function fits({ isDown, limit }, says, value) {
  return [value, value.trim()].some(({ length }) => says === (isDown ? limit - length : length) || (length > limit && Math.abs(says) === length - limit));
}

/** What is wrong once a few letters were typed. */
export function judgeCounter({ counter, says, value }) {
  if (fits(counter, says, value)) return undefined;
  return `the counter says ${says}${counter.isDown ? ' left' : ''} once ${value.length} letters were typed, and not ${counter.isDown ? counter.limit - value.length : value.length}. Count in "input", since the field does not hold the letter yet in "keydown"`;
}

/** What is wrong once a text was pasted that is longer than the field takes. `says` is undefined without a counter, and `isSaid` tells whether the page says anything about it. */
export function judgeOver({ counter, says, limit, pasted, value, isSaid }) {
  const kept = value.trim().length;
  const isCut = kept < pasted.length;
  if (isCut && !counter && !isSaid) {
    return kept
      ? `of a text with ${pasted.length} letters that somebody pastes, only ${value.length} stay, and the page does not say so. Show a counter, or keep the whole text and say that it is too long`
      : `a text with ${pasted.length} letters that somebody pastes is refused, and the page does not say why. It takes ${limit} letters`;
  }
  if (!counter || says === undefined || fits(counter, says, value)) return undefined;
  if (!isCut && says === (counter.isDown ? 0 : limit)) return isSaid ? undefined : `it takes ${value.length - limit} letters more than it may hold, and the counter stays at ${says}. Say how many are too many`;
  return `the counter says ${says}${counter.isDown ? ' left' : ''} once a text was pasted, and the field holds ${value.length} letters. Count in "input", which comes for each way to change a text`;
}

/** A text of emojis that is longer than the field takes. Cut off after `limit` of the units in which scripts count, it ends in half of one. */
export const emojisFor = (limit) => `${limit % 2 ? '' : 'a'}${'🍵'.repeat(Math.ceil(limit / 2) + 3)}`;

/** What is wrong once such a text was pasted. */
export function judgeEmojis({ counter, says, limit, value, isWhole }) {
  if (!isWhole) return 'a text that is too long is cut in the middle of an emoji, so it ends in a broken sign. Cut it with Intl.Segmenter or Array.from';
  if (!counter || says === undefined || !/🍵/u.test(value) || value.length < limit - 1 || value.length > limit) return undefined;
  const left = counter.isDown ? says : limit - says;
  return left > 1 ? `the counter counts an emoji as one letter and the field as two, so with emojis it takes nothing more while the counter still has ${left} left. Count both in the same way` : undefined;
}
