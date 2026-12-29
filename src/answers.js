/** What `explore` writes into a field, by a word in its name. The first that fits counts. */
export const ANSWERS = [
  ['e-?mail', 'ada@example.com'],
  ['passw|passcode', 'Correct-horse-7'],
  ['phone|mobile|\\btel', '2025550123'],
  ['zip|postal|post-?code', '12345'],
  ['user[ _-]?name|login', 'ada'],
  ['first|given', 'Ada'],
  ['last[ _-]?name|family|surname', 'Lovelace'],
  ['name', 'Ada Lovelace'],
  ['city|town', 'London'],
  ['quantity|\\bqty|amount|price|\\bage\\b|number', '2'],
];
export const OTHERWISE = 'tea';

export const answerTo = (name) => ANSWERS.find(([words]) => new RegExp(words, 'i').test(name))?.[1] ?? OTHERWISE;
