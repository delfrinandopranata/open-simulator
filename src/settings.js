import { existsSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { parse } from 'yaml';
import { UsageError } from './errors.js';
import { closest } from './help.js';

export const SETTINGS_FILE = 'open-simulator.yaml';
/** What the file can hold: options of `run` with their own names, and the flows. */
export const SETTINGS = ['flows', 'start', 'base-url', 'parallel', 'retries', 'max-failures', 'times', 'tag', 'out', 'film'];

const isText = (value) => (typeof value === 'string' && value.trim() !== '') || typeof value === 'number';

/** The settings of the project in this folder, each as the command line would give it, or none. */
async function readSettings() {
  if (!existsSync(SETTINGS_FILE)) return {};
  const fail = (message) => {
    throw new UsageError(`${SETTINGS_FILE}: ${message}`);
  };
  let all;
  try {
    all = parse(await readFile(SETTINGS_FILE, 'utf8'));
  } catch (err) {
    fail(`it is not valid YAML${err.linePos ? ` (line ${err.linePos[0].line})` : ''}`);
  }
  // Somebody's flow may have this name.
  if (!all || Array.isArray(all) || typeof all !== 'object' || all.steps) return {};
  for (const name of Object.keys(all)) {
    const meant = closest(name, SETTINGS);
    if (!SETTINGS.includes(name)) fail(`there is no setting "${name}". ${meant ? `Did you mean ${meant}?` : `The settings are ${SETTINGS.join(', ')}`}`);
  }
  const { flows, film, ...texts } = all;
  if (flows !== undefined && !([flows].flat().length && [flows].flat().every(isText))) fail('flows must be a folder, a file or a list of them');
  if (film !== undefined && typeof film !== 'boolean') fail('film must be true or false');
  for (const [name, value] of Object.entries(texts)) if (!isText(value)) fail(`${name} must be a text or a number`);
  return {
    ...(flows !== undefined && { flows: [flows].flat().map(String) }),
    ...(film && { film }),
    ...Object.fromEntries(Object.entries(texts).map(([name, value]) => [name, String(value)])),
  };
}

/**
 * The options and flows of a command with the settings of the project behind them. What the command line says wins.
 * `named` are the flows from there. Returns `{opt, flows, used}`, where `used` names the settings that count here.
 */
export async function withSettings(name, opt, named) {
  const plain = { opt, flows: named, used: [] };
  if (!['run', 'validate'].includes(name)) return plain;
  // An address, a page or steps in the command have nothing to do with the project.
  if (!named.every((flow) => existsSync(flow) && (statSync(flow).isDirectory() || /\.(ya?ml|json)$/i.test(flow)))) return plain;
  const { flows, ...settings } = await readSettings();
  const left = {
    ...settings,
    // Whoever names a flow wants it to run, whatever its tags.
    ...(named.length && { tag: undefined }),
    // The server of this folder is not at the other address.
    ...(opt['base-url'] && { start: undefined }),
    ...(opt.repeat && { retries: undefined }),
    ...((opt.serial || (opt.target && opt.target !== 'browser')) && { parallel: undefined }),
    ...(name === 'validate' && Object.fromEntries(Object.keys(settings).filter((key) => key !== 'tag').map((key) => [key, undefined]))),
  };
  const added = Object.fromEntries(Object.entries(left).filter(([key, value]) => value !== undefined && opt[key] === undefined));
  const takesFlows = !named.length && flows;
  return { opt: { ...added, ...opt }, flows: takesFlows ? flows : named, used: [...(takesFlows ? ['flows'] : []), ...Object.keys(added)] };
}
