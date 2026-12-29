/** What `assertEscapes` types. The first two signs leave an attribute that is not protected, and the tag is unknown to browsers and does nothing. */
export const probeOf = (mark) => `"><osp-${mark}>O'Neil${mark} & Co`;

/** What people see of a text that went through HTML once too often, or was made ready for a database and never undone. */
const CODES = /&(?:amp|lt|gt|quot|apos|#0*3[49]|#x0*2[27]);/i;
const SLASHES = /\\+["']/;

/** The problems that the places show, a line for each, and whether the text shows anywhere, also outside of fields. */
export function judgeEchoes(list) {
  const lines = new Set();
  for (const { elements, texts } of list) {
    for (const place of elements) lines.add(`${place} takes what people write as HTML, so that somebody can put a script into the page`);
    for (const { place, text } of texts) {
      const code = text.match(CODES)?.[0];
      const slash = text.match(SLASHES)?.[0];
      if (code) lines.add(`${place} shows people the code ${code} instead of the sign`);
      if (slash) lines.add(`${place} shows people ${slash} with a backslash that nobody typed`);
    }
  }
  const texts = list.flatMap((e) => e.texts);
  return { problems: [...lines], shows: texts.some((e) => !e.isField), showsInField: texts.some((e) => e.isField) };
}
