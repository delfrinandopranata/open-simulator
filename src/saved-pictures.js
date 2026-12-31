import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, normalize } from 'node:path';
import { readPicture } from './picture.js';

/** The files that `compare` steps of this report saved. */
export const savedIn = (report) => (report.steps ?? []).filter((s) => s.action === 'compare' && /^(saved|replaced) /.test(s.output ?? '')).map((s) => s.file);

const ASKS_FOR_ONE = /^there is no picture |% of the (screen|page|part) differs from | pixels and the (screen|page|part) /;

/**
 * Save the pictures of a run on another machine here: those that its `compare` steps saved there, and those that one missed or found different.
 * The report came over the network, so it may only write pictures, and only inside this folder. Returns the files that changed.
 */
export async function takePictures(report, dir) {
  const own = new Set(savedIn(report));
  const files = new Set();
  for (const { action, file, screenshot, error } of report.steps ?? []) {
    if (action !== 'compare' || !screenshot || !(own.has(file) || ASKS_FOR_ONE.test(error ?? ''))) continue;
    const path = normalize(file);
    if (isAbsolute(path) || /^\.\.([/\\]|$)/.test(path) || !/\.png$/i.test(path)) throw new Error(`${file} is no picture or outside this folder, so its picture was not saved`);
    const png = await readFile(join(dir, screenshot));
    readPicture(png, screenshot);
    if ((await readFile(path).catch(() => undefined))?.equals(png)) continue;
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, png);
    files.add(file);
  }
  return [...files];
}
