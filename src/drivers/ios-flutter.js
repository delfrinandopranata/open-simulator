/**
 * What Flutter draws itself on an iPhone. Its calendar and clock are the same on both phones, so what an iPhone lists of
 * them is told the way that Android tells it.
 */
import { isWhen, pickerOn } from './android-dates.js';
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

/**
 * The sliders of Flutter. iOS lists only the knob, with a percentage in words, and an empty group as long as the track.
 * Each comes with its `track`, how far along it is (`at`), and the way that the middle of the knob can go, from 0% to 100%.
 */
export function flutterSliders(tree) {
  const nodes = flat(tree).filter((node) => node.frame);
  return nodes.flatMap((node) => {
    if (node.type !== 'Slider' || node.covered || !/^\d+%$/.test(node.AXValue ?? '')) return [];
    const { frame } = node;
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
