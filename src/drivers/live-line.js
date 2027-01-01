/** The live connections of one tab, which can be cut and given back, for the step `assertReconnects`. */

/** What a browser says when a connection ends without a word of the other side. */
const LOST = { code: 1006, reason: '' };

export class LiveLine {
  /** Every connection that got through, the oldest first: `{url, at, sent, isOpen}`. */
  links = [];
  /** When the page asked in vain. */
  tries = [];
  #isCut = false;
  #address;

  /** `address` is a part of the address, or nothing for every connection. */
  constructor(address) {
    this.#address = address;
  }

  get open() {
    return this.links.filter((link) => link.isOpen);
  }

  async route(tab) {
    await tab.addInitScript(tellLost);
    await tab.routeWebSocket((url) => !this.#address || url.href.includes(this.#address) || decoded(url.href).includes(this.#address), (page) => {
      if (this.#isCut) {
        this.tries.push(Date.now());
        return void page.close(LOST).catch(() => {});
      }
      const server = page.connectToServer();
      const link = { url: page.url(), at: Date.now(), sent: [], isOpen: true, page, server };
      this.links.push(link);
      page.onMessage((data) => {
        link.sent.push(data);
        server.send(data);
      });
      // Taking a closing over means to pass it on as well.
      page.onClose((code, reason) => {
        link.isOpen = false;
        return server.close({ code, reason }).catch(() => {});
      });
      server.onClose((code, reason) => {
        link.isOpen = false;
        return page.close({ code, reason }).catch(() => {});
      });
    });
  }

  /** Ends every connection as a lost network does, and lets none through from now on. */
  async cut() {
    this.#isCut = true;
    await Promise.all(this.open.map(async (link) => {
      link.isOpen = false;
      await link.page.close(LOST).catch(() => {});
      await link.server.close({ code: 1001 }).catch(() => {});
    }));
  }

  mend() {
    this.#isCut = false;
  }
}

/** Playwright calls every end a clean one, and pages ask for this before they connect again. */
function tellLost() {
  const { get } = Object.getOwnPropertyDescriptor(CloseEvent.prototype, 'wasClean');
  Object.defineProperty(CloseEvent.prototype, 'wasClean', {
    configurable: true,
    enumerable: true,
    get() {
      return this.code !== 1006 && get.call(this);
    },
  });
}

function decoded(text) {
  try {
    return decodeURI(text);
  } catch {
    return text;
  }
}
