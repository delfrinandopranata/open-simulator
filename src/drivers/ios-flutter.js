/**
 * What Flutter draws itself on an iPhone. Its calendar and clock are the same on both phones, so what an iPhone lists of
 * them is told the way that Android tells it.
 */
import { isWhen, pickerOn } from './android-dates.js';
import { plain } from '../elements.js';
import { sleep } from '../exec.js';
import { numbersIn } from './dates.js';

const CLASSES = { Button: 'widget.Button', TextField: 'widget.EditText', Slider: 'widget.SeekBar', RadioButton: 'widget.RadioButton', StaticText: 'view.View' };
const TAKES_TAPS = /^(Button|TextField|Slider|RadioButton)$/;

/** Flutter lists an element with parts as a group: first the element itself, without its parts, and then those. */
function wholeOf(node) {
  const [self, ...parts] = node.children ?? [];
  const isHolder = node.type === 'Group' && !node.AXLabel && self && !self.children?.length;
  return isHolder ? { ...self, children: parts } : node;
}

/** The elements of an iPhone as Android would list them: flat, from the outside in. */
export function androidNodes(tree) {
  const nodes = [];
  const [app] = [tree ?? []].flat();
  const { width, height } = app?.frame ?? {};
  const visit = (given, parent) => {
    const one = wholeOf(given);
    const { type = '', frame, children, AXLabel, AXValue, enabled } = one;
    const isTyped = type === 'TextField';
    const text = String((isTyped ? AXValue : AXLabel || AXValue) ?? '');
    const values = { class: `android.${CLASSES[type] ?? 'view.View'}`, text, hint: isTyped ? String(AXLabel ?? '') : '' };
    // The sheet that closes a question is words as large as the screen.
    const isSheet = type === 'StaticText' && frame && frame.width >= width && frame.height >= height;
    const node = { attr: (name) => values[name] ?? '', isSheet, parent, inside: [], text: text || values.hint, box: frame, clickable: TAKES_TAPS.test(type) || Boolean(isSheet), scrollable: type === 'ScrollArea', checked: String(AXValue) === '1', disabled: enabled === false };
    for (let outer = parent; outer; outer = outer.parent) outer.inside.push(node);
    nodes.push(node);
    for (const child of children ?? []) visit(child, node);
  };
  if (app) visit(app);
  // What comes after that sheet is the keyboard, which iOS lists as well, also where it lies below the screen.
  const sheet = nodes.findLastIndex((node) => node.isSheet);
  if (sheet > 0) nodes.splice(sheet + 1);
  // On a clock, two buttons that touch come after the hour and the minute: the halves of the day. iOS does not tell which one is chosen.
  const second = nodes.filter((node) => /EditText$|SeekBar$/.test(node.attr('class')))[1];
  const buttons = nodes.slice(second ? nodes.indexOf(second) : nodes.length).filter((node) => node.box && node.attr('class') === 'android.widget.Button');
  for (const [i, { box: a, text }] of buttons.slice(0, -1).entries()) {
    const { box: b, text: other } = buttons[i + 1];
    const touch = (a.x === b.x && a.width === b.width && a.y + a.height === b.y) || (a.y === b.y && a.height === b.height && Math.abs(a.x + a.width - b.x) < 0.1);
    if (touch && !numbersIn(text + other).length) for (const half of buttons.slice(i, i + 2)) Object.assign(half, { attr: (name) => (name === 'class' ? 'android.widget.RadioButton' : ''), checked: undefined });
  }
  return Object.assign(nodes, { screen: { width, height } });
}

/** Whether `text` is meant for a calendar or a clock of Flutter that is on screen. */
export const isForFlutter = (tree, text) => isWhen(text) && pickerOn(androidNodes(tree))?.kind === 'flutter';

const flat = (nodes) => [nodes ?? []].flat().flatMap((node) => [node, ...flat(node.children)]);
const middleOf = ({ x, width }) => x + width / 2;
/** On a slider in the look of iOS, the middle of the knob stays this far from the ends. A Material knob is narrower than the shortest of them. */
const CUPERTINO_END = 22;
const WIDEST_KNOB = 60;

/**
 * The sliders of Flutter. iOS lists only the knob, with a percentage in words, and an empty group as long as the track.
 * One in the look of iOS (`CupertinoSlider`) is listed with its whole track, and has to be dragged by its knob (`isDragged`).
 * Each comes with its `track`, how far along it is (`at`), and the way that the middle of the knob can go, from 0% to 100%.
 */
