import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fromCodegen } from '../src/codegen.js';
import { createDriver } from '../src/drivers/index.js';
import { parseFlow } from '../src/flow.js';
import { runFlow } from '../src/runner.js';

/** Written by the recorder of Playwright 1.66.1 on the page beside them: by its test runner, and by the library with the device Pixel 7. */
const fixture = (name) => readFileSync(new URL(`fixtures/${name}`, import.meta.url), 'utf8');
const file = (...lines) => `import { test, expect } from '@playwright/test';\n\ntest('test', async ({ page }) => {\n${lines.map((line) => `  ${line}\n`).join('')}});\n`;
/** The steps without those that look for an element first. */
const stepsOf = (...lines) => {
  const { steps } = JSON.parse(fromCodegen(file(...lines)));
  parseFlow(JSON.stringify(steps));
  return steps.filter((step) => !step.run);
};
const refuses = (line, why) => assert.throws(() => fromCodegen(file(line)), (err) => err.name === 'UsageError' && err.message.startsWith('line 4: ') && why.test(err.message), line);

test('what Playwright recorded on a page runs on it again, on a computer and on a phone', async () => {
  const http = createServer((_, res) => res.setHeader('content-type', 'text/html').end(fixture('codegen.html'))).listen(0, '127.0.0.1');
  await once(http, 'listening');
  try {
    for (const [name, device] of [['codegen.spec.ts', 'Desktop Chrome'], ['codegen-phone.js', 'Pixel 7']]) {
      const flow = parseFlow(fromCodegen(fixture(name).replace('URL', `http://127.0.0.1:${http.address().port}/`)));
      assert.equal(flow.device, device);
      const beforeHelp = flow.steps.findIndex(({ text, action }) => action === 'tap' && text === 'Help') - 1;
      const checks = parseFlow(JSON.stringify(['Thanks ada@example.com id agreed 2026-12-31', 'Tea gone', 'Twice', 'Asked', 'Paid'].flatMap((text) => [{ scrollTo: { text, direction: text === 'Tea gone' ? 'down' : 'up' } }]))).steps;
      const found = parseFlow(JSON.stringify([{ assertVisible: "Found Ada's" }])).steps;
      const afterEnter = flow.steps.findIndex(({ key }) => key === 'enter') + 1;
      const steps = [...flow.steps.slice(0, afterEnter), ...found, ...flow.steps.slice(afterEnter, beforeHelp), ...checks, ...flow.steps.slice(beforeHelp)];
      const driver = await createDriver('browser', { device });
      try {
        const report = await runFlow(driver, { ...flow, steps }, { outDir: mkdtempSync(join(tmpdir(), 'os-codegen-')) });
        assert.deepEqual(report.steps.filter((s) => !s.ok), [], device);
      } finally {
        await driver.stop();
      }
    }
  } finally {
    http.close();
  }
});

test('elements go by their words or their id, and by what stands around them', () => {
  const tapOf = (locator) => stepsOf(`await page.${locator}.click();`)[0].tap;
  assert.deepEqual(tapOf("getByRole('link', { name: 'Cart', exact: true })"), { text: 'Cart', exact: true });
  assert.deepEqual(tapOf('getByText(/order \\d+/i)'), { matches: '.*order \\d+.*' });
  assert.deepEqual(tapOf("getByTestId('pay')"), { id: 'pay' });
  assert.deepEqual(tapOf("locator('#pay')"), { id: 'pay' });
  assert.deepEqual(tapOf("locator('div').filter({ hasText: /^Tea \\(green\\)$/ }).nth(2)"), { text: 'Tea (green)', exact: true });
  assert.deepEqual(tapOf("getByRole('listitem').filter({ hasText: 'Tea' }).getByLabel('Remove')"), { text: 'Remove', inside: 'Tea' });
  assert.deepEqual(tapOf("getByRole('row', { name: 'Tea' }).getByRole('button').nth(1)"), { role: 'button', inside: 'Tea', nth: 2 });
  assert.deepEqual(tapOf("getByTestId('cart').getByText('Tea')"), { text: 'Tea', inside: { id: 'cart' } });
});

