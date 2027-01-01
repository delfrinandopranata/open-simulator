/** The entries of a list by what `keyOf` says of each, in the order in which they come. Node 20 has no Map.groupBy. */
export function groupBy(list, keyOf) {
  const groups = new Map();
  for (const one of list) {
    const key = keyOf(one);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(one);
  }
  return groups;
}
