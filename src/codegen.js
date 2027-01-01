import { UsageError } from './errors.js';
import { inSight } from './recorder.js';

// Reads the tests that Playwright's recorder writes in JavaScript (https://playwright.dev/docs/codegen) as a flow of ours,
// and tests written by hand as long as they hold nothing else. It never runs the file.

const IS_PLAYWRIGHT = /(?:from\s+|require\(\s*)(['"])(?:@playwright\/test|playwright(?:-core)?)\1/;
const MODIFIERS = { Control: 'ctrl', ControlOrMeta: 'ctrl', Shift: 'shift', Alt: 'alt', Meta: 'cmd' };
const KEYS = { Enter: 'enter', Tab: 'tab', Escape: 'escape', Backspace: 'delete', ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', ' ': 'Space' };
/** Keys that do nothing by themselves. The recorder notes them all the same. */
const IDLE_KEYS = ['CapsLock', 'Shift', 'Control', 'Alt', 'Meta', 'NumLock'];

const wrong = (message) => {
  throw new UsageError(message);
};

// 1. The words of the file.

const ESCAPES = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', 0: '\0', '\n': '' };
const unescaped = (text) =>
  text.replace(/\\(?:u\{([\da-f]+)\}|u([\da-f]{4})|x([\da-f]{2})|([^]))/gi, (_, long, short, byte, sign) => (sign === undefined ? String.fromCodePoint(parseInt(long ?? short ?? byte, 16)) : (ESCAPES[sign] ?? sign)));

const WORDS = new RegExp(
  [
    String.raw`(?<space>\s+|\/\/[^\n]*|\/\*[^]*?\*\/)`,
    String.raw`(?<string>'(?:[^'\\\n]|\\[^])*'|"(?:[^"\\\n]|\\[^])*")`,
    String.raw`(?<template>${'`'}(?:[^${'`'}\\]|\\[^])*${'`'})`,
    // Nothing is divided in such a file.
    String.raw`(?<regex>\/(?:[^/\\[\n]|\\.|\[(?:[^\]\\\n]|\\.)*\])+\/[a-z]*)`,
    String.raw`(?<number>\d[\d_]*(?:\.\d+)?)`,
    String.raw`(?<name>[\p{L}_$][\p{L}\p{N}_$]*)`,
    String.raw`(?<sign>=>|\.\.\.|\?\.|[^])`,
  ].join('|'),
  'uy',
);

function wordsOf(text) {
  const words = [];
  let line = 1;
  for (const { 0: whole, groups } of text.matchAll(new RegExp(WORDS, 'guy'))) {
    const [kind] = Object.entries(groups).find(([, value]) => value !== undefined);
    if (kind !== 'space') words.push({ kind, whole, line });
    line += whole.split('\n').length - 1;
  }
  words.push({ kind: 'end', whole: 'the end of the file', line });
  return words;
}

// 2. What they say: calls with their values, and functions with their lines.

class Reader {
  #words;
  #at = 0;

  constructor(text) {
    this.#words = wordsOf(text);
  }

  get #word() {
    return this.#words[this.#at];
  }

  #is(...wholes) {
    return !['string', 'template'].includes(this.#word.kind) && wholes.includes(this.#word.whole);
  }

  #take(whole) {
    return this.#is(whole) && Boolean(++this.#at);
  }

  #stop() {
    throw new UsageError(`line ${this.#word.line}: cannot read "${this.#word.whole}" here. Only what Playwright's recorder writes works, one step after the other`);
  }

  #need(whole) {
    if (!this.#take(whole)) this.#stop();
  }

  #name() {
    if (this.#word.kind !== 'name') this.#stop();
    return this.#words[this.#at++].whole;
  }

  /** The lines up to the end of the block, or of the file. */
  lines(end) {
    const lines = [];
    while (!(end ? this.#take(end) : this.#word.kind === 'end')) {
      if (this.#take(';')) continue;
      const { line } = this.#word;
      if (this.#is('import')) {
        while (this.#word.kind !== 'string') this.#word.kind === 'end' ? this.#stop() : this.#at++;
        this.#at++;
      } else if (['const', 'let', 'var'].some((word) => this.#take(word))) {
        const into = this.#is('{') ? (this.value(), undefined) : this.#name();
        this.#need('=');
        lines.push({ line, into, value: this.value() });
      } else lines.push({ line, value: this.value() });
    }
    return lines;
  }

  #list(end, read) {
    const list = [];
    while (!this.#take(end)) {
      list.push(read());
      if (!this.#is(end)) this.#need(',');
    }
    return list;
  }

  /** The function that begins here, if one does. */
  #function() {
    const start = this.#at;
    this.#take('async');
    if (this.#take('(')) {
      for (let depth = 1; depth; this.#at++) {
        if (this.#word.kind === 'end') break;
        depth += this.#is('(') - this.#is(')');
      }
    } else if (this.#word.kind === 'name') this.#at++;
    if (this.#take('=>')) return { lines: this.#take('{') ? this.lines('}') : [{ line: this.#word.line, value: this.value() }] };
    this.#at = start;
    return undefined;
  }

  #first() {
    const made = this.#function();
    if (made) return made;
    const { kind, whole } = this.#word;
    if (this.#take('(')) {
      const inner = this.value();
      this.#need(')');
      return inner;
    }
    if (this.#take('[')) return { list: this.#list(']', () => this.value()) };
    if (this.#take('{')) {
      const fields = {};
      const spread = [];
      this.#list('}', () => {
        if (this.#take('...')) return void spread.push(this.value());
        const key = this.#word.kind === 'string' ? this.value().is : this.#name();
        fields[key] = this.#take(':') ? this.value() : { name: key };
      });
      return { fields, spread };
    }
    if (kind === 'sign' || kind === 'end') this.#stop();
    this.#at++;
    if (kind === 'string') return { is: unescaped(whole.slice(1, -1)) };
    if (kind === 'template') return /(?<!\\)\$\{/.test(whole) ? { computed: whole } : { is: unescaped(whole.slice(1, -1)) };
    if (kind === 'number') return { is: Number(whole.replaceAll('_', '')) };
    if (kind === 'regex') return { pattern: whole.slice(1, whole.lastIndexOf('/')) };
    if (whole === 'true' || whole === 'false') return { is: whole === 'true' };
    return { name: whole };
  }

  value() {
    if (this.#is('await', 'void')) this.#at++;
    let value = this.#first();
    for (;;) {
      if (this.#take('.') || this.#take('?.')) value = { of: value, name: this.#name() };
      else if (this.#take('(')) value = { call: value, args: this.#list(')', () => this.value()) };
      else if (this.#take('[')) {
        value = { of: value, name: this.value().is };
        this.#need(']');
      } else if (!this.#take('!')) return value;
    }
  }
}

/** `page.getByText('Next').click()` as "page" and what is called on it, one after the other. */
function chainOf(value) {
  if (value.call) {
    const { root, calls } = chainOf({ ...value.call, args: value.args });
    return { root, calls };
  }
  if (!value.of) return { root: value.name, calls: value.args ? [{ name: '', args: value.args }] : [] };
  const { root, calls } = chainOf(value.of);
  return { root, calls: [...calls, { name: value.name, args: value.args }] };
}

// 3. What it does, as steps of ours.

const plainOf = (value) => {
  if (!value || !('is' in value)) wrong('this value is worked out while the test runs. Write it out');
  return value.is;
};
const field = (options, name) => (options?.fields?.[name] ? plainOf(options.fields[name]) : undefined);

function onlyOptions(options, ...allowed) {
  const other = Object.keys(options?.fields ?? {}).find((name) => !['timeout', 'force', 'noWaitAfter', 'trial', 'delay', ...allowed].includes(name));
  if (other) wrong(`the option "${other}" does not work here`);
}

/** The words of an element. A pattern there fits a part of the text too, and one of ours the whole. */
function wordsFrom(value, exact) {
  if (!value?.pattern) return { text: String(plainOf(value)), ...(exact && { exact: true }) };
  const [, start, middle, end] = /^(\^?)([^]*?)((?<!\\)\$)?$/.exec(value.pattern);
  // The recorder writes a text that has to be the whole one as a pattern.
  if (start && end && !/[[\](){}*+?|^$]|\\[a-z\d]|(?<!\\)\./i.test(middle.replace(/\\[^a-z\d]/gi, ''))) return { text: middle.replace(/\\([^a-z\d])/gi, '$1'), exact: true };
  return { matches: `${start ? '' : '.*'}${middle}${end ? '' : '.*'}` };
}

const BY_WORDS = ['getByText', 'getByLabel', 'getByPlaceholder', 'getByAltText', 'getByTitle'];
const CSS_ID = /^(?:[a-z][\w-]*)?(?:#((?:[\w-]|[^\x00-\x7f]|\\.)+)|\[(?:id|data-(?:testid|test|qa|cy|test-id))=(['"]?)([^\]]*?)\2\])$/i;
const FRAMES = ['frameLocator', 'contentFrame'];

/** The element that these calls lead to, by its words or its id. What lies around it narrows it down. */
function elementOf(calls) {
  let found = {};
  let role;
  let unnamed;
  let isBox = false;
  for (const { name, args = [] } of calls) {
    const [first, options] = args;
    const nested = (one) => {
      const { nth, inside, ...outer } = found;
      if (nth) wrong('an element inside one of several does not work here. Name the outer one by a text in it');
      found = Object.keys(outer).length ? { ...one, inside: Object.keys(outer).length === 1 && outer.text ? outer.text : outer } : { ...one, ...(inside && { inside }) };
      unnamed = Object.keys(one).length ? undefined : name;
      role = undefined;
      isBox = false;
    };
    if (FRAMES.includes(name)) {
      found = {}; // A step looks into the frames of a page by itself.
      unnamed = undefined;
    } else if (name === 'getByRole') {
      onlyOptions(options, 'name', 'exact', 'level');
      const label = options?.fields?.name;
      nested(label ? wordsFrom(label, field(options, 'exact')) : {});
      role = plainOf(first);
      unnamed &&= `getByRole('${role}')`;
    } else if (BY_WORDS.includes(name)) nested(wordsFrom(first, field(options, 'exact')));
    else if (name === 'getByTestId') nested(first.pattern ? { idMatches: wordsFrom(first).matches ?? wordsFrom(first).text } : { id: plainOf(first) });
    else if (name === 'locator') {
      const css = plainOf(first);
      const [, id, , attribute] = CSS_ID.exec(css) ?? [];
      const own = id ?? attribute;
      const words = options?.fields?.hasText;
      nested(own ? { id: own.replace(/\\(.)/g, '$1') } : words ? wordsFrom(words) : {});
      unnamed &&= `locator('${css}')`;
    } else if (name === 'filter') {
      onlyOptions(first, 'hasText', 'has');
      const { hasText, has } = first?.fields ?? {};
      const words = hasText ? wordsFrom(hasText) : elementOf(chainOf(has).calls);
      // The words are in the element. For one without a name of its own, they stand for it.
      isBox = Boolean(unnamed) && /^locator\('(div|span|section|article|p)'\)$/.test(unnamed);
      found = unnamed ? { ...found, ...words } : { ...found, has: words.text && Object.keys(words).length === 1 ? words.text : words };
      unnamed = undefined;
    } else if (['first', 'last', 'nth'].includes(name)) {
      const nth = name === 'first' ? 1 : name === 'last' ? -1 : plainOf(first);
      // Boxes lie in each other, and the number says which of them. The words in them are the same.
      if (!isBox) found = { ...found, nth: name === 'nth' && nth >= 0 ? nth + 1 : nth };
    } else wrong(`${name} does not work here`);
  }
  // In a row, a button needs no name to be the only one.
  if (unnamed && found.inside && ['button', 'link'].includes(role)) {
    found = { role, ...found };
    unnamed = undefined;
  }
  // A number counts what the screen shows here, and all of the page there. A row shows as a whole.
  if (found.nth && !found.inside) wrong('one of several by its number does not work here, because a phone shows fewer of them at once. Name what stands around it: click a text beside it first, or give it a data-testid, and record it again');
  return { element: found, unnamed, role };
}

const TYPED_INTO = ['textbox', 'searchbox', 'combobox', 'spinbutton'];

/** The keys of `press` in our words. */
function keyOf(keys) {
  const parts = keys === '+' ? ['+'] : keys.split(/(?<=[^+])\+/);
  const key = parts.pop();
  return [...parts.map((name) => MODIFIERS[name] ?? name), KEYS[key] ?? key].join('+');
}

/** What goes into a field. A value from the environment is a secret here, which never shows in a report. */
function typed(value) {
  const { root, calls } = value.of ? chainOf(value) : {};
  if (root === 'process' && calls.length === 2 && calls[0].name === 'env') return { secret: calls[1].name };
  return { text: String(plainOf(value)) };
}

/** For each thing that Playwright does with an element, the steps that do the same. */
const ACTIONS = {
  click(element, [options]) {
    onlyOptions(options, 'button', 'clickCount');
    const button = field(options, 'button') ?? 'left';
    if (button === 'middle') wrong('there is no middle mouse button here');
    return [{ [button === 'right' ? 'rightClick' : field(options, 'clickCount') === 2 ? 'doubleTap' : 'tap']: element }];
  },
  dblclick: (element, [options]) => (onlyOptions(options), [{ doubleTap: element }]),
  tap: (element, [options]) => (onlyOptions(options), [{ tap: element }]),
  hover: (element, [options]) => (onlyOptions(options), [{ hover: element }]),
  // It fails where the box was ticked before, instead of going on with the opposite.
  check: (element) => [{ tap: element }, { assertVisible: { ...element, state: 'checked' } }],
  uncheck: (element) => [{ tap: element }, { assertVisible: { ...element, state: 'not checked' } }],
  fill(element, [value]) {
    const text = typed(value);
    return text.text === '' ? [{ tap: element }, 'clear'] : [{ type: { ...text, into: element } }];
  },
  clear: (element) => [{ tap: element }, 'clear'],
  selectOption(element, [value]) {
    const option = value?.fields ? (value.fields.label ?? value.fields.value ?? wrong('selectOption takes a value or a label here')) : value;
    if (option?.list) wrong('choosing several options at once does not work here');
    return [{ select: { ...element, option: String(plainOf(option)) } }];
  },
  setInputFiles(element, [files]) {
    const names = files?.list ? files.list.map(plainOf) : [plainOf(files)];
    if (!names.length) wrong('taking a chosen file out again does not work here');
    return [{ upload: { ...element, file: names.length === 1 ? names[0] : names } }];
  },
  scrollIntoViewIfNeeded: (element) => [{ scrollTo: element }],
  waitFor(element, [options]) {
    return [{ [['hidden', 'detached'].includes(field(options, 'state')) ? 'assertNotVisible' : 'waitFor']: element }];
  },
};
ACTIONS.pressSequentially = ACTIONS.fill;
ACTIONS.type = ACTIONS.fill;

const withWords = (element, unnamed, value) => {
  const words = wordsFrom(value);
  if (unnamed || !Object.keys(element).length) return words;
  if (element.id || element.idMatches) return { ...element, ...words };
  return JSON.stringify(words) === JSON.stringify(element) ? element : { ...words, ...(!element.nth && { inside: element }) };
};
/** What `expect` says of an element. The second list holds the opposite, for `not`. */
const CHECKS = {
  toBeVisible: [(element) => ({ assertVisible: element }), (element) => ({ assertNotVisible: element })],
  toBeHidden: [(element) => ({ assertNotVisible: element }), (element) => ({ assertVisible: element })],
  ...Object.fromEntries(
    Object.entries({ toBeChecked: ['checked', 'not checked'], toBeDisabled: ['disabled', 'enabled'], toBeEnabled: ['enabled', 'disabled'] }).map(([name, states]) => [name, states.map((state) => (element) => ({ assertVisible: { ...element, state } }))]),
  ),
};
const TEXT_CHECKS = ['toContainText', 'toHaveText'];

function checkOf(target, calls) {
  const isNot = calls[0]?.name === 'not';
  const { name, args = [] } = calls[isNot ? 1 : 0] ?? {};
  const { calls: path } = chainOf(target);
  if (!path.length) {
    if (name !== 'toHaveURL' || isNot) wrong(`${isNot ? 'not.' : ''}${name} of a page does not work here. Check for something that it shows`);
    if (args[0]?.pattern) wrong('toHaveURL with a pattern does not work here. Write a part of the address with assertAddress');
    return [{ assertAddress: plainOf(args[0]) }];
  }
  const { element, unnamed } = elementOf(path);
  if (TEXT_CHECKS.includes(name) && args[0] && !args[0].list) return [{ [isNot ? 'assertNotVisible' : 'assertVisible']: withWords(element, unnamed, args[0]) }];
  if (unnamed) wrong(`${unnamed} has no name to look for. Give the element an aria-label or a data-testid and record it again`);
  const check = CHECKS[name]?.[Number(isNot)] ?? wrong(`${isNot ? 'not.' : ''}${name} does not work here. Check for what the page shows with toBeVisible or toContainText`);
  return [check(element)];
}

/** What a page does by itself, and not one of its elements. */
const PAGE = {
  goto: ([url]) => (/^(https?|file|data):/.test(plainOf(url)) ? [{ open: url.is }] : /^about:/.test(url.is) ? [] : wrong(`"${url.is}" needs the whole address, with https:// in front`)),
  reload: () => ['reload'],
  goBack: () => ['back'],
  waitForTimeout: ([time]) => [{ wait: plainOf(time) }],
  waitForURL: ([url]) => (url.pattern || /\*/.test(plainOf(url)) ? wrong('waitForURL with a pattern does not work here. Write a part of the address with assertAddress') : [{ assertAddress: url.is }]),
  setViewportSize: () => [], // The device says how large the screen is.
  waitForLoadState: () => [],
};

/** Reads the lines of one test, one after the other. */
class Steps {
  done = [];
  device;
  #pages = ['page'];
  #closed = new Set();
  #downloads = false;
  #last = {};

  /** The page that a line goes on with. The newest tab shows, and an older one only once those after it are closed. */
  #show(page) {
    if (!this.#pages.includes(page)) this.#pages.push(page);
    const newer = this.#pages.slice(this.#pages.indexOf(page) + 1).filter((name) => !this.#closed.has(name));
    if (newer.length) wrong(`going back to ${page} while ${newer[0]} is open does not work here. Close the new tab first`);
  }

  add({ into, value }, next) {
    const { root, calls } = chainOf(value);
    const [first] = calls;
    const last = calls.at(-1);
    if (!first) return; // `const page1 = await page1Promise`
    if (['browser', 'context', 'chromium', 'firefox', 'webkit', 'console'].includes(root)) return void this.#start(last, into);
    if (root === 'expect' && !first.name) return void this.#put(checkOf(first.args[0] ?? wrong('expect needs an element'), calls.slice(1)));
    if (!/^page\d*$/.test(root)) wrong(`"${root}" is not known here. Only what Playwright's recorder writes works, one step after the other`);
    if (['once', 'on'].includes(first.name)) return void this.#listen(first.args);
    if (first.name === 'waitForEvent') {
      const event = plainOf(first.args[0]);
      if (!['popup', 'download'].includes(event)) wrong(`waiting for "${event}" does not work here`);
      if (event === 'download') this.#downloads = true;
      return;
    }
    this.#show(root);
    if (first.name === 'close') {
      this.#closed.add(root);
      if (next && root !== 'page') this.#put(['back']);
      return;
    }
    if (first.name === 'keyboard') return void this.#put(calls[1]?.name === 'press' ? [{ key: keyOf(plainOf(calls[1].args[0])) }] : calls[1]?.name === 'type' ? [{ type: plainOf(calls[1].args[0]) }] : wrong(`keyboard.${calls[1]?.name} does not work here`));
    if (calls.length === 1) return void this.#put((PAGE[first.name] ?? (() => wrong(`${first.name} does not work here`)))(first.args ?? []));
    this.#touch(calls.slice(0, -1), last, next);
  }

  #start({ name, args = [] }, into) {
    if (name === 'newContext') this.use(args[0]);
    if (name === 'newPage' && into && into !== 'page') this.#show(into);
    if (['addCookies', 'addInitScript', 'route', 'routeFromHAR', 'grantPermissions'].includes(name)) wrong(`${name} does not work here`);
  }

  /** The settings of `test.use` or of a context. Only the device counts here. */
  use(options) {
    for (const { of: from, name } of options?.spread ?? []) if (from?.name === 'devices') this.device = String(name).replace(/ landscape$/, '');
    for (const name of ['baseURL', 'storageState']) if (options?.fields?.[name]) wrong(`${name} does not work here`);
  }

  #listen([event, answer]) {
    if (plainOf(event) !== 'dialog') wrong(`waiting for "${event.is}" does not work here`);
    // Without a step, dialogs are dismissed, which is also what the recorder writes.
    if (/"name":"accept"/.test(JSON.stringify(answer ?? {}))) this.#put([{ dialog: 'accept' }]);
  }

  #touch(path, { name, args = [] }, next) {
    const where = JSON.stringify(path);
    const { element, unnamed, role } = elementOf(path);
    const before = this.#last;
    this.#last = { where, name };
    if (unnamed || !Object.keys(element).length) wrong(`${unnamed ?? 'this element'} has no name to look for. Give the element an aria-label or a data-testid and record it again`);
    if (name === 'press') {
      const key = plainOf(args[0]);
      if (IDLE_KEYS.includes(key)) return;
      // A key goes to what has the focus: what was used just now, or where the key before led.
      const hasFocus = before.where === where || before.name === 'press';
      if (!hasFocus && role && !TYPED_INTO.includes(role)) wrong(`press on a ${role} works only right after a step with it`);
      return void this.#put([...(hasFocus ? [] : [{ tap: element }]), { key: keyOf(key) }]);
    }
    if (name === 'click' && this.#downloads) {
      this.#downloads = false;
      return void this.#put([{ download: element }]);
    }
    // Typing taps its field itself, and a tap before it would open a list that is about to be set.
    const { calls = [] } = next ? chainOf(next.value) : {};
    if (name === 'click' && !args.length && ['fill', 'selectOption', 'pressSequentially'].includes(calls.at(-1)?.name) && JSON.stringify(calls.slice(0, -1)) === where) return;
    this.#put((ACTIONS[name] ?? (() => wrong(`${name} does not work here`)))(element, args));
  }

  #put(steps) {
    this.done.push(...steps.flatMap(inSight));
  }
}

/** The tests of a file with the lines before each, as those of `beforeEach`. */
function testsIn(lines, { name: outer, before = [], uses = [] } = {}) {
  const tests = [];
  const own = { before: [...before], uses: [...uses] };
  for (const { line, value } of lines) {
    if (value.call?.lines) { // (async () => { ... })()
      tests.push({ lines: value.call.lines, uses: [] });
      continue;
    }
    const { root, calls } = chainOf(value);
    if (root === 'require') continue;
    if (root !== 'test') throw new UsageError(`line ${line}: only tests can stand outside a test here`);
    const names = calls.map(({ name }) => name).filter(Boolean).join('.');
    const args = calls.at(-1)?.args ?? [];
    const body = args.at(-1)?.lines;
    if (names === 'use') own.uses.push({ line, options: args[0] });
    else if (names === 'beforeEach' && body) own.before.push(...body);
    else if (/^describe(\.(only|serial|parallel))?$/.test(names) && body) tests.push(...testsIn(body, { name: args[0].is, ...own }));
    else if (['', 'only'].includes(names) && body) tests.push({ name: [outer, args[0].is].filter(Boolean).join(', '), lines: [...own.before, ...body], uses: own.uses });
    else if (!['skip', 'fixme', 'describe.configure', 'setTimeout'].includes(names)) throw new UsageError(`line ${line}: test.${names} does not work here`);
  }
  return tests;
}

function readTest(text) {
  // Without its test runner, Playwright writes the checks as comments.
  const tests = testsIn(new Reader(text.replace(/^(\s*)\/\/ (?=await expect\()/gm, '$1')).lines());
  if (!tests.length) wrong('the file holds no test');
  if (tests.length > 1) wrong(`the file holds ${tests.length} tests (${tests.slice(0, 3).map(({ name }) => `"${name}"`).join(', ')}${tests.length > 3 ? ', ...' : ''}). Put each into a file of its own`);
  const [{ name, lines, uses }] = tests;
  const steps = new Steps();
  const at = (line, act) => {
    try {
      act();
    } catch (err) {
      throw err instanceof UsageError ? new UsageError(`line ${line}: ${err.message}`, { cause: err }) : err;
    }
  };
  for (const { line, options } of uses) at(line, () => steps.use(options));
  lines.forEach((one, i) => at(one.line, () => steps.add(one, lines[i + 1])));
  if (!steps.done.length) wrong('the test holds no steps that do something');
  return { ...(name && name !== 'test' && { name }), target: 'browser', device: steps.device ?? 'Desktop Chrome', steps: steps.done };
}

/** A test that Playwright's recorder wrote as JSON of ours. Every other text stays as it is. */
export function fromCodegen(text) {
  return IS_PLAYWRIGHT.test(text) && !/^\s*[[{]/.test(text) ? JSON.stringify(readTest(text)) : text;
}
