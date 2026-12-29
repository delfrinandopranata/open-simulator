import { center } from '../elements.js';
import { isField, statesOf, textOf } from './ios.js';

const CONTROL = /^(Button|Link|CheckBox|Switch|RadioButton|PopUpButton|MenuButton|MenuItem)$/;
const SWITCH = /^(CheckBox|Switch|RadioButton)$/;
/** The keyboard belongs to iOS. Once it is closed, it stays in the list below the screen. */
const KEYBOARD = /^(UIKeyboard|SystemInputAssistantView)/;
/** What of the screen is not for the app: taps there get lost. */
const HOME_BAR = 34;
/** Around a question of iOS there is nothing else, while its home screen is full of icons. */
const MOST_ANSWERS = 5;

const all = (node) => [node, ...(node.children ?? []).flatMap(all)];

/** What `readScreen` tells of an iPhone, from the tree of `axe`. `app` is the name on the home screen, and empty where iOS itself is in front. */
export function readIosControls(tree) {
  const [root] = [tree].flat();
  const screen = root?.frame ?? { width: 0, height: 0 };
  const controls = [];
  const texts = [];
  const lines = [];
  let end = 0;
  const visit = (node) => {
    if (KEYBOARD.test(node.AXUniqueId ?? '')) return;
    const { x, y, width, height } = node.frame ?? {};
    if (!(width > 0 && height > 0)) return (node.children ?? []).forEach(visit);
    const text = node === root ? '' : textOf(node);
    if (node !== root) {
      lines.push([node.type, text, node.AXValue ?? '', ...statesOf(node), x, y, width, height]);
      if (text) end = Math.max(end, y + height);
    }
    const isKnown = CONTROL.test(node.type ?? '');
    if (isKnown || isField(node)) {
      // A named switch holds the part that a person taps.
      const knob = SWITCH.test(node.type) && node.children?.find((n) => n.type === node.type && n.frame?.width > 0);
      const words = text ? [text] : (node.children ?? []).flatMap(all).map(textOf).filter(Boolean);
      const label = words.join(' ');
      controls.push({
        x, y, width, height, text, label,
        says: words[0],
        kind: node.type,
        role: node.type,
        id: String(node.AXUniqueId || ''),
        aim: center(knob ? knob.frame : node.frame),
        isField: isField(node),
        isDisabled: node.enabled === false,
        isSwitch: SWITCH.test(node.type),
        ...(node.covered && { coveredBy: 'something that another app shows here' }),
      });
      return;
    }
    if (text) texts.push({ text, id: String(node.AXUniqueId || '') });
    (node.children ?? []).forEach(visit);
  };
  if (root) visit(root);
  const lookOf = (wordsIn) => lines.map(([type, text, ...others]) => [type, wordsIn(text), ...others].join('|')).join('\n');
  const app = String(root?.AXLabel ?? '').trim();
  return {
    app,
    isQuestion: !app && controls.length > 0 && controls.length <= MOST_ANSWERS,
    texts,
    controls,
    // Only what lies close to the edge can go on below it. Some lists hold no rows that do not show.
    scrolls: end > screen.height - 2 * HOME_BAR,
    canGoBack: controls.some(({ id }) => id === 'BackButton'),
    look: lookOf((text) => text),
    calm: lookOf((text) => text.replace(/\d+/g, '#')),
  };
}
