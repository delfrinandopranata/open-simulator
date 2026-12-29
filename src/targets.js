// What can run where. Kept free of drivers, so a request can be checked without loading a browser.
export const TARGETS = ['android', 'browser', 'ios'];
export const ENGINES = ['chromium', 'webkit', 'firefox'];

/** How long a finger stays down in a long press. Phones take half a second for one, and slow simulators need more. */
export const HOLD_TIME = 1_000;
/** How long the finger of a drag rests before it moves. A longer rest opens a menu in some apps. */
export const GRIP_TIME = 700;

/** From the start of one tap of a double tap to the next. Android ignores a second tap within 40 ms, and none counts after 300. */
export const DOUBLE_TAP_GAP = 120;

export const ANDROID_KEYS = {
  enter: 66, delete: 67, tab: 61, escape: 111, back: 4, home: 3,
  // The remote control of a TV, and the button at the side of a watch.
  up: 19, down: 20, left: 21, right: 22, ok: 23, menu: 82, playpause: 85, crown: 264,
};
/** What people call the keys of a browser. Every other name is Playwright's own, such as F5, a or PageDown. */
const BROWSER_KEYS = {
  ctrl: 'Control', cmd: 'Meta', command: 'Meta', option: 'Alt', esc: 'Escape', return: 'Enter', delete: 'Backspace',
  up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', pageup: 'PageUp', pagedown: 'PageDown',
};

/** A key such as "enter" or "ctrl+k" as Playwright calls it. A single letter stays as it is: Playwright holds Shift for a capital one. */
export const keyName = (key) => key.split(/(?<=.)\+/).map((part) => BROWSER_KEYS[part.toLowerCase()] ?? (part.length > 1 ? part[0].toUpperCase() + part.slice(1) : part)).join('+');
// USB HID usage codes.
export const IOS_KEYS = { enter: 40, escape: 41, delete: 42, tab: 43 };

/**
 * GitHub's standard machines, which are free for public repositories:
 * https://docs.github.com/en/actions/reference/runners/github-hosted-runners
 * Any other label may be a paid larger machine or somebody's own computer.
 */
const LINUX = ['ubuntu-latest', 'ubuntu-26.04', 'ubuntu-24.04', 'ubuntu-22.04'];
const LINUX_ARM = ['ubuntu-26.04-arm', 'ubuntu-24.04-arm', 'ubuntu-22.04-arm'];
const MAC = ['macos-latest', 'macos-26', 'macos-15', 'macos-26-intel', 'macos-15-intel'];
/** The label of a computer that you connected to your repository yourself. GitHub charges nothing for it. */
export const OWN_RUNNER = 'self-hosted';
export const FREE_RUNNERS = {
  // Only the x64 Linux machines have the hardware acceleration that the emulator needs.
  android: LINUX,
  browser: [...LINUX, ...LINUX_ARM, ...MAC],
  ios: MAC,
};

/** A device name that needs no quotes in a shell: "iPhone 17 Pro" is iphone-17-pro, and "Galaxy S9+" is galaxy-s9-plus. */
export const idOf = (name) => name.toLowerCase().replaceAll('+', ' plus').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
/** The one of these names that is meant, written in full or as its id. */
export const nameIn = (names, name) => (names.includes(name) ? name : names.find((each) => idOf(each) === idOf(name)));
/** The phones, tablets, watches, TVs, cars, desktops and headsets that Android's tools know on GitHub's machines, in the way these write them. */
export const ANDROID_DEVICES = [
  'pixel_9', 'pixel_9_pro', 'pixel_9_pro_xl', 'pixel_9_pro_fold', 'pixel_9a', 'pixel_8', 'pixel_8_pro', 'pixel_8a', 'pixel_7', 'pixel_7_pro', 'pixel_7a',
  'pixel_6', 'pixel_6_pro', 'pixel_6a', 'pixel_5', 'pixel_4', 'pixel_4_xl', 'pixel_4a', 'pixel_fold', 'pixel_tablet', 'small_phone', 'medium_phone', 'medium_tablet',
  'Nexus 5X', 'Nexus 6P', 'Nexus 9', 'Nexus 10',
  'wearos_small_round', 'wearos_large_round', 'wearos_xl_round', 'wearos_square', 'wearos_rect', 'tv_720p', 'tv_1080p', 'tv_4k',
  'automotive_1024p_landscape', 'automotive_1080p_landscape', 'automotive_large_portrait', 'automotive_portrait', 'automotive_ultrawide', 'desktop_small', 'desktop_medium', 'desktop_large',
  'xr_headset_device',
];
/** The usual one of its kind. */
const USUAL = { watch: 'wearos_large_round', tv: 'tv_1080p', foldable: 'pixel_9_pro_fold', car: 'automotive_1080p_landscape', desktop: 'desktop_medium', headset: 'xr_headset_device' };
/** How far a foldable is open: what Android calls it, and its number in the emulator. */
export const FOLDS = { closed: ['CLOSED', 1], half: ['HALF_OPENED', 2], open: ['OPENED', 3] };
/** What Android's tools call a device: pixel_7 for "Pixel 7" and pixel-7. */
export const androidProfile = (name) => USUAL[name.toLowerCase()] ?? nameIn(ANDROID_DEVICES, name) ?? (/^pixel[ -]/i.test(name) ? idOf(name).replaceAll('-', '_') : name);

/** The systems of Google that are not for phones, by API level, and what an Intel machine runs of them. */
const SYSTEMS = [
  { kind: 'watch', profile: /^wearos_/, usual: 36, images: { 33: ['android-wear', 'x86_64'], 34: ['android-wear', 'x86_64'], 36: ['android-wear-signed', 'x86_64'] } },
  { kind: 'TV', profile: /^tv_/, usual: 36, images: { 33: ['google-tv', 'x86'], 34: ['google-tv', 'x86'], 36: ['google-tv', 'x86_64'] } },
  { kind: 'car', profile: /^automotive_/, usual: 36.1, images: { 33: ['android-automotive', 'x86_64'], 36.1: ['android-automotive', 'x86_64'] } },
  { kind: 'desktop', profile: /^desktop_/, usual: 34, images: { 34: ['android-desktop', 'x86_64'] } },
  { kind: 'headset', profile: /^xr_headset_/, usual: 34, images: { 34: ['google-xr', 'x86_64'] } },
];
/** The system that a new emulator of this device gets: `{kind, api, image}`. Throws a RangeError for an API level that it does not come with. */
export function androidSystem(profile, api, arch = 'x64') {
  const system = SYSTEMS.find((each) => each.profile.test(profile));
  const level = Number(api ?? system?.usual ?? 35);
  const [name, intel] = system ? (system.images[level] ?? []) : ['google_apis', 'x86_64'];
  if (!name) throw new RangeError(`a ${system.kind} has no system for api ${level}. Use ${Object.keys(system.images).join(', ')}`);
  return { kind: system?.kind, api: level, image: `system-images;android-${level};${name};${arch === 'arm64' ? 'arm64-v8a' : intel}` };
}
