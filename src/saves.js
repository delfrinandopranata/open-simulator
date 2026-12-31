/** What a form loses when it saves, for the step `assertSaves`. */

/** The same words, although a server may trim them, write them in another case or put 2.50 as 2.5. */
export function isKept(before, after) {
  const plain = (text) => text.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
  const [one, other] = [before, after].map(plain);
  if (one === other) return true;
  if (one !== '' && other !== '' && Number.isFinite(Number(one)) && Number(one) === Number(other)) return true;
  // Phone numbers and card numbers come back in groups.
  const tight = (text) => text.replace(/[\s()-]/g, '');
  return /^[+\d\s()-]+$/.test(one) && tight(one) !== '' && tight(one) === tight(other);
}

/** Too short to be found by chance in the text of a page. */
const LEAST_LETTERS = 3;

/**
 * Compares the fields of a form with the page after it was opened again. Resolves to `lost`, each with what stands there `now`,
 * or nothing if the field is gone and no text shows the value, how many are `kept`, and the `unknown` ones that are nowhere to be seen but could show in another way.
 */
export function judgeSaved(before, { fields, text }) {
  const found = { lost: [], unknown: [], kept: 0, hasForm: false };
  const words = (value) => value.replace(/\s+/g, ' ').trim().toLowerCase();
  const page = words(text);
  // Where the field itself holds something else, the same words elsewhere mean nothing.
  const all = before.map((field) => {
    const alike = fields.filter(({ kind }) => kind === field.kind);
    const same = alike.find(({ label, nth }) => label === field.label && nth === field.nth) ?? (field.name && alike.find(({ name }) => name === field.name)) ?? undefined;
    const isLong = field.kind !== 'box' && words(field.value).length >= LEAST_LETTERS;
    return { field, same: same || undefined, isLong, shows: isLong && !(same && same.value.trim()) && page.includes(words(field.value)) };
  });
  found.hasForm = all.some(({ same }) => same);
  // A form for something new is empty when it comes again. What it made shows somewhere else.
  const isNew = all.some(({ shows }) => shows) && all.every(({ field, same }) => !same || field.kind !== 'text' || same.value.trim() === '');
  for (const { field, same, isLong, shows } of all) {
    if (shows || (same && isKept(field.value, same.value))) found.kept++;
    else if (same && (isLong || !isNew)) found.lost.push({ ...field, now: same.value });
    // A choice can show as a picture or in other words.
    else if (!isLong || field.kind === 'choice') found.unknown.push(field);
    else found.lost.push(field);
  }
  return found;
}

/** The same field in another look at the page. */
export const fieldLike = (field, fields) => {
  const alike = fields.filter(({ kind }) => kind === field.kind);
  return alike.find(({ label, nth }) => label === field.label && nth === field.nth) ?? (field.name ? alike.find(({ name }) => name === field.name) : undefined);
};

/** What another person could write there, or nothing if there is no room. */
function otherText({ takes, value, most, max }) {
  if (takes === 'number') {
    const number = Number(value);
    return String(max !== '' && number + 1 > Number(max) ? number - 1 : number + 1);
  }
  // A name to sign in with or a part of an address takes no spaces.
  const text = value.trim() ? `${value.trimEnd()}${/\s/.test(value.trim()) ? ' ' : ''}2` : 'Two';
  return most && text.length > most ? undefined : text;
}

/**
 * The field that another person changes, and the `text` they write: the one that is `wanted`, or one that this person left as it was.
 * Long texts come first, because servers check them least, and fields that hold something before empty ones.
 */
export function pickOther(theirs, mine, wanted) {
  if (wanted) {
    const field = theirs.find(({ label, name, kind, isOff }) => kind === 'text' && !isOff && [label, name].includes(wanted.name));
    return field && { field, text: wanted.value };
  }
  const rank = ({ takes, value }) => ['lines', 'words', 'number'].indexOf(takes) + (value.trim() ? 0 : 3);
  return theirs
    .filter((field) => {
      const same = fieldLike(field, mine);
      return field.takes && !field.isOff && same && isKept(field.value, same.value);
    })
    .sort((a, b) => rank(a) - rank(b))
    .map((field) => ({ field, text: otherText(field) }))
    .find(({ text }) => text !== undefined);
}
