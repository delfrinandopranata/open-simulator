import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PROBLEMS_FILE } from './evidence.js';
import { inFile } from './lines.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** A step in one line, as it was written. */
export const summarize = ({ action, ok, error, output, notes, screenshot, pictures, flows, problems, ms, retried, person, ...params }) =>
  `${person ? `${person}: ` : ''}${action} ${Object.keys(params).length ? JSON.stringify(params) : ''}`.trim();

const seconds = (ms) => `${((ms ?? 0) / 1000).toFixed(1)}s`;

const PARTS = {
  queueMs: 'waiting for a machine',
  axeMs: 'checking AXe',
  failedStartMs: 'a first start that hung',
  bootMs: 'starting the phone',
  homeScreenMs: 'opening the home screen',
  keepMs: 'keeping the iPhone for the next run',
  stepsMs: 'your steps',
  captureMs: 'saving the final screen',
};

/** Where the time went, in the order it was spent, such as "starting the phone 215.0s, your steps 40.2s". */
export function timeSpent({ timings = {} }) {
  return Object.entries(PARTS)
    .filter(([name]) => timings[name] >= 100)
    .map(([name, label]) => `${label} ${seconds(timings[name])}`)
    .join(', ');
}

/** What to try next, from the step that failed. */
export function nextAction(report) {
  if (report.startError) {
    return /timed out|in time/.test(report.startError)
      ? 'The machine was too slow this time. Run the flow again; none of its steps ran.'
      : 'Fix what the message names, then run the flow again; none of its steps ran.';
  }
  if (report.ok) {
    return report.captureErrors ? 'The flow passed, but the final screen could not be saved completely. Run it again if you need it.' : null;
  }
  if (report.state === 'cancelled') return 'The run was cancelled. Start it again when you are ready.';
  const step = report.steps.at(-1);
  const error = step?.error ?? '';
  if (step?.action === 'explore') return `Each problem says which page to open and what to tap to see it. Fix them, or pass over some with except, then explore again.${step.flows?.length ? ` ${step.flows[0].file} repeats the ${step.flows[0].file === 'problem-1.yaml' ? 'first' : 'problem with that number'}.` : ''}`;
  if (step?.action === 'suggest') return `Repair what does not work, then run ${step.flows?.[0]?.file ?? 'the flow'}, which tries all of it again.`;
  if (step?.action === 'check') return 'Fix them, or leave a check out with without, and pass over single lines with except. Each step in brackets also works alone and then shows everything it found.';
  if (/^\S+ crashed/.test(error)) return 'Fix the error that the app crashed with. The first line that names your own code shows where it happened.';
  if (/put a scrollTo step first/.test(error)) return 'Add a scrollTo step with the same text before this one.';
  if (/not on screen/.test(error)) return 'Compare the text with "On screen at the end". Fix the text or id, or raise the timeout of this step if the app is slow.';
  if (/^no such file: /.test(error)) return 'Fix the path, which starts at the folder where you run the command, and build the page first if it is a build result.';
  if (/of the (screen|page|part) differs from|pixels and the (page|part) /.test(error)) return 'Look at "What changed" below this step. Repair the app, leave a part that always changes out with except, or run the flow with --update-pictures if the change is meant.';
  if (/^the address does not hold/.test(error)) return 'Compare the two addresses. The last screenshot shows the page that opened instead.';
  if (/not found after/.test(error)) return 'Compare the text with "On screen at the end", or set direction to down to look above.';
  if (/matches \d+ elements/.test(error)) return 'Add an id to this step, or near with a text beside or above the element, or tap by x and y, so that only one element fits.';
  if (/outside the screen/.test(error)) return 'Tap by text or id, or take x and y from "On screen at the end".';
  if (/is disabled/.test(error)) return 'Do first what the app needs to enable this control, such as filling in a field, or raise the timeout of this step.';
  if (/covered by/.test(error)) return 'Close what covers the element first, or add a waitFor step before this one. From under a bar at the edge of the screen, a scrollTo step brings it out.';
  if (/still on screen/.test(error)) return 'Raise the timeout of this step if the element takes longer to disappear.';
  if (/not installed/.test(error)) return 'Check the app name, and install the app first with an install step or --app.';
  if (/secret "[^"]*" is missing/.test(error)) return 'Set the environment variable that the message names, then run the flow again.';
  return 'Look at the final screen and the message of the failed step, then run the flow again.';
}

const failedAt = ({ step, action, error }) => `${step ? `step ${step}, ${action}: ` : ''}${error}`;

