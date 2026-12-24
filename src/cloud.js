import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { unzipSync } from 'fflate';
import { TARGETS } from './drivers/index.js';
import { exec, sleep } from './exec.js';
import { parseFlow } from './flow.js';
import { currentRepo, github } from './github.js';

export const WORKFLOW = 'open-simulator.yml';
const REQUEST_FILE = '.open-simulator/run.json';
// A run takes under 40 minutes, but it can wait far longer for a free Mac.
const RUN_TIMEOUT = 2 * 60 * 60_000;

const git = async (...args) => (await exec('git', args, { timeout: 120_000 })).stdout.trim();

/** Start a run by committing the request to the current branch and pushing it. Returns the commit. */
async function pushRequest(inputs, defaultBranch) {
  const branch = await git('branch', '--show-current');
  if (!branch || branch === defaultBranch) throw new Error('--push needs a branch of your own; switch to one first');
  const file = join(await git('rev-parse', '--show-toplevel'), REQUEST_FILE);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(inputs, null, 2)}\n`);
  await git('add', '--force', '--', file);
  // Naming the file leaves anything else that is staged out of this commit.
  await git('commit', '-m', `open-simulator ${inputs.target} ${inputs.request_id}`, '--', file);
  await git('push', 'origin', `HEAD:refs/heads/${branch}`);
  return git('rev-parse', 'HEAD');
}

/** The report as a git blob, which needs no host but api.github.com. Null when the workflow has no deliver job. */
async function deliveredReport(repo, run) {
  const { jobs } = await github('GET', `repos/${repo}/actions/runs/${run.id}/jobs`);
  const job = jobs.find((j) => j.name === 'deliver' && j.conclusion === 'success');
  if (!job) return null;
  const notes = await github('GET', `repos/${repo}/check-runs/${job.id}/annotations`);
  const sha = notes.find((n) => n.title === 'open-simulator-report')?.message.trim();
  if (!/^[\da-f]{40,64}$/.test(sha ?? '')) return null;
  const blob = await github('GET', `repos/${repo}/git/blobs/${sha}`);
  return Buffer.from(blob.content, 'base64');
}

async function artifactReport(repo, run) {
  const { artifacts } = await github('GET', `repos/${repo}/actions/runs/${run.id}/artifacts`);
  const artifact = artifacts.find((a) => a.name.startsWith('open-simulator'));
  if (!artifact) throw new Error(`the flow never ran, because no machine was free or a step before it failed. See ${run.html_url}`);
  return github('GET', `repos/${repo}/actions/artifacts/${artifact.id}/zip`, { binary: true });
}

/**
 * Run a flow on a free GitHub machine in your own public repository, wait for
 * it, and save the report and screenshots to `outDir`.
 */
export async function runInCloud({ target, flow, device, engine, app, runner, repo, ref, outDir, allowPaid, push, onStatus = () => {} }) {
  if (!TARGETS.includes(target)) throw new Error(`unknown target "${target}". Use ${TARGETS.join(', ')}`);
  if (push && (repo || ref)) throw new Error('--push runs on the branch you are on, so it takes no repo or ref');
  parseFlow(flow); // Report mistakes now, not after a machine has started.
  repo ??= await currentRepo();
  const info = await github('GET', `repos/${repo}`);
  if (info.private && !allowPaid) {
    throw new Error(`${repo} is private, so GitHub would charge for this run. Make it public, or pass --allow-paid`);
  }
  ref ??= info.default_branch;

  const requestId = randomBytes(6).toString('hex');
  const inputs = { target, flow, request_id: requestId };
  for (const [name, value] of Object.entries({ device, engine, app, runner })) if (value) inputs[name] = value;
  if (allowPaid) inputs.allow_paid = 'true';
  let commit;
  try {
    if (push) commit = await pushRequest(inputs, info.default_branch);
    else await github('POST', `repos/${repo}/actions/workflows/${WORKFLOW}/dispatches`, { body: { ref, inputs } });
  } catch (err) {
    if (/not accessible by integration/i.test(err.message)) {
      throw new Error('this GitHub sign-in may not start workflows. Run it with --push (push: true over MCP) from a branch you can push to');
    }
    if (push || !/404/.test(err.message)) throw err;
    throw new Error(`${repo} has no ${WORKFLOW} on ${info.default_branch}. Run "open-simulator init", commit and push it first`);
  }
  onStatus('requested a machine');

  const deadline = Date.now() + RUN_TIMEOUT;
  let run;
  let status;
  for (let delay = 3_000; run?.status !== 'completed'; delay = Math.min(delay + 1_000, 15_000)) {
    if (Date.now() > deadline) throw new Error(`the cloud run did not finish in time: ${run?.html_url ?? 'never started'}`);
    await sleep(delay);
    if (run) run = await github('GET', `repos/${repo}/actions/runs/${run.id}`);
    else {
      const { workflow_runs: runs } = await github(
        'GET',
        `repos/${repo}/actions/runs?${commit ? `event=push&head_sha=${commit}` : 'event=workflow_dispatch'}&per_page=30`,
      );
      // Both ways of starting put the request id in the run's title.
      run = runs.find((r) => r.display_title.includes(requestId));
    }
    if (run && run.status !== status) {
      status = run.status;
      onStatus(`${status.replace('_', ' ')}: ${run.html_url}`);
    }
  }

  const zip = (await deliveredReport(repo, run)) ?? (await artifactReport(repo, run));
  await mkdir(outDir, { recursive: true });
  for (const [name, data] of Object.entries(unzipSync(new Uint8Array(zip)))) {
    // The report is a flat folder, so a name never needs its directories.
    if (!name.endsWith('/')) await writeFile(join(outDir, basename(name)), data);
  }
  const report = JSON.parse(await readFile(join(outDir, 'report.json'), 'utf8'));
  return { ...report, url: run.html_url };
}
