import { fromMaestro } from './maestro.js';
import { fromRecorder } from './recorder.js';

/** A file of another tool, Maestro's or a recording of Chrome's, as JSON of ours. Every other text stays as it is. `dir` is the folder of the file. */
export const fromOthers = (text, dir) => fromMaestro(fromRecorder(text), dir);
