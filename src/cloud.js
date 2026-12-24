import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { unzipSync } from 'fflate';
import { TARGETS } from './drivers/index.js';
import { sleep } from './exec.js';
import { parseFlow } from './flow.js';
import { currentRepo, github } from './github.js';

export const WORKFLOW = 'open-simulator.yml';
const RUN_TIMEOUT = 45 * 60_000;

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
  if (!artifact) throw new Error(`the machine stopped before the flow ran. See the log: ${run.html_url}`);
  return github('GET', `repos/${repo}/actions/artifacts/${artifact.id}/zip`, { binary: true });
}

/**
 * Run a flow on a free GitHub machine in your own public repository, wait for
 * it, and save the report and screenshots to `outDir`.
 */
export async function runInCloud({ target, flow, device, engine, app, repo, ref, outDir, allowPaid, onStatus = () => {} }) {
  if (!TARGETS.includes(target)) throw new Error(`unknown target "${target}". Use ${TARGETS.join(', ')}`);
  parseFlow(flow); // Report mistakes now, not after a machine has started.
  repo ??= await currentRepo();
  const info = await github('GET', `repos/${repo}`);
  if (info.private && !allowPaid) {
    throw new Error(`${repo} is private, so GitHub would charge for this run. Make it public, or pass --allow-paid`);
  }
  ref ??= info.default_branch;

  const requestId = randomBytes(6).toString('hex');
  const inputs = { target, flow, request_id: requestId };
  for (const [name, value] of Object.entries({ device, engine, app })) if (value) inputs[name] = value;
  if (allowPaid) inputs.allow_paid = 'true';
  try {
    await github('POST', `repos/${repo}/actions/workflows/${WORKFLOW}/dispatches`, { body: { ref, inputs } });
  } catch (err) {
    if (!/404/.test(err.message)) throw err;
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
        `repos/${repo}/actions/workflows/${WORKFLOW}/runs?event=workflow_dispatch&per_page=30`,
      );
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
