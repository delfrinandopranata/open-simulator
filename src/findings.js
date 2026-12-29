const MAX_SHOWN = 30;
const MAX_LINE = 400;

export const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** Some of many, as a sentence names them. */
export const some = (all, most = 10) => `${all.slice(0, most).join(', ')}${all.length > most ? ` and ${all.length - most} more` : ''}`;

/**
 * The steps that tap their way along `path`, and fill in what was filled in there, or undefined if a flow could not do it: a control has neither words nor an id
 * of its own, or a tap on it would send something that was held back.
 */
export function tapsAlong(path) {
  const steps = [];
  for (const { says, id, isBelow, isAmbiguous, sends, filled } of path) {
    if (filled) {
      if (filled.some((field) => field.isAmbiguous || !field.name)) return undefined;
      for (const { kind, name, value } of filled) steps.push(kind === 'tap' ? { tap: { text: name } } : kind === 'select' ? { select: { text: name, option: value } } : { type: { text: value, into: name } });
      continue;
    }
    if (isAmbiguous || sends || !(says || id)) return undefined;
    const target = says ? { text: says } : { id };
    if (isBelow) steps.push({ scrollTo: target });
    steps.push({ tap: target });
  }
  return steps;
}

/** Mark the controls that share their name with another one on the screen. A flow could take the wrong one. */
export function markAmbiguous(controls) {
  const nameOf = ({ says, id }) => says || id;
  const names = controls.map(nameOf);
  for (const control of controls) control.isAmbiguous = names.filter((name) => name === nameOf(control)).length > 1;
}

/** A problem as the list of known ones holds it. A place can show another number of pixels or another port each time. */
const alike = (line) => line.trim().replace(/\d+/g, '#');
const entriesOf = ({ line, places, isVague }) => {
  const entry = line.replace(/ at -?\d+,-?\d+/, '').replace(/\s+/g, ' ').slice(0, MAX_LINE);
  return isVague ? [...places].map((place) => `${entry}: ${place}`) : [entry];
};

/** What `explore` found, each problem once, with the places where it shows. */
export class Findings {
  #problems = new Map();
  #privacy;
  #except;
  #known;

  /** `known` is the list of problems to pass over: its `file`, and the `lines` in it, if it is there. */
  constructor({ privacy, except = [], known }) {
    this.#privacy = privacy;
    this.#except = except;
    this.#known = known;
  }

  /** Problems with the same `keyOf` their words are one. `steps` repeat the problem, where a flow can. With
   * `isVague`, the words alone do not tell one problem from another, so the list of known ones needs the place as well. */
  add(text, where, { steps, isVague, keyOf = (line) => line } = {}) {
    const line = this.#privacy.clean(text);
    if (this.#except.some((part) => line.includes(part) || where.includes(part))) return;
    // The same button without a name stands in the header of every page.
    const key = keyOf(line.replace(/ at -?\d+,-?\d+/, ''));
    const problem = this.#problems.get(key) ?? { line, places: new Set(), isVague };
    problem.places.add(where);
    // The place that is named first is the one to repeat.
    if (problem.places.size === 1) problem.steps ??= steps;
    this.#problems.set(key, problem);
  }

  /** The result of the step, or an error that lists the problems. */
  finish(lines, pictures, { isWhole = true } = {}) {
    const all = [...this.#problems.values()];
    const problems = all.flatMap((problem) => entriesOf(problem).map((entry) => this.#privacy.clean(entry)));
    const { file, lines: saved = [] } = this.#known ?? {};
    const known = saved.map((line) => line.trim()).filter((line) => line && !line.startsWith('#'));
    const isKnown = new Set(known.map(alike));
    const isStillThere = new Set(problems.map(alike));
    const found = all.filter((problem) => !entriesOf(problem).every((entry) => isKnown.has(alike(this.#privacy.clean(entry)))));
    const gone = isWhole ? known.filter((line) => !isStillThere.has(alike(line))) : [];
    const summary = this.#privacy.clean(
      [
        ...lines,
        all.length > found.length && `Known from ${file}: ${count(all.length - found.length, 'problem')}`,
        gone.length && `Not there any more, so take out of ${file}: ${some(gone, 5)}`,
        file && !this.#known.lines && found.length && `There is no ${file} yet. Save problems.txt from the report under that name to pass over these from now on`,
      ].filter(Boolean).join('\n'),
    );
    if (!found.length) return { text: summary, pictures };
    const shown = found.slice(0, MAX_SHOWN).map(({ line, places }, i) => {
      const [first, ...others] = places;
      return `${i + 1}. ${line.slice(0, MAX_LINE)}\n   at ${this.#privacy.clean(first)}${others.length ? `, and ${count(others.length, 'more place')}` : ''}`;
    });
    const more = found.length > MAX_SHOWN ? `\n... and ${found.length - MAX_SHOWN} more` : '';
    const isPlain = (steps) => !this.#privacy.screenHidden && JSON.stringify(this.#privacy.clean(steps)) === JSON.stringify(steps);
    const flows = found.slice(0, MAX_SHOWN).flatMap(({ steps }, i) => (steps && isPlain(steps) ? [{ number: i + 1, problem: shown[i], steps }] : []));
    throw Object.assign(new Error(`found ${count(found.length, 'problem')}:\n${shown.join('\n')}${more}\n${summary}`), { pictures, flows, problems });
  }
}
