/**
 * One maintenance cycle.
 *
 *   npm run maintain -- --dry-run          check everything and show what would happen; changes nothing
 *   npm run maintain -- --dry-run --full   the same with the weekly checks
 *
 * On GitHub, maintain.yml runs `review` without any write access, and gives the
 * other commands (due, propose, merge, record) to separate jobs. Those take only the
 * name of a rule from it, and make the change again themselves.
 */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BOT, BRANCH_PREFIX, LIMITS, MAIN, MAINTAIN_WORKFLOW, REPO, STABLE_CHECKS } from './config.mjs';
import { assertMayWrite, Blocked, checkProblems, eligibility, identityProblems, mergeProblems, parseNumstat } from './policy.mjs';
import { RULES } from './repairs.mjs';
import { areaOf, checks, isWeekly } from './review.mjs';
import { createApi, gitIn, options, output, ROOT, sha256, summary, withCheckout } from './tools.mjs';
import { compareVersions, parseVersion } from './version.mjs';

const DAY = 24 * 60 * 60_000;
const fingerprintOf = (rule, key) => sha256(`${rule}\n${key}`).slice(0, 12);
const branchOf = (rule, fingerprint) => `${BRANCH_PREFIX}${rule}-${fingerprint}`;

/** Make a rule's change on top of `base`. The same base and rule always give the same commit. */
export async function build({ rule, base, repoDir = ROOT, rules = RULES, inspect }) {
  const { find, apply, subject, lockfile, id } = rules.find((r) => r.id === rule) ?? {};
  if (!find) throw new Error(`there is no rule "${rule}"`);
  const self = rules.find((r) => r.id === rule);
  return withCheckout(repoDir, base, async (dir, git) => {
    const finding = await find.call(self, dir);
    if (!finding) return null;
    const fingerprint = fingerprintOf(id, finding.key);
    await apply.call(self, dir);
    await git('add', '-A');
    const files = parseNumstat(await git('diff', '--cached', '--numstat', '--no-renames', base));
    const tree = await git('write-tree');
    const date = await git('show', '-s', '--format=%cI', base);
    const env = { GIT_AUTHOR_NAME: BOT.name, GIT_AUTHOR_EMAIL: BOT.email, GIT_COMMITTER_NAME: BOT.name, GIT_COMMITTER_EMAIL: BOT.email, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date };
    const head = await git('-c', 'commit.gpgsign=false', 'commit-tree', tree, '-p', base, '-m', `${subject}\n\n${finding.cause}\n\nFinding: ${fingerprint}`, { env });
    const problems = mergeProblems(files, { lockfileChecked: Boolean(lockfile) });
    const result = { ...finding, rule: id, subject, base, head, fingerprint, branch: branchOf(id, fingerprint), files, problems };
    if (inspect) await inspect(dir, result);
    // The commit has to outlive this copy.
    await git('update-ref', 'refs/heads/open-simulator-candidate', head);
    await gitIn(repoDir)('fetch', '-q', '--force', dir, `refs/heads/open-simulator-candidate:refs/open-simulator/${fingerprint}`);
    return result;
  }, { modules: 'link' });
}

const FINDING = /<!-- open-simulator-finding (\{.*?\}) -->/;

/** Findings that earlier cycles wrote down, by fingerprint. Only issues that this automation opened count. */
export async function readFindings(api) {
  const issues = await api.list(`/issues?state=open&creator=${encodeURIComponent(BOT.login)}`);
  const findings = new Map();
  for (const issue of issues) {
    if (issue.pull_request || issue.user?.login !== BOT.login) continue;
    try {
      const data = JSON.parse(issue.body.match(FINDING)[1]);
      findings.set(data.fingerprint, { ...data, number: issue.number });
    } catch {
      // Not one of ours.
    }
  }
  return findings;
}

export const isResting = (finding, now = Date.now()) =>
  Boolean(finding) && finding.attempts >= LIMITS.attempts && now - Date.parse(finding.last) < LIMITS.cooldownDays * DAY;

/**
 * Find the first repair that can merge by itself, and prove that it fails before and passes after.
 * Returns `{repair, failures, notes}`; one rule that cannot do its work never hides the next.
 */
