import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, join, relative, resolve } from 'node:path';
import { UsageError } from './errors.js';
import { clearJunit } from './junit.js';
import { clearReport } from './runner.js';
import { clearTries } from './tries.js';
import { VERSION } from './version.js';

/** What a run with `--shard` notes beside its reports, so that `merge` can tell whether all of them are there. */
const FILE = 'part.json';

async function readPart(dir) {
  let part;
  try {
    part = JSON.parse(await readFile(join(dir, FILE), 'utf8'));
  } catch {
    return undefined;
  }
  const isName = (name) => typeof name === 'string' && name !== '' && name !== '..' && name !== '.' && basename(name) === name && !name.includes('\\');
  const isCount = (n) => Number.isInteger(n) && n >= 0;
  const isRight = part?.program === 'open-simulator' && [part.part, part.parts, part.times, part.planned].every(isCount) && part.part >= 1 && part.part <= part.parts && part.times >= 1 && Array.isArray(part.flows) && part.flows.every((f) => isName(f?.name));
  return isRight ? { ...part, dir } : undefined;
}

/** Note which flows this part has to run. `planned` counts the runs of all parts. */
export async function writePart(dir, { shard, times, planned, flows }) {
  const [part, parts] = shard.split('/').map(Number);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, FILE), JSON.stringify({ program: 'open-simulator', version: VERSION, part, parts, times, planned, flows: flows.map(({ name, of, at }) => ({ name, of, at })) }, null, 2));
}

/** Remove the note of an earlier run. */
export async function clearPart(dir) {
  if (await readPart(dir)) await rm(join(dir, FILE), { force: true });
}

/** The parts in these folders, or in the folders right in them, as an artifact download leaves them. */
async function partsIn(folders) {
  const found = [];
  for (const folder of folders) {
    const entries = await readdir(folder, { withFileTypes: true }).catch(() => {
      throw new UsageError(`no such folder: ${folder}`);
    });
    const own = await readPart(folder);
    const inside = own ? [own] : (await Promise.all(entries.filter((e) => e.isDirectory()).map((e) => readPart(join(folder, e.name))))).filter(Boolean);
    if (!inside.length) throw new UsageError(`${folder} holds no part of a run. Pass the report folders of run --shard, or the folder that they are in`);
    found.push(...inside);
  }
  return found.sort((a, b) => a.part - b.part);
}

function checkParts(found) {
  const [first] = found;
  for (const [i, part] of found.entries()) {
    if (part.parts !== first.parts || part.times !== first.times || part.planned !== first.planned) throw new UsageError(`${first.dir} and ${part.dir} are parts of different runs`);
    if (found[i - 1]?.part === part.part) throw new UsageError(`${found[i - 1].dir} and ${part.dir} are both part ${part.part} of ${part.parts}. Pass each part once`);
  }
}

/**
 * Bring the reports of all parts of a run together in `outDir`, in the order that one machine would run them in.
 * Returns `{runs, missing, parts, planned, times}`: `runs` holds `{name, of, report}`, without a report for a flow that never ran,
 * and `missing` the numbers of the parts that are not there.
 */
export async function mergeParts(folders, outDir) {
  const found = await partsIn(folders);
  checkParts(found);
  const isInside = (path, folder) => !relative(resolve(folder), resolve(path)).startsWith('..');
  for (const { dir } of found) if (isInside(outDir, dir) || resolve(outDir) === resolve(dir)) throw new UsageError(`${outDir} is one of the parts. Pass --out <dir> to write the whole report to another folder`);
  const { parts, planned, times } = found[0];
  const runs = found
    .flatMap(({ dir, part, flows }) => flows.map(({ name, of, at }, i) => ({ name, of, from: join(dir, name), part, at: at ?? Math.floor(i / times) * parts + part - 1 })))
    .sort((a, b) => a.at - b.at);
  // Then another flow ran in none of them.
  for (const run of runs) {
    const other = runs.find((each) => each.name === run.name);
    if (other !== run) throw new UsageError(`${run.name} ran in part ${other.part} and in part ${run.part}. All parts need the same flows and the same file for --times`);
  }
  // Only now, because a wrong folder must lose nothing.
  await clearJunit(outDir);
  await clearPart(outDir);
  await clearReport(outDir);
  for (const run of runs) {
    await clearReport(join(outDir, run.name));
    await clearTries(join(outDir, run.name));
    const report = await readFile(join(run.from, 'report.json'), 'utf8').then(JSON.parse).catch(() => undefined);
    if (typeof report?.ok !== 'boolean' || !Array.isArray(report.steps)) continue;
    run.report = report;
    await cp(run.from, join(outDir, run.name), { recursive: true });
  }
  const missing = Array.from({ length: parts }, (_, i) => i + 1).filter((part) => !found.some((f) => f.part === part));
  return { runs: runs.map(({ name, of, report }) => ({ name, of, report })), missing, parts, planned, times };
}
