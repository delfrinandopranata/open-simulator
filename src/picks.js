/** What a choice left behind, for the step `assertPicks`. */

const plain = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** The suggestion that is meant: the one with this text, or the first that has what was typed in it. */
export function pickOf(options, { typed, option }) {
  if (option === undefined) return options.find(({ text }) => plain(text).includes(plain(typed)) && plain(text) !== plain(typed)) ?? options.find(({ text }) => plain(text).includes(plain(typed)));
  return options.find(({ text }) => plain(text) === plain(option)) ?? options.find(({ text }) => plain(text).includes(plain(option)));
}

/** Whether the page took this suggestion: the field or a text beside it says so. Many write only its name into the field, and not what stands below the name. */
export function isPicked({ value, values }, { pick, typed }) {
  const wanted = plain(pick);
  const fits = (text) => {
    const now = plain(text);
    return now.length > 1 && (now !== plain(typed) || wanted === plain(typed)) && (now.includes(wanted) || wanted.includes(now));
  };
  return fits(value) || values.some(fits);
}
