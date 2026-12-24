import { spawn } from 'node:child_process';
import { CancelledError, UnavailableError } from './errors.js';

/**
 * Run a program without a shell. Rejects on a non-zero exit unless `check` is false.
 * With `sensitive`, the error leaves out the arguments and the output, which may hold what the user typed.
 * `safe` matches a message of the program that never holds it, and that part is kept.
 */
export function exec(cmd, args, { input, timeout = 60_000, check = true, binary = false, cwd, env, sensitive = false, safe, signal } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new CancelledError('cancelled'));
    const child = spawn(cmd, args, { cwd, env: env ? { ...process.env, ...env } : process.env });
    const out = [];
    const err = [];
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeout);
    const cancel = () => child.kill('SIGKILL');
    signal?.addEventListener('abort', cancel, { once: true });
    child.stdout.on('data', (d) => out.push(d));
    child.stderr.on('data', (d) => err.push(d));
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(e.code === 'ENOENT' ? new UnavailableError(`${cmd} is not installed or not on PATH`) : e);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      if (signal?.aborted) return reject(new CancelledError('cancelled'));
      const stdout = binary ? Buffer.concat(out) : Buffer.concat(out).toString();
      const stderr = Buffer.concat(err).toString();
      if (timedOut) return reject(new Error(`${sensitive ? cmd : [cmd, ...args.slice(0, 2)].join(' ')} timed out after ${timeout / 1000}s`));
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
