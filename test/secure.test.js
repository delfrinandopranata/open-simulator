import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { isLocal } from '../src/drivers/address.js';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';
import { judgeSecure } from '../src/secure.js';

const VALUE = 's%3Aq8Zk3nVb7Lw2xT';
const cookie = (name, more) => ({ name, value: VALUE, httpOnly: true, secure: true, sameSite: 'Lax', ...more });
const judge = (given) => judgeSecure({ page: 'https://shop.example/', headers: {}, cookies: [], asked: [], parts: [], forms: [], hasPassword: false, ...given }, { isLocal });

test('a page that keeps to the rules has no problems', () => {
  assert.deepEqual(judge({
    cookies: [cookie('connect.sid'), cookie('XSRF-TOKEN', { httpOnly: false }), cookie('sb-abc-auth-token', { httpOnly: false }), cookie('_hjSession_1', { httpOnly: false }), cookie('auth', { value: '1', httpOnly: false }), cookie('theme', { httpOnly: false }), cookie('author', { httpOnly: false }), cookie('inside', { httpOnly: false })],
    asked: ['https://shop.example/api?q=password', 'https://shop.example/reset?password=', 'data:image/png;base64,aa', 'http://localhost:9229/'], parts: ['https://cdn.example/a.js', ''], forms: ['https://shop.example/buy', 'mailto:ada@shop.example'],
  }), []);
  assert.deepEqual(judge({ page: 'http://localhost:3000/', cookies: [cookie('session', { secure: false })], asked: ['http://cdn.example/a.js'] }), []);
  for (const headers of [{ 'x-frame-options': 'SAMEORIGIN' }, { 'content-security-policy': "default-src 'self'; frame-ancestors 'self' https://partner.example" }]) assert.deepEqual(judge({ headers, cookies: [cookie('sid', { sameSite: 'None' })] }), []);
});

test('each thing that is not safe is said, and no secret with it', () => {
  const says = (given, why) => {
    const problems = judge(given);
    assert.equal(problems.length, 1, problems.join('\n'));
    assert.match(problems[0], why);
    assert.ok(!problems[0].includes(VALUE));
  };
  for (const name of ['connect.sid', 'PHPSESSID', 'accessToken', 'next-auth.session-token', 'laravel_session', 'jwt']) says({ cookies: [cookie(name, { httpOnly: false })] }, new RegExp(`^the cookie ${name.replaceAll('.', '\\.')} looks like a sign-in and lacks HttpOnly, so that any script in the page can read and send it on$`));
  says({ cookies: [cookie('session', { httpOnly: false, secure: false })] }, /lacks HttpOnly, .*, and Secure, so that/);
  says({ cookies: [cookie('session', { sameSite: 'None' })] }, /^other sites can show this page in a frame, signed in by the cookie session/);
  says({ cookies: [cookie('session', { sameSite: 'None' })], headers: { 'x-frame-options': 'DENY', 'content-security-policy': 'frame-ancestors *' } }, /^other sites can show/);
  says({ page: 'http://shop.example/', hasPassword: true }, /^the page came over http:\/\/, and asks for a password/);
  says({ asked: [`https://shop.example/login?user=ada&password=${VALUE}`, `https://shop.example/login?password=${VALUE}2`] }, /^a password stands in an address, as password in https:\/\/shop\.example\/login\. /);
  says({ parts: ['http://cdn.example/a.js?v=1'], asked: ['http://cdn.example/a.js?v=1'] }, /^the page loads http:\/\/cdn\.example\/a\.js without encryption/);
  says({ forms: ['http://shop.example/buy'] }, /^a form sends what people write to http:\/\/shop\.example\/buy without/);
  assert.match(judge({ parts: Array.from({ length: 9 }, (_, i) => `http://cdn.example/${i}.png`) }).at(-1), /^the page loads 4 more without encryption$/);
});

test('a real sign-in is checked by what the browser keeps and sent', async () => {
  const server = createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    const more = pathname === '/good' ? '; HttpOnly' : '';
    res.writeHead(200, { 'content-type': 'text/html', ...(/good|bad/.test(pathname) && { 'set-cookie': `session=${VALUE}${more}` }) }).end(`<!doctype html><title>Tea</title><form action="/bad"><label>Password <input type="password" name="password"></label><button>Sign in</button></form>`);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const driver = await createDriver('browser', { device: 'Desktop Chrome' });
  const run = (step) => runStep(driver, normalizeStep(step));
  try {
    await run({ open: `${base}/good` });
    assert.deepEqual(await run('assertSecure'), {});
    await run({ tap: 'Password' });
    await run({ type: 'green-tea' });
    await run({ tap: 'Sign in' });
    await run({ assertAddress: '/bad' });
    await assert.rejects(run('assertSecure'), (err) => {
      assert.equal(err.message, `the page is not as safe as it could be:
the cookie session looks like a sign-in and lacks HttpOnly, so that any script in the page can read and send it on
a password stands in an address, as password in ${base}/bad. Servers write addresses into their logs. Send it with POST`);
      return true;
    });
    assert.deepEqual(await run({ assertSecure: { except: ['cookie session', 'a password'] } }), { text: 'passed over 2 for except' });
  } finally {
    await driver.stop();
    server.close();
  }
});
