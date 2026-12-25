import { CancelledError, UsageError } from '../errors.js';
import { TARGETS } from '../targets.js';
import { AndroidDriver } from './android.js';
import { BrowserDriver } from './browser.js';
import { IosDriver } from './ios.js';

const DRIVERS = { android: AndroidDriver, browser: BrowserDriver, ios: IosDriver };
export { TARGETS };

/** Boot a simulator and return a ready driver. */
export async function createDriver(target, options = {}, { signal } = {}) {
  if (!Object.hasOwn(DRIVERS, target)) throw new UsageError(`unknown target "${target}". Use ${TARGETS.join(', ')}`);
  const driver = new DRIVERS[target](options);
  // Either makes a start that is still going fail, which ends the wait below.
  const cancel = () => (driver.cancel ? driver.cancel() : driver.stop().catch(() => {}));
  signal?.addEventListener('abort', cancel, { once: true });
  try {
    if (signal?.aborted) throw new CancelledError('cancelled');
    await driver.start();
    if (signal?.aborted) throw new CancelledError('cancelled');
  } catch (err) {
    await driver.stop().catch(() => {});
    if (signal?.aborted) throw new CancelledError('cancelled');
    // Says how far the start got.
    if (driver.timings) err.timings = driver.timings;
    throw err;
  } finally {
    signal?.removeEventListener('abort', cancel);
  }
  return driver;
}
