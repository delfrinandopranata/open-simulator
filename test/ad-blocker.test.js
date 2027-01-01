import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { stoppedBy } from '../src/blocked.js';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const TAG = '<script src="https://www.googletagmanager.com/gtag/js?id=G-1"></script>';
/** A page with a tracker and a button that signs up. */
const page = (tap, { head = TAG, start = '' } = {}) => `<!doctype html><html lang="en"><title>Tea</title><meta name="viewport" content="width=device-width">${head}<h1>Teas</h1><p id="out"></p><button id="go">Sign up</button><script>
const done = () => { out.textContent = 'Welcome'; }; go.onclick = () => { ${tap} }; ${start}</script></html>`;
const PAGES = {
  '/asks': page("window.gtag?.('event', 'sign_up'); done();"),
  '/needs': page("gtag('event', 'sign_up'); done();"),
  '/waits': page("if (window.gtag) gtag('event', 'sign_up', { event_callback: done });"),
  '/empty': page('done()', { start: "if (!window.gtag) document.body.textContent = '';" }),
  '/own': page('track(); done();', { head: '<script src="/stats/count.js"></script>' }),
  '/file': page('done()', { head: '<script src="/js/matomo.js"></script>' }),
  '/none': page('done()', { head: '' }),
  '/differs': page('done()', { start: "document.querySelector('h1').after('Code ' + Math.random().toString(36).replace(/[^a-z]/g, ''));" }),
};
let server, home, driver;
before(async () => {
  server = createServer((req, res) => {
    if (req.url.endsWith('.js')) return res.setHeader('content-type', 'text/javascript').end('window.track = () => {};');
    return res.setHeader('content-type', 'text/html; charset=utf-8').end(PAGES[req.url] ?? '');
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  home = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Pixel 9' });
  // The tests need no network, and the tracker answers all the same.
  await driver.context.route('https://www.googletagmanager.com/**', (route) => route.fulfill({ contentType: 'text/javascript', body: 'window.gtag = (kind, name, how) => how?.event_callback?.();' }));
});
after(async () => {
  await driver?.stop();
  server?.closeAllConnections();
  server?.close();
});
const check = async (path, more = {}) => {
  await driver.open(`${home}${path}`);
  return runStep(driver, normalizeStep({ assertAdBlocker: { steps: [{ tap: 'Sign up' }], ...more } })).then(({ text }) => text, (err) => err.message);
};
const WRONG = 'the page does not work with an ad blocker, which stops www.googletagmanager.com:\n';
const ADVICE = '\nDo not wait for a tracker and do not take for granted that it is there: window.gtag?.(...)';

test('a page that does not need its tracker passes', async () => {
  assert.equal(await check('/asks'), 'all comes without www.googletagmanager.com too');
  assert.equal(await check('/differs'), 'all comes without www.googletagmanager.com too');
  assert.match(await check('/file'), /^all comes without 127\.0\.0\.1\/js\/matomo\.js too$/);
  assert.match(await driver.page.evaluate(() => document.body.innerText), /Welcome/, 'the page is as the steps left it');
});

test('a button that needs the tracker or waits for it is found, with the reason', async () => {
  assert.equal(await check('/needs'), `${WRONG}"Welcome" does not come\nerror in the page: gtag is not defined${ADVICE}`);
  assert.equal(await check('/waits'), `${WRONG}"Welcome" does not come${ADVICE}`);
  assert.match(await check('/empty'), /with an ad blocker, tap .*Sign up.* not on screen after .*\nthe page is empty\n/);
  assert.equal(await check('/waits', { except: 'Welcome' }), 'all comes without www.googletagmanager.com too');
});

test('a tracker of its own is stopped when block names it', async () => {
  assert.equal(await check('/own'), 'the page asks for nothing that ad blockers stop. To stop a tracker of your own, name a part of its address in block');
  assert.match(await check('/own', { block: '/stats/' }), /^the page does not work with an ad blocker, which stops 127\.0\.0\.1\/stats\/count\.js:\n"Welcome" does not come\nerror in the page: track is not defined/);
});

test('without steps the page alone is opened', async () => {
  await driver.open(`${home}/empty`);
  await assert.rejects(runStep(driver, normalizeStep('assertAdBlocker')), /the page is empty/);
  assert.throws(() => normalizeStep({ assertAdBlocker: [] }), /takes steps to do with an ad blocker/);
  assert.throws(() => normalizeStep({ assertAdBlocker: { block: [] } }), /block must be a part of an address/);
});

test('what blockers stop', () => {
  assert.equal(stoppedBy('https://cdn.segment.com/analytics.js/v1/x/analytics.min.js'), 'cdn.segment.com');
  assert.equal(stoppedBy('https://shop.example/js/gtm.js?id=1'), 'shop.example/js/gtm.js');
  for (const address of ['https://js.stripe.com/v3/', 'https://shop.example/analytics/report', 'https://notamplitude.com/x.js', 'data:text/javascript,1']) assert.equal(stoppedBy(address), undefined);
});
