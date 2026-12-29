import { spawn } from 'node:child_process';
import { CancelledError, UnavailableError } from './errors.js';

/**
 * Run a program without a shell. Rejects on a non-zero exit unless `check` is false.
 * With `idle`, a program that prints nothing for that long counts as stuck. It is stopped with everything it started.
 * After `timeout` the error holds the last line it printed, which mostly says what it was waiting for.
 * With `sensitive`, the error leaves out the arguments and the output, which may hold what the user typed.
 * `safe` matches a message of the program that never holds it, and that part is kept.
 * `unsent` matches all that a program says when it could not even begin. The error then has the code "unsent", also without `check`.
 */
export function exec(cmd, args, { input, timeout = 60_000, check = true, binary = false, cwd, env, sensitive = false, safe, unsent, signal, idle } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new CancelledError('cancelled'));
    // A group of its own, so that what the program started can be stopped with it.
    const group = Boolean(idle) && process.platform !== 'win32';
    const child = spawn(cmd, args, { cwd, env: env ? { ...process.env, ...env } : process.env, detached: group });
    const kill = () => {
      try {
        if (group && child.pid) process.kill(-child.pid, 'SIGKILL');
        else child.kill('SIGKILL');
      } catch {
        child.kill('SIGKILL');
      }
    };
    const out = [];
    const err = [];
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      kill();
      // Something it started can go on and keep the output open.
      child.stdout.destroy();
      child.stderr.destroy();
    }, timeout);
    let stuck = false;
    let quiet;
    const heard = () => {
      if (!idle) return;
      clearTimeout(quiet);
      quiet = setTimeout(() => {
        stuck = true;
        kill();
      }, idle);
    };
    heard();
    const cancel = kill;
    signal?.addEventListener('abort', cancel, { once: true });
    child.stdout.on('data', (d) => (heard(), out.push(d)));
    child.stderr.on('data', (d) => (heard(), err.push(d)));
    child.on('error', (e) => {
      clearTimeout(timer);
      clearTimeout(quiet);
      reject(e.code === 'ENOENT' ? new UnavailableError(`${cmd} is not installed or not on PATH`) : e);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      clearTimeout(quiet);
      signal?.removeEventListener('abort', cancel);
      if (signal?.aborted) return reject(new CancelledError('cancelled'));
      const stdout = binary ? Buffer.concat(out) : Buffer.concat(out).toString();
      const stderr = Buffer.concat(err).toString();
      // The dots say that this is not the whole command.
      const short = [cmd, ...args.slice(0, 2), ...(args.length > 2 ? ['...'] : [])].join(' ');
      if (stuck) return reject(Object.assign(new Error(`${short} got stuck: no output for ${idle / 1000}s`), { code: 'stuck' }));
      if (timedOut) {
        const last = !sensitive && !binary && `${stderr}\n${stdout}`.trim().split(/[\r\n]+/).at(-1).slice(-300);
        return reject(new Error(`${sensitive ? cmd : short} timed out after ${timeout / 1000}s${last ? `. The last it said: ${last}` : ''}`));
      }
      if (code !== 0 && !stdout.length && unsent?.test(stderr.trim())) return reject(Object.assign(new Error(`${cmd} failed (exit ${code}): ${stderr.trim()}`), { code: 'unsent' }));
      if (check && code !== 0 && sensitive) {
        const reason = safe && stderr.match(safe)?.[0];
        return reject(new Error(`${cmd} failed (exit ${code})${reason ? `: ${reason}` : ''}`));
      }
      if (check && code !== 0) {
        const detail = (stderr.trim() || stdout.toString().trim()).slice(-800);
        return reject(new Error(`${cmd} ${args.join(' ')} failed (exit ${code}): ${detail}`));
      }
      resolve({ code, stdout, stderr });
    });
    // A program may exit before it reads its input; the exit code reports that.
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}

/** Wait, or reject as soon as `signal` aborts. */
export const sleep = (ms, signal) =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new CancelledError('cancelled'));
    const stop = () => {
      clearTimeout(timer);
      reject(new CancelledError('cancelled'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', stop);
      resolve();
    }, ms);
    signal?.addEventListener('abort', stop, { once: true });
  });
