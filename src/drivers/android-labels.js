/**
 * The labels of fields that `uiautomator dump` leaves out: Flutter tells them as hints, and other apps the gray words of
 * a field that has something in it. `android-labels.dex` prints them; its source and how it is built are in
 * test/android/labels.
 */
import { fileURLToPath } from 'node:url';

const PLACE = '/data/local/tmp/open-simulator-labels.dex';
const FIELD = /<node\b[^>]*\sclass="[^"]*(?:EditText|AutoCompleteTextView)"/;
const NAMELESS = /<node\b(?=[^>]*\stext="")(?=[^>]*\scontent-desc="")(?=[^>]*\sclass="android\.(?:widget\.Button|view\.View)")[^>]*\/>/;
// An app of one of the other kinds has names of its own somewhere, or tells what draws it.
const OTHER = /\sresource-id="(?!android:id\/|")[^"]|\sclass="(?:androidx\.compose\.|android\.webkit\.)/;

/** Whether it is worth asking for the labels of a screen: for its fields, and in Flutter also for what else has no name. */
export const mayHaveLabels = (xml) => !/\shint="/.test(xml) && (FIELD.test(xml) || (NAMELESS.test(xml) && !OTHER.test(xml)));

const encode = (text) => text.replace(/[&<>"\n]/g, (sign) => `&#${sign.charCodeAt(0)};`);
const placeIn = (tag) => tag.match(/\sbounds="\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]"/)?.slice(1).map(Number);

/** The description of a screen with its labels in it, as `hint`. `labels` holds each with its place, `[left, top, right, bottom]`. */
export function withLabels(xml, labels) {
  const all = [...labels];
  let screen;
  return xml.replace(/<node\b[^>]*>/g, (tag) => {
    const place = placeIn(tag);
    screen ??= place;
    if (!place || !all.length) return tag;
    const [left, top, right, bottom] = place;
    // The description cuts off what lies beside the screen.
    const i = all.findIndex(({ at }) => Math.max(at[0], screen[0]) === left && Math.min(at[2], screen[2]) === right && Math.max(at[1], screen[1]) === top && Math.min(at[3], screen[3]) === bottom);
    if (i < 0) return tag;
    const [{ hint }] = all.splice(i, 1);
    return tag.replace(/^<node\b/, `<node hint="${encode(hint)}"`);
  });
}

/** How often a device may fail to tell the labels before nobody asks it any more. */
const TRIES = 3;

/** Asks a device for the labels. */
export class Labels {
  #ready = false;
  #failed = 0;
  #adb;
  #last = {};

  constructor(adb) {
    this.#adb = adb;
  }

  /** The description of a screen, with the labels that belong to it. */
  async addTo(xml) {
    if (this.#failed === TRIES || !mayHaveLabels(xml)) return xml;
    if (this.#last.xml === xml) return this.#last.full;
    let labels;
    try {
      if (!this.#ready) await this.#adb(['push', fileURLToPath(new URL('android-labels.dex', import.meta.url)), PLACE]);
      this.#ready = true;
      const { stdout } = await this.#adb(['shell', `CLASSPATH=${PLACE} app_process /system/bin Labels 2>/dev/null`], { check: false, timeout: 15_000 });
      labels = JSON.parse(stdout.trim().split('\n').at(-1));
    } catch {
      this.#failed += 1;
      return xml;
    }
    this.#failed = 0;
    // Without a window, there is nothing to tell this time.
    if (!labels) return xml;
    const full = withLabels(xml, labels);
    this.#last = { xml, full };
    return full;
  }

  async remove() {
    if (this.#ready) await this.#adb(['shell', `rm -f ${PLACE}`], { check: false });
  }
}
