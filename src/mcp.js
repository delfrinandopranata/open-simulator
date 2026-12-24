import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { runInCloud } from './cloud.js';
import { createDriver, TARGETS } from './drivers/index.js';
import { CancelledError } from './errors.js';
import { ACTIONS, checkRequest, parseFlow } from './flow.js';
import { checkSecrets } from './redact.js';
import { runFlow } from './runner.js';
import { ENGINES } from './targets.js';
import { VERSION } from './version.js';

const STEPS_HELP = `Steps, in order. Each is an action name or an object with one action:
{"open":"https://example.com"}, {"launch":"com.example.app"}, {"install":"build/app.apk"}, {"tap":"Log in"}, {"tap":{"id":"login"}},
{"tap":{"x":100,"y":200}}, {"type":"hello"}, {"key":"enter"}, {"swipe":"up"}, {"scrollTo":"Terms"}, "back", "home", {"wait":500}, {"waitFor":"Welcome"},
{"assertVisible":"Welcome"}, {"assertNotVisible":"Error"}, {"screenshot":"name"}, "tree".
Typed text shows as ••• in results; {"type":{"text":"hello","reveal":true}} shows it. For passwords use {"type":{"secret":"name"}},
which types the environment variable OPEN_SIMULATOR_SECRET_NAME. {"dialog":"accept"} before a tap accepts the browser dialogs it opens; otherwise they are dismissed. On iOS and Android: "logs" returns what the app logged, {"launch":{"app":"com.example.app","fresh":true}} forgets its data first, and a crash of the app fails the step.
On Android only: {"rotate":"landscape"} turns the phone,
{"open":{"url":"https://example.com/a","app":"com.example.app"}} opens a link in the app, and {"install":{"path":"build/app.apk","grant":false}} lets it ask for permissions, which you then tap.
Add "exact":true to a tap to refuse unclear matches.
Actions: ${Object.keys(ACTIONS).join(', ')}.`;

const target = z.enum(TARGETS);
const steps = z.array(z.union([z.string(), z.record(z.string(), z.any())])).min(1).describe(STEPS_HELP);
const device = z.string().optional().describe('Such as "iPhone 17", "Pixel 9" or "Desktop Chrome"; Android uses profiles such as pixel_7');
const engine = z.enum(ENGINES).optional().describe('Browser only');

const IDLE_MINUTES = 30;
const MAX_PROGRESS = 500;

const newDir = () => mkdtemp(join(tmpdir(), 'open-simulator-'));
const say = (text) => ({ content: [{ type: 'text', text }] });

/** Which numbers a tap takes, because the picture can have more pixels. */
function screenLine({ screen, finalScreenshot }) {
  if (!screen || !finalScreenshot) return undefined;
  const { width, height, scale = 1 } = screen;
  return `\nScreen: ${width}x${height}. Taps by x and y use these units${scale === 1 ? ', and so does the screenshot' : `. The screenshot has ${scale} pixels per unit, so divide a position in it by ${scale}`}.`;
}

/** The report as text, with the final screen as an image. */
async function reply(report, dir) {
  const lines = report.steps.map((s) => `${s.ok ? 'ok' : 'FAILED'} ${s.action}${s.error ? `: ${s.error}` : s.output ? `: ${s.output}` : ''}${(s.notes ?? []).map((n) => `\n  note: ${n}`).join('')}`);
  const text = [
    `${report.ok ? 'Passed' : 'Failed'} on ${report.device}`,
    ...lines,
    `\nOn screen now:\n${report.finalElements ?? report.captureError}`,
    screenLine(report),
    report.finalElements !== undefined && report.captureError && `\nNot captured: ${report.captureError}`,
    `\nReport and screenshots: ${dir}`,
    report.url && `Run: ${report.url}`,
  ];
  const content = [{ type: 'text', text: text.filter(Boolean).join('\n') }];
  if (report.finalScreenshot) {
    const png = await readFile(join(dir, report.finalScreenshot));
    content.push({ type: 'image', data: png.toString('base64'), mimeType: 'image/png' });
  }
  return { content, isError: !report.ok };
}

/** Runs one piece of work at a time, in the order it was asked for. */
function createQueue() {
  let last = Promise.resolve();
  return (signal, work) => {
    const result = last.then(() => {
      if (signal?.aborted) throw new CancelledError('cancelled');
      return work();
    });
    last = result.catch(() => {});
    return result;
  };
}

/** Progress messages keep clients from timing out during a wait. */
function progressOf({ sendNotification, _meta }) {
  let progress = 0;
  return (message) => {
    if (_meta?.progressToken === undefined || progress >= MAX_PROGRESS) return;
    const params = { progressToken: _meta.progressToken, progress: ++progress, message };
    // The client may be gone already; that must not fail the work.
    Promise.resolve(sendNotification({ method: 'notifications/progress', params })).catch(() => {});
  };
}

