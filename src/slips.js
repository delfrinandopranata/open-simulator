import { seen } from './elements.js';

/** Signs that a phone or a page shows, but that nobody wrote for a person to read. */
const MISSING = 'a value is missing';
const OBJECT = 'an object stands in the place of its words';
const UNFILLED = 'a placeholder was not filled in';
const KEY = 'the key of a text stands in the place of the text';
const LETTERS = 'letters were read in the wrong encoding, which should be UTF-8';
const MARKUP = 'HTML shows as text';
const FILLER = 'filler text was left in';

/** Words before "undefined" and "null" that make them a part of a sentence, as in "is not null" and German "unter null". */
const SENTENCE = '(?<!\\b(?:is|are|was|were|be|been|an|the|not|non|or|of|to|as|left|returns?|unter|über|auf|von|bei|gleich|stunde|punkt)[\\s-])';
/** What the last part of a translation key is called most often. */
const KEY_END = 'title|subtitle|label|heading|header|description|message|placeholder|button|text|submit|cancel|save|confirm|success|error|tooltip|hint|welcome|greeting';

const RULES = [
  [MISSING, new RegExp(`${SENTENCE}(?<![\\p{L}\\p{N}_.-])undefined(?![\\p{L}\\p{N}_-])(?! (?:behaviou?r|values?|variables?|references?|functions?|terms?)\\b)`, 'u')],
  // In a sentence "null" can be meant, and in German it is a number. Alone, beside a sign or at the end it is neither.
  [MISSING, /^null$|[$€£¥₹#/:(]\s?null(?![\p{L}\p{N}_-])|(?<![\p{L}\p{N}_-])null(?:[%/)]|,? null)/u],
  [MISSING, new RegExp(`${SENTENCE}(?<= )null[!.?]?$`, 'u')],
  [MISSING, /(?<![\p{L}\p{N}])NaN(?!\p{L})/u],
  [MISSING, /(?:[$€£¥₹]\s?-?|(?<!\S)-)Infinity(?!\p{L})|(?<!\p{L})Infinity\s?%/u],
  [MISSING, /(?<!\p{L})Invalid Date(?!\p{L})/u],
  [OBJECT, /\[object [A-Z]\w*\]/],
  [OBJECT, /\{ \[native code\] \}/],
  // As Java, Kotlin, Swift, Dart and Python write an object that has no words of its own.
  [OBJECT, /(?<![\w.])(?:[a-z_]\w*\.)+[A-Z][\w$]*@[0-9a-f]{4,8}(?![\w.@])/],
  [OBJECT, /(?<!\w)[A-Z]\w*\(\w+=[^()]*, \w+=[^()]*\)/],
  [OBJECT, /(?<!\w)Optional\((?:["\d]|[A-Z]\w*[.(])[^)]*\)/],
  [OBJECT, /(?<!\w)Instance of '[\w<>, ]+'/],
  [OBJECT, /<[\w.]+ object at 0x[0-9a-f]+>/i],
  [UNFILLED, /\{\{[^{}]+\}\}|\$\{[^{}]+\}|<%[^%]*%>|%\{\w+\}|%\(\w+\)[sd]/],
  [UNFILLED, /\{\w+, (?:plural|select|selectordinal|number|date|time)\b/],
  // Not the address /users/{id}, which a page can mean, and not {7} alone, as viewers of JSON count what a closed object holds.
  [UNFILLED, /(?!^\{\d\}$)(?<![\w/={}])\{(?:\d|[a-z]\w*(?:\.\w+)*)\}(?![\w/}])/i],
  // Not "50 % des" or "100%".
  [UNFILLED, /(?<![\d%\w])(?<!\d\s)%(?:\d\$)?[sd@](?!\w)/],
  [KEY, /translation missing: [\w.]+|^@(?:android:)?string\/\w+$/i],
  [KEY, new RegExp(`^(?:[a-z][\\w-]*\\.)+(?:[\\w-]*[_-])?(?:${KEY_END})$`), { notOn: /^Image$/ }],
  [KEY, new RegExp(`^(?:[a-z][\\w-]*\\.)+[a-z]\\w*(?:${KEY_END.replace(/(?<=^|\|)\w/g, (first) => first.toUpperCase())})$`), { notOn: /^Image$/ }],
  [KEY, new RegExp(`^(?:[A-Z][A-Z0-9_]*\\.)+(?:[A-Z0-9_]*_)?(?:${KEY_END.toUpperCase()})$`)],
  // "é" and "’" of UTF-8, read as the older Windows-1252. After a capital Ã, Portuguese can have quotation marks.
  [LETTERS, /\p{L}*(?:Ã[\u0080-\u009f¡-ª¬-º¼-¿€‚ƒ„†‡ˆ‰Š‹ŒŽ˜™š›œžŸ]|â€[™œ\u009d˜¦“”¢]|Â[£©®°±·¿¡])[\p{L}]*/u],
  [LETTERS, /\ufffd/],
  [MARKUP, /&(?:amp|nbsp|quot|apos|lt|gt|copy|hellip|[mn]dash|[lr][sd]quo|#\d{2,5}|#x[0-9a-f]{2,5});/i],
  [MARKUP, /<\/?(?:br|b|i|u|p|em|strong|span|div|a|ul|ol|li|h[1-6])(?:\s+[\w-]+=[^<>]*)?\s*\/?>/i],
  [FILLER, /\blorem ipsum\b/i],
];
/** A person can type anything into a field, so there only what a program left counts. */
const IN_FIELD = /^(?:undefined|null|NaN|Invalid Date|\[object \w+\])$/;
const FIELD = /^(?:TextField|TextArea|SecureTextField|SearchField|EditText|AutoCompleteTextView)$/;

/** What in a text a program left there by mistake: `{part, why}`, or nothing. */
export function slipIn(text, { isField = false, role = '' } = {}) {
  const words = seen(text);
  if (isField) return IN_FIELD.test(words) ? { part: words, why: words.startsWith('[') ? OBJECT : MISSING } : undefined;
  for (const [why, pattern, { notOn } = {}] of RULES) {
    if (notOn?.test(role)) continue;
    const part = pattern.exec(words)?.[0].trim();
    if (part) return { part, why };
  }
  return undefined;
}

const holds = (outer, inner) => outer.x <= inner.x && outer.y <= inner.y && outer.x + outer.width >= inner.x + inner.width && outer.y + outer.height >= inner.y + inner.height;

/** The texts of a phone's screen as `written` lists those of a page. */
function onScreen(elements) {
  const texts = elements.filter((e) => e.text && !e.coveredBy && !e.unseen && e.width > 0 && e.height > 0);
  // A row says again what the words in it say.
  const own = texts.filter((e) => !texts.some((o) => o !== e && o.text !== e.text && e.text.includes(o.text) && holds(e, o) && slipIn(o.text, { role: o.role })));
  return own.map((e) => ({ text: e.text, role: e.role, isField: FIELD.test(e.role), at: { x: e.x + e.width / 2, y: e.y + e.height / 2 } }));
}

/** What a program left on the page or on the screen by mistake, as `slipsIn` tells it. */
export const slipsOn = async (driver) => slipsIn(driver.written ? await driver.written() : onScreen(await driver.elements()));

/** Of these texts, those that a program left there by mistake, each once: `{text, place, part, why, at, more}`. */
export function slipsIn(texts) {
  const found = new Map();
  for (const one of texts) {
    const slip = slipIn(one.text, one);
    if (!slip) continue;
    const key = `${one.place ?? ''}|${seen(one.text)}`;
    if (found.has(key)) found.get(key).more++;
    else found.set(key, { ...one, ...slip, text: seen(one.text), more: 0 });
  }
  return [...found.values()];
}

const MAX_TEXT = 80;
/** A text for a report, cut around the part that is wrong. */
export function around(text, part) {
  if (text.length <= MAX_TEXT) return text;
  const from = Math.max(0, Math.min(text.indexOf(part) - 20, text.length - MAX_TEXT));
  return `${from ? '...' : ''}${text.slice(from, from + MAX_TEXT)}${from + MAX_TEXT < text.length ? '...' : ''}`;
}
