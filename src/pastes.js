/** What to paste into a field, and what is wrong with what is left of it, for the step `assertPastes`. */

const lettersOf = (text) => (text.toLowerCase().match(/[\p{L}\p{N}]/gu) ?? []).join('');

/** How people copy these: `plain` is the bare value, and `written` the way in which a message, a card or a letter shows it. */
const KINDS = [
  { what: 'code', is: /\b(otp|totp|mfa|2fa)\b|(one.?time|verification|authentication|security|login|sms|two.?factor).?(code|pin|pass)|one-time-code|kode (otp|verifikasi)|bestätigungscode/i, plain: '123456', written: '123 456' },
  { what: 'card number', is: /\bcc-number\b|card.?(number|no)\b|\bcc.?num|nomor kartu|kartennummer|numero de (tarjeta|carte)/i, plain: '4242424242424242', written: '4242 4242 4242 4242' },
  { what: 'IBAN', is: /\biban\b/i, plain: 'GB82WEST12345698765432', written: 'GB82 WEST 1234 5698 7654 32' },
  { what: 'phone number', is: /phone|\bmobile\b|\btel\b|nomor (hp|telepon)|telefon|téléphone|teléfono/i, plain: '2015550123', written: '(201) 555-0123' },
];

/** What to paste into this field, one after the other. */
export function samplesFor({ type, names, fills, room, isNumber, isOneWord }) {
  if (type === 'email' || /\be-?mail( address)?$/i.test(names[0] ?? '')) return { what: 'address', plain: 'ada@example.com', written: ' ada@example.com ' };
  // A password can be about a code or a phone too, and has no second way to write it.
  if (type === 'password') return { plain: 'Green-tea-42' };
  const known = type !== 'number' && KINDS.find(({ is, what }) => (type === 'tel' && what === 'phone number') || fills.some((fill) => is.test(fill)) || names.some((name) => is.test(name)));
  if (known?.what === 'code' && room < 6) return { what: 'code', plain: '123456'.slice(0, room) };
  if (known) return known;
  return { plain: isNumber ? '1234' : type === 'url' ? 'https://example.com/tea' : isOneWord || room < 9 ? 'greentea' : 'Green tea' };
}

/** What is lost when `text` is pasted in place of `plain`, of which `kept` stood in the field. Compared with each other, because a field may have rules of its own. */
export function judgeWritten({ what, plain, written, kept, got, isWrong }) {
  if (isWrong) return `with a space in front or behind, as copying leaves it, the ${what} counts as wrong. Take the spaces off`;
  if (lettersOf(kept) !== lettersOf(plain) || lettersOf(got) === lettersOf(kept)) return undefined;
  return `it takes the ${what} "${plain}", but of "${written}", the way people copy it, ${got.trim() ? `only "${got}" stays` : 'nothing stays'}. Take the other signs off before you cut or check it`;
}

/** What is wrong when a whole code is pasted into the first of its boxes. */
export function judgeBoxes({ code, got }) {
  return got === code ? undefined : `each digit of the code has a box of its own, and of "${code}", pasted into the first, ${got ? `only "${got}" arrives` : 'nothing arrives'}. Share what is pasted between the boxes`;
}

/** A row of boxes for one letter each is a code from `MIN_BOXES` to `MAX_BOXES`, and such a box is at most `WIDE` pixels wide. */
const MIN_BOXES = 4;
const MAX_BOXES = 8;
const WIDE = 90;

/** Of the fields in their order on the page, those that stand for a whole code together as `boxes`, and the others, which take more than one letter, as `single`. */
export function codeBoxes(fields) {
  const rows = [];
  for (const field of fields) {
    const last = rows.at(-1)?.at(-1);
    const isBox = (one) => one.room === 1 || (one.room > 100 && !one.isEditor && one.place.width <= WIDE);
    const isSame = last && isBox(last) && isBox(field) && last.room === field.room && (field.room === 1 || (Math.abs(last.place.y - field.place.y) < 2 && Math.abs(last.place.width - field.place.width) < 2));
    if (isSame) rows.at(-1).push(field);
    else rows.push([field]);
  }
  const isCode = (row) => row.length >= MIN_BOXES && row.length <= MAX_BOXES;
  return { boxes: rows.filter(isCode), single: rows.filter((row) => !isCode(row)).flat().filter(({ room }) => room > 1) };
}
