import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path';
import { toAddress } from './drivers/address.js';
import { center, matchElements, wholeText } from './elements.js';
import { UsageError } from './errors.js';
import { PREFIX, readSecret, secretOf } from './redact.js';
import { keyName } from './targets.js';

// Writes a flow as a test for Playwright's own test runner (https://playwright.dev), from a run that passed: only then is it
// known which element a tap reached, and Playwright itself says how to find that one again.

const FIRST_LINE = '// Written by open-simulator from';
const MARK = 'data-open-simulator-mark';
/** What a person means to tap when the finger lands on something inside it. */
const TAPPABLE = 'a[href], button, input, select, textarea, summary, label, [role=button], [role=link], [role=checkbox], [role=radio], [role=switch], [role=tab], [role=menuitem], [role=option], [contenteditable=""], [contenteditable=true]';
/** Steps that only write something down for the report. */
const LEFT_OUT = ['tree', 'logs'];
const NAMED_BY_PLACE = ['near', 'nth', 'inside', 'has', 'leftOf', 'rightOf', 'above', 'below', 'idMatches'];
/** What an `assert` step can ask of an element, in Playwright's words. */
const STATES = { checked: 'toBeChecked', 'not checked': 'not.toBeChecked', disabled: 'toBeDisabled', enabled: 'toBeEnabled' };
const PREFERS = { 'reduced motion': "reducedMotion: 'reduce'", 'more contrast': "contrast: 'more'", 'forced colors': "forcedColors: 'active'" };
/** Fields with a form of their own for what is typed. */
const OWN_FORM = /^(date|time|month|week|datetime-local|range|color)$/;

const quote = (text) => `'${String(text).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')}'`;
/** A value as JavaScript. These four can end a line or a script in the middle of a text. */
const asCode = (value) => JSON.stringify(value).replace(/[<>\u2028\u2029]/g, (letter) => `\\u${letter.charCodeAt(0).toString(16).padStart(4, '0')}`);
const pattern = (text, flags = '') => `/${text.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&').replace(/\n/g, '\\n')}/${flags}`;
const secretIn = (name) => `process.env.${PREFIX}${name.toUpperCase()} ?? ''`;

/** The element at a place of the page, through frames and shadow roots, and the frame that it is in. */
async function elementAt(frame, { x, y }) {
  const at = (
    await frame.evaluateHandle(({ x, y }) => {
      let found = document.elementFromPoint(x, y);
      for (let inner; (inner = found?.shadowRoot?.elementFromPoint(x, y)) && inner !== found; ) found = inner;
      return found;
    }, { x, y })
  ).asElement();
  const inside = await at?.contentFrame();
  if (!inside) return { element: at, frame };
  const corner = await at.evaluate((el) => {
    const { left, top } = el.getBoundingClientRect();
    return { x: left + el.clientLeft, y: top + el.clientTop };
  });
  return elementAt(inside, { x: x - corner.x, y: y - corner.y });
}

/** How Playwright would write the way to an element, from the page on and through frames. */
async function wayTo(frame, element) {
  await element.evaluate((el, mark) => el.setAttribute(mark, ''), MARK);
  try {
    const way = String(await frame.locator(`[${MARK}]`).normalize());
    return way.includes(MARK) ? undefined : way;
  } finally {
    await element.evaluate((el, mark) => el.removeAttribute(mark), MARK).catch(() => {}); // the page can be gone already
  }
}

/** The field that has the focus, and the frame that it is in. */
async function focusedIn(frame) {
  const at = (
    await frame.evaluateHandle(() => {
      let found = document.activeElement;
      while (found?.shadowRoot?.activeElement) found = found.shadowRoot.activeElement;
      return found;
    })
  ).asElement();
  const inside = await at?.contentFrame();
  return inside ? focusedIn(inside) : { element: at, frame };
}

/** Follows a run in a browser and writes the test from it. */
export class PlaywrightTest {
  #driver;
  #steps;
  /** The lines of each step of the flow. A step that is tried again writes its own anew. */
  #lines = [];
  /** What the inputs of the step in progress did, as `[{does, page, way, line}]`. */
  #inputs = [];
  /** The last list that a click opened. */
  #opened;
  #pages = new Map();
  /** An input can use another one inside, which is not one of the flow's. */
  #isInside = false;
  #use = {};
  #names = {};
  /** What a person has to add, by step of the flow. */
  #missing = new Map();

