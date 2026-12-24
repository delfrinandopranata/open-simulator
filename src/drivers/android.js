import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { swipePoints } from '../elements.js';
import { exec, sleep } from '../exec.js';

const AVD = 'open-simulator';
// avdmanager and the emulator disagree on the default folder when XDG_CONFIG_HOME is set.
const AVD_ENV = { ANDROID_AVD_HOME: join(homedir(), '.android', 'avd') };
const BOOT_TIMEOUT = 10 * 60_000;
const KEYS = { enter: 66, delete: 67, tab: 61, escape: 111, back: 4, home: 3 };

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

export class AndroidDriver {
  target = 'android';

  constructor({ device = 'pixel_7', api = 35 } = {}) {
    this.profile = device;
    this.api = Number(api);
    if (!Number.isInteger(this.api)) throw new Error('api must be a number, such as 35');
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

  async start() {
    await exec(this.adbPath, ['start-server']);
    const { stdout } = await exec(this.adbPath, ['devices']);
    const running = stdout.match(/^(\S+)\tdevice$/m)?.[1];
    if (running) this.serial = running;
    else await this.#bootEmulator();
    const model = await this.shell('getprop ro.product.model');
    const release = await this.shell('getprop ro.build.version.release');
    this.device = `${model.stdout.trim()}, Android ${release.stdout.trim()}`;
    // Animations make screenshots and element positions unreliable.
    for (const name of ['window_animation_scale', 'transition_animation_scale', 'animator_duration_scale']) {
      await this.shell(`settings put global ${name} 0`);
    }
  }

  async #bootEmulator() {
    if (process.platform === 'linux' && !existsSync('/dev/kvm')) {
      throw new Error('this machine has no /dev/kvm, so the Android emulator cannot run here. Use: open-simulator cloud');
    }
    const abi = process.arch === 'arm64' ? 'arm64-v8a' : 'x86_64';
    const image = `system-images;android-${this.api};google_apis;${abi}`;
    await exec(this.sdkmanager, ['--install', 'emulator', 'platform-tools', image], {
      input: 'y\n'.repeat(20),
      timeout: BOOT_TIMEOUT,
    });
    await mkdir(AVD_ENV.ANDROID_AVD_HOME, { recursive: true });
    await exec(this.avdmanager, ['create', 'avd', '--force', '-n', AVD, '-k', image, '-d', this.profile], {
      input: 'no\n',
      env: AVD_ENV,
    });
    this.serial = 'emulator-5554';
    const flags = ['-no-window', '-no-audio', '-no-boot-anim', '-no-snapshot', '-gpu', 'swiftshader_indirect'];
    this.emulator = spawn(this.emulatorPath(), ['-avd', AVD, '-port', '5554', ...flags], {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, ...AVD_ENV },
    });
    let log = '';
    let exited = false;
    const keep = (d) => (log = (log + d).slice(-2000));
    this.emulator.stdout.on('data', keep);
    this.emulator.stderr.on('data', keep);
    this.emulator.on('error', (e) => {
      exited = true;
      keep(e.message);
    });
    this.emulator.on('exit', () => (exited = true));

    const deadline = Date.now() + BOOT_TIMEOUT;
    for (;;) {
      if (exited) throw new Error(`the Android emulator stopped while starting: ${log}`);
      const boot = await this.shell('getprop sys.boot_completed', { check: false }).catch(() => null);
      if (boot?.stdout.trim() === '1') break;
      if (Date.now() > deadline) throw new Error(`the Android emulator did not start in time: ${log}`);
      await sleep(2000);
    }
    await this.shell('wm dismiss-keyguard', { check: false });
    await this.#waitForHome(deadline);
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
      await sleep(2000);
    }
  }

  async stop() {
    if (!this.emulator) return;
    await this.adb(['emu', 'kill'], { check: false }).catch(() => {});
    this.emulator.kill();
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
    for (let i = 0; i < 3; i++) {
      await this.#start(`-n ${quote(activity)}`);
      await sleep(1000);
      const front = await this.#foreground();
      // A slow machine can still bring its home screen back over the app.
      if (!front || front.app !== this.homeApp || app === this.homeApp) return;
    }
    throw new Error(`${app} closed right after it opened`);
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
    await this.shell(`input text ${quote(text.replace(/ /g, '%s'))}`);
  }

  async key(key) {
    const code = KEYS[key.toLowerCase()];
    if (!code) throw new Error(`unknown key "${key}". Use ${Object.keys(KEYS).join(', ')}`);
    await this.shell(`input keyevent ${code}`);
  }

  async swipe(direction) {
    const { stdout } = await this.shell('wm size');
    const [, width, height] = stdout.match(/(\d+)x(\d+)\s*$/).map(Number);
    const [from, to] = swipePoints({ width, height }, direction);
    await this.shell(`input swipe ${from.x} ${from.y} ${to.x} ${to.y} 300`);
  }

  back() {
    return this.key('back');
  }

  home() {
    return this.key('home');
  }

  async screenshot() {
    return (await this.adb(['exec-out', 'screencap', '-p'], { binary: true })).stdout;
  }

  async elements() {
    // The dump fails while the screen is still moving, so try a few times.
    let last;
    for (let i = 0; i < 5; i++) {
      last = await this.adb(['exec-out', 'uiautomator dump /sdcard/open-simulator.xml >/dev/null 2>&1 && cat /sdcard/open-simulator.xml'], {
        check: false,
      });
      if (last.stdout.includes('<hierarchy')) return parseUiAutomator(last.stdout);
      await sleep(1000);
    }
    throw new Error(`could not read the Android screen: ${last.stdout || last.stderr}`);
  }
}
