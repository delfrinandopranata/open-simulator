import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { CHECK_NAMES, checkAll } from '../src/check.js';
import { createDriver } from '../src/drivers/index.js';
import { UsageError } from '../src/errors.js';
import { isFor, normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

test('every check needs no settings, and an app gets those that it has', () => {
  for (const name of CHECK_NAMES) assert.equal(normalizeStep(name).action, name);
  assert.ok(CHECK_NAMES.every((name) => isFor('browser', name)));
  assert.deepEqual(CHECK_NAMES.filter((name) => isFor('ios', name)), ['assertNoErrors', 'assertCleanText', 'assertLabels', 'assertContrast', 'assertTapSize', 'assertNoSecrets']);
});

test('what fails is listed by topic, and what cannot be checked is named', async () => {
  const results = { assertFast: new UsageError('not in this engine'), assertLinks: new Error(`links:\n${Array.from({ length: 20 }, (_, i) => `link ${i}`).join('\n')}`) };
  const asked = [];
  const tools = { run: async (action, except) => { asked.push([action, except]); if (results[action]) throw results[action]; }, has: async () => false, canRun: (action) => action !== 'assertPrints' };
  const without = CHECK_NAMES.filter((name) => !['assertFast', 'assertLinks', 'assertPrints', 'assertInstallable', 'assertKeyboard'].includes(name));
  await assert.rejects(checkAll({ without, except: ['ads'] }, tools), (err) => {
    assert.equal(err.message, `1 check of 2 failed:
1. Links (assertLinks): links:
${Array.from({ length: 7 }, (_, i) => `   link ${i}`).join('\n')}
   ... and 13 more lines. The step assertLinks alone shows them
passed: assertKeyboard
not for this page or device: assertFast, assertPrints, assertInstallable`);
    return true;
  });
  assert.deepEqual(asked.map(([action]) => action), ['assertFast', 'assertLinks', 'assertKeyboard']);
  assert.ok(asked.every(([, except]) => except[0] === 'ads'));
  delete results.assertLinks;
  assert.deepEqual(await checkAll({ without }, tools), { text: 'passed: assertLinks, assertKeyboard\nnot for this page or device: assertFast, assertPrints, assertInstallable' });
});

test('a real page is checked in one go', async () => {
  const page = `<!doctype html><html lang="en"><head><title>Tea shop</title><meta name="viewport" content="width=device-width"></head><body>
    <h1>Tea shop</h1><p style="color: #bbb">Tea from small farms</p><p><a href="/gone">Help</a></p></body></html>`;
  const server = createServer((req, res) => res.writeHead(req.url === '/' ? 200 : 404, { 'content-type': 'text/html' }).end(req.url === '/' ? page : ''));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  const run = (step) => runStep(driver, normalizeStep(step));
  try {
    await run({ open: `http://127.0.0.1:${server.address().port}/` });
    await assert.rejects(run({ check: { without: 'assertPreview' } }), ({ message }) => {
      assert.match(message, /^2 checks of 20 failed:\n1\. Contrast \(assertContrast\): .*\n {3}"Tea from small farms"/);
      assert.match(message, /\n2\. Links \(assertLinks\): a link leads nowhere:\n {3}"Help" leads to/);
      assert.match(message, /\nnot for this page or device: assertInstallable, assertWorksOffline$/);
      return true;
    });
    const { text } = await run({ check: { without: ['assertPreview', 'assertContrast'], except: ['/gone'] } });
    assert.match(text, /^passed: assertFast, .*assertLinks.*assertKeyboard\n/);
  } finally {
    await driver.stop();
    server.closeAllConnections();
    server.close();
  }
});
