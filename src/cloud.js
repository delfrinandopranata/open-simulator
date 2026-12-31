import { randomBytes } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { CancelledError, CloudError, UsageError } from './errors.js';
import { openReport, readReport } from './evidence.js';
import { exec, sleep } from './exec.js';
import { askingForPictures, checkOpens, checkRequest, inOneFile, parseFlow } from './flow.js';
import { currentRepo, github } from './github.js';
import { refuseLiteralSecrets } from './redact.js';
import { saveFlows } from './report.js';
import { clearReport } from './runner.js';
import { OWN_RUNNER } from './targets.js';
import { COMMAND } from './version.js';

export const WORKFLOW = 'open-simulator.yml';
const REQUEST_FILE = '.open-simulator/run.json';
// A run takes under 40 minutes, but it can wait far longer for a free Mac.
const RUN_TIMEOUT = 2 * 60 * 60_000;
// GitHub shows a new run within seconds. After this long it was never created.
const APPEAR_TIMEOUT = 5 * 60_000;
// GitHub refuses larger workflow inputs.
const MAX_FLOW = 60_000;

const REQUEST_ID = /^([\da-f]{8})[\da-f]{8}-(\d{1,4})$/;
/** The id says when the run was asked for and how many steps it has, so any later session can collect and check it. */
const newRequestId = (steps) => `${Math.floor(Date.now() / 1000).toString(16).padStart(8, '0')}${randomBytes(4).toString('hex')}-${steps}`;

const git = async (...args) => (await exec('git', args, { timeout: 120_000 })).stdout.trim();

/** Start a run by committing the request to the current branch and pushing it. Returns the commit. */
async function pushRequest(inputs, defaultBranch) {
  const branch = await git('branch', '--show-current');
  if (!branch || branch === defaultBranch) throw new UsageError('--push needs a branch of your own; switch to one first');
  const before = await git('rev-parse', 'HEAD');
  // GitHub reads the workflow from the pushed branch. Without it, the push would start nothing.
  await git('cat-file', '-e', `HEAD:.github/workflows/${WORKFLOW}`).catch(() => {
    throw new CloudError(`${branch} has no ${WORKFLOW}, so a push would start nothing. Run "${COMMAND} init" and commit the file, or merge the branch that has it`);
  });
  const file = join(await git('rev-parse', '--show-toplevel'), REQUEST_FILE);
  await mkdir(dirname(file), { recursive: true });
  // Naming the file leaves anything else that is staged out of this commit.
  // The workflow reads the marks before it picks a machine, so an ordinary push never costs money.
  const mark = `${inputs.allow_paid === 'true' ? ' [allow-paid]' : ''}${inputs.runner === OWN_RUNNER ? ` [${OWN_RUNNER}]` : ''}`;
  let commit;
  try {
    await writeFile(file, `${JSON.stringify(inputs, null, 2)}\n`);
    await git('add', '--force', '--', file);
    await git('commit', '-m', `open-simulator ${inputs.target} ${inputs.request_id}${mark}`, '--', file);
    commit = await git('rev-parse', 'HEAD');
    await git('push', 'origin', `HEAD:refs/heads/${branch}`);
    return commit;
  } catch (err) {
    // After a timeout nobody knows whether the push arrived. Any other failure started nothing, so leave nothing behind.
    if (!/timed out after/.test(err.message)) await undoRequest(file, before, commit).catch(() => {});
    throw err;
  }
}

/** Take back a request commit that was never pushed, and nothing else. */
async function undoRequest(file, before, commit) {
  if (commit && (await git('rev-parse', 'HEAD')) === commit) await git('reset', '--soft', before);
  const existed = await git('cat-file', '-e', `${before}:${REQUEST_FILE}`).then(() => true, () => false);
  if (existed) return git('checkout', before, '--', file);
  await git('rm', '--cached', '--force', '--quiet', '--ignore-unmatch', '--', file);
  return rm(file, { force: true });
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
  throw new CloudError(`the flow never ran, because ${await whyNoReport(repo, run, jobs, signal)}. See ${run.html_url}`);
}

const FAILED = ['failure', 'timed_out', 'startup_failure'];

