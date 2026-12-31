import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { errorsInIosLog, IOS_ERRORS } from '../app-errors.js';
import { filesOfBundle } from '../app-files.js';
import { weighBundle } from '../app-light.js';
import { judgeIosApp } from '../app-secure.js';
import { center, describeUnnamed, pinchPoints, swipePoints } from '../elements.js';
import { UnavailableError } from '../errors.js';
import { exec, sleep } from '../exec.js';
import { iosChanges, missingOn } from '../permissions.js';
import { GRIP_TIME, HOLD_TIME, IOS_KEYS as KEYS } from '../targets.js';
import { isWhen, setPicker } from './android-dates.js';
import { AxeServer, coverOf, holds, inSightNear, withOutside } from './ios-outside.js';
import { readIosControls } from './ios-controls.js';
import { calendarIn, dateButton, dateButtonAt, setDate } from './ios-calendar.js';
import { androidNodes, flutterSliders, flutterWheels, isForFlutter, turnFlutterWheel } from './ios-flutter.js';
import { FieldHints, nameSwitches, statesInWords } from './ios-names.js';
import { isWheel, turnsFor, wheelsAt, wheelsIn } from './ios-wheels.js';
import { notificationsOf, openNote } from './ios-notifications.js';
import { paleInk } from './ink.js';
import { readPicture } from '../picture.js';
import { hardToHit } from './taps.js';
import { folderOf, isOn, keepIphone, mayChangeSimulators, pickSimulator, servicesAreOff, switchOffServices, switchOnServices } from './ios-start.js';

const BOOT_TIMEOUT = 10 * 60_000;
// Without the services that no app needs, a start takes about 3 minutes. A new iOS may miss one of them and hang.
const QUIET_BOOT_TIMEOUT = 7 * 60_000;
// The first simulator command on a fresh cloud Mac can take minutes, because macOS starts its services then.
const COMMAND_TIMEOUT = 5 * 60_000;

const UTF8 = { LC_ALL: 'en_US.UTF-8' };
const LAUNCH_CHECK = 1_000;
/** How long iOS may take to write to disk what an app saved. It took about a second, and never this long, in 38 tries. */
const SAVE_TIME = 15_000;
const LOG_LINES = 100;
const ENROLLED = 'com.apple.BiometricKit.enrollmentChanged';
const TURNER = fileURLToPath(new URL('./ios-rotate.m', import.meta.url));
const SLOWER = fileURLToPath(new URL('./ios-frames.m', import.meta.url));
/** How many pictures a second a Flutter app draws while something moves. */
const FLUTTER_FRAMES = process.env.OPEN_SIMULATOR_FLUTTER_FRAMES ?? '10';
/** How iOS numbers the ways to hold a phone. For landscape its left side is down, as when Simulator.app turns it left. */
const HELD = { portrait: 1, landscape: 3 };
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

// What axe says when a slow simulator made it stop halfway, with every finger and key released.
const CUT_SHORT = /Input stopped\. Some input may have been sent/;

// What axe says when it is not sure that a finger or key was released. It refuses all input to the simulator until
// someone has looked at the screen and deleted this file. It says so too about the very command that caused it.
const BLOCKED = /Device input is quarantined; nothing was sent\. Check the simulator, then delete (\/.+?\/axe-hid-\d+\/[^/]+\.quarantine\.json) to allow input again/;
// What axe says when a busy simulator did not take the input at all, so it can simply be sent again.
const REFUSED = /No input was sent\./;
const BLOCKED_SETTLE_TIME = 20_000;
/** Apps draw themselves again after a change between light and dark. */
const REDRAW_TIME = 1_000;
/** How long a field may take to lose its text before the next text comes. */
const EMPTY_TIME = 2_000;
/** How long a page with a field may take to open after a tap. */
const FIELD_TIME = 5_000;
/** How long a calendar that the app draws itself may take to open. */
const PICKER_TIME = 20_000;
/** How high the area is where a swipe goes home. Taps there get lost, although axe reports them as sent. */
const HOME_BAR = 34;
/** So far down the screen shows the clock and the camera, on an iPhone that is held upright. */
const CLOCK = 54;
/** The clock at the top, from where a pull downwards opens the notices. */
const STATUS_BAR = 60;
/** iOS takes a shorter move for a tap. */
const SHORTEST_MOVE = 40;
/** A screen that cannot scroll has to be told from one that moves late. */
const MOVE_TIME = 10_000;
/** iOS calls its default size large. */
const TEXT_SIZES = { normal: 'large', large: 'extra-extra-extra-large', largest: 'accessibility-extra-extra-extra-large' };

/** Undefined when the screen could not be read. */
const isWide = ([root]) => (root?.width ? root.width > root.height : undefined);

/** Whether iOS itself is in front, with its home screen or a question, and not an app. */
const isSystem = ([root]) => root?.text?.trim() === '';

export const isField = (node) => /Text(Field|Area|View)|SearchField/.test(node.type ?? '');

/** The places of the fields that the app draws itself, without those behind something that another process draws. */
function ownFields(tree) {
  const [root] = [tree ?? []].flat();
  const visit = (node) => [...(isField(node) && node.frame && !node.covered ? [node.frame] : []), ...(node.children ?? []).flatMap(visit)];
  return root ? visit(root) : [];
}

/** How wide the knob of a slider is on iOS 26, in points. */
const KNOB_WIDTH = 38;
/** How far a finger moves before the knob follows, in points: measured on sliders of 80 to 370 points. From there it goes from 0% to 100% over the full width. */
const DRAG_START = 10;

/** About how wide the knob of a slider on a web page is, in points. Pages can draw their own. */
const WEB_KNOB_WIDTH = 28;
/** How long the slider of a page may take to show what a touch did, before the touch counts as lost. */
const SLIDE_TIME = 5_000;
/** Flutter takes a finger for a drag after 18 points, and leaves those out. */
const FLUTTER_DRAG_START = 18;
/** An app says how far along a slider is, from 0 to 1. A web page says its value as text, such as "50.00", and not between which ends. */
const isWebSlider = (node) => typeof node.AXValue === 'string' && /^-?\d+(\.\d+)?$/.test(node.AXValue);

/** How far apart the rows of a wheel are, in points. A tap on a row close to the middle turns the wheel to it. */
const WHEEL_ROW = 32;
const ROWS_TO_TAP = 2;

/** The calendar at a point, as a part of the screen. */
function calendarAt(tree, point) {
  return [tree ?? []].flat().map((node) => (isCalendar(node) && !node.covered && node.frame && holds(node.frame, point) ? node : calendarAt(node.children, point))).find(Boolean);
}

/** The slider at a point, without scroll bars and wheels. */
function sliderAt(tree, point) {
  const visit = (node) => [...(node.type === 'Slider' && (typeof node.AXValue === 'number' || isWebSlider(node)) && node.frame && !node.covered && holds(node.frame, point) ? [node] : []), ...(node.children ?? []).flatMap(visit)];
  return [tree ?? []].flat().flatMap(visit).find((node) => node.AXUniqueId || node.AXLabel);
}

/**
 * How many characters of `text` reached a field, from the values of all fields before and after.
 * Undefined when that is not clear: typing on could then repeat a part.
 */
export function typedLength(before, after, text) {
  if (!before.length || before.length !== after.length) {
    // The page was still opening before. One field that holds only this text is clear enough.
    const only = after.length === 1 && after[0];
    return only && text.startsWith(only) ? only.length : undefined;
  }
  const changed = after.flatMap((value, i) => (value === before[i] ? [] : [[before[i], value]]));
  if (!changed.length) return 0;
  if (changed.length > 1) return undefined;
  const [[old, value]] = changed;
  for (let n = text.length; n > 0; n--) {
    const part = text.slice(0, n);
    // An empty field can report its placeholder as its value, and a password field shows dots.
    if (value === old + part || value === part) return n;
    if (/^[•●]+$/.test(value) && value.length === n + (/^[•●]*$/.test(old) ? old.length : 0)) return n;
  }
  return undefined;
}

/** Whether a field still holds what was in it before, with the text behind it. Delete without Command+A takes the last letter only. */
export function isAppended(before, after, text) {
  if (before.length !== after.length) return false;
  return after.some((value, i) => {
    const old = before[i];
    if (!old || value === old) return false;
    const rest = /^[•●]+$/.test(value) && /^[•●]+$/.test(old) ? value.slice(text.length) : value.endsWith(text) ? value.slice(0, -text.length) : '';
    // iOS puts a space in front of pasted text.
    return rest !== '' && [old, old.slice(0, -1)].some((kept) => rest === kept || rest === `${kept} `);
  });
}

/**
 * Without these, the iPhone keyboard "corrects" what a flow types: capital letters, curly quotes, long dashes and other words.
 * As arguments they hold for the app that is launched only, so the settings of the simulator stay as they are.
 */
const CORRECTIONS = ['KeyboardAutocapitalization', 'KeyboardAutocorrection', 'KeyboardPeriodShortcut', 'SmartQuotesEnabled', 'SmartDashesEnabled'];
/**
 * Safari's first page on a new simulator lies under a tip about its menu, which hides the page from the element list
 * and takes the first tap. Safari notes here what it has shown already, and looks in the settings for all apps too.
 */
const SAFARI = 'com.apple.mobilesafari';
const SAFARI_TIPS = 'WBSOnboardingStatesDefaultsKeyV0.2';
const TYPED_AS_IS = CORRECTIONS.flatMap((name) => [`-${name}`, 'NO']);

const SWITCH = /^(CheckBox|RadioButton)$/;

