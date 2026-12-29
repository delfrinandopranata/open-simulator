/** What a finger hits by the rules of WCAG 2.2 (2.5.8, level AA), in the units of the phone, which are as large on every one. */
const USUAL = 24;

const middleOf = ({ x, y, width, height }) => ({ x: x + width / 2, y: y + height / 2 });

/**
 * The controls of an app that are hard to hit. Less than 24 by 24 units is too small, unless a circle of that width
 * around the middle touches no other control. With `min`, everything has to be that large.
 *
 * Each of `controls` is `{box, name, isCut}`, where `name` is `{kind, text, tag}`. `unit` is how much of the numbers
 * in a box makes one unit. `isSame` says whether a finger that hits the second instead of the first does the same.
 */
export function hardToHit(controls, { min, unit = 1, isSame = () => false }) {
  // Half a unit is a matter of rounding.
  const isSmall = ({ box }, size) => Math.min(box.width, box.height) / unit < size - 0.5;
  /** What a finger hits when it just misses this one. */
  const neighbor = (one) => {
    const at = middleOf(one.box);
    return controls.find((other) => {
      if (other === one || isSame(one, other)) return false;
      const { x, y, width, height } = other.box;
      const middle = middleOf(other.box);
      if (isSmall(other, USUAL) && Math.hypot(middle.x - at.x, middle.y - at.y) / unit < USUAL - 0.5) return true;
      return Math.hypot(Math.max(x - at.x, at.x - x - width, 0), Math.max(y - at.y, at.y - y - height, 0)) / unit < USUAL / 2 - 0.5;
    });
  };
  return controls.flatMap((one) => {
    if (one.isCut || !isSmall(one, min ?? USUAL)) return [];
    const near = min === undefined ? neighbor(one) : undefined;
    if (min === undefined && !near) return [];
    return [{ ...one.name, width: Math.round(one.box.width / unit), height: Math.round(one.box.height / unit), at: middleOf(one.box), near: near?.name, parts: [one, near].filter(Boolean) }];
  });
}
