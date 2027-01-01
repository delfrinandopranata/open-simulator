import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { Script } from 'node:vm';

/** The browsers by the names that people give them, each with its column in old-browsers.json and the oldest version that the file knows all about. */
const BROWSERS = [
  { name: 'Chrome', words: /^(google )?chrome$/i, column: 1, oldest: 80 },
  { name: 'Firefox', words: /^firefox$/i, column: 2, oldest: 78 },
  { name: 'Safari', words: /^safari$/i, column: 3, oldest: 14 },
  { name: 'iOS', words: /^(ios|iphone os|ipados)$/i, column: 4, oldest: 14 },
];
/** An iPhone 8 or X gets nothing after iOS 16, and Windows 7 and 8 nothing after Chrome 109. */
export const USUAL_OLD = ['iOS 16', 'Chrome 109'];

/** A browser such as "iOS 16", which stands for the last 16, or "iOS 16.3". Resolves to nothing where that is none. */
export function oldBrowser(text) {
  const [, words, major, minor] = /^([a-z ]{1,20}?) ?(\d{1,3})(?:\.(\d{1,2}))?$/i.exec(String(text).trim()) ?? [];
  const browser = words && BROWSERS.find((one) => one.words.test(words));
  if (!browser || Number(major) < browser.oldest) return undefined;
  return { ...browser, label: `${browser.name} ${major}${minor === undefined ? '' : `.${minor}`}`, version: [Number(major), minor === undefined ? Infinity : Number(minor)] };
}

/** Whether something that came with this version is missing in that browser. */
function lacks({ version }, since) {
  if (since === '-') return true;
  const [major, minor = 0] = since.split('.').map(Number);
  return major > version[0] || (major === version[0] && minor > version[1]);
}

/** What Playwright itself asks the page for, so taking it away would stop the simulator and not the page. */
const NEEDED = /^Big(?:Ui|I)nt64Array\b/;

let known;
/** What scripts cannot use in this browser: the name of each object or function, and since when the other browsers have it. */
export async function missingIn(browser) {
  known ??= JSON.parse(await readFile(new URL('./old-browsers.json', import.meta.url), 'utf8')).lines.map((line) => line.split(' '));
  return known.filter((line) => !NEEDED.test(line[0]) && lacks(browser, line[browser.column])).map(([name, ...since]) => ({ name: name.replace('_static', ''), isStatic: name.endsWith('_static'), since: since[browser.column - 1] }));
}

/**
 * Ways to write that make an older browser refuse the whole file, the versions that brought them, and how to spoil one. Spoiled, a file is not
 * JavaScript any more where that is code, and still is where it is only a text, so that Node tells them apart.
 */
const WRITING = [
  { name: 'a regular expression that looks behind, (?<=...) or (?<!...)', since: ['62', '78', '16.4', '16.4'], find: /\(\?<[=!]/g, spoil: () => '(?<0' },
  { name: 'a static block in a class, static { ... }', since: ['94', '93', '16.4', '16.4'], find: /\bstatic\s{0,20}\{/g, spoil: () => 'static @{' },
  { name: 'a regular expression with the flag v', since: ['112', '116', '17', '17'], find: /\/([dgimsy]{0,6})v(?![\w$])/g, spoil: (all) => `${all}vv` },
];

const run = promisify(execFile);
async function isScript(code) {
  try {
    new Script(code);
    return true;
  } catch {
    if (!/\b(?:import|export)\b/.test(code)) return false;
  }
  // Node checks a module only in a file.
  const folder = await mkdtemp(join(tmpdir(), 'open-simulator-module-'));
  try {
    await writeFile(join(folder, 'code.mjs'), code);
    await run(process.execPath, ['--check', join(folder, 'code.mjs')]);
    return true;
  } catch {
    return false;
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/** What in this file the browser cannot read, so that it runs nothing of it. */
export async function unreadableIn(browser, code) {
  for (const { name, since, find, spoil } of WRITING) {
    if (!lacks(browser, since[browser.column - 1]) || code.search(find) < 0) continue;
    if (!(await isScript(code.replace(find, spoil))) && (await isScript(code))) return { name, since: since[browser.column - 1] };
  }
  return undefined;
}

/** The missing names that an error of a page speaks of, those first that it gives in full. */
export function namedIn(error, missing) {
  const said = /([\w$.)(]+) is not (?:a function|a constructor|defined)/.exec(error)?.[1];
  if (!said) return [];
  const last = said.split('.').at(-1);
  const named = missing.filter(({ name }) => name.split('.').at(-1) === last);
  return [...named.filter(({ name }) => said.endsWith(name)), ...named.filter(({ name }) => !said.endsWith(name))];
}
