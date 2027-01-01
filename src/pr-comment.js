/** The result of a run as one comment on the pull request, which each later run replaces. */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CloudError, UsageError } from './errors.js';
import { github } from './github.js';
import { readJunit } from './junit.js';

/** GitHub takes up to 65,536 characters. */
const LIMIT = 60_000;
const MAX_LINES = 12;
const MAY_WRITE = ['OWNER', 'MEMBER', 'COLLABORATOR'];

const html = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
/** Words of an app as they are: no Markdown, no links, and an @name in them tells nobody. */
const plain = (lines) => `<pre>${html(lines.join('\n').replace(/\n{2,}/g, '\n'))}</pre>`;
const shortened = (text) => {
  const lines = text.split('\n').filter(Boolean);
  return [...lines.slice(0, MAX_LINES), ...(lines.length > MAX_LINES ? [`... and ${lines.length - MAX_LINES} more lines in the report`] : [])].map((line) => (line.length > 400 ? `${line.slice(0, 400)}...` : line));
};

const code = (s) => `\`${String(s).replace(/[`\r\n]/g, '')}\``;
const keyOf = ({ name, device }) => `${name}\n${device}`;

/** The result of an earlier run, which `dir` keeps as its junit.xml, and in from.txt the branch and the commit. */
async function readBefore(dir) {
  const tests = await readJunit(dir);
  if (!tests) return undefined;
  const [branch, sha] = (await readFile(join(dir, 'from.txt'), 'utf8').catch(() => '')).split('\n');
  return { tests, branch, sha };
}

/** The text of the comment. `tests` is what `readJunit` returns, or undefined when the run left no result, and `before` what `readBefore` does. */
export function commentOf(tests, { marker, job, report, sha, before }) {
  const passed = tests?.filter((t) => t.state === 'passed') ?? [];
  const others = tests?.filter((t) => t.state !== 'passed') ?? [];
  const shaky = passed.filter((t) => t.tries);
  const title = !tests ? '❌ open-simulator: no result' : `${others.length ? '❌' : '✅'} open-simulator: ${passed.length} of ${tests.length} ${tests.length === 1 ? 'flow' : 'flows'} passed`;
  const links = [report && `[Report with pictures](${report})`, job && `[Job](${job})`, sha && `Commit ${sha.slice(0, 7)}`].filter(Boolean).join(' · ');
  const end = `\n${links}\n`;
  let text = `${marker}\n### ${title}\n\n`;
  if (!tests) text += 'The run ended before a flow did. The job says why.\n\n';
  const earlier = new Map(before?.tests.map((t) => [keyOf(t), t.state]));
  const was = (t) => earlier.get(keyOf(t));
  const where = before?.branch ? `on ${code(before.branch)}` : 'in the earlier run';
  const failed = others.filter((t) => t.state === 'failed');
  const old = failed.filter((t) => was(t) === 'failed');
  const fresh = failed.filter((t) => was(t) === 'passed');
  const repaired = passed.filter((t) => was(t) === 'failed');
  const facts = [fresh.length && `**${fresh.length} passed ${where} and ${fresh.length === 1 ? 'fails' : 'fail'} here**`, old.length && `${old.length} failed ${where} too`, repaired.length && `${repaired.length} failed ${where} and ${repaired.length === 1 ? 'passes' : 'pass'} here`].filter(Boolean);
  if (facts.length) text += `${facts.join(' · ')}${before.sha ? ` (compared with commit ${before.sha.slice(0, 7)})` : ''}\n\n`;
  // What this pull request may have broken comes first.
  others.sort((a, b) => old.includes(a) - old.includes(b));
  const note = (t) => (old.includes(t) ? `Failed ${where} too:\n\n` : fresh.includes(t) ? `Passed ${where}:\n\n` : '');
  let left = 0;
  const add = (more) => {
    if (text.length + more.length + end.length + 100 < LIMIT) text += more;
    else left++;
  };
  for (const t of others) {
    const { name, device, message, state } = t;
    add(`${note(t)}${plain([`${name} on ${device}`, ...(state === 'skipped' ? ['Not started'] : shortened(message))])}\n\n`);
  }
  for (const { name, device, tries } of shaky) add(`🔁 Passed only on a later try:\n\n${plain([`${name} on ${device}`, ...shortened(tries)])}\n\n`);
  if (left) text += `The report shows ${left} more.\n\n`;
  if (passed.length) add(`<details><summary>Passed: ${passed.length}</summary>\n\n${plain(passed.map(({ name, device, seconds }) => `${name} on ${device}, ${seconds.toFixed(1)}s`))}\n\n</details>\n`);
  return text + end;
}

/** The pull request that this job of GitHub Actions runs for, or undefined. */
async function pullRequest(env) {
  if (!env.GITHUB_EVENT_PATH || !env.GITHUB_REPOSITORY) throw new UsageError('comment works in a job of GitHub Actions only, which knows its pull request');
  const event = JSON.parse(await readFile(env.GITHUB_EVENT_PATH, 'utf8'));
  return event.pull_request && { number: event.pull_request.number, sha: event.pull_request.head?.sha };
}

/**
 * Write the result in `dir` on the pull request. `before` is the folder with an earlier result to compare with.
 * Returns `{url, state}`, or undefined when the job runs for none.
 */
export async function commentOnPullRequest(dir, { before, env = process.env, signal } = {}) {
  const pr = await pullRequest(env);
  if (!pr) return undefined;
  const repo = `repos/${env.GITHUB_REPOSITORY}`;
  // Two jobs of one pull request, such as iOS and Android, have a comment each.
  const key = [env.GITHUB_WORKFLOW, env.GITHUB_JOB, env.OPEN_SIMULATOR_COMMENT].filter(Boolean).join('/').replace(/[^\w ./-]+|--+/g, '-');
  const marker = `<!-- open-simulator: ${key} -->`;
  const body = commentOf(await readJunit(dir), {
    marker,
    before: before && (await readBefore(before)),
    sha: pr.sha,
    report: env.OPEN_SIMULATOR_REPORT_URL,
    job: env.GITHUB_RUN_ID && `${env.GITHUB_SERVER_URL ?? 'https://github.com'}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}`,
  });
  try {
    let old;
    for (let page = 1; !old; page++) {
      const comments = await github('GET', `${repo}/issues/${pr.number}/comments?per_page=100&page=${page}`, { signal });
      // Anybody can write the first line of ours, so theirs stays as it is.
      old = comments.find((c) => c.body?.startsWith(marker) && (c.user?.type === 'Bot' || MAY_WRITE.includes(c.author_association)));
      if (comments.length < 100) break;
    }
    const { html_url: url } = old ? await github('PATCH', `${repo}/issues/comments/${old.id}`, { body: { body }, signal }) : await github('POST', `${repo}/issues/${pr.number}/comments`, { body: { body }, signal });
    return { url, state: old ? 'updated' : 'created' };
  } catch (err) {
    if (/not accessible by integration|\b403\b/i.test(err.message)) {
      throw new CloudError('this job may not comment on the pull request. Add "permissions: { contents: read, pull-requests: write }" to it. For a pull request from a fork or from Dependabot, GitHub allows no comment', { cause: err });
    }
    throw err;
  }
}
