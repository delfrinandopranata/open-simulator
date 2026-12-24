import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { CancelledError, CloudError, UsageError } from './errors.js';
import { openReport, readReport } from './evidence.js';
import { exec, sleep } from './exec.js';
import { checkRequest, parseFlow } from './flow.js';
import { currentRepo, github } from './github.js';
import { refuseLiteralSecrets } from './redact.js';
import { clearReport } from './runner.js';
import { COMMAND } from './version.js';

export const WORKFLOW = 'open-simulator.yml';
const REQUEST_FILE = '.open-simulator/run.json';
// A run takes under 40 minutes, but it can wait far longer for a free Mac.
const RUN_TIMEOUT = 2 * 60 * 60_000;
// GitHub shows a new run within seconds. After this long it was never created.
const APPEAR_TIMEOUT = 5 * 60_000;
// GitHub refuses larger workflow inputs.
const MAX_FLOW = 60_000;

const git = async (...args) => (await exec('git', args, { timeout: 120_000 })).stdout.trim();

/** Start a run by committing the request to the current branch and pushing it. Returns the commit. */
async function pushRequest(inputs, defaultBranch) {
  const branch = await git('branch', '--show-current');
  if (!branch || branch === defaultBranch) throw new UsageError('--push needs a branch of your own; switch to one first');
  const file = join(await git('rev-parse', '--show-toplevel'), REQUEST_FILE);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(inputs, null, 2)}\n`);
  await git('add', '--force', '--', file);
  // Naming the file leaves anything else that is staged out of this commit.
  // The workflow reads the mark before it picks a machine, so an ordinary push never costs money.
  const mark = inputs.allow_paid === 'true' ? ' [allow-paid]' : '';
  await git('commit', '-m', `open-simulator ${inputs.target} ${inputs.request_id}${mark}`, '--', file);
  await git('push', 'origin', `HEAD:refs/heads/${branch}`);
  return git('rev-parse', 'HEAD');
}

/** Every item of a paged list, up to `pages` pages of 100. */
async function list(path, key, { pages = 5, signal, until } = {}) {
  const all = [];
  for (let page = 1; page <= pages; page++) {
    const answer = await github('GET', `${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`, { signal });
    const items = (key ? answer?.[key] : answer) ?? [];
    all.push(...items);
    if (items.length < 100 || until?.(items)) break;
  }
  return all;
}

/** The report as a git blob, which needs no host but api.github.com. Null when the workflow has no deliver job. */
async function deliveredReport(repo, jobs, signal) {
  const job = jobs.find((j) => j.name === 'deliver' && j.conclusion === 'success');
  if (!job) return null;
  const notes = await list(`repos/${repo}/check-runs/${job.id}/annotations`, null, { signal });
  const sha = notes.find((n) => n.title === 'open-simulator-report')?.message?.trim();
  if (!/^[\da-f]{40}([\da-f]{24})?$/.test(sha ?? '')) return null;
  const blob = await github('GET', `repos/${repo}/git/blobs/${sha}`, { signal });
  return Buffer.from(blob.content, 'base64');
}

async function artifactReport(repo, run, signal) {
  const artifacts = await list(`repos/${repo}/actions/runs/${run.id}/artifacts`, 'artifacts', { signal });
  // Running a failed run again leaves the artifacts of both attempts; the newest belongs to the last one.
  const artifact = artifacts
    .filter((a) => a.name.startsWith('open-simulator') && !a.expired)
    .sort((a, b) => (b.name === 'open-simulator') - (a.name === 'open-simulator') || b.id - a.id)[0];
  if (!artifact) return null;
  return github('GET', `repos/${repo}/actions/artifacts/${artifact.id}/zip`, { binary: true, signal });
}

/** Get the report by either way, and accept only one that holds together. */
async function fetchReport(repo, run, jobs, expected, signal) {
  const problems = [];
  for (const get of [() => deliveredReport(repo, jobs, signal), () => artifactReport(repo, run, signal)]) {
    try {
      const zip = await get();
      if (!zip) continue;
      const files = openReport(zip);
      return { files, report: readReport(files, expected) };
    } catch (err) {
      if (err instanceof CancelledError) throw err;
      problems.push(err.message);
    }
  }
  if (problems.length) throw new CloudError(`${problems.join('; ')}. See ${run.html_url}`);
  const why = run.conclusion === 'cancelled' ? 'the run was cancelled' : 'no machine was free or a step before it failed';
  throw new CloudError(`the flow never ran, because ${why}. See ${run.html_url}`);
}

/** Check everything that can be checked without GitHub. Returns the parsed flow. */
export function checkCloudRequest({ target, flow, device, engine, app, runner, repo, ref, allowPaid, push }) {
  const parsed = parseFlow(flow);
  checkRequest({ target, device, engine, runner, allowPaid, steps: parsed.steps });
  if (push && (repo || ref)) throw new UsageError('--push runs on the branch you are on, so it takes no repo or ref');
  if (repo && !/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new UsageError('repo must be owner/name');
  if (ref && !/^[\w./-]+$/.test(ref)) throw new UsageError('ref must be a branch or tag name');
  if (app) {
    if (target === 'browser') throw new UsageError('app works on ios and android only; use open for a browser');
    if (/^([/\\~]|[a-z]:)|(^|[/\\])\.\.([/\\]|$)/i.test(app)) throw new UsageError('app must be a path inside the repository');
  }
  if (flow.length > MAX_FLOW) throw new UsageError(`the flow is too long for a cloud run (${flow.length} of ${MAX_FLOW} characters)`);
  refuseLiteralSecrets(flow);
  return parsed;
}

/**
 * Run a flow on a free GitHub machine in your own public repository, wait for
 * it, and save the report and screenshots to `outDir`.
 */
export async function runInCloud({ target, flow, device, engine, app, runner, repo, ref, outDir, allowPaid, push, signal, onStatus = () => {} }) {
  // Report mistakes now, not after a machine has started.
  const parsed = checkCloudRequest({ target, flow, device, engine, app, runner, repo, ref, allowPaid, push });
  repo ??= await currentRepo();
  const info = await github('GET', `repos/${repo}`, { signal });
  if (info.private !== false && !allowPaid) {
    throw new CloudError(`${repo} is private, so GitHub would charge for this run. Make it public, or pass --allow-paid`);
  }
  ref ??= info.default_branch;

  const requestId = randomBytes(6).toString('hex');
  const inputs = { target, flow, request_id: requestId };
  for (const [name, value] of Object.entries({ device, engine, app, runner })) if (value) inputs[name] = value;
  if (allowPaid) inputs.allow_paid = 'true';
  if (signal?.aborted) throw new CancelledError('cancelled');
  let commit;
  try {
    if (push) commit = await pushRequest(inputs, info.default_branch);
    else await github('POST', `repos/${repo}/actions/workflows/${WORKFLOW}/dispatches`, { body: { ref, inputs } });
  } catch (err) {
    if (/not accessible by integration/i.test(err.message)) {
      throw new CloudError('this GitHub sign-in may not start workflows. Run it with --push (push: true over MCP) from a branch you can push to');
    }
    if (push || !/404/.test(err.message)) throw err;
    throw new CloudError(`${repo} has no ${WORKFLOW} on ${info.default_branch}. Run "${COMMAND} init", commit and push it first`);
  }
  onStatus('requested a machine');

  const event = commit ? 'push' : 'workflow_dispatch';
  const title = new RegExp(`\\b${requestId}\\b`);
  // Both ways of starting put the request id in the run's title. The rest must fit as well.
  const isOurs = (r) =>
    title.test(r.display_title ?? '') &&
    (r.event === undefined || r.event === event) &&
    (r.path === undefined || r.path.split('@')[0] === `.github/workflows/${WORKFLOW}`) &&
    (!commit || r.head_sha === undefined || r.head_sha === commit);
  const started = Date.now();
  let run;
  let status;
  try {
    for (let delay = Number(process.env.OPEN_SIMULATOR_POLL_MS ?? 3_000); run?.status !== 'completed'; delay = Math.min(delay + 1_000, 15_000)) {
      if (Date.now() - started > RUN_TIMEOUT) throw new CloudError(`the cloud run did not finish in time: ${run?.html_url}`);
      if (!run && Date.now() - started > APPEAR_TIMEOUT) {
        throw new CloudError(`GitHub did not start the run. See https://github.com/${repo}/actions`);
      }
      await sleep(delay, signal);
      if (run) run = await github('GET', `repos/${repo}/actions/runs/${run.id}`, { signal });
      else {
        const query = commit ? `event=push&head_sha=${commit}` : 'event=workflow_dispatch';
        const runs = await list(`repos/${repo}/actions/runs?${query}`, 'workflow_runs', { signal, until: (items) => items.some(isOurs) });
        run = runs.find(isOurs);
      }
      if (run && run.status !== status) {
        status = run.status;
        onStatus(`${status.replaceAll('_', ' ')}: ${run.html_url}`);
      }
    }
  } catch (err) {
    // Nobody waits for the result any more, so do not keep a machine busy with it.
    if (err instanceof CancelledError && run) await github('POST', `repos/${repo}/actions/runs/${run.id}/cancel`).catch(() => {});
    throw err;
  }

  const jobs = await list(`repos/${repo}/actions/runs/${run.id}/jobs`, 'jobs', { signal });
  const { files, report } = await fetchReport(repo, run, jobs, { target, steps: parsed.steps.length + (app ? 1 : 0), requestId, run }, signal);
  // The job fails when the flow fails, so a pass that the job disagrees with is not a pass.
  const job = jobs.find((j) => j.name === 'run');
  const conclusion = job?.conclusion ?? run.conclusion;
  if (report.ok && conclusion && conclusion !== 'success') {
    throw new CloudError(`the report says passed, but the run ended with ${conclusion}. See ${run.html_url}`);
  }

  await mkdir(outDir, { recursive: true });
  await clearReport(outDir);
  for (const [name, data] of Object.entries(files)) await writeFile(join(outDir, name), data);
  const queueMs = job?.started_at && run.created_at ? Date.parse(job.started_at) - Date.parse(run.created_at) : undefined;
  return {
    ...report,
    url: run.html_url,
    run: { id: run.id, attempt: run.run_attempt, sha: run.head_sha },
    timings: { ...(queueMs >= 0 && { queueMs }), ...report.timings },
  };
}
