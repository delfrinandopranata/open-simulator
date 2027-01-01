/** What a page makes of an amount that people write in different ways, for the step `assertDecimals`. */

/** An amount with a zero in it, since some pages lose the dot of "10." and some the zero of "10.0". The others are for fields with less room. */
export const AMOUNTS = ['10.05', '1.05', '10.5', '1.5', '0.5', '0.05', '50.5', '100.5', '1000.5'];
/** An amount with its thousands apart, in German or Indonesian and in English. */
export const GROUPED = { plain: '1234.50', written: ['1.234,50', '1,234.50'] };

/** The numbers that a text such as "1.234,50 €" can stand for. Three digits after the only sign can be thousands or not. */
export function readings(text) {
  const [part] = text.match(/\d(?:[\d.,\u00a0\u202f’' ]*\d)?/) ?? [];
  if (!part) return [];
  const plain = part.replace(/[\u00a0\u202f’' ]/g, '');
  const at = Math.max(plain.lastIndexOf('.'), plain.lastIndexOf(','));
  const whole = Number(plain.replace(/[.,]/g, ''));
  if (at < 0) return [whole];
  const exact = Number(`${plain.slice(0, at).replace(/[.,]/g, '')}.${plain.slice(at + 1)}`);
  const isGroup = plain.length - at === 4;
  return isGroup ? [exact, whole] : [exact];
}

const holds = (text, amount) => readings(text).includes(Number(amount));
const BROKEN = /(?<![\p{L}\d])(NaN|Infinity|undefined|null)(?![\p{L}\d])/u;
/** The same amount in the same way, however the page writes it. */
const even = (text) => text.replace(/\d(?:[\d.,\u00a0\u202f’' ]*\d)?/g, (part) => String(readings(part)[0]));

/**
 * What the page shows otherwise after `seen` than after `known`, where both stand for the same amount. `calm` holds its texts from before, so
 * that only what goes by the amount counts.
 */
function other({ known, seen, calm }) {
  const fresh = ({ lines }, { lines: others }) => lines.filter((line) => !calm.includes(line) && !others.some((one) => even(one) === even(line)));
  const [now, then] = [fresh(seen, known), fresh(known, seen)];
  const broken = now.find((line) => BROKEN.test(line));
  if (broken) return { broken };
  // Words without a number tell people what is wrong.
  if (seen.isWrong || now.some((line) => !/\d/.test(line))) return { isSaid: true };
  if (now.length) return { now: now[0], then: then[0] };
  // The result can be gone, or still be that of the field before.
  return then.length ? { then: then[0] } : {};
}

/** Whether the field shows that it took the sign for the one between thousands, as the language of the browser has it: "10,05" becomes "1,005". */
export const isGrouped = ({ group, amount, value }) => !!group && group === ',' && /^\D*\d{1,3}(,\d{3})+(\.\d+)?\D*$/.test(value) && !holds(value, amount);

/** The lines on what is wrong. `say` puts a text from the page into quotes. */
export function judgeAmounts({ field, calm, dot, comma, plain, grouped }, say) {
  const { amount, isNumber, keys, isIPhone, group } = field;
  const written = amount.replace('.', ',');
  const problems = [];
  // The digits of an Android phone come with both signs, so some pages choose them there.
  if (isIPhone && /^(numeric|tel)$/.test(keys)) problems.push(`the keys that an iPhone shows for it have no comma and no dot. Give it inputmode="decimal"`);
  if (dot.isWhole) problems.push(`it takes whole numbers only, so the browser refuses ${amount} when the form is sent. Give it step="any" or step="0.01"`);
  const becomes = (text, { value }) => `${text} becomes ${value.trim() ? say(value.trim()) : 'nothing'}`;
  const isKept = holds(dot.value, amount);
  // A page in German can take the comma alone.
  if (!isKept && comma && holds(comma.value, amount)) return problems;
  if (!isKept && !dot.isWrong && !other({ known: { lines: calm }, seen: dot, calm }).isSaid) {
    problems.push(`${becomes(amount, dot)}${isNumber ? '' : `, and ${becomes(written, comma)}`}. Keep the text as it is while people type, and read the number once they are done`);
    return problems;
  }
  if (isNumber || !isKept) return problems; // the browser itself reads the comma there, as its own language has it
  const tell = (text, known, seen, like, advice) => {
    const { broken, isSaid, now, then } = other({ known, seen, calm });
    if (isSaid) return;
    if (broken) problems.push(`after ${text} the page shows ${say(broken)}. ${advice}`);
    else if (!holds(seen.value, like)) problems.push(`${becomes(text, seen)}, and the page says nothing about it. ${advice}`);
    else if (now || then) problems.push(`after ${text} the page shows ${now ? say(now) : 'no result'}, and after ${like} ${then ? say(then) : 'nothing like it'}. ${advice}`);
  };
  if (isGrouped({ group, amount, value: comma.value })) return problems;
  tell(written, dot, comma, amount, 'In many countries people write a comma there. Take both, for example with text.replace(",", ".") before the number is read');
  if (problems.some((line) => line.startsWith(`after ${written}`) || line.startsWith(written))) return problems;
  if (!plain || plain.isWrong || !holds(plain.value, GROUPED.plain)) return problems;
  for (const [i, seen] of grouped.entries()) tell(GROUPED.written[i], plain, seen, GROUPED.plain, 'Take the last of the two signs for the decimal one, or say that it cannot be read');
  return problems;
}
