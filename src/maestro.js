import { existsSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { parseAllDocuments } from 'yaml';
import { literally, wholeText } from './elements.js';
import { UsageError } from './errors.js';
import { NAMES } from './permissions.js';

// Reads the test files of Maestro (https://docs.maestro.dev) as flows of ours.

const MAX_REPEATS = 100;
const SETTLE = 500;
/** Up to this many letters, `eraseText` means some of them and not the whole field. */
const FEW_LETTERS = 20;

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const wrong = (message) => {
  throw new UsageError(message);
};

/** What the finger does to see what lies in that direction. */
const FINGER = { DOWN: 'up', UP: 'down', RIGHT: 'left', LEFT: 'right' };
/** The name under which a flow of ours remembers what `copyTextFrom` read or `setClipboard` set. */
const COPIED = 'copiedText';
const KEYS = { enter: 'enter', backspace: 'delete', tab: 'tab', escape: 'escape' };
/** Where an element is, and our word for it. */
const PLACES = { above: 'above', below: 'below', leftOf: 'leftOf', rightOf: 'rightOf', childOf: 'inside' };
const PLATFORMS = { android: 'android', ios: 'ios', web: 'browser' };
/** Settings that change how Maestro taps and names a step, and not what the step does. */
const HARMLESS = ['label', 'optional', 'retryTapIfNoChange', 'waitToSettleTimeoutMs', 'waitUntilVisible', 'delay', 'repeat', 'speed', 'duration', 'visibilityPercentage', 'centerElement'];

function only(object, allowed) {
  const unknown = Object.keys(object).find((name) => !allowed.includes(name) && !HARMLESS.includes(name));
  if (unknown) wrong(`"${unknown}" has no counterpart here`);
}

/** Put the values of `env` in the place of `${NAME}`. `${NAME || 'other'}` works too, and other JavaScript does not. */
function fill(value, env) {
  if (Array.isArray(value)) return value.map((v) => fill(v, env));
  if (isObject(value)) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fill(v, env)]));
  if (typeof value !== 'string') return value;
  return value.replace(/\$\{([^}]*)\}/g, (_, code) => {
    if (code.trim() === 'maestro.copiedText') return `\${${COPIED}}`;
    const [, name, , , other] = /^\s*([a-z_]\w*)\s*((?:\|\||\?\?)\s*(['"])(.*)\3\s*)?$/i.exec(code) ?? wrong(`the JavaScript in \${${code}} does not run here`);
    if (env[name] !== undefined && env[name] !== '') return String(env[name]);
    return other ?? wrong(`\${${name}} has no value. Give it one under env in this file`);
  });
}

/** "50%, 20%" as `{x: '50%', y: '20%'}`. */
function pointOf(text) {
  const [, x, y] = /^\s*(\d+(?:\.\d+)?%?)\s*,\s*(\d+(?:\.\d+)?%?)\s*$/.exec(text) ?? wrong('a point needs the form "50%, 50%" or "100, 200"');
  const part = (v) => (v.endsWith('%') ? v : Number(v));
  return { x: part(x), y: part(y) };
}

/** A text there is a regular expression for the whole text. One that is none stands for itself. */
function patternOf(text) {
  try {
    wholeText(text);
    return text;
  } catch {
    return literally(text);
  }
}

/** The element that a selector names. `states` allows it to say what the element has to be. */
function selectorOf(value, { states = false } = {}) {
  if (!isObject(value)) return { matches: patternOf(String(value)) };
  only(value, ['text', 'id', 'index', ...Object.keys(PLACES), 'containsChild', 'containsDescendants', 'enabled', 'checked', 'selected', 'timeout']);
  const { text, id, index, enabled, checked, selected } = value;
  const result = {};
  if (text !== undefined) result.matches = patternOf(String(text));
  if (id !== undefined) {
    if (/[\\^$*+?()[\]{}|]/.test(id)) result.idMatches = patternOf(String(id));
    else result.id = String(id);
  }
  if (index !== undefined) {
    if (!/^-?\d+$/.test(index)) wrong('index must be a whole number');
    result.nth = Number(index) < 0 ? Number(index) : Number(index) + 1;
  }
  for (const [place, ours] of Object.entries(PLACES)) if (value[place] !== undefined) result[ours] = selectorOf(value[place]);
  // Where an element lies tells what it is in, but not how deep, so a child counts like any other.
  const held = [value.containsChild ?? [], value.containsDescendants ?? []].flat().map((inner) => selectorOf(inner));
  if (held.length) result.has = held.length > 1 ? held : held[0];
  const wanted = [
    checked !== undefined && (checked ? 'checked' : 'not checked'),
    selected !== undefined && (selected ? 'selected' : 'not selected'),
    enabled !== undefined && (enabled ? 'enabled' : 'disabled'),
  ].filter(Boolean);
  if (states) {
    if (wanted.length > 1) wrong('only one of enabled, checked and selected works at a time here');
    if (wanted.length) [result.state] = wanted;
  } else if (wanted.some((state) => state !== 'enabled')) wrong('checked, selected and enabled: false work in assertVisible only here');
  return result;
}

/** Steps under a Maestro condition. Without one that is still open, the steps themselves. */
function under(condition, steps) {
  if (condition === undefined) return steps;
  only(condition, ['visible', 'notVisible', 'platform', 'true']);
  const when = {};
  if (condition.true !== undefined) {
    if (!['true', 'false', ''].includes(String(condition.true).trim())) wrong('the JavaScript of a condition does not run here');
    if (String(condition.true).trim() !== 'true') return [];
  }
  if (condition.platform !== undefined) when.target = PLATFORMS[String(condition.platform).toLowerCase()] ?? wrong(`unknown platform "${condition.platform}"`);
  for (const name of ['visible', 'notVisible']) if (condition[name] !== undefined) when[name] = selectorOf(condition[name]);
  return Object.keys(when).length && steps.length ? [{ run: { when, steps } }] : steps;
}

const letters = (length, from) => Array.from({ length }, () => from[Math.floor(Math.random() * from.length)]).join('');
const RANDOM = {
  inputRandomText: (length = 8) => letters(length, 'abcdefghijklmnopqrstuvwxyz'),
  inputRandomNumber: (length = 8) => letters(length, '123456789'),
  inputRandomEmail: () => `${letters(10, 'abcdefghijklmnopqrstuvwxyz')}@example.com`,
  inputRandomPersonName: () => ['Ada Lovelace', 'Grace Hopper', 'Alan Turing', 'Katherine Johnson'][Math.floor(Math.random() * 4)],
};

/** `tapOn` and its relatives. */
function touch(action) {
  return (value) => {
    if (isObject(value) && value.point !== undefined && value.text === undefined && value.id === undefined) {
      only(value, ['point']);
      return repeated(value, { [action]: pointOf(value.point) });
    }
    const selector = selectorOf(value);
    if (!value.optional) return repeated(value, { [action]: selector });
    return action === 'tap' ? [{ tap: { ...selector, optional: true } }] : [{ run: { when: { visible: selector }, steps: [{ [action]: selector }] } }];
  };
}

const repeated = (value, step) => Array.from({ length: isObject(value) && value.repeat !== undefined ? times(value.repeat) : 1 }, () => step);

function times(value) {
  if (!/^\d+$/.test(value) || value > MAX_REPEATS) wrong(`times must be a number up to ${MAX_REPEATS}`);
  return Number(value);
}

/** Its answers, by our names. What only Maestro can set may be allowed, because the app then asks at worst. */
function permissionsOf(given) {
  const answers = {};
  for (const [theirs, answer] of Object.entries(given)) {
    const name = { medialibrary: 'mediaLibrary', storage: 'photos' }[theirs] ?? theirs;
    const ours = { allow: 'allow', always: 'allow', inuse: 'allow', deny: 'deny', never: 'deny', unset: 'ask' }[answer] ?? wrong(`${theirs} cannot be "${answer}" here`);
    if (NAMES.includes(name)) answers[name] = ours;
    else if (ours !== 'allow') wrong(`the permission "${theirs}" cannot be refused here`);
  }
  return Object.keys(answers).length ? answers : undefined;
}

const appOf = (value, { appId }) => (isObject(value) ? value.appId : value) ?? appId ?? wrong('needs the appId of an app');

/** For each command, the steps that do the same. `at` is what is known on the way there. */
const COMMANDS = {
  launchApp(value, at) {
    const options = isObject(value) ? value : {};
    only(options, ['appId', 'clearState', 'clearKeychain', 'stopApp', 'permissions']);
    const permissions = options.permissions && permissionsOf(options.permissions);
    if (at.url && !(isObject(value) ? value.appId : value)) return [{ open: at.url }];
    const fresh = options.clearState || at.cleared;
    at.cleared = false;
    return [{ launch: { app: appOf(value, at), ...(fresh ? { fresh } : { restart: permissions ? true : (options.stopApp ?? true) }), ...(permissions && { permissions }) } }];
  },
  // The next launch does these two.
  clearState(value, at) {
    at.cleared = true;
    return [];
  },
  clearKeychain: () => [],
  stopApp: () => ['home'],
  killApp: () => ['home'],
  tapOn: touch('tap'),
  doubleTapOn: touch('doubleTap'),
  longPressOn: touch('longPress'),
  inputText: (value) => [{ type: String(isObject(value) ? value.text : value) }],
  eraseText(value) {
    const count = isObject(value) ? value.charactersToErase : value;
    return count > 0 && count <= FEW_LETTERS ? Array.from({ length: count }, () => ({ key: 'delete' })) : ['clear'];
  },
  // Android's Escape key closes the keyboard and stays in the app. An iPhone has nothing like it.
  hideKeyboard: () => [{ run: { when: { target: 'android' }, steps: [{ key: 'escape' }] } }],
  pressKey(value) {
    const key = String(value).toLowerCase();
    if (key === 'home' || key === 'back') return [key];
    return [{ key: KEYS[key] ?? wrong(`there is no key "${value}" here`) }];
  },
  copyTextFrom(value) {
    const selector = selectorOf(value);
    // Brackets there group a pattern, and here they pick a part. A pair around it all picks everything.
    if (selector.matches?.includes('(')) selector.matches = `(${selector.matches}|${literally(selector.matches)})`;
    return [{ remember: { ...selector, as: COPIED } }];
  },
  setClipboard: (value) => [{ clipboard: { text: String(isObject(value) ? value.text : value), as: COPIED } }],
  pasteText: () => [{ type: `\${${COPIED}}` }],
  back: () => ['back'],
  scroll: () => [{ swipe: 'up' }],
  swipe(value) {
    only(value, ['direction', 'start', 'end', 'from']);
    if (value.start !== undefined) {
      const [from, to] = [pointOf(value.start), pointOf(value.end ?? wrong('needs an end'))];
      const [dx, dy] = [parseFloat(to.x) - parseFloat(from.x), parseFloat(to.y) - parseFloat(from.y)];
      return [{ swipe: { ...from, direction: Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up' } }];
    }
    const direction = String(value.direction).toLowerCase();
    if (value.from === undefined) return [{ swipe: direction }];
    const { point, ...from } = isObject(value.from) ? value.from : { text: value.from }; // ours starts inside the element as well
    return [{ swipe: { direction, ...(point !== undefined && !Object.keys(from).length ? pointOf(point) : selectorOf(from)) } }];
  },
  scrollUntilVisible(value) {
    only(value, ['element', 'direction', 'timeout']);
    const direction = FINGER[String(value.direction ?? 'DOWN').toUpperCase()] ?? wrong('direction must be UP, DOWN, LEFT or RIGHT');
    return [{ scrollTo: { ...selectorOf(value.element), ...(direction !== 'up' && { direction }), ...timeoutOf(value) } }];
  },
  assertVisible: (value) => (value?.optional ? [] : [{ assertVisible: { ...selectorOf(value, { states: true }), ...timeoutOf(value) } }]),
  assertNotVisible: (value) => (value?.optional ? [] : [{ assertNotVisible: { ...selectorOf(value), ...timeoutOf(value) } }]),
  extendedWaitUntil(value) {
    only(value, ['visible', 'notVisible', 'timeout']);
    const steps = [];
    for (const [name, action] of [['visible', 'waitFor'], ['notVisible', 'assertNotVisible']]) {
      if (value[name] === undefined) continue;
      const selector = { ...selectorOf(value[name]), ...timeoutOf(value) };
      steps.push(value.optional ? { run: { when: { [name]: selector }, steps: [{ wait: 0 }] } } : { [action]: selector });
    }
    return steps.length ? steps : wrong('needs visible or notVisible');
  },
  waitForAnimationToEnd: () => [{ wait: SETTLE }],
  openLink: (value) => [{ open: String(isObject(value) ? value.link : value) }],
  takeScreenshot: (value) => [{ screenshot: String(isObject(value) ? value.path : value) }],
  assertScreenshot(value, at) {
    const options = isObject(value) ? value : { path: value };
    only(options, ['path', 'thresholdPercentage']);
    const file = String(options.path);
    return [{ compare: { file: at.file(/\.png$/i.test(file) ? file : `${file}.png`), allow: Math.min(100 - (options.thresholdPercentage ?? 95), 99) } }];
  },
  // The report has pictures instead of a film.
  startRecording: () => [],
  stopRecording: () => [],
  addMedia: (value, at) => [value].flat().map((file) => ({ addMedia: at.file(file) })),
  setLocation: ({ latitude, longitude }) => [{ location: { latitude: Number(latitude), longitude: Number(longitude) } }],
  // The speed there is in meters per second.
  travel(value) {
    only(value, ['points', 'speed']);
    return [{ location: { route: value.points ?? wrong('needs points'), ...(value.speed !== undefined && { speed: `${value.speed} m/s` }) } }];
  },
  setOrientation: (value) => [{ rotate: /^LANDSCAPE/i.test(value) ? 'landscape' : /^PORTRAIT$/i.test(value) ? 'portrait' : wrong(`${value} does not work here`) }],
  setAirplaneMode: (value) => [{ network: /^enabled$/i.test(value) ? 'offline' : 'online' }],
  setDarkMode: (value) => [{ appearance: /^enabled$/i.test(value) ? 'dark' : 'light' }],
  runFlow(value, at) {
    const options = isObject(value) ? value : { file: value };
    only(options, ['file', 'commands', 'when', 'env']);
    const env = { ...at.env, ...options.env };
    if (options.commands) return under(options.when, stepsOf(options.commands, { ...at, env }));
    const path = at.path(options.file ?? wrong('needs a file or commands'));
    if (at.files.includes(path)) wrong(`${options.file} runs itself`);
    if (!existsSync(path)) wrong(`there is no file ${options.file}`);
    const inner = within(options.file, () => readFlow(readFileSync(path, 'utf8'), { ...at, env, dir: dirname(path), files: [...at.files, path] }));
    return under(options.when, inner.steps);
  },
  repeat(value, at) {
    only(value, ['times', 'while', 'commands']);
    if (value.times === undefined) wrong('needs times here, also with while');
    let steps = [];
    // Each round stands inside the one before it, so that the first condition that fails ends them all.
    for (let i = times(value.times); i > 0; i--) steps = under(value.while, [...stepsOf(value.commands ?? [], at), ...steps]);
    return steps;
  },
  retry(value, at) {
    only(value, ['maxRetries', 'file', 'commands', 'env']);
    const times = value.maxRetries ?? 1;
    if (!/^[0-3]$/.test(times)) wrong('maxRetries must be a number from 0 to 3');
    const steps = COMMANDS.runFlow({ ...(value.file ? { file: value.file } : { commands: value.commands }), ...(value.env && { env: value.env }) }, at);
    return Number(times) && steps.length ? [{ run: { steps, retry: Number(times) } }] : steps;
  },
  ...Object.fromEntries(Object.entries(RANDOM).map(([name, make]) => [name, (value) => [{ type: { text: make(value?.length), reveal: true } }]])),
};
/** Names that a flow of ours can hold as well. */
const SHARED = ['back', 'swipe', 'assertVisible', 'assertNotVisible', 'addMedia'];
const NOT_HERE = ['assertNoDefectsWithAI', 'assertTrue', 'assertWithAI', 'evalScript', 'extractTextWithAI', 'runScript', 'setPermissions', 'toggleAirplaneMode', 'toggleDarkMode'];

const timeoutOf = (value) => (isObject(value) && value.timeout !== undefined ? { timeout: Number(value.timeout) } : {});

function within(name, work) {
  try {
    return work();
  } catch (err) {
    throw err instanceof UsageError ? new UsageError(`${name}: ${err.message}`, { cause: err }) : err;
  }
}

const nameOf = (command) => (isObject(command) ? Object.keys(command)[0] : command);

function stepsOf(commands, at) {
  return commands.flatMap((command, i) => {
    const name = nameOf(command);
    return within(`command ${i + 1}, ${name}`, () => {
      if (!Object.hasOwn(COMMANDS, name)) wrong('this Maestro command does not work here');
      const given = isObject(command) ? command[name] : undefined;
      // A password is better kept out of the file. Its name then says which secret to type.
      const secret = name === 'inputText' && /^\$\{\s*([a-z]\w{0,63})\s*\}$/i.exec(isObject(given) ? given.text : given)?.[1];
      if (secret && at.env[secret] === undefined) return [{ type: { secret } }];
      // The commands inside get their values when it is their turn, because each block can bring its own.
      const { commands: inner, ...rest } = isObject(given) ? given : {};
      const value = isObject(given) ? { ...fill(rest, at.env), ...(inner && { commands: inner }) } : fill(given, at.env);
      return COMMANDS[name](value ?? {}, at);
    });
  });
}

/** The header and the commands, or nothing where this is no file of Maestro's. */
function split(text) {
  const documents = parseAllDocuments(text, { maxAliasCount: 20 });
  if (documents.some((d) => d.errors.length)) return undefined;
  const [first, second] = documents.map((d) => d.toJS());
  if (documents.length === 2 && Array.isArray(second) && (first === null || isObject(first))) return [first ?? {}, second];
  const own = (command) => NOT_HERE.includes(nameOf(command)) || (Object.hasOwn(COMMANDS, nameOf(command) ?? '') && !SHARED.includes(nameOf(command)));
  return documents.length === 1 && Array.isArray(first) && first.some(own) ? [{}, first] : undefined;
}

function readFlow(text, at) {
  const [header, commands] = split(text) ?? wrong('this is no Maestro flow');
  // What the caller gives counts more than what the file says.
  const env = { ...fill(header.env ?? {}, at.env), ...at.env };
  const { appId = at.appId, url = at.url, name } = fill({ appId: header.appId, url: header.url, name: header.name }, env);
  const inside = { ...at, env, appId, url, cleared: false, path: (file) => resolve(at.dir, file), file: (file) => relative(process.cwd(), resolve(at.dir, file)) };
  const steps = [header.onFlowStart, commands, header.onFlowComplete].flatMap((list) => stepsOf(list ?? [], inside));
  return { ...(name && { name: String(name) }), ...(header.tags?.length && { tags: header.tags }), target: url ? 'browser' : /^com\.apple\./.test(appId) ? 'ios' : 'android', steps };
}

/** A Maestro flow as JSON of ours, with the files it runs. Every other text stays as it is. `dir` is the folder of the file. */
export function fromMaestro(text, dir = '.', files = []) {
  return split(text) ? JSON.stringify(readFlow(text, { dir, files, env: {} })) : text;
}
