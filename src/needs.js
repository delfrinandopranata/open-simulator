/**
 * Which flows need another one to sign in first. A flow says so by its steps: one keeps a session with `saveSession`,
 * and the others start with it by `useSession`.
 */

/** The sessions that a flow brings, and those that it takes from another flow. One that it takes and keeps again is taken. */
export function sessionsOf({ steps }) {
  const first = new Map();
  for (const { action, name } of steps.flatMap((step) => [step, ...(step.steps ?? [])])) {
    if (['saveSession', 'useSession'].includes(action) && !first.has(name)) first.set(name, action);
  }
  const of = (action) => [...first].filter(([, each]) => each === action).map(([name]) => name);
  return { brings: of('saveSession'), takes: of('useSession') };
}

/** The runs, each `{flow}`, that this one needs before it, out of `all`. */
function needsOf(run, all) {
  const { takes } = sessionsOf(run.flow);
  return takes.length ? all.filter((other) => other.flow !== run.flow && sessionsOf(other.flow).brings.some((name) => takes.includes(name))) : [];
}

/** Those of `all` that the chosen runs need and that are not chosen themselves, as `[{run, by}]`. */
export function missingIn(chosen, all) {
  const inside = new Set(chosen);
  const missing = [];
  for (const by of inside) {
    for (const run of needsOf(by, all)) {
      if (inside.has(run)) continue;
      inside.add(run); // and what this one needs itself
      missing.push({ run, by });
    }
  }
  return missing;
}

/**
 * The runs in their order, but each after those that it needs. Returns `{runs, needs}`, where `needs[i]` holds the places
 * of those that have to end before run i begins. They are always smaller than i, so that no two wait for each other.
 */
export function inOrder(all) {
  const placed = new Map();
  const seen = new Set();
  const place = (run) => {
    if (seen.has(run)) return;
    seen.add(run);
    needsOf(run, all).forEach(place);
    placed.set(run, placed.size);
  };
  all.forEach(place);
  const runs = [...placed.keys()];
  return { runs, needs: runs.map((run, i) => needsOf(run, all).map((other) => placed.get(other)).filter((at) => at < i)) };
}
