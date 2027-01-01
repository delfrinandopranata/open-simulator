/** What is wrong with a list that comes in parts, for the step `assertPages`. */

const keyOf = ({ text, mark }) => JSON.stringify([text, mark]);
const same = (a, b) => a.length === b.length && a.every((entry, i) => keyOf(entry) === keyOf(b[i]));

/** The list that a tap changed: of all lists, the one that holds most of the words that are new, and of lists in each other the inner one. */
export function changedList(before, after) {
  const changes = after.flatMap(({ place, entries }) => {
    const old = before.find((list) => list.place === place)?.entries ?? [];
    const fresh = entries.flatMap((entry, i) => {
      if (!old[i]) return [entry.text.length];
      if (keyOf(old[i]) === keyOf(entry)) return [];
      // A box around a list that grows has the old words in it too.
      return [entry.text.startsWith(old[i].text) ? entry.text.length - old[i].text.length : entry.text.length];
    });
    return fresh.length ? [{ place, fresh: fresh.length, words: fresh.reduce((sum, words) => sum + words, 0) }] : [];
  });
  const most = Math.max(0, ...changes.map(({ words }) => words));
  const [best] = changes.filter(({ words }) => words >= most * 0.7).sort((a, b) => b.fresh - a.fresh || b.words - a.words);
  return best?.place;
}

/** The entries of each page on its own. A list that grows keeps the ones before. */
export function partsOf(looks) {
  return looks.map((entries, i) => {
    const old = looks[i - 1];
    return old?.length && entries.length > old.length && same(entries.slice(0, old.length), old) ? entries.slice(old.length) : entries;
  });
}

/** How many entries the page says that there are, or nothing if it does not say it in a way that fits what shows. */
export function promised({ numbers, entries }, last) {
  const isLeft = (total) => last.numbers.some((all) => all.includes(total));
  for (const all of numbers) {
    for (let i = 0; i < all.length; i++) {
      const [a, b, c] = [all[i], all[i + 1], all[i + 2]];
      // "1-10 of 47", and "47 of which 1-10", as in Japanese.
      const total = a === 1 && b === entries && c > b ? c : b === 1 && c === entries && a > c ? a : undefined;
      if (total && isLeft(total)) return total;
    }
    if (all.length === 2 && all[0] === entries && all[1] > entries && last.numbers.some(([shown, total]) => shown === all[1] && total === all[1])) return all[1];
  }
  return undefined;
}

/**
 * Judges the pages that were seen: `twice`, entries that stand on two of them with the numbers of these pages, `shown`, how many
 * different ones there are, and `total`, how many the page promises.
 */
export function judgePages(looks) {
  const parts = partsOf(looks.map(({ entries }) => entries));
  // What stands first or last on every page is pinned there, or is a line with a sum.
  const pinned = (from) => {
    const first = (part) => part.at(from);
    if (parts.length < 2 || !parts.every((part) => part.length > 1 && keyOf(first(part)) === keyOf(first(parts[0])))) return undefined;
    return keyOf(first(parts[0]));
  };
  const fixed = [pinned(0), pinned(-1)].filter(Boolean);
  const lists = parts.map((part) => part.filter((entry) => !fixed.includes(keyOf(entry))));
  // Where one page shows two alike, such as two coffees for the same price, words alone do not tell entries apart.
  const isVague = lists.some((part) => new Set(part.map(keyOf)).size < part.length);
  const seen = new Map();
  const twice = [];
  let shown = 0;
  for (const [i, part] of lists.entries()) {
    for (const entry of part) {
      const key = keyOf(entry);
      const first = seen.get(key);
      if (first !== undefined && first !== i + 1 && (entry.mark || !isVague)) twice.push({ text: entry.text, pages: [first, i + 1] });
      else shown += 1;
      if (first === undefined) seen.set(key, i + 1);
    }
  }
  return { twice, shown, total: promised({ numbers: looks[0].numbers, entries: looks[0].entries.length }, looks.at(-1)) };
}

export const isSamePage = same;

/** The list that lost most, and not a box around it, whose only entry that changed holds all of that list. */
export function narrowedList(before, after) {
  const wordsOf = (entries) => entries.flatMap(({ text }) => text.split(' '));
  const lost = before.map(({ place, entries }) => {
    const now = after.find((list) => list.place === place)?.entries ?? [];
    const left = new Map();
    for (const word of wordsOf(now)) left.set(word, (left.get(word) ?? 0) + 1);
    const words = wordsOf(entries).filter((word) => {
      const count = left.get(word) ?? 0;
      left.set(word, count - 1);
      return count <= 0;
    });
    const keys = new Set(now.map(keyOf));
    return { place, isShorter: entries.length > 2 && now.length > 0 && now.length < entries.length, gone: entries.filter((entry) => !keys.has(keyOf(entry))).length, words: words.join('').length };
  });
  // The cells of a row that left or moved up are no list of their own.
  const lists = lost.filter(({ place, words }) => words && !lost.some((outer) => outer.isShorter && place.startsWith(`${outer.place} `)));
  const most = Math.max(0, ...lists.map(({ words }) => words));
  return lists.filter(({ words }) => words >= most * 0.7).sort((a, b) => b.gone - a.gone || b.words - a.words)[0]?.place;
}

/** The entries of the same list later. A new part of the page above it, such as the filter that was chosen, moves it to another place. */
export function sameList(before, lists, place) {
  const keys = new Set(before.map(keyOf));
  const known = (entries) => entries.filter((entry) => keys.has(keyOf(entry))).length;
  const [best] = lists.filter(({ entries }) => known(entries)).sort((a, b) => known(b.entries) - known(a.entries));
  return (best ?? lists.find((list) => list.place === place))?.entries ?? [];
}

/**
 * Judges a list that a filter narrows to the entries that hold one of these `texts`: the `wrong` ones that show although they do not,
 * and the `missing` ones that fit and showed before. An entry can also be on the next page now, if the list is as long as before or counts more.
 */
export function judgeFilter({ before, after, numbers = [], earlier = [] }, texts) {
  const plain = (text) => text.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
  const wanted = texts.map(plain);
  // A yes or a colour is often a picture.
  const fits = ({ text, pictures = '' }) => wanted.some((part) => plain(`${text} ${pictures}`).includes(part));
  const keys = new Set(after.map(keyOf));
  // "2 results (201 total)" still counts what the filter leaves out.
  const everywhere = new Set(earlier.flat());
  const hasMore = after.length > 0 && (after.length >= before.length || numbers.some((all) => all.includes(after.length) && all.some((total) => total > after.length && !everywhere.has(total))));
  return { wrong: after.filter((entry) => !fits(entry)), missing: hasMore ? [] : before.filter((entry) => fits(entry) && !keys.has(keyOf(entry))), hasMore };
}
