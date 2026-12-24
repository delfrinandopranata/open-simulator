import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import playwright from 'playwright-core';
import { swipePoints } from '../elements.js';

const ENGINES = ['chromium', 'webkit', 'firefox'];
const SYSTEM_CHROMES = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];

export class BrowserDriver {
  target = 'browser';

  constructor({ device = 'Desktop Chrome', engine } = {}) {
    this.profile = playwright.devices[device];
    if (!this.profile) throw new Error(`unknown browser device "${device}". Try "iPhone 17", "Pixel 9" or "Desktop Chrome"`);
    this.engine = engine || this.profile.defaultBrowserType;
    if (!ENGINES.includes(this.engine)) throw new Error(`unknown engine "${this.engine}". Use ${ENGINES.join(', ')}`);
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
    this.page = await this.context.newPage();
    // Follow links that open a new tab, as a person would.
    this.context.on('page', (page) => (this.page = page));
  }

  #executable() {
    if (process.env.OPEN_SIMULATOR_BROWSER_PATH) return process.env.OPEN_SIMULATOR_BROWSER_PATH;
    if (existsSync(playwright[this.engine].executablePath())) return undefined;
    const system = this.engine === 'chromium' && SYSTEM_CHROMES.find(existsSync);
    if (system) return system;
    throw new Error(`${this.engine} is not installed. Run: open-simulator setup ${this.engine}`);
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

  async open(url) {
    const address = existsSync(url) ? pathToFileURL(resolve(url)).href : url;
    await this.page.goto(address, { waitUntil: 'load' });
  }

  async tap(x, y) {
    if (this.profile.hasTouch) await this.page.touchscreen.tap(x, y);
    else await this.page.mouse.click(x, y);
  }

  async type(text) {
    await this.page.keyboard.type(text);
  }

  async key(key) {
    const name = key[0].toUpperCase() + key.slice(1);
    await this.page.keyboard.press(name === 'Delete' ? 'Backspace' : name);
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
    return this.page.evaluate(() => {
      const interactive = 'a,button,input,select,textarea,summary,label,[role],[onclick]';
      const out = [];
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
        out.push({
          text: String(text).trim().slice(0, 200),
          id: el.id || el.dataset.testid || '',
          role: el.getAttribute('role') || el.tagName.toLowerCase(),
          x,
          y,
          width: Math.min(r.right, innerWidth) - x,
          height: Math.min(r.bottom, innerHeight) - y,
        });
      }
      return out;
    });
  }
}
