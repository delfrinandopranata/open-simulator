/** All of this runs in the page, for `assertWorksWithoutStorage`. */

/**
 * Lets everything that a page keeps in the browser fail before its first script runs: `refused` as where somebody blocks all cookies and site data,
 * and `full` as on a device without space. Cookies stay, since a page that signs people in cannot do without them.
 */
export function failStorage(how) {
  const ASKED = Symbol.for('open-simulator.storage');
  const mark = () => { window[ASKED] = true; };
  Object.defineProperty(window, ASKED, { value: false, writable: true, enumerable: false });
  if (how === 'full') {
    Storage.prototype.setItem = function setItem(key) {
      mark();
      throw new DOMException(`Failed to execute 'setItem' on 'Storage': Setting the value of '${key}' exceeded the quota.`, 'QuotaExceededError');
    };
    return;
  }
  for (const name of ['localStorage', 'sessionStorage']) {
    Object.defineProperty(window, name, {
      configurable: true,
      enumerable: true,
      get() {
        mark();
        throw new DOMException(`Failed to read the '${name}' property from 'Window': Access is denied for this document.`, 'SecurityError');
      },
    });
  }
  if (window.IDBFactory) {
    const { open } = IDBFactory.prototype;
    IDBFactory.prototype.open = function refuse(name) {
      mark();
      // A database that is given up while it is made ends with the event "error", and nothing of it stays.
      const asked = open.call(this, `open-simulator ${name} ${Math.random()}`);
      asked.addEventListener('upgradeneeded', (event) => {
        event.stopImmediatePropagation();
        asked.transaction.abort();
      });
      return asked;
    };
  }
  if (window.CacheStorage) {
    CacheStorage.prototype.open = () => {
      mark();
      return Promise.reject(new DOMException("Failed to execute 'open' on 'CacheStorage': Access is denied.", 'SecurityError'));
    };
  }
}

/** Whether the page asked for what fails. */
export const askedStorage = () => window[Symbol.for('open-simulator.storage')] === true;
