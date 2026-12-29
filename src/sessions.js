import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

/**
 * Sign-ins that one flow keeps for the next ones. A file here opens the account without a password, so it lies in the
 * home folder, for this person only: never in the project, where it could be committed, nor in the report.
 */
const folder = () => {
  const project = createHash('sha256').update(process.cwd()).digest('hex').slice(0, 16);
  return join(process.env.XDG_STATE_HOME || join(homedir(), '.local', 'state'), 'open-simulator', 'sessions', project);
};
const fileOf = (name) => join(folder(), `${name}.json`);

export async function keepSession(name, state) {
  await mkdir(folder(), { recursive: true, mode: 0o700 });
  // Flows can run at the same time, and none may read half a file.
  const part = `${fileOf(name)}.${process.pid}-${Date.now()}`;
  await writeFile(part, JSON.stringify({ at: Date.now(), state }), { mode: 0o600 });
  await rename(part, fileOf(name));
}

export async function readSession(name, now = Date.now()) {
  let kept;
  try {
    kept = JSON.parse(await readFile(fileOf(name), 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT') throw new Error(`the session "${name}" cannot be read. Run the flow with saveSession: ${name} again`, { cause: err });
    throw new Error(`no session "${name}" is kept for this folder on this computer. First run a flow that signs in and ends with saveSession: ${name}`);
  }
  const { cookies, origins } = kept.state;
  const dated = cookies.filter(({ expires }) => expires > 0);
  if (dated.length === cookies.length && cookies.length && !origins.length && dated.every(({ expires }) => expires * 1000 <= now)) {
    throw new Error(`the session "${name}" has ended: its cookies were valid until ${new Date(Math.max(...dated.map((c) => c.expires)) * 1000).toISOString()}. Run the flow with saveSession: ${name} again`);
  }
  return kept;
}

const MOST = 500; // a database can hold a whole shop

/** What in a session looks like a key to the account, so that a report can hide it. */
export function keysIn({ cookies, origins }) {
  const text = JSON.stringify([cookies.map((c) => c.value), origins]);
  return [...new Set(text.match(/[\w.~+=%-]{20,}/g))].filter((key) => /\d/.test(key)).slice(0, MOST);
}

export function ageOf(at, now = Date.now()) {
  const minutes = Math.round((now - at) / 60_000);
  if (minutes < 1) return 'just now';
  const [count, unit] = minutes < 60 ? [minutes, 'minute'] : minutes < 48 * 60 ? [Math.round(minutes / 60), 'hour'] : [Math.round(minutes / 1440), 'day'];
  return `${count} ${unit}${count === 1 ? '' : 's'} ago`;
}