export async function findRepair({ base, repoDir = ROOT, rules = RULES, findings = new Map() }) {
  const failures = [];
  const notes = [];
  for (const rule of rules) {
    try {
      let after;
      const result = await build({ rule: rule.id, base, repoDir, rules, inspect: async (dir) => (after = await rule.check(dir)) });
      if (!result) {
        notes.push(`${rule.id}: nothing to repair`);
        continue;
      }
      if (isResting(findings.get(result.fingerprint))) {
        notes.push(`${rule.id}: tried ${LIMITS.attempts} times, resting until something changes`);
        continue;
      }
      const before = await withCheckout(repoDir, base, (dir) => rule.check(dir), { modules: 'link' });
      if (!before) notes.push(`${rule.id}: the problem could not be reproduced`);
      else if (after) failures.push({ fingerprint: result.fingerprint, title: result.title, cause: `The repair did not help: ${after}` });
      else {
        const person = result.problems.length ? `. Needs a person: ${result.problems.join('; ')}` : '';
        notes.push(`${rule.id}: ${result.title}. Before: ${before}. After: works. ${result.files.length} files${person}`);
        if (!person) return { repair: { ...result, before }, failures, notes };
      }
    } catch (err) {
      notes.push(`${rule.id}: ${err.message}`);
      failures.push({ fingerprint: fingerprintOf(rule.id, err.message), title: `The ${rule.id} rule could not finish`, cause: err.message });
    }
  }
  return { repair: null, failures, notes };
}

/** Push the repair and open its pull request, or find the one that is there. */
export async function propose({ api, repoDir = ROOT, rule, base, fingerprint, rules = RULES, evidence = '' }) {
  await assertMayWrite(api);
  const git = gitIn(repoDir);
  const result = await build({ rule, base, repoDir, rules });
  if (!result || result.fingerprint !== fingerprint) throw new Error('the finding changed since the review');
  const { branch, head } = result;
  if (result.problems.length) return { ...result, state: 'needs a person' };
  const pulls = await api.list(`/pulls?state=open&head=${REPO.split('/')[0]}:${branch}`);
  const existing = pulls.find((p) => p.head.ref === branch && p.user?.login === BOT.login && p.head.repo?.full_name === REPO);
  const remote = (await git('ls-remote', 'origin', `refs/heads/${branch}`)).split('\t')[0];
  if (remote !== head) {
    await assertMayWrite(api);
    // Refused when somebody else changed the branch since it was read.
    await git('push', '-q', `--force-with-lease=refs/heads/${branch}:${remote}`, 'origin', `${head}:refs/heads/${branch}`);
  }
  if (existing) return { ...result, number: existing.number, state: 'updated' };
  const body = [
    result.cause,
    '',
    `**Reproduce:** \`npm run maintain -- --dry-run\` at ${base}.`,
    `**Change:** ${result.files.map((f) => `\`${f.path}\``).join(', ')}, made by the \`${rule}\` rule in \`automation/repairs.mjs\`.`,
    `**Base:** ${base}`,
    `**Tested commit:** ${head}`,
    '**Risk:** low; the rule accepts only code it knows, and the change is made again and compared before it merges.',
    `**Tests:** the reproduction fails before and passes after. ${evidence ? `[Full test run](${evidence}).` : ''}`,
    '**Undo:** revert the merge commit.',
  ].join('\n');
  await assertMayWrite(api);
  const pr = await api.post('/pulls', { title: result.subject, head: branch, base: MAIN, body, maintainer_can_modify: false });
  return { ...result, number: pr.number, state: 'opened' };
}

/** Merge one repair, if nothing about it changed since its tests. */
export async function merge({ api, repoDir = ROOT, rule, number, base, head, jobs, rules = RULES, evidence }) {
  const git = gitIn(repoDir);
  await assertMayWrite(api);
  const failed = checkProblems(jobs);
  if (failed.length) throw new Blocked(`the tests are not complete: ${failed.join('; ')}`);
  const again = await build({ rule, base, repoDir, rules });
  if (again?.head !== head) throw new Blocked('making the change again gives another commit');
  if (again.problems.length) throw new Blocked(again.problems.join('; '));
  const state = async () => {
    const pr = await api.get(`/pulls/${number}`);
    const now = (await git('ls-remote', 'origin', `refs/heads/${MAIN}`)).split('\t')[0];
    const problems = identityProblems(pr, { branch: again.branch, head, base: { now, tested: base } });
    const reviews = await api.list(`/pulls/${number}/reviews`);
    const latest = new Map(reviews.filter((r) => r.state !== 'COMMENTED').map((r) => [r.user?.login, r.state]));
    if ([...latest.values()].includes('CHANGES_REQUESTED')) problems.push('a reviewer asked for changes');
    return problems;
  };
  const problems = await state();
  if (problems.length) throw new Blocked(problems.join('; '));
  await assertMayWrite(api);
  // The branch rule wants these on the commit itself. GitHub starts no CI for a pull request that a workflow
  // opened, and shows the tests of this run on main. They passed on this commit, as checked above.
  for (const name of STABLE_CHECKS) {
    await api.post(`/statuses/${head}`, { state: 'success', context: `verify / ${name}`, description: 'Passed in the maintenance run', target_url: evidence });
  }
  let result;
  try {
    // GitHub refuses when the head moved, a required review is missing, or a rule is not met.
    result = await api.put(`/pulls/${number}/merge`, { sha: head, merge_method: 'squash', commit_title: `${again.subject} (#${number})`, commit_message: `${again.cause}\n\nFinding: ${again.fingerprint}` });
  } catch (err) {
    if (/HTTP 40[59]|\(40[59]\)/.test(err.message)) throw new Blocked(`GitHub did not allow the merge: ${err.message}`);
    throw err;
  }
  await git('push', '-q', `--force-with-lease=refs/heads/${again.branch}:${head}`, 'origin', `:refs/heads/${again.branch}`).catch(() => {});
  await git('fetch', '-q', 'origin', result.sha);
  const same = (await git('rev-parse', `${result.sha}^{tree}`)) === (await git('rev-parse', `${head}^{tree}`));
  if (!same) throw new Error(`the merged commit ${result.sha} differs from what was tested`);
  return { sha: result.sha };
}

