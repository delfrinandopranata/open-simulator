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

/** A download that stops moving is started again, because the next one mostly works. */
async function installBrowser(engine, { signal, onStatus = () => {}, idle = 2 * 60_000, attempts = 3, cli = PLAYWRIGHT } = {}) {
  if (!ENGINES.includes(engine)) throw new UsageError(`unknown engine "${engine}". Use ${ENGINES.join(', ')}`);
  // System libraries need root, which CI machines and most agent containers have.
  const withDeps = process.platform === 'linux' && (process.env.CI || process.getuid() === 0);
  // On its own, because stopping a package manager halfway can leave it locked.
  if (withDeps) await exec(process.execPath, [cli, 'install-deps', engine], { timeout: 15 * 60_000, signal });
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
    android: !sdk ? 'ANDROID_HOME is not set' : mac || existsSync('/dev/kvm') ? null : 'no /dev/kvm on this machine',
    ios: !mac
      ? 'needs macOS'
      : !(await has('xcrun', ['simctl', 'help']))
        ? 'Xcode is missing'
        : (await has('axe', ['--version'])) ? null : 'run: brew install cameroncooke/axe/axe',
  };
}