/** What iOS tells of a control. Of a tab it says whether it is chosen, but of a button or a row it does not. */
export function statesOf({ type, subrole, AXValue, enabled }) {
  const states = [];
  const on = { 0: false, 1: true }[AXValue];
  // Of a radio button on a web page iOS says 0 whether it is chosen or not.
  const isUnsure = type === 'RadioButton' && subrole !== 'AXTabButton' && !on;
  if (SWITCH.test(type) && on !== undefined && !isUnsure) states.push(`${on ? '' : 'not '}${subrole === 'AXTabButton' ? 'selected' : 'checked'}`);
  if (!SWITCH.test(type) && type !== 'StaticText' && !isField({ type })) states.push(...statesInWords(AXValue));
  if (enabled === false) states.push('disabled');
  return states;
}

/** A filled field shows its name and its content, so that both can be found. */
export function textOf(node) {
  const name = String(node.AXLabel || '');
  // A slider says how far along it is. Larger numbers come from wheels, and mean nothing to a person.
  if (node.type === 'Slider' && typeof node.AXValue === 'number') return name && node.AXValue >= 0 && node.AXValue <= 1 ? `${name}: ${Math.round(node.AXValue * 100)}%` : name;
  // The value of a switch is its state, "0" or "1", which nobody reads on the screen.
  const value = SWITCH.test(node.type) ? '' : String(node.AXValue || '');
  if (isField(node) && name && value && name !== value) return `${name}: ${value}`;
  return name || value || String(node.title || '');
}

/** What shows words of its own. */
const SHOWS_WORDS = /^(StaticText|Heading|Button|Link|TextField|TextArea|SearchField|CheckBox|RadioButton|PopUpButton|MenuButton)$/;
const hasLetters = (text) => /[\p{L}\p{N}]/u.test(text);

/** The words that the app itself draws on the screen, as `{text, box, isRow, node}`, without those that are switched off or that something else lies over. */
export function wordsInApp(tree) {
  const [root] = [tree].flat();
  if (!root?.frame) return [];
  const words = [];
  const visit = (node, path) => {
    if (node.pid !== root.pid || node.covered || node.enabled === false || /^(UIKeyboard|SystemInputAssistantView)/.test(node.AXUniqueId ?? '')) return false;
    const inside = (node.children ?? []).map((child) => visit(child, [...path, node])).some(Boolean);
    // What a button holds says where its words are. What a field shows is its value, and not its name.
    const text = String((isField(node) ? node.AXValue : node.AXLabel) || '').replace(/\s+/g, ' ').trim();
    if (inside || !SHOWS_WORDS.test(node.type ?? '') || !hasLetters(text)) return inside;
    const { x, y, width, height } = node.frame ?? {};
    const isInside = width > 0 && height > 0 && x >= 0 && x + width <= root.frame.width && y >= CLOCK && y + height <= root.frame.height;
    // iOS joins the texts of a line of settings with a comma.
    if (isInside) words.push({ text, box: { x, y, width, height }, isRow: text.includes(', '), node, path });
    return true;
  };
  visit(root, []);
  // Where two things that have nothing to do with each other share a place, nothing tells which one is seen.
  const crosses = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  return words.filter((one) => !words.some((other) => one !== other && !one.path.includes(other.node) && !other.path.includes(one.node) && crosses(one.box, other.box)));
}

const CONTROLS = /^(Button|Link|Slider|Switch|CheckBox|RadioButton|PopUpButton|MenuButton)$/;

/** Controls and fields that VoiceOver could only call "button" or "text field". A field counts its placeholder as a name, and a switch not its "0" or "1". */
export function findUnnamed(tree) {
  const named = (node) => Boolean([node.AXLabel, node.title, isField(node) && node.AXValue].some((text) => String(text || '').trim()) || node.children?.some(named));
  const visit = (node) => {
    // Of the keyboard, which stays in the list below the screen once it is closed, an app cannot name the keys.
    if (/^(UIKeyboard|SystemInputAssistantView)/.test(node.AXUniqueId ?? '')) return [];
    // The wheels of a date or a list come from iOS, and VoiceOver reads their rows.
    if (isWheel(node)) return [];
    const { width = 0, height = 0 } = node.frame ?? {};
    if (!isField(node) && !CONTROLS.test(node.type ?? '')) return (node.children ?? []).flatMap(visit);
    // A named switch holds a second one without a name, which VoiceOver does not stop at.
    return width > 0 && height > 0 && !named(node) ? [{ role: node.type, id: String(node.AXUniqueId || ''), ...node.frame }] : [];
  };
  return [tree].flat().flatMap(visit);
}

/** Its days lie below it in the tree, but it is as high as the line with the month. */
const isCalendar = (node) => Boolean(node.children?.length && node.type === 'Button' && calendarIn([{ children: node.children }]));

const isDifferent = (before, after) => JSON.stringify(before) !== JSON.stringify(after);

/** Whether these are two pages, and not one page that went on loading. */
export function isOtherPage(before, after) {
  const title = (elements) => ['Application', 'Heading'].map((role) => elements.find((e) => e.role === role)?.text).join('\n');
  if (title(before) !== title(after)) return true;
  const now = new Set(after.map((e) => e.text));
  const texts = before.filter((e) => e.text);
  return texts.filter((e) => now.has(e.text)).length < texts.length / 2;
}

/** The fields in a screen, in order. */
const fieldsIn = (tree) => [tree ?? []].flat().flatMap((node) => [...(isField(node) ? [node] : []), ...fieldsIn(node.children)]);

/** An iPhone switch is 51 to 64 points wide, and stands about 20 from the end of its line. */
const WIDEST_SWITCH = 120;
const SWITCH_FROM_END = 48;

export function parseAxe(json, hints) {
  const out = [];
  const fields = hints ? fieldsIn(json) : [];
  const painted = new Map(flutterSliders(json).map((slider) => [slider.node, slider]));
  const flutters = flutterWheels(json);
  const visit = (node, holder) => {
    const f = node.frame ?? {};
    // A switch with a name holds its words and a second switch without a name, the part that a person sees and taps.
    const slider = painted.get(node);
    const knob = slider ? f : node.type === 'CheckBox' && textOf(node) && node.children?.find((n) => n.type === 'CheckBox' && !textOf(n))?.frame;
    // Flutter lists a line with a switch at its end as one switch. In the look of iOS, only that end takes a tap.
    const isLine = node.subrole === 'AXSwitch' && !node.children?.length && f.width > WIDEST_SWITCH;
    const aim = knob?.width > 0 ? center(knob) : isLine ? { x: Math.round(f.x + f.width - SWITCH_FROM_END), y: Math.round(f.y + f.height / 2) } : holder?.aim;
    const states = holder?.aim && node.type === 'CheckBox' ? [] : statesOf(node);
    // Flutter lists what is still below the screen without a place. A tap or a text for it would go elsewhere.
    const isPlaced = f.width > 0 || f.height > 0 || !node.frame || !out.length;
    if (isPlaced) out.push({
      text: textOf(node),
      id: String(node.AXUniqueId || ''),
      // Safari shows the words of a page's question in a text area, right above the field for the answer.
      role: holder?.isWords && node.type === 'TextArea' ? 'StaticText' : String(node.type || ''),
      x: slider?.track.x ?? f.x ?? 0,
      y: f.y ?? 0,
      width: slider?.track.width ?? f.width ?? 0,
      height: f.height ?? 0,
      ...(node.covered && { coveredBy: 'something that another app shows here' }),
      ...(states.length && { states }),
      ...((wheelsIn(node).length || dateButton(node) || isCalendar(node) || slider || flutters.includes(node)) && { takes: 'text' }),
      ...(wheelsIn(node).length && { wheels: wheelsIn(node).length }),
      // An iPhone form shows a date at the end of the line, far from its words.
      ...(dateButton(node) && { atEnd: true }),
      ...(node.type === 'PopUpButton' && { takes: 'option' }),
      ...(aim && { aim }),
    });
    const hint = isPlaced && fields.includes(node) && hints.of(fields, fields.indexOf(node));
    if (hint) out.push({ ...out.at(-1), text: hint, id: '', role: 'label', takes: 'text', reacts: true, unseen: true });
    (node.children ?? []).forEach((child) => visit(child, { aim, isWords: node.type === 'StaticText' }));
  };
  [json].flat().forEach((node) => visit(node));
  return nameSwitches(out);
}

function screenOf([root]) {
  if (!root?.width) throw new Error('could not read the iOS screen size');
  return root;
}

/** Above 0 if `a` is the higher version. Versions go by their numbers, so 1.10 is higher than 1.9, and 1.0 is 1. */
export function compareVersions(a, b) {
  const [left, right] = [a, b].map((version) => version.split('.').map((part) => parseInt(part, 10) || 0));
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const apart = (left[i] ?? 0) - (right[i] ?? 0);
    if (apart) return apart;
  }
  return 0;
}

export class IosDriver {
  target = 'ios';
  /** Where the time goes, because a slow Mac is the usual reason for a failure. */
  timings = {};
  // Free cloud Macs draw the iPhone without a graphics card: a tap can take over 30 seconds to show its result.
  patience = 2 * 60_000;
  /** One swipe there can take 40 seconds until the list rests, and a long list needs several. */
  scrollPatience = 5 * 60_000;
  // For the same reason, a part of a text can arrive this much later than the rest.
  typingQuiet = 10_000;
  /** macOS writes a crash report a few seconds after the app is gone, and later on a slow Mac. */
  crashPatience = 30_000;
  /** What was on screen at the last look, if nothing was done since. */
  #seen;
  /** The same as axe told it. */
  #tree;
  #cover;
  /** What the fields showed before the flow filled them. */
  #hints = new FieldHints();
  /** What the field that was typed into last held then. */
  #entered;
  /** Where the last tap went, until the next input other than typing. `own` tells that it was a field which the app draws itself, `slider` which slider it was, and `wheels` which wheels. */
  #tapped;
  /** Whether the text that comes next replaces what a field held, and nothing showed yet that the field was emptied. */
  #replaces = false;
  /** How long the screen may take to move after a touch, before the touch counts as lost. */
  patienceToMove = 30_000;
  /** The app that the flow opened last, as `{name, pid, since, errors}`. */
  #app;
  /** What `simctl ui` had from before the flow changed it. */
  #found = {};
  /** The keyboard settings that `open` changed, as `[name, value before]`. */
  #corrections;
  /** The same, also after it crashed. */
  #last;
  /** What the home screen calls the app that was launched, and the app that was installed last. */
  #title;
  #installedApp;
  /** The versions `{from, to}` of the last installation, if it had to be an update. */
  updated;
  /** How long a free cloud Mac may take to show what a tap did, and between two looks of `explore`. */
  reactTime = 10_000;
  restTime = 500;
  #steady = false;
  /** What `simctl launch` gets for the language and the time zone of the flow. */
  #language = [];
  #zone;
  /** The processes of the apps that this flow opened, when the first one began, and until when their log was read for errors. */
  #processes = new Set();
  #firstLaunch;
  #checkedUntil;
  /** The files with what the apps print to standard error. */
  #printed = [];

