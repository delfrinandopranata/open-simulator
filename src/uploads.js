/** Whether a page copes with what people pick in a file field, for the step `assertUploads`. */
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, extname, join } from 'node:path';
import { sizeOf } from './light.js';

/** What a page says when it does not take a file. */
const SAYS_NO = /\b(errors?|failed|invalid|denied|refused|rejected|unsupported|not (allowed|supported|accepted|valid)|too (large|big|small)|ungültig|fehlgeschlagen|nicht (erlaubt|unterstützt)|zu groß|gagal|tidak (didukung|valid)|terlalu besar|invalide|échec|trop (gros|volumineux|grande?)|no (válido|permitido)|demasiado grande)\b/i;
/** Kinds that hardly any field takes at once, as the wrong one. */
const WRONG_KINDS = ['txt', 'png', 'zip'];

/** The files to try beside the good one, in a folder of their own. `isAccepted` tells whether the field asks for a file of this name. */
export async function wrongFiles(file, { accept, isAccepted, max }) {
  const dir = await mkdtemp(join(tmpdir(), 'osp-uploads-'));
  const name = basename(file);
  const content = await readFile(file);
  const make = async (folder, as, bytes) => {
    await mkdir(join(dir, folder));
    await writeFile(join(dir, folder, as), bytes);
    return join(dir, folder, as);
  };
  const files = [];
  const kind = accept?.trim() && WRONG_KINDS.find((ending) => !isAccepted(`a.${ending}`));
  // As long as the good one, so that the page shows the same size.
  if (kind) files.push({ what: `a ${kind} file, although the field asks for ${accept.trim()}`, short: `a ${kind} file`, path: await make('kind', `${basename(name, extname(name))}.${kind}`, Buffer.alloc(content.length || 1, 'This is no such file.\n')) });
  if (content.length) files.push({ what: 'an empty file', short: 'an empty file', path: await make('empty', name, '') });
  // What stands behind the end of a picture does not harm it.
  if (max && content.length <= max) files.push({ what: `a file larger than ${sizeOf(max)}`, short: `one larger than ${sizeOf(max)}`, path: await make('large', name, Buffer.concat([content, Buffer.alloc(max + 1024 - content.length)])) });
  return { files, clean: () => rm(dir, { recursive: true, force: true }) };
}

/** A text without what differs from file to file: its name, its kind and all numbers. */
function bare(text, path) {
  const name = basename(path).toLowerCase();
  const ending = extname(name).slice(1);
  let so = text.toLowerCase().replace(/\b(image|text|application|video|audio)\/[\w.+-]+/g, '<kind>').replaceAll(name, '<file>').replaceAll(basename(name, extname(name)), '<file>');
  if (ending) so = so.split(/(?<![\p{L}\p{N}])/u).map((word) => (word.startsWith(ending) && !/[\p{L}\p{N}]/u.test(word.slice(ending.length, ending.length + 1)) ? `<kind>${word.slice(ending.length)}` : word)).join('');
  // "1 item" and "2 items", or "1 KB" and "2 bytes".
  return so.replace(/\d+([.,]\d+)*/g, '#').replace(/# ?\p{L}+/gu, '#');
}

/** Whether anything on the page tells people that the file was picked. */
export const isShown = ({ texts, questions, hasNewPicture, holdsFile, hasMoved }) => texts.length > 0 || questions.length > 0 || hasNewPicture || holdsFile || hasMoved;

/** Whether a script of the page took the file, and not only the field of the browser. */
export const isTaken = ({ texts, questions, hasNewPicture, hasMoved, hasSent }) => texts.length > 0 || questions.length > 0 || hasNewPicture || hasMoved || hasSent;

/** The words with which the page seems to refuse a file that should be right. */
export const refusalIn = ({ texts, questions }) => [...questions, ...texts].find((text) => SAYS_NO.test(text));

/** What is wrong with how the page took a wrong file, compared to the `good` one. Nothing if it says so. */
export function judgeWrong(good, wrong) {
  if (wrong.invalid > good.invalid) return undefined;
  const known = new Set([...good.texts, ...good.questions].map((text) => bare(text, good.path)));
  if ([...wrong.texts, ...wrong.questions].some((text) => !known.has(bare(text, wrong.path)))) return undefined;
  return isTaken(wrong) ? 'the page takes it as if it were right' : 'nothing on the page says that it was not taken';
}
