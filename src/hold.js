import { createHash } from 'node:crypto';
import { accessSync, constants, linkSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { UsageError } from './errors.js';

function isRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM'; // of another user
  }
}

/**
 * Keep something for this process, under a name that all runs on this computer share. Returns `{release}`, or `{holder}` with
 * the process that has it. What a killed run held is free.
 */
export function claim(name) {
  const mark = join(tmpdir(), `open-simulator-${createHash('sha256').update(name).digest('hex').slice(0, 16)}.pid`);
  const own = `${mark}.${process.pid}`;
  try {
    writeFileSync(own, String(process.pid));
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        linkSync(own, mark); // fails if it exists, and never shows a mark without its number
        return { release: () => rmSync(mark, { force: true }) };
      } catch (err) {
        if (err.code !== 'EEXIST') throw err;
        const holder = Number(readFileSync(mark, 'utf8'));
        if (isRunning(holder)) return { holder };
        rmSync(mark, { force: true }); // of a run that was killed
      }
    }
  } catch {
    // A machine that cannot keep such marks can still run flows.
  } finally {
    rmSync(own, { force: true });
  }
  return { release: () => {} };
}

/**
 * Make a report folder and keep it for this process, because two runs in one folder delete each other's screenshots and
 * leave the report of only one. Returns a function that gives the folder back. The mark is not in the folder
 * itself, which people upload and commit.
 * With `ignored`, a folder that is new tells git to leave it alone. Tailwind goes by that too: it reads every page in a
 * project, so each new report changed the styles of the app under test while other flows were running.
 */
export function holdFolder(dir, { ignored = false } = {}) {
  // Found out now, and not after a simulator took minutes to start.
  try {
    const isNew = mkdirSync(dir, { recursive: true });
    accessSync(dir, constants.W_OK);
    if (isNew && ignored) writeFileSync(join(dir, '.gitignore'), '# Made by open-simulator. Delete this file to commit the reports.\n*\n');
  } catch (err) {
    throw new UsageError(`cannot write the report to ${dir}: ${err.message}. Pass --out <dir> to use another folder`, { cause: err });
  }
  const { release, holder } = claim(resolve(dir));
  if (holder) throw new UsageError(`another run (process ${holder}) is writing its report to ${dir}. Pass --out <dir> to use another folder`);
  return release;
}
