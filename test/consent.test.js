import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const HIT = 'https://www.google-analytics.com/g/collect?v=2&tid=G-TEA';
/** A page that asks about cookies. `mistakes` are done on purpose. */
const page = (mistakes) => `<!doctype html><html lang="en"><title>Tea</title><meta name="viewport" content="width=device-width"><h1>Teas</h1><p style="height:3000px">Sencha</p>
<div id="ask" role="dialog" aria-label="Cookies" style="position:fixed;bottom:0;left:0;right:0;background:#fff;padding:20px" hidden><p>May we count visits?</p><button id="yes">Accept all</button> ${mistakes.includes('hides') ? '<a href="#more">Settings</a>' : '<button id="no">Reject all</button>'}</div><script>
const has = (name) => ${JSON.stringify(mistakes)}.includes(name);
const count = () => { fetch('${HIT}', { mode: 'no-cors' }).catch(() => {}); document.cookie = '_ga=GA1.1; max-age=7776000'; };
const ask = document.querySelector('#ask');
if (has('early') || localStorage.choice === 'yes' || (has('always') && localStorage.choice)) count();
if (!localStorage.choice) { ask.hidden = false; document.body.style.overflow = 'hidden'; }
const choose = (choice) => { if (!has('forgets')) localStorage.choice = choice; ask.hidden = true; if (!has('locks')) document.body.style.overflow = ''; if (choice === 'yes') count(); };
document.querySelector('#yes').onclick = () => choose('yes');
document.querySelector('#no')?.addEventListener('click', () => choose('no'));
</script></html>`;
let server, base;
before(async () => {
  server = createServer((req, res) => res.setHeader('content-type', 'text/html').end(page(['hides', 'early', 'always', 'forgets', 'locks'].filter((one) => req.url.includes(one)))));
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${server.address().port}/`;
});
after(() => {
  server?.close();
  server?.closeAllConnections();
});
const run = async (path, more = {}) => {
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  try {
    await runStep(driver, normalizeStep({ mock: { address: 'google-analytics.com', body: '' } }));
    await driver.open(base + path);
    return await runStep(driver, normalizeStep({ assertConsent: { text: 'Reject all', accept: 'Accept all', ...more } }));
  } finally {
    await driver.stop();
  }
};
const WRONG = 'the page does not respect a refusal:\n';

test('a page that keeps a refusal passes', async () => {
  assert.equal((await run('')).text, 'nobody follows, and it does not ask again');
});

test('a page that follows people before they chose or after they refused is found', async () => {
  const [early, always] = await Promise.allSettled([run('early'), run('always')]);
  const line = 'Google Analytics: asked www.google-analytics.com/g/collect; keeps the cookie _ga for 90 days';
  assert.equal(early.reason?.message, `${WRONG}before anybody chose, ${line}\nafter the refusal, ${line}`);
  assert.equal(always.reason?.message, `${WRONG}after the refusal, ${line}`);
});

test('a page that forgets the refusal or stays locked is found', async () => {
  const [forgets, locks, passed] = await Promise.allSettled([run('forgets'), run('locks'), run('locks', { except: 'cannot be scrolled' })]);
  assert.equal(forgets.reason?.message, `${WRONG}the page asks again once it is opened anew, so it did not keep the refusal`);
  assert.match(locks.reason?.message, /refusal:\nthe page cannot be scrolled after the tap/);
  assert.equal(passed.status, 'fulfilled');
});

test('a refusal that is harder than to agree is found', async () => {
  await assert.rejects(run('hides', { timeout: 500 }), /"Accept all" is on screen and "Reject all" is not, so to refuse takes more taps than to agree/);
  await assert.rejects(run('', { text: 'No thanks', accept: undefined, timeout: 500 }), /"No thanks" is not on screen\. Put this step right after the page is opened/);
});
