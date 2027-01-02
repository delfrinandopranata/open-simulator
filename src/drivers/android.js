import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { errorsInLogcat, LOGCAT_TAGS } from '../app-errors.js';
import { filesOfApk } from '../app-files.js';
import { weighApk } from '../app-light.js';
import { judgeAndroidApp } from '../app-secure.js';
import { center, describeUnnamed, pinchPoints, swipePoints } from '../elements.js';
import { CancelledError, UnavailableError, UsageError } from '../errors.js';
import { exec, sleep } from '../exec.js';
import { claim } from '../hold.js';
import { androidChanges, missingOn, requestedIn } from '../permissions.js';
import { ANDROID_KEYS as KEYS, androidProfile, androidSystem, DOUBLE_TAP_GAP, FOLDS, HOLD_TIME } from '../targets.js';
import { readControls } from './android-controls.js';
import { isOverPage, isWhen, pickerOn, setPicker } from './android-dates.js';
import { openEmulator } from './android-emulator.js';
import { ScreenReader } from './android-reader.js';
import { isRightToLeft, isWholeSlider, pictureOf, placeOf, pointOf, shareIn, shareOf, sliderAt, supportsRtl } from './android-slider.js';
import { readHeap } from './heap.js';
import { paleInk } from './ink.js';
import { readPicture } from '../picture.js';
import { hardToHit } from './taps.js';
import { readToasts, TOASTS } from './toasts.js';

// avdmanager and the emulator disagree on the default folder when XDG_CONFIG_HOME is set.
const AVD_ENV = { ANDROID_AVD_HOME: join(homedir(), '.android', 'avd') };
/** The app that shows the room around the windows on a headset. It opens last, some seconds after the first home screen. */
const ROOM = 'com.android.systemui.xrhomeenv';
/** Half of a headset's real resolution. Without a graphics card, one picture of the full one takes up to a minute. */
const HEADSET_PIXELS = 1280;
const KEYCODE_MOVE_END = 123;
/** What adb says when a device is there but does not answer. */
const OFFLINE = /^(adb: |error: )*device offline$/;
/** Commands that only look at the device. After any other one, the screen gets time to change before it is read. */
const LOOKS = /^(exec-out |shell (dumpsys (?!battery )[^;]*$|getprop |wm (size|density)$|pidof |logcat |settings get \S+ \S+$))/;
/** How long a lost connection may take to come back. */
const RECONNECT_TIME = 30_000;
const COPY_PAUSE = 1000;
/** Ctrl+A and Delete. Android before 13 has no key combinations, so delete one by one from the end there. */
const EMPTY_FIELD = `if input keycombination 113 29 >/dev/null 2>&1; then input keyevent ${KEYS.delete}; else input keyevent ${KEYCODE_MOVE_END} ${Array(200).fill(KEYS.delete).join(' ')}; fi`;
const KEYCODE_FORWARD_DEL = 112;
const KEYCODE_PASTE = 279;
/** A slow app takes the focus a moment after the tap, and loses what is typed before. */
const FOCUS_TIME = 2_000;
/** How long a list or a page may take to close on a slow emulator. */
const BACK_TIME = 1_500;
/** How long a calendar or a clock may take to open, to turn or to close. */
const PICKER_TIME = 15_000;
/** How long the knob of a slider may take to get to where a finger was. */
const SLIDE_TIME = 3_000;
const CLIPBOARD_TIME = 1_000;
const DEMO = 'am broadcast -a com.android.systemui.demo -e command';
const PINCH_MOVES = 12;
const PINCH_PAUSE = 25;
/** An app that is busy gets all moves of that time as one. In the middle, the fingers wait this long, so that it sees them move apart. */
const PINCH_REST = 600;
const MEDIA_FOLDER = '/storage/emulated/0/Pictures/open-simulator';
const MEDIA_TIMEOUT = 30_000;
const BOOT_TIMEOUT = 10 * 60_000;
/** A headset starts within two minutes on GitHub's machines, or, about once in 17 times, never. Then it is started again. */
const HEADSET_BOOT_TIME = 4 * 60_000;
const LAUNCH_TIMEOUT = 15_000;
/** The same on a headset, whose emulator draws without a graphics card. A large app takes over 20 seconds to open there. */
const SLOW_LAUNCH_TIMEOUT = 60_000;
/** How long a step on a headset waits for what it looks for, unless it says so itself. */
const SLOW_PATIENCE = 30_000;
const END_TIMEOUT = 20_000;
const CALL_TIMEOUT = 15_000;
const TURN_TIMEOUT = 5_000;
/** How long a screen that closed may take to go, and how long Android may write down the memory of an app. */
const CLOSE_TIME = 1_000;
const DUMP_TIMEOUT = 2 * 60_000;
/** Apps draw themselves again after a change between light and dark. */
const REDRAW_TIME = 1_000;
/** Android takes a fingerprint only with a PIN. Nobody has to know this one: the flow answers with the finger. */
const PIN = '1234';
const PIN_SET = 'PIN';
const ENROLL_TIMEOUT = 4 * 60_000;
const ASK_TIMEOUT = 30_000;
const FINGERS = { match: 1, noMatch: 2 };
const NIGHT = 'uimode night';
/** The steps of Android's own font size setting. Before Android 14 it ends at 1.3, but apps get the larger one too. */
const FONT_SCALES = { normal: '1.0', large: '1.3', largest: '2.0' };
const AIRPLANE = 'airplane mode';
const BATTERY = 'battery';
const HELD = 'held screen';
const ZONE = 'time zone';
const LANGUAGE = 'language of ';
const NETWORK_TIMEOUT = 60_000;
const CRASH_LINES = 8;
const LOG_LINES = 100;
const ANIMATIONS = ['window_animation_scale', 'transition_animation_scale', 'animator_duration_scale'];
// Android asks for permissions in an app of its own, on top of the one that was launched.
const PERMISSION_APP = /\.(permissioncontroller|packageinstaller)$/;
/** What Android lays over an app to let people choose: a photo, a file, an app to share with. */
const CHOOSER = /\.(providers\.media(\.module)?|photopicker|documentsui|intentresolver)$/;
/** How long a question may take until touches reach it, in milliseconds. */
const QUESTION_TIME = 3_000;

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

/** A point of the screen as it is turned now, on the screen as the device is built. Each turn is a quarter to the left. */
export function asBuilt({ x, y }, { width, height }, turn) {
  return [{ x, y }, { x: height - 1 - y, y: x }, { x: width - 1 - x, y: height - 1 - y }, { x: y, y: width - 1 - x }][turn > 3 ? turn / 90 : turn];
}

