import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { parseFlow } from '../src/flow.js';
import { codeAt, freshCode, readKey } from '../src/one-time-code.js';
import { checkSecrets } from '../src/redact.js';
import { runFlow } from '../src/runner.js';

// The keys and codes of RFC 6238, appendix B.
const SHORT = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
const LONG = { SHA256: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZA', SHA512: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNA' };

test('codes are those of the standard', () => {
  const address = (secret, algorithm) => readKey(`otpauth://totp/Shop:ada@example.com?secret=${secret}&algorithm=${algorithm}&digits=8&issuer=Shop`);
  const expected = { 59: ['94287082', '46119246', '90693936'], 1111111109: ['07081804', '68084774', '25091201'], 20000000000: ['65353130', '77737706', '47863826'] };
  for (const [seconds, codes] of Object.entries(expected)) {
    assert.deepEqual([address(SHORT, 'SHA1'), address(LONG.SHA256, 'SHA256'), address(LONG.SHA512, 'SHA512')].map((key) => codeAt(key, seconds * 1000)), codes);
  }
  assert.equal(codeAt(readKey(SHORT), 59_000), '287082');
  assert.equal(codeAt(readKey('gezd gnbv gy3t qojq gezd gnbv gy3t qojq'), 59_000), '287082', 'as sites show it');
});

test('what is no key is refused without repeating it', () => {
  for (const bad of ['123456', 'short', 'JBSWY3DPEHPK3PX!', `otpauth://hotp/a?secret=${SHORT}`, `otpauth://totp/a?secret=${SHORT}&digits=20`, 'otpauth://totp/a']) {
    assert.throws(() => readKey(bad), (err) => !err.message.includes(bad) && /key/.test(err.message), bad);
  }
});

test('a code is good for some seconds, and none comes twice', async () => {
  const key = readKey('JBSWY3DPEHPK3PXP');
  const quick = { ...key, period: 1 };
  // 4 seconds before the end of a time of 30: the next one.
  const late = Promise.race([freshCode(key, { now: () => 30_000 * 1000 - 100, spare: 5_000 }), new Promise((done) => setTimeout(done, 5_000))]);
  const { code, waited } = await late;
  assert.equal(waited, 100);
  assert.equal(code, codeAt(key, 30_000 * 1000));
  const other = { ...quick, bytes: Buffer.from('another key') };
  const first = await freshCode(other, { spare: 0 });
  const second = await freshCode(other, { spare: 0 });
  assert.notEqual(first.code, second.code);
  assert.ok(second.waited > 0);
  const stop = new AbortController();
  const waiting = freshCode(other, { spare: 0, signal: stop.signal });
  stop.abort();
  await assert.rejects(waiting, /cancelled/);
});

test('a flow passes a two-step sign-in, and sets one up', async (t) => {
  const KEY = 'JBSW Y3DP EHPK 3PXP KRSX G5CT';
  const key = readKey(KEY);
  const taken = new Set();
  const server = createServer((req, res) => {
    const code = new URL(req.url, 'http://x').searchParams.get('code');
    if (code !== null) {
      const isRight = !taken.has(code) && [0, -30_000].some((ago) => codeAt(key, Date.now() + ago) === code);
      taken.add(code);
      return void res.end(isRight ? 'Welcome, Ada' : 'Wrong code');
    }
    // The second page has a box for each digit, as many sites do.
    const boxes = req.url === '/boxes';
    res.setHeader('content-type', 'text/html').end(`<!doctype html><title>Sign in</title><p>Key: ${KEY}</p><p id="state">Signed out</p>
      ${boxes ? Array.from({ length: 6 }, (_, i) => `<input aria-label="Digit ${i + 1}" maxlength="1" size="1" oninput="this.nextElementSibling?.focus()">`).join('') : '<label>Code <input inputmode="numeric" autocomplete="one-time-code" maxlength="6"></label>'}<br>
      <button onclick="fetch('?code=' + [...document.querySelectorAll('input')].map((i) => i.value).join('')).then((r) => r.text()).then((text) => { state.textContent = text; })">Continue</button>`);
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const url = `http://127.0.0.1:${server.address().port}/`;
  const outDir = await mkdtemp(join(tmpdir(), 'code-'));
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  process.env.OPEN_SIMULATOR_SECRET_TWO_STEP_KEY = KEY;
  t.after(async () => {
    delete process.env.OPEN_SIMULATOR_SECRET_TWO_STEP_KEY;
    await driver.stop();
    server.close();
    server.closeAllConnections();
    await rm(outDir, { recursive: true });
  });
  const setUp = await runFlow(driver, parseFlow({ steps: [{ open: url }, { remember: { matches: 'Key: (.+)', as: 'key' } }, { type: { codeFrom: '${key}', into: 'Code' } }, { tap: 'Continue' }, { assertVisible: 'Welcome, Ada' }] }), { outDir });
  assert.equal(setUp.ok, true, setUp.steps.at(-1).error);
  // The same key again: this server takes no code twice, so the step waits for a new one.
  const again = await runFlow(driver, parseFlow({ steps: [{ open: `${url}boxes` }, { type: { codeFrom: 'two_step_key', into: 'Digit 1' } }, { tap: 'Continue' }, { assertVisible: 'Welcome, Ada' }, { screenshot: 'in' }] }), { outDir });
  assert.equal(again.ok, true, again.steps.at(-1).error);
  assert.match(again.steps[1].output, /^waited \d+s for a new code/);
  assert.ok(again.steps.at(-1).screenshot, 'the screen stays to see');
  for (const file of (await readdir(outDir)).filter((name) => !name.endsWith('.png'))) {
    const text = await readFile(join(outDir, file), 'utf8');
    assert.ok(!text.includes(KEY) && ![...taken].some((code) => text.includes(code)), file);
  }
});

test('codeFrom is checked before anything starts', () => {
  for (const type of [{ codeFrom: 'a', text: 'b' }, { codeFrom: 'a', secret: 'b' }, { codeFrom: 'JBSW Y3DP' }, { codeFrom: 5.5 }]) assert.throws(() => parseFlow({ steps: [{ type }] }), /codeFrom/);
  assert.throws(() => checkSecrets(parseFlow({ steps: [{ type: { codeFrom: 'not_there' } }] }).steps), /the secret "not_there" is missing/);
  checkSecrets(parseFlow({ steps: [{ type: { codeFrom: '${key}' } }] }).steps);
});
