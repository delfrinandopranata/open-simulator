import { UsageError } from './errors.js';

// Reads what Chrome's own Recorder exports as JSON (https://developer.chrome.com/docs/devtools/recorder) as a flow of ours.

/** How long, in milliseconds, a button was held for more than a click. Chrome notes the time from 350 on. */
const LONG_PRESS = 500;
const MODIFIERS = { Control: 'ctrl', Shift: 'shift', Alt: 'alt', Meta: 'cmd' };
const KEYS = { Enter: 'enter', Tab: 'tab', Escape: 'escape', Backspace: 'delete', ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', ' ': 'Space' };
const TYPES = ['change', 'click', 'close', 'customStep', 'doubleClick', 'emulateNetworkConditions', 'hover', 'keyDown', 'keyUp', 'navigate', 'scroll', 'setViewport', 'waitForElement', 'waitForExpression'];

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const wrong = (message) => {
  throw new UsageError(message);
};

/** The recording in a text, or nothing where it holds none. Flows of ours have a `name`, and steps without a `type` beside others. */
function recordingIn(text) {
  if (!/^\s*\{/.test(text)) return undefined;
  let found;
  try {
    // Chrome puts a comment with a source map at the end.
    found = JSON.parse(text.replace(/\n\/\/# recorderSourceMap=\S*\s*$/, ''));
  } catch {
    return undefined;
  }
  const { title, steps } = found;
  return typeof title === 'string' && Array.isArray(steps) && steps.length && steps.every((step) => isObject(step) && TYPES.includes(step.type)) ? found : undefined;
}

/** What a page wrote with a `\` in front in CSS, as it is. */
const unescaped = (name) => name.replace(/\\([0-9a-f]{1,6})\s?|\\(.)/gi, (_, code, sign) => (code ? String.fromCodePoint(parseInt(code, 16)) : sign));

/** All ways in which Chrome found the element, by kind. Each is a list that leads from the outside to the element. */
function waysTo({ selectors }) {
  const ways = { aria: [], text: [], css: [] };
  for (const selector of selectors ?? []) {
    const parts = [selector].flat();
    const kind = /^(aria|text|xpath|pierce)\//.exec(parts[0])?.[1] ?? 'css';
    ways[kind]?.push(parts.map((part) => (kind === 'css' ? part : part.slice(kind.length + 1))));
  }
  return ways;
}

/** The names in an `aria/` way. One such as `[role="main"]` stands for an element that has none. */
const namesIn = (way) => way.map((part) => part.replace(/\[\s*role\s*=\s*["'][^"']*["']\s*\]$/, '').trim());

const ID = String.raw`(?:#((?:[\w-]|[^\x00-\x7f]|\\.)+)|\[(?:id|data-(?:testid|test|qa|cy|test-id))=(['"])(.*?)\2\])`;
const WHOLE_ID = new RegExp(`^${ID}$`);
/** What a button is made of. A click on it is one on the button. */
const INSIDE_ID = new RegExp(`^${ID}(?:\\s*>?\\s*(?:span|svg|path|use|g|i|b|strong|img)(?:[.:][^\\s>]*)?)+$`);
const idIn = (css, pattern) => {
  const [, id, , attribute] = pattern.exec(css) ?? [];
  return id ?? attribute;
};

/** The element of a step, by what stays the same when the page looks different on another device. */
function elementOf(step) {
  const { aria, text, css } = waysTo(step);
  const own = css.map((way) => way.at(-1));
  const ids = own.map((way) => idIn(way, WHOLE_ID)).filter(Boolean).map(unescaped);
  // One with a digit can be counted anew each time, as React does.
  const steady = ids.find((id) => !/\d/.test(id));
  if (steady) return { id: steady };
  const named = aria.map(namesIn).find((names) => names.at(-1));
  if (named) {
    const outer = named.slice(0, -1).findLast(Boolean);
    return { text: named.at(-1), ...(outer && outer !== named.at(-1) && { inside: outer }) };
  }
  if (text.length) return { text: text[0].at(-1) };
  if (ids.length) return { id: ids[0] };
  const around = own.map((way) => idIn(way, INSIDE_ID)).find(Boolean);
  if (around) return { id: unescaped(around) };
  const outer = aria.map(namesIn).map((names) => names.findLast(Boolean)).find(Boolean);
  if (outer) return { text: outer };
  return wrong(`Chrome found no name for this element, only ${own[0] ? `"${own[0]}"` : 'its place'}. Take the step out if the click did nothing, or give the element an aria-label or a data-testid and record it again`);
}

const sameWay = (a, b) => JSON.stringify(a.selectors) === JSON.stringify(b.selectors);
/** Whether two clicks were one: on the words beside a check box, for which the browser reports another one on the box. */
function isEcho(click, next) {
  if (click.type !== 'click' || next?.type !== 'click' || sameWay(click, next)) return false;
  const words = (step) => {
    const { aria, text } = waysTo(step);
    return [...aria.map((way) => namesIn(way).at(-1)), ...text.map((way) => way.at(-1))].filter(Boolean);
  };
  const others = words(next);
  return words(click).some((name) => others.includes(name));
}

/** Where a click led, unless a number in the address is likely to be another one next time. */
function arrivalOf({ assertedEvents = [] }) {
  const { url } = assertedEvents.findLast(({ type, url }) => type === 'navigation' && url) ?? {};
  const path = url && URL.canParse(url) ? new URL(url).pathname : '/';
  return path === '/' || /\d/.test(path) ? [] : [{ assertAddress: path }];
}

/** For each kind of step, the steps that do the same. `at` holds the keys that are down. */
const STEPS = {
  // The device says how large the screen is. How far something is down there differs, so each step looks for its element.
  setViewport: () => [],
  scroll: () => [],
  close: () => [],
  navigate: ({ url }) => (/^(https?|file):/.test(url) ? [{ open: url }] : /^(chrome|about):/.test(url) ? [] : wrong(`cannot open ${url}`)),
  click(step) {
    if (!['primary', 'secondary', undefined].includes(step.button)) wrong(`there is no ${step.button} mouse button here`);
    return [{ [step.button === 'secondary' ? 'rightClick' : step.duration >= LONG_PRESS ? 'longPress' : 'tap']: elementOf(step) }];
  },
  doubleClick: (step) => [{ doubleTap: elementOf(step) }],
  hover: (step) => [{ hover: elementOf(step) }],
  change(step) {
    const value = String(step.value ?? '');
    const field = elementOf(step);
    if (waysTo(step).css.some((way) => /(^|[\s>])select([.:[][^\s>]*)?$/.test(way.at(-1)))) return [{ select: { ...field, option: value } }];
    // A password is better kept out of the file. Its name then says which secret to type.
    const secret = /^\$\{\s*([a-z]\w{0,63})\s*\}$/i.exec(value)?.[1];
    if (secret) return [{ type: { secret, into: field } }];
    return value ? [{ type: { text: value, into: field } }] : [{ tap: field }, 'clear'];
  },
  keyDown({ key }, at) {
    if (MODIFIERS[key]) {
      at.down.add(key);
      return [];
    }
    // Shift with a letter already shows in the letter.
    const held = [...at.down].filter((name) => name !== 'Shift' || key.length > 1).map((name) => MODIFIERS[name]);
    return [{ key: [...held, KEYS[key] ?? key].join('+') }];
  },
  keyUp({ key }, at) {
    at.down.delete(key);
    return [];
  },
  emulateNetworkConditions: ({ download, upload }) => [{ network: download === 0 && upload === 0 ? 'offline' : download > 0 ? 'slow' : 'online' }],
  waitForElement(step) {
    const { operator = '==', count = 1, visible = true, properties, attributes } = step;
    if (properties || attributes) wrong('checking the properties or attributes of an element does not work here');
    if (!visible || (count === 0 && operator !== '>=')) return [{ assertNotVisible: elementOf(step) }];
    if (count > 1 || operator === '<=') wrong(`counting elements (${operator} ${count}) does not work here`);
    return [{ waitFor: elementOf(step) }];
  },
  waitForExpression({ expression }) {
    const pause = /setTimeout\([^,]*,\s*(\d+)\s*\)/.exec(expression)?.[1];
    return pause ? [{ wait: Number(pause) }] : wrong('JavaScript does not run here. Check for what the page shows with waitFor instead');
  },
  customStep: ({ name }) => wrong(`the step "${name}" of an extension does not work here`),
};

/** Steps that need their element on the screen. */
const TOUCHES = ['tap', 'doubleTap', 'longPress', 'rightClick', 'hover', 'type', 'select', 'waitFor', 'upload', 'download'];

/** The step with the time that it may take, if it is one that waits for an element. */
function withTimeout(step, timeout) {
  const [[action, value]] = Object.entries(isObject(step) ? step : { [step]: undefined });
  return timeout !== undefined && [...TOUCHES, 'assertNotVisible'].includes(action) ? { [action]: { ...value, timeout } } : step;
}

/** How often to look again for an element that is not on the page yet, for about a second each time. */
const LOOKS = 10;

/** The step, after one that scrolls to its element. */
export function inSight(step) {
  const [[action, value]] = Object.entries(isObject(step) ? step : { [step]: undefined });
  if (!TOUCHES.includes(action)) return [step];
  const { option, timeout, file, ...element } = value.into ?? value;
  return [{ run: { retry: LOOKS, steps: [{ scrollTo: element }] } }, step];
}

/** Without the keys that filled in a field. Chrome keeps those that a date took before it was complete, and then tells the whole date. */
function withoutTyping(steps) {
  const isTyped = ({ type, key }) => /^key(Down|Up)$/.test(type) && key?.length === 1;
  return steps.filter((step, i) => {
    if (!isTyped(step)) return true;
    const before = steps.slice(0, i).findLast((other) => !isTyped(other));
    const after = steps.slice(i).find((other) => !isTyped(other));
    return !(after?.type === 'change' && ['click', 'change'].includes(before?.type) && sameWay(before, after));
  });
}

function readRecording({ title, steps: recorded }) {
  const at = { down: new Set() };
  const steps = withoutTyping(recorded);
  const done = steps.flatMap((step, i) => {
    const next = steps[i + 1];
    // Typing taps its field itself, and a tap before it would open a list that is about to be set.
    if (step.type === 'click' && next?.type === 'change' && sameWay(step, next)) return [];
    if (isEcho(step, next)) return [];
    try {
      const ours = STEPS[step.type](step, at);
      return [...ours, ...(step.type === 'navigate' ? [] : arrivalOf(step))].flatMap((one) => inSight(withTimeout(one, step.timeout)));
    } catch (err) {
      throw err instanceof UsageError ? new UsageError(`recorded step ${recorded.indexOf(step) + 1}, ${step.type}: ${err.message}`, { cause: err }) : err;
    }
  });
  if (!done.length) wrong('the recording holds no steps that do something');
  const view = steps.find((step) => step.type === 'setViewport');
  return { ...(title && { name: title }), target: 'browser', ...(view && !view.isMobile && { device: 'Desktop Chrome' }), steps: done };
}

/** A recording as JSON of ours. Every other text stays as it is. */
export function fromRecorder(text) {
  const recording = recordingIn(text);
  return recording ? JSON.stringify(readRecording(recording)) : text;
}
