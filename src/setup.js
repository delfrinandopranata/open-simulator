import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WORKFLOW } from './cloud.js';
import { findBrowser } from './drivers/installed.js';
import { UsageError } from './errors.js';
import { exec } from './exec.js';
import { ENGINES } from './targets.js';

const PLAYWRIGHT = join(dirname(createRequire(import.meta.url).resolve('playwright-core/package.json')), 'cli.js');

/**
 * Make a browser ready. Where nothing can be downloaded, as in many containers of coding agents, one that is
 * there already does as well. Returns its path in that case.
 */
export async function setupBrowser(engine, options = {}) {
  try {
    await installBrowser(engine, options);
  } catch (err) {
    if (err instanceof UsageError || options.signal?.aborted) throw err;
    const found = findBrowser(engine);
    if (!found || (await startProblem(engine))) throw err;
    return found;
  }
}

/** Why a browser does not start, or null. */
async function startProblem(engine) {
  const { BrowserDriver } = await import('./drivers/browser.js');
  const driver = new BrowserDriver({ engine });
  try {
    await driver.start();
    return null;
  } catch (err) {
    return err.message.split('\n')[0];
  } finally {
    await driver.stop();
  }
}

/** How long each try to download system libraries may take, in seconds. What it got stays for the next one. */
const LIBRARY_TIMES = [90, 180, 300];

/** Where GitHub's machines list Ubuntu's servers, the one of Azure first. */
const MIRRORS = '/etc/apt/apt-mirrors.txt';

/**
 * Download the system libraries of a browser without installing them, which may be stopped at any time.
 * Ubuntu's servers sometimes stop sending in the middle, and a new connection mostly works.
 * Returns whether all of them are installed already.
 */
async function fetchLibraries(engine, { signal, onStatus, cli, libraryTimes, mirrors }) {
  const missing = async () => {
    const { stdout } = await exec(process.execPath, [cli, 'install-deps', engine, '--dry-run'], { check: false, signal });
    if (/^All system dependencies are installed/m.test(stdout)) return [];
    return /^Missing system dependencies/m.test(stdout) ? [...stdout.matchAll(/^ {2}(\S+)$/gm)].map((m) => m[1]) : undefined;
  };
  const root = process.getuid() === 0 ? [] : ['sudo', '-n'];
  // apt asks the next server only when the first one refuses, not when it stands still. Only on GitHub's machines, which are thrown away.
  const leaveOutFirstServer = async () => {
    if (process.env.RUNNER_ENVIRONMENT !== 'github-hosted') return;
    const servers = (await readFile(mirrors, 'utf8').catch(() => '')).split('\n').filter((line) => line.trim());
    if (servers.length < 2) return;
    const [cmd, ...args] = [...root, 'sed', '-i', '1d', mirrors];
    const { code } = await exec(cmd, args, { check: false, signal });
    if (code === 0) onStatus(`Leaving out ${servers[0].split(/\s/)[0]}, asking ${servers[1].split(/\s/)[0]}`);
  };
  const apt = async (...args) => {
    // `timeout` runs as root too, so that it can stop what we cannot.
    for (const [i, seconds] of libraryTimes.entries()) {
      const [cmd, ...rest] = [...root, 'timeout', '-k', '5', String(seconds), 'apt-get', '-o', 'Acquire::http::Timeout=20', '-o', 'Acquire::Retries=3', ...args];
      const { code } = await exec(cmd, rest, { check: false, signal, timeout: (seconds + 30) * 1_000 });
      if (code === 0) return;
      if (i + 1 === libraryTimes.length) return;
      onStatus(`The download of system libraries for ${engine} got stuck. Trying again (${i + 2} of ${libraryTimes.length})`);
      await leaveOutFirstServer();
    }
  };
  if ((await missing())?.length === 0) return true;
  await apt('update');
  const names = await missing();
  if (names?.length) await apt('install', '-y', '--no-install-recommends', '--download-only', ...names);
  return false;
}