export function flutterSliders(tree) {
  const nodes = flat(tree).filter((node) => node.frame);
  return nodes.flatMap((node) => {
    if (node.type !== 'Slider' || node.covered || !/^\d+%$/.test(node.AXValue ?? '')) return [];
    const { frame } = node;
    if (frame.width > WIDEST_KNOB) return [{ node, track: frame, at: parseInt(node.AXValue, 10) / 100, start: frame.x + CUPERTINO_END, end: frame.x + frame.width - CUPERTINO_END, y: frame.y + frame.height / 2, isDragged: true }];
    const tracks = nodes.map(({ type, frame: f }) => (type === 'Group' ? f : {})).filter((f) => f.y === frame.y && f.height === frame.height && f.width > frame.width && f.x <= frame.x && f.x + f.width >= frame.x + frame.width);
    if (!tracks.length) return [];
    const track = tracks.reduce((a, b) => (b.width < a.width ? b : a));
    const at = parseInt(node.AXValue, 10) / 100;
    const [left, right] = [track.x + frame.width / 2, track.x + track.width - frame.width / 2];
    const isFrom = (start, end) => Math.abs(start + at * (end - start) - middleOf(frame));
    // Where people read from right to left, so does the slider.
    const [start, end] = isFrom(right, left) < isFrom(left, right) ? [right, left] : [left, right];
    return [{ node, track, at, start, end, y: frame.y + frame.height / 2 }];
  });
}

/** How far apart the rows of a wheel are at least where a tap can tell them apart. Most apps take Flutter's 32 points. */
const ROW = 32;
/** How many rows a wheel is turned one by one, and how often it may stay before it counts as at its end. */
const MOST_ROWS = 100;
const LOOKS_AT_END = 2;
/** The bars at the top and the bottom of the screen take fingers for themselves. */
const EDGE = 60;

/** The wheels that Flutter draws in the look of iOS, also those of its date picker. iOS lists each as a nameless slider with the words of the row in the middle. */
export const flutterWheels = (tree) =>
  flat(tree).filter(({ type, AXValue, AXLabel, AXUniqueId, covered, frame }) => type === 'Slider' && !AXLabel && !AXUniqueId && !covered && typeof AXValue === 'string' && AXValue && !/%$/.test(AXValue) && frame?.height >= 2 * ROW);

/**
 * Turn a wheel to the row with `text`. `phone` can `read` the words in the middle, `tap` a point, and `drag` from one
 * point to another. Which rows come is not listed, so they are looked at one by one, first downwards.
 */
export async function turnFlutterWheel(phone, { frame }, text) {
  const middle = { x: Math.round(middleOf(frame)), y: Math.round(frame.y + frame.height / 2) };
  const isIt = (words) => plain(words) === plain(text);
  const numberOf = (words) => (/^\s*\p{Nd}+\s*$/u.test(words) ? numbersIn(words)[0] : undefined);
  const wanted = numberOf(text);
  const turn = async (touch, before) => {
    await touch();
    const until = Date.now() + phone.patience;
    for (let last = before; ; ) {
      await sleep(phone.pause);
      const now = await phone.read();
      if (now === last && (now !== before || Date.now() >= until)) return now;
      last = now;
    }
  };
  let now = await phone.read();
  const first = now;
  let way = 1;
  let stays = 0;
  for (let rows = 0; !isIt(now); rows++) {
    const missing = wanted === undefined ? undefined : wanted - numberOf(now);
    if (rows === 0 && missing < 0) way = -1;
    const before = now;
    // Numbers tell how far it is. The wheel follows the finger, and what is left is done row by row.
    // It starts on the wheel, and may leave it.
    const start = Math.round(middle.y + (Math.sign(missing) * frame.height) / 3);
    const end = Math.min(phone.height - EDGE, Math.max(EDGE, start - missing * ROW));
    const isFar = Math.abs(missing) > 3 && stays === 0;
    now = await turn(() => (isFar ? phone.drag({ x: middle.x, y: start }, { x: middle.x, y: end }) : phone.tap({ x: middle.x, y: middle.y + (stays === 0 && missing ? Math.sign(missing) : way) * ROW })), before);
    if (now !== before) stays = 0;
    else if (++stays === LOOKS_AT_END) {
      if (way === -1 || wanted !== undefined) throw new Error(`the wheel has no "${text}". It ends with "${now}"`);
      way = -1;
      stays = 0;
    }
    if (rows === MOST_ROWS || (now !== before && way === 1 && wanted === undefined && now === first)) throw new Error(`the wheel shows no "${text}"`);
  }
}
