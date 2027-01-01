import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { UsageError } from './errors.js';

/** What a run of several flows leaves in its report folder: how many seconds each flow took. */
export const TIMES_FILE = 'times.json';

const isRight = (times) => Boolean(times) && typeof times === 'object' && !Array.isArray(times) && Object.values(times).every((time) => typeof time === 'number' && Number.isFinite(time) && time >= 0);

/** The seconds of each flow, by its name, from the file of `--times`. */
export async function readTimes(file) {
  let times;
  try {
    times = JSON.parse(await readFile(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') throw new UsageError(`--times: no such file: ${file}. A run of several flows writes ${TIMES_FILE} into its report folder. Copy it from there`);
  }
  if (!isRight(times)) throw new UsageError(`--times: ${file} does not hold the seconds of each flow, as ${TIMES_FILE} in a report folder does`);
  return new Map(Object.entries(times));
}

/** How long each of these flows takes, and which are not in the file. A new one counts as much as the middle of the others. */
export function expected(names, times) {
  const known = names.filter((name) => times.has(name)).map((name) => times.get(name)).sort((a, b) => a - b);
  const middle = known[Math.floor(known.length / 2)] ?? 1;
  return { seconds: names.map((name) => times.get(name) ?? middle), middle, missing: names.filter((name) => !times.has(name)) };
}

/** The places of the longest first. Those that take the same time stay in their order. */
const longestFirst = (seconds) => seconds.map((_, i) => i).sort((a, b) => seconds[b] - seconds[a] || a - b);

/**
 * The part of `items` that `part` of `parts` machines takes, so that all of them need about the same time: the longest first, each to the
 * machine with the least to do. Every machine comes to the same shares by itself. They stay in their order.
 */
export function fairShare(items, seconds, part, parts) {
  const machines = Array.from({ length: parts }, () => ({ total: 0, places: [] }));
  for (const i of longestFirst(seconds)) {
    const free = machines.reduce((least, each) => (each.total < least.total || (each.total === least.total && each.places.length < least.places.length) ? each : least));
    free.total += seconds[i];
    free.places.push(i);
  }
  const { places, total } = machines[part - 1];
  return { share: places.sort((a, b) => a - b).map((i) => items[i]), total };
}

/** The order to start runs in, so that no long one is left for the end. `needs[i]` are the places of those that have to come before run i. */
export function startOrder(seconds, needs) {
  const order = new Set();
  const add = (i) => {
    if (order.has(i)) return;
    needs[i].forEach(add);
    order.add(i);
  };
  longestFirst(seconds).forEach(add);
  return [...order];
}

/** Write how long each flow took. Several runs of one count with their mean. One that failed may have stopped early, so it keeps the time that `dir` has of it. None takes no time at all. */
export async function writeTimes(dir, done, names) {
  const before = await readFile(join(dir, TIMES_FILE), 'utf8').then(JSON.parse).catch(() => undefined);
  const times = isRight(before) ? before : {};
  const all = {};
  for (const name of [...new Set(names)].sort()) {
    const took = done.filter((run) => (run.of ?? run.name) === name && run.report.ok && run.report.ms > 0).map((run) => run.report.ms);
    const seconds = took.length ? Math.max(0.1, Math.round(took.reduce((sum, ms) => sum + ms, 0) / took.length / 100) / 10) : Object.hasOwn(times, name) ? times[name] : undefined;
    if (seconds !== undefined) all[name] = seconds;
  }
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, TIMES_FILE), `${JSON.stringify(all, null, 2)}\n`);
}