/** Text in a table. GitHub hides what looks like a tag, such as a page text with `<b>` in it. */
export const cell = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/[\\|]/g, '\\$&').replace(/\s+/g, ' ');

export function toMarkdown(report) {
  const next = nextAction(report);
  const spent = timeSpent(report);
  return [
    `### open-simulator: ${report.ok ? '✅ passed' : report.state === 'cancelled' ? '❌ cancelled' : '❌ failed'} on ${report.target} (${report.device})`,
    '',
    ...(report.earlierTries?.length ? [`🔁 This was try ${report.earlierTries.length + 1}. Before it failed: ${report.earlierTries.map((t) => cell(failedAt(t))).join('; ')}`, ''] : []),
    '| | Step | Time | Detail |',
    '|---|---|---|---|',
    ...report.steps.map(
      (s) => `| ${s.ok ? '✅' : s.retried ? '🔁' : '❌'} | ${cell(summarize(s))} | ${seconds(s.ms)} | ${cell([s.error ?? s.screenshot, ...(s.notes ?? [])].filter(Boolean).join('; '))} |`,
    ),
    '',
    ...(report.startError ? [`The simulator did not start: ${cell(report.startError)}`, ''] : []),
    ...(report.failedAt ? [`**Where:** ${cell(inFile(report.failedAt))}`, ''] : []),
    ...(next ? [`**Next:** ${cell(next)}`, ''] : []),
    ...(spent ? [`**Time:** ${cell(spent)}`, ''] : []),
    ...(report.captureError ? [`Final screen: ${cell(report.captureError)}`, ''] : []),
  ].join('\n');
}

