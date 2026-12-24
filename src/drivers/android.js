import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'node:net';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { swipePoints } from '../elements.js';
import { CancelledError, UnavailableError, UsageError } from '../errors.js';
import { exec, sleep } from '../exec.js';
import { ANDROID_KEYS as KEYS } from '../targets.js';

// avdmanager and the emulator disagree on the default folder when XDG_CONFIG_HOME is set.
const AVD_ENV = { ANDROID_AVD_HOME: join(homedir(), '.android', 'avd') };
const KEYCODE_MOVE_END = 123;
const BOOT_TIMEOUT = 10 * 60_000;
const LAUNCH_TIMEOUT = 15_000;
const ANIMATIONS = ['window_animation_scale', 'transition_animation_scale', 'animator_duration_scale'];
// Android asks for permissions in an app of its own, on top of the one that was launched.
const PERMISSION_APP = /\.(permissioncontroller|packageinstaller)$/;

/** Quote for the shell on the device: `adb shell` joins its arguments into one command line. */
export const quote = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

const decode = (s) =>
  s
    .replace(/&#(x[\da-f]+|\d+);/gi, (_, n) => String.fromCodePoint(n[0] === 'x' ? parseInt(n.slice(1), 16) : Number(n)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');

export function parseUiAutomator(xml) {
  return [...xml.matchAll(/<node\b[^>]*>/g)].flatMap(([node]) => {
    const attr = (name) => decode(node.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1] ?? '');
    const bounds = attr('bounds').match(/^\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]$/);
    if (!bounds) return [];
    const [x, y, right, bottom] = bounds.slice(1).map(Number);
    return {
      text: attr('text') || attr('content-desc'),
      id: attr('resource-id'),
      role: attr('class').split('.').pop(),
      x,
      y,
      width: right - x,
      height: bottom - y,
    };
  });
}

/** The app in front, from `dumpsys activity activities`, as `{app, activity}`. */
export function parseForeground(dump) {
  const match = dump.match(/(?:topResumedActivity|mResumedActivity|ResumedActivity)[=:].*?\s([\w.]+)\/([\w.$]+)/);
  return match ? { app: match[1], activity: match[2] } : null;
}

/** The devices that adb knows, as `[{serial, state}]`. */
export function parseDevices(stdout) {
  return [...stdout.matchAll(/^(\S+)\s+(device|offline|unauthorized|authorizing|connecting|recovery|sideload|bootloader|no permissions)\b/gm)].map(
    ([, serial, state]) => ({ serial, state }),
  );
}

const canListen = (port) =>
  new Promise((resolve) => {
    const server = createServer();
    server.once('error', () => resolve(false));
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)));
  });

/** An even port the emulator can use, with the odd one after it free for adb. */
async function freePort(taken) {
  for (let port = 5554; port <= 5682; port += 2) {
    if (taken.has(port) || !(await canListen(port)) || !(await canListen(port + 1))) continue;
    return port;
  }
  throw new UnavailableError('no free port for another Android emulator');
}

/**
 * By default this starts an emulator of its own and removes it at the end. It
 * never touches a device that is already connected, unless `serial` names it,
 * and a real phone needs `allowPhysical` as well.
 */
export class AndroidDriver {
  target = 'android';
  timings = {};
  #borrowed;
  #booting = new AbortController();

  constructor({ device = 'pixel_7', api = 35, serial, allowPhysical = false } = {}) {
    this.profile = device;
    this.api = Number(api);
    if (!Number.isInteger(this.api)) throw new UsageError('api must be a number, such as 35');
    this.wanted = serial;
    this.allowPhysical = allowPhysical;
    const home = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
    const tool = (dir, name) => (home && existsSync(join(home, dir, name)) ? join(home, dir, name) : name);
    this.adbPath = tool('platform-tools', 'adb');
    this.emulatorPath = () => tool('emulator', 'emulator');
    this.sdkmanager = tool('cmdline-tools/latest/bin', 'sdkmanager');
    this.avdmanager = tool('cmdline-tools/latest/bin', 'avdmanager');
  }

