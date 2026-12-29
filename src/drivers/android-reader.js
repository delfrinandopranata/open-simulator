/**
 * Reads the screen of an Android device. `uiautomator dump` leaves out the hints of fields, and Flutter gives its labels
 * as hints, so a reader of our own describes the screen in the same way, with them. Its source and how it is built are
 * in test/android/reader. Where it does not work, Android's own command does the reading.
 * The same file holds a helper for the clipboard.
 */
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const PLACE = '/data/local/tmp/open-simulator-reader.dex';
const FILE = '/sdcard/open-simulator.xml';
/** How often in a row Android's own may have to help out before it takes over for good. */
const TRIES = 3;

/** How long one answer may take. The reader itself gives a screen five seconds to come to rest. */
const ANSWER_TIME = 20_000;

/** A reader that stays on the device, and ends there by itself when nobody asks for a while. */
class Running {
  #child;
  #waiting = [];

  constructor(child) {
    this.#child = child;
    child.on('error', () => this.close());
    child.on('close', () => this.close());
    child.stdin.on('error', () => {});
    createInterface({ input: child.stdout }).on('line', (line) => this.#waiting.shift()?.(line));
    // A flow that ended must not wait for it.
    for (const part of [child, child.stdin, child.stdout]) part.unref?.();
  }

  /** One line for one line, or nothing when it ended or takes too long. */
  ask(line) {
    return new Promise((resolve) => {
      if (this.isClosed) return resolve('');
      // An answer that comes too late would be taken for the next one.
      const timer = setTimeout(() => this.close(), ANSWER_TIME);
      this.#waiting.push((answer) => (clearTimeout(timer), resolve(answer)));
      this.#child.stdin.write(`${line}\n`);
    });
  }

  close() {
    if (this.isClosed) return;
    this.isClosed = true;
    this.#child.stdin.end();
    this.#child.kill();
    for (const settle of this.#waiting.splice(0)) settle('');
  }
}

export class ScreenReader {
  #isThere = false;
  #failed = 0;
  #adb;
  #start;
  #running;
  #isInRoom;

  /** `adb` runs a command to its end. `start` starts one that goes on and returns its process. `isInRoom` says that it is a headset. */
  constructor(adb, start, { isInRoom = () => false } = {}) {
    this.#adb = adb;
    this.#isInRoom = isInRoom;
    this.#start = start;
  }

  /**
   * One look at the screen, as adb answers it. It holds no `<hierarchy` while the screen cannot be read. `age` is how
   * many milliseconds ago something was done to the device: what that does can show a moment later. The options are
   * `--compressed`, and `--focused`, which Android's own command does not have.
   */
  async read(option = '', age = 0) {
    const isOurs = this.#failed < TRIES;
    if (isOurs) {
      const answer = await this.#readOwn(option, age).catch((err) => ({ stdout: '', stderr: err.message }));
      if (answer.stdout.includes('</hierarchy>')) {
        this.#failed = 0;
        return answer;
      }
    }
    // Only one program at a time may read the screen.
    this.close();
    const answer = await this.#adb(['exec-out', `uiautomator dump ${option === '--focused' ? '' : option} ${FILE} >/dev/null 2>&1 && cat ${FILE}; rm -f ${FILE}`], { check: false });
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
    return (await this.#ask(`fill ${Buffer.from(text).toString('base64')}`)) === 'done';
  }

  /** Starting the reader takes about half a second, so one goes on between two looks. */
  async #ask(line) {
    await this.#bring();
    for (let isNew = false; !isNew; ) {
      isNew = !this.#running || this.#running.isClosed;
      if (isNew) this.#running = new Running(this.#start(['shell', `CLASSPATH=${PLACE} app_process /system/bin Reader --serve${this.#isInRoom() ? ' --room' : ''} 2>/dev/null`]));
      const answer = await this.#running.ask(line);
      if (answer) return answer;
      // One that was there may have ended just now.
      this.close();
    }
    return '';
  }

  async #readOwn(option, age) {
    return { stdout: await this.#ask(`look ${Math.round(age)}${option && ` ${option}`}`), stderr: '' };
  }

  close() {
    this.#running?.close();
  }

  async remove() {
    this.close();
    if (this.#isThere) await this.#adb(['shell', `rm -f ${PLACE}`], { check: false });
  }
}
