/** Several flows in the cloud at the same time, each on a machine of its own. */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { cancelCloudRuns, collectCloudRun, startCloudRun, stoppedWaiting } from './cloud.js';
import { CancelledError, EXIT, UsageError } from './errors.js';
import { sleep } from './exec.js';
import { together } from './repeat.js';
import { clearReport } from './runner.js';

/** GitHub gives 20 free machines at a time, 5 of them Macs, and lets the others wait. */
export const MOST_CLOUD_RUNS = 50;
/** How many runs are looked at at the same time. The others go on meanwhile. */
const LANES = 10;
/** GitHub asks for a second between requests that start something. */
const START_GAP = 1000;
const FILE = 'cloud.json';

/** The runs that `cloud` left in this folder, as `{repo, runs}`, each run with its `{name, id, target}`. */
export async function readCloudRuns(dir) {
  const text = await readFile(join(dir, FILE), 'utf8').catch(() => undefined);
  if (text === undefined) return undefined;
  const isName = (name) => typeof name === 'string' && name !== '' && !/^\.\.?$/.test(name) && basename(name) === name && !name.includes('\\');
  try {
    const noted = JSON.parse(text);
    if (typeof noted.repo === 'string' && noted.runs.length && noted.runs.every((run) => isName(run.name) && (typeof run.id === 'string' || run.error))) return noted;
  } catch {
    // Said below.
  }
  throw new UsageError(`${join(dir, FILE)} is not what the command cloud writes`);
}

/**
 * Start a run for each of `requests`, which have a `name`, for one of several runs of a flow the name `of` that flow, and what `startCloudRun` takes. Notes them in `dir`, so that they can be
 * collected later. When the first one does not start, neither would the others. Returns `{repo, runs}`.
 */
export async function startCloudRuns(requests, { dir, signal, onStatus }) {
  const said = new Set();
  const runs = [];
  let repo;
  await mkdir(dir, { recursive: true });
  for (const { name } of requests) await clearReport(join(dir, name));
  try {
    for (const { name, of, ...request } of requests) {
      if (runs.length) await sleep(Number(process.env.OPEN_SIMULATOR_POLL_MS ?? START_GAP), signal);
      try {
        const { id, target, repo: where } = await startCloudRun({
          ...request,
          signal,
          // What holds for all of them is said once.
          onStatus: (line) => {
            if (!line.startsWith('note: ')) onStatus(`${name}: ${line}`);
            else if (!said.has(line)) onStatus(line);
            said.add(line);
          },
        });
        repo = where;
        runs.push({ name, ...(of && { of }), id, target });
      } catch (err) {
        if (signal?.aborted || !runs.length) throw err;
        onStatus(`${name}: ${err.message}`);
        runs.push({ name, ...(of && { of }), error: err.message });
      }
      await writeFile(join(dir, FILE), `${JSON.stringify({ repo, runs }, null, 2)}\n`);
    }
  } catch (err) {
    if (runs.length && !stoppedWaiting(signal)) await stopRuns(repo, runs);
    throw err;
  }
  return { repo, runs };
}

const stopRuns = async (repo, runs) => {
  const ids = runs.map((run) => run.id).filter(Boolean);
  if (ids.length) await cancelCloudRuns(repo, ids).catch(() => {});
};

/**
 * Wait for all of these runs, and save each report in a folder of its name. Returns `{name, report, code}` for each in their order.
 * One that has not finished after `waitMs` has a report with `pending`. When the caller gives up, `cancel` stops the machines too.
 */
export async function collectCloudRuns({ repo, runs }, { dir, waitMs, cancel, signal, onStatus, onResult = () => {} }) {
  const results = [];
  const failed = (error, code) => ({ report: { ok: false, error: { message: error } }, code });
  await together(runs, LANES, signal, async ({ name, id, target, error }, i) => {
    if (error) {
      results[i] = { name, ...failed(error, EXIT.cloud) };
      return;
    }
    try {
      const report = await collectCloudRun({ id, repo, target, outDir: join(dir, name), waitMs, signal, onStatus: (line) => onStatus(`${name}: ${line}`) });
      if (!report.pending) await onResult(name, report);
      results[i] = { name, report, code: report.pending ? EXIT.pending : report.ok ? EXIT.ok : EXIT.failed };
    } catch (err) {
      if (signal.aborted) return;
      onStatus(`${name}: ${err.message}`);
      results[i] = { name, ...failed(err.message, err.exitCode ?? EXIT.failed) };
    }
  });
  if (signal.aborted && cancel && !stoppedWaiting(signal)) await stopRuns(repo, runs.filter((_, i) => !results[i]));
  if (signal.aborted) throw new CancelledError('cancelled');
  return results;
}