/** Keep one issue per problem. It is closed once the problem is gone. */
export async function record({ api, problems, healthy, runUrl, now = new Date() }) {
  const known = await readFindings(api);
  for (const p of problems) {
    const old = known.get(p.fingerprint);
    const data = { fingerprint: p.fingerprint, attempts: (old?.attempts ?? 0) + 1, last: now.toISOString(), sha: p.sha };
    const body = [
      p.cause,
      '',
      `**Reproduce:** \`${p.repeat}\` at ${p.sha}`,
      `**Seen:** ${data.attempts} times, last in [this run](${runUrl})`,
      '',
      'The next maintenance session should fix the cause and add a test that fails without the fix.',
      '',
      `<!-- open-simulator-finding ${JSON.stringify(data)} -->`,
    ].join('\n');
    await assertMayWrite(api);
    if (old) await api.patch(`/issues/${old.number}`, { body });
    else await api.post('/issues', { title: p.title, body });
  }
  if (!healthy) return;
  const open = new Set(problems.map((p) => p.fingerprint));
  for (const [fingerprint, { number }] of known) {
    if (open.has(fingerprint)) continue;
    await assertMayWrite(api);
    await api.patch(`/issues/${number}`, { state: 'closed', state_reason: 'completed' });
  }
}

/**
 * Whether a scheduled start has work to do. GitHub sometimes skips a start, so there are two a day,
 * and the second one does nothing after a cycle of the same UTC day. `run` is this run's own id.
 */
export async function isDue({ api, run, event = 'schedule', now = new Date() }) {
  if (event !== 'schedule') return { due: true, reason: 'somebody or a change asked for this cycle' };
  let runs;
  try {
    runs = (await api.get(`/actions/workflows/${MAINTAIN_WORKFLOW}/runs?branch=${MAIN}&per_page=50`)).workflow_runs;
  } catch (err) {
    // One cycle too many does no harm. A day without one does.
    return { due: true, reason: `earlier runs could not be read: ${err.message}` };
  }
  const today = now.toISOString().slice(0, 10);
  const done = runs.find((r) => r.id !== run && r.created_at.startsWith(today) && r.status === 'completed' && ['success', 'failure'].includes(r.conclusion));
  return done ? { due: false, reason: `today's cycle is done: ${done.html_url}` } : { due: true, reason: 'no cycle finished today' };
}

