import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { runStep } from '../src/runner.js';
import { normalizeStep } from '../src/flow.js';

const html = (body) => `<!doctype html><meta name="viewport" content="width=device-width"><body style="margin:0">${body}`;
const COMPONENT = `<script>customElements.define('x-card', class extends HTMLElement {
  connectedCallback() {
    this.attachShadow({ mode: 'open' }).innerHTML = '<button>Buy</button><slot></slot><div style="height:80px;overflow:auto"><p style="height:900px">Terms</p><p>Last term</p></div>';
    this.shadowRoot.querySelector('button').onclick = (e) => (e.target.textContent = 'Bought');
  }
})</script>`;

const pages = (port) => ({
  '/component': html(`<x-card><b>Slotted</b></x-card>${COMPONENT}`),
  // Another host name makes the frame cross-origin.
  '/frame': html(`<p>Outside</p><iframe src="http://localhost:${port}/outer" style="border:7px solid;padding:11px;width:300px;height:200px"></iframe><iframe src="/hidden" style="display:none"></iframe>`),
  '/outer': html('<p>Card</p><iframe src="/inner" style="width:250px;height:90px"></iframe>'),
  '/inner': html('<button onclick="this.textContent=\'Paid\'">Pay</button><div style="height:900px"></div><p>Fine print</p>'),
  '/hidden': html('<p>Tracker</p>'),
  '/covered': html('<iframe src="/inner" style="width:250px;height:90px"></iframe><div id="wall" style="position:fixed;inset:0;background:#fff">Wall</div>'),
  '/list': html(`<header>Top bar</header><main style="height:300px;overflow:auto;scroll-behavior:smooth;margin-bottom:9000px">${Array.from({ length: 60 }, (_, i) => `<p>Row ${i + 1}</p>`).join('')}</main>`),
  '/escape': html('<div style="height:20px;overflow:hidden"><div style="height:60px"></div><p>Cut off</p><p style="position:fixed;top:100px">Toast</p><p style="position:absolute;top:160px">Menu</p></div>'),
  '/stuck': html('<p>Short page</p>'),
});

let http;
let base;
before(async () => {
  http = createServer((req, res) => res.setHeader('content-type', 'text/html').end(pages(http.address().port)[req.url] ?? ''));
  await new Promise((resolve) => http.listen(0, resolve));
  base = `http://127.0.0.1:${http.address().port}`;
});
after(() => http.close());

for (const device of ['Desktop Chrome', 'Pixel 9']) {
  test(`${device} shows and scrolls what a person can`, async (t) => {
    const driver = await createDriver('browser', { device });
    const run = (step) => runStep(driver, normalizeStep(step));
    const see = (text) => run({ assertVisible: { text, timeout: 3000 } });
    const texts = async () => (await driver.elements()).map((e) => e.text);
    try {
      await t.test('web components', async () => {
        await run({ open: `${base}/component` });
        await see('Slotted');
        await run({ tap: { text: 'Buy', exact: true, timeout: 3000 } });
        await see('Bought');
      });
      await t.test('frames inside frames, from another site', async () => {
        await run({ open: `${base}/frame` });
        await run({ tap: { text: 'Pay', exact: true, timeout: 3000 } });
        await see('Paid');
        assert.equal(await driver.page.frames()[1].evaluate(() => innerWidth), 300, 'the frame knows its own size');
        assert.ok(!(await texts()).some((s) => /Tracker|Fine print/.test(s)), 'only what shows is listed');
      });
      await t.test('a frame behind something is covered', async () => {
        await run({ open: `${base}/covered` });
        await assert.rejects(run({ tap: { text: 'Pay', exact: true, timeout: 600 } }), /covered by div#wall/);
      });
      await t.test('a list that scrolls by itself', async () => {
        await run({ open: `${base}/list` });
        await driver.page.evaluate(() => (document.querySelector('main').style.height = `${innerHeight - 50}px`));
        await see('Row 1');
        assert.ok(!(await texts()).includes('Row 60'), 'rows below the list are not on screen');
        assert.deepEqual(await run({ swipe: 'up' }), {});
        await see('Top bar');
        await run({ assertNotVisible: { text: 'Row 1', exact: true, timeout: 0 } });
        await run({ swipe: 'down' });
        await see('Row 1');
      });
      await t.test('what a scrolling area cuts off, and what escapes it', async () => {
        await run({ open: `${base}/escape` });
        const seen = await texts();
        assert.deepEqual(seen.filter(Boolean), ['Toast', 'Menu']);
      });
      await t.test('a swipe that moves nothing says so', async () => {
        await run({ open: `${base}/stuck` });
        assert.deepEqual(await run({ swipe: 'up' }), { text: 'nothing moved' });
      });
    } finally {
      await driver.stop();
    }
  });
}