  /** The folder with the program that turns the simulator, once a flow needed it. */
  #turner;
  #slower;
  #sideways = false;
  /** Whether Face ID was set up before the flow did it. */
  #enrolledBefore;

  #stopped = false;
  /** Reads the screen without starting axe each time. */
  #server;
  #serverFailures = 0;
  /** What `withOutside` remembers of the last look. */
  #background = {};
  /** Whether to read the screen through the server. A simulator that still starts is too slow to answer it in time. */
  quick = false;

  constructor({ device, servicesFolder, quietTimeout = QUIET_BOOT_TIMEOUT } = {}) {
    this.wanted = device;
    this.services = { folder: servicesFolder };
    this.quietTimeout = quietTimeout;
  }

  simctl(args, options) {
    this.#seen = undefined;
    if (args[0] === 'launch' || args[0] === 'openurl') this.#tapped = undefined;
    return exec('xcrun', ['simctl', ...args], { timeout: COMMAND_TIMEOUT, ...options });
  }

  async axe(args, options) {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.#axeOnce(args, options);
      } catch (err) {
        if (!REFUSED.test(err.message) || attempt === 3) throw err;
        await sleep(2000);
      }
    }
  }

  async #axeOnce(args, options) {
    if (args[0] !== 'describe-ui') this.#seen = undefined;
    if (!['describe-ui', 'type', 'key-combo'].includes(args[0]) && !(args[0] === 'key' && args[1] === String(KEYS.delete))) this.#tapped = undefined;
    try {
      return await exec('axe', [...args, '--udid', this.udid], { timeout: COMMAND_TIMEOUT, ...options });
    } catch (err) {
      const record = err.message.match(BLOCKED)?.[1];
      if (record && args[0] !== 'describe-ui') {
        // The step decides from the screen whether its input arrived. Later steps must not be refused for it.
        await this.#settled().then(() => rm(record, { force: true })).catch(() => {});
      }
      throw err;
    }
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
      await this.#timed('keepMs', () => this.#keep());
    } catch (err) {
      if (this.#stopped) throw err;
      this.timings.failedStartMs = Date.now() - started;
      await this.simctl(['shutdown', this.udid], { check: false });
      // The files that an earlier run kept can be the reason.
      if (process.env.OPEN_SIMULATOR_KEPT === this.udid) await this.simctl(['erase', this.udid]);
      await switchOnServices(this.udid, this.services);
      await this.#boot(BOOT_TIMEOUT);
    }
  }

  async #boot(timeout) {
    await this.#timed('bootMs', () => this.simctl(['bootstatus', this.udid, '-b'], { timeout }));
    await this.#timed('homeScreenMs', () => this.#waitForHome(timeout));
    this.quick = true;
  }

  /** Keep the iPhone as it is after its first start, for the next runs. It has to be off for that, or its files do not fit together. */
  async #keep() {
    const { OPEN_SIMULATOR_KEEP: keep, OPEN_SIMULATOR_STARTED: started } = process.env;
    if (!keep || started !== this.udid) return;
    delete process.env.OPEN_SIMULATOR_KEEP;
    await this.simctl(['shutdown', this.udid]);
    await keepIphone(this.udid, keep).catch(() => {}); // the next run starts as slowly as this one, and that is all
    await this.simctl(['bootstatus', this.udid, '-b'], { timeout: BOOT_TIMEOUT });
    await this.#waitForHome(BOOT_TIMEOUT);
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
    this.#server?.close();
    // The simulator keeps it, also when it is off.
    for (const [option, value] of Object.entries(this.#found)) await this.simctl(['ui', this.udid, option, value], { check: false });
    this.#found = {};
    if (this.#corrections) {
      const back = ([name, value]) => (value === undefined ? this.#defaults('delete', '-g', name) : this.#defaults('write', '-g', name, '-bool', 'YES'));
      await Promise.all([[SAFARI_TIPS], ...this.#corrections].map(back));
    }
    if (this.#steady) await this.simctl(['status_bar', this.udid, 'clear'], { check: false });
    if (this.#sideways && !this.startedHere) await this.#hold('portrait').catch(() => {});
    if (this.#enrolledBefore === false) await this.#notify('-s', ENROLLED, '0', '-p', ENROLLED).catch(() => {});
    if (this.#turner) await rm(this.#turner, { recursive: true, force: true });
    if (this.#slower) await rm(dirname(this.#slower), { recursive: true, force: true });
    if (this.startedHere) await this.simctl(['shutdown', this.udid], { check: false });
    for (const file of this.#printed.splice(0)) await rm(file, { force: true });
  }

  /** With `grant`, the app does not have to ask for its permissions. Returns the name of the app. */
  async install(path, { grant = false, update = false } = {}) {
    if (!path.endsWith('.zip')) {
      this.updated = update ? await this.#newerThanInstalled(path) : undefined;
      await this.simctl(['install', this.udid, path]);
      const { code, stdout } = await exec('plutil', ['-extract', 'CFBundleIdentifier', 'raw', join(path, 'Info.plist')], { check: false });
      const app = code === 0 ? stdout.trim() : undefined;
      this.#installedApp = app;
      if (grant) {
        if (!app) throw new Error(`${path} has no readable Info.plist, so its permissions cannot be granted`);
        await this.#setPermissions(app, iosChanges({ all: 'allow' }));
      }
      return app;
    }
    const dir = await mkdtemp(join(tmpdir(), 'open-simulator-'));
    try {
      await exec('ditto', ['-x', '-k', path, dir]);
      const app = (await readdir(dir)).find((f) => f.endsWith('.app'));
      if (!app) throw new Error(`${path} has no .app at its top level`);
      return await this.install(join(dir, app), { grant, update });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  async #setPermissions(app, changes) {
    for (const [verb, service] of changes) await this.simctl(['privacy', this.udid, verb, service, app]);
    if (!changes.some(([, service]) => service === 'photos')) return;
    // simctl notes the photos in the form from before iOS 14. Apps do not see that, and ask again.
    await this.#permissionNotes(`UPDATE access SET auth_version = 2 WHERE service = 'kTCCServicePhotos' AND client = '${app.replaceAll("'", "''")}'`);
  }

  /** The folder of the simulator's own files. */
  get #data() {
    return join(folderOf(this.udid), 'data');
  }

  /** Read or change what the simulator notes about the permissions of its apps. */
  async #permissionNotes(sql, options) {
    const notes = join(this.#data, 'Library', 'TCC', 'TCC.db');
    return (await exec('sqlite3', ['-cmd', '.timeout 10000', notes, sql], options)).stdout.trim();
  }

  /**
   * An app that reads the clipboard itself, as Flutter does for its fields, makes iOS ask whether it may paste. A flow
   * did not ask for that when it types "Zoë". Returns what puts back the answer from before.
   */
  async #allowPaste() {
    const client = this.#last?.name.replaceAll("'", "''");
    if (!client) return async () => {};
    const row = `service = 'kTCCServicePasteboard' AND client = '${client}'`;
    const note = (sql) => this.#permissionNotes(sql, { check: false });
    const before = await note(`SELECT auth_value FROM access WHERE ${row}`);
    await note(`INSERT OR REPLACE INTO access (service, client, client_type, auth_value, auth_reason, auth_version, flags) VALUES ('kTCCServicePasteboard', '${client}', 0, 2, 2, 1, 0)`);
    return () => note(/^\d$/.test(before) ? `UPDATE access SET auth_value = ${before} WHERE ${row}` : `DELETE FROM access WHERE ${row}`);
  }

  /**
   * With `fresh`, the app starts as if it was just installed: without its files, settings and permissions.
   * Without `restart`, an app that still runs comes back as it was left. Returns the names in `permissions` that cannot be set here.
   */
  async launch(app, { fresh = false, restart = true, permissions } = {}) {
    if (fresh) await this.#forget(app);
    if (fresh || restart) this.#hints.forget();
    if (app === SAFARI) await this.#calmApps();
    const before = this.#app;
    this.#app = undefined;
    this.#title = undefined;
    if (permissions) await this.#setPermissions(app, iosChanges(permissions));
    const frames = await this.#fewerFrames(app).catch(() => {}); // an app that is only slow is better than none
    const since = Date.now();
    // simctl puts this file inside the data folder of the simulator, whatever the path.
    const name = `/tmp/open-simulator-${since}.txt`;
    const errors = join(this.#data, name);
    this.#printed.push(errors);
    const { stdout } = await this.#timed('lastLaunchMs', () =>
      this.simctl(['launch', ...(restart ? ['--terminate-running-process'] : []), `--stderr=${name}`, this.udid, app, ...TYPED_AS_IS, ...this.#language], { env: { ...this.#zone, ...frames } }),
    );
    const pid = Number(stdout.match(/:\s*(\d+)\s*$/)?.[1]);
    const without = missingOn('ios', permissions ?? {});
    if (!pid) return without;
    this.#processes.add(pid);
    this.#firstLaunch ??= since;
    // An app that came back still writes to the file of its start.
    this.#app = this.#last = before?.pid === pid ? { ...before, behind: false } : { name: app, pid, since, errors };
    await sleep(LAUNCH_CHECK);
    const crash = await this.takeCrash();
    if (crash) throw new Error(`${app} closed right after it opened: ${crash.text}`);
    return without;
  }

  /** Compare the app in `path` with the one on the simulator, and end that one, as an update does. */
  async #newerThanInstalled(path) {
    const read = async (folder, key) => {
      const { code, stdout } = await exec('plutil', ['-extract', key, 'raw', join(folder, 'Info.plist')], { check: false });
      return code === 0 ? stdout.trim() : '';
    };
    const version = async (folder) => Promise.all(['CFBundleShortVersionString', 'CFBundleVersion'].map((key) => read(folder, key)));
    const app = await read(path, 'CFBundleIdentifier');
    if (!app) throw new Error(`${path} has no readable Info.plist, so it cannot be compared with the version on the simulator`);
    const { stdout } = await this.simctl(['get_app_container', this.udid, app, 'app'], { check: false });
    if (!stdout.trim()) throw new Error(`update: true installs a new version over an older one, but ${app} is not on the simulator. Install the older version first, start it and use it`);
    const [old, now] = await Promise.all([version(stdout.trim()), version(path)]);
    const says = ([short, build]) => `${short || '?'} (${build || '?'})`;
    if ((compareVersions(now[0], old[0]) || compareVersions(now[1], old[1])) <= 0) {
      throw new Error(`version ${says(now)} of ${app} is not higher than ${says(old)}, which is on the simulator, so nobody would get it as an update. Raise CFBundleShortVersionString or CFBundleVersion in the app`);
    }
    await this.simctl(['terminate', this.udid, app], { check: false });
    if (this.#app?.name === app) this.#app = undefined;
    await this.#untilSaved(app);
    return { from: says(old), to: says(now) };
  }

  /**
   * Wait until the settings of an app (UserDefaults) are on disk. A service of iOS keeps them in memory and writes them
   * some time later, also after the app has ended, and an app that is installed over the old one gets only what is on disk.
   */
  async #untilSaved(app) {
    const data = (await this.simctl(['get_app_container', this.udid, app, 'data'], { check: false })).stdout.trim();
    if (!data) return;
    const folder = join(data, 'Library', 'Preferences');
    const files = (await readdir(folder).catch(() => [])).filter((name) => name.endsWith('.plist')).map((name) => name.slice(0, -'.plist'.length));
    // Both in the same form. Without a single value, there may be no file at all.
    const read = async (file, input) => {
      const { stdout } = await exec('plutil', ['-convert', 'xml1', '-o', '-', file], { check: false, input });
      return stdout.includes('<key>') ? stdout : '';
    };
    const isSaved = async (name) => {
      const inMemory = (await this.simctl(['spawn', this.udid, 'defaults', 'export', join(folder, name), '-'], { check: false })).stdout;
      return (await read('-', inMemory)) === (await read(join(folder, `${name}.plist`)));
    };
    const end = Date.now() + SAVE_TIME;
    for (const name of new Set([app, ...files])) {
      while (!(await isSaved(name)) && Date.now() < end) await sleep(250);
    }
  }

  /** The files of the app that is tested, as anybody who has the app can read them. */
  async *received() {
    yield* filesOfBundle(await this.#folderOfApp());
  }

  async #folderOfApp() {
    const app = this.#last?.name ?? this.#installedApp;
    if (!app) throw new Error('this flow has not opened an app yet. Put a launch step first');
    const { stdout } = await this.simctl(['get_app_container', this.udid, app, 'app'], { check: false });
    if (!stdout.trim()) throw new Error(`${app} is not installed`);
    return stdout.trim();
  }

  /** The files of the app that is tested with their sizes, and the dots of the screen, which has three for each point. */
  async appWeight() {
    const files = await weighBundle(await this.#folderOfApp());
    const { width, height } = await this.screenSize();
    return { files, screen: [width * 3, height * 3] };
  }

  /** What in the settings of the app opens it to others. */
  async insecure() {
    const file = join(await this.#folderOfApp(), 'Info.plist');
    // An app without this setting may use encrypted connections only.
    const { code, stdout } = await exec('plutil', ['-extract', 'NSAppTransportSecurity', 'json', '-o', '-', file], { check: false });
    return judgeIosApp(code === 0 ? JSON.parse(stdout) : {});
  }

  /** What a Flutter app is launched with to draw fewer pictures. Without a graphics card, it is too busy with them to answer. */
  async #fewerFrames(app) {
    if (!(Number(FLUTTER_FRAMES) >= 1)) return undefined;
    const { stdout } = await this.simctl(['get_app_container', this.udid, app, 'app'], { check: false });
    const isFlutter = stdout.trim() && (await stat(join(stdout.trim(), 'Frameworks', 'Flutter.framework')).catch(() => undefined));
    if (!isFlutter) return undefined;
    if (!this.#slower) {
      const library = join(await mkdtemp(join(tmpdir(), 'open-simulator-')), 'frames.dylib');
      const sdk = ['--sdk', 'iphonesimulator', 'clang', '-arch', 'x86_64', '-arch', 'arm64', '-mios-simulator-version-min=15.0'];
      await exec('xcrun', [...sdk, '-dynamiclib', '-fobjc-arc', '-framework', 'Foundation', '-framework', 'QuartzCore', SLOWER, '-o', library], { timeout: COMMAND_TIMEOUT });
      this.#slower = library;
    }
    return { SIMCTL_CHILD_DYLD_INSERT_LIBRARIES: this.#slower, SIMCTL_CHILD_OPEN_SIMULATOR_FRAMES: FLUTTER_FRAMES };
  }

  /**
   * A link opens Safari or another app without the arguments of `launch`, so there the settings of the simulator count. They also keep Safari's tip away.
   * An app reads them when it starts. `stop` puts back what was there.
   */
  async #calmApps() {
    if (this.#corrections) return;
    const { stdout } = await this.#defaults('read', '-g');
    const before = CORRECTIONS.map((name) => [name, stdout.match(new RegExp(`^\\s*${name} = "?(\\w+)"?;`, 'm'))?.[1]]);
    this.#corrections = before.filter(([, value]) => value !== '0');
    await Promise.all([
      this.#defaults('write', '-g', SAFARI_TIPS, '-dict', 'TipForMoreButton', '-int', '3'),
      ...this.#corrections.map(([name]) => this.#defaults('write', '-g', name, '-bool', 'NO')),
    ]);
  }

  #defaults(...args) {
    return this.simctl(['spawn', this.udid, 'defaults', ...args], { check: false });
  }

  /** For the apps that are launched from here on. */
  async setLanguage(code) {
    this.#language = ['-AppleLanguages', `(${code})`, '-AppleLocale', code.replace(/-/g, '_')];
  }

  /** For the apps that are launched from here on. */
  async setTimezone(zone) {
    this.#zone = { SIMCTL_CHILD_TZ: zone };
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
    await this.#defaults('delete', app);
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

  /** The errors that the apps of this flow wrote to the log since its start or the last call. */
  async takeErrors() {
    if (!this.#processes.size) throw new Error('this flow has not opened an app yet. Put this step after launch');
    const ours = [...this.#processes].map((pid) => `processIdentifier == ${pid}`).join(' OR ');
    const minutes = Math.ceil((Date.now() - this.#firstLaunch) / 60_000) + 1;
    const { stdout } = await this.simctl(['spawn', this.udid, 'log', 'show', '--last', `${minutes}m`, '--info', '--style', 'compact', '--predicate', `(${ours}) AND (${IOS_ERRORS})`]);
    const { errors, last } = errorsInIosLog(stdout, { after: this.#checkedUntil });
    this.#checkedUntil = last;
    return errors;
  }

  /**
   * The app that the flow opened, if it closed since the last call, as `{app, text}`.
   * An app in the simulator is a process of this Mac, so whether it still runs is known at once.
   */
  async takeCrash() {
    const app = this.#app;
    if (!app || isRunning(app.pid)) return undefined;
    this.#app = undefined;
    const deadline = Date.now() + this.crashPatience;
    // Known at once, while the report can take a minute.
    const printed = (await readFile(app.errors, 'utf8').catch(() => '')).split('\n').filter((line) => LAST_WORDS.test(line));
    if (printed.length) return { app: app.name, text: printed.join('\n') };
    for (;;) {
      const reason = await this.#crashReason(app);
      if (reason) return { app: app.name, text: reason };
      // iOS ends apps in the background when it needs their memory. That is no crash.
      if (Date.now() >= deadline) return app.behind ? undefined : { app: app.name, text: 'it closed and left no crash report' };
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
    await this.#calmApps();
    await this.simctl(['openurl', this.udid, url]);
  }

  /**
   * Scroll until a tap at this point can work. Returns whether the screen moved.
   * iOS lists what lies below the screen, and keeps touches on its bar at the bottom to itself.
   */
  async approach(x, y) {
    const before = this.#seen ?? (await this.elements());
    const { width, height } = screenOf(before);
    if (y < height - HOME_BAR) return false;
    const from = Math.round(height * 0.7);
    const to = Math.max(Math.round(from - (y - height / 2)), Math.round(height * 0.2));
    const at = Math.min(Math.max(x, 1), width - 1);
    if (await this.#drag({ x: at, y: from }, { x: at, y: to }, before)) return true;
    return this.#changed(before, Math.min(MOVE_TIME, this.patienceToMove));
  }

  async tap(x, y) {
    if (x < 0 || y < 0) throw new Error(`${x},${y} is outside the screen. Put a scrollTo step first`);
    // An iPhone switch ignores a finger that is gone at once.
    const onSwitch = this.#seen?.some((e) => e.role === 'CheckBox' && holds(e, { x, y }));
    const own = Boolean(this.#seen) && ownFields(this.#tree).some((f) => holds(f, { x, y }));
    const slider = this.#seen && (sliderAt(this.#tree, { x, y }) ?? flutterSliders(this.#tree).find(({ node }) => holds(node.frame, { x, y })));
    const wheels = this.#seen && wheelsAt(this.#tree, { x, y });
    if (wheels?.length && Math.abs(y - center(wheels[0].frame).y) < WHEEL_ROW / 2) {
      // The row in the middle is chosen already. On the wheels of a time, a tap there opens a keyboard over them.
      this.#tapped = { x, y, wheels };
      return;
    }
    const row = this.#seen && flutterWheels(this.#tree).find(({ frame }) => holds(frame, { x, y }));
    const button = this.#seen && dateButtonAt(this.#tree, { x, y });
    const calendar = this.#seen && !button && calendarAt(this.#tree, { x, y });
    await this.#touch(['tap', '-x', String(x), '-y', String(y), ...(onSwitch ? ['--hold', '0.1'] : [])]).catch((err) => {
      if (!slider || !CUT_SHORT.test(err.message)) throw err; // a tap does nothing to a slider, so nothing is lost
    });
    this.#tapped = { x, y, own, slider, wheels, row, ...((button || calendar) && { date: { button } }) };
    this.#replaces = false;
  }

  async doubleTap(x, y) {
    // iOS wants the second tap within 0.35 seconds. With the usual gap it came too late in 9 of 45 tries on a free cloud Mac.
    await this.#touch(['gesture', 'double-tap', '-x', String(x), '-y', String(y), '--interval', '0.02']);
  }

  async longPress(x, y) {
    await this.#touch(['tap', '-x', String(x), '-y', String(y), '--hold', String(HOLD_TIME / 1000)]);
  }

  /** A touch that axe cut short counts when the screen changed. It is not repeated, because it can have arrived unseen. */
  async #touch(args) {
    const before = this.#seen;
    try {
      await this.axe(args);
    } catch (err) {
      if (!before || !(CUT_SHORT.test(err.message) || BLOCKED.test(err.message))) throw err;
      if (!(await this.#changed(before, this.patienceToMove))) throw err;
    }
  }

  /** axe presses the keys of an English keyboard. Other text is pasted, with Command+V. */
  async type(text) {
    if (this.#tapped?.slider) return this.#slide(text);
    if (this.#tapped?.wheels?.length) return this.#turnWheels(this.#tapped.wheels, text);
    if (this.#tapped?.row) return this.#turnFlutterWheel(this.#tapped.row, text);
    if (this.#tapped?.date) return this.#setDate(this.#tapped, text);
    if (isWhen(text) && isForFlutter(await this.#describe(), text)) return this.#setFlutter(text);
    if (/^[\x20-\x7e]*$/.test(text)) {
      const safe = new RegExp(`${CUT_SHORT.source}|${BLOCKED.source}|${REFUSED.source}`);
      return this.#enter(text, (rest) => this.axe(['type', '--stdin'], { input: rest, sensitive: true, safe }));
    }
    const before = (await this.simctl(['pbpaste', this.udid], { check: false, env: UTF8 })).stdout;
    await this.copy(text);
    const askAgain = await this.#allowPaste();
    try {
      await this.#enter(text, () => this.axe(['key-combo', '--modifiers', '227', '--key', '25']));
    } finally {
      await askAgain();
      await this.copy(before);
    }
  }

  /** Drag the knob of the slider that was tapped, and look where it got to. `axe slider` drags once, and stops up to 10% too early on a short one. */
  async #slide(text) {
    const percent = Number(text.match(/^\s*(\d+(?:\.\d+)?)\s*%\s*$/)?.[1] ?? NaN);
    if (!(percent <= 100)) throw new Error('a slider on iOS takes how far along it is, from 0% to 100%');
    const { x, y, slider: tapped } = this.#tapped;
    if (tapped.isDragged) return this.#dragOnTrack(tapped, percent);
    if (tapped.track) return this.#slideOnTrack(tapped, percent);
    if (isWebSlider(tapped)) return this.#slideOnPage(tapped, percent);
    for (let attempt = 1; ; attempt++) {
      const { width } = screenOf(await this.elements());
      const slider = sliderAt(this.#tree, { x, y });
      if (!slider) throw new Error('the slider went away while it was set');
      const { frame, AXValue: at } = slider;
      if (Math.round(at * 100) === Math.round(percent)) return;
      const missing = (percent / 100 - at) * frame.width;
      if (attempt === 5) {
        if (Math.abs(missing) <= 1) return; // a finger cannot be more exact
        throw new Error(`the slider stops at ${Math.round(at * 100)}%, not at ${percent}%. One with steps stops at its steps only`);
      }
      const from = frame.x + KNOB_WIDTH / 2 + at * (frame.width - KNOB_WIDTH);
      // Past the end does no harm, and gets there for sure.
      const more = percent === 0 || percent === 100 ? KNOB_WIDTH : DRAG_START;
      const to = Math.min(width - 1, Math.max(1, from + missing + Math.sign(missing) * more));
      await this.#cutShort(['drag', '--hold', '0.2', '--start-x', from.toFixed(1), '--start-y', String(y), '--end-x', to.toFixed(1), '--end-y', String(y)]);
    }
  }

  /** Where the slider of a Flutter app stands now. */
  async #flutterSlider({ track }) {
    await this.elements();
    const slider = flutterSliders(this.#tree).find((one) => one.track.x === track.x && one.track.y === track.y);
    if (!slider) throw new Error('the slider went away while it was set');
    return slider;
  }

  /** A Flutter slider in the look of iOS follows a finger on its knob, after a first part of the way that differs. */
  async #dragOnTrack(tapped, percent) {
    let lost = FLUTTER_DRAG_START;
    let isMirrored = false;
    let now = await this.#flutterSlider(tapped);
    for (let attempt = 1; Math.round(now.at * 100) !== Math.round(percent); attempt++) {
      if (attempt === 7) throw new Error(`the slider stops at ${Math.round(now.at * 100)}%, not at ${percent}%. One with steps stops at its steps only`);
      const { width } = screenOf(this.#seen);
      const [start, end] = isMirrored ? [now.end, now.start] : [now.start, now.end];
      const from = start + now.at * (end - start);
      const missing = (percent / 100 - now.at) * (end - start);
      const to = Math.min(width - 1, Math.max(1, from + missing + Math.sign(missing) * lost));
      const { at } = now;
      await this.#cutShort(['drag', '--hold', '0.2', '--start-x', from.toFixed(1), '--start-y', now.y.toFixed(1), '--end-x', to.toFixed(1), '--end-y', now.y.toFixed(1)]);
      for (const until = Date.now() + Math.min(SLIDE_TIME, this.patienceToMove); (now = await this.#flutterSlider(tapped)).at === at && Date.now() < until; ) await sleep(300);
      // Where people read from right to left, the knob stands on the other side, and iOS does not tell.
      if (now.at === at) {
        if (isMirrored) lost += FLUTTER_DRAG_START / 2; // neither side moved it, so the way was too short
        isMirrored = !isMirrored;
      } else if (now.at > 0 && now.at < 1) lost = Math.max(0, Math.abs(to - from) - Math.abs((now.at - at) * (end - start)));
    }
  }

  /** The slider of a Flutter app jumps to the finger, and says where it got to. */
  async #slideOnTrack(tapped, percent) {
    const { track } = tapped;
    const read = () => this.#flutterSlider(tapped);
    let now = await read();
    let x = now.start + (percent / 100) * (now.end - now.start);
    for (let attempt = 1; Math.round(now.at * 100) !== Math.round(percent); attempt++) {
      if (attempt === 5) throw new Error(`the slider stops at ${Math.round(now.at * 100)}%, not at ${percent}%. One with steps stops at its steps only`);
      const before = now.at;
      await this.#cutShort(['tap', '-x', x.toFixed(1), '-y', now.y.toFixed(1)]);
      for (const until = Date.now() + Math.min(SLIDE_TIME, this.patienceToMove); (now = await read()).at === before && Date.now() < until; ) await sleep(300);
      x += (percent / 100 - now.at) * (now.end - now.start);
      x = Math.min(track.x + track.width - 1, Math.max(track.x + 1, x));
    }
  }

  /** The slider of a page jumps to the finger. A tap at each end tells its smallest and its largest value. */
  async #slideOnPage({ frame, AXValue }, percent) {
    const y = frame.y + frame.height / 2;
    let value = Number(AXValue);
    const read = async () => {
      const { stdout } = await this.axe(['describe-ui', '--point', `${Math.round(frame.x + frame.width / 2)},${Math.round(y)}`]);
      const slider = sliderAt(JSON.parse(stdout), { x: frame.x + frame.width / 2, y });
      if (!slider) throw new Error('the slider went away while it was set');
      return Number(slider.AXValue);
    };
    const press = async (x) => {
      const before = value;
      // A busy Mac can lose a tap, also when axe reports success. The same tap again does no harm.
      for (let attempt = 1; attempt <= 2 && value === before; attempt++) {
        await this.#cutShort(['tap', '-x', x.toFixed(1), '-y', y.toFixed(1)]);
        for (const until = Date.now() + Math.min(SLIDE_TIME, this.patienceToMove); (value = await read()) === before && Date.now() < until; ) await sleep(300);
      }
      return value;
    };
    const smallest = await press(frame.x + 1);
    const largest = await press(frame.x + frame.width - 1);
    if (smallest === largest) throw new Error(`the slider stays at ${value}`);
    const way = frame.width - WEB_KNOB_WIDTH;
    let at = frame.x + WEB_KNOB_WIDTH / 2 + (percent / 100) * way;
    for (let attempt = 1; ; attempt++) {
      const share = (value - smallest) / (largest - smallest);
      if (Math.round(share * 100) === Math.round(percent)) return;
      const missing = (percent / 100 - share) * way;
      if (attempt > 1 && Math.abs(missing) <= 1) return; // a finger cannot be more exact
      if (attempt === 5) throw new Error(`the slider stops at ${Math.round(share * 100)}%, not at ${percent}%. One with steps stops at its steps only`);
      if (attempt > 1) {
        at += missing;
        // A finger on the knob does not move it, so it goes to the far end first.
        await press(share < 0.5 ? frame.x + frame.width - 1 : frame.x + 1);
      }
      await press(Math.min(frame.x + frame.width - 1, Math.max(frame.x + 1, at)));
    }
  }

  /** Set a date, a time or both in what a button opens, or in a calendar that is part of the screen. */
  async #setDate({ x, y, date: { button } }, text) {
    const phone = {
      patience: this.patienceToMove,
      pause: 300,
      read: async () => {
        await this.elements();
        return this.#tree;
      },
      tap: (point) => this.#touch(['tap', '-x', String(point.x), '-y', String(point.y)]),
      turn: (wheels, to) => this.#turnWheels(wheels, to),
    };
    await setDate(phone, { point: { x, y }, button }, text);
  }

  /** Set the calendar or the clock of a Flutter app. */
  async #setFlutter(text) {
    const phone = {
      patience: this.patienceToMove,
      pause: 300,
      read: async () => androidNodes(await this.#describe()),
      tap: (point) => this.#touch(['tap', '-x', String(point.x), '-y', String(point.y)]),
      drag: async (from, to) => void (await this.#drag(from, to, await this.elements())),
      clear: () => this.clear(),
      write: (value) => this.type(value),
      replace: async (value) => {
        await this.clear();
        await this.type(value);
      },
      locale: async () => (this.#language?.[3] ?? (await this.simctl(['spawn', this.udid, 'defaults', 'read', '-g', 'AppleLocale'], { check: false })).stdout.trim()).replace(/[_@].*/, '') || 'en',
    };
    await setPicker(phone, text);
  }

  async #turnFlutterWheel(wheel, text) {
    const { x, y } = wheel.frame;
    const phone = {
      height: screenOf(await this.elements()).height,
      patience: Math.min(SLIDE_TIME, this.patienceToMove),
      pause: Math.min(400, this.patienceToMove),
      read: async () => {
        await this.elements();
        const now = flutterWheels(this.#tree).find(({ frame }) => frame.x === x && frame.y === y);
        if (!now) throw new Error('the wheel went away while it was turned');
        return now.AXValue;
      },
      tap: (point) => this.#cutShort(['tap', '-x', String(point.x), '-y', String(point.y)]),
      drag: (from, to) => this.#cutShort(['drag', '--hold', '0.2', '--start-x', String(from.x), '--start-y', String(from.y), '--end-x', String(to.x), '--end-y', String(to.y)]),
    };
    await turnFlutterWheel(phone, wheel, text);
  }

  /** A touch after which the next look tells how far it got. */
  async #cutShort(args) {
    const before = this.#seen;
    await this.axe(args).catch(async (err) => {
      const blocked = BLOCKED.test(err.message);
      if (!blocked && !CUT_SHORT.test(err.message)) throw err;
      // A finger that is released late moves the screen late, and the next touch must not mix with it.
      if (blocked && before) await this.#changed(before, BLOCKED_SETTLE_TIME);
    });
  }

  /** Turn the wheels of a date, a time or a few words. Where a wheel comes to rest is not sure, so each is looked at until it is right. */
  async #turnWheels(wheels, text) {
    const { height } = screenOf(await this.elements());
    for (const { wheel, missing } of turnsFor(wheels, text)) {
      const { frame } = wheels[wheel];
      const middle = { x: Math.round(frame.x + frame.width / 2), y: Math.round(frame.y + frame.height / 2) };
      const read = async () => {
        const { stdout } = await this.axe(['describe-ui', '--point', `${middle.x},${middle.y}`]);
        const [found] = [JSON.parse(stdout)].flat();
        const now = Number.isInteger(found?.AXValue) ? found.AXValue : wheelsAt(found, middle)[wheel]?.AXValue;
        if (now === undefined) throw new Error('the wheel went away while it was turned');
        return now;
      };
      let row = await read();
      for (let stuck = 0; missing(row) !== 0; ) {
        const rows = missing(row);
        const before = row;
        const way = Math.sign(rows);
        // Far rows are pulled to the middle, from the other side of the wheel and as far as the screen allows.
        const start = middle.y + way * ROWS_TO_TAP * WHEEL_ROW;
        const end = Math.min(height - HOME_BAR, Math.max(STATUS_BAR, start - rows * WHEEL_ROW));
        const touch =
          Math.abs(rows) <= ROWS_TO_TAP
            ? ['tap', '-x', String(middle.x), '-y', String(middle.y + rows * WHEEL_ROW)]
            : ['drag', '--hold', '0.2', '--start-x', String(middle.x), '--start-y', String(start), '--end-x', String(middle.x), '--end-y', String(end)];
        await this.#cutShort(touch);
        row = await this.#rowAtRest(read, before);
        // A date that the app does not allow turns back.
        stuck = Math.abs(missing(row)) < Math.abs(rows) ? 0 : stuck + 1;
        if (stuck === 3) throw new Error(`the wheel does not turn to ${text}. The app may not allow it`);
      }
    }
  }

  /** The row that a wheel shows once it stands still. */
  async #rowAtRest(read, before) {
    const until = Date.now() + Math.min(SLIDE_TIME, this.patienceToMove);
    for (let last = before; ; ) {
      await sleep(400);
      const row = await read();
      if (row === last && (row !== before || Date.now() >= until)) return row;
      last = row;
    }
  }

  /** The text on the clipboard. */
  async copied() {
    return (await this.simctl(['pbpaste', this.udid], { env: UTF8 })).stdout;
  }

  /** Put a text on the clipboard. simctl reads and writes letters beyond English correctly only when it is told to use UTF-8. */
  async copy(text) {
    await this.simctl(['pbcopy', this.udid], { input: text, sensitive: true, env: UTF8 });
  }

  /** Send text to the field that has the focus, and send again what did not arrive. */
  async #enter(text, send) {
    const own = this.#tapped?.own;
    const place = this.#tapped;
    const replaces = this.#replaces;
    this.#replaces = false;
    const before = await this.#look(own);
    let rest = text;
    for (let attempt = 1; ; attempt++) {
      let failure;
      try {
        await send(rest);
      } catch (err) {
        if (!BLOCKED.test(err.message) && !CUT_SHORT.test(err.message)) throw err;
        failure = err;
      }
      // A busy Mac can let through a part of the text only, also when axe reports success. The field tells how much.
      const { typed, screen, fields, values } = await this.#typed(before, text, failure, own);
      if (replaces && isAppended(before.values, values, text)) {
        await this.clear();
        return this.#enter(text, send);
      }
      if (typed === text.length) {
        this.#entered = values.find((value, i) => value !== before.values[i]);
        const index = place ? before.fields.findIndex((f) => f.frame && !f.covered && holds(f.frame, place)) : -1;
        if (index >= 0) this.#hints.learn(before.fields, fields, index);
        return;
      }
      if (failure && (typed === undefined || BLOCKED.test(failure.message))) throw failure; // a held key would mix with the rest
      // Text that changed something else than a field went there, and must not go there twice.
      if (!failure && (typed === undefined || (!typed && screen !== before.screen))) return;
      if (attempt === 5) throw failure ?? new Error(typed ? `only ${typed} of ${text.length} characters arrived in the text field` : 'the text arrived in no field. Tap the field first, and wait for what the tap opens');
      rest = text.slice(typed);
      // A busy Mac can lose the tap that chose the field, also when axe reports success. The same tap again does no harm there.
      const tapped = this.#tapped;
      if (!typed && tapped && fields.some((f) => f.frame && holds(f.frame, tapped))) {
        await this.tap(tapped.x, tapped.y);
        this.#tapped = tapped;
      }
    }
  }

  /** How much of `text` is in a field once nothing more arrives, and the screen then. Undefined when that is not clear. */
  async #typed(before, text, failure, own) {
    let typed = null;
    let changed = Date.now();
    for (;;) {
      const { values, screen, fields } = await this.#look(own);
      const now = typedLength(before.values, values, text);
      if (now === text.length || (now === undefined && !failure)) return { typed: now, screen, fields, values };
      if (now !== typed) changed = Date.now();
      else if (Date.now() - changed > this.typingQuiet) return { typed: now, screen, fields, values };
      typed = now;
      await sleep(500);
    }
  }

  /**
   * The screen, what is in each text field, and whether any of them holds more than its own name.
   * With `own`, only what the app draws itself: to look for the rest takes about 10 seconds on a free cloud Mac.
   */
  async #look(own = false) {
    const tree = await (own ? this.#ownTree() : this.#describe());
    const fields = [];
    const visit = (node) => {
      if (isField(node)) fields.push(node);
      (node.children ?? []).forEach(visit);
    };
    [tree].flat().forEach(visit);
    return {
      tree,
      fields,
      keyboard: /"(UIKeyboard|SystemInputAssistantView)/.test(JSON.stringify(tree)),
      screen: JSON.stringify(parseAxe(tree)),
      values: fields.map((f) => String(f.AXValue ?? '')),
      filled: fields.some((f) => f.AXValue && f.AXValue !== f.AXLabel),
    };
  }

  /**
   * Empty the field. Returns false when nothing changed on screen although a field holds text.
   * An empty field can report its placeholder as text, which never goes away. What the flow typed itself is no placeholder, so this fails if it stays. With `toType` and
   * the text that comes next, this waits only a moment for a change, because `type` then sees whether something was left.
   */
  async clear({ toType = false, text } = {}) {
    if (toType && (this.#tapped?.slider || this.#tapped?.wheels?.length || this.#tapped?.row || this.#tapped?.date)) return true;
    const own = this.#tapped?.own;
    let before = await this.#look(own);
    if (toType) {
      // The calendar of a Flutter app takes a moment to open, on a free cloud Mac over 5 seconds, and other fields can stand on the page.
      const isOnField = (look) => look.keyboard || look.fields.some((f) => this.#tapped && f.frame && holds(f.frame, this.#tapped));
      for (const until = Date.now() + Math.min(PICKER_TIME, this.patienceToMove); isWhen(text ?? ''); before = await this.#look(own)) {
        if (isForFlutter(before.tree, text)) return true;
        if (isOnField(before) || Date.now() >= until) break;
        await sleep(500);
      }
      // Without a field or a keyboard the text would go nowhere, and axe would report success.
      for (const until = Date.now() + Math.min(FIELD_TIME, this.patienceToMove); !before.fields.length && !before.keyboard; before = await this.#look(own)) {
        if (Date.now() >= until) throw new Error('no text field is selected');
        await sleep(500);
      }
    }
    // The same text again would look as if none arrived.
    const tapped = before.fields.findIndex((f) => this.#tapped && f.frame && holds(f.frame, this.#tapped));
    const held = tapped < 0 ? before.values : [before.values[tapped]];
    const quick = toType && Boolean(text) && !held.some((value) => value === text || (/^[•●]+$/.test(value) && value.length === text.length));
    // With several fields and no tap before, nobody can tell which one is meant.
    const isTyped = !toType && held.length === 1 && Boolean(held[0]) && held[0] === this.#entered;
    for (let attempt = 1; ; attempt++) {
      let failure;
      try {
        // Command+A, then Delete. Doing both twice does no harm.
        await this.axe(['key-combo', '--modifiers', '227', '--key', '4']);
        await this.key('delete');
      } catch (err) {
        if (!CUT_SHORT.test(err.message)) throw err;
        failure = err;
      }
      if (!failure && !before.filled) return true;
      // A busy Mac can lose either key, also when axe reports success.
      const { cleared, same } = await this.#cleared(before, quick && attempt === 1 && !failure ? Math.min(EMPTY_TIME, this.typingQuiet) : this.typingQuiet, own);
      if (cleared) return true;
      if (quick && same && !failure) {
        this.#replaces = true;
        return false;
      }
      if (attempt === (isTyped ? 5 : 3)) {
        if (failure) throw failure;
        if (isTyped) throw new Error('the field still holds what was typed into it. Tap it first');
        return false;
      }
    }
  }

  /** Whether a field lost its text within that time, or else whether all are the same. Without Command+A, Delete takes the last letter only. */
  async #cleared(before, patience, own) {
    const started = Date.now();
    for (;;) {
      const { values } = await this.#look(own);
      if (values.length !== before.values.length) return { cleared: true };
      if (values.some((value, i) => value !== before.values[i] && !(value && before.values[i].startsWith(value)))) return { cleared: true };
      if (Date.now() - started > patience) return { cleared: false, same: values.every((value, i) => value === before.values[i]) };
      await sleep(500);
    }
  }

  /** Put a photo or a video into the Photos app, where the pickers of all apps find it. */
  async addMedia(file) {
    await this.simctl(['addmedia', this.udid, resolve(file)]);
  }

  /** Deliver a push notification, as Apple's servers would. iOS drops it silently if the app may not show any. */
  async push({ body, title, data, app = this.#last?.name }) {
    if (!app) throw new Error('push needs app, or a launch step before it');
    // A busy Mac takes a while to leave an app after `home`. Until then iOS hands the message to the app instead of
    // showing it, as it does for the app in front.
    if (this.#app?.behind && this.#app.name === app) await this.#isLeft(Math.min(MOVE_TIME, this.patienceToMove));
    const alert = title === undefined ? { body } : { title: String(title), body };
    await this.simctl(['push', this.udid, app, '-'], { input: JSON.stringify({ ...data, aps: { alert, sound: 'default' } }) });
  }

  /** The notifications of the app launched last, or of another one. */
  async notifications(app = this.opened) {
    return app ? notificationsOf(this.#data, app) : [];
  }

  /** Why an app may show no notification. */
  async whyNotNotified(app = this.opened) {
    return `${app ?? 'the app'} shows none. Somebody has to allow it first, with a tap on "Allow" when the app asks, and an app in front decides itself whether to show one`;
  }

  /** Pull down the notifications and open one, as a person would. */
  async openNotification(note, { signal } = {}) {
    await openNote(
      {
        patience: this.patienceToMove,
        size: async () => screenOf(await this.#ownElements()),
        at: (point) => this.#reader().at(point).catch(() => undefined),
        swipe: (from, to, seconds) => this.#cutShort(['swipe', '--start-x', String(from.x), '--start-y', String(from.y), '--end-x', String(to.x), '--end-y', String(to.y), '--duration', String(seconds)]),
        close: () => this.home(),
      },
      note,
      { signal },
    );
    if (this.#app) this.#app.behind = false;
  }

  async appearance(mode) {
    await this.#change('appearance', mode);
  }

  /** `enrolled` sets up a face, or a finger on older phones. `match` and `noMatch` show that one or another. */
  async biometrics(state) {
    if (state === 'enrolled') {
      this.#enrolledBefore ??= (await this.#notify('-g', ENROLLED)).trim().endsWith('1');
      await this.#notify('-s', ENROLLED, '1', '-p', ENROLLED);
      return;
    }
    // iOS asks in a window of its own, on top of the app. What comes before that window is lost.
    for (const deadline = Date.now() + this.patienceToMove; !isSystem(await this.#ownElements()); await sleep(500)) {
      if (Date.now() > deadline) throw new Error('no app is asking for Face ID or Touch ID. Set it up first with biometrics: enrolled, before the app checks for it');
    }
    await this.#notify(...['pearl', 'fingerTouch'].flatMap((sensor) => ['-p', `com.apple.BiometricKit_Sim.${sensor}.${state.toLowerCase()}`]));
  }

  async #notify(...args) {
    return (await this.simctl(['spawn', this.udid, 'notifyutil', ...args])).stdout;
  }

  async textSize(size) {
    await this.#change('content_size', TEXT_SIZES[size]);
  }

  async #change(option, value) {
    this.#found[option] ??= (await this.simctl(['ui', this.udid, option])).stdout.trim();
    await this.simctl(['ui', this.udid, option, value]);
    await sleep(REDRAW_TIME);
  }

  async key(key) {
    const code = KEYS[key.toLowerCase()];
    if (!code) throw new Error(`unknown key "${key}". Use ${Object.keys(KEYS).join(', ')}`);
    await this.axe(['key', String(code)]);
  }

  async swipe(direction, on) {
    const before = await this.elements();
    await this.#drag(...swipePoints(screenOf(before), direction, on), before);
  }

  async zoom(direction, on) {
    const before = await this.elements();
    const [from, to] = pinchPoints(screenOf(before), direction, on, 'x');
    const radius = (from[1].x - from[0].x) / 2;
    await this.#touch(['gesture', 'pinch', '-x', String(from[0].x + radius), '-y', String(from[0].y), '--radius', String(radius), '--scale', String((to[1].x - to[0].x) / 2 / radius)]);
  }

  /** Pick up what is at `from`, and drop it at `to`. */
  async drag(from, to) {
    await this.#drag(from, to, await this.elements(), undefined, GRIP_TIME);
  }

  /** Returns whether another page came up. */
  async back() {
    const before = await this.elements();
    // The button in the bar at the top, which iOS names itself. Without one, a drag from the left edge does the same.
    const button = before.find((e) => e.id === 'BackButton' && e.width && e.height);
    const { width, height } = screenOf(before);
    const y = Math.round(height / 2);
    // On a busy Mac, axe can report success for input that never arrived, or that moves the screen much later. Without
    // a look, the next `back` would take the late change for its own.
    for (let attempt = 1; attempt <= 2; attempt++) {
      if (button) await this.tap(Math.round(button.x + button.width / 2), Math.round(button.y + button.height / 2));
      else if (await this.#drag({ x: 1, y }, { x: Math.round(width * 0.8), y }, before, isOtherPage)) return true;
      if (await this.#changed(before, this.patienceToMove, isOtherPage)) return true;
    }
    return false;
  }

  /** Turn the phone. Returns false when what is on screen does not turn with it. */
  async rotate(orientation) {
    await this.#hold(orientation);
    const deadline = Date.now() + this.patienceToMove;
    for (;;) {
      if (isWide(await this.#ownElements()) === (orientation === 'landscape')) return true;
      if (Date.now() > deadline) return false;
      await sleep(500);
    }
  }

  async #hold(orientation) {
    if (!this.#turner) {
      const folder = await mkdtemp(join(tmpdir(), 'open-simulator-'));
      await exec('xcrun', ['clang', '-fobjc-arc', '-framework', 'Foundation', TURNER, '-o', join(folder, 'turn')], { timeout: COMMAND_TIMEOUT });
      this.#turner = folder;
    }
    this.#seen = undefined;
    await exec(join(this.#turner, 'turn'), [this.udid, String(HELD[orientation])], { timeout: COMMAND_TIMEOUT });
    this.#sideways = orientation === 'landscape';
  }

  async setLocation(latitude, longitude) {
    await this.simctl(['location', this.udid, 'set', `${latitude},${longitude}`]);
  }

  /** Leave the app for a while, and come back to it. */
  async background(ms, { signal } = {}) {
    const app = this.#app?.name;
    if (!app || this.#app.behind) throw new Error('no app is in front that the flow launched. Put a launch step first');
    await this.home();
    await sleep(ms, signal);
    await this.launch(app, { restart: false });
  }

  async home() {
    for (let attempt = 1; ; attempt++) {
      try {
        await this.axe(['button', 'home']);
        break;
      } catch (err) {
        // On a busy Mac, axe can stop although the button was pressed, so the screen has to tell. On the home screen,
        // pressing it again does no harm.
        if (!CUT_SHORT.test(err.message) && !BLOCKED.test(err.message)) throw err;
        if (await this.#isLeft(this.patienceToMove)) break;
        if (attempt === 2) throw err;
      }
    }
    if (this.#app) this.#app.behind = true;
  }

  /** Whether the home screen comes to the front within that time. */
  async #isLeft(patience) {
    for (const until = Date.now() + patience; ; await sleep(200)) {
      if (isSystem(await this.#ownElements().catch(() => []))) return true;
      if (Date.now() >= until) return false;
    }
  }

  async screenSize() {
    const { width, height } = screenOf(await this.elements());
    return { width, height };
  }

  /** Move a finger over the screen that showed `before`. */
  /** Whether the screen comes to rest at something else than before, within that time. */
  async #changed(before, patience, differs = isDifferent) {
    const deadline = Date.now() + patience;
    let late;
    do {
      late = Date.now() >= deadline;
      if (differs(before, await this.#settled())) return true;
    } while (!late);
    return false;
  }

  /** Returns true when it already saw the screen move. */
  async #drag(from, to, before, differs, rest) {
    const args = [
      ...(rest ? ['drag', '--hold', String(rest / 1000)] : ['swipe']),
      ...['--start-x', String(from.x), '--start-y', String(from.y)],
      ...['--end-x', String(to.x), '--end-y', String(to.y)],
    ];
    for (let attempt = 1; ; attempt++) {
      try {
        await this.axe(args);
        return false;
      } catch (err) {
        // On a busy Mac, axe lifts the finger halfway. That can be far enough, so the screen has to tell.
        const blocked = BLOCKED.test(err.message);
        if (!blocked && !CUT_SHORT.test(err.message)) throw err;
        // A finger that is released late moves the screen late.
        if (await this.#changed(before, blocked ? BLOCKED_SETTLE_TIME : 0, differs)) return true;
        if (blocked || attempt === 3) throw err;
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

  /** Whether an element stays where it is. If not, this waits until the list rests, and the element may be out of sight then. */
  async isAtRest(element) {
    await sleep(500);
    const place = ({ role, text, id, x, y }) => JSON.stringify([role, text, id, Math.round(x), Math.round(y)]);
    if ((await this.elements()).some((e) => place(e) === place(element))) return true;
    await this.#settled();
    return false;
  }

  /** The time that Apple's own pictures show, and a full battery, so that two pictures of one screen are the same. */
  async steadyStatusBar() {
    if (this.#steady) return;
    this.#steady = true;
    await this.simctl(['status_bar', this.udid, 'override', '--time', '9:41', '--dataNetwork', 'wifi', '--wifiMode', 'active', '--wifiBars', '3', '--cellularMode', 'active', '--cellularBars', '4', '--batteryState', 'charged', '--batteryLevel', '100']);
  }

  async screenshot() {
    const wide = isWide(this.#seen ?? (await this.#ownElements().catch(() => [])));
    const dir = await mkdtemp(join(tmpdir(), 'open-simulator-'));
    try {
      const file = join(dir, 'screen.png');
      await this.simctl(['io', this.udid, 'screenshot', file]);
      // simctl takes the picture as if the phone were upright, whatever is on screen.
      if (wide) await exec('sips', ['--rotate', '270', file], { timeout: COMMAND_TIMEOUT });
      return await readFile(file);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  async elements() {
    return (this.#seen = parseAxe((this.#tree = await this.#describe()), this.#hints));
  }

  /** The app that the flow launched last, or else the one that it installed. */
  get opened() {
    return this.#last?.name ?? this.#installedApp;
  }

  /** What shows and what can be tapped, for `explore`. The first name in front after a launch is that of the app. */
  async readScreen() {
    await this.elements();
    const screen = readIosControls(this.#tree);
    this.#title ??= screen.app || undefined;
    return { ...screen, isOwn: screen.isQuestion || Boolean(screen.app && screen.app === this.#title) };
  }

  /** What lies over an element, as text. A list that still moves hides nothing for long, so this looks twice. */
  async coverOf(element) {
    this.#cover = undefined;
    const ask = (point) => this.#reader().at(point);
    try {
      if (!this.quick || !this.#tree || !(await coverOf(this.#tree, element, ask))) return undefined;
      await sleep(500);
      if (!(await this.elements()).some((e) => e.role === element.role && e.text === element.text && Math.abs(e.x - element.x) <= 1 && Math.abs(e.y - element.y) <= 1)) return 'a list that still moves';
      this.#cover = await coverOf(this.#tree, element, ask);
      return this.#cover?.by;
    } catch {
      return undefined; // This axe is too old to be asked point by point, or the app closed the page meanwhile.
    }
  }

  /** Scroll an element out from under a bar at the edge of the screen. Returns whether the screen moved. */
  async uncover(element) {
    const cover = element.coveredBy ? undefined : this.#cover;
    const { height } = screenOf(this.#seen ?? (await this.elements()));
    const { y } = center(element);
    // Something in the middle of the screen, such as a question, is there to be answered first.
    const isBar = !cover?.frame || cover.frame.y + cover.frame.height < height * 0.2 || cover.frame.y > height * 0.8;
    if (!cover || cover.stays || !isBar) return false;
    const before = await this.elements();
    const from = await inSightNear(this.#tree, element, (point) => this.#reader().at(point)).catch(() => undefined);
    if (!from) return false;
    // A little further than needed, so that it does not end right at the edge.
    const to = from.y + (from.y - y) + Math.sign(from.y - y) * 100;
    const end = Math.round(Math.min(Math.max(to, height * 0.12), height * 0.88));
    if (Math.abs(end - from.y) < SHORTEST_MOVE) return false;
    await this.#drag(from, { x: from.x, y: end }, before);
    return this.#changed(before, Math.min(this.patienceToMove, 10_000));
  }

  nameWith = 'an accessibilityLabel';

  async unnamed() {
    return findUnnamed(await this.#ownTree()).map(describeUnnamed);
  }

  /** What a finger hardly hits on this screen, without what iOS or a web page shows in the app. */
  async small(min) {
    const tree = await this.#describe();
    const [root] = [tree].flat();
    const own = (node) => ({ ...node, children: (node.children ?? []).filter((child) => child.pid === root.pid).map(own) });
    let controls = root ? readIosControls([own(root)]).controls.filter((e) => !e.isDisabled && !e.coveredBy) : [];
    controls = controls.map((e) => ({ element: e, box: { x: e.x, y: e.y, width: e.width, height: e.height }, name: { kind: e.kind, text: e.label, tag: e.id ? `"${e.id}"` : 'without a name' } }));
    // iOS also lists what lies under a bar or outside the part that scrolls. To ask takes time, so only for what counts.
    const inSight = new Set();
    for (;;) {
      const found = hardToHit(controls, { min });
      const unsure = [...new Set(found.flatMap((e) => e.parts))].filter((part) => !inSight.has(part));
      if (!unsure.length) return found;
      const hidden = new Set();
      for (const part of unsure) {
        const cover = await coverOf(tree, part.element, (point) => this.#reader().at(point)).catch(() => undefined); // This axe is too old to be asked.
        (cover ? hidden : inSight).add(part);
      }
      controls = controls.filter((part) => !hidden.has(part));
    }
  }

  /** The words that are too pale to read, by their colors in a picture of the screen, because iOS does not tell them. */
  async pale() {
    const tree = await this.#describe();
    const [root] = [tree].flat();
    const words = wordsInApp(tree);
    const picture = readPicture(await this.screenshot(), 'the picture of the screen');
    const scale = picture.width / root.frame.width;
    const read = (texts) => paleInk(picture, texts, { unit: scale, scale });
    // iOS also lists what lies behind a bar or outside the part that scrolls. To ask takes time, so only about what counts.
    const doubtful = words.filter((one) => {
      const { found, unclear } = read([one]);
      return found.length || unclear;
    });
    const shown = [];
    for (const one of doubtful) if (await this.#isInSight(one)) shown.push(one);
    return read(shown);
  }

  /** Whether iOS finds these words, or the button that they belong to, in their own place. */
  async #isInSight({ node, path, box }) {
    const answer = await this.#reader().at({ x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) }).catch(() => node); // This axe is too old to be asked.
    return Boolean(answer?.frame) && [node, ...path.filter((one) => one.type !== 'Application')].some((one) => one.type === answer.type && one.frame && ['x', 'y', 'width', 'height'].every((side) => Math.abs(one.frame[side] - answer.frame[side]) < 1));
  }

  /** Only what the app in front draws itself, which is quicker to read. */
  async #ownElements() {
    return parseAxe(await this.#ownTree());
  }

  #reader() {
    if (!this.#server || this.#server.closed) this.#server = new AxeServer(this.udid);
    return this.#server;
  }

  async #ownTree() {
    if (this.quick) {
      try {
        const tree = await this.#reader().tree();
        this.#serverFailures = 0;
        return tree;
      } catch {
        // An older axe has no server. Otherwise a new start of axe reads the screen, or says why it cannot.
        if (++this.#serverFailures === 3) this.quick = false;
      }
    }
    return JSON.parse((await this.axe(['describe-ui'])).stdout);
  }

  async #describe() {
    const tree = await this.#ownTree();
    try {
      return await withOutside(tree, (point) => this.#reader().at(point), this.#background);
    } catch {
      // The app closed that part meanwhile, or this axe is too old to be asked point by point.
      return tree;
    }
  }
}
