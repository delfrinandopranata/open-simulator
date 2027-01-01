/** What is wrong with a field that somebody types into, for the step `assertTyping`. */

const lettersOf = (text) => (text.toLowerCase().match(/[\p{L}\p{N}]/gu) ?? []).join('');

/** What to type into a field: `first`, and then `middle` behind its first letter. */
export function sampleFor({ isNumber, isOneWord, room }) {
  const first = isNumber ? '1234' : isOneWord || room < 7 ? 'acdf' : 'ac df';
  return room < 4 ? undefined : { first, middle: room < first.length + 2 ? undefined : isNumber ? '78' : 'mn' };
}

/** What a field did wrong with `first`: `after` is what stood in it then, `lostAt` how many letters it took before the focus was gone. */
export function judgeTyped({ first, after, lostAt, isAnew, isNumber }) {
  if (lostAt) return `the focus is gone after ${lostAt === 1 ? 'the first letter' : `${lostAt} letters`}, so people have to tap it again${isAnew ? '. The page draws the field anew. In React, that is a component made inside another one, or a key that changes' : ''}`;
  const [wanted, got] = [lettersOf(first), lettersOf(after)];
  if (got === [...wanted].reverse().join('') && got !== wanted) return `"${first}" comes out backwards, as "${after}"`;
  // A field for numbers can have rules of its own, such as no month above 12.
  if (isNumber) return undefined;
  if (!got) return 'nothing can be typed into it';
  if (got !== wanted && got.length < wanted.length) return `it loses letters: of "${first}", "${after}" stays`;
  if (first.includes(' ') && got === wanted && !/\s/.test(after)) return `it takes a space away at once, so "${first}" becomes "${after}"`;
  return undefined;
}

/** Whether the cursor went to the end while `middle` was typed behind the first letter. */
export function jumped({ after, middle, then }) {
  const old = lettersOf(after);
  const now = lettersOf(then);
  return now !== `${old[0]}${middle}${old.slice(1)}` && [`${old[0]}${middle[0]}${old.slice(1)}${middle.slice(1)}`, `${old}${middle}`].includes(now);
}
