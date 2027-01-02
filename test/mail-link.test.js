import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { parseFlow } from '../src/flow.js';
import { saysUnsubscribed, saysUsedUp } from '../src/mail-link.js';
import { runFlow } from '../src/runner.js';

test('what a page says of a link that is used up', () => {
  const of = (...lines) => saysUsedUp({ lines });
  for (const line of ['This link has already been used.', 'Invalid or expired token', 'Email link is invalid or has expired', 'The link isn’t valid', 'Dieser Link ist abgelaufen', 'Tautan ini sudah digunakan', 'Ce lien a expiré', 'El enlace ha caducado', 'El enlace ya se ha utilizado']) assert.ok(of(line), line);
  for (const line of ['Welcome back, Ada', 'If the link has expired, ask for a new one', 'This link never expires', 'Your link works for 10 minutes', 'Your address is already confirmed', 'Linked accounts', 'Your card expired', 'Falls der Link abgelaufen ist, fordere einen neuen an']) assert.equal(of(line), undefined, line);
  assert.equal(saysUsedUp({ address: 'https://a.example/#error=access_denied&error_code=otp_expired' }), 'has error=access_denied in its address');
  assert.equal(saysUsedUp({ address: 'https://a.example/?terror=1' }), undefined);
  assert.equal(saysUsedUp({ status: 410 }), 'comes with the status 410');
  assert.equal(saysUsedUp({ status: 200, lines: ['Hello'] }), undefined);
  for (const line of ['You have been unsubscribed', 'You are now unsubscribed from our news', 'Sie wurden abgemeldet', 'Anda telah berhenti berlangganan', 'Vous êtes désabonné', 'Te has dado de baja']) assert.ok(saysUnsubscribed([line]), line);
  for (const line of ['Do you want to be unsubscribed?', 'Unsubscribe', 'Once you click, you will be unsubscribed', 'If you have been unsubscribed by mistake, write to us']) assert.equal(saysUnsubscribed([line]), undefined, line);
});

const page = (body) => `<!doctype html><meta charset="utf-8"><title>Shop</title>${body}`;

test('a link of a mail still works after a mail scanner has opened it', async (t) => {
  let used = new Set();
  const use = (name) => !used.has(name) && used.add(name);
  const OVER = page('<h1>Sorry</h1><p>This link has already been used.</p>');
  const IN = page('<h1>Welcome, Ada</h1>');
  const pages = {
    '/once': () => (use('once') ? IN : OVER),
    '/quiet': () => (use('quiet') ? IN : page('<h1>Sign in</h1>')),
    '/head': ({ method }) => (method === 'HEAD' ? use('head') && '' : used.has('head') ? OVER : IN),
    '/asks': ({ method }) => (method === 'POST' ? (use('asks') ? IN : OVER) : page('<p>If the link has expired, ask for a new one.</p><form method="post"><button>Sign in now</button></form>')),
    '/script': () => page('<p id="said">One moment</p><script>fetch("/take", { method: "POST" }).then((answer) => answer.text()).then((text) => { said.textContent = text; });</script>'),
    '/take': () => (use('script') ? 'Welcome, Ada' : 'Invalid or expired token'),
    '/again': () => IN,
    '/never': () => OVER,
    '/leave': () => page('<p>You have been unsubscribed.</p>'),
    '/leave-asks': () => page('<p>Do you want to stop our mails?</p><form method="post"><button>Unsubscribe</button></form>'),
  };
  const server = createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    if (pathname === '/gone') return void res.writeHead(use('gone') ? 200 : 410, { 'content-type': 'text/html' }).end(page('<p>Hello</p>'));
    if (pathname === '/error') return void res.writeHead(302, { location: use('error') ? '/again' : '/again#error=access_denied&error_code=otp_expired' }).end();
    // Only the browser that asked for the link may use it, so a stranger does no harm.
    if (pathname === '/own') return void res.setHeader('content-type', 'text/html').end(/own=1/.test(req.headers.cookie ?? '') ? IN : page('<p>Invalid link</p>'));
    res.setHeader('content-type', 'text/html').end(pages[pathname]?.(req) ?? '');
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const outDir = await mkdtemp(join(tmpdir(), 'mail-link-'));
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  t.after(async () => {
    await driver.stop();
    await rm(outDir, { recursive: true });
    server.close();
    server.closeAllConnections();
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const run = async (path, more, { target = '' } = {}) => {
    used = new Set();
    await driver.openMail({ page: `<!doctype html><p>Hello</p><a href="${path.startsWith('/') ? base : ''}${path}"${target}>Sign in</a><p>Bye</p>` });
    const { steps } = await runFlow(driver, parseFlow({ steps: [{ assertMailLink: { text: 'Sign in', timeout: 3000, ...more } }] }), { outDir });
    return steps.at(-1);
  };
  const passes = async (...args) => assert.equal((await run(...args)).error, undefined, args[0]);
  const fails = async (wanted, ...args) => assert.match((await run(...args)).error ?? 'passed', wanted, args[0]);

  await fails(/^the link "Sign in" works only once, and a mail scanner was first: now the page says "This link has already been used\."\. Whoever opens it uses it up/, '/once');
  await fails(/now the page says "This link has already been used/, '/once', {}, { target: ' target="_blank"' });
  await fails(/Whoever opens it uses it up/, '/head');
  await fails(/comes with the status 410/, '/gone');
  await fails(/has error=access_denied in its address/, '/error');
  await fails(/says "Invalid or expired token"\. The scripts of the page use it up/, '/script');
  await fails(/it was so from its first visit on/, '/never');
  await fails(/^"Sign in" unsubscribes whoever only opens it: the page says "You have been unsubscribed\."/, '/leave');
  await fails(/does not show "Welcome, Ada"/, '/quiet', { shows: 'Welcome, Ada' });
  await fails(/leads to "#", and a mail needs the whole address/, '#');
  assert.equal((await run('/asks')).output, 'the link still works after a mail scanner has opened it, also with scripts');
  assert.equal(driver.page.url(), `${base}/asks`);
  await passes('/again');
  await passes('/again', { shows: 'Welcome, Ada' });
  await passes('/script', { scripts: false });
  await passes('/leave-asks');
  await driver.context.addCookies([{ name: 'own', value: '1', url: base }]);
  await passes('/own');
});

test('fields of assertMailLink are checked before anything starts', () => {
  for (const step of [{ assertMailLink: {} }, { assertMailLink: { text: 'Sign in', shows: ' ' } }, { assertMailLink: { text: 'Sign in', scripts: 'no' } }]) assert.throws(() => parseFlow({ steps: [step] }), /assertMailLink|shows must|scripts must/, JSON.stringify(step));
});
