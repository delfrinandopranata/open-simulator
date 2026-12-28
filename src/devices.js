import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import playwright from 'playwright-core';
import { UsageError } from './errors.js';
import { exec } from './exec.js';
import { closest } from './help.js';
import { ANDROID_DEVICES, androidProfile, idOf, nameIn, TARGETS } from './targets.js';
import { PROGRAM } from './version.js';

/** On its side, a device is the same one. Flows turn it with `rotate`. */
const BROWSER_DEVICES = Object.keys(playwright.devices).filter((name) => !name.endsWith(' landscape'));

/** What GitHub's Macs have with iOS 26.5, for machines that cannot ask: https://github.com/actions/runner-images */
const GITHUB_IOS = [
  'iPhone 17', 'iPhone 17 Pro', 'iPhone 17 Pro Max', 'iPhone 17e', 'iPhone Air', 'iPad (A16)', 'iPad Air 11-inch (M4)',
  'iPad Air 13-inch (M4)', 'iPad mini (A17 Pro)', 'iPad Pro 11-inch (M5)', 'iPad Pro 13-inch (M5)',
];

async function iosDevices() {
  if (process.platform !== 'darwin') return null;
  const found = await exec('xcrun', ['simctl', 'list', 'devices', 'available', '-j']).catch(() => null);
  if (!found) return null;
  const all = Object.entries(JSON.parse(found.stdout).devices).filter(([runtime]) => runtime.includes('.iOS-'));
  return [...new Set(all.flatMap(([, devices]) => devices.map((d) => d.name)))];
}

async function androidDevices() {
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
  if (!sdk) return null;
  const found = await exec(join(sdk, 'cmdline-tools/latest/bin/avdmanager'), ['list', 'device', '--compact']).catch(() => null);
  // Before the names, it may say what it loads.
  const names = found?.stdout.split('\n').map((line) => line.trim()).filter((line) => /^[\w "().+-]+$/.test(line) && !/^(Loading|Parsing|Warning)\b/.test(line));
  return names?.length ? names : null;
}

/** The devices of each target. `here` says whether this machine has them, or only a free machine on GitHub. */
export async function listDevices() {
  const [ios, android] = await Promise.all([iosDevices(), androidDevices()]);
  return {
    browser: { here: true, names: BROWSER_DEVICES },
    ios: { here: Boolean(ios), names: ios ?? GITHUB_IOS },
    android: { here: Boolean(android), names: android ?? ANDROID_DEVICES },
  };
}

const file = () => join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'open-simulator', 'device.json');

/** The device that `use` saved, as `{device, target}`, or an empty object. */
export async function savedDevice() {
  const text = await readFile(file(), 'utf8').catch((err) => {
    if (['ENOENT', 'ENOTDIR'].includes(err.code)) return '{}';
    throw err;
  });
  try {
    const { device, target } = JSON.parse(text);
    if (device === undefined || (typeof device === 'string' && (target === undefined || TARGETS.includes(target)))) return { device, target };
  } catch {
    // Told below.
  }
  throw new UsageError(`${file()} cannot be read. Choose the device again: ${PROGRAM} use iphone-17-pro`);
}

export const forgetDevice = () => rm(file(), { force: true });

/** What the saved device is called on this target, or undefined if it has no such device. */
export function savedFor(target, { device, target: only }) {
  if (!device || (only && only !== target)) return undefined;
  if (target === 'browser') return nameIn(BROWSER_DEVICES, device);
  if (target === 'ios') return only || /^(iphone|ipad)/i.test(device) ? device : undefined;
  return only || nameIn(ANDROID_DEVICES, androidProfile(device)) || /^pixel/i.test(device) ? androidProfile(device) : undefined;
}

/** Save the device for later runs. One that browsers do not know is for its own target only. */
export async function useDevice(name, target) {
  if (target !== undefined && !TARGETS.includes(target)) throw new UsageError(`unknown target "${target}". Use ${TARGETS.join(', ')}`);
  const all = await listDevices();
  const meant = (each) => {
    const { here, names } = all[each];
    const wanted = each === 'android' ? androidProfile(name) : name;
    // Another machine may have more than the list here.
    return nameIn(names, wanted) ?? (!here && (each === 'ios' ? /^(iphone|ipad)\b/i : /^pixel_/).test(wanted) && target ? wanted : undefined);
  };
  const found = (target ? [target] : ['browser', 'ios', 'android']).find(meant);
  if (!found) {
    const ids = (target ? [target] : TARGETS).flatMap((each) => all[each].names.map(idOf));
    const near = closest(idOf(name), ids);
    throw new UsageError(`unknown device "${name}"${target ? ` for ${target}` : ''}. ${near ? `Did you mean "${near}"? ` : ''}See them all with: ${PROGRAM} list-devices`);
  }
  const chosen = { device: meant(found), target: target ?? (found === 'browser' ? undefined : found) };
  await mkdir(join(file(), '..'), { recursive: true });
  await writeFile(file(), `${JSON.stringify(chosen)}\n`);
  return { ...chosen, file: file() };
}
