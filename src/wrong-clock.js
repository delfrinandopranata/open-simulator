const UNITS = ['second', 'minute', 'hour', 'day', 'week', 'month'];
const DIGITS = /\p{Nd}+/gu;
const plain = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** How a page in this language says that something is still to come, such as "in 3 hours", as one pattern. */
export function aheadIn(language) {
  const ways = new Set();
  for (const code of new Set([language, 'en'])) {
    for (const style of ['long', 'short', 'narrow']) {
      let words;
      try {
        words = new Intl.RelativeTimeFormat(code, { style });
      } catch {
        continue; // no language that there is
      }
      // Some languages have other words for two, for a few and for many.
      for (const unit of UNITS) for (const count of [1, 2, 3, 5, 11]) ways.add(plain(words.format(count, unit)).replace(DIGITS, '\\p{Nd}+').replace(/\s+/g, '\\s+'));
    }
  }
  ways.add('in\\s+(?:(?:about|almost|over|less than)\\s+)?(?:an?|a few|\\d+)\\s+(?:second|minute|hour|day|week|month)s?');
  ways.add('\\d+\\s?(?:s|m|h|d|w|secs?|mins?|hrs?|(?:second|minute|hour|day|week|month)s?)\\s+from now');
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${[...ways].sort((a, b) => b.length - a.length).join('|')})(?![\\p{L}\\p{N}])`, 'giu');
}
/** A time below zero, as in "-3h ago" and "-2:59:10". */
const BELOW = /(?<=^|[\s(])[-\u2212]\p{Nd}+(?::\p{Nd}|\s?\p{L})/u;

const shapeOf = (text) => text.replace(DIGITS, '0');
const tally = (lines) => lines.reduce((all, line) => all.set(line, (all.get(line) ?? 0) + 1), new Map());

/** The lines that tell a time which cannot be: one that is still to come, or one below zero. `usual` holds the lines of each look with the right clock, where the same may stand for a reason. */
export function wrongTimes(lines, usual, language) {
  const ahead = aheadIn(language);
  const find = (some) =>
    some.flatMap((line) => {
      if (BELOW.test(line)) return [{ line, key: shapeOf(line) }];
      const rest = line.replace(ahead, '#');
      return rest === line ? [] : [{ line, key: shapeOf(rest) }];
    });
  const known = usual.map((some) => tally(find(some).map(({ key }) => key)));
  const seen = new Map();
  return find(lines)
    .filter(({ key }) => {
      seen.set(key, (seen.get(key) ?? 0) + 1);
      return known.every((one) => seen.get(key) > (one.get(key) ?? 0));
    })
    .map(({ line }) => line);
}

/** The texts that came each time with the right clock and are gone now, if they are so many that the page is another one. Times differ anyway, and a greeting may. */
export function lostTexts(lines, [first = [], ...others]) {
  const kept = [...new Set(first)].filter((line) => !/\p{Nd}/u.test(line) && others.every((some) => some.includes(line)));
  const lost = kept.filter((line) => !lines.includes(line));
  return lost.length >= 2 && lost.length > kept.length * 0.4 ? lost : [];
}

/** "3 hours" for its milliseconds. */
export function timeInWords(ms) {
  const [unit, size] = [['day', 86_400_000], ['hour', 3_600_000], ['minute', 60_000], ['second', 1000]].find(([, one]) => ms >= one && ms % one === 0) ?? ['second', 1000];
  const count = Math.round(ms / size);
  return `${count} ${unit}${count === 1 ? '' : 's'}`;
}