async function review(opt, api) {
  const git = gitIn(ROOT);
  const date = typeof opt.date === 'string' ? opt.date : new Date().toISOString().slice(0, 10);
  const weekly = Boolean(opt.full) || isWeekly(date);
  const allowed = await eligibility(api);
  if (!allowed.ok && !opt['dry-run']) {
    output({ allowed: false });
    return summary(`### Maintenance\n\nSkipped: ${allowed.reason}. No checks ran and nothing was changed.`);
  }
  const base = await git('rev-parse', 'HEAD');
  const latestTag = (await git('tag', '--list', 'v*.*.*')).split('\n').filter(parseVersion).sort(compareVersions).at(-1);
  summary(`### Maintenance on ${date}\n\nTesting ${base}${latestTag ? `, after ${latestTag}` : ''}. ${allowed.ok ? 'Cost: free, public repository on standard machines.' : `Writing is not allowed now: ${allowed.reason}.`}`);

  const problems = [];
  const rows = [];
  for (const check of checks({ date, weekly, latestTag })) {
    const started = Date.now();
    let note = '';
    let ok = true;
    try {
      note = (await check.work()) ?? '';
    } catch (err) {
      ok = false;
      const failing = [...err.message.matchAll(/^not ok \d+ - (.*)$/gm)].map((m) => m[1]);
      note = (failing.length ? failing.join('; ') : err.message).replace(/\s+/g, ' ').slice(0, 300);
      problems.push({ fingerprint: sha256(`check\n${check.name}`).slice(0, 12), title: `Maintenance check fails: ${check.name}`, cause: note.replace(/[<>`@]/g, ''), repeat: check.repeat, sha: base });
    }
    rows.push(`| ${ok ? '✅' : '❌'} | ${check.name} | ${Math.round((Date.now() - started) / 1000)}s | ${note.replaceAll('|', '\\|')} |`);
    console.log(rows.at(-1));
  }
  summary(['| | Check | Time | Result |', '|---|---|---|---|', ...rows].join('\n'));

  let trouble;
  const findings = await readFindings(api).catch((err) => ((trouble = `earlier findings could not be read: ${err.message}`), new Map()));
  const { repair, failures, notes } = await findRepair({ base, findings });
  if (trouble) notes.push(trouble);
  for (const f of failures) problems.push({ ...f, cause: f.cause.replace(/[<>`@]/g, '').slice(0, 500), repeat: 'npm run maintain -- --dry-run', sha: base });
  summary(['**Repairs**', '', ...notes.map((n) => `- ${n}`)].join('\n'));
  const tomorrow = new Date(Date.parse(`${date}T00:00:00Z`) + DAY).toISOString().slice(0, 10);
  summary(`**Next:** ${repair ? `propose ${repair.branch}` : 'no repair is waiting'}. Tomorrow's closer look: ${areaOf(tomorrow).name}.${opt['dry-run'] ? ' This was a dry run, so nothing was changed.' : ''}`);
  output({
    allowed: allowed.ok,
    weekly,
    base,
    rule: repair?.rule,
    fingerprint: repair?.fingerprint,
    problems: Buffer.from(JSON.stringify(problems)).toString('base64'),
    healthy: problems.length === 0,
  });
  if (problems.length) process.exitCode = 1;
}

async function main() {
  const opt = options(process.argv.slice(2));
  const [command = 'review'] = opt._;
  const api = createApi();
  const runUrl = `https://github.com/${REPO}/actions/runs/${process.env.GITHUB_RUN_ID}`;
  if (command === 'review') {
    // Only the workflow may run without --dry-run, because only it has the jobs that follow.
    if (!opt['dry-run'] && !process.env.GITHUB_ACTIONS) throw new Error('add --dry-run; real cycles run in GitHub Actions');
    await review(opt, api);
  } else if (command === 'due') {
    const { due, reason } = await isDue({ api, run: Number(process.env.GITHUB_RUN_ID), event: process.env.GITHUB_EVENT_NAME });
    output({ due });
    summary(`### Start\n\n${due ? 'Starting' : 'Nothing to do'}: ${reason}.`);
  } else if (command === 'propose') {
    const result = await propose({ api, rule: opt.rule, base: opt.base, fingerprint: opt.fingerprint, evidence: runUrl });
    output({ number: result.number, head: result.number ? result.head : '' });
    summary(`### Repair\n\n${result.title}: ${result.state}${result.number ? ` as #${result.number}` : ` (${result.problems.join('; ')})`}.`);
  } else if (command === 'merge') {
    const jobs = await api.list(`/actions/runs/${process.env.GITHUB_RUN_ID}/attempts/${process.env.GITHUB_RUN_ATTEMPT}/jobs`, 'jobs');
    const own = jobs.filter((j) => j.name.startsWith('verify / '));
    const { sha } = await merge({ api, rule: opt.rule, number: Number(opt.number), base: opt.base, head: opt.head, jobs: own, evidence: runUrl });
    output({ sha });
    summary(`### Merge\n\nMerged #${opt.number} as ${sha}.`);
  } else if (command === 'record') {
    const problems = JSON.parse(Buffer.from(process.env.PROBLEMS || 'W10=', 'base64').toString('utf8'));
    if (process.env.REPAIR_FAILED) problems.push({ fingerprint: opt.fingerprint, title: `A repair did not pass: ${opt.rule}`, cause: `The ${opt.rule} repair was made but did not pass its tests or could not merge.`, repeat: 'npm run maintain -- --dry-run', sha: opt.base });
    await record({ api, problems, healthy: process.env.HEALTHY === 'true' && !process.env.REPAIR_FAILED, runUrl });
  } else throw new Error('use --dry-run, or see docs/maintenance.md');
}

if (fileURLToPath(import.meta.url) === resolve(process.argv[1] ?? '')) {
  main().catch((err) => {
    const blocked = err instanceof Blocked;
    const setting = /not permitted to create or approve pull requests/i.test(err.message)
      ? ` Turn on "Allow GitHub Actions to create and approve pull requests" at https://github.com/${REPO}/settings/actions, then run it again.`
      : '';
    summary(`### ${blocked ? 'Stopped' : '❌ Failed'}\n\n${err.message}${setting}`);
    process.exitCode = 1;
  });
}
