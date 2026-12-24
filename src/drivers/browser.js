import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import playwright from 'playwright-core';
import { swipePoints } from '../elements.js';
import { UnavailableError, UsageError } from '../errors.js';
import { sleep } from '../exec.js';
import { ENGINES } from '../targets.js';

const SYSTEM_CHROMES = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];

export class BrowserDriver {
  target = 'browser';
  #pages = [];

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
      proxy: process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined,
    });
    const { defaultBrowserType, ...profile } = this.profile;
    // Firefox has no mobile mode and refuses the option.
    if (this.engine === 'firefox') delete profile.isMobile;
    this.context = await this.browser.newContext(profile);
    // Follow links that open a new tab, and go back to the tab before when one closes, as a person would.
    this.context.on('page', (page) => {
      this.#pages.push(page);
      page.on('close', () => (this.#pages = this.#pages.filter((p) => p !== page)));
    });
    await this.context.newPage();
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
    throw new UnavailableError(`${this.engine} is not installed. Run: open-simulator setup ${this.engine}`);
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
    await this.page.goto(address, { waitUntil: 'load', timeout });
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

  async key(key) {
    const name = key[0].toUpperCase() + key.slice(1);
    await this.#input((page) => page.keyboard.press(name === 'Delete' ? 'Backspace' : name));
  }

  async swipe(direction) {
    const [from, to] = swipePoints(this.page.viewportSize(), direction);
    await this.page.evaluate(([dx, dy]) => window.scrollBy(dx, dy), [from.x - to.x, from.y - to.y]);
  }

  async back() {
    await this.page.goBack();
  }

  async home() {
    await this.page.goto('about:blank');
  }

  async screenshot() {
    return this.page.screenshot();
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
    return this.page.evaluate(() => {
      const interactive = 'a,button,input,select,textarea,summary,label,[role],[onclick]';
      const out = [];
      const name = (el) => {
        const words = (el.getAttribute('aria-label') || el.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 40);
        return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${words ? ` "${words}"` : ''}`;
      };
      /** What a tap on the middle of `el` would hit instead of it. */
      const cover = (el, x, y) => {
        let hit = document.elementFromPoint(x, y);
        // The real target can be inside a web component.
        while (hit?.shadowRoot?.elementFromPoint(x, y) && hit.shadowRoot.elementFromPoint(x, y) !== hit) hit = hit.shadowRoot.elementFromPoint(x, y);
        if (!hit || hit === el || el.contains(hit) || hit.contains(el) || el.shadowRoot?.contains(hit)) return undefined;
        // A label and its field act as one.
        if (el.control === hit || hit.control === el || el.closest('label')?.contains(hit) || el.closest('label')?.control === hit) return undefined;
        return name(hit);
      };
      for (const el of document.querySelectorAll('body *')) {
        const ownText = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.data.trim());
        if (!ownText && !el.matches(interactive) && !el.matches('img[alt]') && !el.id) continue;
        const r = el.getBoundingClientRect();
        const onScreen = r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
        if (!onScreen || !r.width || !r.height || !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
        // Containers that only carry an id must not repeat all of their children's text.
        const visibleText = ownText || el.matches(interactive) ? el.innerText : '';
        const value = el.type === 'password' ? '' : el.value;
        const text = el.getAttribute('aria-label') || visibleText || value || el.placeholder || el.alt || '';
        const x = Math.max(r.left, 0);
        const y = Math.max(r.top, 0);
        const width = Math.min(r.right, innerWidth) - x;
        const height = Math.min(r.bottom, innerHeight) - y;
        const coveredBy = cover(el, x + width / 2, y + height / 2);
        out.push({
          text: String(text).trim().slice(0, 5000),
          id: el.id || el.dataset.testid || '',
          role: el.getAttribute('role') || el.tagName.toLowerCase(),
          x,
          y,
          width,
          height,
          ...(coveredBy && { coveredBy }),
        });
      }
      return out;
    });
  }
}
