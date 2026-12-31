import { spawn } from 'node:child_process';
import { networkInterfaces } from 'node:os';
import { toAddress } from './drivers/address.js';
import { CancelledError, UsageError } from './errors.js';
import { sleep } from './exec.js';

/** A build that comes before the start takes a while. */
const START_TIME = 180_000;
/** How long a server may take to end by itself. */
const END_TIME = 5_000;
const LAST_LINES = 15;
// An Android emulator calls the computer it runs on 10.0.2.2.
const EMULATOR_HOST = '10.0.2.2';
const HERE = /^(localhost|.+\.localhost|127(\.\d+){3}|0\.0\.0\.0|\[::1\])$/;

/** Where the servers of this computer are that the steps open or ask, without the paths. */
export function localServers(steps) {
  // A real phone calls this computer by its address in the network.
  const own = new Set(Object.values(networkInterfaces()).flat().map(({ address }) => address));
  const found = steps.flatMap(({ action, url }) => {
    if (!['open', 'request'].includes(action) || typeof url !== 'string') return [];
    let address;
    try {
      address = new URL(toAddress(url));
    } catch {
      return []; // such as one with a name that an earlier step fills in
    }
    if (address.hostname === EMULATOR_HOST) address.hostname = '127.0.0.1';
    return /^https?:$/.test(address.protocol) && (HERE.test(address.hostname) || own.has(address.hostname)) ? [address.origin] : [];
  });
  return [...new Set(found)];
}

/** What the server at this address answers: nothing, `error 503` or `ready`. */
async function stateOf(address, signal) {
  try {
    const { status, body } = await fetch(address, { redirect: 'manual', signal: AbortSignal.any([signal, AbortSignal.timeout(5_000)]) });
    await body?.cancel();
    return status < 500 ? 'ready' : `error ${status}`;
  } catch (err) {
    // A certificate of one's own is a matter for the browser. The server is there.
    return /CERT|SELF_SIGNED|TLS|ERR_SSL/.test(err.cause?.code ?? '') ? 'ready' : undefined;
  }
}

/**
 * Start a server with a command of the user, and wait until it answers at every address.
 * Returns `{last, stop}`: the last lines that it wrote, and what ends it with everything it started.
 * With `reuse`, a server that answers there already is taken, and left running.
 */
export async function startServer(command, addresses, { signal, log = () => {}, time = START_TIME, reuse = false }) {
  if (!addresses.length) throw new UsageError('--start waits until your server answers, and no step says where. Open its address in the flow, such as open: http://localhost:3000');
  const waiting = new Map();
  for (const address of addresses) if (!(await stateOf(address, signal))) waiting.set(address, undefined);
  if (!waiting.size && reuse) {
    log(`Using the server that already answers at ${addresses.join(' and ')}`);
    return { last: () => '', stop: async () => {} };
  }
  // It could be another app, or an older version of this one.
  if (!waiting.size) throw new UsageError(`a server answers at ${addresses.join(' and ')} already. Stop it, or leave out --start to test that one`);
  if (signal.aborted) throw new CancelledError('cancelled');

  const inGroup = process.platform !== 'win32';
  log(`Starting: ${command}`);
  const child = spawn(command, { shell: true, detached: inGroup, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, BROWSER: 'none' } });
  let written = '';
  for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', (text) => (written = (written + text).slice(-8_000)));
  const ended = new Promise((done) => child.once('error', done).once('close', done));
  let code;
  child.once('error', (err) => (code = err.message)).once('exit', (number, name) => (code = number ?? name));
  const last = () => written.replace(/\x1b\[[\d;?]*[A-Za-z]/g, '').trimEnd().split(/\r?\n/).slice(-LAST_LINES).join('\n');
  const send = (name) => {
    try {
      if (inGroup) process.kill(-child.pid, name);
      else spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' }).on('error', () => child.kill());
    } catch {
      // Nothing of it is left.
    }
  };
  const stop = async () => {
    if (!child.pid) return;
    send('SIGTERM');
    const late = setTimeout(() => send('SIGKILL'), END_TIME);
    // What a server left running can keep its output open, and must not keep this program.
    let enough;
    await Promise.race([ended, new Promise((done) => (enough = setTimeout(done, END_TIME + 1_000)))]);
    clearTimeout(enough);
    clearTimeout(late);
    child.stdout.destroy();
    child.stderr.destroy();
  };
  const failed = (reason) => new Error(`${reason}${last() ? `. The last it wrote:\n${last()}` : ', and it wrote nothing'}`);

  try {
    const started = Date.now();
    while (waiting.size) {
      for (const address of waiting.keys()) {
        const state = await stateOf(address, signal);
        if (state === 'ready') waiting.delete(address);
        else waiting.set(address, state);
      }
      if (signal.aborted) throw new CancelledError('cancelled');
      if (!waiting.size) break;
      // One that ends well may have left a server running, as "docker compose up -d" does.
      if (code !== undefined && code !== 0) throw failed(`"${command}" ended (${code}) before the server answered`);
      if (Date.now() - started >= time) {
        const [address, state] = [...waiting][0];
        throw failed(`"${command}" did not bring up ${address} within ${Math.round(time / 1000)} s${state ? `; it answers with ${state}` : ''}`);
      }
      await sleep(250, signal);
    }
    log(`Ready: ${addresses.join(', ')} after ${((Date.now() - started) / 1000).toFixed(1)}s`);
    return { last, stop };
  } catch (err) {
    await stop();
    throw err;
  }
}
