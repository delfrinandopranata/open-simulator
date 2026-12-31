/** What a search on a page finds and misses, for the step `assertSearch`. All `lines` are what the page shows, one text for each line. */
import { plain } from './elements.js';

/** Something that no page has. */
export const NOWHERE = 'zqxjkv';

const withoutAccents = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').normalize();
const base = (text) => withoutAccents(plain(text)).replace(/[đðø]/g, (letter) => ({ đ: 'd', ð: 'd', ø: 'o' })[letter]);
const wordsOf = (text) => base(text).match(/\p{L}{2,}/gu) ?? [];

/** Other ways to write the same, as people do, each with what is said about it. */
export function waysToWrite(text) {
  const ways = [];
  const [lower, upper] = [text.toLowerCase(), text.toUpperCase()];
  if (lower !== text) ways.push({ typed: lower, how: 'in small letters' });
  else if (upper !== text) ways.push({ typed: upper, how: 'in capital letters' });
  ways.push({ typed: `${text} `, how: 'with a space after it, as phone keyboards add one' });
  const bare = withoutAccents(text);
  if (bare !== text) ways.push({ typed: bare, how: 'without the accents' });
  return ways;
}

/** Which of `lines` show more often now than `then`. A list of proposals can repeat what stands on the page behind it. */
export function moreOf(lines, now, then) {
  const times = (all, line) => all.filter((one) => one === line).length;
  return lines.filter((line) => times(now, line) > times(then, line));
}

/**
 * The lines that the search found: they hold the words, and do not show as often for something that no page has. A line that only repeats
 * what was typed, such as "3 results for tea", is none.
 */
export function foundLines(text, lines, nowhere) {
  const term = base(text);
  const echoes = nowhere.filter((line) => base(line).includes(NOWHERE)).map((line) => base(line).replaceAll(NOWHERE, ''));
  const isEcho = (line) => {
    const rest = base(line).replaceAll(term, '');
    const words = new Set(wordsOf(rest));
    return echoes.some((echo) => (words.size ? wordsOf(echo).some((word) => words.has(word)) : !wordsOf(echo).length));
  };
  return moreOf([...new Set(lines)].filter((line) => base(line).includes(term) && !isEcho(line)), lines, nowhere);
}

/**
 * Whether the page says something when nothing is found: a line that does not show when something is, and is not always there. It can be there
 * `before`, from the search of the last visit, or stay when the field is `empty` again, but not both.
 */
export const saysNothingFound = (nowhere, { before, empty, hits }) => nowhere.some((line) => !hits.includes(line) && !(before.includes(line) && empty.includes(line)));
