import { BOT, BRANCH_PREFIX, isProtected, LIMITS, MAIN, PAUSE_FILE, REPO, STABLE_CHECKS } from './config.mjs';

/** Stops an operation without being a failure of the product: paused, not free, or not allowed. */
export class Blocked extends Error {}

/** Whether work here is free and wanted. Anything unclear counts as no. */
export async function eligibility(api) {
  let repo;
  try {
    repo = await api.get('');
  } catch (err) {
    return { ok: false, reason: `the repository could not be read, so its cost is unknown (${err.message})` };
  }
  if (repo.full_name !== REPO) return { ok: false, reason: `this is ${repo.full_name}, not ${REPO}` };
  if (repo.private !== false || repo.visibility !== 'public') return { ok: false, reason: 'the repository is not public, so GitHub would charge for machines' };
  if (repo.archived) return { ok: false, reason: 'the repository is archived' };
  if (repo.default_branch !== MAIN) return { ok: false, reason: `the default branch is ${repo.default_branch}, not ${MAIN}` };
  let pause;
  try {
    const file = await api.get(`/contents/${PAUSE_FILE}?ref=${MAIN}`);
    pause = JSON.parse(Buffer.from(file.content, 'base64').toString('utf8'));
  } catch (err) {
    return { ok: false, reason: `the pause switch ${PAUSE_FILE} could not be read (${err.message})` };
  }
  if (pause.paused !== false) return { ok: false, paused: true, reason: `automation is paused in ${PAUSE_FILE}${pause.reason ? `: ${pause.reason}` : ''}` };
  return { ok: true };
}

/** Called again right before every change to GitHub. */
export async function assertMayWrite(api) {
  const { ok, reason } = await eligibility(api);
  if (!ok) throw new Blocked(reason);
}

/** Why a change may not merge by itself. An empty list means it may. `files` is `[{path, added, removed}]`. */
export function mergeProblems(files, { lockfileChecked = false } = {}) {
  const problems = [];
  if (!files.length) problems.push('it changes nothing');
  for (const { path } of files) if (isProtected(path)) problems.push(`${path} is protected`);
  if (files.some((f) => f.added === null)) problems.push('it changes a binary file');
  if (files.length > LIMITS.files) problems.push(`it changes ${files.length} files, more than ${LIMITS.files}`);
  const counted = files.filter((f) => !(lockfileChecked && f.path === 'package-lock.json'));
  const lines = counted.reduce((sum, f) => sum + f.added + f.removed, 0);
  if (lines > LIMITS.lines) problems.push(`it changes ${lines} lines, more than ${LIMITS.lines}`);
  if (!lockfileChecked && files.some((f) => /^package(-lock)?\.json$/.test(f.path))) problems.push('it changes dependencies without the dependency check');
  return problems;
}

/** Why a pull request is not the one this automation made. Names and labels prove nothing, so commits decide. */
export function identityProblems(pr, { branch, head, base }) {
  const problems = [];
  if (pr.state !== 'open') problems.push(`it is ${pr.state}`);
  if (pr.draft) problems.push('it is a draft');
  if (pr.user?.login !== BOT.login) problems.push(`it was opened by ${pr.user?.login}`);
  if (pr.head?.repo?.full_name !== REPO) problems.push('it comes from another repository');
  if (pr.head?.ref !== branch || !branch.startsWith(BRANCH_PREFIX)) problems.push(`its branch is ${pr.head?.ref}`);
  if (pr.head?.sha !== head) problems.push('its commit changed after it was tested');
  if (pr.base?.ref !== MAIN) problems.push(`it targets ${pr.base?.ref}`);
  if (base.now !== base.tested) problems.push(`${MAIN} moved after it was tested`);
  return problems;
}

/** Why the checks of a workflow run are not enough. A check that is missing or was skipped is a problem too. */
export function checkProblems(jobs, required = STABLE_CHECKS) {
  return required.flatMap((name) => {
    // Jobs of a reusable workflow are called "caller / job".
    const found = jobs.filter((j) => j.name === name || j.name.endsWith(` / ${name}`));
    if (!found.length) return [`${name} did not run`];
    return found.filter((j) => j.conclusion !== 'success').map((j) => `${name} ended with ${j.conclusion ?? j.status}`);
  });
}

/** `git diff --numstat` as data. */
export const parseNumstat = (text) =>
  text.split('\n').filter(Boolean).map((line) => {
    const [added, removed, path] = line.split('\t');
    return { path, added: added === '-' ? null : Number(added), removed: removed === '-' ? null : Number(removed) };
  });
