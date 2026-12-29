import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { UsageError } from './errors.js';
import { blank, filmOf, fit, framesOf, paste } from './film.js';
import { cell, summarize, writeProofPage } from './report.js';
import { VERSION } from './version.js';

/** Steps to show ahead of the one that failed, and after it. */
const LEAD = 9;
const AFTER = 5;
const GAP = 16;
const EDGE = 6;
const RED = [198, 40, 40];
const GREEN = [46, 125, 50];

async function reportIn(dir, which) {
  let report;
  try {
    report = JSON.parse(await readFile(join(dir, 'report.json'), 'utf8'));
  } catch {
    throw new UsageError(`${dir} holds no report. Pass the folder of the run ${which} the repair, with its report.json. With several flows, each has a folder of its own`);
  }
  if (typeof report?.ok !== 'boolean' || !Array.isArray(report.steps) || typeof report.target !== 'string') throw new UsageError(`${join(dir, 'report.json')} is not a report of open-simulator`);
  return report;
}

/** The pictures of a run: its film, or else the screen at the end. */
async function picturesOf(dir, report) {
  const file = [report.film, report.finalScreenshot].find((name) => typeof name === 'string' && basename(name) === name);
  if (!file) return undefined;
  try {
    return { frames: framesOf(await readFile(join(dir, file)), join(dir, file)), film: file === report.film };
  } catch (err) {
    throw new UsageError(`the pictures in ${dir} cannot be read: ${err.message}`);
  }
}

/** Why two runs prove nothing, or nothing if they do: the same steps failed before and pass now. */
function whyNoProof(before, after) {
  if (before.startError) return 'the simulator did not start in the run before the repair, so nothing was tested there';
  if (before.ok) return 'the run before the repair passed, so it does not show the fault';
  if (before.state !== 'failed') return 'the run before the repair did not finish';
  if (after.startError) return 'the simulator did not start in the run after the repair';
  if (!after.ok) return `the run after the repair ${after.state === 'failed' ? 'failed as well' : 'did not finish'}`;
  if (![before.flowSteps, after.flowSteps].every(Array.isArray)) return 'a report is from an earlier version, which did not save the whole flow. Run the flow again';
  if (before.target !== after.target || before.device !== after.device) return `the runs were on different devices: ${before.device} (${before.target}) and ${after.device} (${after.target})`;
  const [old, now] = [before.flowSteps, after.flowSteps];
  for (let i = 0; i < Math.max(old.length, now.length); i++) {
    if (old[i] !== now[i]) return `the flow was changed between the runs. Step ${i + 1} was ${old[i] ?? 'not there'} and is ${now[i] ?? 'gone'}`;
  }
  return undefined;
}

/** Both runs side by side, step by step: red on the left, green on the right. */
function sideBySide(before, after, failedStep) {
  const both = before.film && after.film;
  const [left, right] = both ? [before.frames, after.frames] : [[before.frames.at(-1)], [after.frames.at(-1)]];
  const failed = Math.min(failedStep, left.length) - 1;
  const from = both ? Math.max(0, failed - LEAD) : 0;
  const to = both ? Math.min(right.length - 1, failed + AFTER) : 0;
  // The size of the first pictures counts, scaled down as a film is.
  const small = filmOf();
  small.add(left[0]);
  const { width, height } = framesOf(small.png(), 'the film')[0];
  const film = filmOf();
  for (let i = from; i <= Math.max(from, to); i++) {
    const half = { width: width + 2 * EDGE, height: height + 2 * EDGE };
    const sheet = blank(half.width * 2 + GAP, half.height, [255, 255, 255]);
    for (const [pictures, color, x] of [[left, RED, 0], [right, GREEN, half.width + GAP]]) {
      paste(sheet, blank(half.width, half.height, color), x, 0);
      paste(sheet, fit(pictures[Math.min(i, pictures.length - 1)], width, height), x + EDGE, EDGE);
    }
    film.add(sheet);
  }
  return film.png();
}

/**
 * Compare the reports of one flow before and after a repair, and write what a pull request can show:
 * proof.png with both runs side by side, proof.md with the words, and a page.
 */
export async function prove(beforeDir, afterDir, outDir) {
  const before = await reportIn(beforeDir, 'before');
  const after = await reportIn(afterDir, 'after');
  const reason = whyNoProof(before, after);
  const failed = before.steps.findLast((s) => !s.ok && !s.retried);
  const failedStep = before.failedFlowStep ?? before.steps.length;
  const [old, now] = [await picturesOf(beforeDir, before), await picturesOf(afterDir, after)];
  const proof = {
    ok: !reason,
    version: VERSION,
    ...(reason && { reason }),
    target: after.target,
    device: after.device,
    ...(failed && { failedStep, step: summarize(failed), error: failed.error }),
    passedSteps: after.ok ? (after.flowSteps?.length ?? after.steps.length) : (after.failedFlowStep ?? 1) - 1,
    planned: after.flowSteps?.length ?? after.planned,
    ...(old && now ? { picture: 'proof.png', film: old.film && now.film } : {}),
  };
  await mkdir(outDir, { recursive: true });
  if (proof.picture) await writeFile(join(outDir, proof.picture), sideBySide(old, now, failedStep));
  await writeFile(join(outDir, 'proof.md'), proofText(proof));
  await writeProofPage(outDir, proof);
  return proof;
}

function proofText(proof) {
  return [
    `### ${proof.ok ? '✅ Repaired' : '❌ Not proven'} on ${cell(proof.device)}`,
    '',
    ...(proof.reason ? [`Why not: ${cell(proof.reason)}`, ''] : []),
    '| | Before | After |',
    '|---|---|---|',
    `| Result | ${proof.step ? `❌ step ${proof.failedStep} failed` : 'no step failed'} | ${proof.passedSteps} of ${proof.planned} steps passed |`,
    ...(proof.step ? [`| Step ${proof.failedStep} | ${cell(proof.step)}: ${cell(proof.error)} | ${proof.ok ? '✅ passed' : ''} |`] : []),
    '',
    ...(proof.picture ? [`![The same steps before the repair on the left, and after it on the right](${proof.picture})`, ''] : []),
  ].join('\n');
}
