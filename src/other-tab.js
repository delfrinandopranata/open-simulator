/** What a second tab still shows after something was done in the first, for the step `assertOtherTab`. */
import { LOADING } from './failures.js';

const plain = (line) => line.replace(/\d+/g, '0').toLowerCase();
const without = (lines, others) => {
  const there = new Set(others);
  return [...new Set(lines)].filter((line) => !there.has(line) && !LOADING.test(line));
};

/** The lines that came and that went, as a tab shows them which is opened `after` and not `before`. */
export const changesOf = (before, after) => ({ came: without(after, before), went: without(before, after) });

/**
 * What the second tab, which shows `now`, has not noticed: the lines that it `lacks` and those that it `still` shows. `before` is what it
 * showed at first. A line that became another one there by itself, as a clock does, is none of them.
 */
export function unnoticed({ came, went }, before, now) {
  const own = new Set(without(now, before).map(plain));
  const shown = new Set(now);
  return { lacks: came.filter((line) => !shown.has(line) && !own.has(plain(line))), still: went.filter((line) => shown.has(line)) };
}