  adb(args, options) {
    return exec(this.adbPath, ['-s', this.serial, ...args], options);
  }

  shell(command, options) {
    return this.adb(['shell', command], options);
  }

  async #devices() {
    return parseDevices((await exec(this.adbPath, ['devices'])).stdout);
  }

  async start() {
    const started = Date.now();
    await exec(this.adbPath, ['start-server']);
    if (this.wanted) await this.#useDevice(this.wanted);
    else await this.#bootEmulator();
    const model = await this.shell('getprop ro.product.model');
    const release = await this.shell('getprop ro.build.version.release');
    this.device = `${model.stdout.trim()}, Android ${release.stdout.trim()}`;
    await this.#stopAnimations();
    this.timings.bootMs = Date.now() - started;
  }

  async #useDevice(serial) {
    const devices = await this.#devices();
    const found = devices.find((d) => d.serial === serial);
    if (!found) {
      const list = devices.map((d) => `${d.serial} (${d.state})`).join(', ');
      throw new UnavailableError(`no Android device "${serial}". Connected: ${list || 'none'}`);
    }
    if (found.state === 'unauthorized') throw new UnavailableError(`${serial} is not authorized. Accept the debugging prompt on its screen`);
    if (found.state !== 'device') throw new UnavailableError(`${serial} is ${found.state}. Reconnect it, then try again`);
    this.serial = serial;
    const { stdout } = await this.shell('getprop ro.boot.qemu; getprop ro.kernel.qemu');
    const emulator = /^1$/m.test(stdout);
    if (!emulator && !this.allowPhysical) {
      this.serial = undefined;
      throw new UsageError(`${serial} is a real device. Flows can change what is on it, so pass --allow-physical to use it`);
    }
    this.#borrowed = {};
  }

  /** Animations make screenshots and element positions unreliable. A borrowed device gets its own settings back. */
  async #stopAnimations() {
    for (const name of ANIMATIONS) {
      if (this.#booting.signal.aborted) throw new CancelledError('cancelled');
      if (this.#borrowed) {
        // Remembered before the change, so that stopping halfway still puts it back.
        this.#borrowed[name] = (await this.shell(`settings get global ${name}`)).stdout.trim();
      }
      await this.shell(`settings put global ${name} 0`);
    }
  }

  async #bootEmulator() {
    if (process.platform === 'linux' && !existsSync('/dev/kvm')) {
      throw new UnavailableError('this machine has no /dev/kvm, so the Android emulator cannot run here. Use: open-simulator cloud');
    }
    const { signal } = this.#booting;
    const abi = process.arch === 'arm64' ? 'arm64-v8a' : 'x86_64';
    const image = `system-images;android-${this.api};google_apis;${abi}`;
    await exec(this.sdkmanager, ['--install', 'emulator', 'platform-tools', image], {
      input: 'y\n'.repeat(20),
      timeout: BOOT_TIMEOUT,
      signal,
    });
    await mkdir(AVD_ENV.ANDROID_AVD_HOME, { recursive: true });
    // A name of its own, so that two runs never share or replace an emulator.
    const name = `open-simulator-${process.pid}-${randomBytes(3).toString('hex')}`;
    this.avd = name;
    await exec(this.avdmanager, ['create', 'avd', '-n', name, '-k', image, '-d', this.profile], { input: 'no\n', env: AVD_ENV, signal });

    const deadline = Date.now() + BOOT_TIMEOUT;
    const taken = new Set((await this.#devices()).map((d) => Number(d.serial.match(/^emulator-(\d+)$/)?.[1])));
    for (let attempt = 1; ; attempt++) {
      const port = await freePort(taken);
      try {
        await this.#runEmulator(name, port, deadline);
        break;
      } catch (err) {
        // Another run can take the port between the check and the start.
        if (!err.portTaken || attempt === 3) throw err;
        taken.add(port);
      }
    }
    await this.shell('wm dismiss-keyguard', { check: false });
    await this.#waitForHome(deadline);
  }

  async #runEmulator(name, port, deadline) {
    const serial = `emulator-${port}`;
    const flags = ['-no-window', '-no-audio', '-no-boot-anim', '-no-snapshot', '-gpu', 'swiftshader_indirect'];
    const emulator = spawn(this.emulatorPath(), ['-avd', name, '-port', String(port), ...flags], {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, ...AVD_ENV },
    });
    this.emulator = emulator;
    let log = '';
    let exited = false;
    const keep = (d) => (log = (log + d).slice(-2000));
    emulator.stdout.on('data', keep);
    emulator.stderr.on('data', keep);
    emulator.on('error', (e) => {
      exited = true;
      keep(e.message);
    });
    emulator.on('exit', () => (exited = true));

    for (;;) {
      if (exited) {
        this.emulator = undefined;
        this.serial = undefined;
        const err = new UnavailableError(`the Android emulator stopped while starting: ${log}`);
        err.portTaken = /port.*(in use|already|bind)|(in use|bind).*port/i.test(log);
        throw err;
      }
      const options = { check: false };
      const boot = await exec(this.adbPath, ['-s', serial, 'shell', 'getprop sys.boot_completed'], options).catch(() => null);
      if (boot?.stdout.trim() === '1') {
        const { stdout } = await exec(this.adbPath, ['-s', serial, 'emu', 'avd', 'name'], options);
        if (stdout.split(/\r?\n/)[0].trim() === name) {
          this.serial = serial;
          return;
        }
      }
      if (Date.now() > deadline) throw new UnavailableError(`the Android emulator did not start in time: ${log}`);
      await sleep(2000, this.#booting.signal);
    }
  }

  async #foreground() {
    return parseForeground((await this.shell('dumpsys activity activities', { check: false })).stdout);
  }

  /** Android reports that it booted before its home screen opens, and that would cover an app launched too early. */
  async #waitForHome(deadline) {
    let steady = 0;
    while (steady < 3) {
      if (Date.now() > deadline) throw new Error('the Android home screen did not open in time');
      const front = await this.#foreground();
      // FallbackHome is the placeholder shown until the real home screen is ready.
      if (front && !front.activity.endsWith('FallbackHome')) {
        steady += 1;
        this.homeApp = front.app;
      } else steady = 0;
      await sleep(2000, this.#booting.signal);
    }
  }

  /** Make a start that is still going give up. `stop` cleans up after it. */
  cancel() {
    this.#booting.abort();
  }

  async stop() {
    this.cancel();
    const borrowed = this.#borrowed;
    this.#borrowed = undefined;
    const problems = [];
    for (const [name, value] of Object.entries(borrowed ?? {})) {
      const command = value === 'null' || value === '' ? `settings delete global ${name}` : `settings put global ${name} ${quote(value)}`;
      await this.shell(command).catch((err) => problems.push(`${name} (was ${value}): ${err.message}`));
    }
    const emulator = this.emulator;
    this.emulator = undefined;
    if (emulator) {
      const gone = new Promise((resolve) => emulator.once('exit', resolve));
      const running = emulator.exitCode === null && emulator.signalCode === null;
      if (this.serial) await this.adb(['emu', 'kill'], { check: false }).catch(() => {});
      if (running) {
        // It writes its disk while closing, and its files cannot be removed before that.
        await Promise.race([gone, sleep(10_000)]);
        if (emulator.exitCode === null && emulator.signalCode === null) emulator.kill('SIGKILL');
      }
    }
    const avd = this.avd;
    this.avd = undefined;
    if (avd) await exec(this.avdmanager, ['delete', 'avd', '-n', avd], { check: false, env: AVD_ENV }).catch(() => {});
    if (problems.length) throw new Error(`could not restore the settings of ${this.serial}: ${problems.join('; ')}`);
  }

  async install(path) {
    await this.adb(['install', '-r', '-g', path], { timeout: 5 * 60_000 });
  }

  async launch(app) {
    const { stdout } = await this.shell(
      `cmd package resolve-activity --brief -c android.intent.category.LAUNCHER ${quote(app)}`,
    );
    const activity = stdout.trim().split('\n').pop().trim();
    if (!activity.includes('/')) throw new Error(`${app} is not installed or has no launcher screen`);
    const deadline = Date.now() + LAUNCH_TIMEOUT;
    let front;
    let relaunched = 0;
    await this.#start(`-n ${quote(activity)}`);
    while (Date.now() < deadline) {
      await sleep(1000);
      front = await this.#foreground();
      if (front?.app === app || PERMISSION_APP.test(front?.app ?? '')) return;
      // A slow machine can still bring its home screen back over the app.
      if (front && front.app === this.homeApp && relaunched < 2) {
        relaunched += 1;
        await this.#start(`-n ${quote(activity)}`);
      }
    }
    if (front && front.app === this.homeApp) throw new Error(`${app} closed right after it opened`);
    throw new Error(`${app} did not come to the front; ${front ? `${front.app} is there` : 'no app is'} instead`);
  }

  async open(url) {
    await this.#start(`-a android.intent.action.VIEW -d ${quote(url)}`);
  }

  async #start(args) {
    // `am start` prints its errors and still exits 0.
    const { stdout, stderr } = await this.shell(`am start -W ${args}`);
    const error = `${stdout}${stderr}`.match(/^Error.*$/m);
    if (error) throw new Error(error[0]);
  }

  async tap(x, y) {
    await this.shell(`input tap ${x} ${y}`);
  }

  async type(text) {
    if (!/^[\x20-\x7e]*$/.test(text)) throw new Error('Android can type plain ASCII text only');
    await this.shell(`input text ${quote(text.replace(/ /g, '%s'))}`, { sensitive: true });
  }

  async clear() {
    // Ctrl+A and Delete. Android before 13 has no key combinations, so delete one by one from the end there.
    const oneByOne = `input keyevent ${KEYCODE_MOVE_END} ${Array(200).fill(KEYS.delete).join(' ')}`;
    await this.shell(`if input keycombination 113 29 >/dev/null 2>&1; then input keyevent ${KEYS.delete}; else ${oneByOne}; fi`);
  }

  async key(key) {
    const code = KEYS[key.toLowerCase()];
    if (!code) throw new Error(`unknown key "${key}". Use ${Object.keys(KEYS).join(', ')}`);
    await this.shell(`input keyevent ${code}`);
  }

  async swipe(direction) {
    const [from, to] = swipePoints(await this.screenSize(), direction);
    await this.shell(`input swipe ${from.x} ${from.y} ${to.x} ${to.y} 300`);
  }

  back() {
    return this.key('back');
  }

  home() {
    return this.key('home');
  }

  /** The size as the screen is turned now. `wm size` alone always describes it upright. */
  async screenSize() {
    const turned = (await this.shell('dumpsys window displays', { check: false })).stdout.match(/\bcur=(\d+)x(\d+)/);
    const [, width, height] = (turned ?? (await this.shell('wm size')).stdout.match(/(\d+)x(\d+)\s*$/)).map(Number);
    return { width, height };
  }

  async screenshot() {
    return (await this.adb(['exec-out', 'screencap', '-p'], { binary: true })).stdout;
  }

  async elements() {
    // The dump fails while the screen is still moving, so try a few times.
    let last;
    for (let i = 0; i < 5; i++) {
      last = await this.adb(['exec-out', 'uiautomator dump /sdcard/open-simulator.xml >/dev/null 2>&1 && cat /sdcard/open-simulator.xml; rm -f /sdcard/open-simulator.xml'], {
        check: false,
      });
      if (last.stdout.includes('<hierarchy')) return parseUiAutomator(last.stdout);
      await sleep(1000);
    }
    throw new Error(`could not read the Android screen: ${last.stdout || last.stderr}`);
  }
}
