import { Document, isMap, isScalar, visit } from 'yaml';
import { fromCodegen } from './codegen.js';
import { fromMaestro } from './maestro.js';
import { fromRecorder } from './recorder.js';

/** A file of another tool, Maestro's, a recording of Chrome's or a test of Playwright's recorder, as JSON of ours. Every other text stays as it is. `dir` is the folder of the file. */
export const fromOthers = (text, dir) => fromMaestro(fromRecorder(fromCodegen(text)), dir);

/** A flow in JSON as YAML the way people write it: one step on each line, and `tap: Next` for `tap: { text: Next }`. */
export function toYaml(json) {
  const doc = new Document(JSON.parse(json));
  visit(doc.get('steps'), {
    Pair(_, pair) {
      if (pair.key.value === 'run' || !isMap(pair.value)) return undefined;
      const [only, another] = pair.value.items;
      if (!another && only?.key.value === 'text' && isScalar(only.value)) pair.value = only.value;
      else pair.value.flow = true;
      return visit.SKIP;
    },
  });
  return doc.toString({ lineWidth: 0, flowCollectionPadding: true });
}
