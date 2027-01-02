import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { BOT, REPO } from '../../automation/config.mjs';

const root = new URL('../..', import.meta.url).pathname.replace(/\/$/, '');
const IDENTITY = { GIT_AUTHOR_NAME: 'Dev', GIT_AUTHOR_EMAIL: 'dev@example.com', GIT_COMMITTER_NAME: 'Dev', GIT_COMMITTER_EMAIL: 'dev@example.com' };
const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8', env: { ...process.env, ...IDENTITY } }).trimEnd();

/**
 * A disposable copy of this repository with its own remote, released once as
 * v1.0.0, and a GitHub that lives in memory. Nothing here can reach the real one.
 */
export function fakeRepo(t, { files = {} } = {}) {
  const parent = mkdtempSync(join(tmpdir(), 'os-sandbox-'));
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const [origin, dir] = [join(parent, 'origin.git'), join(parent, 'repo')];
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin]);
  execFileSync('git', ['init', '-q', '-b', 'main', dir]);
  for (const path of ['.github', '.gitignore', 'LICENSE', 'README.md', 'action.yml', 'automation', 'bin', 'examples', 'flow.schema.json', 'package.json', 'package-lock.json', 'src', 'templates']) {
    cpSync(join(root, path), join(dir, path), { recursive: true });
  }
  symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'));
  const write = (changes) => {
    for (const [path, content] of Object.entries(changes)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      if (content === null) rmSync(join(dir, path));
      else writeFileSync(join(dir, path), content);
    }
  };
  /** Commit to main and push, as a merged pull request would. */
  const land = (message, changes) => {
    git(dir, 'fetch', '-q', 'origin');
    git(dir, 'reset', '-q', '--hard', 'origin/main');
    write(changes);
    git(dir, 'add', '-A');
    git(dir, 'commit', '-q', '--allow-empty', '-m', message);
    git(dir, 'push', '-q', 'origin', 'HEAD:main');
    return git(dir, 'rev-parse', 'HEAD');
  };
  git(dir, 'remote', 'add', 'origin', origin);
  write(files);
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'First release');
  git(dir, 'tag', 'v1.0.0');
  git(dir, 'push', '-q', 'origin', 'main', 'v1.0.0');

  const state = {
    repo: { full_name: REPO, private: false, visibility: 'public', archived: false, default_branch: 'main' },
    releases: [{ id: 1, tag_name: 'v1.0.0', draft: false, prerelease: false, body: '', html_url: 'release/v1.0.0' }],
    assets: [],
    pulls: [],
    issues: [],
    reviews: [],
    /** Results on a commit, as `{commit: Set of names}`. The branch rule wants `requiredChecks`. */
    statuses: {},
    requiredChecks: [],
    writes: [],
    /** Fail the write with this number, as if the job was stopped there. */
    stopAt: Infinity,
    id: 1,
  };
  const remote = (ref) => execFileSync('git', ['-C', origin, 'rev-parse', '-q', '--verify', ref], { encoding: 'utf8' }).trim();
  const missing = (path) => {
    throw new Error(`gh: Not Found (HTTP 404) ${path}`);
  };
  const wrote = (what) => {
    state.writes.push(what);
    if (state.writes.length >= state.stopAt) {
      state.stopAt = Infinity;
      throw new Error('the job was stopped');
    }
  };

  const api = {
    async get(path) {
      let m;
      if (path === '') return structuredClone(state.repo);
      if (path.startsWith('/contents/')) {
        const file = path.match(/^\/contents\/([^?]+)/)[1];
        return { content: Buffer.from(git(origin, 'show', `main:${file}`)).toString('base64') };
      }
      if ((m = path.match(/^\/releases\/tags\/(.+)$/))) return structuredClone(state.releases.find((r) => r.tag_name === m[1] && !r.draft) ?? missing(path));
      if ((m = path.match(/^\/releases\/(\d+)$/))) return structuredClone(state.releases.find((r) => r.id === Number(m[1])) ?? missing(path));
      if ((m = path.match(/^\/pulls\/(\d+)$/))) {
        const pr = state.pulls.find((p) => p.number === Number(m[1])) ?? missing(path);
        return structuredClone({ ...pr, head: { ...pr.head, sha: pr.head.sha ?? remote(`refs/heads/${pr.head.ref}`) } });
      }
      return missing(path);
    },
    async list(path) {
      const [route] = path.split('?');
      let m;
      if (route === '/releases') return structuredClone(state.releases);
      if ((m = route.match(/^\/releases\/(\d+)\/assets$/))) return state.assets.filter((a) => a.release === Number(m[1])).map(({ data, ...a }) => a);
      if (route === '/pulls') return structuredClone(state.pulls.filter((p) => p.state === 'open'));
      if (/^\/pulls\/\d+\/reviews$/.test(route)) return structuredClone(state.reviews);
      if (route === '/issues') return structuredClone(state.issues.filter((i) => i.state === 'open'));
      return missing(path);
    },
    async post(path, body) {
      let made;
      if (path === '/releases') state.releases.push((made = { id: ++state.id, html_url: `release/${body.tag_name}`, ...body }));
      else if (path === '/pulls') {
        made = { number: ++state.id, state: 'open', draft: false, user: { login: BOT.login }, title: body.title, body: body.body, head: { ref: body.head, repo: { full_name: REPO } }, base: { ref: body.base } };
        state.pulls.push(made);
      } else if (path === '/issues') state.issues.push((made = { number: ++state.id, state: 'open', user: { login: BOT.login }, ...body }));
      else if (path.startsWith('/statuses/')) {
        made = body;
        if (body.state === 'success') (state.statuses[path.slice('/statuses/'.length)] ??= new Set()).add(body.context);
      } else missing(path);
      wrote(`POST ${path}`);
      return structuredClone(made);
    },
    async patch(path, body) {
      const [, kind, id] = path.match(/^\/(releases|issues)\/(\d+)$/) ?? missing(path);
      const item = state[kind].find((r) => (r.id ?? r.number) === Number(id));
      Object.assign(item, body);
      wrote(`PATCH ${path}`);
      return structuredClone(item);
    },
    async put(path, body) {
      const number = Number(path.match(/^\/pulls\/(\d+)\/merge$/)?.[1] ?? missing(path));
      const pr = state.pulls.find((p) => p.number === number);
      const head = remote(`refs/heads/${pr.head.ref}`);
      if (head !== body.sha) throw new Error('gh: Head branch was modified (HTTP 409)');
      if (state.reviewRequired) throw new Error('gh: At least 1 approving review is required (HTTP 405)');
      const waiting = state.requiredChecks.filter((name) => !state.statuses[head]?.has(name));
      if (waiting.length) throw new Error(`gh: ${waiting.length} of ${state.requiredChecks.length} required status checks are expected (HTTP 405)`);
      const args = ['commit-tree', `${head}^{tree}`, '-p', 'main', '-m', `${body.commit_title}\n\n${body.commit_message}`];
      const sha = git(origin, ...args);
      git(origin, 'update-ref', 'refs/heads/main', sha);
      pr.state = 'closed';
      wrote(`PUT ${path}`);
      return { merged: true, sha };
    },
    async delete(path) {
      const id = Number(path.match(/^\/releases\/assets\/(\d+)$/)?.[1] ?? missing(path));
      state.assets = state.assets.filter((a) => a.id !== id);
      wrote(`DELETE ${path}`);
    },
    async upload(release, name, data) {
      if (state.assets.some((a) => a.release === release && a.name === name)) throw new Error('already exists (HTTP 422)');
      state.assets.push({ id: ++state.id, release, name, state: 'uploaded', data: Buffer.from(data) });
      wrote(`UPLOAD ${name}`);
    },
    async download(id) {
      return state.assets.find((a) => a.id === id).data;
    },
  };
  /** Refs on the remote, as `{name: commit}`. */
  const refs = () => Object.fromEntries(git(origin, 'for-each-ref', '--format=%(refname) %(objectname)').split('\n').map((l) => l.split(' ')));
  const checkout = (commit) => (git(dir, 'fetch', '-q', '--tags', '--force', 'origin'), git(dir, 'checkout', '-q', '--force', commit));
  const read = (path) => readFileSync(join(dir, path), 'utf8');
  return { dir, origin, state, api, land, refs, checkout, read, git: (...args) => git(dir, ...args), scratch: join(parent, 'scratch') };
}
