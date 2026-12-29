/** How apps, and the kits that they are made with, write an error to the log of a phone. */

/** A line of a stack in JavaScript, Dart and Java, which says where and not what. */
const STACK = /^\s+(?:at |in |\.\.\. \d+ more)|^#\d+\s|^\S*@\S*:\d+(?::\d+)?$|^(?:Caused by|Suppressed): /;
const RULER = /^═+$|^═+╡|^\(?elided |^$/;
const LOST_PROMISE = /Possible unhandled promise rejection|^Uncaught \(in promise/i;
const DART = /Unhandled Exception: (.*)/;
const FRAMEWORK = /^══╡ EXCEPTION CAUGHT BY (.+?) ╞/;
/** What Flutter says after its first error, each time it has another one. */
const ANOTHER = /^Another exception was thrown: (.*)/;
const WEB = /^\[INFO:CONSOLE[:(]\d+\)?\] "(Uncaught .*)", source: (\S*) \((\d+)\)/;
const CAPACITOR = /Msg: (Uncaught .*)/;
const JAVA = /^(?:[a-z_]\w*\.)+[A-Z][\w$]*(?:Exception|Error|Throwable)\b.*/;

/** The file and line in "#0  _Home.build (package:shop/main.dart:12:3)". */
const placeIn = (line) => /^#0\s.*\((.+)\)\s*$/.exec(line ?? '')?.[1];
const withPlace = (text, place) => (place ? `${text}, in ${place}` : text);

/**
 * The errors in what a Flutter app wrote. A build for development puts a frame around them, one for a store writes the
 * words and right after them the stack.
 */
export function dartErrors(lines) {
  const errors = [];
  const placeAfter = (i) => placeIn(lines[i + 1]);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lost = DART.exec(line)?.[1];
    if (lost) errors.push(withPlace(lost, placeAfter(i)));
    else if (ANOTHER.test(line)) errors.push(ANOTHER.exec(line)[1]);
    else if (FRAMEWORK.test(line)) {
      const end = lines.findIndex((other, j) => j > i && /^═+$/.test(other));
      const inside = lines.slice(i + 1, end < 0 ? i + 60 : end);
      // The first line says what Flutter was doing, and the next one what went wrong.
      const words = inside.filter((other) => !RULER.test(other));
      const what = /^The following .* was thrown|^The following assertion/.test(words[0] ?? '') ? words[1] : words[0];
      if (what) errors.push(withPlace(what, placeIn(inside.find((other) => other.startsWith('#0')))));
      if (end > 0) i = end;
    } else if (/^#0\s/.test(line) && i && !/^#\d/.test(lines[i - 1]) && !DART.test(lines[i - 1]) && !RULER.test(lines[i - 1])) errors.push(withPlace(lines[i - 1], placeIn(line)));
  }
  return errors;
}

/** What an app wrote with `console.error` in JavaScript, without the stack below it. */
const isWords = (line) => line.trim() && !STACK.test(line);

const LINE = /^\s*(\d+\.\d+)\s+(\d+)\s+\d+ ([VDIWEF]) (.+?)\s*: ?(.*)$/;
/** What `errorsInLogcat` needs from the log, for `logcat`. */
export const LOGCAT_TAGS = "ActivityManager:I ReactNativeJS:W flutter:I chromium:I 'Capacitor/Console:E' System.err:W '*:S'";

/**
 * The errors that these apps wrote to `logcat -v threadtime -v epoch` after a time in seconds, as `{errors, last}`.
 * `apps` are their names with the last process each was seen in; Android itself says which others they had.
 */
export function errorsInLogcat(log, { apps, after = 0 }) {
  const pids = new Set([...apps.values()].filter(Boolean).map(String));
  const errors = [];
  const flutter = new Map();
  let last = after;
  for (const line of log.split(/\r?\n/)) {
    const [, at, pid, level, tag, message] = LINE.exec(line) ?? [];
    if (!tag) continue;
    const time = Number(at);
    if (tag === 'ActivityManager') {
      const [, started, app] = /^Start proc (\d+):([^\s:/]+)/.exec(message) ?? [];
      if (apps.has(app)) pids.add(started);
    }
    if (time <= after) continue;
    last = Math.max(last, time);
    if (tag === 'ActivityManager') {
      const stuck = level === 'E' && /^ANR in ([^\s:]+)/.exec(message)?.[1];
      if (apps.has(stuck)) errors.push(`${stuck} stopped answering (ANR)`);
      continue;
    }
    if (!pids.has(pid)) continue;
    if (tag === 'ReactNativeJS') {
      if (isWords(message) && (level === 'E' || LOST_PROMISE.test(message))) errors.push(message.trim());
    } else if (tag === 'flutter') {
      if (!flutter.has(pid)) flutter.set(pid, []);
      flutter.get(pid).push(message.trimEnd());
    } else if (tag === 'chromium') {
      const [, text, file, place] = WEB.exec(message) ?? [];
      if (text) errors.push(withPlace(text, file && `${file.split(/[?#]/)[0]}:${place}`));
    } else if (tag === 'Capacitor/Console') {
      const text = CAPACITOR.exec(message)?.[1];
      if (text) errors.push(text);
    } else if (tag === 'System.err' && JAVA.test(message)) errors.push(message.trim());
  }
  for (const lines of flutter.values()) errors.push(...dartErrors(lines));
  return { errors, last };
}

/** A line of `log show --style compact`: when, how bad, which process, and what, with the library or the kind of log before it. */
const IOS_LINE = /^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\.\d{3}) (\S+) +.*?\[\d+:[\da-f]+\] (?:\(([^)]*)\) )?(?:\[([^\]]*)\] )?(.*)$/;
/** Which lines of the log of an iPhone `errorsInIosLog` needs: Flutter's, React Native's, and what the app itself calls an error. */
export const IOS_ERRORS =
  'senderImagePath ENDSWITH "/Flutter" OR subsystem == "com.facebook.react.log" OR (senderImagePath CONTAINS ".app/" AND NOT subsystem BEGINSWITH "com.apple." AND (messageType == error OR messageType == fault))';

/**
 * The errors in these lines of an iPhone's log after a time, as `{errors, last}`. The time is written as in the log, and
 * goes on where the last look ended.
 */
export function errorsInIosLog(log, { after = '' } = {}) {
  const errors = [];
  const flutter = [];
  let last = after;
  let inFlutter = false;
  for (const line of log.split('\n')) {
    const [, time, level, sender, kind, message] = IOS_LINE.exec(line) ?? [];
    if (!time) {
      // A message can have several lines, such as a stack.
      if (inFlutter) flutter.push(line.trimEnd());
      continue;
    }
    inFlutter = false;
    if (time <= after) continue;
    if (time > last) last = time;
    if (sender === 'Flutter') {
      inFlutter = true;
      flutter.push(message.replace(/^flutter: /, '').trimEnd());
    } else if (/^[EF]$/.test(level) || (kind?.startsWith('com.facebook.react.log') && LOST_PROMISE.test(message))) {
      if (isWords(message)) errors.push(message.trim());
    }
  }
  return { errors: [...errors, ...dartErrors(flutter)], last };
}
