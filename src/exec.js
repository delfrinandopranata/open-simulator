import { spawn } from 'node:child_process';

/** Run a program without a shell. Rejects on a non-zero exit unless `check` is false. */
export function exec(cmd, args, { input, timeout = 60_000, check = true, binary = false, env } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { env: env ? { ...process.env, ...env } : process.env });
    const out = [];
    const err = [];
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeout);
    child.stdout.on('data', (d) => out.push(d));
    child.stderr.on('data', (d) => err.push(d));
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(e.code === 'ENOENT' ? new Error(`${cmd} is not installed or not on PATH`) : e);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      const stdout = binary ? Buffer.concat(out) : Buffer.concat(out).toString();
      const stderr = Buffer.concat(err).toString();
      if (timedOut) return reject(new Error(`${[cmd, ...args.slice(0, 2)].join(' ')} timed out after ${timeout / 1000}s`));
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

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
