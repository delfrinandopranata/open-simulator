import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { swipePoints } from '../elements.js';
import { UnavailableError } from '../errors.js';
import { exec, sleep } from '../exec.js';
import { IOS_KEYS as KEYS } from '../targets.js';

const BOOT_TIMEOUT = 10 * 60_000;
// The first simulator command on a fresh cloud Mac can take minutes, because macOS starts its services then.
const COMMAND_TIMEOUT = 5 * 60_000;

// macOS writes the report a few seconds after the app is gone, and later on a slow Mac.
const CRASH_REPORT_TIMEOUT = 30_000;
const LAUNCH_CHECK = 1_000;
const LOG_LINES = 100;
// What Swift and Objective-C print right before they end an app.
const LAST_WORDS = /Fatal error|Precondition failed|Assertion failed|Terminating app due to/;

const isRunning = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
};

/** The process and the reason in a macOS crash report: a line of JSON about the file, then the report as JSON. */
export function parseCrash(ips) {
  const { pid, exception, termination, asi } = JSON.parse(ips.slice(ips.indexOf('\n') + 1));
  // What the app said last, such as "Demo/App.swift:12: Fatal error: no user".
  const said = Object.values(asi ?? {}).flat().filter((line) => typeof line === 'string' && line.trim());
  const kind = [exception?.type, exception?.signal && `(${exception.signal})`].filter(Boolean).join(' ') || termination?.indicator;
  return { pid, reason: [...said, kind].filter(Boolean).join('; ') };
}

const versionOf = (runtime) => runtime.match(/iOS-(\d+)-(\d+)/)?.slice(1).map(Number) ?? [0, 0];

/** Pick the named device, or the iPhone on the newest iOS. A booted one wins. */
export function pickSimulator(list, name) {
  const all = Object.entries(list.devices)
    .filter(([runtime]) => runtime.includes('.iOS-'))
    .flatMap(([runtime, devices]) => devices.map((d) => ({ ...d, version: versionOf(runtime) })))
    .filter((d) => d.isAvailable && (name ? d.name === name || d.udid === name : d.name.startsWith('iPhone')))
    .sort(
      (a, b) =>
        (b.state === 'Booted') - (a.state === 'Booted') || b.version[0] - a.version[0] || b.version[1] - a.version[1],
    );
  if (!all.length) throw new Error(name ? `no iOS simulator named "${name}"` : 'no iPhone simulator is installed');
  return all[0];
}

export function parseAxe(json) {
  const out = [];
  const visit = (node) => {
    const f = node.frame ?? {};
    out.push({
      text: String(node.AXLabel || node.AXValue || node.title || ''),
      id: String(node.AXUniqueId || ''),
      role: String(node.type || ''),
      x: f.x ?? 0,
      y: f.y ?? 0,
      width: f.width ?? 0,
      height: f.height ?? 0,
    });
    (node.children ?? []).forEach(visit);
  };
  [json].flat().forEach(visit);
  return out;
}

export class IosDriver {
  target = 'ios';
  /** Where the time goes, because a slow Mac is the usual reason for a failure. */
  timings = {};
  // Free cloud Macs draw the iPhone without a graphics card: a tap can take over 30 seconds to show its result.
  patience = 2 * 60_000;
  /** The app that the flow opened last, as `{name, pid, since, errors}`. */
  #app;
  /** The files with what the apps print to standard error. */
  #printed = [];
  /** The same, also after it crashed. */
  #last;

  constructor({ device } = {}) {
    this.wanted = device;
  }

  simctl(args, options) {
    return exec('xcrun', ['simctl', ...args], { timeout: COMMAND_TIMEOUT, ...options });
  }

  axe(args, options) {
    return exec('axe', [...args, '--udid', this.udid], { timeout: COMMAND_TIMEOUT, ...options });
  }

