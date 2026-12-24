import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { swipePoints } from '../elements.js';
import { UnavailableError } from '../errors.js';
import { exec, sleep } from '../exec.js';
import { IOS_KEYS as KEYS } from '../targets.js';

const BOOT_TIMEOUT = 10 * 60_000;
// The first simulator command on a fresh cloud Mac can take minutes, because macOS starts its services then.
const COMMAND_TIMEOUT = 5 * 60_000;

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

function screenOf([root]) {
  if (!root?.width) throw new Error('could not read the iOS screen size');
  return root;
}

export class IosDriver {
  target = 'ios';
  /** Where the time goes, because a slow Mac is the usual reason for a failure. */
  timings = {};
  // Free cloud Macs draw the iPhone without a graphics card: a tap can take over 30 seconds to show its result.
  patience = 2 * 60_000;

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
  }

  async install(path) {
    if (!path.endsWith('.zip')) return void (await this.simctl(['install', this.udid, path]));
    const dir = await mkdtemp(join(tmpdir(), 'open-simulator-'));
    try {
      await exec('ditto', ['-x', '-k', path, dir]);
      const app = (await readdir(dir)).find((f) => f.endsWith('.app'));
      if (!app) throw new Error(`${path} has no .app at its top level`);
      await this.install(join(dir, app));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  async launch(app) {
    await this.#timed('lastLaunchMs', () => this.simctl(['launch', '--terminate-running-process', this.udid, app]));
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

  async clear() {
    // Command+A, then Delete.
    await this.axe(['key-combo', '--modifiers', '227', '--key', '4']);
    await this.key('delete');
  }

  async key(key) {
    const code = KEYS[key.toLowerCase()];
    if (!code) throw new Error(`unknown key "${key}". Use ${Object.keys(KEYS).join(', ')}`);
    await this.axe(['key', String(code)]);
  }

  async swipe(direction) {
    const before = await this.elements();
    await this.#drag(...swipePoints(screenOf(before), direction), before);
  }

  async back() {
    // iOS has no back button; a drag from the left edge does the same.
    const before = await this.elements();
    const { width, height } = screenOf(before);
    const y = Math.round(height / 2);
    await this.#drag({ x: 1, y }, { x: Math.round(width * 0.8), y }, before);
  }

  async home() {
    await this.axe(['button', 'home']);
  }

  /** Move a finger over the screen that showed `before`. */
  async #drag(from, to, before) {
    const args = [
      'swipe',
      ...['--start-x', String(from.x), '--start-y', String(from.y)],
      ...['--end-x', String(to.x), '--end-y', String(to.y)],
    ];
    for (let attempt = 1; ; attempt++) {
      try {
        return void (await this.axe(args));
      } catch (err) {
        // On a busy Mac, axe lifts the finger halfway. That can be far enough, so the screen has to tell.
        if (!/Input stopped\. Some input may have been sent/.test(err.message)) throw err;
        if (JSON.stringify(await this.#settled()) !== JSON.stringify(before)) return;
        if (attempt === 3) throw err;
      }
    }
  }

  /** The elements once two looks in a row show the same, or after a while. */
  async #settled() {
    let last = await this.elements();
    for (let i = 0; i < 10; i++) {
      await sleep(1000);
      const now = await this.elements();
      if (JSON.stringify(now) === JSON.stringify(last)) break;
      last = now;
    }
    return last;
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
