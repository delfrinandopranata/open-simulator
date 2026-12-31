import { seen } from './elements.js';

/** Words that many languages share, so that they say nothing about a translation. */
const SHARED = new Set('admin album api app apps audio bar beta blog browser bus cafe chat code cookie cookies demo design email emails e-mail e-mails faq fax film forum hotel id info internet layout link links login logo logout marketing max media menu min modem museum normal offline ok okay online partner pdf podcast premium pro radio restaurant server sms software sport spam start status tag tags taxi team test text ticket tickets total trailer url version video videos web website wifi wi-fi zoom'.split(' '));
/** Small words inside names, such as "Bank of Scotland" and "Johann van der Berg". */
const IN_NAMES = new Set('al bin da das de del della der di do dos du e el en ibn la le of the van von y & x'.split(' '));
const CODES = 'ar bg bn ca cs da de el en es et fa fi fil fr he hi hr hu id is it ja jv ka kk km ko lo lt lv mk mn ms my ne nl no pa pl pt ro ru si sk sl sq sr su sv sw ta te th tl tr uk ur uz vi zh pt-BR pt-PT en-US en-GB es-MX zh-Hans zh-Hant'.split(' ');
/** What languages call themselves, and each other in English: a list to choose from says so in every language. */
const LANGUAGES = new Set([
  ...CODES.flatMap((code) => [code, 'en'].map((locale) => new Intl.DisplayNames([locale], { type: 'language' }).of(code).toLowerCase())),
  ...['bahasa', 'bahasa indonesia', 'bahasa melayu', '简体中文', '繁體中文', '繁体中文'],
]);
/** Letters that have no capitals, such as those of Japanese and Arabic, and are often written without spaces. */
const NO_CAPITALS = /^[\p{Lo}\p{Lm}\p{M}]+$/u;
/** From this many such letters on, a text is no name. */
const LONG = 5;
const PHONE_CONTROL = /Button|Tab$|CheckBox|Switch|Chip|MenuItem/;
export const PHONE_FIELD = /TextField|TextArea|SecureTextField|SearchField|EditText|AutoCompleteTextView/;

/** The words of a text, without addresses, code and anything with a number in it. */
const wordsOf = (text) =>
  seen(text)
    .replace(/\S*(?:[@/\\_{}<>=]|\p{L}\.\p{L})\S*/gu, ' ')
    .split(/[^\p{L}\p{M}\p{N}'’&-]+/u)
    .map((word) => word.replace(/^['’-]+|['’-]+$/g, ''))
    .filter((word) => /\p{L}/u.test(word) && !/\p{N}/u.test(word));

/**
 * What it means that a text stays the same in another language: `missed` for one that needs a translation, `unsure` for
 * what can be a name, or nothing for what looks the same everywhere, such as a price.
 */
export function kindOf(text, isControl = false) {
  const whole = seen(text).toLowerCase();
  if (LANGUAGES.has(whole) || LANGUAGES.has(whole.replace(/\s*\(.*\)$/, ''))) return undefined;
  const words = wordsOf(text).filter((word) => !SHARED.has(word.toLowerCase()));
  // "FAQ", "EN" and "USD", and units such as "kg".
  const real = words.filter((word) => word.length > 1 && !/^\p{Lu}{2,4}$/u.test(word) && (words.length > 1 || !/^\p{Ll}{1,3}$/u.test(word)));
  if (!real.length) return undefined;
  if (real.every((word) => NO_CAPITALS.test(word))) return isControl || real.join('').length >= LONG ? 'missed' : 'unsure';
  // "GitHub" and "iPhone" are names wherever they stand.
  const plain = real.filter((word) => !/\p{Ll}\p{Lu}/u.test(word));
  if (!plain.length) return undefined;
  if (isControl) return 'missed';
  return words.length > 1 && plain.some((word) => /^\p{Ll}/u.test(word) && !IN_NAMES.has(word)) ? 'missed' : 'unsure';
}

/** Numbers can change between two looks, as in "3 left". */
const keyOf = (text) => seen(text).toLowerCase().replace(/\p{N}+/gu, '0');
const holds = (outer, inner) => outer.x <= inner.x && outer.y <= inner.y && outer.x + outer.width >= inner.x + inner.width && outer.y + outer.height >= inner.y + inner.height;

/** The texts of a phone's screen, in the form that `written` gives those of a page. */
export function onScreen(elements) {
  const texts = elements.filter((e) => e.text && !e.coveredBy && !e.unseen && e.width > 0 && e.height > 0 && !PHONE_FIELD.test(e.role));
  // A row says again what the words in it say.
  const own = texts.filter((e) => !texts.some((o) => o !== e && o.text !== e.text && e.text.includes(o.text) && holds(e, o)));
  return own.map((e) => ({ text: e.text, isControl: PHONE_CONTROL.test(e.role), at: { x: e.x + e.width / 2, y: e.y + e.height / 2 } }));
}

/** What the page or the screen says, and the language that the page says it is in. */
export const textsOn = async (driver) => (driver.written ? { texts: await driver.written(), lang: await driver.pageLanguage() } : { texts: onScreen(await driver.elements()) });

/** Two looks at a screen that is at rest are the same. */
export const isSame = (one, other) => one.lang === other.lang && one.texts.length === other.texts.length && one.texts.every((e, i) => keyOf(e.text) === keyOf(other.texts[i].text));

/**
 * What stayed as it was when the language changed: `missed` and `unsure`, each as `{text, place, at, more}`, how many texts
 * there were to translate, and `lang` if the page still says that it is in the first language.
 */
export function untranslated(before, after) {
  const known = new Set(before.texts.filter((e) => !e.isField).map((e) => keyOf(e.text)));
  const result = { missed: [], unsure: [], count: 0, lang: undefined };
  const found = new Map();
  let changed = 0;
  for (const one of after.texts) {
    if (one.isField || one.isFixed) continue;
    const kind = kindOf(one.text, one.isControl);
    if (!kind) continue;
    const key = keyOf(one.text);
    if (found.has(key)) {
      const first = found.get(key);
      first.more++;
      // The same word can be a heading here and a button there.
      if (kind === 'missed') first.kind = kind;
      continue;
    }
    found.set(key, { ...one, text: seen(one.text), kind, more: 0, stayed: known.has(key) });
  }
  for (const { kind, stayed, ...one } of found.values()) {
    if (stayed) result[kind].push(one);
    else changed++;
  }
  result.count = found.size;
  result.changed = changed;
  const main = ({ lang }) => lang?.toLowerCase().split('-')[0];
  if (main(before) && main(before) === main(after) && changed > result.missed.length) result.lang = after.lang;
  return result;
}
