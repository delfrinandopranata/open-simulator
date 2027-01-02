/** Whether a server does something twice that it allows once, when several requests for it come at the same moment, for the step `assertOnlyOnce`. */
import { idsIn } from './retries.js';
import { gist, hasTaken } from './server-checks.js';

/** How many requests go out at the same moment. */
export const AT_THE_SAME_TIME = 8;

const isAway = ({ status }) => status >= 300 && status < 400;
/** An answer without numbers and ids. A server without scripts says with the place where it leads, or with its page, what it did. */
const kindOf = (answer) => (isAway(answer) ? `${answer.status} ${gist(answer.location ?? '', [])}` : `${answer.status} ${gist(answer.text ?? '', [])}`);

/** The answer that the page gets: to one that was done, if it can be told which. */
export const bestOf = (answers, late) => answers.find((one) => hasTaken(one) && kindOf(one) !== kindOf(late)) ?? answers.find(hasTaken) ?? answers.find(({ error }) => !error);

/**
 * What came of them: `taken` is how many were done, and `verdict` is `once`, `twice`, `always` because it does one that comes later too,
 * `same` because each answer is the same and none names what was made, `refused` or `lost`. `late` is the answer to one more that came after them.
 */
export function judgeOnce(answers, late) {
  const came = answers.filter(({ error, status }) => !error && status !== 429 && status < 500);
  const broke = answers.filter(({ status }) => status >= 500).length;
  const result = (verdict, taken) => ({ verdict, taken, broke });
  if (!came.length || late.error) return result('lost', 0);
  const good = came.filter(hasTaken);
  if (!good.length) return result('refused', 0);
  // What is said to one that comes too late is a no, even with 200.
  const others = good.filter((answer) => kindOf(answer) !== kindOf(late));
  if (!hasTaken(late) || others.length) {
    const taken = hasTaken(late) ? others.length : good.length;
    return result(taken > 1 ? 'twice' : 'once', taken);
  }
  // Each was taken, also the late one. A server that knows the first again names the same thing each time.
  const ids = [...good, late].map(({ text, location }) => JSON.stringify([...idsIn({ body: text, location })]));
  if (ids.every((one) => one === '[]')) return result('same', good.length);
  return new Set(ids).size === 1 ? result('once', 1) : result('always', good.length + 1);
}
