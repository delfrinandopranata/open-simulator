/** What the browser fills into a form by itself, and what is wrong with a form afterwards, for the step `assertAutofills`. */

/** What a browser keeps of one person, by the names that `autocomplete` has for it. */
export const PERSON = {
  name: 'Ada Lovelace', 'given-name': 'Ada', 'family-name': 'Lovelace', email: 'ada@example.com', username: 'ada@example.com', tel: '+12025550123', 'tel-national': '2025550123',
  organization: 'Tea House', 'street-address': '12 Green Street', 'address-line1': '12 Green Street', 'address-line2': 'Flat 3', 'address-level2': 'Portland', 'address-level1': 'Oregon',
  'postal-code': '97205', country: 'US', 'country-name': 'United States', 'current-password': 'Correct-horse-7', 'new-password': 'Correct-horse-7',
};
/** The other ways in which a list of choices writes them. */
export const ALSO = { 'address-level1': ['OR'], country: ['United States', 'United States of America', 'USA'], 'country-name': ['US', 'United States of America', 'USA'] };

const GUESSES = [
  [/e-?mail/i, 'email'],
  [/phone|mobile|\btel/i, 'tel'],
  [/first.?name|given.?name|forename/i, 'given-name'],
  [/last.?name|family.?name|surname/i, 'family-name'],
  [/user.?name|\blogin\b/i, 'username'],
  [/company|organi[sz]ation/i, 'organization'],
  [/zip|post(al)?.?code/i, 'postal-code'],
  [/\b(city|town)\b/i, 'address-level2'],
  [/\b(state|province|region)\b/i, 'address-level1'],
  [/\bcountry\b/i, 'country-name'],
  [/address.?(line)?.?2|apartment|\bflat\b|\bsuite\b/i, 'address-line2'],
  [/street|address/i, 'street-address'],
  [/^(full.?|your.?)?name\W*$/i, 'name'],
];

/** What the browser takes a field for: one of the names in `PERSON`, or undefined. It goes by `autocomplete`, and guesses without it. */
export function meaningOf({ type, fills, names }) {
  const told = fills.findLast((token) => !/^(on|off|webauthn)$/.test(token));
  if (told) return told in PERSON ? told : undefined;
  if (type === 'password') return 'current-password';
  if (type === 'email') return 'email';
  if (type === 'tel') return 'tel';
  if (!['text', 'select-one'].includes(type) || fills.includes('off')) return undefined;
  return GUESSES.find(([words]) => names.some((name) => words.test(name)))?.[1];
}

const lettersOf = (text) => (text.toLowerCase().match(/[\p{L}\p{N}]/gu) ?? []).join('');

/** What is wrong with a field: `filled` is how it was after the browser filled it in with `value`, and `typed` after somebody typed the same. */
export function judgeField({ value, filled, typed }) {
  const [now, hand] = [filled, typed].map((field) => lettersOf(field.value));
  if (now !== hand && hand && !now.includes(lettersOf(value))) {
    const wanted = `"${value}"`;
    return filled.value ? `holds "${filled.value}" after the browser filled in ${wanted}, and "${typed.value}" when somebody types it` : `is empty after the browser filled in ${wanted}, and keeps it when somebody types it`;
  }
  if (filled.isWrong && !typed.isWrong) return `is marked as wrong after the browser filled in "${value}", and not when somebody types it`;
  return undefined;
}
