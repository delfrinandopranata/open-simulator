import { isShipped } from './config.mjs';

export const parseVersion = (text) => {
  const m = String(text).match(/^v?(\d+)\.(\d+)\.(\d+)$/);
  return m && m.slice(1).map(Number);
};
export const compareVersions = (a, b) => {
  const [x, y] = [parseVersion(a), parseVersion(b)];
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
};

/** The types of Conventional Commits that this project uses. `feat` and `fix` are for what users get. */
export const TYPES = ['feat', 'fix', 'docs', 'perf', 'refactor', 'test', 'build', 'ci', 'style', 'chore', 'revert'];

/** What is wrong with the first line of a commit (https://www.conventionalcommits.org/en/v1.0.0/), or null. */
export function subjectProblem(subject) {
  const [, type, description] = /^(\w+)(?:\([^()\s][^()]*\))?!?: (\S.*)$/.exec(subject) ?? [];
  if (!description) return 'it has to look like "fix: close the list after a choice" or "feat(android)!: drop version 9"';
  if (!TYPES.includes(type)) return `"${type}" is not one of ${TYPES.join(', ')}`;
  return null;
}

/** The text of these footers. One may go on over several lines, up to an empty line or the next footer. */
function footers(message, tokens) {
  const found = [];
  let open = false;
  for (const line of message.split('\n')) {
    const footer = /^(BREAKING[ -]CHANGE|[A-Za-z][\w-]*)(?:: | #)(.*)$/.exec(line);
    if (footer) {
      open = tokens.test(footer[1]);
      if (open) found.push(footer[2].trim());
    } else if (!line.trim()) open = false;
    else if (open) found[found.length - 1] += ` ${line.trim()}`;
  }
  return found.filter(Boolean);
}

const LEVELS = ['none', 'patch', 'minor', 'major'];

/** How much one commit changes for users. What it changed counts more than what it is called. */
export function commitLevel({ subject, body = '', files }) {
  if (!files.some(isShipped)) return 'none';
  if (/^\w+(\([^)]*\))?!:/.test(subject) || /^BREAKING[ -]CHANGE:/m.test(body)) return 'major';
  if (/^feat(\([^)]*\))?:/i.test(subject)) return 'minor';
  return 'patch';
}

export const highestLevel = (levels) => LEVELS[Math.max(0, ...levels.map((l) => LEVELS.indexOf(l)))];

export function nextVersion(current, level) {
  const [major, minor, patch] = parseVersion(current);
  return { none: null, patch: `${major}.${minor}.${patch + 1}`, minor: `${major}.${minor + 1}.0`, major: `${major + 1}.0.0` }[level];
}

/** package.json changes that never reach users, such as scripts, do not count as shipped. */
const USER_FIELDS = ['name', 'bin', 'exports', 'main', 'type', 'files', 'engines', 'dependencies', 'optionalDependencies', 'peerDependencies', 'os', 'cpu'];
export const samePackage = (a, b) => USER_FIELDS.every((f) => JSON.stringify(a?.[f]) === JSON.stringify(b?.[f]));

/** Every commit after `from` up to `to`, oldest first, with the shipped files that really changed. */
export async function commitsBetween(git, from, to) {
  const ids = (await git('rev-list', '--reverse', '--no-merges', `${from}..${to}`)).split('\n').filter(Boolean);
  const commits = [];
  for (const sha of ids) {
    const [subject, ...rest] = (await git('show', '-s', '--format=%B', sha)).split('\n');
    let files = (await git('diff-tree', '-r', '--no-commit-id', '--name-only', '--root', '-z', sha)).split('\0').filter(Boolean);
    if (files.includes('package.json')) {
      const read = async (ref) => JSON.parse(await git('show', `${ref}:package.json`));
      const before = await read(`${sha}^`).catch(() => null);
      if (before && samePackage(before, await read(sha))) files = files.filter((f) => f !== 'package.json');
    }
    commits.push({ sha, subject, body: rest.join('\n').trim(), files });
  }
  return commits;
}

/** What to release for `from..to`: `{level, commits}`. Changes that cancel out release nothing. */
export async function releaseLevel(git, from, to) {
  const commits = await commitsBetween(git, from, to);
  const changed = (await git('diff', '--name-only', '-z', from, to)).split('\0').filter(Boolean);
  if (!changed.some(isShipped)) return { level: 'none', commits };
  return { level: highestLevel(commits.map(commitLevel)), commits };
}

const clean = (subject) => subject.replace(/^\w+(\([^)]*\))?!?:\s*/, '').replace(/^./, (c) => c.toUpperCase()).replace(/@/g, '@\u200b');

export function releaseNotes({ version, previous, source, commits, repo, evidence, digest }) {
  const shipped = commits.map((c) => ({ ...c, level: commitLevel(c) })).filter((c) => c.level !== 'none');
  const section = (title, level) => {
    const own = shipped.filter((c) => c.level === level);
    return own.length ? [`## ${title}`, '', ...own.map((c) => `- ${clean(c.subject)} (${c.sha.slice(0, 7)})`), ''] : [];
  };
  const migration = shipped.flatMap((c) => footers(c.body ?? '', /^(Migration|BREAKING[ -]CHANGE)$/).map((text) => `- ${text.replace(/@/g, '@\u200b')}`));
  const [major] = parseVersion(version);
  const breaking = shipped.some((c) => c.level === 'major');
  return [
    ...section('Breaking changes', 'major'),
    ...section('New', 'minor'),
    ...section('Fixed', 'patch'),
    '## Compatibility',
    '',
    breaking ? `This is a new major version. \`v${major - 1}\` keeps its last release.` : `Compatible with earlier ${major}.x versions.`,
    ...(migration.length ? ['', 'Worth checking when you upgrade:', '', ...migration] : []),
    '',
    'Android, Chrome, Firefox and WebKit are tested before every release. iOS is tested every week and when its code changes.',
    '',
    '## Install',
    '',
    '```bash',
    `npx -y github:${repo}#v${version} --version`,
    '```',
    '',
    `[All changes since v${previous}](https://github.com/${repo}/compare/v${previous}...v${version})`,
    '',
    `Built from ${source}. ${evidence ? `[Tests of this exact package](${evidence}).` : ''}`,
    ...(digest ? ['', `SHA-256 of the package: \`${digest}\``] : []),
    '',
  ].join('\n');
}