/** The top of a page, up to its heading. */
const pageStart = (title) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title><style>
:root{color-scheme:light dark}
body{font:16px/1.5 system-ui,sans-serif;max-width:760px;margin:0 auto;padding:1rem}
h1{font-size:1.5rem}h2{font-size:1.2rem;margin-top:2rem}
code,pre{font-size:.875rem;overflow-wrap:anywhere}pre{white-space:pre-wrap;margin:.5rem 0}
img{display:block;max-width:min(100%,300px);height:auto;margin:.5rem 0;border:1px solid #8888;border-radius:12px}
ol{padding-left:1.75rem}li{margin:.75rem 0}
.pages{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:1rem;list-style:none;padding:0}.pages a{overflow-wrap:anywhere}.pages img{max-height:300px;max-width:100%}.screens img{max-height:none}.list{list-style:none;padding:0}
.box{border-left:4px solid #c62828;padding:.25rem .75rem;margin:1rem 0}.ok strong{color:#2e7d32}.bad strong{color:#c62828}
@media (prefers-color-scheme:dark){.ok strong{color:#81c784}.bad strong{color:#ef9a9a}}
</style></head><body><main>
`;

const pictureList = (pictures) =>
  pictures?.length ? `<ul class="pages">${pictures.map(({ name, screenshot }) => `<li><a href="${esc(screenshot)}"><img loading="lazy" src="${esc(screenshot)}" alt="">${esc(name)}</a></li>`).join('')}</ul>` : '';

const flowList = (flows) =>
  flows?.length ? `<p>${flows[0].file.startsWith('suggested') ? 'As a test' : 'Flows that repeat a problem'}: ${flows.map(({ file }) => `<a href="${esc(file)}">${esc(file)}</a>`).join(', ')}</p>` : '';

/** The flows that `explore` made of its problems and `suggest` of what it tried, each in a file, and the list of the problems. */
export async function saveFlows(dir, report) {
  for (const { file, flow } of report.steps.flatMap((s) => s.flows ?? [])) await writeFile(join(dir, file), flow);
  const problems = report.steps.flatMap((s) => s.problems ?? []);
  if (problems.length) await writeFile(join(dir, PROBLEMS_FILE), `${[...new Set(problems)].join('\n')}\n`);
}

function toHtml(report) {
  const failed = report.steps.findIndex((s) => !s.ok && !s.retried);
  const next = nextAction(report);
  const spent = timeSpent(report);
  const status = report.ok ? 'Passed' : report.state === 'cancelled' ? 'Cancelled' : 'Failed';
  const rows = report.steps
    .map(
      (s, i) => `<li id="step-${i + 1}" class="${s.ok ? 'ok' : 'bad'}"><strong>${s.ok ? 'Passed' : s.retried ? 'Tried again' : 'Failed'}</strong> <code>${esc(summarize(s))}</code> <small>${seconds(s.ms)}</small>
${s.error ? `<pre>${esc(s.error)}</pre>` : ''}${(s.notes ?? []).map((n) => `<p>Note: ${esc(n)}</p>`).join('')}${s.screenshot ? `<a href="${esc(s.screenshot)}"><img src="${esc(s.screenshot)}" alt="Screen at step ${i + 1}${s.name ? `, ${esc(s.name)}` : ''}"></a>` : ''}${['explore', 'suggest'].includes(s.action) && s.output ? `<pre>${esc(s.output)}</pre>` : ''}${flowList(s.flows)}${pictureList(s.pictures)}</li>`,
    )
    .join('\n');
  const skipped = (report.planned ?? report.steps.length) - report.steps.length;
  return `${pageStart(`${status}: open-simulator report`)}<h1>${status} on ${esc(report.target)}</h1>
<p>${esc(report.device)}. ${report.steps.length} of ${report.planned ?? report.steps.length} steps ran in ${seconds(report.ms)}.</p>
${report.earlierTries?.length ? `<p>This was try ${report.earlierTries.length + 1}. The tries before it failed:</p>
<ul>${report.earlierTries.map((t, i) => `<li><a href="${esc(t.folder)}/index.html">Try ${i + 1}</a>: ${esc(failedAt(t))}</li>`).join('')}</ul>` : ''}
${failed >= 0 ? `<section class="box" aria-labelledby="failed"><h2 id="failed">What failed</h2><p><a href="#step-${failed + 1}">Step ${failed + 1}</a>: <code>${esc(summarize(report.steps[failed]))}</code></p><pre>${esc(report.steps[failed].error)}</pre>${report.failedAt ? `<p>Written in ${esc(inFile(report.failedAt))}</p>` : ''}</section>` : ''}
${report.startError ? `<section class="box" aria-labelledby="start"><h2 id="start">The simulator did not start</h2><pre>${esc(report.startError)}</pre></section>` : ''}
${next ? `<p><strong>Next:</strong> ${esc(next)}</p>` : ''}
${spent ? `<p><strong>Time:</strong> ${esc(spent)}</p>` : ''}
<h2>Steps</h2>
<ol>${rows}</ol>
${skipped > 0 ? `<p>${skipped} later ${skipped === 1 ? 'step was' : 'steps were'} not run.</p>` : ''}
${report.film ? `<h2>Film</h2>
<p>The screen after each step, one second for each.</p>
<a href="${esc(report.film)}"><img src="${esc(report.film)}" alt="Film of the screen after each step"></a>` : ''}
${report.filmError ? `<p>${esc(report.filmError)}</p>` : ''}
<h2>Final screen</h2>
${report.finalScreenshot ? `<a href="${esc(report.finalScreenshot)}"><img src="${esc(report.finalScreenshot)}" alt="Final screen"></a>` : ''}
${report.captureError ? `<p>${esc(report.captureError)}</p>` : ''}
${report.finalElements ? `<details><summary>On screen at the end</summary><pre>${esc(report.finalElements)}</pre></details>` : ''}
</main></body></html>
`;
}

/** The size of a picture as attributes, so that the page keeps its room and does not jump while it loads. */
async function room(path) {
  const picture = await readFile(path).catch(() => Buffer.alloc(0));
  return picture.length > 24 && picture.toString('latin1', 1, 4) === 'PNG' ? ` width="${picture.readUInt32BE(16)}" height="${picture.readUInt32BE(20)}"` : '';
}

/** Why a flow did not pass, with its step. */
function reasonOf({ steps, error }) {
  const at = steps?.findIndex((s) => !s.ok && !s.retried) ?? -1;
  return at < 0 ? error?.message : failedAt({ step: at + 1, action: steps[at].action, error: steps[at].error });
}

/**
 * One page for several flows, or for one flow on several devices, with a link to the report of each.
 * `flows` holds `{name, report}` for each that was started, and `planned` counts all.
 * Those that did not pass come first, so that nobody has to look for them among hundreds.
 */
export async function writeOverview(dir, { flows, planned, noun = 'flows', repeats = [] }) {
  const passed = flows.filter((f) => f.report.ok);
  const others = flows.filter((f) => !f.report.ok);
  const title = `${passed.length} of ${planned} ${noun} passed`;
  const row = async ({ name, report }) => {
    const status = report.ok ? 'Passed' : report.state === 'cancelled' ? 'Cancelled' : 'Failed';
    const link = (path, text) => `<a href="${esc(encodeURI(`${name}/${path}`))}">${text}</a>`;
    const reason = reasonOf(report);
    const screen = report.finalScreenshot && `<img loading="lazy" src="${esc(encodeURI(`${name}/${report.finalScreenshot}`))}" alt="Final screen of ${esc(name)}"${await room(join(dir, name, report.finalScreenshot))}>`;
    return `<li class="${report.ok ? 'ok' : 'bad'}"><strong>${status}</strong> ${existsSync(join(dir, name, 'index.html')) ? link('index.html', esc(name)) : esc(name)} <small>${esc([report.device, report.ms !== undefined && seconds(report.ms)].filter(Boolean).join(', '))}</small>
${reason ? `<pre>${esc(reason)}</pre>` : ''}${screen ? link('index.html', screen) : ''}</li>`;
  };
  const rows = async (some) => (await Promise.all(some.map(row))).join('\n');
  const missing = planned - flows.length;
  await writeFile(join(dir, 'index.html'), `${pageStart(`${title}: open-simulator report`)}<h1>${title}</h1>
${repeats.map(({ verdict, reasons }) => `<p><strong>${esc(verdict)}</strong></p>${reasons.length ? `<ul>${reasons.map((reason) => `<li>${esc(reason)}</li>`).join('')}</ul>` : ''}\n`).join('')}${missing > 0 ? `<p>${missing} ${missing === 1 ? 'was' : 'were'} not run.</p>\n` : ''}${others.length ? `<h2>Not passed: ${others.length}</h2>
<ul class="list">${await rows(others)}</ul>` : ''}
${passed.length ? `<h2>Passed: ${passed.length}</h2>
<ul class="pages screens">${await rows(passed)}</ul>` : ''}
</main></body></html>
`);
}

/** GitHub shows nothing at all of a summary above 1 MiB. */
const SUMMARY_LIMIT = 900_000;

/**
 * The summary of a GitHub job with several flows: the result, then each that did not pass, then the others folded.
 * `before` is what the file held at the start, from earlier commands. The text replaces what each flow added when it ended.
 */
export async function writeSummary(file, before, dir, { flows, title, repeats = [] }) {
  const about = async ({ name, report }) => {
    const path = join(dir, name, 'report.md');
    return `**${cell(name)}**\n\n${existsSync(path) ? await readFile(path, 'utf8') : `${cell(reasonOf(report))}\n`}\n`;
  };
  const passed = flows.filter((f) => f.report.ok);
  let text = `${before}### open-simulator: ${cell(title)}\n\n${repeats.map(({ verdict, reasons }) => `${[cell(verdict), ...reasons.map((reason) => `- ${cell(reason)}`)].join('\n')}\n\n`).join('')}`;
  const fits = (more) => Buffer.byteLength(text + more) < SUMMARY_LIMIT;
  for (const flow of flows.filter((f) => !f.report.ok)) {
    const more = await about(flow);
    if (fits(more)) text += more;
  }
  if (passed.length) {
    const more = `<details><summary>Passed: ${passed.length}</summary>\n\n${(await Promise.all(passed.map(about))).join('')}</details>\n\n`;
    if (fits(more)) text += more;
  }
  await writeFile(file, text);
}

/** The page about a repair. `proof` is what `prove` returns. */
export async function writeProofPage(dir, proof) {
  const title = proof.ok ? 'Repaired' : 'Not proven';
  await writeFile(join(dir, 'index.html'), `${pageStart(`${title}: open-simulator proof`)}<h1>${title} on ${esc(proof.device)}</h1>
${proof.reason ? `<section class="box" aria-labelledby="why"><h2 id="why">Why not</h2><p>${esc(proof.reason)}</p></section>` : ''}
${proof.step ? `<p class="bad"><strong>Before:</strong> step ${proof.failedStep} failed, <code>${esc(proof.step)}</code></p><pre>${esc(proof.error)}</pre>` : '<p>Before: no step failed.</p>'}
<p class="${proof.ok ? 'ok' : ''}"><strong>After:</strong> ${proof.passedSteps} of ${proof.planned} steps passed.</p>
${proof.picture ? `<p>Before the repair on the left, after it on the right.</p><a href="${proof.picture}"><img style="max-width:100%" src="${proof.picture}" alt="The same steps before the repair on the left, and after it on the right"></a>` : '<p>One of the runs has no picture of its screen.</p>'}
</main></body></html>
`);
}

export async function writeReport(dir, report) {
  await saveFlows(dir, report);
  await writeFile(join(dir, 'index.html'), toHtml(report));
  await writeFile(join(dir, 'report.json'), JSON.stringify(report, null, 2));
  await writeFile(join(dir, 'report.md'), toMarkdown(report));
}