  constructor(driver, flow) {
    this.#driver = driver;
    this.#steps = flow.steps;
    const click = (act) => async (x, y) => {
      const found = await this.#wayAt({ x, y });
      return (page) => {
        this.#opened = found && { page, way: found.way };
        this.#inputs.push({ does: 'click', line: found && `await ${page}.${found.way}${act};` });
      };
    };
    this.#follow('tap', click('.click()'));
    this.#follow('doubleTap', click('.dblclick()'));
    this.#follow('longPress', click('.click({ delay: 1000 })'));
    this.#follow('rightClick', click(".click({ button: 'right' })"));
    this.#follow('hover', click('.hover()'));
    this.#follow('select', async (x, y) => {
      const found = await this.#wayAt({ x, y });
      const list = (await found?.element.evaluateHandle((el) => [el, el.control].find((e) => e?.localName === 'select') ?? null))?.asElement();
      return async (page) => {
        const label = await list?.evaluate((el) => el.selectedOptions[0]?.label).catch(() => undefined);
        this.#inputs.push({ does: 'select', line: label && `await ${page}.${found.way}.selectOption({ label: ${quote(label)} });` });
      };
    });
    this.#follow('pick', async (option) => () => {
      const list = this.#opened;
      if (this.#inputs.at(-1)?.does === 'click') this.#inputs.pop(); // it only opened the list
      this.#inputs.push({ does: 'select', line: list && `await ${list.page}.${list.way}.selectOption({ label: ${quote(option)} });` });
    });
    this.#follow('upload', async (x, y, file) => {
      const found = await this.#wayAt({ x, y });
      const files = [file].flat().map(quote);
      return (page) => {
        const name = this.#newName('fileChooser');
        const lines = found && [`const ${name} = ${page}.waitForEvent('filechooser');`, `await ${page}.${found.way}.click();`, `await (await ${name}).setFiles(${files.length > 1 ? `[${files.join(', ')}]` : files[0]});`];
        this.#inputs.push({ does: 'upload', line: lines?.join('\n') });
      };
    });
    this.#follow('download', async (x, y) => {
      const found = await this.#wayAt({ x, y });
      return (page) => {
        const name = this.#newName('download');
        const lines = found && [`const ${name} = ${page}.waitForEvent('download');`, `await ${page}.${found.way}.click();`, `await (await ${name}).path();`];
        this.#inputs.push({ does: 'download', line: lines?.join('\n') });
      };
    });
    this.#follow('drag', async (from, to) => {
      const [first, second] = [await this.#wayAt(from), await this.#wayAt(to)];
      return (page) => this.#inputs.push({ does: 'drag', line: first && second && first.way !== second.way && `await ${page}.${first.way}.dragTo(${page}.${second.way});` });
    });
    this.#follow('clear', async () => () => this.#inputs.push({ does: 'clear' }));
    this.#follow('type', async () => {
      const { element, frame } = await focusedIn(driver.page.mainFrame());
      const kind = await element?.evaluate((el) => (el.matches('input, textarea') ? el.type : el.isContentEditable ? 'text' : undefined));
      const found = kind && (await wayTo(frame, element));
      return async (page) => {
        const value = OWN_FORM.test(kind) ? await element.inputValue().catch(() => undefined) : undefined;
        this.#inputs.push({ does: 'type', page, way: found, value });
      };
    });
    this.#follow('swipe', async () => {
      // The page itself, or a list in it that moves on its own.
      const places = await driver.page.evaluateHandle(() => [document.scrollingElement, ...document.querySelectorAll('body *')].filter((el) => el && (el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth)).map((el) => ({ el, left: el.scrollLeft, top: el.scrollTop })));
      return async (page) => {
        const moved = (await places.evaluateHandle((places) => places.find(({ el, left, top }) => el.scrollLeft !== left || el.scrollTop !== top)?.el)).asElement();
        const to = await moved?.evaluate((el) => ({ isPage: el === document.scrollingElement, at: [Math.round(el.scrollLeft), Math.round(el.scrollTop)].join(', ') }));
        const way = to && !to.isPage && (await wayTo(driver.page.mainFrame(), moved));
        this.#inputs.push({ does: 'swipe', line: to && (to.isPage ? `await ${page}.evaluate(() => window.scrollTo(${to.at}));` : way && `await ${page}.${way}.evaluate((el) => el.scrollTo(${to.at}));`) });
      };
    });
  }

  /** Before an input, `look` finds what it is going to touch. What it returns writes that down, once the input worked. */
  #follow(name, look) {
    const own = this.#driver[name];
    this.#driver[name] = async (...args) => {
      if (this.#isInside) return own.apply(this.#driver, args);
      this.#isInside = true;
      try {
        const page = await this.#pageName();
        // A page can change at any moment. That must not change the run, only leave a line for a person.
        const write = await look(...args).catch(() => () => this.#inputs.push({ does: name }));
        const result = await own.apply(this.#driver, args);
        await Promise.resolve(write(page)).catch(() => this.#inputs.push({ does: name }));
        return result;
      } finally {
        this.#isInside = false;
      }
    };
  }

  #newName(name) {
    this.#names[name] = (this.#names[name] ?? 0) + 1;
    return `${name}${this.#names[name] > 1 ? this.#names[name] : ''}`;
  }

  async #wayAt(point) {
    const { element, frame } = await elementAt(this.#driver.page.mainFrame(), point);
    if (!element) return undefined;
    const target = (await element.evaluateHandle((el, tappable) => el.closest(tappable) ?? el, TAPPABLE)).asElement();
    const way = await wayTo(frame, target);
    return way && { way, element: target };
  }

  /** The name that the page in front has in the test. A tab that a click opened gets its own, and that click waits for it. */
  async #pageName() {
    const { page } = this.#driver;
    if (this.#pages.has(page)) return this.#pages.get(page);
    const from = this.#pages.get(await page.opener().catch(() => null));
    const click = [...this.#lines.flat(), ...this.#inputs].findLast((each) => each?.does === 'click' && each.line);
    const name = from && click ? `page${new Set(this.#pages.values()).size + 1}` : 'page';
    this.#pages.set(page, name);
    if (name !== 'page') click.line = `const ${name}Opens = ${from}.waitForEvent('popup');\n${click.line}\nconst ${name} = await ${name}Opens;`;
    return name;
  }

  /** Write down step `i` of the flow, which has just ended. */
  async step(entry, i) {
    const inputs = this.#inputs;
    const page = await this.#pageName();
    this.#inputs = [];
    this.#missing.delete(i);
    const step = this.#steps[i];
    if (!entry.ok || LEFT_OUT.includes(step.action)) return void (this.#lines[i] = []);
    if (/^skipped, because/.test(entry.output)) return void (this.#lines[i] = [{ line: `// Not needed when this was written: ${this.#shown(step)}` }]);
    const lines = JSON.stringify(step).includes('${') ? undefined : await this.#write(step, page, inputs).catch(() => undefined);
    if (lines && lines.every(({ line }) => line)) return void (this.#lines[i] = lines);
    this.#missing.set(i, step.action);
    this.#lines[i] = [{ line: `// TODO: ${this.#shown(step)}` }];
  }

  #shown({ action, when: _, retry: __, ...rest }) {
    return `${action} ${JSON.stringify(rest)}`.replace(/ \{\}$/, '').replace(/[\n\r\u2028\u2029]/g, ' ');
  }

  /** The lines of one step, or nothing where Playwright has no such thing. */
  async #write(step, page, inputs) {
    const one = (line) => [{ line }];
    const { profile } = this.#driver;
    switch (step.action) {
      case 'open':
        if (step.login || step.user) this.#use.httpCredentials = `{ username: ${quote(step.user)}, password: ${secretIn(step.secret)} }`;
        return one(`await ${page}.goto(${quote(toAddress(step.url))});`);
      case 'tap':
      case 'doubleTap':
      case 'longPress':
      case 'rightClick':
      case 'hover':
      case 'select':
      case 'upload':
      case 'download':
      case 'drag':
      case 'swipe':
        return inputs.length ? inputs : undefined;
      case 'type': {
        const typed = inputs.findLast(({ does }) => does === 'type');
        if (step.codeFrom) return undefined;
        if (!typed) return inputs.filter(({ does }) => does === 'select'); // from a list of the browser's own
        const value = step.secret ? secretIn(step.secret) : quote(typed.value ?? step.text);
        if (!typed.way) return step.into ? undefined : one(`await ${typed.page}.keyboard.type(${value});`);
        return one(`await ${typed.page}.${typed.way}.${step.into || typed.value !== undefined ? 'fill' : 'pressSequentially'}(${value});`);
      }
      case 'clear': {
        const way = await focusedIn(this.#driver.page.mainFrame()).then(({ element, frame }) => wayTo(frame, element));
        return way && one(`await ${page}.${way}.clear();`);
      }
      case 'key':
        return one(`await ${page}.keyboard.press(${quote(keyName(step.key))});`);
      case 'waitFor':
      case 'assertVisible': {
        if (step.state && !STATES[step.state]) return undefined;
        const found = await this.#find(step, step.state !== undefined);
        const asks = step.state ? STATES[step.state] : found?.value === undefined ? 'toBeVisible' : 'toHaveValue';
        const about = [found?.value, step.timeout && `{ timeout: ${step.timeout} }`].filter(Boolean).join(', ');
        return found && one(`await expect(${page}.${found.way}).${asks}(${about});`);
      }
      case 'assertNotVisible': {
        if (step.state || NAMED_BY_PLACE.some((key) => step[key] !== undefined)) return undefined;
        for (const [way, locator] of this.#ways(step)) {
          const shown = await locator.filter({ visible: true }).count();
          if (!shown) return one(`await expect(${page}.${way}.filter({ visible: true })).toHaveCount(0);`);
          // It is still on the page, but not on the screen.
          if (shown === 1) return one(`await expect(${page}.${way}.filter({ visible: true })).not.toBeInViewport();`);
          return undefined;
        }
        return undefined;
      }
      case 'scrollTo': {
        const found = await this.#find(step);
        return found && one(`await ${page}.${found.way}.scrollIntoViewIfNeeded();`);
      }
      case 'assertAddress':
        return one(`await expect(${page}).toHaveURL(${pattern(step.address)});`);
      case 'wait':
        return one(`await ${page}.waitForTimeout(${step.ms});`);
      case 'screenshot':
        return one(`await ${page}.screenshot({ path: ${quote(`${step.name ?? 'screen'}.png`)} });`);
      case 'reload':
        return one(`await ${page}.reload();`);
      case 'back':
        return this.#pages.size === 1 ? one(`await ${page}.goBack();`) : undefined;
      case 'network':
        return step.state === 'slow' ? undefined : one(`await context.setOffline(${step.state === 'offline'});`);
      case 'appearance':
        return one(`await ${page}.emulateMedia({ colorScheme: ${quote(step.mode)} });`);
      case 'prefers':
        return PREFERS[step.what] && one(`await ${page}.emulateMedia({ ${PREFERS[step.what]} });`);
      case 'location':
        return [{ line: "await context.grantPermissions(['geolocation']);" }, { line: `await context.setGeolocation({ latitude: ${step.latitude}, longitude: ${step.longitude} });` }];
      case 'language':
        this.#use.locale = quote(step.language);
        return [];
      case 'timezone':
        this.#use.timezoneId = quote(step.zone);
        return [];
      case 'rotate': {
        const { width, height } = profile.viewport;
        const [short, long] = [Math.min(width, height), Math.max(width, height)];
        return one(`await ${page}.setViewportSize({ width: ${step.orientation === 'landscape' ? long : short}, height: ${step.orientation === 'landscape' ? short : long} });`);
      }
      case 'cookie':
        return one(`await context.addCookies([{ name: ${quote(step.name)}, value: ${step.secret ? secretIn(step.secret) : quote(step.value)}, url: ${quote(step.address ?? this.#driver.page.url())} }]);`);
      case 'dialog':
        return step.answer === 'accept' && Object.keys(step).length === 2 ? one(`${page}.on('dialog', (dialog) => dialog.accept());`) : undefined;
      case 'mock': {
        const { action: _, when: __, retry: ___, address, status = 200, body, ...more } = step;
        if (Object.keys(more).length) return undefined;
        const content = body === undefined ? '' : typeof body === 'string' ? `, body: ${quote(body)}` : `, json: ${asCode(body)}`;
        return one(`await context.route((url) => url.href.includes(${quote(address)}), (route) => route.fulfill({ status: ${status}${content} }));`);
      }
      default:
        return undefined;
    }
  }

  /** The ways to say what a step names, with the words of the step itself. */
  #ways({ text, id, exact, matches }) {
    const { page } = this.#driver;
    if (id) {
      const css = /^[a-z_][\w-]*$/i.test(id) ? `#${id}` : `[id="${id.replace(/["\\]/g, '\\$&')}"]`;
      return [[`getByTestId(${quote(id)})`, page.getByTestId(id)], [`locator(${quote(css)})`, page.locator(css)]];
    }
    if (text) return [[`getByText(${quote(text)}${exact ? ', { exact: true }' : ''})`, page.getByText(text, { exact })]];
    if (matches) return [[`getByText(${wholeText(matches)})`, page.getByText(wholeText(matches))]];
    return [];
  }

  /** The way to what the screen shows for a step now, and its value where the step names what stands in a field. */
  async #find(step, isControl) {
    if (!isControl && !(step.id && step.text) && !NAMED_BY_PLACE.some((key) => step[key] !== undefined)) {
      for (const [way, locator] of this.#ways(step)) {
        const all = await locator.count();
        if (all === 1 && (await locator.isVisible())) return { way };
        if (await locator.filter({ visible: true }).count()) return { way: `${way}.filter({ visible: true }).first()` };
      }
    }
    const [found] = matchElements(await this.#driver.elements(), step);
    const at = found && (await this.#wayAt(center(found)));
    if (!at || isControl || !step.text) return at;
    const value = await at.element.evaluate((el) => (el.matches('textarea, select, input:not([type=button], [type=submit], [type=reset])') ? el.value : undefined));
    if (value?.toLowerCase().includes(step.text.toLowerCase())) return { ...at, value: value === step.text ? quote(value) : pattern(step.text, 'i') };
    return at;
  }

  /** What a person has to add by hand, as the names of the steps. */
  get missing() {
    return [...new Set([...this.#missing].sort(([a], [b]) => a - b).map(([, action]) => action))];
  }

  /** The whole test. `from` is where the flow stands. */
  text(from, title) {
    const { name, engine, profile } = this.#driver;
    const lines = this.#lines.flat().flatMap(({ line }) => line.split('\n'));
    const use = [`...devices[${quote(name)}]`, ...(engine === profile.defaultBrowserType ? [] : [`browserName: ${quote(engine)}`, ...(engine === 'firefox' && profile.isMobile ? ['isMobile: false'] : [])]), ...Object.entries(this.#use).map(([key, value]) => `${key}: ${value}`)];
    const body = lines.map((line) => `  ${line}`).join('\n');
    const written = `${FIRST_LINE} ${from}\nimport { devices, expect, test } from '@playwright/test';\n\ntest.use({ ${use.join(', ')} });\n\ntest(${quote(title)}, async ({ page${/\bcontext\./.test(body) ? ', context' : ''} }) => {\n${body}\n});\n`;
    for (const step of this.#steps) {
      const secret = secretOf(step);
      if (secret && written.includes(readSecret(secret))) throw new UsageError(`the page showed the secret "${secret}" as the name of something that the flow used, so the Playwright test was not written`);
    }
    return written;
  }
}


/** Where the tests of `names` go: one file, or a folder with one for each. Refuses to write over what a person wrote. */
export function placesFor(option, names) {
  const isFile = /^\.[cm]?[jt]s$/.test(extname(option));
  if (isFile && names.length > 1) throw new UsageError(`--playwright ${option} is one file, and these are ${names.length} runs. Name a folder instead`);
  const files = isFile ? [option] : names.map((name) => join(option, `${name}.spec.ts`));
  for (const file of files) {
    if (existsSync(file) && !readFileSync(file, 'utf8').startsWith(FIRST_LINE)) throw new UsageError(`${file} was not written by open-simulator, so it stays as it is. Choose another name`);
  }
  return files;
}

export async function writeTest(file, test, { flow, title }) {
  const from = existsSync(flow) ? relative(dirname(resolve(file)), resolve(flow)).split(sep).join('/') : 'a flow';
  const text = test.text(from, title ?? (existsSync(flow) ? basename(flow, extname(flow)) : 'flow'));
  await mkdir(dirname(resolve(file)), { recursive: true });
  await writeFile(file, text);
}
