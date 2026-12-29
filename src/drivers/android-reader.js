/**
 * Reads the screen of an Android device. `uiautomator dump` leaves out the hints of fields, and Flutter gives its labels
 * as hints, so a reader of our own describes the screen in the same way, with them. Its source and how it is built are
 * in test/android/reader. Where it does not work, Android's own command does the reading.
 * The same file holds a helper for the clipboard.
 */
import { fileURLToPath } from 'node:url';

const PLACE = '/data/local/tmp/open-simulator-reader.dex';
const FILE = '/sdcard/open-simulator.xml';
/** How often in a row Android's own may have to help out before it takes over for good. */
const TRIES = 3;

export class ScreenReader {
  #isThere = false;
  #failed = 0;
  #adb;

  constructor(adb) {
    this.#adb = adb;
  }

  /** One look at the screen, as adb answers it. It holds no `<hierarchy` while the screen cannot be read. */
  async read(option = '') {
    const isOurs = this.#failed < TRIES;
    if (isOurs) {
      const answer = await this.#readOwn(option).catch((err) => ({ stdout: '', stderr: err.message }));
      if (answer.stdout.includes('</hierarchy>')) {
        this.#failed = 0;
        return answer;
      }
    }
    const answer = await this.#adb(['exec-out', `uiautomator dump ${option} ${FILE} >/dev/null 2>&1 && cat ${FILE}; rm -f ${FILE}`], { check: false });
    // A screen that neither can read says nothing about ours.
    if (isOurs && answer.stdout.includes('<hierarchy')) this.#failed += 1;
    return answer;
  }

  async #bring() {
    if (!this.#isThere) await this.#adb(['push', fileURLToPath(new URL('android-reader.dex', import.meta.url)), PLACE]);
    this.#isThere = true;
  }

  /**
   * Use the clipboard, which Android lets the user of adb do, also on a real phone: `read` returns its text, `write`
   * changes it, and `paste` puts a text into the field with the focus and the clipboard back as it was.
   */
  async clipboard(action, text = '') {
    await this.#bring();
    const { stdout } = await this.#adb(['shell', `CLASSPATH=${PLACE} app_process /system/bin Clipboard ${action}`], { input: text, check: false, sensitive: true });
    const lines = stdout.trim().split(/\r?\n/);
    if (lines.at(-1) !== 'done') throw new Error('this Android does not let adb use its clipboard');
    return action === 'read' ? Buffer.from(lines.at(-2) ?? '', 'base64').toString() : '';
  }

  /** Hand a text to the field with the focus, as programs that fill in passwords do, without keys. Returns whether it took it. */
  async fill(text) {
    await this.#bring();
    const { stdout } = await this.#adb(['shell', `CLASSPATH=${PLACE} app_process /system/bin Reader --fill`], { input: text, check: false, sensitive: true });
    return stdout.trim() === 'done';
  }

  async #readOwn(option) {
    await this.#bring();
    return this.#adb(['exec-out', `CLASSPATH=${PLACE} app_process /system/bin Reader ${option} 2>/dev/null`], { check: false });
  }

  async remove() {
    if (this.#isThere) await this.#adb(['shell', `rm -f ${PLACE}`], { check: false });
  }
}