export function createServer({ idleMs = Number(process.env.OPEN_SIMULATOR_IDLE_MINUTES ?? IDLE_MINUTES) * 60_000 } = {}) {
  const server = new McpServer({ name: 'open-simulator', version: VERSION });
  // The simulator takes one call at a time. Cloud runs that push share the working copy, so they queue as well.
  const onSimulator = createQueue();
  const onCheckout = createQueue();
  const closing = new AbortController();
  let driver;
  let idle;
  let stoppedIdle = false;

  const stopDriver = async () => {
    clearTimeout(idle);
    const old = driver;
    driver = undefined;
    await old?.stop();
  };
  const watchIdle = () => {
    clearTimeout(idle);
    if (!driver || !(idleMs > 0)) return;
    idle = setTimeout(() => {
      onSimulator(undefined, async () => {
        stoppedIdle = Boolean(driver);
        await stopDriver();
      }).catch((err) => console.error(`open-simulator: ${err.message}`));
    }, idleMs);
    idle.unref();
  };
  /** Do `work` on the simulator once earlier calls are done, unless the client cancels or leaves. */
  const exclusive = (extra, work) => {
    const signal = AbortSignal.any([extra.signal, closing.signal]);
    return onSimulator(signal, async () => {
      clearTimeout(idle);
      try {
        return await work(signal);
      } finally {
        watchIdle();
      }
    });
  };

  server.registerTool(
    'simulator_start',
    {
      description:
        'Start a simulator on this machine. Browsers run anywhere; Android needs KVM and iOS needs a Mac. If it cannot run here, use simulator_cloud_run. It stops by itself after 30 minutes without use.',
      inputSchema: {
        target,
        device,
        engine,
        serial: z.string().optional().describe('Android only: use this running emulator instead of starting a new one'),
      },
    },
    async ({ target, ...options }, extra) => {
      checkRequest({ target, ...options });
      return exclusive(extra, async (signal) => {
        await stopDriver();
        stoppedIdle = false;
        driver = await createDriver(target, options, { signal });
        return say(`Ready: ${driver.device}`);
      });
    },
  );

  server.registerTool(
    'simulator_do',
    {
      description: 'Run steps on the started simulator. Returns each result, the elements on screen, and a screenshot.',
      inputSchema: { steps },
    },
    async ({ steps }, extra) => {
      const flow = parseFlow(steps);
      checkSecrets(flow.steps);
      const progress = progressOf(extra);
      return exclusive(extra, async (signal) => {
        if (!driver) {
          throw new Error(`no simulator is running${stoppedIdle ? ', because it was not used for a while' : ''}; call simulator_start first`);
        }
        checkRequest({ target: driver.target, steps: flow.steps });
        const outDir = await newDir();
        const onStep = (entry, i) => progress(`step ${i + 1} of ${flow.steps.length}: ${entry.action} ${entry.ok ? 'ok' : 'failed'}`);
        return reply(await runFlow(driver, flow, { outDir, signal, onStep, tapScale: true }), outDir);
      });
    },
  );

  server.registerTool('simulator_stop', { description: 'Stop the simulator.', inputSchema: {} }, (_, extra) =>
    exclusive(extra, async () => {
      await stopDriver();
      stoppedIdle = false;
      return say('Stopped');
    }),
  );

  server.registerTool(
    'simulator_cloud_run',
    {
      description:
        'Run steps on a fresh, free GitHub machine: a real iOS simulator, Android emulator or browser. Takes several minutes, and up to 15 for iOS. Needs a public repository that has the open-simulator workflow. Each run starts clean, so include every step. Steps and reports in a public repository can be read by anyone.',
      inputSchema: {
        target,
        steps,
        device,
        engine,
        app: z.string().optional().describe('Path in the repository of an .apk, .app or zipped .app to install first'),
        runner: z.string().optional().describe('Free GitHub machine label; default is an Intel Mac for ios. Use macos-latest for apps built only for Apple silicon'),
        repo: z.string().optional().describe('owner/name; default is the current repository'),
        push: z
          .boolean()
          .optional()
          .describe('Start by pushing a commit to the current branch, for sign-ins that may not start workflows'),
        ref: z.string().optional().describe('Branch to test; default is the default branch'),
      },
    },
    async ({ steps, ...options }, extra) => {
      const signal = AbortSignal.any([extra.signal, closing.signal]);
      const run = async () => {
        const outDir = await newDir();
        const report = await runInCloud({ ...options, flow: JSON.stringify(steps), outDir, signal, onStatus: progressOf(extra) });
        return reply(report, outDir);
      };
      return options.push ? onCheckout(signal, run) : run();
    },
  );

  /** End everything this server started. Safe to call more than once. */
  const stop = async () => {
    closing.abort();
    await onSimulator(undefined, stopDriver);
  };
  return { server, stop };
}

export async function serve() {
  // Standard output carries the protocol, so nothing else may write there.
  console.log = console.info = console.debug = console.error;
  const { server, stop } = createServer();
  const done = new Promise((resolve) => {
    process.stdin.on('end', resolve);
    process.stdin.on('close', resolve);
    process.stdout.on('error', resolve);
    for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, resolve);
  });
  await server.connect(new StdioServerTransport());
  await done;
  await stop();
}
