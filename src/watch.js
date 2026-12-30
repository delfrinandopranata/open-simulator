import { spawn } from 'node:child_process';
import { readdirSync, statSync, watch } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { EXIT, UsageError } from './errors.js';
import { sleep } from './exec.js';

/** An editor or a build writes several files at once. */
const SETTLE = 300;
/** A file that changes during so many runs in a row is one that the run itself changes. */
const SELF_MADE = 3;
/** More folders than this take the computer a while, and are seldom one project. */
const MAX_FOLDERS = 5_000;
/** Folders of tools, not of the project. */
const SKIPPED = /^(\..+|node_modules|bower_components|vendor|venv|__pycache__|Pods|DerivedData|coverage|open-simulator-(out|proof).*)$/;
/** What programs write while they run, and editors while somebody types. */
const NOISE = /(^\.|~$|\.(log|tmp|temp|swp|swx|pid|lock|db|sqlite3?)$|\.(db|sqlite3?)-\w+$)/i;

/** Tell `onChange` the path of each file that changes in these folders. Returns what ends it. */
export function watchFolders(roots, { skip = [], onChange }) {
  const watchers = new Map();
  const skipped = new Set(skip.map((path) => resolve(path)));
  const forget = (dir) => {
    watchers.get(dir)?.close();
    watchers.delete(dir);
  };
  const add = (dir) => {
    if (watchers.has(dir) || skipped.has(dir)) return;
    if (watchers.size >= MAX_FOLDERS) throw new UsageError(`there are more than ${MAX_FOLDERS} folders in ${process.cwd()} to watch. Start it in the folder of your project`);
    let watcher;
    try {
      watcher = watch(dir, (_, name) => {
        if (!name) return;
        const path = join(dir, String(name));
        if (skipped.has(path)) return;
        const isFolder = statSync(path, { throwIfNoEntry: false })?.isDirectory();
        // What a new folder holds already came before anybody watched it.
        if (isFolder) return void (!SKIPPED.test(basename(path)) && !watchers.has(path) && (add(path), onChange(path)));
        if (!NOISE.test(basename(path))) onChange(path);
      });
    } catch (err) {
      if (['ENOSPC', 'EMFILE'].includes(err.code)) throw new UsageError(`this computer cannot watch so many folders (${err.code}). Start it in a smaller folder`, { cause: err });
      if (['ENOENT', 'EACCES', 'EPERM'].includes(err.code)) return; // gone meanwhile, or not ours
      throw err;
    }
    watcher.on('error', () => forget(dir)); // the folder was deleted
    watchers.set(dir, watcher);
    for (const entry of readdirSync(dir, { withFileTypes: true })) if (entry.isDirectory() && !SKIPPED.test(entry.name)) add(join(dir, entry.name));
  };
  const stop = () => [...watchers.keys()].forEach(forget);
  try {
    roots.forEach((root) => add(resolve(root)));
  } catch (err) {
    stop();
    throw err;
  }
  return stop;
}

/** Run the command in `args` now and after each change, until `signal`. Each run is a program of its own, so that none leaves anything behind. */
export async function runOnChange(args, { bin, flows = [], outDir, signal, log, start = spawn }) {
  const changed = new Set();
  const counts = new Map();
  const own = new Set();
  let wake = () => {};
  const roots = [process.cwd(), ...flows.map((file) => dirname(resolve(file))).filter((dir) => relative(process.cwd(), dir).startsWith('..'))];
  const stop = watchFolders(roots, {
    skip: [outDir],
    onChange: (path) => {
      if (own.has(path)) return;
      changed.add(path);
      wake();
    },
  });
  signal.addEventListener('abort', () => wake(), { once: true });
  const nextChange = () => new Promise((done) => {
    wake = done;
    if (changed.size || signal.aborted) done();
  });
  const nameOf = (path) => relative(process.cwd(), path) || path;
  try {
    while (!signal.aborted) {
      changed.clear();
      const child = start(process.execPath, [bin, ...args], { stdio: 'inherit' });
      const end = () => child.kill('SIGTERM');
      signal.addEventListener('abort', end, { once: true });
      const code = await new Promise((done, fail) => child.once('error', fail).once('exit', done));
      signal.removeEventListener('abort', end);
      if (signal.aborted) break;
      if (code === EXIT.unavailable) return code; // no edit gives this machine another simulator
      for (const path of counts.keys()) if (!changed.has(path)) counts.delete(path);
      for (const path of changed) {
        counts.set(path, (counts.get(path) ?? 0) + 1);
        if (counts.get(path) < SELF_MADE) continue;
        own.add(path);
        changed.delete(path);
        log(`${nameOf(path)} changes during every run, so it is not watched any more`);
      }
      if (!changed.size) log('\nWaiting for a change. Ctrl-C ends it');
      await nextChange();
      if (!signal.aborted) await sleep(SETTLE);
      if (!signal.aborted) log(`\n↻ ${[...changed].slice(0, 3).map(nameOf).join(', ')}${changed.size > 3 ? ` and ${changed.size - 3} more` : ''} changed`);
    }
    return EXIT.cancelled;
  } finally {
    stop();
  }
}
