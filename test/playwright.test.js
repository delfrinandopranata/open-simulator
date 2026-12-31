import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { findBrowser } from '../src/drivers/installed.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'os-playwright-'));
// The written tests import @playwright/test, as in a project that has it.
symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'), 'junction');
const env = { ...process.env, XDG_CONFIG_HOME: dir, OPEN_SIMULATOR_SECRET_SHOP_PW: 'hunter22' };

const PAGE = `<!doctype html><meta name="viewport" content="width=device-width"><title>Shop</title>
<form id="f"><label>Email <input name="email"></label><label for="p">Password</label><input id="p" type="password"><button>Sign in</button></form><p id="o"></p>
<label><input type="checkbox"> I agree</label><label>Country <select><option>Choose<option>Indonesia</select></label><button disabled>Pay</button>
<input type="file" aria-label="Photo"><p id="u"></p><a href="data:text/csv,a" download="a.csv">Export</a>
<input aria-label="Search"><p id="s"></p><a href="/terms" target="_blank">Terms</a>
<ul style="height:90px;overflow:auto">${Array.from({ length: 30 }, (_, i) => `<li>Row ${i + 1}</li>`).join('')}</ul>
<iframe title="Help" srcdoc="<button onclick=&quot;this.textContent='Asked'&quot;>Ask</button>" style="height:60px"></iframe><div style="height:1500px"></div><p>The end</p>
<script>
f.onsubmit = (e) => { e.preventDefault(); o.textContent = p.value === 'hunter22' ? 'Welcome ' + f.email.value : 'Wrong'; };
document.querySelector('[type=file]').onchange = (e) => (u.textContent = 'Got ' + e.target.files[0].name);
document.querySelector('[aria-label=Search]').onkeydown = (e) => { if (e.key === 'Enter') s.textContent = 'Found ' + e.target.value; };
</script>`;
const server = createServer((req, res) => {
  res.setHeader('content-type', 'text/html');
  res.end(req.url === '/terms' ? '<!doctype html><title>Terms</title><h1>Terms of use</h1>' : PAGE);
}).listen(0, '127.0.0.1');
await once(server, 'listening');
after(() => server.close());
const site = `http://127.0.0.1:${server.address().port}`;

const run = async (cmd, ...args) => {
  const child = spawn(process.execPath, [cmd, ...args], { cwd: root, env });
  let out = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (text) => (out += text));
  const [code] = await once(child, 'close');
  return { code, out };
};
const cli = (...args) => run('bin/open-simulator.js', 'run', ...args, '--out', join(dir, 'out'));

test('a flow that passed becomes a test that passes in Playwright, with ways a person would write', async () => {
  writeFileSync(join(dir, 'photo.png'), 'x');
  writeFileSync(join(dir, 'shop.yaml'), `name: Ada's shop
device: Pixel 7
steps:
  - language: id-ID
  - mock: { address: /api/none, body: { note: "</script>\u2028" } }
  - open: ${site}
  - type: { text: ada@example.com, into: Email }
  - type: { secret: shop_pw, into: Password }
  - tap: Sign in
  - assertVisible: Welcome ada
  - assertVisible: { text: Pay, state: disabled }
  - tap: I agree
  - assertVisible: { text: I agree, state: checked }
  - select: { text: Country, option: Indonesia }
  - upload: { text: Photo, file: ${join(dir, 'photo.png')} }
  - assertVisible: Got photo.png
  - download: Export
  - tap: Search
  - type: tea
  - key: enter
  - assertVisible: Found tea
  - swipe: { direction: up, text: Row 3 }
  - assertNotVisible: { text: Row 1, exact: true }
  - tap: Ask
  - assertVisible: Asked
  - tap: { text: Cookies, optional: true }
  - assertNotVisible: Sold out
  - assertLabels
  - tap: Terms
  - assertVisible: Terms of use
  - assertAddress: /terms
`);
  const file = join(dir, 'shop.spec.ts');
  const made = await cli(join(dir, 'shop.yaml'), '--playwright', file);
  assert.equal(made.code, 0, made.out);
  assert.match(made.out, /Playwright test: .*shop\.spec\.ts\. Left for you, marked with TODO: assertLabels\n/);
  const text = readFileSync(file, 'utf8');
  for (const line of [
    '// Written by open-simulator from shop.yaml',
    "test.use({ ...devices['Pixel 7'], locale: 'id-ID' });",
    "test('Ada\\'s shop', async ({ page, context }) => {",
    String.raw`  await context.route((url) => url.href.includes('/api/none'), (route) => route.fulfill({ status: 200, json: {"note":"\u003c/script\u003e\u2028"} }));`,
    "  await page.getByRole('textbox', { name: 'Email' }).fill('ada@example.com');",
    "  await page.getByRole('textbox', { name: 'Password' }).fill(process.env.OPEN_SIMULATOR_SECRET_SHOP_PW ?? '');",
    "  await page.getByRole('button', { name: 'Sign in' }).click();",
    "  await expect(page.getByText('I agree')).toBeChecked();",
    "  await expect(page.getByRole('button', { name: 'Pay' })).toBeDisabled();",
    "  await expect(page.getByText('Row 1', { exact: true }).filter({ visible: true })).not.toBeInViewport();",
    "  await page.locator('iframe[title=\"Help\"]').contentFrame().getByRole('button', { name: 'Ask' }).click();",
    '  // Not needed when this was written: tap {"text":"Cookies","optional":true}',
    '  // TODO: assertLabels',
    "  const page2Opens = page.waitForEvent('popup');",
    '  await expect(page2).toHaveURL(/\\/terms/);',
  ]) assert.ok(text.split('\n').includes(line), `${line}\nis not in\n${text}`);
  assert.doesNotMatch(text, /hunter22|data-open-simulator/);

  const executablePath = findBrowser('chromium');
  writeFileSync(join(dir, 'playwright.config.mjs'), `export default ${JSON.stringify({ testDir: dir, outputDir: join(dir, 'results'), timeout: 30_000, reporter: 'line', use: { launchOptions: { executablePath } } })};`);
  const passed = await run('node_modules/@playwright/test/cli.js', 'test', '-c', join(dir, 'playwright.config.mjs'));
  assert.equal(passed.code, 0, `${passed.out}\n${text}`);
  assert.match(passed.out, /1 passed/);
});

test('--playwright writes nothing for a flow that failed, and never over what a person wrote', async () => {
  const file = join(dir, 'failed.spec.js');
  const failed = await cli(`[{"open":"${site}/terms"},{"assertVisible":{"text":"Absent","timeout":300}}]`, '--playwright', file);
  assert.equal(failed.code, 1, failed.out);
  assert.match(failed.out, /No Playwright test was written, because the flow did not pass/);
  assert.ok(!existsSync(file));

  writeFileSync(file, 'mine');
  const flow = `[{"open":"${site}/terms"}]`;
  assert.match((await cli(flow, '--playwright', file)).out, /was not written by open-simulator, so it stays as it is/);
  assert.equal(readFileSync(file, 'utf8'), 'mine');
  assert.match((await cli(flow, flow, '--playwright', file)).out, /is one file, and these are 2 runs/);
  assert.match((await cli(flow, '--playwright', dir, '--repeat', '2')).out, /leave out --repeat/);
  assert.match((await cli(flow, '--playwright', dir, '--watch')).out, /leave out --watch/);
  assert.match((await cli('- home', '--target', 'android', '--playwright', dir)).out, /runs on android/);
});
