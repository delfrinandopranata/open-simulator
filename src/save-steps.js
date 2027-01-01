/** What an agent did by hand, as a flow file that anybody can run again. */
import { existsSync, realpathSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { UsageError } from './errors.js';
import { parseFlow } from './flow.js';
import { toYaml } from './others.js';

const SCHEMA = '# yaml-language-server: $schema=https://raw.githubusercontent.com/delfrinandopranata/open-simulator/v1/flow.schema.json\n';
const CHECKS = /^(assert|waitFor$|compare$|check$)/;

/** The steps of `given` that passed, as they were written. A `run` step counts only if all of its steps passed. */
export function passedSteps(given, report) {
  if (report.ok || report.failedStep === undefined) return given;
  let end = 0;
  return given.filter((step) => (end += parseFlow(JSON.stringify([step])).steps.length) < report.failedStep);
}

const nameOf = (step) => (typeof step === 'string' ? step : Object.keys(step)[0]);

/** What somebody should know about these steps before they become a test. */
export function adviceFor(steps) {
  const typed = steps.filter((step) => step.type !== undefined && !step.type?.secret).length;
  const byPlace = steps.filter((step) => Object.values(step).some((value) => value?.x !== undefined)).length;
  const here = steps.filter((step) => Object.values(step).flatMap((value) => [value, value?.url, value?.path, value?.file]).some((path) => typeof path === 'string' && path.length > 1 && isAbsolute(path) && existsSync(path))).length;
  return [
    !CHECKS.test(nameOf(steps.at(-1))) && 'It does not end with a check. Add one that says what has to be on screen then, such as {"assertVisible":"Thank you"}, or it also passes when the last tap did nothing.',
    typed && `The file holds the text of ${typed === 1 ? 'a type step' : `${typed} type steps`} as it was typed. For a password use {"type":{"secret":"name","into":"Password"}} instead, before anybody commits it.`,
    here && `${here === 1 ? 'A step names a file' : `${here} steps name files`} by a path that only this computer has. Write it from the folder of the project, such as dist/index.html.`,
    byPlace && `${byPlace === 1 ? 'A step goes' : `${byPlace} steps go`} by x and y, which breaks when the layout changes. Name what is there instead, if it has a text or an id.`,
  ].filter(Boolean);
}

/** The part of the path that exists, with its links followed. */
function realOf(path) {
  try {
    return realpathSync(path);
  } catch {
    return dirname(path) === path ? path : resolve(realOf(dirname(path)), relative(dirname(path), path));
  }
}

/** Write a flow into the folder that the agent works in, and nowhere else. Returns its text. */
export async function saveFlow(file, flow, { replace = false, folder = process.cwd() } = {}) {
  if (!/\.ya?ml$/i.test(file)) throw new UsageError('file must end with .yaml, such as tests/checkout.yaml');
  const path = resolve(folder, file);
  const inside = relative(realOf(folder), realOf(path));
  if (!inside || inside.startsWith('..') || isAbsolute(inside)) throw new UsageError(`file must be in the folder that this server works in, ${folder}`);
  const text = SCHEMA + toYaml(JSON.stringify(flow));
  parseFlow(text);
  await mkdir(dirname(path), { recursive: true });
  try {
    await writeFile(path, text, { flag: replace ? 'w' : 'wx' });
  } catch (err) {
    if (err.code === 'EEXIST') throw new UsageError(`${file} exists already. Choose another name, or pass "replace": true`);
    throw err;
  }
  return text;
}
