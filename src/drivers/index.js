import { AndroidDriver } from './android.js';
import { BrowserDriver } from './browser.js';
import { IosDriver } from './ios.js';

const DRIVERS = { android: AndroidDriver, browser: BrowserDriver, ios: IosDriver };
export const TARGETS = Object.keys(DRIVERS);

/** Boot a simulator and return a ready driver. */
export async function createDriver(target, options = {}) {
  if (!Object.hasOwn(DRIVERS, target)) throw new Error(`unknown target "${target}". Use ${TARGETS.join(', ')}`);
  const driver = new DRIVERS[target](options);
  try {
    await driver.start();
  } catch (err) {
    await driver.stop().catch(() => {});
    throw err;
  }
  return driver;
}
