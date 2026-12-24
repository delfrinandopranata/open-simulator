import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile } from 'node:fs/promises';
import { createServer as createHttp } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { createDriver } from '../src/drivers/index.js';
import { parseFlow } from '../src/flow.js';
import { runFlow } from '../src/runner.js';

const PAGE = `<!doctype html><meta name="viewport" content="width=device-width"><title>Demo</title>
<label for="name">Name</label><input id="name" placeholder="Your name"><input type="password" value="hunter2">
<button onclick="document.querySelector('#out').textContent='Hello '+document.querySelector('#name').value">Greet</button>
<p id="out"></p><p style="display:none">Hidden words</p><div style="height:3000px"></div><p>Bottom</p>`;

let http;
let url;
before(async () => {
  http = createHttp((_, res) => res.setHeader('content-type', 'text/html').end(PAGE));
  await new Promise((resolve) => http.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${http.address().port}/`;
});
after(() => http.close());

const steps = () => [
  { open: url },
  { tap: { id: 'name' } },
  { type: 'Ada' },
  { tap: 'Greet' },
  { assertVisible: 'Hello Ada' },
  { assertNotVisible: 'Hidden words' },
  { assertNotVisible: 'hunter2' },
];

for (const device of ['Desktop Chrome', 'Pixel 9']) {
  test(`a flow passes on ${device} and leaves a report`, async () => {
    const driver = await createDriver('browser', { device });
    const outDir = await mkdtemp(join(tmpdir(), 'os-test-'));
    try {
      const flow = parseFlow([...steps(), { screenshot: '../../evil' }, { swipe: 'up' }, { assertNotVisible: 'Greet' }]);
      const report = await runFlow(driver, flow, { outDir });
      assert.deepEqual(report.steps.filter((s) => !s.ok), []);
      const shot = await readFile(join(outDir, report.steps.find((s) => s.screenshot).screenshot));
      assert.equal(shot.subarray(1, 4).toString(), 'PNG');
      assert.ok(existsSync(join(outDir, 'index.html')));
    } finally {
      await driver.stop();
    }
  });
}

test('a failed step stops the flow and says what was on screen', async () => {
  const driver = await createDriver('browser');
  const outDir = await mkdtemp(join(tmpdir(), 'os-test-'));
  try {
    const flow = parseFlow([{ open: url }, { tap: { text: 'Missing', timeout: 600 } }, 'back']);
    const report = await runFlow(driver, flow, { outDir });
    assert.equal(report.ok, false);
    assert.equal(report.steps.length, 2);
    assert.match(report.steps[1].error, /"Missing" not on screen.*Greet/);
    assert.ok(report.finalScreenshot);
  } finally {
    await driver.stop();
  }
});

test('an agent can drive a simulator over MCP', async () => {
  const client = new Client({ name: 'test', version: '1' });
  const bin = fileURLToPath(new URL('../bin/open-simulator.js', import.meta.url));
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [bin, 'mcp'], env: process.env }));
  try {
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((t) => t.name).sort(), ['simulator_cloud_run', 'simulator_do', 'simulator_start', 'simulator_stop']);
    const early = await client.callTool({ name: 'simulator_do', arguments: { steps: ['tree'] } });
    assert.ok(early.isError);
    await client.callTool({ name: 'simulator_start', arguments: { target: 'browser' } });
    const result = await client.callTool({ name: 'simulator_do', arguments: { steps: steps() } });
    assert.ok(!result.isError, result.content[0].text);
    assert.match(result.content[0].text, /Hello Ada/);
    assert.equal(result.content[1].mimeType, 'image/png');
  } finally {
    await client.close();
  }
});
