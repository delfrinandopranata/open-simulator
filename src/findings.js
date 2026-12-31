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

/**
 * Names that a tool made up, each with what stays of it. They are others after the next build, and some on the next page:
 * of Emotion and MUI, of styled-components with the class behind it, of JSS, Svelte and Astro, of CSS modules, and the ids of React.
 */
const MADE_UP = [
  [/\bcss-[a-z0-9]+/g, 'css-*'],
  [/\bsc-[A-Za-z0-9]+(-\d+)?( [A-Za-z]{5,7}(?=[ "]))?/g, 'sc-*'],
  [/\b(jss|mui-|svelte-|astro-)(?=[a-z]{0,9}\d)[a-z0-9]+/g, '$1*'],
  [/__(?=[A-Za-z_-]{0,5}[A-Z\d])[\w-]{5,6}(?=[ "])/g, '__*'],
  [/(?<=[ "]_[a-z][\w-]{0,60}_)[a-z0-9]{5}_\d+(?=[ "])/gi, '*'],
  [/[:«]r[a-z0-9]{0,20}[:»]|_r_[a-z0-9]{1,20}_(?!\w)/gi, '*'],
];
/** The line without the names in it that a tool made up, so that the same button is the same one everywhere. */
export const withoutMadeUp = (line) => MADE_UP.reduce((text, [name, kept]) => text.replace(name, kept), line);

/** A problem as the list of known ones holds it. A place can show another number of pixels or another port each time. */
const alike = (line) => withoutMadeUp(line.trim()).replace(/\d+/g, '#');
export const entryOf = (line) => line.replace(/ at -?\d+,-?\d+/, '').replace(/\s+/g, ' ').slice(0, MAX_LINE);
/** The end of a list that was cut. More of them than before are new problems, which the list does not show. */
const cutOf = (line) => /^(.*)\.\.\. and (\d+) more\b/.exec(line.trim());

/** What the list of known problems says about `entries`: its `file`, and the `lines` in it, if it is there. */
export function compareKnown({ file, lines } = {}, entries) {
  const known = (lines ?? []).map((line) => line.trim()).filter((line) => line && !line.startsWith('#'));
  const saved = new Set(known.map(alike));
  const now = new Set(entries.map(alike));
  const isKnown = (entry) => {
    const cut = cutOf(entry);
    if (!cut) return saved.has(alike(entry));
    return known.some((line) => cutOf(line)?.[1] === cut[1] && Number(cutOf(line)[2]) >= Number(cut[2]));
  };
  return {
    isKnown,
    gone: known.filter((line) => !now.has(alike(line))),
    /** What the result says about the list. */
    notes: ({ passed, found, gone }) =>
      [
        passed && `Known from ${file}: ${count(passed, 'problem')}`,
        gone.length && `Not there any more, so take out of ${file}: ${some(gone, 5)}`,
        file && !lines && found && `There is no ${file} yet. Save problems.txt from the report under that name to pass over these from now on`,
      ].filter(Boolean),
  };
}

const entriesOf = ({ line, places, isVague }) => {
  const entry = entryOf(line);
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
    const key = keyOf(withoutMadeUp(line.replace(/ at -?\d+,-?\d+/, '')));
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
    const known = compareKnown(this.#known, problems);
    const found = all.filter((problem) => !entriesOf(problem).every((entry) => known.isKnown(this.#privacy.clean(entry))));
    const summary = this.#privacy.clean(
      [...lines, ...known.notes({ passed: all.length - found.length, found: found.length, gone: isWhole ? known.gone : [] })].filter(Boolean).join('\n'),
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
