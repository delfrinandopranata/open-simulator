const MAX_SHOWN = 30;
const MAX_LINE = 400;

export const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** Some of many, as a sentence names them. */
export const some = (all, most = 10) => `${all.slice(0, most).join(', ')}${all.length > most ? ` and ${all.length - most} more` : ''}`;

/** What `explore` found, each problem once, with the places where it shows. */
export class Findings {
  #problems = new Map();
  #privacy;
  #except;

  constructor({ privacy, except = [] }) {
    this.#privacy = privacy;
    this.#except = except;
  }

  /** Problems with the same `keyOf` their words are one. */
  add(text, where, keyOf = (line) => line) {
    const line = this.#privacy.clean(text);
    if (this.#except.some((part) => line.includes(part) || where.includes(part))) return;
    // The same button without a name stands in the header of every page.
    const key = keyOf(line.replace(/ at -?\d+,-?\d+/, ''));
    const places = this.#problems.get(key)?.places ?? new Set();
    places.add(where);
    if (!this.#problems.has(key)) this.#problems.set(key, { line, places });
  }

  /** The result of the step, or an error that lists the problems. */
  finish(lines, pictures) {
    const summary = this.#privacy.clean(lines.filter(Boolean).join('\n'));
    const found = [...this.#problems.values()];
    if (!found.length) return { text: summary, pictures };
    const shown = found.slice(0, MAX_SHOWN).map(({ line, places }, i) => {
      const [first, ...others] = places;
      return `${i + 1}. ${line.slice(0, MAX_LINE)}\n   at ${this.#privacy.clean(first)}${others.length ? `, and ${count(others.length, 'more place')}` : ''}`;
    });
    const more = found.length > MAX_SHOWN ? `\n... and ${found.length - MAX_SHOWN} more` : '';
    throw Object.assign(new Error(`found ${count(found.length, 'problem')}:\n${shown.join('\n')}${more}\n${summary}`), { pictures });
  }
}