/** The step that stopped the run, with what it said, so that nobody has to read the log on GitHub. */
async function whyNoReport(repo, run, jobs, signal) {
  // `deliver` has nothing to hand over when `run` made no report, so its failure explains nothing.
  const job = jobs.find((j) => j.name !== 'deliver' && FAILED.includes(j.conclusion));
  if (!job && run.conclusion === 'skipped') return `the workflow in the repository did not accept the request. Run "${COMMAND} init --upgrade", then commit and push the file`;
  if (!job) return run.conclusion === 'cancelled' ? 'the run was cancelled' : 'no machine was free or a step before it failed';
  const step = job.steps?.find((s) => FAILED.includes(s.conclusion));
  const notes = await list(`repos/${repo}/check-runs/${job.id}/annotations`, null, { signal }).catch((err) => {
    if (err instanceof CancelledError) throw err;
    return [];
  });
  const said = notes
    .filter((n) => n.annotation_level === 'failure' && !/^Process completed with exit code/.test(n.message ?? ''))
    .map((n) => String(n.message).trim().slice(0, 500));
  return `${step ? `the step "${step.name}"` : `the job "${job.name}"`} failed${said.length ? `: ${said.slice(0, 3).join('; ')}` : ''}`;
}

/** Check everything that can be checked without GitHub. Returns the parsed flow. */
export function checkCloudRequest({ target, flow, device, engine, app, runner, repo, ref, allowPaid, push }) {
  const parsed = parseFlow(flow);
  checkRequest({ target, device, engine, api: parsed.api, runner, allowPaid, steps: parsed.steps });
  checkOpens(target, parsed.steps);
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

/** What the user may think is being tested, but is not. */
async function checkoutWarnings({ push, ref, branchKnown }) {
  const warnings = [];
  const quiet = (...args) => git(...args).catch(() => '');
  const branch = await quiet('branch', '--show-current');
  if (!push && !branchKnown && branch && branch !== ref) warnings.push(`this run tests ${ref}, not your branch ${branch}. To test the branch, push it and pass it as ref`);
  // A push takes them along. Without a branch of that name here or on GitHub there is nothing to compare.
  const unpushed = push || (!branchKnown && branch !== ref) ? 0 : Number(await quiet('rev-list', '--count', `refs/remotes/origin/${ref}..refs/heads/${ref}`));
  if (unpushed) warnings.push(`this run does not have the last ${unpushed === 1 ? 'commit' : `${unpushed} commits`} of your branch ${ref}. Push first to test ${unpushed === 1 ? 'it' : 'them'}`);
  if (await quiet('status', '--porcelain', '--untracked-files=no')) warnings.push('your uncommitted changes are not part of this run');
  return warnings;
}

/**
 * Ask GitHub for a run, and return at once with the id that collects it.
 * The id works in any later session, on any machine that can read the repository.
 */
export async function startCloudRun({ target, flow, device, engine, app, runner, repo, ref, allowPaid, push, updatePictures, signal, onStatus = () => {} }) {
  // The machine has no files that are not committed, and none of this folder when another repository runs.
  flow = inOneFile(flow);
  // Report mistakes now, not after a machine has started.
  const parsed = checkCloudRequest({ target, flow, device, engine, app, runner, repo, ref, allowPaid, push });
  if (updatePictures) {
    if (!parsed.steps.some((step) => step.action === 'compare')) throw new UsageError('--update-pictures saves what compare steps look at, and this flow has none');
    flow = askingForPictures(flow);
  }
  const here = !repo;
  repo ??= await currentRepo();
  const info = await github('GET', `repos/${repo}`, { signal });
  const own = runner === OWN_RUNNER;
  if (info.private !== false && !allowPaid && !own) {
    throw new CloudError(
      `${repo} is private, so GitHub would charge for this run. To run it free of charge on your own computer, connect that to the repository (https://github.com/${repo}/settings/actions/runners/new) and pass --runner ${OWN_RUNNER} (runner over MCP). Or make the repository public, or pass --allow-paid`,
    );
  }
  // Strangers can send code to a public repository, and GitHub's machines are free there.
  if (info.private === false && !allowPaid && own) {
    throw new UsageError(`${repo} is public, so GitHub's own machines are free and safer for it. Leave out --runner ${OWN_RUNNER}`);
  }
  const branchKnown = Boolean(ref);
  ref ??= info.default_branch;
  const warnings = here ? await checkoutWarnings({ push, ref, branchKnown }) : [];

  const id = newRequestId(parsed.steps.length + (app ? 1 : 0));
  const inputs = { target, flow, request_id: id };
  for (const [name, value] of Object.entries({ device, engine, app, runner })) if (value) inputs[name] = value;
  if (allowPaid) inputs.allow_paid = 'true';
  if (signal?.aborted) throw new CancelledError('cancelled');
  try {
    if (push) await pushRequest(inputs, info.default_branch);
    else await github('POST', `repos/${repo}/actions/workflows/${WORKFLOW}/dispatches`, { body: { ref, inputs } });
  } catch (err) {
    if (/not accessible by integration/i.test(err.message)) {
      throw new CloudError('this GitHub sign-in may not start workflows. Run it with --push (push: true over MCP) from a branch you can push to');
    }
    if (push || !/404/.test(err.message)) throw err;
    throw new CloudError(`${repo} has no ${WORKFLOW} on ${info.default_branch}. Run "${COMMAND} init", commit and push it first`);
  }
  for (const warning of warnings) onStatus(`note: ${warning}`);
  onStatus(`requested a machine. The run's id is ${id}`);
  return { id, repo, target, warnings };
}

/** Whether the caller gave up waiting, rather than decided against the run. */
export const stoppedWaiting = (signal) => Boolean(signal?.aborted) && /timed? ?out|SIGTERM|SIGHUP/i.test(String(signal.reason?.message ?? signal.reason));

/** Stop the machines of these runs. Best effort: one that GitHub does not list yet, or that has ended, is passed over. */
export async function cancelCloudRuns(repo, ids) {
  const since = new Date(Math.min(...ids.map((id) => parseInt(id.slice(0, 8), 16) * 1000)) - 10 * 60_000).toISOString().replace(/\.\d+/, '');
  const runs = await list(`repos/${repo}/actions/runs?created=${encodeURIComponent(`>=${since}`)}`, 'workflow_runs');
  const ours = runs.filter((r) => r.status !== 'completed' && (r.path === undefined || r.path.split('@')[0] === `.github/workflows/${WORKFLOW}`) && (r.display_title ?? '').split(/\s+/).some((word) => ids.includes(word)));
  await Promise.all(ours.map((r) => github('POST', `repos/${repo}/actions/runs/${r.id}/cancel`).catch(() => {})));
}

/** What an unfinished run is doing now. */
async function describeProgress(repo, run, signal) {
  if (!run) return 'GitHub has not listed it yet';
  const jobs = await list(`repos/${repo}/actions/runs/${run.id}/jobs`, 'jobs', { signal }).catch((err) => {
    if (err instanceof CancelledError) throw err;
    return [];
  });
  const busy = jobs.find((j) => j.status === 'in_progress');
  const step = busy?.steps?.find((s) => s.status === 'in_progress');
  if (step) return `now at the step "${step.name}" of the job "${busy.name}"`;
  if (jobs.some((j) => j.status === 'queued' && j.labels?.includes(OWN_RUNNER))) return 'waiting for your own computer. It has to be on, with its GitHub runner started';
  return jobs.some((j) => j.name === 'run' && j.status === 'queued') ? 'waiting for a free machine' : run.status.replaceAll('_', ' ');
}

/**
 * Wait for a run that was asked for earlier, and save its report to `outDir`.
 * After `waitMs` it returns `{pending: true, ...}` instead, and can be called again.
 */
export async function collectCloudRun({ id, repo, target, outDir, waitMs = RUN_TIMEOUT, cancelRun = false, signal, onStatus = () => {} }) {
  const [, seconds, steps] = REQUEST_ID.exec(id ?? '') ?? [];
  if (!seconds) throw new UsageError(`${JSON.stringify(id ?? '')} is not the id of a cloud run`);
  if (repo && !/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new UsageError('repo must be owner/name');
  repo ??= await currentRepo();
  const requested = parseInt(seconds, 16) * 1000;
  // Room for a clock that is a little off.
  const since = new Date(requested - 10 * 60_000).toISOString().replace(/\.\d+/, '');
  // Both ways of starting put the request id in the run's title. The rest must fit as well.
  const isOurs = (r) =>
    (r.display_title ?? '').split(/\s+/).includes(id) &&
    (r.event === undefined || ['push', 'workflow_dispatch'].includes(r.event)) &&
    (r.path === undefined || r.path.split('@')[0] === `.github/workflows/${WORKFLOW}`);
  const started = Date.now();
  let run;
  let status;
  try {
    for (let delay = 0; ; delay = Math.min(delay + 1_000, 15_000)) {
      await sleep(Math.min(delay, Math.max(waitMs - (Date.now() - started), 0)), signal);
      if (run) run = await github('GET', `repos/${repo}/actions/runs/${run.id}`, { signal });
      else {
        const runs = await list(`repos/${repo}/actions/runs?created=${encodeURIComponent(`>=${since}`)}`, 'workflow_runs', { signal, until: (items) => items.some(isOurs) });
        run = runs.find(isOurs);
      }
      if (run && run.status !== status) {
        status = run.status;
        onStatus(`${status.replaceAll('_', ' ')}: ${run.html_url}`);
      }
      if (run?.status === 'completed') break;
      if (!run && Date.now() - Math.max(requested, 0) > APPEAR_TIMEOUT) {
        throw new CloudError(`GitHub has no run with the id ${id} in ${repo}. See https://github.com/${repo}/actions`);
      }
      if (Date.now() - started >= waitMs) {
        return { pending: true, id, repo, url: run?.html_url, progress: await describeProgress(repo, run, signal) };
      }
      if (!delay) delay = Number(process.env.OPEN_SIMULATOR_POLL_MS ?? 3_000) - 1_000;
    }
  } catch (err) {
    // The caller does not want the result any more, so do not keep a machine busy with it.
    if (err instanceof CancelledError && run && cancelRun && !stoppedWaiting(signal)) {
      await github('POST', `repos/${repo}/actions/runs/${run.id}/cancel`).catch(() => {});
    }
    throw err;
  }

  target ??= /\bopen-simulator (ios|android|browser) /.exec(run.display_title)?.[1];
  const jobs = await list(`repos/${repo}/actions/runs/${run.id}/jobs`, 'jobs', { signal });
  const { files, report } = await fetchReport(repo, run, jobs, { target, steps: Number(steps), requestId: id, run }, signal);
  // The job fails when the flow fails, so a pass that the job disagrees with is not a pass.
  const job = jobs.find((j) => j.name === 'run');
  const conclusion = job?.conclusion ?? run.conclusion;
  if (report.ok && conclusion && conclusion !== 'success') {
    throw new CloudError(`the report says passed, but the run ended with ${conclusion}. See ${run.html_url}`);
  }

  await mkdir(outDir, { recursive: true });
  await clearReport(outDir);
  for (const [name, data] of Object.entries(files)) await writeFile(join(outDir, name), data);
  await saveFlows(outDir, report);
  const queueMs = job?.started_at && run.created_at ? Date.parse(job.started_at) - Date.parse(run.created_at) : undefined;
  return {
    ...report,
    url: run.html_url,
    run: { id: run.id, attempt: run.run_attempt, sha: run.head_sha, branch: run.head_branch },
    timings: { ...(queueMs >= 0 && { queueMs }), ...report.timings },
  };
}

/**
 * Run a flow on a free GitHub machine in your own public repository, wait for
 * it, and save the report and screenshots to `outDir`. With `waitMs`, it can
 * return `{pending: true, id, repo}`, for `collectCloudRun` to finish.
 */
export async function runInCloud({ outDir, waitMs, ...options }) {
  const { signal, onStatus } = options;
  const { id, repo, target, warnings } = await startCloudRun(options);
  const report = await collectCloudRun({ id, repo, target, outDir, waitMs, cancelRun: true, signal, onStatus });
  if (report.pending && waitMs === undefined) throw new CloudError(`the cloud run did not finish in time: ${report.url ?? id}`);
  return warnings.length ? { ...report, warnings } : report;
}
