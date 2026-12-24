/**
 * Starts a maintenance cycle when GitHub's own timer has not. Needs Node.js 20
 * and nothing else, so any free scheduler can run it once a day:
 *
 *   GITHUB_TOKEN=... node automation/watchdog.mjs [--dry-run]
 *
 * It changes at most two things: it turns on a schedule that GitHub turned off
 * for inactivity, and it starts one cycle. Without a token it only reports.
 */
import { pathToFileURL } from 'node:url';

const REPO = 'delfrinandopranata/open-simulator';
const WORKFLOW = 'maintain.yml';
const MISSED_HOURS = 36;

/** What to do, from what GitHub says. Anything unclear means: nothing. */
export function decide({ repo, pause, workflow, runs, now }) {
  if (repo?.full_name !== REPO || repo.private !== false || repo.archived) return { action: 'none', reason: 'the repository is not the public original' };
  if (pause?.paused !== false) return { action: 'none', reason: 'automation is paused, or the pause switch cannot be read' };
  if (!workflow) return { action: 'none', reason: `${WORKFLOW} does not exist` };
  if (!['active', 'disabled_inactivity'].includes(workflow.state)) return { action: 'none', reason: `the workflow is ${workflow.state}, which somebody chose` };
  if (!Array.isArray(runs)) return { action: 'none', reason: 'the list of runs cannot be read' };
  const own = runs.filter((r) => r.head_branch === repo.default_branch && ['schedule', 'workflow_dispatch', 'push'].includes(r.event));
  const active = own.find((r) => r.status !== 'completed' && now - Date.parse(r.created_at) < 24 * 3_600_000);
  if (active) return { action: 'none', reason: `a cycle is running: ${active.html_url}` };
  const finished = own.filter((r) => r.status === 'completed' && !['cancelled', 'skipped'].includes(r.conclusion)).map((r) => Date.parse(r.updated_at));
  const last = finished.length ? Math.max(...finished) : null;
  const hours = last === null ? Infinity : (now - last) / 3_600_000;
  const enable = workflow.state === 'disabled_inactivity';
  if (hours <= MISSED_HOURS && !enable) return { action: 'none', reason: `the last cycle ended ${Math.round(hours)} hours ago` };
  const when = last === null ? 'no cycle ever finished' : `the last cycle ended ${Math.round(hours)} hours ago`;
  return { action: 'start', enable, reason: enable ? `GitHub turned the schedule off for inactivity, and ${when}` : when };
}

export async function watch({ call, dryRun = false, hasToken = true, now = Date.now() }) {
  const read = async () => {
    const quiet = (path) => call('GET', path).catch(() => null);
    // Without this answer nothing can be decided, and saying "all is well" would hide it.
    const repo = await call('GET', '');
    const file = await quiet(`/contents/.github/automation.json?ref=${repo?.default_branch ?? 'main'}`);
    let pause = null;
    try {
      pause = JSON.parse(Buffer.from(file.content, 'base64').toString('utf8'));
    } catch {
      // Stays null, which counts as paused.
    }
    const workflow = await quiet(`/actions/workflows/${WORKFLOW}`);
    const runs = (await quiet(`/actions/workflows/${WORKFLOW}/runs?per_page=50`))?.workflow_runs;
    return { repo, pause, workflow, runs };
  };
  const state = await read();
  const decision = decide({ ...state, now });
  if (decision.action === 'none') return decision;
  if (dryRun || !hasToken) return { ...decision, action: 'would start', reason: `${decision.reason}. ${dryRun ? 'Dry run' : 'No GITHUB_TOKEN'}, so nothing was changed` };
  if (decision.enable) await call('PUT', `/actions/workflows/${WORKFLOW}/enable`);
  // Look again, so that a pause or another cycle that came in between is respected.
  const again = decide({ ...(await read()), now });
  if (again.action === 'none') return again;
  await call('POST', `/actions/workflows/${WORKFLOW}/dispatches`, { ref: state.repo.default_branch });
  return { ...decision, action: 'started' };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  const call = async (method, path, body) => {
    const res = await fetch(`https://api.github.com/repos/${REPO}${path}`, {
      method,
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'open-simulator-watchdog', ...(token && { authorization: `Bearer ${token}` }) },
    });
    if (!res.ok) throw new Error(`GitHub ${method} ${path} failed (${res.status})`);
    return res.status === 204 ? null : res.json().catch(() => null);
  };
  watch({ call, dryRun: process.argv.includes('--dry-run'), hasToken: Boolean(token) }).then(
    ({ action, reason }) => console.log(`${action}: ${reason}`),
    (err) => {
      console.error(`watchdog: ${err.message}`);
      process.exitCode = 1;
    },
  );
}