/** The size of the largest screen of the device, from `dumpsys display`. A foldable has two, and the emulator counts touches on the inner one. */
export function largestScreen(dump) {
  const screens = [...dump.matchAll(/DisplayDeviceInfo\{"[^"]*": uniqueId="local:[^"]*", (\d+) x (\d+)/g)].map(([, width, height]) => ({ width: Number(width), height: Number(height) }));
  return screens.sort((a, b) => b.width * b.height - a.width * a.height)[0];
}

/** The switches on the line of words that stand free, without a row around both, as in React Native. One with a name of its own does not count, nor one that other words are closer to. */
function switchesBeside(node, nodes) {
  const isOnLine = (n) => n.box?.width > 0 && Math.abs(center(n.box).y - center(node.box).y) < Math.min(n.box.height, node.box.height) / 2;
  const line = node.box ? nodes.filter((n) => n !== node && isOnLine(n)) : [];
  const isBetween = (n, box) => center(n.box).x > Math.min(center(node.box).x, center(box.box).x) && center(n.box).x < Math.max(center(node.box).x, center(box.box).x);
  const switches = line.filter((n) => n.checkable);
  return switches.filter((box) => !box.text && !box.inside.some((n) => n.text) && !line.some((n) => n.text && isBetween(n, box)));
}

/**
 * What a person sees from the look of a control. In a row such as "Alerts" with a switch, the switch has no text of its
 * own, so the words in the row stand for it. Two switches in one row could each belong to the words, so then none does.
 */
function statesOf(node, nodes) {
  let switches = node.checkable ? [node] : [];
  let row = node;
  while (!switches.length && !row.clickable && row.parent && !row.parent.scrollable) {
    row = row.parent;
    if (row.checkable) switches = [row];
    else if (row.clickable) switches = row.inside.filter((n) => n.checkable);
  }
  if (!switches.length && !row.clickable && node.text) switches = switchesBeside(node, nodes);
  const [box] = switches.length === 1 ? switches : [];
  return [box && (box.checked ? 'checked' : 'not checked'), (node.selected || row.selected) && 'selected', (node.disabled || row.disabled || box?.disabled) && 'disabled'].filter(Boolean);
}

export function readNodes(xml) {
  const nodes = [];
  let parent;
  for (const [tag, start] of xml.matchAll(/<(\/?)node\b[^>]*>/g)) {
    if (start) {
      parent = parent?.parent;
      continue;
    }
    // Android puts a value that holds a double quote between single ones.
    const values = Object.fromEntries([...tag.matchAll(/\s([\w-]+)=(?:"([^"]*)"|'([^']*)')/g)].map(([, name, value, quoted]) => [name, decode(value ?? quoted)]));
    const attr = (name) => values[name] ?? '';
    const is = (name) => attr(name) === 'true';
    const node = { attr, parent, inside: [], checkable: is('checkable'), checked: is('checked'), clickable: is('clickable'), scrollable: is('scrollable'), selected: is('selected'), disabled: attr('enabled') === 'false' };
    for (let outer = parent; outer; outer = outer.parent) outer.inside.push(node);
    const bounds = attr('bounds').match(/^\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]$/);
    if (bounds) {
      const [x, y, right, bottom] = bounds.slice(1).map(Number);
      node.box = { x, y, width: right - x, height: bottom - y };
    }
    node.text = attr('text') || attr('content-desc') || attr('hint');
    nodes.push(node);
    if (!tag.endsWith('/>')) parent = node;
  }
  return nodes;
}

/** Whether Android says that a list or a page has more than what shows, at a point or in the middle of the screen. */
export function canScrollAt(nodes, point) {
  const [screen] = nodes.filter((node) => node.box);
  if (!screen) return false;
  const { x, y } = point ?? { x: screen.box.x + screen.box.width / 2, y: screen.box.y + screen.box.height / 2 };
  return nodes.some(({ scrollable, box }) => scrollable && box && x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height);
}

const nearest = (node, fits) => {
  for (let at = node; at; at = at.parent) if (fits(at)) return at;
  return undefined;
};
const isPage = (node) => node.attr('class') === 'android.webkit.WebView';
const listOf = (node) => nearest(node.parent, (n) => n.scrollable || isPage(n));
const contains = (outer, inner) => outer.x <= inner.x && outer.y <= inner.y && outer.x + outer.width >= inner.x + inner.width && outer.y + outer.height >= inner.y + inner.height;

/** Whether `node` belongs to a low bar at the top or bottom of a web page, which `other` is not a part of. */
function isInBar(node, other, page) {
  let bar = node;
  while (bar.parent !== page && !bar.parent.inside.includes(other)) bar = bar.parent;
  const { y, height } = page.box;
  const atEdge = bar.box && (Math.abs(bar.box.y - y) <= 2 || Math.abs(bar.box.y + bar.box.height - y - height) <= 2);
  return Boolean(atEdge) && bar.box.height < height / 4;
}

/**
 * What takes the tap away from a row in a list: a bar or a round button that stays in place while the list scrolls.
 * Android does not tell what lies on top, so this counts only what is outside the list and smaller than it. A web page
 * holds its own bars, so there the place and the size have to tell.
 */
export function coverOf(node, nodes) {
  const list = listOf(node);
  const control = nearest(node, (n) => n.clickable);
  // What a web page has below the screen is listed too, without a size.
  if (!list?.box || !node.box?.width || !control || control === list || list.inside.every((n) => n !== control)) return undefined;
  const middle = { ...center(node.box), width: 0, height: 0 };
  const covers = nodes.filter((n) => {
    if (!n.clickable || !n.box?.width || n === list || !contains(n.box, middle) || contains(n.box, list.box)) return false;
    if (list.inside.includes(n)) {
      if (!isPage(list) || listOf(n) !== list || n === control || n.inside.includes(control) || control.inside.includes(n)) return false;
      // Where both could be the bar, the later one is drawn on top.
      return isInBar(n, control, list) && (!isInBar(control, n, list) || nodes.indexOf(n) > nodes.indexOf(control));
    }
    const own = listOf(n);
    return !own || own.inside.includes(list);
  });
  const nameOf = (n) => n.text || n.inside.find((part) => part.text)?.text;
  // The smallest is the button itself, and not the bar that holds it.
  covers.sort((a, b) => a.box.width * a.box.height - b.box.width * b.box.height);
  const cover = covers.find(nameOf);
  return cover && `${cover.attr('class').split('.').pop()} ${JSON.stringify(nameOf(cover))}`;
}

/** Where a finger that moves the list has to go down and up, so that a covered row of it comes into the clear. Below `floor` is the keyboard. */
export function wayClear(xml, element, height, floor = height) {
  const nodes = readNodes(xml);
  const same = (n) => n.box && n.text === element.text && ['x', 'y', 'width', 'height'].every((side) => n.box[side] === element[side]);
  const node = nodes.find(same);
  const list = node && listOf(node);
  if (!list) return undefined;
  const target = center(node.box);
  const free = list.inside.filter((n) => n.box?.width > 0 && n.box.height > 0 && nearest(n, (at) => at.clickable) !== nearest(node, (at) => at.clickable) && listOf(n) === list && n.clickable && !(isPage(list) && isInBar(n, node, list)) && !coverOf(n, nodes));
  const [from] = free.map((n) => center(n.box)).filter(({ y }) => y !== target.y && y < floor).sort((a, b) => Math.abs(a.y - target.y) - Math.abs(b.y - target.y));
  if (!from) return undefined;
  // A little further than needed, so that it does not end right at the edge of what covered it.
  const to = from.y * 2 - target.y + Math.sign(from.y - target.y) * height * 0.12;
  const end = Math.round(Math.min(Math.max(to, height * 0.12), height * 0.88));
  return Math.abs(end - from.y) < height * 0.04 ? undefined : [from, { x: from.x, y: end }];
}

/** The window that Android sends keys and touches to, such as "com.example.app/.Main", from `dumpsys input`. Undefined if it does not say. */
export function touchedWindow(dump) {
  return dump.match(/^ *FocusedWindows:[^\S\n]*\n[^\n]*\bname='(?:\S+ )?([^'\n]*)'/m)?.[1];
}

const middle = ({ x, y, width, height }) => ({ x: Math.round(x + width / 2), y: Math.round(y + height / 2) });
const isAt = (a, b) => Math.abs(a.x - b.x) <= 1 && Math.abs(a.y - b.y) <= 1;

/** Where the keyboard begins, from `dumpsys window displays`, or undefined without one. */
export function keyboardTop(dump) {
  const top = dump.match(/InsetsSource id=\S+ type=ime frame=\[\d+,(\d+)\]\[\d+,\d+\][^\n]* visible=true/)?.[1];
  return top && Number(top);
}

/** What Android shows over the app for some seconds after a text was copied, from Android 13 on, with buttons to share it. */
const COPY_NOTE = 'ClipboardOverlay';

/** Whether a touch at this point goes to Android's note about a copied text, from `dumpsys window windows`. */
export function isUnderCopyNote(dump, { x, y }) {
  const note = dump.split(/^ *Window #\d+ /m).find((part) => part.split('\n', 1)[0].includes(COPY_NOTE));
  const places = note?.match(/touchable region=SkRegion\((.*)\)/)?.[1] ?? '';
  return [...places.matchAll(/\((-?\d+),(-?\d+),(-?\d+),(-?\d+)\)/g)].some(([, ...at]) => {
    const [left, top, right, bottom] = at.map(Number);
    return x >= left && x < right && y >= top && y < bottom;
  });
}

/** What an app shows in its notifications, the newest first, from `dumpsys notification --noredact`. Without an app, those of all. */
export function readNotifications(dump, app) {
  const [, list = ''] = dump.split(/^ {2}Notification List:\r?\n/m);
  const notes = list.split(/^ {2}\S/m)[0].split(/^ {4}NotificationRecord\(/m).slice(1).filter((note) => !app || note.match(/pkg=(\S+)/)?.[1] === app);
  return notes
    .map((note) => {
      // Up to the bracket that ends the value: the text itself can hold brackets and lines of its own.
      const value = (name) => note.match(new RegExp(`^ +android\\.${name}=\\w+ \\(([^]*?)\\)\\r?\\n(?= +(?:[\\w.]+=|\\}))`, 'm'))?.[1] ?? '';
      return { title: value('title'), text: value('text'), more: value('bigText') };
    })
    .filter(({ title, text, more }) => title || text || more);
}

/** What names a field that has something in it. Flutter keeps the label in sight above the field; elsewhere the hint is gone, and only names the field for a step. */
const labelOf = ({ attr, parent, box }) => ({ text: attr('hint'), id: '', role: 'label', ...box, takes: 'text', reacts: true, ...(!nearest(parent, (at) => at.attr('class') === 'android.view.View') && { unseen: true }) });

export function parseUiAutomator(xml) {
  const nodes = readNodes(xml);
  return nodes.flatMap((node) => {
    const { attr, box, text } = node;
    if (!box) return [];
    const coveredBy = coverOf(node, nodes);
    // An empty box around others would only repeat what they say.
    const states = text || node.checkable ? statesOf(node, nodes) : [];
    let holder = node;
    while (holder && !holder.clickable && !holder.checkable) holder = holder.parent;
    const element = {
      text,
      id: attr('resource-id'),
      role: attr('class').split('.').pop(),
      ...box,
      ...(states.length && { states }),
      ...(coveredBy && { coveredBy }),
      ...(/\bSpinner$/.test(attr('class')) && { takes: 'option' }),
      ...(isWholeSlider(node) && { ...placeOf(node), aim: center(box), takes: 'text' }),
      ...(text && holder && { reacts: true }),
      // The state is that of a switch beside the words, and a tap on them does nothing.
      ...(text && !holder && states.some((state) => state.endsWith('checked')) && { names: true }),
    };
    return attr('hint') && attr('hint') !== text ? [element, { ...labelOf(node), ...(coveredBy && { coveredBy }) }] : element;
  });
}

/**
 * What can be tapped and has no text, no description and nothing inside that has one. Android marks these itself.
 * An empty field is left out, because Android does not tell whether a text beside it is its label.
 */
export function findUnnamed(xml) {
  const marked = [...xml.matchAll(/<node\b[^>]*\sNAF="true"[^>]*>/g)].map(([node]) => node.replace(/\/?>$/, '/>')).join('');
  return parseUiAutomator(marked).filter((e) => e.role !== 'EditText' && !e.text && e.width > 0 && e.height > 0);
}

const FIELD = /EditText$/;
/** Part of a row lies outside its list, and nobody knows how large it is. */
const isCut = ({ box: { x, y, width, height }, parent }) => {
  const list = nearest(parent, (at) => at.scrollable)?.box;
  return Boolean(list) && (x <= list.x || y <= list.y || x + width >= list.x + list.width || y + height >= list.y + list.height);
};
const tapName = (node) => {
  const id = node.attr('resource-id');
  return { kind: node.attr('class').split('.').pop() || 'control', text: node.text || node.inside.find((part) => part.text)?.text || '', tag: id ? `"${id}"` : 'without a name' };
};
/** A box around another does the same for a switch or a field in it, but not for a button, such as the one that removes a row. */
const doesSame = ({ node: one }, { node: other }) => {
  if (one.inside.includes(other)) return true;
  return other.inside.includes(one) && (one.checkable || FIELD.test(one.attr('class')) || (one.box.width === other.box.width && one.box.height === other.box.height));
};

/** The buttons, switches and fields that are hard to hit, from the nodes of the screen. `isHidden` says whether a bar lies over a node. */
export function smallOnScreen(nodes, { min, density, isHidden = () => false }) {
  const controls = nodes
    // A switch that is not clickable leaves the tap to its row.
    .filter((node) => (node.clickable || FIELD.test(node.attr('class'))) && !node.disabled && node.box?.width > 0 && node.box.height > 0)
    // Web pages have a check of their own, in a browser. Here some of their boxes are missing.
    .filter((node) => !nearest(node, isPage) && !isHidden(node))
    .map((node) => ({ node, box: node.box, name: tapName(node), isCut: isCut(node) }));
  return hardToHit(controls, { min, unit: density / 160, isSame: doesSame });
}

const crosses = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** The words that a person can read on the screen, as `{text, box}`, without those that are switched off, cut off or under something else. */
export function wordsOnScreen(nodes, isHidden = () => false) {
  const isOff = (node) => nearest(node, (n) => n.disabled && (n === node || n.clickable));
  const isShown = (node) => node.box?.width > 0 && node.box.height > 0;
  const words = nodes
    .map((node) => ({ node, box: node.box, text: (node.attr('text') || node.attr('hint')).replace(/\s+/g, ' ').trim() }))
    // Web pages have a check of their own, in a browser. A password shows dots only.
    .filter(({ node, text }) => /[\p{L}\p{N}]/u.test(text) && isShown(node) && node.attr('password') !== 'true' && !nearest(node, isPage))
    .filter(({ node }) => !isOff(node) && !isCut(node) && !isHidden(node));
  // Where two things that have nothing to do with each other share a place, nothing tells which one is seen.
  const others = nodes.filter((n) => isShown(n) && (n.clickable || n.attr('text')));
  const isApart = (one, other) => one !== other && !one.inside.includes(other) && !other.inside.includes(one);
  return words.filter(({ node }) => !others.some((n) => isApart(n, node) && crosses(n.box, node.box))).map(({ text, box }) => ({ text, box }));
}

/** The app in front, from `dumpsys activity activities`, as `{app, activity}`. */
export function parseForeground(dump) {
  const match = dump.match(/(?:topResumedActivity|mResumedActivity|ResumedActivity)[=:].*?\s([\w.]+)\/([\w.$]+)/);
  return match ? { app: match[1], activity: match[2] } : null;
}

/** The size that the app's window on a headset takes, counted from the corner that taps count from, in `dumpsys window windows`. */
export function windowSize(dump) {
  for (const [, app, width, height] of dump.matchAll(/^\s*Window #\d+ Window\{\S+ u\d+ ([\w.]+)\/[^\n]*\n(?:(?!\s*Window #)[^\n]*\n)*?[^\n]*\bframe=\[-?\d+,-?\d+\]\[(\d+),(\d+)\]/gm)) {
    if (!app.startsWith('com.android.systemui')) return { width: Number(width), height: Number(height) };
  }
  return undefined;
}

/** What `am start -W` measured, as `{app, kind, shown}` in milliseconds, or nothing if no screen was started. */
export function parseStart(output) {
  const field = (name) => output.match(new RegExp(`^${name}: (\\S+)`, 'm'))?.[1];
  // After a while Android stops waiting for the first picture, and tells only how long it waited.
  const shown = Number((field('Status') === 'timeout' && field('WaitTime')) || field('TotalTime'));
  const kind = field('LaunchState')?.toLowerCase();
  return shown > 0 ? { app: field('Activity')?.split('/')[0], kind: ['cold', 'warm', 'hot'].includes(kind) ? kind : undefined, shown } : undefined;
}

/** After how many milliseconds `app` called `reportFullyDrawn` in the start that adb asked for last. Most apps never do. */
export function readyTime(log, app) {
  const lines = log.split(/\r?\n/);
  const from = lines.findLastIndex((line) => /: START u\d+ .* from uid (?:0|2000)\b/.test(line));
  const drawn = from >= 0 && lines.slice(from).find((line) => line.includes(`: Fully drawn ${app}/`));
  const time = drawn && drawn.match(/: \+(?:(\d+)m(?!s))?(?:(\d+)s)?(?:(\d+)ms)?/);
  if (!time) return undefined;
  const [minutes, seconds, ms] = time.slice(1).map((n) => Number(n ?? 0));
  return (minutes * 60 + seconds) * 1000 + ms;
}

/**
 * The crashes in `logcat -b crash -v threadtime`, oldest first, as `{key, app, pid, text}`.
 * Java and Kotlin crashes come from AndroidRuntime, native ones from DEBUG.
 */
export function parseCrashes(log) {
  const crashes = [];
  const open = new Map();
  for (const line of log.split(/\r?\n/)) {
    const [, time, pid, tag, message] = line.match(/^(\d\d-\d\d [\d:.]+)\s+(\d+)\s+\d+ [A-Z] (AndroidRuntime|DEBUG)\s*: ?(.*)$/) ?? [];
    if (!tag) continue;
    if (/^FATAL EXCEPTION|^\*\*\* \*\*\*/.test(message)) {
      const crash = { key: `${time} ${pid}`, native: tag === 'DEBUG', lines: [] };
      open.set(pid, crash);
      crashes.push(crash);
      continue;
    }
    const crash = open.get(pid);
    if (!crash) continue;
    const owner = crash.native ? message.match(/^pid: (\d+),.*>>> (\S+) <<</) : message.match(/^Process: ([^\s,]+), PID: (\d+)/);
    if (owner) [crash.app, crash.pid] = crash.native ? [owner[2], owner[1]] : [owner[1], owner[2]];
    else if (!crash.native || /^(signal |Abort message|\s+#0[0-4] )/.test(message)) crash.lines.push(message.trim());
  }
  return crashes.filter((c) => c.app).map(({ key, app, pid, lines }) => {
    // The last cause says what went wrong; what is above it says where it came up.
    const cause = lines.findLastIndex((l) => l.startsWith('Caused by:'));
    const shown = cause < CRASH_LINES ? lines.slice(0, Math.max(CRASH_LINES, cause + 5)) : [...lines.slice(0, CRASH_LINES), '...', ...lines.slice(cause, cause + 5)];
    return { key, app, pid, text: shown.join('\n') };
  });
}

/** How long a phone may take to say what it is. */
const LIST_TIME = 15_000;
/** How the emulators begin that runs start for themselves. */
const OWN_NAME = 'open-simulator-';

/** The devices that adb knows, as `[{serial, state}]`. */
export function parseDevices(stdout) {
  return [...stdout.matchAll(/^(\S+)\s+(device|offline|unauthorized|authorizing|connecting|recovery|sideload|bootloader|no permissions)\b/gm)].map(
    ([, serial, state]) => ({ serial, state }),
  );
}

/** A tool of the Android SDK, or its name alone where it may be on the PATH. */
function tool(dir, name) {
  const home = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
  return home && existsSync(join(home, dir, name)) ? join(home, dir, name) : name;
}

const IS_EMULATOR = 'getprop ro.boot.qemu; getprop ro.kernel.qemu';

/**
 * Every connected Android device, as `[{serial, state, name, model, version, api, isEmulator}]`. What is not ready says only its state. Nothing on them
 * changes. `name` is the one in the phone's settings. People put their own names there, so it stays out of reports. */
export async function connectedDevices() {
  const adb = tool('platform-tools', 'adb');
  const { stdout } = await exec(adb, ['devices'], { timeout: LIST_TIME });
  return Promise.all(
    parseDevices(stdout).map(async (device) => {
      if (device.state !== 'device') return device;
      const ask = async (command) => (await exec(adb, ['-s', device.serial, 'shell', command], { timeout: LIST_TIME })).stdout.trim();
      try {
        const [name, model, version, api, isEmulator, avd] = await Promise.all(
          ['settings get global device_name', 'getprop ro.product.model', 'getprop ro.build.version.release', 'getprop ro.build.version.sdk', IS_EMULATOR, 'getprop ro.boot.qemu.avd_name'].map(ask),
        );
        return { ...device, name: name && name !== 'null' ? name : model, model, version, api: Number(api), isEmulator: /^1$/m.test(isEmulator), ...(avd.startsWith(OWN_NAME) && { isOfRun: true }) };
      } catch {
        return { ...device, state: 'not answering' };
      }
    }),
  );
}

/** The connected devices that a run may use, with Android `api` if given, and `leftOut`, a line for each that it may not. Throws when none is left. */
export async function usableDevices(allowPhysical, api) {
  const found = await connectedDevices().catch((err) => {
    throw err instanceof UnavailableError ? new UnavailableError('to use a connected device, adb from the Android SDK is needed. Install it and set ANDROID_HOME') : err;
  });
  // The emulator that another run started for itself goes away with that run.
  const ready = found.filter((d) => d.state === 'device' && !d.isOfRun);
  const allowed = ready.filter((d) => d.isEmulator || allowPhysical);
  // 36.1 is a system image of its own, but phones say 36.
  const usable = allowed.filter((d) => api === undefined || d.api === Math.floor(api));
  if (!allowed.length && ready.length) throw new UsageError(`${ready.map((d) => d.serial).join(', ')}: ${ready.length > 1 ? 'these are real devices' : 'this is a real device'}. Flows can change what is on it, so pass --allow-physical to use it`);
  if (!allowed.length) throw new UnavailableError('no Android device is connected and ready. See them with: adb devices');
  if (!usable.length) throw new UnavailableError(`no connected device has API ${api}. Connected: ${allowed.map((d) => `${d.serial} (API ${d.api})`).join(', ')}`);
  const leftOut = [
    ...found.filter((d) => d.state !== 'device').map(({ serial, state }) => `${serial} is ${state}${state === 'unauthorized' ? '. Accept the debugging prompt on its screen' : ''}`),
    ...ready.filter((d) => !allowed.includes(d)).map(({ serial, model }) => `${serial} (${model}) is a real device, and needs --allow-physical`),
    ...allowed.filter((d) => !usable.includes(d)).map((d) => `${d.serial} (${d.model}) has API ${d.api}`),
  ];
  return { usable, leftOut };
}

/** How long a run waits for a phone that another run uses. */
const WAIT_FOR_PHONE = 30 * 60_000;

const canListen = (port) =>
  new Promise((resolve) => {
    const server = createServer();
    server.once('error', () => resolve(false));
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)));
  });

/** Where the emulator answers calls about its clipboard, as Android's own tools expect. */
const callsPort = (port) => port + 3000;

/** An even port the emulator can use, with the odd one after it free for adb. */
async function freePort(taken) {
  for (let port = 5554; port <= 5682; port += 2) {
    if (taken.has(port) || !(await canListen(port)) || !(await canListen(port + 1)) || !(await canListen(callsPort(port)))) continue;
    return port;
  }
  throw new UnavailableError('no free port for another Android emulator');
}

/** Google's download servers can break off in the middle of a package. */
const BROKEN_DOWNLOAD = /Premature EOF|Connection (reset|refused|timed out)|Read timed out|connect timed out|UnknownHostException|SSLException|not a valid zip/i;
const DOWNLOADS = 3;

/** Let `sdkmanager` install what is missing. It leaves alone what is there. */
export async function installPackages(sdkmanager, packages, { signal, pause = 5_000 } = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await exec(sdkmanager, ['--install', ...packages], { input: 'y\n'.repeat(20), timeout: BOOT_TIMEOUT, signal });
    } catch (err) {
      if (attempt === DOWNLOADS || !BROKEN_DOWNLOAD.test(err.message)) throw err;
      await sleep(pause * attempt, signal);
    }
  }
}

/** What it means for the people who have the app when Android refuses to put a version over the one that is there. */
function refusedUpdate(message) {
  if (/INSTALL_FAILED_UPDATE_INCOMPATIBLE/.test(message)) {
    const app = message.match(/package (\S+) signatures/i)?.[1] ?? 'this app';
    return new Error(`${app} is on the device already, signed with another key. Android refuses such an update, and people would have to remove the app and lose its data. Sign both versions with the same key`);
  }
  if (/INSTALL_FAILED_VERSION_DOWNGRADE/.test(message)) return new Error('a newer version of this app is on the device already, and Android does not go back to an older one. Install the older version first, or raise versionCode in the app');
  return undefined;
}

/** Start an emulator with `run(port, deadline, isAgain)`, and again on another port if that one was taken or it hangs for `limit`. */
export async function startWith(run, { deadline, limit = Infinity, taken = new Set(), nextPort = freePort }) {
  let isAgain = false;
  for (let attempt = 1; ; attempt++) {
    const port = await nextPort(taken);
    try {
      return await run(port, Math.min(deadline, Date.now() + limit), isAgain);
    } catch (err) {
      // Another run can take the port between the check and the start.
      if (attempt === 3 || !(err.portTaken || (err.isStuck && Date.now() < deadline))) throw err;
      isAgain ||= Boolean(err.isStuck);
      taken.add(port);
    }
  }
}

/**
 * By default this starts an emulator of its own and removes it at the end. It
 * never touches a device that is already connected, unless `serial` names it,
 * and a real phone needs `allowPhysical` as well.
 */
export class AndroidDriver {
  target = 'android';
  timings = {};
  /** The settings of a device that is not ours, as they were, by `namespace name`. */
  #borrowed;
  #language;
  #zone;
  #steady = false;
  #wentBack = 0;
  /** The apps this flow opened, with the last process each was seen in. Only their crashes count. */
  #apps = new Map();
  #app;
  /** Until when the log was read for errors, in seconds on the clock of the phone. */
  #checkedUntil = 0;
  #installedApp;
  /** The versions `{from, to}` of the last installation, if it replaced an app. */
  updated;
  /** The last look at the screen, as Android told it. */
  #screen;
  /** Where the last tap went, if it was a slider, until the next input other than typing. */
  #slider;
  #lost = false;
  #isTv;
  /** The number of the phone call that `call` began. */
  #caller;
  /** Whose apps are on the screen. In a car, it is not the first user. */
  #user = '0';
  /** On a headset, a picture shows the room, and the app somewhere in it. Positions on the screen are not places in the picture. */
  get showsRoom() {
    return this.system.kind === 'headset';
  }
  get patience() {
    return this.showsRoom ? SLOW_PATIENCE : undefined;
  }
  /** Whether `fold` was used. */
  #folded = false;
  #reader = new ScreenReader((...args) => this.adb(...args), (args) => spawn(this.adbPath, ['-s', this.serial, ...args], { stdio: ['pipe', 'pipe', 'ignore'] }), { isInRoom: () => this.showsRoom });
  /** When something was last done to the device, other than looking at it. */
  #acted = 0;
  #oldCrashes = new Set();
  #booting = new AbortController();

  /** Gives a connected device back to other runs. */
  #release;

  /**
   * `serial` is a connected device, by its serial number, name or model, or "any" for one that no other run uses. The owner of a computer can choose it for all runs
   * that name no device, with OPEN_SIMULATOR_SERIAL and OPEN_SIMULATOR_ALLOW_PHYSICAL.
   */
  constructor({ device, api, serial, allowPhysical = false, onStatus = () => {} } = {}) {
    if (!serial && !device && !api && process.env.OPEN_SIMULATOR_SERIAL) {
      serial = process.env.OPEN_SIMULATOR_SERIAL.trim();
      allowPhysical ||= process.env.OPEN_SIMULATOR_ALLOW_PHYSICAL === '1';
      if (serial === 'all' || serial.includes(',')) throw new UsageError('OPEN_SIMULATOR_SERIAL is one connected device, or any for a free one');
    }
    device ??= 'pixel_7';
    this.onStatus = onStatus;
    this.profile = androidProfile(device);
    if (!/^\d{2}(\.\d)?$/.test(String(api ?? 35))) throw new UsageError('api must be a number, such as 35');
    try {
      this.system = androidSystem(this.profile, api, process.arch);
    } catch (err) {
      throw new UsageError(err.message);
    }
    this.wanted = serial;
    this.wantedApi = api;
    this.allowPhysical = allowPhysical;
    this.adbPath = tool('platform-tools', 'adb');
    this.emulatorPath = () => tool('emulator', 'emulator');
    this.sdkmanager = tool('cmdline-tools/latest/bin', 'sdkmanager');
    this.avdmanager = tool('cmdline-tools/latest/bin', 'avdmanager');
  }

  /** A busy machine can lose the connection for a moment. The command has not reached the device then, so it is safe to send again. */
  async adb(args, options) {
    for (let attempt = 1; ; attempt++) {
      try {
        const result = await exec(this.adbPath, ['-s', this.serial, ...args], { ...options, unsent: OFFLINE });
        this.#lost = false;
        if (!LOOKS.test(args.join(' '))) this.#acted = Date.now();
        return result;
      } catch (err) {
        if (err.code !== 'unsent' || attempt === 3 || this.#lost) throw err;
        try {
          await exec(this.adbPath, ['-s', this.serial, 'wait-for-device'], { timeout: RECONNECT_TIME, signal: options?.signal });
        } catch (problem) {
          if (problem instanceof CancelledError) throw problem;
          // Do not wait again for each command that follows, such as those that put settings back.
          this.#lost = true;
          throw new UnavailableError(`the connection to ${this.serial} was lost, and did not come back within ${RECONNECT_TIME / 1000} seconds`);
        }
      }
    }
  }

  shell(command, options) {
    return this.adb(['shell', command], options);
  }

  async #devices() {
    return parseDevices((await exec(this.adbPath, ['devices'])).stdout);
  }

  async start() {
    const started = Date.now();
    // Before any missing tool is named: installing the SDK would not help on such a machine.
    if (!this.wanted && process.platform === 'linux' && !existsSync('/dev/kvm')) {
      throw new UnavailableError('this machine has no /dev/kvm, so the Android emulator cannot run here. Use: open-simulator cloud');
    }
    await exec(this.adbPath, ['start-server']).catch((err) => {
      if (err instanceof UnavailableError) throw new UnavailableError('the Android SDK is missing. Install it and set ANDROID_HOME, or use: open-simulator cloud');
      throw err;
    });
    if (this.wanted) await this.#useDevice(await this.#freeDevice(this.wanted));
    else await this.#bootEmulator();
    // Every new emulator calls itself something like sdk_gphone64_x86_64, whatever phone it was made as.
    const model = this.wanted ? (await this.shell('getprop ro.product.model')).stdout.trim() : this.profile;
    const release = await this.shell('getprop ro.build.version.release');
    // Which of several phones it was matters when a flow fails on one of them only.
    this.device = `${model}, Android ${release.stdout.trim()}${this.wanted && this.wanted !== this.serial ? ` (${this.serial})` : ''}`;
    this.#user = (await this.shell('am get-current-user', { check: false })).stdout.match(/^\d+/)?.[0] ?? '0';
    // What was in front first in a car is not always its home screen.
    if (this.#user !== '0') this.homeApp = (await this.shell(this.#own('cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.HOME'))).stdout.trim().split('\n').pop().split('/')[0];
    await this.#stopAnimations();
    // A new watch on its charger covers the first app with a screen that says so.
    if (this.system.kind === 'watch' && !this.#borrowed) await this.shell('dumpsys battery unplug');
    for (const { key } of await this.#crashes()) this.#oldCrashes.add(key);
    // A phone that was running before has older errors in its log.
    this.#checkedUntil = Number((await this.shell('date +%s', { check: false })).stdout.trim()) || 0;
    this.timings.bootMs = Date.now() - started;
  }

  /** The serial numbers of the devices that would do. Several phones can have the same name or model, and then any of them does. */
  async #serialsFor(wanted) {
    if (wanted === 'any') return (await usableDevices(this.allowPhysical, this.wantedApi)).usable.map((d) => d.serial);
    if ((await this.#devices()).some((d) => d.serial === wanted)) return [wanted];
    const is = (name) => name?.toLowerCase() === wanted.toLowerCase();
    const named = (await connectedDevices()).filter((d) => !d.isOfRun && (is(d.name) || is(d.model)));
    return named.length ? named.map((d) => d.serial) : [wanted];
  }

  /** Keep the device for this run, once no other one uses it. Two at the same time would tap into each other's app. */
  async #freeDevice(wanted) {
    const deadline = Date.now() + WAIT_FOR_PHONE;
    for (let isTold = false; ; await sleep(1_000, this.#booting.signal)) {
      const serials = await this.#serialsFor(wanted);
      let holder;
      for (const serial of serials) {
        const mine = claim(`android ${serial}`);
        if (mine.release) {
          this.#release = mine.release;
          return serial;
        }
        ({ holder } = mine);
      }
      const what = serials.length > 1 ? `all ${serials.length} connected devices are` : `${serials[0]} is`;
      if (Date.now() > deadline) throw new UnavailableError(`${what} in use by another run (process ${holder}), also after ${WAIT_FOR_PHONE / 60_000} minutes`);
      if (!isTold) this.onStatus(`Waiting: ${what} in use by another run`);
      isTold = true;
    }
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
    const { stdout } = await this.shell(IS_EMULATOR);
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
      await this.#change(`global ${name}`, 0);
    }
  }

  async #change(setting, value) {
    if (this.#borrowed && !Object.hasOwn(this.#borrowed, setting)) {
      // Remembered before the change, so that stopping halfway still puts it back.
      this.#borrowed[setting] = (await this.shell(`settings get ${setting}`)).stdout.trim();
    }
    await this.shell(`settings put ${setting} ${value}`);
  }

  async #bootEmulator() {
    const { signal } = this.#booting;
    const { image } = this.system;
    await installPackages(this.sdkmanager, ['emulator', 'platform-tools', image], { signal });
    await mkdir(AVD_ENV.ANDROID_AVD_HOME, { recursive: true });
    // A name of its own, so that two runs never share or replace an emulator.
    const name = `${OWN_NAME}${process.pid}-${randomBytes(3).toString('hex')}`;
    this.avd = name;
    await exec(this.avdmanager, ['create', 'avd', '-n', name, '-k', image, '-d', this.profile], { input: 'no\n', env: AVD_ENV, signal });

    if (this.system.kind === 'headset') {
      const file = join(AVD_ENV.ANDROID_AVD_HOME, `${name}.avd`, 'config.ini');
      const config = (await readFile(file, 'utf8')).replace(/^hw\.lcd\.(width|height)\s*=.*\n?/gm, '').trimEnd();
      await writeFile(file, `${config}\nhw.lcd.width=${HEADSET_PIXELS}\nhw.lcd.height=${HEADSET_PIXELS}\n`);
    }

    const deadline = Date.now() + BOOT_TIMEOUT;
    const taken = new Set((await this.#devices()).map((d) => Number(d.serial.match(/^emulator-(\d+)$/)?.[1])));
    const limit = this.system.kind === 'headset' ? HEADSET_BOOT_TIME : undefined;
    await startWith((port, until, isAgain) => this.#runEmulator(name, port, until, isAgain), { deadline, limit, taken });
    await this.shell('wm dismiss-keyguard', { check: false });
    await this.#waitForHome(deadline);
  }

  /** How the emulator draws. A headset refuses to start without Vulkan, which the emulator's own software driver has for machines without a graphics card. */
  graphics() {
    if (this.system.kind !== 'headset') return { gpu: 'swiftshader_indirect' };
    if (process.platform !== 'linux') return { gpu: 'host' };
    const driver = join(dirname(this.emulatorPath()), 'lib64', 'vulkan', 'lvp_icd.json');
    return { gpu: 'lavapipe', env: existsSync(driver) ? { VK_DRIVER_FILES: driver, VK_ICD_FILENAMES: driver } : {} };
  }

  async #runEmulator(name, port, deadline, isAgain) {
    const serial = `emulator-${port}`;
    const { gpu, env } = this.graphics();
    const flags = ['-no-window', '-no-audio', '-no-boot-anim', '-no-snapshot', '-gpu', gpu];
    // What the first start left behind may be why it hung.
    if (isAgain) flags.push('-wipe-data');
    // For the clipboard. With a token, only programs of this user can call, and only from this machine.
    flags.push('-grpc', String(callsPort(port)), '-grpc-use-token');
    const emulator = spawn(this.emulatorPath(), ['-avd', name, '-port', String(port), ...flags], {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, ...AVD_ENV, ...env },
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
      if (Date.now() > deadline) {
        const state = (await this.#devices().catch(() => [])).find((d) => d.serial === serial)?.state ?? 'not there';
        this.emulator = undefined;
        await this.#end(emulator, serial);
        throw Object.assign(new UnavailableError(`the Android emulator did not start in time. To adb it is: ${state}. ${log}`), { isStuck: true });
      }
      await sleep(2000, this.#booting.signal);
    }
  }

  async #foreground() {
    return parseForeground((await this.shell('dumpsys activity activities', { check: false })).stdout);
  }

  /** Whether a home screen is in front. A car can have more than one, and names another while it starts. */
  async #isHome(front) {
    if (!front) return false;
    // The home screen of a car opens the maps inside itself, some time after it came up.
    if (this.system.kind === 'headset' && front.app.startsWith('com.android.systemui')) return true;
    if (front.app === this.homeApp || front.app === 'com.android.car.mapsplaceholder') return true;
    const { stdout } = await this.shell(this.#own('cmd package query-activities --brief -a android.intent.action.MAIN -c android.intent.category.HOME'), { check: false });
    // The placeholder belongs to the app Settings, which is no home screen itself.
    return [...stdout.matchAll(/^\s*([\w.]+)\/([\w.$]+)\s*$/gm)].some(([, app, activity]) => app === front.app && !activity.endsWith('FallbackHome'));
  }

  /** Android reports that it booted before its home screen opens, and that would cover an app launched too early. */
  async #waitForHome(deadline) {
    let steady = 0;
    while (steady < 3) {
      if (Date.now() > deadline) throw new Error('the Android home screen did not open in time');
      const front = await this.#foreground();
      // FallbackHome is the placeholder shown until the real home screen is ready.
      if (front && !front.activity.endsWith('FallbackHome') && (this.system.kind !== 'headset' || front.app === ROOM)) {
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

  async #end(emulator, serial) {
    const isRunning = () => emulator.exitCode === null && emulator.signalCode === null;
    const gone = new Promise((resolve) => emulator.once('exit', resolve));
    const running = isRunning();
    if (serial) await exec(this.adbPath, ['-s', serial, 'emu', 'kill'], { check: false }).catch(() => {});
    if (!running) return;
    // It writes its disk while closing, and its files cannot be removed before that.
    await Promise.race([gone, sleep(10_000)]);
    if (isRunning()) emulator.kill('SIGKILL');
  }

  async stop() {
    this.cancel();
    const borrowed = this.#borrowed;
    this.#borrowed = undefined;
    const problems = [];
    this.#reader.close();
    if (borrowed) await this.#reader.remove().catch((err) => problems.push(`a file for reading the screen: ${err.message}`));
    if (borrowed && this.#steady) await this.shell(`${DEMO} exit`).catch((err) => problems.push(`the status bar: ${err.message}`));
    for (const [name, value] of Object.entries(borrowed ?? {})) {
      if (name === NIGHT) {
        await this.#night(value).catch((err) => problems.push(`dark mode (was ${value}): ${err.message}`));
        continue;
      }
      if (name === HELD) {
        await this.shell('cmd window fixed-to-user-rotation default').catch((err) => problems.push(`how the screen turns: ${err.message}`));
        continue;
      }
      if (name === BATTERY) {
        await this.shell('cmd power set-mode 0; dumpsys battery reset').catch((err) => problems.push(`the battery: ${err.message}`));
        continue;
      }
      if (name === AIRPLANE) {
        await this.shell(`cmd connectivity airplane-mode ${value}`).catch((err) => problems.push(`airplane mode (was ${value}d): ${err.message}`));
        continue;
      }
      if (name === PIN_SET) {
        // This forgets the fingerprint too.
        await this.shell(`locksettings clear --old ${value}`).catch((err) => problems.push(`no PIN (now ${value}): ${err.message}`));
        continue;
      }
      if (name === ZONE) {
        await this.shell(`cmd alarm set-timezone ${quote(value)}`).catch((err) => problems.push(`${name} (was ${value}): ${err.message}`));
        continue;
      }
      if (name.startsWith(LANGUAGE)) {
        const app = name.slice(LANGUAGE.length);
        await this.shell(`cmd locale set-app-locales ${quote(app)} --user current --locales ${quote(value)}`).catch((err) => problems.push(`${name} (was ${value}): ${err.message}`));
        continue;
      }
      const command = value === 'null' || value === '' ? `settings delete ${name}` : `settings put ${name} ${quote(value)}`;
      await this.shell(command).catch((err) => problems.push(`${name} (was ${value}): ${err.message}`));
    }
    const emulator = this.emulator;
    this.emulator = undefined;
    if (emulator) await this.#end(emulator, this.serial);
    const avd = this.avd;
    this.avd = undefined;
    if (avd) await exec(this.avdmanager, ['delete', 'avd', '-n', avd], { check: false, env: AVD_ENV }).catch(() => {});
    this.#release?.();
    this.#release = undefined;
    if (problems.length) throw new Error(`could not restore the settings of ${this.serial}: ${problems.join('; ')}`);
  }

  /** With `grant: false`, the app has to ask for its permissions, as it does on a user's phone. Returns the name of a new app. */
  async install(path, { grant = true, update = false } = {}) {
    const before = await this.#installed();
    this.updated = undefined;
    // -t also takes the builds that Android Studio marks as for testing only.
    await this.adb(['install', '-r', '-t', ...(grant ? ['-g'] : []), path], { timeout: 5 * 60_000 }).catch((err) => {
      throw refusedUpdate(err.message) ?? err;
    });
    // Android gives an app a new folder each time that it is installed.
    const [app, now] = [...(await this.#installed())].find(([name, { place }]) => before.get(name)?.place !== place) ?? [];
    this.#installedApp = app;
    const old = before.get(app);
    if (update && !old) throw new Error(`update: true installs a new version over an older one, but ${app ?? 'this app'} was not on the device. Install the older version first, start it and use it`);
    if (update && now.version <= old.version) throw new Error(`the versionCode of ${app} is ${now.version}, not higher than the ${old.version} that was on the device, so nobody would get it as an update. Raise versionCode in the app`);
    if (old) this.updated = { from: old.version, to: now.version };
    return app;
  }

  /** Put a photo or a video where the gallery and the photo pickers of all apps find it. */
  /** `enrolled` sets up a fingerprint. `match` and `noMatch` touch the sensor with that finger or another one. */
  async biometrics(state) {
    if (state === 'enrolled') return this.#enroll();
    for (const deadline = Date.now() + ASK_TIMEOUT; !(await this.#asksForFinger()); await sleep(500)) {
      if (Date.now() > deadline) throw new Error('no app is asking for a fingerprint. Set one up first with biometrics: enrolled, before the app checks for it');
    }
    await this.#touchSensor(FINGERS[state]);
  }

  async #asksForFinger() {
    return /AuthenticationClient/.test((await this.shell('dumpsys fingerprint')).stdout.match(/^.*Current operation:.*$/m)?.[0] ?? '');
  }

  async #touchSensor(finger) {
    await this.#finger('touch', String(finger));
    await sleep(400);
    await this.#finger('remove');
  }

  async #finger(...what) {
    const { code, stdout, stderr } = await this.adb(['emu', 'finger', ...what], { check: false });
    if (code !== 0 || /^KO/m.test(stdout)) throw new Error(`could not use the fingerprint sensor, which works on emulators only: ${(stderr || stdout).trim()}`);
  }

  /** Go through Android's own settings, because it takes a fingerprint in no other way. */
  async #enroll() {
    const enrolled = async () => /"count":[1-9]/.test((await this.shell('dumpsys fingerprint')).stdout);
    if (await enrolled()) return;
    await this.#finger('remove'); // a real phone refuses this, before anything on it is changed
    const { stdout, stderr } = await this.shell(`locksettings set-pin ${PIN}`, { check: false });
    if (!/Pin set/i.test(stdout)) throw new Error(`could not set a PIN, which Android needs for a fingerprint: ${(stdout || stderr).trim()}`);
    if (this.#borrowed) this.#borrowed[PIN_SET] = PIN;
    await this.shell('am start -W -a android.settings.FINGERPRINT_ENROLL');
    for (const deadline = Date.now() + ENROLL_TIMEOUT; Date.now() < deadline; ) {
      const elements = await this.elements();
      const button = (names) => elements.find((e) => names.test(e.text) && e.width && e.height);
      const next = button(/^done$/i) ?? button(/^(i agree|agree|more|next|start|continue)$/i);
      if (elements.some((e) => /password_entry$/.test(e.id))) await this.shell(`input text ${PIN}; input keyevent 66`);
      else if (next) await this.tap(Math.round(next.x + next.width / 2), Math.round(next.y + next.height / 2));
      else if (elements.some((e) => /sensor|touch again/i.test(e.text))) await this.#touchSensor(FINGERS.match);
      await sleep(500);
      if (next && /^done$/i.test(next.text) && (await enrolled())) return;
    }
    throw new Error('Android did not finish setting up the fingerprint');
  }

  async addMedia(file) {
    if (this.#user !== '0') throw new UsageError('photos cannot be added in a car: Android lets no tool into the files of its driver');
    // A folder of its own, so that nobody's photo of the same name gets replaced.
    const path = `${MEDIA_FOLDER}/${basename(file).replace(/[^\w.-]/g, '_')}`;
    await this.shell(`mkdir -p ${MEDIA_FOLDER}`);
    await this.adb(['push', file, path], { timeout: 5 * 60_000 });
    // adb keeps the date of the file, and pickers show the newest first.
    await this.shell(`touch ${path}`);
    const known = `content query --uri content://media/external/file --projection _id --where "_data='${path}'"`;
    for (const deadline = Date.now() + MEDIA_TIMEOUT; ; await sleep(500)) {
      // Android looks for new files by itself, but not at once.
      await this.shell('content call --uri content://media --method scan_volume --arg external_primary', { check: false });
      if (/_id=\d/.test((await this.shell(known, { check: false })).stdout)) return;
      if (Date.now() > deadline) throw new Error(`Android did not take ${basename(file)} into its gallery`);
    }
  }

  /** The apps that somebody installed, each with its folder and its versionCode. */
  async #installed() {
    const { stdout } = await this.shell('pm list packages -3 -f --show-versioncode', { check: false });
    return new Map([...stdout.matchAll(/^package:(.*)=(\S+) versionCode:(\d+)/gm)].map(([, place, app, version]) => [app, { place, version: Number(version) }]));
  }

  /**
   * `fresh` first forgets the app's data and permissions, as if it was just installed.
   * An app that runs already comes back as it was left, unless `restart` ends it first.
   * Returns the names in `permissions` for which there is nothing to set.
   */
  async launch(app, { fresh = false, permissions, restart = Boolean(this.#zone || permissions) } = {}) {
    const activity = await this.#firstScreen(app);
    if (!activity) throw new Error(`${app} is not installed or has no launcher screen`);
    if (fresh) {
      const { stdout, stderr } = await this.shell(this.#own(`pm clear ${quote(app)}`), { check: false });
      if (!/^Success/m.test(stdout)) throw new Error(`could not clear the data of ${app}: ${(stdout + stderr).trim()}`);
    }
    if (this.#language) await this.#translate(app);
    // Android's note that another app, or an earlier run of this one, "keeps stopping" stays until someone answers it.
    await this.shell('am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS', { check: false });
    // An app that runs already would also keep showing the times of the zone before.
    if (restart) await this.shell(`am force-stop ${quote(app)}`);
    const without = permissions && (await this.#setPermissions(app, permissions));
    // The screen of another app that this one had opened, such as the photo picker, would stay on top of it.
    await this.#show(app, `${restart ? '--activity-clear-task ' : ''}-n ${quote(activity)}`);
    return without;
  }

  /** The same command for the user whose apps are on the screen. Android's package tools mean the first one otherwise. */
  #own(command) {
    return this.#user === '0' ? command : command.replace(/^(?:pm|cmd package) \S+/, `$& --user ${this.#user}`);
  }

  /** What the home screen would open. An app can have a screen of its own for TVs, or only that one. */
  async #firstScreen(app) {
    this.#isTv ??= (await this.shell('pm list features')).stdout.includes('android.software.leanback');
    const kinds = this.#isTv ? ['LEANBACK_LAUNCHER', 'LAUNCHER'] : ['LAUNCHER', 'LEANBACK_LAUNCHER'];
    for (const kind of kinds) {
      const { stdout } = await this.shell(this.#own(`cmd package resolve-activity --brief -c android.intent.category.${kind} ${quote(app)}`));
      const activity = stdout.trim().split('\n').pop().trim();
      if (activity.includes('/')) return activity;
    }
    return undefined;
  }

  /** Returns the names that this app, or this Android, does not have. */
  async #setPermissions(app, permissions) {
    const requested = requestedIn((await this.shell(`dumpsys package ${quote(app)}`)).stdout);
    const api = Number((await this.shell('getprop ro.build.version.sdk')).stdout);
    const { commands, without } = androidChanges(quote(app), permissions, requested, api);
    if (commands.length) await this.shell(commands.map((command) => this.#own(command)).join(' && '));
    return [...without, ...missingOn('android', permissions)];
  }

  /** Start a screen of `app`, and wait until the app is in front. */
  async #show(app, intent) {
    this.#watch(app);
    const deadline = Date.now() + (this.showsRoom ? SLOW_LAUNCH_TIMEOUT : LAUNCH_TIMEOUT);
    let front;
    let relaunched = 0;
    await this.#start(intent);
    const started = this.#started;
    while (Date.now() < deadline) {
      await sleep(1000);
      front = await this.#foreground();
      if (front?.app === app || PERMISSION_APP.test(front?.app ?? '')) {
        const pid = await this.#pid(app);
        if (pid) this.#apps.set(app, pid);
        return;
      }
      if (await this.#newCrash()) break;
      // A slow machine can still bring its home screen back over the app.
      if (relaunched < 2 && (await this.#isHome(front))) {
        relaunched += 1;
        await this.#start(intent);
        // The app runs by now, so only the first time tells how long people wait.
        this.#started = started;
      }
    }
    if (await this.#isHome(front)) throw new Error(`${app} closed right after it opened`);
    throw new Error(`${app} did not come to the front; ${front ? `${front.app} is there` : 'no app is'} instead`);
  }

  /** Open a link in the app that Android picks for it, or in `app`. */
  async open(url, { app } = {}) {
    const intent = `-a android.intent.action.VIEW -d ${quote(url)}`;
    if (app) return this.#show(app, `${intent} -p ${quote(app)}`);
    const opened = (await this.#start(intent)).match(/^Activity: ([\w.]+)\//m)?.[1];
    // Android's own chooser is not an app to watch.
    if (opened && opened !== 'android') this.#watch(opened);
  }

  /** The app that the flow opened last, or else the one that it installed. */
  get opened() {
    return this.#app ?? this.#installedApp;
  }

  /** Copy a large file from the device. A busy emulator can break off in the middle, and copying again changes nothing there. */
  async #copy(from, to) {
    for (let attempt = 1; ; attempt++) {
      const { code, stdout, stderr } = await this.adb(['pull', from, to], { check: false, timeout: 5 * 60_000 });
      if (code === 0) return;
      if (attempt === 3) throw new Error(`${from} could not be copied from the device in ${attempt} tries: ${(stderr.trim() || stdout.trim()).slice(-300)}`);
      await sleep(COPY_PAUSE);
    }
  }

  /** Gives the archives of the app that is tested, once. They are gone after the loop that takes them. */
  async *#archives() {
    const app = this.opened;
    if (!app) throw new Error('this flow has not opened an app yet. Put a launch step first');
    const { stdout } = await this.shell(`pm path ${quote(app)}`, { check: false });
    const archives = [...stdout.matchAll(/^package:(.+?)\r?$/gm)].map(([, path]) => path);
    if (!archives.length) throw new Error(`${app} is not installed`);
    const dir = await mkdtemp(join(tmpdir(), 'open-simulator-'));
    try {
      const paths = archives.map((_, i) => join(dir, `${i}.apk`));
      for (const [i, archive] of archives.entries()) await this.#copy(archive, paths[i]);
      yield paths;
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  /** The files of the app that is tested, as anybody who has the app can read them. */
  async *received() {
    for await (const paths of this.#archives()) yield* filesOfApk(paths);
  }

  /** The files of the app that is tested with their sizes, and the dots of the screen. */
  async appWeight() {
    const { width, height } = await this.screenSize();
    for await (const paths of this.#archives()) return { files: await weighApk(paths), screen: [width, height] };
  }

  /** What in the settings of the app opens it to others. */
  insecure() {
    return judgeAndroidApp(this.received());
  }

  /** What the last start of a screen measured. */
  #started;

  #watch(app) {
    this.#app = app;
    if (!this.#apps.has(app)) this.#apps.set(app, undefined);
  }

  async #pid(app) {
    return (await this.shell(`pidof ${quote(app)}`, { check: false })).stdout.trim().split(/\s+/)[0];
  }

  async #crashes() {
    return parseCrashes((await this.shell('logcat -b crash -d -v threadtime', { check: false })).stdout);
  }

  /** The first crash of an app this flow opened that was not reported yet. */
  async #newCrash() {
    // A second process of an app is called `com.example:name`.
    return this.#apps.size ? (await this.#crashes()).find((c) => this.#apps.has(c.app.split(':')[0]) && !this.#oldCrashes.has(c.key)) : undefined;
  }

  /** Like `#newCrash`, but reports each crash once. */
  async takeCrash() {
    const crash = await this.#newCrash();
    if (!crash) return undefined;
    // An app that crashed while starting was started again, and crashed the same way.
    for (const { key } of await this.#crashes()) this.#oldCrashes.add(key);
    this.#apps.set(crash.app.split(':')[0], crash.pid);
    return crash;
  }

  /** The errors that the apps of this flow wrote to the log since its start or the last call. */
  async takeErrors() {
    if (!this.#apps.size) throw new Error('this flow has not opened an app yet. Put this step after launch');
    const pid = this.#app && (await this.#pid(this.#app));
    const apps = new Map(this.#apps);
    if (pid) apps.set(this.#app, pid);
    const { stdout } = await this.shell(`logcat -d -v threadtime -v epoch ${LOGCAT_TAGS}`);
    const { errors, last } = errorsInLogcat(stdout, { apps, after: this.#checkedUntil });
    this.#checkedUntil = last;
    return errors;
  }

  /** What the app keeps in memory, once Android took away what nobody needs. */
  async memory() {
    if (!this.#app) throw new Error('this flow has not opened an app yet. Put this step after launch');
    const pid = await this.#pid(this.#app);
    if (!pid) throw new Error(`${this.#app} is not running`);
    // Android lets go of a closed screen only some moments after the next one is there.
    await sleep(CLOSE_TIME);
    const there = `/data/local/tmp/open-simulator-${process.pid}.hprof`;
    const dir = await mkdtemp(join(tmpdir(), 'open-simulator-'));
    try {
      const { stdout, stderr } = await this.shell(`am dumpheap -g ${pid} ${there}`, { check: false, timeout: DUMP_TIMEOUT });
      const said = `${stdout}\n${stderr}`;
      if (/not debuggable/i.test(said)) throw new UsageError(`a real phone shows what ${this.#app} keeps in memory only if the app is a build for development. Use one, or an emulator`);
      const file = join(dir, 'memory');
      await this.#copy(there, file).catch((error) => {
        throw new Error(`Android did not show the memory of ${this.#app}: ${error.message}. Before that it said: ${said.trim() || 'nothing'}`);
      });
      return { since: pid, ...readHeap(await readFile(file)) };
    } finally {
      await this.shell(`rm -f ${there}`, { check: false });
      await rm(dir, { recursive: true, force: true });
    }
  }

  /** The last lines that the app logged, also after it closed. */
  async logs(app = this.#app) {
    if (!app) throw new Error('this flow has not opened an app yet. Launch one first, or name it');
    const pid = (await this.#pid(app)) || this.#apps.get(app);
    if (!pid) throw new Error(`${app} is not running`);
    const { stdout } = await this.shell(`logcat -d -v tag --pid=${pid} '*:I'`);
    const lines = stdout.split(/\r?\n/).filter((l) => l && !l.startsWith('--------- '));
    return lines.slice(-LOG_LINES).join('\n');
  }

  /** Turn the phone. Returns false when what is on screen does not turn with it. */
  async rotate(orientation) {
    const wide = orientation === 'landscape';
    const [, width, height] = (await this.shell('wm size')).stdout.match(/(\d+)x(\d+)\s*$/).map(Number);
    await this.#change('system accelerometer_rotation', 0);
    // 0 is how the device is built: upright for a phone, sideways for most tablets.
    const turn = width > height === wide ? 0 : 1;
    await this.#change('system user_rotation', turn);
    const deadline = Date.now() + TURN_TIMEOUT;
    for (;;) {
      const size = await this.screenSize();
      if (size.width > size.height === wide) return true;
      if (Date.now() > deadline) return false;
      // Some seconds after a device was folded, Android can note the screen as it is then.
      if (this.#folded) await this.shell(`[ "$(settings get system user_rotation)" = ${turn} ] || settings put system user_rotation ${turn}`);
      await sleep(500);
    }
  }

  /** Fold or unfold the phone. Android then goes on with the app on its other screen. */
  async fold(state) {
    const [name, posture] = FOLDS[state];
    if (!(await this.shell('cmd device_state print-states', { check: false })).stdout.includes("name='HALF_OPENED'")) {
      throw new UsageError('this device does not fold. Use the device "foldable"');
    }
    // Android lets the screen of a device that was just folded turn by itself, which undoes `rotate`. This holds it.
    if (this.#borrowed) this.#borrowed[HELD] = '';
    await this.shell('cmd window fixed-to-user-rotation enabled');
    this.#folded = true;
    const { code, stdout, stderr } = await this.adb(['emu', 'posture', String(posture)], { check: false });
    if (code !== 0 || /^KO/m.test(stdout)) throw new Error(`could not fold the device: ${(stdout + stderr).trim()}. A real phone is folded by hand`);
    const deadline = Date.now() + TURN_TIMEOUT;
    for (let before; ; await sleep(500)) {
      const now = (await this.shell('cmd device_state state')).stdout;
      const { width, height } = await this.screenSize();
      const size = now.includes(`name='${name}'`) && `${width}x${height}`;
      if (size && size === before) return;
      if (Date.now() > deadline) throw new Error(`the device did not fold in time: ${now.trim()}`);
      before = size;
    }
  }

  async setLocation(latitude, longitude) {
    // The emulator answers KO, and adb still exits 0.
    const { code, stdout, stderr } = await this.adb(['emu', 'geo', 'fix', String(longitude), String(latitude)], { check: false });
    if (code !== 0 || /^KO/m.test(stdout)) throw new Error(`could not set the location, which works on emulators only: ${(stderr || stdout).trim()}`);
  }

  /** A text message, as from the phone network. */
  async sms(text, from) {
    const { code, stdout, stderr } = await this.adb(['emu', 'sms', 'send', from, text], { check: false });
    if (code !== 0 || /^KO/m.test(stdout)) throw new Error(`could not send the text message, which works on emulators only: ${(stderr || stdout).trim()}`);
  }

  /** A phone call from outside: it rings, somebody here answers it, or the caller ends it. */
  async call(state, from) {
    const now = async () => Number((await this.shell('dumpsys telephony.registry', { check: false })).stdout.match(/\bmCallState=(\d)/)?.[1] ?? 0);
    if (state === 'ring') {
      if (await now()) throw new Error('there is a call already. End it first, with call: end');
      this.#caller = from;
    } else if (!this.#caller) throw new UsageError(`nobody is calling. Put call: ring before call: ${state}`);
    const [command, wanted] = { ring: ['call', 1], answer: ['accept', 2], end: ['cancel', 0] }[state];
    const { code, stdout, stderr } = await this.adb(['emu', 'gsm', command, this.#caller], { check: false });
    if (state === 'end') this.#caller = undefined;
    if (code !== 0 || /^KO/m.test(stdout)) throw new Error(`could not ${state === 'ring' ? 'call' : `${state} the call`}, which works on emulators only: ${(stderr || stdout).trim()}`);
    for (const deadline = Date.now() + CALL_TIMEOUT; (await now()) !== wanted; await sleep(300)) {
      if (Date.now() > deadline) throw new Error(state === 'ring' ? 'the call did not reach the device. Tablets, TVs and cars take no phone calls' : `Android did not ${state} the call`);
    }
  }

  /**
   * Leave the app in front for a while, and come back to it. With `ended`, Android ends it meanwhile to have its memory,
   * as phones do: what the app did not save is gone, and what it saved is given back to it.
   */
  async background(ms, { ended = false, signal } = {}) {
    const app = (await this.#foreground())?.app;
    if (!app || app === this.homeApp || PERMISSION_APP.test(app)) throw new Error(`no app is in front that could be left${app ? `, but ${app}` : ''}. Put a launch step first`);
    const activity = await this.#firstScreen(app);
    if (!activity) throw new Error(`${app} has no launcher screen to come back with`);
    await this.home();
    await sleep(ms, signal);
    if (ended) {
      // Android refuses as long as the app still saves what it shows, and for as long as the app plays music, for example.
      for (const deadline = Date.now() + END_TIMEOUT; await this.#pid(app); await sleep(500, signal)) {
        if (Date.now() > deadline) throw new Error(`Android does not end ${app} in the background, because the app keeps itself running, for example to play music or to follow the location`);
        await this.shell(`am kill ${quote(app)}`);
      }
    }
    await this.#show(app, `-n ${quote(activity)}`);
  }

  /** What the battery says from here on, off the charger unless `charging`. */
  async battery(level, { saver = false, charging = false } = {}) {
    if (this.#borrowed) this.#borrowed[BATTERY] = '';
    const state = charging ? 'dumpsys battery set ac 1; dumpsys battery set status 2' : 'dumpsys battery unplug; dumpsys battery set status 3';
    await this.shell(`${state}; dumpsys battery set level ${level}`);
    await this.shell(`cmd power set-mode ${saver ? 1 : 0}`);
    await sleep(REDRAW_TIME);
  }

  /** Airplane mode, which leaves adb connected unless that goes over the network too. */
  async network(state) {
    if (/:\d+$/.test(this.serial)) throw new Error(`${this.serial} is connected over the network, so going offline would lose it`);
    if (this.#borrowed && !Object.hasOwn(this.#borrowed, AIRPLANE)) {
      const { stdout } = await this.shell('settings get global airplane_mode_on');
      this.#borrowed[AIRPLANE] = stdout.trim() === '1' ? 'enable' : 'disable';
    }
    const offline = state === 'offline';
    await this.shell(`cmd connectivity airplane-mode ${offline ? 'enable' : 'disable'}`);
    // Apps notice only when Android has closed or opened its connection.
    const deadline = Date.now() + NETWORK_TIMEOUT;
    while (/^Active default network: none/m.test((await this.shell('dumpsys connectivity')).stdout) !== offline) {
      if (Date.now() > deadline) throw new Error(`the device did not go ${state} in ${NETWORK_TIMEOUT / 1000}s`);
      await sleep(500);
    }
  }

  async appearance(mode) {
    if (this.#borrowed && !Object.hasOwn(this.#borrowed, NIGHT)) this.#borrowed[NIGHT] = await this.#night();
    await this.#night(mode === 'dark' ? 'yes' : 'no');
    await sleep(REDRAW_TIME);
  }

  /** For the apps that are launched from here on. */
  async setLanguage(code) {
    const { stdout } = await this.shell('getprop ro.build.version.sdk');
    if (Number(stdout) < 33) throw new Error(`language needs Android 13 (api 33) or newer; this is api ${stdout.trim()}`);
    this.#language = code;
  }

  async #translate(app) {
    const name = LANGUAGE + app;
    if (this.#borrowed && !Object.hasOwn(this.#borrowed, name)) this.#borrowed[name] = await this.#languageOf(app);
    await this.shell(`cmd locale set-app-locales ${quote(app)} --user current --locales ${quote(this.#language)}`);
    const now = await this.#languageOf(app);
    if (now !== this.#language) throw new Error(`${app} did not switch to ${this.#language}`);
  }

  async #languageOf(app) {
    const { stdout } = await this.shell(`cmd locale get-app-locales ${quote(app)} --user current`);
    return stdout.match(/\[(.*)\]/)?.[1] ?? '';
  }

  /** For the apps that are launched from here on. */
  async setTimezone(zone) {
    if (this.#borrowed && !Object.hasOwn(this.#borrowed, ZONE)) this.#borrowed[ZONE] = await this.#zoneNow();
    // Or the network could set it back.
    await this.#change('global auto_time_zone', 0);
    await this.shell(`cmd alarm set-timezone ${quote(zone)}`);
    const now = await this.#zoneNow();
    if (now !== zone) throw new Error(`this device stayed in the time zone ${now}`);
    this.#zone = zone;
  }

  async #zoneNow() {
    return (await this.shell('getprop persist.sys.timezone')).stdout.trim() || 'GMT';
  }

  async textSize(size) {
    await this.#change('system font_scale', FONT_SCALES[size]);
    await sleep(REDRAW_TIME);
  }

  /** Set the night mode, if one is given, and return the one that is on: yes, no, auto or a custom one. */
  async #night(mode = '') {
    const { stdout } = await this.shell(`cmd uimode night ${mode}`.trim());
    const now = stdout.match(/^Night mode: (\w+)/m)?.[1];
    if (!now || (mode && now !== mode)) throw new Error(`this device does not change between light and dark: ${stdout.trim()}`);
    return now;
  }

  async #start(args) {
    this.#slider = undefined;
    // `am start` prints its errors. Some Android versions exit 0 then, others 1.
    const { code, stdout, stderr } = await this.shell(`am start -W ${args}`, { check: false });
    const error = `${stdout}${stderr}`.match(/^Error.*$/m);
    if (error && /unable to resolve Intent/.test(error[0])) throw new Error('no app here opens this link. Check the address and the intent filter of the app');
    if (error || code !== 0) throw new Error(error?.[0] ?? `am start failed (exit ${code}): ${(stderr || stdout).trim()}`);
    this.#started = parseStart(stdout);
    return stdout;
  }

  /** How long the app took that `launch`, `open` or `background` started last, as `{kind, shown, ready}`. Nothing if it was on the screen already. */
  async startTime() {
    if (!this.#started) return undefined;
    const { app, ...start } = this.#started;
    const { stdout } = await this.shell("logcat -d -v tag -s 'ActivityTaskManager:I' 'ActivityManager:I'", { check: false });
    return { ...start, ready: readyTime(stdout, app) };
  }

  async tap(x, y) {
    this.#slider = this.#screen && sliderAt(readNodes(this.#screen), { x, y }) && { x, y };
    const place = await this.#placeInQuestion({ x, y });
    await this.shell(`input tap ${place.x} ${place.y}`);
  }

  /**
   * Where to tap in a question about a permission, or where Android lets people choose a photo, a file or an app. Android lists it a moment before it takes touches, so that a tap went to the app behind it,
   * and at times first near the bottom of the screen and then in its place, so that a tap went past it.
   */
  async #placeInQuestion(place) {
    const first = readNodes(this.#screen ?? '');
    const asks = first[0]?.attr('package') ?? '';
    if (!PERMISSION_APP.test(asks) && !CHOOSER.test(asks)) return place;
    const until = Date.now() + QUESTION_TIME;
    for (; Date.now() < until; await sleep(100)) {
      const front = touchedWindow((await this.shell('dumpsys input', { check: false })).stdout);
      if (!front || [PERMISSION_APP, CHOOSER].some((one) => one.test(front.split('/')[0]))) break;
    }
    const meant = first.findLast((node) => node.box && isAt(middle(node.box), place));
    const isSame = (node) => node.box && ['class', 'resource-id', 'text', 'content-desc'].every((name) => node.attr(name) === meant.attr(name));
    for (let now = place; meant; ) {
      const found = readNodes((this.#screen = await this.#dump())).filter(isSame);
      if (found.length !== 1) return now;
      const next = middle(found[0].box);
      if (isAt(next, now) || Date.now() >= until) return next;
      now = next;
    }
    return place;
  }

  async doubleTap(x, y) {
    this.#slider = undefined;
    // Starting `input` can take longer than the pause that Android allows, so the second one starts while the first runs.
    await this.shell(`input tap ${x} ${y} & sleep ${DOUBLE_TAP_GAP / 1000}; input tap ${x} ${y} && wait`);
  }

  async longPress(x, y) {
    this.#slider = undefined;
    await this.shell(`input swipe ${x} ${y} ${x} ${y} ${HOLD_TIME}`);
  }

  async type(text) {
    if (this.#slider) return this.#slide(text);
    const isReady = await this.#fieldIsReady();
    if (isWhen(text) && (await this.#picker(isReady))) return this.#setPicker(text);
    // Not a mistake where the app itself listens to keys, as a game does.
    const lost = isReady ? undefined : 'no text field was selected, so only the app itself got the keys';
    // A headset's emulator is so slow that a key counts as held down, which writes its letter twice.
    if (!/^[\x20-\x7e]*$/.test(text) || this.showsRoom) await this.#paste(text);
    else {
      // `input` writes a space for every %s, also for one that is part of the text, so that one is sent in two halves.
      const parts = text.split(/(?<=%)(?=s)/).map((part) => `input text ${quote(part.replace(/ /g, '%s'))}`);
      await this.shell(parts.join(' && '), { sensitive: true });
    }
    return lost;
  }

  /** The calendar or the clock that the app opened. One that is a part of the page counts only while no field is selected. */
  async #picker(isReady) {
    const nodes = await this.#nodes();
    return (!isReady || isOverPage(nodes)) && pickerOn(nodes);
  }

  async #nodes(screen) {
    return Object.assign(readNodes(await this.#dump()), { screen: screen ?? (await this.screenSize()) });
  }

  async #setPicker(text) {
    const screen = await this.screenSize();
    let locale;
    await setPicker(
      {
        patience: PICKER_TIME,
        pause: 300,
        read: () => this.#nodes(screen),
        tap: ({ x, y }) => this.tap(x, y),
        drag: (from, to) => this.shell(`input swipe ${from.x} ${from.y} ${to.x} ${to.y} 300`),
        clear: () => this.#empty(),
        write: (value) => this.shell(`${EMPTY_FIELD}; input text ${quote(value)}`),
        // Ctrl+A. Android before 13 has no key combinations.
        replace: (value) => this.shell(`input keycombination 113 29 >/dev/null 2>&1; input text ${quote(value)}`),
        fill: async (value) => {
          await this.#reader.fill(value);
          this.#acted = Date.now();
        },
        locale: async () => (locale ??= await this.#locale()),
      },
      text,
    );
  }

  /** Whether the app in front counts from right to left. */
  async #isMirrored() {
    const front = await this.#foreground();
    if (!front || !isRightToLeft(await this.#locale())) return false;
    const { stdout } = await this.adb(['exec-out', `f=$(pm path ${quote(front.app)} | head -n 1); unzip -p "\${f#package:}" AndroidManifest.xml`], { binary: true, check: false });
    return supportsRtl(stdout);
  }

  /** The language that the app in front shows. */
  async #locale() {
    const front = await this.#foreground();
    const own = front && (await this.#languageOf(front.app).catch(() => ''));
    if (own) return own.split(',')[0];
    const { stdout } = await this.shell('getprop persist.sys.locale; getprop ro.product.locale', { check: false });
    return stdout.trim().split(/\s+/)[0] || 'en-US';
  }

  /** Wait until something on screen takes text. Returns false when nothing does. */
  async #fieldIsReady() {
    const deadline = Date.now() + FOCUS_TIME;
    for (;;) {
      const { stdout } = await this.shell('dumpsys input_method', { check: false, sensitive: true });
      // Android versions that do not tell get the text as before.
      if (!/^\s*mServedInputConnection=null/m.test(stdout)) return true;
      if (Date.now() >= deadline) return false;
      await sleep(200);
    }
  }

  /** Put the knob of the slider that was tapped somewhere else. */
  async #slide(text) {
    if (this.showsRoom) throw new UsageError('a slider cannot be set by typing on a headset, where a picture does not show where its knob is. Use swipe');
    const share = shareIn(text);
    const read = async () => {
      const slider = sliderAt(await this.#nodes(), this.#slider);
      if (!slider) throw new Error('the slider went away while it was set');
      return slider;
    };
    const slider = await read();
    const look = { density: await this.#density(), isMirrored: await this.#isMirrored() };
    const { x, y } = pointOf(slider, share, look);
    const screen = await this.screenSize();
    const picture = async () => (await this.shell(pictureOf(slider, screen))).stdout;
    const before = await picture();
    const moved = async () => {
      for (const until = Date.now() + SLIDE_TIME / 2; Date.now() < until; await sleep(100)) if ((await picture()) !== before) return true;
      return false;
    };
    await this.shell(`input tap ${x} ${y}`);
    // Most sliders do not tell where they stand, and a slow emulator can lose a tap. A second one at the same place does no harm.
    if (!(await moved())) await this.shell(`input tap ${x} ${y}`);
    for (const until = Date.now() + SLIDE_TIME; ; await sleep(200)) {
      const now = shareOf(await read(), look);
      if (now === undefined || Math.abs(now - share) < 0.015) return;
      if (Date.now() >= until) throw new Error(`the slider stops at ${Math.round(now * 100)}%, not at ${Math.round(share * 100)}%. One with steps stops at its steps only`);
    }
  }

  /** Android's `input` knows the keys of an English keyboard only. */
  async #paste(text) {
    const clipboard = await openEmulator(this.serial);
    if (!clipboard) return void (await this.#reader.clipboard('paste', text));
    const before = await clipboard.read();
    await clipboard.write(text);
    // The emulator hands it to Android a moment later, and an app may read it a moment after the key.
    await sleep(CLIPBOARD_TIME);
    try {
      await this.shell(`input keyevent ${KEYCODE_PASTE}`);
      await sleep(CLIPBOARD_TIME);
    } finally {
      await clipboard.write(before);
    }
  }

  /** Empty the field with the focus. Returns what the screen showed before and after, or nothing where it could not be read. */
  async #empty() {
    // A screen that never rests cannot be read. The keys are sent all the same.
    const look = () => this.elements().then(JSON.stringify, () => undefined);
    const textNow = () => readNodes(this.#screen ?? '').find((node) => node.attr('focused') === 'true' && /EditText$/.test(node.attr('class')))?.attr('text') ?? '';
    const before = await look();
    const text = before === undefined ? '' : textNow();
    await this.shell(EMPTY_FIELD);
    if (before === undefined) return {};
    const after = await look();
    const left = after === undefined || text.length < 2 ? 0 : textNow().length;
    if (!left || left !== text.length - 1) return { before, after };
    // Flutter does not take Ctrl+A from here, so only one sign is gone. A tap can have put the cursor anywhere.
    await this.shell(`input keyevent ${KEYCODE_MOVE_END} ${Array(left).fill(KEYS.delete).join(' ')} ${Array(left).fill(KEYCODE_FORWARD_DEL).join(' ')}`);
    return { before, after };
  }

  /** Returns false when nothing on screen changed, as when no field is selected or it was empty before. */
  async clear({ toType = false, text = '' } = {}) {
    if (toType && this.#slider) return true;
    if (toType && isWhen(text) && (await this.#picker(await this.#fieldIsReady()))) return true;
    const { before, after } = await this.#empty();
    if (before === undefined || after !== before) return true;
    await sleep(500); // a slow emulator can still be drawing
    return (await this.elements().then(JSON.stringify, () => undefined)) !== before;
  }

  async key(key) {
    this.#slider = undefined;
    const code = KEYS[key.toLowerCase()];
    if (!code) throw new Error(`unknown key "${key}". Use ${Object.keys(KEYS).join(', ')}`);
    await this.shell(`input keyevent ${code}`);
  }

  /** A `slow` finger does not throw the list on, so nothing in it is passed over. */
  async swipe(direction, on, { slow = false } = {}) {
    this.#slider = undefined;
    const [from, to] = swipePoints({ ...(await this.screenSize()), floor: await this.#keyboardTop() }, direction, on);
    // On a slow headset, a quick finger can arrive without its way, as a tap.
    await this.shell(`input swipe ${from.x} ${from.y} ${to.x} ${to.y} ${slow || this.showsRoom ? 1_200 : 300}`);
  }

  /** The same for the screen that was read last. */
  canScroll(point) {
    return canScrollAt(readNodes(this.#screen ?? ''), point);
  }

  /** The text on the clipboard. */
  async copied() {
    const emulator = await openEmulator(this.serial);
    return emulator ? emulator.read() : this.#reader.clipboard('read');
  }

  /** Put a text on the clipboard, as if a person had copied it elsewhere. */
  async copy(text) {
    const emulator = await openEmulator(this.serial);
    if (!emulator) return void (await this.#reader.clipboard('write', text));
    await emulator.write(text);
    await sleep(CLIPBOARD_TIME); // the emulator hands it to Android a moment later
  }

  /** The notifications of the app launched last, or of another one. */
  async notifications(app = this.opened) {
    const { stdout } = await this.shell('dumpsys notification --noredact', { check: false });
    return readNotifications(stdout, app);
  }

  /** Why an app may show no notification. */
  async whyNotNotified(app = this.opened) {
    const { stdout } = await this.shell(`dumpsys package ${quote(app)}`, { check: false });
    if (/POST_NOTIFICATIONS: granted=false/.test(stdout)) return `${app} may not show any: nobody has allowed it to`;
  }

  /** Pull down the notifications and tap the one that shows this text, as a person would. */
  async openNotification(note, { signal } = {}) {
    const isDown = async () => /mCurrentFocus=.*(NotificationShade|StatusBar)\b/.test((await this.shell('dumpsys window', { check: false })).stdout);
    const words = [note.title, note.text, note.more].filter(Boolean);
    await this.shell('cmd statusbar expand-notifications', { check: false });
    for (let before, i = 0; i < 6; i++) {
      const shown = parseUiAutomator(await this.#dump('--focused'));
      const found = words.map((text) => shown.find((e) => e.text === text && e.width && e.height)).find(Boolean);
      if (found) {
        const { x, y } = center(found);
        await this.tap(x, y);
        for (let j = 0; j < 20 && (await isDown()); j++) await sleep(250, signal);
        return;
      }
      const now = JSON.stringify(shown);
      if (now === before) break;
      before = now;
      const { width, height } = await this.screenSize();
      const middle = Math.round(width / 2);
      await this.shell(`input swipe ${middle} ${Math.round(height * 0.6)} ${middle} ${Math.round(height * 0.3)} 400`);
    }
    await this.shell('cmd statusbar collapse', { check: false });
    throw new Error('the app shows this notification, but it is not in the list that opens from the top of the screen');
  }

  /** Two fingers, which Android's own `input` command does not have. */
  async zoom(direction, on) {
    if (this.system.kind === 'headset') throw new UsageError('zoom does not work on a headset, where fingers do not touch the screen');
    const emulator = await openEmulator(this.serial);
    if (!emulator) throw new Error('zoom needs an emulator that open-simulator started, or one started with -grpc 8554 -grpc-use-token');
    // After real touches, Android's keyboard can take the next typing for a pen, and covers the screen with "Try out your stylus".
    await this.#change('secure stylus_handwriting_enabled', 0);
    const screen = await this.screenSize();
    const [from, to] = pinchPoints(screen, direction, on);
    const turn = Number((await this.shell('dumpsys window displays', { check: false })).stdout.match(/\bmCurrentRotation=(?:ROTATION_)?(\d+)/)?.[1] ?? 0);
    const upright = turn % 2 || turn === 90 || turn === 270 ? { width: screen.height, height: screen.width } : screen;
    const inner = largestScreen((await this.shell('dumpsys display', { check: false })).stdout) ?? upright;
    const built = (points) => points.map((point) => {
      const { x, y } = asBuilt(point, screen, turn);
      return { x: Math.round((x * inner.width) / upright.width), y: Math.round((y * inner.height) / upright.height) };
    });
    let at = from;
    try {
      for (let i = 0; i <= PINCH_MOVES; i++) {
        const along = (a, b) => Math.round(a + ((b - a) * i) / PINCH_MOVES);
        at = from.map((start, finger) => ({ x: along(start.x, to[finger].x), y: along(start.y, to[finger].y) }));
        await emulator.touch(built(at));
        await sleep(i === PINCH_MOVES / 2 ? PINCH_REST : PINCH_PAUSE);
      }
    } finally {
      await emulator.lift(built(at)); // a finger left behind would spoil every later touch
      this.#acted = Date.now();
    }
  }

  /** Pick up what is at `from`, and drop it at `to`. Android itself waits for as long as a long press takes. */
  async drag(from, to) {
    this.#slider = undefined;
    await this.shell(`input draganddrop ${from.x} ${from.y} ${to.x} ${to.y} 1000`);
  }

  async back() {
    this.#slider = undefined;
    // What the last one closed still takes keys for a moment, and this one would be lost with it. Reading the screen waits until it rests.
    if (Date.now() - this.#wentBack < BACK_TIME) await this.#dump().catch(() => {});
    await this.key('back');
    this.#wentBack = Date.now();
  }

  home() {
    return this.key('home');
  }

  /** The size as the screen is turned now. `wm size` alone always describes it upright. */
  async screenSize() {
    if (this.system.kind === 'headset') {
      const window = windowSize((await this.shell('dumpsys window windows', { check: false })).stdout);
      if (window) return window;
    }
    const turned = (await this.shell('dumpsys window displays', { check: false })).stdout.match(/\bcur=(\d+)x(\d+)/);
    const [, width, height] = (turned ?? (await this.shell('wm size')).stdout.match(/(\d+)x(\d+)\s*$/)).map(Number);
    return { width, height };
  }

  /** Android's own demo mode: a set time, a full battery and no notifications, so that two pictures of one screen are the same. */
  async steadyStatusBar() {
    if (this.#steady) return;
    await this.#change('global sysui_demo_allowed', 1);
    this.#steady = true;
    for (const command of ['enter', 'clock -e hhmm 0941', 'battery -e level 100 -e plugged false', 'network -e wifi show -e level 4 -e fully true', 'network -e mobile hide', 'notifications -e visible false', 'status -e location hide']) {
      await this.shell(`${DEMO} ${command}`);
    }
  }

  async screenshot() {
    return (await this.adb(['exec-out', 'screencap', '-p'], { binary: true })).stdout;
  }

  async elements() {
    return parseUiAutomator((this.#screen = await this.#dump()));
  }

  /** The short message that shows over the app, if there is one. */
  async toasts() {
    return readToasts((await this.shell(TOASTS, { check: false })).stdout);
  }

  /** What shows and what can be tapped, for `explore`. `isOwn` tells whether it is a screen of the app or a question about its permissions. */
  async readScreen() {
    const screen = readControls(readNodes((this.#screen = await this.#dump())));
    return { ...screen, isOwn: screen.app === this.opened || PERMISSION_APP.test(screen.app ?? '') };
  }

  async #keyboardTop() {
    // On a headset, it floats below the window of the app and covers nothing.
    if (this.system.kind === 'headset') return undefined;
    return keyboardTop((await this.shell('dumpsys window displays', { check: false })).stdout);
  }

  /** Why something may be missing from the screen. Most apps move into the space above the keyboard, and what no longer fits is gone from the list. */
  async whyAbsent() {
    if ((await this.#keyboardTop()) !== undefined) return 'The keyboard is open and takes a part of the screen. A `back` step closes it';
  }

  /** What lies over an element and is not part of the app, as text. */
  async coverOf(element) {
    const [keyboard, isUnderNote] = await Promise.all([this.#keyboardTop(), this.#isUnderCopyNote(element)]);
    if (center(element).y >= keyboard) return 'the keyboard';
    return isUnderNote ? "Android's note about the copied text" : undefined;
  }

  async #isUnderCopyNote(element) {
    return isUnderCopyNote((await this.shell('dumpsys window windows', { check: false })).stdout, center(element));
  }

  /** Close Android's note about a copied text, or scroll a row out from under a bar or the keyboard. Returns whether something moved. */
  async uncover(element) {
    if (await this.#isUnderCopyNote(element)) {
      await this.shell('am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS', { check: false });
      for (let i = 0; i < 10 && (await this.#isUnderCopyNote(element)); i++) await sleep(200);
      return true;
    }
    const { height } = await this.screenSize();
    const way = this.#screen && wayClear(this.#screen, element, height, (await this.#keyboardTop()) ?? height);
    if (!way) return false;
    const before = JSON.stringify(parseUiAutomator(this.#screen));
    const [from, to] = way;
    await this.shell(`input swipe ${from.x} ${from.y} ${to.x} ${to.y} 600`);
    return JSON.stringify(await this.elements()) !== before;
  }

  nameWith = 'a contentDescription';

  /** Without what the app hides from screen readers. */
  async unnamed() {
    return findUnnamed(await this.#dump('--compressed')).map(describeUnnamed);
  }

  /** What a finger hardly hits on this screen, without what the app hides from screen readers. */
  async small(min) {
    const nodes = readNodes(await this.#dump('--compressed'));
    const keyboard = await this.#keyboardTop();
    const isHidden = (node) => Boolean(coverOf(node, nodes)) || center(node.box).y >= keyboard;
    return smallOnScreen(nodes, { min, density: await this.#density(), isHidden });
  }

  /** The words that are too pale to read, by their colors in a picture of the screen, because Android does not tell them. */
  async pale() {
    if (this.showsRoom) throw new UsageError('colors cannot be measured on a headset, where a picture shows the app from a distance');
    const nodes = readNodes(await this.#dump());
    const [keyboard, density, png] = await Promise.all([this.#keyboardTop(), this.#density(), this.screenshot()]);
    const isHidden = (node) => Boolean(coverOf(node, nodes)) || node.box.y + node.box.height > keyboard;
    return paleInk(readPicture(png, 'the picture of the screen'), wordsOnScreen(nodes, isHidden), { unit: density / 160 });
  }

  /** How many pixels an inch has, also where the user made everything larger. */
  async #density() {
    const { stdout } = await this.shell('wm density');
    return Number(stdout.match(/\d+/g)?.at(-1) ?? 160);
  }

  async #dump(option = '') {
    // The dump fails while the screen is still moving, so try a few times.
    let last;
    for (let i = 0; i < 5; i++) {
      last = await this.#reader.read(option, Date.now() - this.#acted);
      if (last.stdout.includes('<hierarchy')) return last.stdout;
      await sleep(1000);
    }
    throw new Error(`could not read the Android screen: ${last.stdout || last.stderr}`);
  }
}
