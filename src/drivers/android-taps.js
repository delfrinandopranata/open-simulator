/** What a finger hits by the rules of WCAG 2.2 (2.5.8, level AA), in the units of Android, which are as large on every phone. */
const USUAL = 24;
const FIELD = /EditText$/;

const nearest = (node, fits) => {
  for (let at = node; at; at = at.parent) if (fits(at)) return at;
  return undefined;
};
const middleOf = ({ x, y, width, height }) => ({ x: x + width / 2, y: y + height / 2 });
/** Part of a row lies outside its list, and nobody knows how large it is. */
const isCut = (node) => {
  const list = nearest(node.parent, (at) => at.scrollable)?.box;
  const { x, y, width, height } = node.box;
  return Boolean(list) && (x <= list.x || y <= list.y || x + width >= list.x + list.width || y + height >= list.y + list.height);
};

const nameOf = (node) => {
  const id = node.attr('resource-id');
  return { kind: node.attr('class').split('.').pop() || 'control', text: node.text || node.inside.find((part) => part.text)?.text || '', tag: id ? `"${id}"` : 'without a name' };
};

/**
 * The buttons, switches and fields of an app that are hard to hit, from the nodes of the screen. Less than 24 by 24 dp
 * is too small, unless a circle of that width around the middle touches nothing else to tap. With `min`, everything
 * has to be that large. `isHidden` says whether a bar lies over a node.
 */
export function smallOnScreen(nodes, { min, density, isHidden = () => false }) {
  const dp = density / 160;
  const targets = nodes
    // A switch that is not clickable leaves the tap to its row.
    .filter((node) => (node.clickable || FIELD.test(node.attr('class'))) && !node.disabled && node.box?.width > 0 && node.box.height > 0)
    // Web pages have a check of their own, in a browser. Here some of their boxes are missing.
    .filter((node) => !nearest(node, (at) => at.attr('class') === 'android.webkit.WebView') && !isHidden(node))
    // Half a unit is a matter of rounding.
    .map((node) => ({ node, box: node.box, at: middleOf(node.box), isSmall: (size) => Math.min(node.box.width, node.box.height) / dp < size - 0.5 }));

  /** A box around another does the same for a switch or a field in it, but not for a button, such as the one that removes a row. */
  const isSame = (one, other) => {
    if (one.node.inside.includes(other.node)) return true;
    return other.node.inside.includes(one.node) && (one.node.checkable || FIELD.test(one.node.attr('class')) || (one.box.width === other.box.width && one.box.height === other.box.height));
  };
  /** What a finger hits when it just misses this one. */
  const neighbor = (one) =>
    targets.find((other) => {
      if (other === one || isSame(one, other)) return false;
      if (other.isSmall(USUAL) && Math.hypot(other.at.x - one.at.x, other.at.y - one.at.y) / dp < USUAL - 0.5) return true;
      const { x, y, width, height } = other.box;
      return Math.hypot(Math.max(x - one.at.x, one.at.x - x - width, 0), Math.max(y - one.at.y, one.at.y - y - height, 0)) / dp < USUAL / 2 - 0.5;
    });

  return targets.flatMap((one) => {
    if (!one.isSmall(min ?? USUAL) || isCut(one.node)) return [];
    const near = min === undefined ? neighbor(one) : undefined;
    if (min === undefined && !near) return [];
    return [{ ...nameOf(one.node), width: Math.round(one.box.width / dp), height: Math.round(one.box.height / dp), at: one.at, near: near && nameOf(near.node) }];
  });
}