  async #timed(name, work) {
    const started = Date.now();
    try {
      return await work();
    } finally {
      this.timings[name] = Date.now() - started;
    }
  }

  async start() {
    if (process.platform !== 'darwin') {
      throw new UnavailableError('Apple ships the iOS simulator for macOS only. Use: open-simulator cloud, or a browser with device "iPhone 17"');
    }
    await this.#timed('axeMs', () => exec('axe', ['--version'], { timeout: COMMAND_TIMEOUT })).catch(() => {
      throw new UnavailableError('axe is missing. Run: brew install cameroncooke/axe/axe');
    });
    const { stdout } = await this.simctl(['list', 'devices', 'available', '-j']);
    const sim = pickSimulator(JSON.parse(stdout), this.wanted);
    this.udid = sim.udid;
    this.device = `${sim.name}, iOS ${sim.version.join('.')}`;
    this.startedHere = sim.state !== 'Booted';
    await this.#timed('bootMs', () => this.simctl(['bootstatus', this.udid, '-b'], { timeout: BOOT_TIMEOUT }));
    await this.#timed('homeScreenMs', () => this.#waitForHome());
  }

  /** iOS reports that it booted while it is still too busy to open apps. Its home screen shows when it is ready. */
  async #waitForHome() {
    const deadline = Date.now() + BOOT_TIMEOUT;
    for (;;) {
      const elements = await this.elements().catch(() => []);
      if (elements.filter((e) => e.text && e.width).length > 1) return;
      if (Date.now() > deadline) throw new Error('the iOS home screen did not open in time');
      await sleep(2000);
    }
  }

  async stop() {
    if (this.startedHere) await this.simctl(['shutdown', this.udid], { check: false });
    for (const file of this.#printed.splice(0)) await rm(file, { force: true });
  }

  /** Returns the name to launch the app by. */
  async install(path) {
    if (!path.endsWith('.zip')) {
      await this.simctl(['install', this.udid, path]);
      const { code, stdout } = await exec('plutil', ['-extract', 'CFBundleIdentifier', 'raw', join(path, 'Info.plist')], { check: false });
      return code === 0 ? stdout.trim() : undefined;
    }
    const dir = await mkdtemp(join(tmpdir(), 'open-simulator-'));
    try {
      await exec('ditto', ['-x', '-k', path, dir]);
      const app = (await readdir(dir)).find((f) => f.endsWith('.app'));
      if (!app) throw new Error(`${path} has no .app at its top level`);
      return await this.install(join(dir, app));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  /** With `fresh`, the app starts as if it was just installed: without its files, settings and permissions. */
  async launch(app, { fresh = false } = {}) {
    if (fresh) await this.#forget(app);
    this.#app = undefined;
    const since = Date.now();
    // simctl puts this file inside the data folder of the simulator, whatever the path.
    const name = `/tmp/open-simulator-${since}.txt`;
    const errors = join(homedir(), 'Library', 'Developer', 'CoreSimulator', 'Devices', this.udid, 'data', name);
    this.#printed.push(errors);
    const { stdout } = await this.#timed('lastLaunchMs', () =>
      this.simctl(['launch', '--terminate-running-process', `--stderr=${name}`, this.udid, app]),
    );
    const pid = Number(stdout.match(/:\s*(\d+)\s*$/)?.[1]);
    if (!pid) return;
    this.#app = this.#last = { name: app, pid, since, errors };
    await sleep(LAUNCH_CHECK);
    const crash = await this.takeCrash();
    if (crash) throw new Error(`${app} closed right after it opened: ${crash.text}`);
  }

  async #forget(app) {
    await this.simctl(['terminate', this.udid, app], { check: false });
    const { stdout } = await this.simctl(['get_app_container', this.udid, app, 'data']);
    const data = stdout.trim();
    // Only ever a folder of this app in this simulator.
    if (!data.includes(`/${this.udid}/data/Containers/Data/Application/`)) throw new Error(`could not find the data of ${app}`);
    for (const name of await readdir(data)) {
      // The app expects its standard folders, and iOS keeps its own notes in the hidden file.
      if (name.startsWith('.')) continue;
      for (const inner of await readdir(join(data, name)).catch(() => [])) await rm(join(data, name, inner), { recursive: true, force: true });
    }
    // iOS remembers settings after their file is gone.
    await this.simctl(['spawn', this.udid, 'defaults', 'delete', app], { check: false });
    await this.simctl(['privacy', this.udid, 'reset', 'all', app]);
  }

  /** What the app that was opened last wrote to the log. */
  async logs(app = this.#last?.name) {
    if (!this.#last || app !== this.#last.name) throw new Error('logs needs an app that this flow launched');
    const { pid, since } = this.#last;
    // Apple's own frameworks log hundreds of lines for one tap. NSLog comes from Foundation.
    const own = `processIdentifier == ${pid} AND (senderImagePath CONTAINS ".app/" OR senderImagePath ENDSWITH "/Foundation")`;
    const minutes = Math.ceil((Date.now() - since) / 60_000) + 1;
    const { stdout } = await this.simctl(['spawn', this.udid, 'log', 'show', '--last', `${minutes}m`, '--style', 'compact', '--predicate', own]);
    // The first line names the columns.
    return stdout.split('\n').slice(1).filter((line) => line && !line.includes('[com.apple.')).slice(-LOG_LINES).join('\n');
  }

  /**
   * The app that the flow opened, if it closed since the last call, as `{app, text}`.
   * An app in the simulator is a process of this Mac, so whether it still runs is known at once.
   */
  async takeCrash() {
    const app = this.#app;
    if (!app || isRunning(app.pid)) return undefined;
    this.#app = undefined;
    const deadline = Date.now() + CRASH_REPORT_TIMEOUT;
    // Known at once, while the report can take a minute.
    const printed = (await readFile(app.errors, 'utf8').catch(() => '')).split('\n').filter((line) => LAST_WORDS.test(line));
    if (printed.length) return { app: app.name, text: printed.join('\n') };
    for (;;) {
      const reason = await this.#crashReason(app);
      if (reason) return { app: app.name, text: reason };
      if (Date.now() >= deadline) return { app: app.name, text: 'it closed and left no crash report' };
      await sleep(1_000);
    }
  }

  async #crashReason({ pid, since }) {
    const dir = join(homedir(), 'Library', 'Logs', 'DiagnosticReports');
    for (const name of await readdir(dir).catch(() => [])) {
      if (!name.endsWith('.ips')) continue;
      const file = join(dir, name);
      try {
        if ((await stat(file)).mtimeMs < since - 1_000) continue;
        const crash = parseCrash(await readFile(file, 'utf8'));
        if (crash.pid === pid) return crash.reason || 'the crash report names no reason';
      } catch {
        // Still being written, or not a report of a crash.
      }
    }
    return undefined;
  }


  async open(url) {
    await this.simctl(['openurl', this.udid, url]);
  }

  async tap(x, y) {
    await this.axe(['tap', '-x', String(x), '-y', String(y)]);
  }

  async type(text) {
    await this.axe(['type', '--stdin'], { input: text, sensitive: true });
  }

  async key(key) {
    const code = KEYS[key.toLowerCase()];
    if (!code) throw new Error(`unknown key "${key}". Use ${Object.keys(KEYS).join(', ')}`);
    await this.axe(['key', String(code)]);
  }

  async swipe(direction) {
    await this.#drag(...swipePoints(await this.screenSize(), direction));
  }

  async back() {
    // iOS has no back button; a drag from the left edge does the same.
    const { width, height } = await this.screenSize();
    const y = Math.round(height / 2);
    await this.#drag({ x: 1, y }, { x: Math.round(width * 0.8), y });
  }

  async home() {
    await this.axe(['button', 'home']);
  }

  async screenSize() {
    const [root] = await this.elements();
    if (!root?.width) throw new Error('could not read the iOS screen size');
    return { width: root.width, height: root.height };
  }

  async #drag(from, to) {
    await this.axe([
      'swipe',
      ...['--start-x', String(from.x), '--start-y', String(from.y)],
      ...['--end-x', String(to.x), '--end-y', String(to.y)],
    ]);
  }

  async screenshot() {
    const dir = await mkdtemp(join(tmpdir(), 'open-simulator-'));
    try {
      const file = join(dir, 'screen.png');
      await this.simctl(['io', this.udid, 'screenshot', file]);
      return await readFile(file);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  async elements() {
    return parseAxe(JSON.parse((await this.axe(['describe-ui'])).stdout));
  }
}
