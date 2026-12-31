import { mkdir, readdir, rename, rmdir } from 'node:fs/promises';
import { join } from 'node:path';
import { failureOf } from './repeat.js';
import { writeReport } from './report.js';
import { clearReport, reportFiles } from './runner.js';

/** Where the report of a try that failed goes, inside the folder of the flow. */
const OWN = /^try-\d+$/;

/** Move the report of try `n` out of the way of the next one. Returns what the last report says about it. */
export async function keepTry(dir, n, report) {
  const folder = `try-${n}`;
  await mkdir(join(dir, folder), { recursive: true });
  for (const name of await reportFiles(dir)) await rename(join(dir, name), join(dir, folder, name)).catch((err) => err.code === 'ENOENT' || Promise.reject(err));
  return { folder, ...failureOf(report) };
}

/** Remove the tries of an earlier run. */
export async function clearTries(dir) {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const { name } of entries.filter((e) => e.isDirectory() && OWN.test(e.name))) {
    await clearReport(join(dir, name));
    await rmdir(join(dir, name)).catch(() => {}); // It holds something of somebody else.
  }
}

/** Say in the report of the last try how the ones before it ended. */
export async function addTries(dir, report, tries) {
  if (!tries.length) return;
  report.earlierTries = tries;
  await writeReport(dir, report);
}

/** The flows that passed, but not at once, in the form of `writeOverview`. `done` holds `{name, report}`. */
export const unsteady = (done) =>
  done
    .filter(({ report }) => report.ok && report.earlierTries?.length)
    .map(({ name, report: { earlierTries } }) => ({
      verdict: `${name} is not reliable: it passed only on try ${earlierTries.length + 1}`,
      reasons: earlierTries.map(({ step, action, error }, i) => `try ${i + 1}${step ? `, step ${step}, ${action}` : ''}: ${error}`),
    }));
