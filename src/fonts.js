import { groupBy } from './groups.js';

/** How wide an icon is at most, in the size of its letters. A word of three letters is wider. */
const ICON_WIDTH = 1.35;
const isWord = (text) => /^[a-z][a-z0-9_]{2,}$/i.test(text);
/** Less than this part of the texts is a page that waits for its fonts. */
const ENOUGH = 0.5;

const byFont = (all) => [...groupBy(all, ({ family }) => family)];
const unique = (all) => [...new Set(all)];

/**
 * What goes wrong where fonts come late or never, from the texts as usual, while the fonts are on their way, and without them.
 * Each as `{ kind, family, texts }`: `late` texts that do not show meanwhile, `words` in the place of icons, and buttons that are an empty `box`. `all` is about the whole page.
 */
export function judgeFonts(usual, late, without) {
  const problems = [];
  const texts = (all) => all.filter(({ isIcon }) => !isIcon).length;
  const isIconWord = new Set(usual.filter(({ text, ems, status }) => text && status === 'loaded' && isWord(text) && ems <= ICON_WIDTH).map(({ family, text }) => `${family} ${text}`));
  const waiting = late.filter(({ isIcon, family, text, waits, status }) => !isIcon && waits && status !== 'loaded' && !isIconWord.has(`${family} ${text}`));
  const isEmpty = (now) => texts(usual) > 0 && texts(now) < texts(usual) * ENOUGH;
  if (isEmpty(late)) problems.push({ kind: 'all', when: 'late', count: texts(late), of: texts(usual) });
  for (const [family, all] of byFont(waiting)) problems.push({ kind: 'late', family, texts: unique(all.map(({ text }) => text)) });
  if (isEmpty(without)) problems.push({ kind: 'all', when: 'never', count: texts(without), of: texts(usual) });
  const failed = without.filter(({ status }) => status === 'error');
  for (const [family, all] of byFont(failed.filter(({ family, text, ems }) => text && ems > ICON_WIDTH && isIconWord.has(`${family} ${text}`)))) problems.push({ kind: 'words', family, texts: unique(all.map(({ text }) => text)) });
  for (const [family, all] of byFont(failed.filter(({ owner }) => owner))) problems.push({ kind: 'box', family, texts: unique(all.map(({ owner }) => owner)) });
  return problems;
}