test('checks, keys and tabs become steps of ours', () => {
  assert.deepEqual(stepsOf(
    "await expect(page.getByRole('heading', { name: 'Shop' })).toBeVisible();",
    "await expect(page.locator('#total')).toContainText('$3');",
    "await expect(page.getByRole('paragraph')).toContainText('Thanks');",
    "await expect(page.getByLabel('News')).not.toBeChecked();",
    "await expect(page).toHaveURL('https://shop.example/cart');",
    "await page.getByLabel('Name').fill('');",
    "await page.getByLabel('Password').fill(process.env.PASSWORD!);",
    "await page.getByLabel('Password').press('ControlOrMeta+a');",
    "await page.getByLabel('Password').press('CapsLock');",
    "await page.getByLabel('Photo').setInputFiles('photo.png');",
    "page.once('dialog', dialog => dialog.accept());",
    "await page.getByText('Delete').click({ button: 'right' });",
  ), [
    { assertVisible: { text: 'Shop' } }, { assertVisible: { id: 'total', text: '$3' } }, { assertVisible: { text: 'Thanks' } }, { assertVisible: { text: 'News', state: 'not checked' } },
    { assertAddress: 'https://shop.example/cart' }, { tap: { text: 'Name' } }, 'clear', { type: { secret: 'PASSWORD', into: { text: 'Password' } } }, { key: 'ctrl+a' },
    { upload: { text: 'Photo', file: 'photo.png' } }, { dialog: 'accept' }, { rightClick: { text: 'Delete' } },
  ]);
});

test('what cannot work here is refused by its line, and nothing runs', () => {
  refuses("await page.goto('/cart');", /needs the whole address/);
  refuses("await page.getByRole('button').nth(3).click();", /has no name|by its number/);
  refuses("await page.getByText('Add').first().click();", /by its number/);
  refuses("await page.locator('.btn > span').click();", /locator\('\.btn > span'\) has no name/);
  refuses("await page.getByText('Map').click({ position: { x: 5, y: 5 } });", /"position"/);
  refuses('for (const name of names) await page.getByText(name).click();', /cannot read|not known/);
  refuses('await page.getByText(name).click();', /worked out while the test runs/);
  refuses('await page.evaluate(() => 1);', /evaluate does not work here/);
  refuses("await expect(page.locator('body')).toMatchAriaSnapshot(`- text: Hi`);", /has no name|does not work here/);
  assert.throws(() => fromCodegen(file('await page.getByText("a").click();').repeat(2)), /holds 2 tests/);
});

test('a name, a describe block and what runs before each test count too', () => {
  const flow = JSON.parse(fromCodegen(`import { test, devices } from "@playwright/test";
test.use({ ...devices['iPhone 13'] });
test.describe('Shop', () => {
  test.beforeEach(async ({ page }) => { await page.goto('https://shop.example/'); });
  /* one of them */
  test('buys tea', async ({ page }) => { await page.getByText('Tea').click() })
});`));
  assert.deepEqual([flow.name, flow.device, flow.steps[0], flow.steps.at(-1)], ['Shop, buys tea', 'iPhone 13', { open: 'https://shop.example/' }, { tap: { text: 'Tea' } }]);
});

test('a flow can use such a file, and keeps where it is wrong', () => {
  const dir = mkdtempSync(join(tmpdir(), 'os-codegen-'));
  writeFileSync(join(dir, 'buy.spec.ts'), file("await page.getByText('Tea').click();"));
  writeFileSync(join(dir, 'bad.spec.ts'), file('await page.pause();'));
  assert.equal(parseFlow([{ run: join(dir, 'buy.spec.ts') }]).steps.at(-1).text, 'Tea');
  assert.throws(() => parseFlow([{ run: join(dir, 'bad.spec.ts') }]), /line 4: pause does not work here/);
});

test('other files stay as they are', () => {
  for (const text of ['- open: https://playwright.dev', '[{"tap":"from \'playwright\'"}]', 'const x = 1;']) assert.equal(fromCodegen(text), text);
});
