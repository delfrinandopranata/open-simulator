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

/**
 * What styles can hold today, with the versions that brought it, in the order of old-browsers.json. From the same data. What only makes a page
 * nicer, such as a color for check boxes, is not here.
 */
const STYLES = {
  values: [
    ['oklch()', '\\bokl(?:ch|ab)\\(', ['111', '113', '15.4', '15.4']],
    ['lab() and lch()', '(?:^|[^\\w-])l(?:ab|ch)\\(', ['111', '113', '15', '15']],
    ['color()', '(?:^|[^\\w-])color\\(', ['111', '113', '10.1', '10.3']],
    ['color-mix()', '\\bcolor-mix\\(', ['111', '113', '16.2', '16.2']],
    ['light-dark()', '\\blight-dark\\(', ['123', '120', '17.5', '17.5']],
    ['a color made from another one', '\\b(?:rgb|hsl|hwb|lab|lch|oklab|oklch|color)a?\\(\\s*from\\b', ['119', '128', '16.4', '16.4']],
    ['dvh, svh and lvh', '\\d[dsl]v(?:h|w|min|max|i|b)\\b', ['108', '101', '15.4', '15.4']],
    ['round(), mod() and rem()', '(?:^|[^\\w-])(?:round|mod|rem)\\(', ['125', '118', '15.4', '15.4']],
    ['anchor()', '(?:^|[^\\w-])anchor(?:-size)?\\(', ['125', '147', '26', '26']],
    ['if()', '(?:^|[^\\w-])if\\(', ['137', '-', '-', '-']],
    ['subgrid', '\\bsubgrid\\b', ['117', '71', '16', '16']],
  ],
  selectors: [
    [':has()', ':has\\(', ['105', '121', '15.4', '15.4']],
    [':focus-visible', ':focus-visible\\b', ['86', '85', '15.4', '15.4']],
    [':user-valid and :user-invalid', ':user-(?:in)?valid\\b', ['119', '88', '16.5', '16.5']],
    [':popover-open', ':popover-open\\b', ['114', '125', '17', '17']],
    [':open', ':open\\b', ['133', '136', '26.5', '26.5']],
    [':state()', ':state\\(', ['125', '126', '17.4', '17.4']],
  ],
  properties: [
    ['aspect-ratio', ['aspect-ratio'], ['88', '89', '15', '15']],
    ['inset', ['inset', 'inset-inline', 'inset-block', 'margin-inline', 'margin-block', 'padding-inline', 'padding-block'], ['87', '66', '14.1', '14.5']],
    ['translate, scale and rotate', ['translate', 'scale', 'rotate'], ['104', '72', '14.1', '14.5']],
    ['container-type', ['container-type', 'container'], ['105', '110', '16', '16']],
    ['mask without -webkit-', ['mask', 'mask-image'], ['120', '53', '15.4', '15.4']],
    ['field-sizing', ['field-sizing'], ['123', '152', '26.2', '26.2']],
    ['content-visibility', ['content-visibility'], ['85', '125', '18', '18']],
  ],
  rules: [
    ['@layer', 'layer', ['99', '97', '15.4', '15.4']],
    ['@container', 'container', ['105', '110', '16', '16']],
    ['@scope', 'scope', ['118', '146', '17.4', '17.4']],
    ['@starting-style', 'starting-style', ['117', '129', '17.5', '17.5']],
    ['@property', 'property', ['85', '128', '16.4', '16.4']],
    ['rules inside of rules', 'nesting', ['112', '117', '16.5', '16.5']],
    ['@media with < and >', 'range', ['104', '63', '16.4', '16.4']],
  ],
};

/** What this browser does not know in styles, as `oldStyles` takes it, and since when it has each of them, by name. */
export function newStyles(browser) {
  const isNew = ([, , since]) => lacks(browser, since[browser.column - 1]);
  const since = new Map();
  const pick = (kind) => STYLES[kind].filter(isNew).map((one) => {
    since.set(one[0], one[2][browser.column - 1]);
    return one;
  });
  const finds = (kind) => pick(kind).map(([name, find]) => ({ name, find }));
  return {
    news: {
      values: finds('values'),
      selectors: finds('selectors'),
      properties: Object.fromEntries(pick('properties').flatMap(([name, keys]) => keys.map((key) => [key, name]))),
      rules: Object.fromEntries(pick('rules').map(([name, key]) => [key, name])),
    },
    since,
  };
}
