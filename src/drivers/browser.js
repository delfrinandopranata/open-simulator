import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import playwright from 'playwright-core';
import { swipePoints } from '../elements.js';
import { UnavailableError, UsageError } from '../errors.js';
import { sleep } from '../exec.js';
import { ENGINES } from '../targets.js';
import { COMMAND } from '../version.js';
import { isEditing, readFrame, scrollAt, selectAt } from './page.js';

const SYSTEM_CHROMES = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];

// On an emulated phone, Chromium gives a frame from another site the wrong size and sends it touches in the wrong place,
// because that frame gets a process of its own. Sharing one process, as phones with little memory do, avoids both.
const ONE_PROCESS = ['--disable-site-isolation-trials'];

const MAX_NOTES = 10;

export class BrowserDriver {
  target = 'browser';
  /** What to answer when the page asks something with `alert`, `confirm` or `prompt`. */
  dialogAnswer = 'dismiss';
  #pages = [];
  #notes = [];

  constructor({ device = 'Desktop Chrome', engine } = {}) {
    this.profile = playwright.devices[device];
    if (!this.profile) throw new UsageError(`unknown browser device "${device}". Try "iPhone 17", "Pixel 9" or "Desktop Chrome"`);
    this.engine = engine || this.profile.defaultBrowserType;
    if (!ENGINES.includes(this.engine)) throw new UsageError(`unknown engine "${this.engine}". Use ${ENGINES.join(', ')}`);
    this.device = `${device}, ${this.engine}`;
  }

  async start() {
    this.browser = await playwright[this.engine].launch({
      executablePath: this.#executable(),
      args: this.engine === 'chromium' && this.profile.isMobile ? ONE_PROCESS : undefined,
      proxy: process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined,
    });
    const { defaultBrowserType, ...profile } = this.profile;
    // Firefox has no mobile mode and refuses the option.
    if (this.engine === 'firefox') delete profile.isMobile;
    this.context = await this.browser.newContext(profile);
    // Follow links that open a new tab, and go back to the tab before when one closes, as a person would.
    this.context.on('page', (page) => {
      this.#pages.push(page);
      page.on('dialog', (dialog) => this.#answer(dialog).catch(() => {}));
      page.on('pageerror', (err) => this.#note(`error in the page: ${err?.message ?? err}`));
      page.on('close', () => (this.#pages = this.#pages.filter((p) => p !== page)));
    });
    await this.context.newPage();
  }

  #note(text) {
    const line = text.replace(/\s+/g, ' ').slice(0, 300);
    if (this.#notes.length < MAX_NOTES && !this.#notes.includes(line)) this.#notes.push(line);
  }

  /** What the page did since the last call that a screenshot does not show. */
  takeNotes() {
    return this.#notes.splice(0);
  }

  async #answer(dialog) {
    // Leaving a page is what the flow asked for.
    if (dialog.type() === 'beforeunload') return dialog.accept();
    const accept = this.dialogAnswer === 'accept';
    this.#note(`the page showed the ${dialog.type()} "${dialog.message()}", answered with ${accept ? 'accept' : 'dismiss'}`);
    return accept ? dialog.accept(dialog.type() === 'prompt' ? dialog.defaultValue() : undefined) : dialog.dismiss();
  }

  get page() {
    const page = this.#pages.at(-1);
    if (!page) throw new Error('every page of the browser was closed');
    return page;
  }

  #executable() {
    if (process.env.OPEN_SIMULATOR_BROWSER_PATH) return process.env.OPEN_SIMULATOR_BROWSER_PATH;
    if (existsSync(playwright[this.engine].executablePath())) return undefined;
    const system = this.engine === 'chromium' && SYSTEM_CHROMES.find(existsSync);
    if (system) return system;
    throw new UnavailableError(`${this.engine} is not installed. Run: ${COMMAND} setup ${this.engine}`);
  }

  async stop() {
    await this.browser?.close();
  }

  async install() {
    throw new Error('install works on ios and android only; use open for a browser');
  }

  async launch(url) {
    await this.open(url);
  }

  async open(url, { timeout = 30_000 } = {}) {
    const address = existsSync(url) ? pathToFileURL(resolve(url)).href : url;
    const { page } = this;
    const response = await page.goto(address, { waitUntil: 'load', timeout }).catch(async (err) => {
      // Chromium still opens its error page after this, which would interrupt the next `open`.
      if (this.engine === 'chromium' && /net::/.test(err.message)) await page.waitForURL(/^chrome-error:/, { timeout: 1_000 }).catch(() => {});
      // The rest is a colored log for terminals.
      throw new Error(err.message.split('\nCall log:')[0], { cause: err });
    });
    if (response?.status() >= 400) this.#note(`the server answered ${response.status()} ${response.statusText()}`.trim());
  }

  /** Send input to the page in front. Input that closes its own popup worked, although the browser reports the page as gone. */
  async #input(send) {
    const page = this.page;
    try {
      await send(page);
    } catch (err) {
      if (!page.isClosed() || !this.#pages.some((p) => p !== page)) throw err;
    }
  }

  async tap(x, y) {
    await this.#input((page) => (this.profile.hasTouch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y)));
  }

  async type(text) {
    await this.page.keyboard.type(text);
  }

  async clear() {
    const editable = await this.page.evaluate(isEditing);
    if (!editable) throw new Error('no text field is selected. Tap one first');
    await this.page.keyboard.press('ControlOrMeta+A');
    await this.page.keyboard.press('Backspace');
  }

  async select(x, y, option) {
    await selectAt(this.page.mainFrame(), { x, y }, option);
  }

  async key(key) {
    const name = key[0].toUpperCase() + key.slice(1);
    await this.#input((page) => page.keyboard.press(name === 'Delete' ? 'Backspace' : name));
  }

  /** Scrolls what is under the finger. Returns whether anything moved. */
  async swipe(direction) {
    const [from, to] = swipePoints(this.screenSize(), direction);
    return scrollAt(this.page.mainFrame(), from, { x: from.x - to.x, y: from.y - to.y });
  }

  async back() {
    await this.page.goBack();
  }

  async home() {
    await this.page.goto('about:blank');
  }

  screenSize() {
    return this.page.viewportSize();
  }

  /** `tapScale` draws one pixel per tap position, instead of the sharper picture of a phone's screen. */
  async screenshot({ tapScale = false } = {}) {
    return this.page.screenshot({ scale: tapScale ? 'css' : 'device' });
  }

  async elements() {
    // A page that is just loading, or a popup that is just closing, cannot be read for a moment.
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.#readPage();
      } catch (err) {
        const moving = /context was destroyed|navigat|has been closed|Target closed|Cannot find context|detached/i.test(err.message);
        if (!moving || attempt === 10 || !this.browser?.isConnected()) throw err;
        await sleep(200);
      }
    }
  }

  #readPage() {
    return readFrame(this.page.mainFrame());
  }
}
