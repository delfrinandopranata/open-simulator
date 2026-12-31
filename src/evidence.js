import { basename } from 'node:path';
import { unzipSync } from 'fflate';
import { CloudError } from './errors.js';

const MAX_FILES = 600;
const MAX_FILE = 25 * 1024 * 1024;
const MAX_TOTAL = 200 * 1024 * 1024;
const REPORT_FILES = ['report.json', 'report.md', 'index.html'];
/** What `explore` calls the flows that repeat its problems, and `suggest` those that it writes. */
export const FLOW_FILE = /^(problem-\d{1,4}|suggested(-\d{1,3})?)\.yaml$/;
/** What `explore` found, one problem in each line, to save for its `known`. */
export const PROBLEMS_FILE = 'problems.txt';
const isPng = (data) => data.length > 8 && Buffer.from(data.subarray(0, 8)).equals(Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'));

const refuse = (why) => {
  throw new CloudError(`the cloud report cannot be trusted: ${why}`);
};

/** Unpack a report, refusing anything a report never holds. Returns `{name: bytes}`. */
export function openReport(zip) {
  let count = 0;
  let total = 0;
  const seen = new Set();
  let files;
  try {
    files = unzipSync(new Uint8Array(zip), {
      // Runs before a file is unpacked, so a small archive cannot fill the memory.
      filter: ({ name, originalSize }) => {
        if (name === './' || name === '.') return false;
        const plain = name.replace(/^\.\//, '');
        if (!plain || basename(plain) !== plain || /[\\:\0]/.test(plain) || plain.startsWith('.')) refuse(`it has the file path ${JSON.stringify(name)}`);
        if (seen.has(plain)) refuse(`it has ${plain} twice`);
        seen.add(plain);
        count += 1;
        total += originalSize;
        if (count > MAX_FILES || originalSize > MAX_FILE || total > MAX_TOTAL) refuse('it is too large');
        return REPORT_FILES.includes(plain) || plain.endsWith('.png');
      },
    });
  } catch (err) {
    if (err instanceof CloudError) throw err;
    refuse('it is not a complete zip file');
  }
  const clean = Object.fromEntries(Object.entries(files).map(([name, data]) => [name.replace(/^\.\//, ''), data]));
  for (const [name, data] of Object.entries(clean)) if (name.endsWith('.png') && !isPng(data)) refuse(`${name} is not a PNG image`);
  return clean;
}

const optionalText = (v) => v === undefined || typeof v === 'string';

/** Read report.json and check that it says one thing, about the run that was asked for. */
export function readReport(files, { target, steps, requestId, run }) {
  if (!files['report.json']) refuse('it has no report.json');
  let report;
  try {
    report = JSON.parse(Buffer.from(files['report.json']).toString('utf8'));
  } catch {
    refuse('report.json is not valid JSON');
  }
  if (!report || typeof report !== 'object' || typeof report.ok !== 'boolean' || !Array.isArray(report.steps)) refuse('report.json is incomplete');
  if (typeof report.device !== 'string' || !optionalText(report.finalElements) || !optionalText(report.captureError) || !optionalText(report.startError)) refuse('report.json is incomplete');
  if (report.target !== target) refuse(`it is for ${JSON.stringify(report.target)}, not ${target}`);
  if (report.request?.id !== undefined && report.request.id !== requestId) refuse('it belongs to another request');
  if (report.request?.run !== undefined && String(report.request.run) !== String(run.id)) refuse('it belongs to another run');
  for (const step of report.steps) {
    const valid = step && typeof step === 'object' && typeof step.action === 'string' && typeof step.ok === 'boolean';
    if (!valid || !optionalText(step.error) || !optionalText(step.output) || !optionalText(step.screenshot)) refuse('one of its steps is incomplete');
    if (step.pictures !== undefined && !(Array.isArray(step.pictures) && step.pictures.every((p) => typeof p?.name === 'string' && typeof p.screenshot === 'string'))) refuse('one of its steps is incomplete');
  }
  for (const flow of report.steps.flatMap((s) => (Array.isArray(s.flows) ? s.flows : s.flows === undefined ? [] : [undefined]))) {
    if (!FLOW_FILE.test(flow?.file) || typeof flow.flow !== 'string') refuse('one of its flows is incomplete');
  }
  for (const { problems } of report.steps) {
    if (problems !== undefined && !(Array.isArray(problems) && problems.every((line) => typeof line === 'string'))) refuse('its list of problems is incomplete');
  }
  for (const image of [...report.steps.flatMap((s) => [s.screenshot, ...(s.pictures ?? []).map((p) => p.screenshot)]), report.finalScreenshot, report.film]) {
    if (image !== undefined && !files[image]) refuse(`the image ${JSON.stringify(image)} is missing`);
  }
  if (report.startError !== undefined && (report.ok || report.steps.length)) refuse('it says that the simulator did not start, and also that it ran');
  if (report.steps.length > steps) refuse('it has more steps than the flow');
  if (report.ok && report.steps.some((s) => !s.ok)) refuse('it says passed, but a step failed');
  if (report.ok && report.steps.length !== steps) refuse(`it says passed, but only ${report.steps.length} of ${steps} steps ran`);
  return report;
}
