import { readdir, readFile, stat } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { filesInZip } from './zip.js';

/** Pictures, sounds, films and fonts hold no words of a program. */
const NO_WORDS = /\.(png|jpe?g|webp|gif|heic|pdf|mp3|m4a|aac|wav|ogg|caf|mp4|mov|ttf|otf|ttc|woff2?|car|nib)$|^META-INF\//i;
const MOST = 300 * 1024 * 1024;

/** One letter for each byte, so that the words in a program stay as they are. */
const asText = (data) => data.toString('latin1');

/** The files of an Android app, which can come in several archives. */
export async function* filesOfApk(paths) {
  for (const path of paths) {
    const archive = await readFile(path);
    // Android Studio and other tools sign with a key of this name until somebody makes one for the store.
    const debugKey = archive.includes('Android Debug');
    for (const { name, read } of filesInZip(archive, MOST)) {
      if (NO_WORDS.test(name)) continue;
      try {
        yield { address: name, text: asText(read()), packed: true, ...(name === 'AndroidManifest.xml' && { debugKey }) };
      } catch {
        yield { address: name, unread: true };
      }
    }
  }
}

/** The files of an iPhone app, which is a folder. */
export async function* filesOfBundle(folder) {
  for (const entry of await readdir(folder, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || NO_WORDS.test(entry.name)) continue;
    const path = join(entry.parentPath ?? entry.path, entry.name);
    const address = relative(folder, path);
    if ((await stat(path)).size > MOST) yield { address, unread: true };
    else yield { address, text: asText(await readFile(path)), packed: true };
  }
}
