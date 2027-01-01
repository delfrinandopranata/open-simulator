import { chmod, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { strToU8, zipSync } from 'fflate';

export const PNG = Uint8Array.from(Buffer.from('\x89PNG\r\n\x1a\nfake', 'latin1'));
export const goodReport = (extra = {}) => ({ ok: true, target: 'ios', device: 'iPhone 17, iOS 26.5', steps: [{ action: 'home', ok: true, ms: 1 }], finalScreenshot: 'final.png', ...extra });
export const zipOf = (report, files = { 'final.png': PNG }) => zipSync({ 'report.json': strToU8(typeof report === 'string' ? report : JSON.stringify(report)), ...files });

/**
 * Put a stand-in `gh` on PATH that answers like GitHub and logs each call.
 * `artifact` and `blob` are the zips of the two ways a report comes back.
 */
export async function fakeGitHub(t, options = {}) {
  const { isPrivate = false, artifact = zipOf(goodReport()), blob = null, run = {}, jobs = [], decoys = 0, failFirst = 0, neverDone = false, refuse, notes = [], title = 'x' } = options;
  const dir = await mkdtemp(join(tmpdir(), 'os-gh-'));
  if (artifact) await writeFile(join(dir, 'artifact.zip'), artifact);
  if (blob) await writeFile(join(dir, 'blob.zip'), blob);
  const settings = JSON.stringify({ dir, isPrivate, run, jobs, decoys, failFirst, neverDone, refuse, notes, title, hasArtifact: Boolean(artifact), hasBlob: Boolean(blob) });
  await writeFile(
    join(dir, 'gh'),
    `#!${process.execPath}
const fs = require('node:fs');
const s = ${settings};
const [, , , , method, path] = process.argv;
const log = s.dir + '/calls';
const before = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\\n').length - 1 : 0;
fs.appendFileSync(log, method + ' ' + path + '\\n');
if (before < s.failFirst) { console.error('gh: Bad gateway (HTTP 502)'); process.exit(1); }
const out = (v) => process.stdout.write(JSON.stringify(v));
const [route, query = ''] = path.split('?');
const page = Number(new URLSearchParams(query).get('page') ?? 1);
const paged = (all) => all.slice((page - 1) * 100, page * 100);
const jobs = [...s.jobs, ...(s.hasBlob ? [{ id: 7, name: 'deliver', conclusion: 'success' }] : [])];
const dir = require('node:path').join(s.dir, 'asked');
// Each run that was asked for by a dispatch, the first with the id 2.
const asked = () => (fs.existsSync(dir) ? fs.readdirSync(dir).sort() : []).map((file) => JSON.parse(fs.readFileSync(dir + '/' + file)).inputs.request_id);
const requested = () => fs.existsSync(s.dir + '/body')
  ? JSON.parse(fs.readFileSync(s.dir + '/body')).inputs.request_id
  : JSON.parse(fs.readFileSync('.open-simulator/run.json')).request_id;
const ours = (id, at = 0) => ({ id: 2 + at, display_title: s.title + ' ' + id, event: fs.existsSync(s.dir + '/body') ? 'workflow_dispatch' : 'push', path: '.github/workflows/open-simulator.yml', status: s.neverDone && !fs.existsSync(s.dir + '/done') ? 'in_progress' : 'completed', conclusion: 'success', html_url: 'u', run_attempt: 1, created_at: '2026-01-01T00:00:00Z', ...s.run });
if (route.endsWith('/dispatches')) {
  const body = fs.readFileSync(0);
  if (s.refuse && JSON.stringify(JSON.parse(body)).includes(s.refuse)) { console.error('gh: Server had a problem (HTTP 422)'); process.exit(1); }
  fs.writeFileSync(s.dir + '/body', body);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(dir + '/' + String(asked().length).padStart(3, '0'), body);
}
else if (/\\/issues\\/(\\d+\\/)?comments/.test(route)) {
  // comments.json holds what the pull request has.
  const file = s.dir + '/comments.json';
  const all = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : [];
  if (s.refuse === 'comments' && method !== 'GET') { console.error('gh: Resource not accessible by integration (HTTP 403)'); process.exit(1); }
  if (method === 'GET') out(paged(all));
  else {
    const { body } = JSON.parse(fs.readFileSync(0));
    const old = method === 'PATCH' && all.find((c) => c.id === Number(route.split('/').at(-1)));
    const comment = old || { id: all.length + 1, html_url: 'https://github.com/c/' + (all.length + 1), user: { type: 'Bot' }, author_association: 'NONE' };
    comment.body = body;
    if (!old) all.push(comment);
    fs.writeFileSync(file, JSON.stringify(all));
    out(comment);
  }
}
else if (route.endsWith('/cancel')) out({});
else if (route.endsWith('/zip')) {
  const own = s.dir + '/artifact-' + route.split('/').at(-2) + '.zip';
  process.stdout.write(fs.readFileSync(fs.existsSync(own) ? own : s.dir + '/artifact.zip'));
}
else if (route.endsWith('/jobs')) out({ jobs: paged(jobs) });
else if (route.endsWith('/check-runs/7/annotations')) out(page === 1 ? [{ title: 'open-simulator-report', message: 'a'.repeat(40) }] : []);
else if (route.endsWith('/annotations')) out(page === 1 ? s.notes : []);
else if (route.includes('/git/blobs/')) out({ content: fs.readFileSync(s.dir + '/blob.zip').toString('base64') });
else if (route.endsWith('/artifacts')) out({ artifacts: s.hasArtifact ? [{ id: 7 + Number(route.split('/').at(-2)), name: 'open-simulator' }] : [] });
else if (route.endsWith('/actions/runs')) {
  const id = requested();
  const others = Array.from({ length: s.decoys }, (_, i) => ({ id: 100 + i, display_title: 'other', status: 'completed' }));
  // The same id from another workflow must not be taken for ours.
  out({ workflow_runs: paged([...others, { ...ours(id), id: 1, path: '.github/workflows/evil.yml' }, ...(asked().length ? asked().map(ours) : [ours(id)])]) });
} else if (/\\/actions\\/runs\\/\\d+$/.test(route)) { const at = Number(route.split('/').at(-1)) - 2; out(ours(asked()[at] ?? requested(), at)); }
else out({ private: s.isPrivate, default_branch: 'main' });
`,
  );
  await chmod(join(dir, 'gh'), 0o755);
  const saved = { PATH: process.env.PATH, OPEN_SIMULATOR_POLL_MS: process.env.OPEN_SIMULATOR_POLL_MS, OPEN_SIMULATOR_RETRY_MS: process.env.OPEN_SIMULATOR_RETRY_MS };
  Object.assign(process.env, { PATH: dir + delimiter + process.env.PATH, OPEN_SIMULATOR_POLL_MS: '5', OPEN_SIMULATOR_RETRY_MS: '5' });
  t.after(() => {
    for (const [name, value] of Object.entries(saved)) if (value === undefined) delete process.env[name]; else process.env[name] = value;
  });
  return dir;
}
