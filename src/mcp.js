import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { runInCloud } from './cloud.js';
import { createDriver, TARGETS } from './drivers/index.js';
import { ACTIONS, parseFlow } from './flow.js';
import { runFlow } from './runner.js';

const STEPS_HELP = `Steps, in order. Each is an action name or an object with one action:
{"open":"https://example.com"}, {"launch":"com.example.app"}, {"install":"build/app.apk"}, {"tap":"Log in"}, {"tap":{"id":"login"}},
{"tap":{"x":100,"y":200}}, {"type":"hello"}, {"key":"enter"}, {"swipe":"up"}, "back", "home", {"wait":500}, {"waitFor":"Welcome"},
{"assertVisible":"Welcome"}, {"assertNotVisible":"Error"}, {"screenshot":"name"}, "tree".
Actions: ${Object.keys(ACTIONS).join(', ')}.`;

const target = z.enum(TARGETS);
const steps = z.array(z.union([z.string(), z.record(z.string(), z.any())])).min(1).describe(STEPS_HELP);
const device = z.string().optional().describe('Such as "iPhone 17", "Pixel 9" or "Desktop Chrome"; Android uses profiles such as pixel_7');
const engine = z.enum(['chromium', 'webkit', 'firefox']).optional().describe('Browser only');

const newDir = () => mkdtemp(join(tmpdir(), 'open-simulator-'));

/** The report as text, with the final screen as an image. */
async function reply(report, dir) {
  const lines = report.steps.map((s) => `${s.ok ? 'ok' : 'FAILED'} ${s.action}${s.error ? `: ${s.error}` : s.output ? `: ${s.output}` : ''}`);
  const text = [
    `${report.ok ? 'Passed' : 'Failed'} on ${report.device}`,
    ...lines,
    `\nOn screen now:\n${report.finalElements ?? report.captureError}`,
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

export function createServer() {
  const server = new McpServer({ name: 'open-simulator', version: '1.0.0' });
  let driver;

  server.registerTool(
    'simulator_start',
    {
      description:
        'Start a simulator on this machine. Browsers run anywhere; Android needs KVM. iOS is experimental and needs a Mac. If it cannot run here, use simulator_cloud_run.',
      inputSchema: { target, device, engine },
    },
    async ({ target, ...options }) => {
      await driver?.stop();
      driver = undefined;
      driver = await createDriver(target, options);
      return { content: [{ type: 'text', text: `Ready: ${driver.device}` }] };
    },
  );

  server.registerTool(
    'simulator_do',
    {
      description: 'Run steps on the started simulator. Returns each result, the elements on screen, and a screenshot.',
      inputSchema: { steps },
    },
    async ({ steps }) => {
      if (!driver) throw new Error('no simulator is running; call simulator_start first');
      const outDir = await newDir();
      return reply(await runFlow(driver, parseFlow(steps), { outDir }), outDir);
    },
  );

  server.registerTool('simulator_stop', { description: 'Stop the simulator.', inputSchema: {} }, async () => {
    await driver?.stop();
    driver = undefined;
    return { content: [{ type: 'text', text: 'Stopped' }] };
  });

  server.registerTool(
    'simulator_cloud_run',
    {
      description:
        'Run steps on a fresh, free GitHub machine: a real Android emulator or browser, or an experimental iOS simulator that fails on some runs. Takes several minutes. Needs a public repository that has the open-simulator workflow. Each run starts clean, so include every step.',
      inputSchema: {
        target,
        steps,
        device,
        engine,
        app: z.string().optional().describe('Path in the repository of an .apk, .app or zipped .app to install first'),
        runner: z.string().optional().describe('GitHub machine label; default is an Intel Mac for ios. Use macos-latest for apps built only for Apple silicon'),
        repo: z.string().optional().describe('owner/name; default is the current repository'),
        push: z
          .boolean()
          .optional()
          .describe('Start by pushing a commit to the current branch, for sign-ins that may not start workflows'),
        ref: z.string().optional().describe('Branch to test; default is the default branch'),
      },
    },
    async ({ steps, ...options }, { sendNotification, _meta }) => {
      const outDir = await newDir();
      let progress = 0;
      // Progress messages keep clients from timing out during the wait.
      const onStatus = (message) =>
        _meta?.progressToken !== undefined &&
        sendNotification({
          method: 'notifications/progress',
          params: { progressToken: _meta.progressToken, progress: ++progress, message },
        });
      const report = await runInCloud({ ...options, flow: JSON.stringify(steps), outDir, onStatus });
      return reply(report, outDir);
    },
  );

  return { server, stop: () => driver?.stop() };
}

export async function serve() {
  const { server, stop } = createServer();
  await server.connect(new StdioServerTransport());
  await new Promise((resolve) => {
    process.stdin.on('end', resolve);
    process.on('SIGTERM', resolve);
    process.on('SIGINT', resolve);
  });
  await stop();
}
