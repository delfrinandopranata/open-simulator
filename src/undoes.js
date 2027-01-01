/** What an undo brought back, for the step `assertUndoes`. The texts of a page come one by one, in their order. */

const timesIn = (texts, text) => texts.filter((one) => one === text).length;
/** What changes by itself while the step runs. */
const isClock = (text) => /^\W*\d{1,2}:\d{2}|\b(just now|ago)\b|\bin \d+ (seconds?|minutes?)\b/i.test(text);

/** The texts that stood there `before` and not `now`, each one once. */
export function takenAway(before, now) {
  return [...new Set(before)].filter((text) => /[\p{L}\p{N}]/u.test(text) && !isClock(text) && timesIn(now, text) < timesIn(before, text));
}

/** Which of the texts that were `taken` are not as `before`: `missing`, there more often than before, or `moved` behind another one. */
export function judgeUndo({ before, now, taken }) {
  const missing = taken.filter((text) => timesIn(now, text) < timesIn(before, text));
  const twice = taken.filter((text) => timesIn(now, text) > timesIn(before, text));
  // Buttons stand in each row, so only what is there once has a place.
  const isMark = (text) => timesIn(before, text) === 1 && timesIn(now, text) === 1;
  const [old, late] = [before.filter(isMark), now.filter(isMark)];
  const moved = taken.filter(isMark).map((text) => ({ text, from: old[old.indexOf(text) - 1], to: late[late.indexOf(text) - 1] })).filter(({ from, to }) => from !== to);
  return { missing, twice, moved: moved.slice(0, 1) };
}
