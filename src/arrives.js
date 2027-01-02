/** Where a page is, without the part after #, which leads to a place on it. */
const pageOf = (address) => address.split('#')[0];

/**
 * What people miss on the way to a new page, from how it was before and after a tap. Each as `{ kind }`:
 * the `title` stays, the page starts `down` where the old one was, screen readers say nothing (`unheard`), or the `address` stays.
 * Nothing at all if no new page came.
 */
export function judgeArrival(before, after) {
  const isMoved = pageOf(after.address) !== pageOf(before.address);
  const isNew = isMoved || (after.heading && before.heading && after.heading !== before.heading);
  if (!isNew) return undefined;
  const problems = [];
  if (!isMoved) problems.push({ kind: 'address' });
  if (after.title === before.title && after.heading !== before.heading) problems.push({ kind: 'title', title: after.title });
  if (!after.isSame) return problems;
  if (after.down > 50 && after.isAbove && !after.address.includes('#')) problems.push({ kind: 'down', by: after.down });
  if (!after.said.length && after.focus !== 'moved') problems.push({ kind: 'unheard', isLost: after.focus === 'lost' });
  return problems;
}