/** A download that stops moving is started again, because the next one mostly works. */
async function installBrowser(engine, { signal, onStatus = () => {}, idle = 2 * 60_000, attempts = 3, cli = PLAYWRIGHT, libraryTimes = LIBRARY_TIMES, mirrors = MIRRORS } = {}) {
  if (!ENGINES.includes(engine)) throw new UsageError(`unknown engine "${engine}". Use ${ENGINES.join(', ')}`);
  // System libraries need root, which CI machines and most agent containers have.
  const withDeps = process.platform === 'linux' && (process.env.CI || process.getuid() === 0);
  // On its own, because stopping a package manager halfway can leave it locked.
  if (withDeps) {
    const ready = await fetchLibraries(engine, { signal, onStatus, cli, libraryTimes, mirrors }).catch((err) => {
      // Such as a system without apt. The installation itself says what is wrong.
      if (signal?.aborted) throw err;
    });
    if (!ready) await exec(process.execPath, [cli, 'install-deps', engine], { timeout: 15 * 60_000, signal });
  }
  for (let attempt = 1; ; attempt++) {
    try {
      // Its progress is how we know that it moves.
      return await exec(process.execPath, [cli, 'install', engine], { timeout: 15 * 60_000, idle, signal, env: { PLAYWRIGHT_DOWNLOAD_NO_PROGRESS: '' } });
    } catch (err) {
      if (err.code !== 'stuck' || attempt === attempts) throw err;
      onStatus(`The download of ${engine} got stuck. Trying again (${attempt + 1} of ${attempts})`);
    }
  }
}

// Templates that earlier versions wrote. A file with one of these hashes has no changes of the user's own.
const EARLIER_TEMPLATES = [
  '97287752f6bd2fa0c7d2f3b0f7fd42a59397667f299719655bc1c95144828b5a',
  'ef2576c3914380ab32df45fd2c80620d8d4310f1c89cf457bef151acaeb5e13a',
  '8e17d0ce62dd7e1694ebd1a8243da2a4ab86de3d2dcf9bb96bfd71da53643694',
];
const hash = (text) => createHash('sha256').update(text.replaceAll('\r\n', '\n')).digest('hex');

/** The folder that holds the whole repository, or `cwd` when there is none. A worktree has a file named .git. */
function repositoryRoot(cwd) {
  for (let dir = resolve(cwd); ; dir = dirname(dir)) {
    if (existsSync(join(dir, '.git'))) return dir;
    if (dir === dirname(dir)) return cwd;
  }
}

/**
 * Add the workflow to the repository that holds `cwd`, in its top folder, the
 * only place where GitHub reads workflows. A file that is already there is
 * only replaced with `upgrade`, and only when the user never changed it.
 */
export async function init(cwd, { upgrade = false } = {}) {
  const file = join(repositoryRoot(cwd), '.github', 'workflows', WORKFLOW);
  const template = await readFile(fileURLToPath(new URL('../templates/open-simulator.yml', import.meta.url)), 'utf8');
  let state = 'created';
  if (existsSync(file)) {
    const old = await readFile(file, 'utf8');
    if (hash(old) === hash(template)) return { file, created: false, state: 'current' };
    if (!EARLIER_TEMPLATES.includes(hash(old))) return { file, created: false, state: 'edited' };
    if (!upgrade) return { file, created: false, state: 'outdated' };
    state = 'upgraded';
  }
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, template);
  return { file, created: state === 'created', state };
}

/** What this machine can run by itself. */
export async function doctor() {
  const has = (cmd, args) => exec(cmd, args).then(() => true, () => false);
  const mac = process.platform === 'darwin';
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
  return {
    chromium: await startProblem('chromium'),
    webkit: await startProblem('webkit'),
    firefox: await startProblem('firefox'),
    android: !sdk ? 'needs the Android SDK, and ANDROID_HOME with its folder' : mac || existsSync('/dev/kvm') ? null : 'no /dev/kvm on this machine',
    ios: !mac
      ? 'needs macOS'
      : !(await has('xcrun', ['simctl', 'help']))
        ? 'Xcode is missing'
        : (await has('axe', ['--version'])) ? null : 'run: brew install cameroncooke/axe/axe',
  };
}
