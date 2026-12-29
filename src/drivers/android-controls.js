import { center } from '../elements.js';
import { coverOf } from './android.js';

/** A box of this part of the screen that holds other controls only catches taps beside them. */
const MOST_OF_SCREEN = 0.6;
const FIELD = /EditText$|AutoCompleteTextView$/;

const nameOf = (node) => node.attr('class').split('.').pop();
const isTapped = (node) => node.clickable || node.checkable;
const isInside = ({ x, y }, box) => x >= box.x && y >= box.y && x < box.x + box.width && y < box.y + box.height;

/** What `node` says itself, or else the words in it that belong to no control inside. */
function wordsOf(node) {
  if (node.text) return { label: node.text };
  const controls = node.inside.filter(isTapped);
  const words = node.inside.filter((n) => n.text && n.box?.width && !controls.some((control) => control === n || control.inside.includes(n)));
  return { label: words.map((n) => n.text).join(' '), first: words[0] };
}

/**
 * A screen of an app: `app`, whose it is; `texts`, the words that are no control; `controls`, what takes a tap, also
 * without a name; `scrolls`; `look`, which is the same as long as nothing moves or changes; and `calm`, the same without
 * the numbers in the words, because a clock or a counter never comes to rest.
 */
export function readControls(nodes) {
  const shown = nodes.filter((node) => node.box?.width > 0 && node.box.height > 0);
  const area = (node) => node.box.width * node.box.height;
  const whole = Math.max(0, ...shown.map(area));
  const controls = [];
  const spoken = new Set();
  for (const node of shown.filter(isTapped)) {
    const nested = node.inside.filter((n) => isTapped(n) && n.box?.width);
    if (nested.length && area(node) > whole * MOST_OF_SCREEN) continue;
    const { label, first } = wordsOf(node);
    for (const inner of [node, ...node.inside]) spoken.add(inner);
    // A heart or a switch in the middle of a row would take the tap that is meant for the row.
    const isTaken = nested.some((n) => isInside(center(node.box), n.box));
    controls.push({
      ...node.box,
      text: node.text,
      label,
      says: node.text || first?.text,
      kind: nameOf(node),
      id: node.attr('resource-id'),
      aim: center(isTaken && first ? first.box : node.box),
      isField: FIELD.test(node.attr('class')),
      isDisabled: node.disabled,
      isSwitch: node.checkable,
      coveredBy: coverOf(node, nodes),
    });
  }
  const texts = shown.filter((node) => node.text && !spoken.has(node)).map((node) => ({ text: node.text, id: node.attr('resource-id') }));
  const lookOf = (wordsIn) => shown.map((n) => [nameOf(n), wordsIn(n.text), n.checked, n.selected, n.disabled, ...Object.values(n.box)].join('|')).join('\n');
  return { app: nodes[0]?.attr('package'), texts, controls, scrolls: shown.some((node) => node.scrollable), canGoBack: true, look: lookOf((text) => text), calm: lookOf((text) => text.replace(/\d+/g, '#')) };
}
