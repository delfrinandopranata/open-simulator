/**
 * Sliders in Android apps. Android gives each one's place, but not where along it the knob stands. So a finger goes
 * where the wanted value lies, which takes knowing how far from its edges a slider keeps its track.
 */
const holds = (box, { x, y }) => x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;

/** From the edge of a slider to where its track begins, in dp, measured on Android 15. */
const INSETS = { android: 16, material: 22, compose: 12, web: 8, flutter: 24 };
const isSlider = (node) => /SeekBar$/.test(node.attr('class'));
const within = (node, name) => {
  for (let at = node.parent; at; at = at.parent) if (name.test(at.attr('class'))) return true;
  return false;
};
const isKnob = (node) => {
  for (let at = node.parent; at; at = at.parent) if (isSlider(at)) return true;
  return false;
};
/** Flutter calls only the knob a slider. The nameless view around it is as wide as the slider. */
const flutterSlider = (node) => {
  const around = node.parent;
  const isLine = around?.box && node.box && around.box.y === node.box.y && around.box.height === node.box.height && around.box.width > node.box.width;
  return isLine && node.box.width === node.box.height && around.attr('class') === 'android.view.View' && !within(node, /ComposeView$|\.WebView$/) ? around : undefined;
};
/** The place of a whole slider. */
export const placeOf = (slider) => (flutterSlider(slider) ?? slider).box;
/** Material's sliders hold their knobs. */
const knobsOf = (slider) => (flutterSlider(slider) ?? slider).inside.filter((node) => isSlider(node) && node.box);
const kindOf = (slider) => (flutterSlider(slider) ? 'flutter' : knobsOf(slider).length ? 'material' : within(slider, /\.WebView$/) ? 'web' : within(slider, /ComposeView$/) ? 'compose' : 'android');

/** A web page has a direction of its own, whatever the language of the phone. */
const goesLeft = (slider, isMirrored) => isMirrored && kindOf(slider) !== 'web';

/** Whether a node is a whole slider, and not only the knob of one. */
export const isWholeSlider = (node) => isSlider(node) && !isKnob(node);

/** The slider at a point. */
export const sliderAt = (nodes, point) => nodes.findLast((node) => node.box && isWholeSlider(node) && holds(placeOf(node), point));

/** How far along a slider a text like "80%" means, from 0 to 1. */
export function shareIn(text) {
  const percent = Number(text.match(/^\s*(\d+(?:\.\d+)?)\s*%\s*$/)?.[1] ?? NaN);
  if (!(percent <= 100)) throw new Error('a slider on Android takes how far along it is, from 0% to 100%');
  return percent / 100;
}

function trackOf(slider, density) {
  const { x, y, width, height } = placeOf(slider);
  const inset = (INSETS[kindOf(slider)] * density) / 160;
  const length = width - 2 * inset;
  // In Compose, each knob of a slider with two of them is all that Android tells of it.
  if (knobsOf(slider).length > 1 || length < height / 2) throw new Error('only a slider that lies on its side and has one knob can be set. Move this one with a swipe or a drag');
  return { start: x + inset, length, y: Math.round(y + height / 2) };
}

/** Where a tap has to go for a share of the way. At the ends it goes a little past the track, where every slider still takes it. */
export function pointOf(slider, share, { density, isMirrored = false }) {
  const { start, length, y } = trackOf(slider, density);
  const along = goesLeft(slider, isMirrored) ? 1 - share : share;
  const past = along === 0 ? -1 : along === 1 ? 1 : 0;
  return { x: Math.round(start + length * along + (past * density) / 160), y };
}

/** How far along the knob is, where Android tells it. */
export function shareOf(slider, { density, isMirrored = false }) {
  const [knob] = knobsOf(slider);
  if (!knob) return undefined;
  const { start, length } = trackOf(slider, density);
  const share = (knob.box.x + knob.box.width / 2 - start) / length;
  return goesLeft(slider, isMirrored) ? 1 - share : share;
}

/** What a slider looks like, cut out of the raw picture that `screencap` prints. */
export function pictureOf(slider, raw) {
  const { x, y, width, height } = placeOf(slider);
  const [across, down] = [raw.readUInt32LE(0), raw.readUInt32LE(4)];
  const start = raw.length - across * down * 4; // the header is longer on newer versions
  const rows = Array.from({ length: Math.min(height, down - y) }, (_, i) => start + ((y + i) * across + x) * 4);
  return Buffer.concat(rows.map((from) => raw.subarray(from, from + Math.min(width, across - x) * 4)));
}

const RIGHT_TO_LEFT = /^(ar|ckb|dv|fa|he|iw|ps|sd|ug|ur|yi)\b/;
export const isRightToLeft = (locale) => RIGHT_TO_LEFT.test(locale);

const SUPPORTS_RTL = 0x010103af;
const [RESOURCE_MAP, START_TAG, BOOLEAN] = [0x0180, 0x0102, 0x12];
/** Whether an app has `android:supportsRtl` on, from its compiled AndroidManifest.xml. Without it, Android never mirrors the app. */
export function supportsRtl(manifest) {
  let name = -1;
  for (let at = 8, size; at + 8 <= manifest.length; at += size) {
    const type = manifest.readUInt16LE(at);
    size = manifest.readUInt32LE(at + 4);
    if (size < 8 || at + size > manifest.length) return false;
    if (type === RESOURCE_MAP) for (let i = 0; i < (size - 8) / 4; i++) if (manifest.readUInt32LE(at + 8 + i * 4) === SUPPORTS_RTL) name = i;
    if (type !== START_TAG || name < 0) continue;
    const first = at + 16 + manifest.readUInt16LE(at + 24);
    for (let i = 0; i < manifest.readUInt16LE(at + 28); i++) {
      const attribute = first + i * manifest.readUInt16LE(at + 26);
      if (manifest.readUInt32LE(attribute + 4) === name && manifest.readUInt8(attribute + 15) === BOOLEAN) return manifest.readUInt32LE(attribute + 16) !== 0;
    }
  }
  return false;
}
