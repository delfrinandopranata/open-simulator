import { isAlias, isMap, isSeq, LineCounter, parseDocument } from 'yaml';

/** Where a step is written, as `{file, line, from}`. `from` is the `run` step that took its file. A symbol, so that no field of a step can be mistaken for it. */
export const AT = Symbol('where a step is written');

/** The steps with their places in this file. */
function marked(steps, list, doc, place) {
  if (!Array.isArray(steps)) return steps;
  return steps.map((step, i) => {
    const node = list?.items?.[i];
    const real = isAlias(node) ? node.resolve(doc) : node;
    const at = { [AT]: place(node) };
    if (typeof step === 'string') return { [step]: null, ...at };
    if (!step || typeof step !== 'object') return step;
    const inner = isMap(real) ? real.getIn(['run', 'steps'], true) : undefined;
    return { ...step, ...(isSeq(inner) && { run: { ...step.run, steps: marked(step.run.steps, inner, doc, place) } }), ...at };
  });
}

/** What the text of a flow says, each step with its place. `isOurs` says that the text is what stands in the file, so that its lines count. */
export function withLines(text, file, isOurs) {
  const lines = new LineCounter();
  const doc = parseDocument(text, { lineCounter: lines });
  const raw = doc.toJS({ maxAliasCount: 20 });
  const place = (node) => ({ file, ...(isOurs && node?.range && { line: lines.linePos(node.range[0]).line }) });
  if (Array.isArray(raw)) return marked(raw, doc.contents, doc, place);
  if (Array.isArray(raw?.steps)) return { ...raw, steps: marked(raw.steps, doc.get('steps'), doc, place) };
  return marked([raw], { items: [doc.contents] }, doc, place);
}

/** The place of the `run` step noted on the steps that came from its file. */
export const cameFrom = (steps, from) =>
  steps.map((step) => {
    if (step.run?.steps && !step[AT]) return { run: { ...step.run, steps: cameFrom(step.run.steps, from) } };
    const outermost = (at) => ({ ...at, from: at.from ? outermost(at.from) : from });
    return { ...step, [AT]: outermost(step[AT]) };
  });

const one = ({ file, line }) => `${file}${line ? `:${line}` : ''}`;

/** A place in words, such as "shared/login.yaml:4, run by flows/pay.yaml:3". Editors and terminals open `file:line`. */
export const inFile = ({ from, ...at }) => `${one(at)}${from ? `, run by ${inFile(from)}` : ''}`;
