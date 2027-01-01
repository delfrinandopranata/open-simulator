#!/usr/bin/env node
/**
 * Writes src/old-browsers.json: since which version Chrome, Firefox and Safari have what scripts can use, for `assertOldBrowser`.
 * It reads Mozilla's browser-compat-data (CC0), which is no package of this project:
 * npm i @mdn/browser-compat-data in a folder of its own, then
 * node automation/old-browsers.mjs <folder>/node_modules/@mdn/browser-compat-data/data.json
 */
import { readFile, writeFile } from 'node:fs/promises';

const BROWSERS = ['chrome', 'firefox', 'safari', 'safari_ios'];
/** What these versions have is not worth a line: nobody asks for older ones. */
const OLDEST = [80, 78, 14, 14];
/** What pages for everybody do not use, or what says nothing when it is missing. */
const RARE = /^(CSS[A-Z]|GPU|XR|USB|HID|MIDI|Bluetooth|Serial|RTC|SVG|WebGL|WEBGL|EXT_|OES_|Audio|Video|Encoded|Presentation|Payment|Background|Periodic|Identity|Sensor|FencedFrame|SharedStorage|TaskAttribution|Worklet|Canvas|OffscreenCanvas|DOM(Point|Matrix|Rect|Quad)|MathML|Media(Stream|Source|Key|Recorder)|Performance|Service|.*WorkerGlobalScope|.*Event$|.*Report|Magnetometer|Atomics|WebAssembly)/;

const [file] = process.argv.slice(2);
if (!file) {
  console.error('❌ give the path of data.json from @mdn/browser-compat-data');
  process.exit(2);
}
const data = JSON.parse(await readFile(file, 'utf8'));

/** The version that brought it, or nothing. What needs another name or a switch does not count, and what has gaps does, since it is there. */
function since(support) {
  const all = [support ?? []].flat();
  // A line that ends where the next one begins only tells of a gap that was closed then.
  const goesOn = ({ version_removed: end }) => !end || all.some((entry) => entry.version_added === end);
  const versions = all
    .filter((entry) => !entry.prefix && !entry.alternative_name && !entry.flags && goesOn(entry) && typeof entry.version_added === 'string' && entry.version_added !== 'preview')
    // "≤18" says that somebody saw it in 18, and not that 17 lacks it.
    .map((entry) => (entry.version_added.startsWith('≤') ? '1' : entry.version_added));
  return versions.sort((a, b) => parseFloat(a) - parseFloat(b))[0];
}
const isLater = (version, than) => version === undefined || parseFloat(version) > than;

const lines = [];
function walk(node, path, above) {
  for (const [key, value] of Object.entries(node)) {
    // Options, events, values and permissions are no names that a script could ask for.
    if (!/^[A-Za-z][A-Za-z0-9]*(_static)?$/.test(key) || (!path.length && RARE.test(key)) || key === path.at(-1)) continue;
    const here = [...path, key];
    const versions = value.__compat && BROWSERS.map((name) => since(value.__compat.support[name]));
    // A function goes with the object that has it, unless it came later.
    const isNews = versions?.[0] && versions.some((version, i) => isLater(version, OLDEST[i]) && version !== above?.[i]);
    if (isNews) lines.push([here.join('.'), ...versions.map((version) => version ?? '-')].join(' '));
    if (here.length < (here[0] === 'Intl' ? 3 : 2)) walk(value, here, versions);
  }
}
walk(data.api, []);
walk(data.javascript.builtins, []);
await writeFile(new URL('../src/old-browsers.json', import.meta.url), `${JSON.stringify({ data: data.__meta.version, lines: lines.sort() }, undefined, 1)}\n`);
console.log(`✅ ${lines.length} lines`);
