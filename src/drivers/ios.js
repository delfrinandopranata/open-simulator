import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { swipePoints } from '../elements.js';
import { UnavailableError } from '../errors.js';
import { exec, sleep } from '../exec.js';
import { IOS_KEYS as KEYS } from '../targets.js';
import { isOn, mayChangeSimulators, pickSimulator, servicesAreOff, switchOffServices, switchOnServices } from './ios-start.js';

const BOOT_TIMEOUT = 10 * 60_000;
// Without the services that no app needs, a start takes about 3 minutes. A new iOS may miss one of them and hang.
const QUIET_BOOT_TIMEOUT = 7 * 60_000;
// The first simulator command on a fresh cloud Mac can take minutes, because macOS starts its services then.
const COMMAND_TIMEOUT = 5 * 60_000;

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

  #stopped = false;

  constructor({ device, servicesFolder, quietTimeout = QUIET_BOOT_TIMEOUT } = {}) {
    this.wanted = device;
    this.services = { folder: servicesFolder };
    this.quietTimeout = quietTimeout;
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
    this.startedHere = sim.state !== 'Booted' || process.env.OPEN_SIMULATOR_STARTED === sim.udid;
    if (!isOn(sim) && mayChangeSimulators()) await switchOffServices(sim.udid, this.services);
    if (!(await servicesAreOff(this.udid, this.services))) return this.#boot(BOOT_TIMEOUT);
    const started = Date.now();
    try {
      await this.#boot(this.quietTimeout);
    } catch (err) {
      if (this.#stopped) throw err;
      this.timings.failedStartMs = Date.now() - started;
      await this.simctl(['shutdown', this.udid], { check: false });
      await switchOnServices(this.udid, this.services);
      await this.#boot(BOOT_TIMEOUT);
    }
  }

  async #boot(timeout) {
    await this.#timed('bootMs', () => this.simctl(['bootstatus', this.udid, '-b'], { timeout }));
    await this.#timed('homeScreenMs', () => this.#waitForHome(timeout));
  }

  /** iOS reports that it booted while it is still too busy to open apps. Its home screen shows when it is ready. */
  async #waitForHome(timeout) {
    const deadline = Date.now() + timeout;
    for (;;) {
      const elements = await this.elements().catch(() => []);
      if (elements.filter((e) => e.text && e.width).length > 1) return;
      if (Date.now() > deadline) throw new Error('the iOS home screen did not open in time');
      await sleep(2000);
    }
  }

  async stop() {
    this.#stopped = true;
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
