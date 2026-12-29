import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';
import { findTracking, trackerOf } from '../src/tracking.js';

test('a request that follows a visitor is told from one that does something else', () => {
  const services = {
    'https://www.google-analytics.com/g/collect?v=2&tid=G-1': 'Google Analytics',
    'https://region1.google-analytics.com/g/collect?v=2': 'Google Analytics',
    'https://data.shop.example/g/collect?v=2&tid=G-ABC': 'Google Analytics',
    'https://googleads.g.doubleclick.net/pagead/viewthroughconversion/1/': 'Google Ads',
    'https://www.google.co.id/pagead/1p-user-list/1/': 'Google Ads',
    'https://www.facebook.com/tr/?id=1&ev=PageView': 'Meta Pixel',
    'https://connect.facebook.net/en_US/fbevents.js': 'Meta Pixel',
    'https://z.clarity.ms/collect': 'Microsoft Clarity',
    'https://static.hotjar.com/c/hotjar-1.js': 'Hotjar',
    'wss://ws.hotjar.com/api/v2/client/ws': 'Hotjar',
    'https://eu.i.posthog.com/e/': 'PostHog',
    'https://static.klaviyo.com/onsite/js/klaviyo.js': 'Klaviyo',
    'https://heapanalytics.com/h': 'Heap',
  };
  for (const [address, service] of Object.entries(services)) assert.equal(trackerOf(address)?.service, service, address);
  const others = [
    'https://connect.facebook.net/en_US/sdk.js', 'https://www.facebook.com/shop', 'https://www.googletagmanager.com/gtm.js?id=GTM-1', 'https://www.google.com/maps/embed',
    'https://nothotjar.com/', 'https://shop.example/g/collect', 'https://shop.example/?next=https://www.facebook.com/tr', 'data:text/html,hotjar.com', 'not an address',
  ];
  for (const address of others) assert.equal(trackerOf(address), undefined, address);
});

test('one line for each service, and none for a refusal that Google was told about', () => {
  const now = 1_800_000_000;
  const cookie = (name, days) => ({ name, expires: days ? now + days * 86_400 : -1 });
  const seen = {
    requests: ['https://www.google-analytics.com/g/collect?tid=G-1', 'https://www.google-analytics.com/g/collect?tid=G-1&en=scroll', 'https://analytics.google.com/g/collect?tid=G-1'],
    cookies: [cookie('_ga', 400), cookie('_ga_ABC123', 400), cookie('_fbp', 90), cookie('_hjSession_1', 0), cookie('session', 30), cookie('_gallery', 30), cookie('_pk_id.1.1fff', 393)],
    stored: ['ajs_anonymous_id', 'cart'],
  };
  assert.deepEqual(findTracking(seen, now), {
    denied: 0,
    lines: [
      'Google Analytics: asked www.google-analytics.com/g/collect and 1 more; keeps the cookie _ga for 400 days, the cookie _ga_ABC123 for 400 days',
      'Meta Pixel: keeps the cookie _fbp for 90 days',
      'Hotjar: keeps the cookie _hjSession_1',
      'Matomo: keeps the cookie _pk_id.1.1fff for 393 days',
      'Segment: keeps ajs_anonymous_id in the storage of the page',
    ],
  });
  const refused = 'https://www.google-analytics.com/g/collect?tid=G-1&gcs=G100';
  assert.deepEqual(findTracking({ requests: [refused, refused.replace('G100', 'G101')], cookies: [], stored: [] }).lines.length, 1);
  assert.deepEqual(findTracking({ requests: [refused], cookies: [], stored: [] }), { lines: [], denied: 1 });
});

const HIT = 'https://www.google-analytics.com/g/collect?v=2&tid=G-TEA';
const SITE = {
  '/asks': `<!doctype html><title>Tea</title><button onclick="this.remove()">Reject all</button><button onclick="document.cookie = '_fbp=fb.1; max-age=7776000'; localStorage.ajs_anonymous_id = 'x'">Accept</button>`,
  '/late': `<!doctype html><title>Tea</title><script>setTimeout(() => fetch('/part').then(() => setTimeout(() => navigator.sendBeacon('${HIT}'), 600)), 500)</script>`,
  '/refused': `<!doctype html><title>Tea</title><script>fetch('${HIT}&gcs=G100', { mode: 'no-cors' })</script>`,
};

test('a page is checked before a visitor agrees', async (t) => {
  const server = createServer((req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(SITE[req.url] ?? '')).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const start = async (page) => {
    const driver = await createDriver('browser', { device: 'Pixel 9' });
    t.after(() => driver.stop());
    const run = (step) => runStep(driver, normalizeStep(step));
    await run({ mock: { address: 'google-analytics.com', body: '' } });
    await run({ open: base + page });
    return run;
  };
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const [asks, late, refused] = await Promise.all(['/asks', '/late', '/refused'].map(start));
  await asks('assertNoTracking');
  await asks({ tap: 'Reject all' });
  assert.equal((await asks('assertNoTracking')).text, undefined);
  await asks({ tap: 'Accept' });
  await assert.rejects(asks('assertNoTracking'), /^Error: 2 services follow the visitor:\nMeta Pixel: keeps the cookie _fbp for 90 days\nSegment: keeps ajs_anonymous_id in the storage of the page\nStart them only after/);
  await assert.rejects(asks({ assertNoTracking: { except: 'Segment' } }), /^Error: a service follows the visitor:\nMeta/);
  assert.equal((await asks({ assertNoTracking: { except: ['Segment', '_fbp'] } })).text, undefined);
  // One that begins a moment after everything else, as a tag manager does.
  await assert.rejects(late('assertNoTracking'), /^Error: a service follows the visitor:\nGoogle Analytics: asked www\.google-analytics\.com\/g\/collect\n/);
  assert.equal((await refused('assertNoTracking')).text, 'Google got 1 request marked as refused, without a cookie');
});
