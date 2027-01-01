const plain = (text) => text.normalize('NFKC').toLowerCase();
const wordsOf = (text) => plain(text).match(/[\p{L}\p{M}\p{N}'’]+/gu) ?? [];
const close = (text) => wordsOf(text).join('');

/** Whether somebody who says the words that show reaches a control with this name. Signs, numbers and single letters say too little to judge by. */
export function isReached(shown, name) {
  const seen = wordsOf(shown).filter((word) => !/\p{N}/u.test(word));
  if (seen.join('').length < 2) return true;
  if (close(name).includes(close(shown))) return true;
  const called = wordsOf(name);
  // Something can stand in between, as in "Cart, 3 items", and a short form for its word, as "Mon" for "Monday".
  let at = 0;
  if (seen.every((word) => (at = called.findIndex((one, i) => i >= at && one.startsWith(word)) + 1) > 0)) return true;
  // A card is mostly called like its title, and "Email (required)" like its first word.
  const all = wordsOf(shown).join(' ');
  const own = called.join(' ');
  return own.length > 1 && (all === own || all.startsWith(`${own} `) || (seen.length > 3 && ` ${all} `.includes(` ${own} `)));
}

/** One line for each control that cannot be called by what shows, those with the same words together. */
export function unreached(controls) {
  const lines = new Map();
  for (const { shown, name, at } of controls) {
    if (isReached(shown, name)) continue;
    const key = JSON.stringify([shown, name]);
    if (lines.has(key)) lines.get(key).times++;
    else lines.set(key, { shown, name, at, times: 1 });
  }
  return [...lines.values()];
}
