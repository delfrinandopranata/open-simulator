import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { judgeInstallable } from '../src/installable.js';
import { runStep } from '../src/runner.js';

/** The first bytes of a PNG, which say its size. */
const png = (width, height = width) => {
  const data = Buffer.alloc(40);
  data.write('\x89PNG\r\n\x1a\n', 'latin1');
  data.writeUInt32BE(width, 16);
  data.writeUInt32BE(height, 20);
  return data;
};
const GOOD = {
  name: 'Tea from small farms', short_name: 'Tea', start_url: '/', display: 'standalone',
  icons: [{ src: 'icons/192.png', sizes: '192x192' }, { src: '/icons/512.png', sizes: '512x512', purpose: 'any maskable' }],
};
const FILES = { '/icons/192.png': png(192), '/icons/512.png': png(512), '/icons/wide.png': png(512, 200), '/touch.png': png(180), '/': Buffer.from('<p>Tea</p>'), '/icon.svg': Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>') };
const SITE = 'https://shop.example';
const judge = (manifest, given = {}) =>
  judgeInstallable({ page: `${SITE}/tea`, isSafe: true, manifest: `${SITE}/app.webmanifest`, touchIcons: [], ...given }, async (address) => {
    if (address === `${SITE}/app.webmanifest`) return { status: 200, url: address, data: Buffer.from(typeof manifest === 'string' ? manifest : JSON.stringify(manifest)) };
    const data = FILES[new URL(address).pathname];
    return data ? { status: 200, url: address, data } : { status: 404, url: address, data: Buffer.from('Not found') };
  });

test('an app that phones accept has no problems', async () => {
  assert.deepEqual(await judge(GOOD, { touchIcons: [`${SITE}/touch.png`] }), { problems: [], name: 'Tea' });
  assert.deepEqual((await judge({ ...GOOD, short_name: undefined, display: 'browser', display_override: ['minimal-ui'], scope: '/', icons: [{ src: '/icon.svg', sizes: 'any' }] })).problems, []);
  assert.deepEqual((await judge(`\uFEFF${JSON.stringify(GOOD)}`)).problems, []);
  assert.deepEqual((await judge({ ...GOOD, icons: [{ src: `data:image/png;base64,${png(512).toString('base64')}`, sizes: '512x512' }] })).problems, []);
});

test('each thing that keeps an app from being installed is said', async () => {
  const says = async (given, why, page) => {
    const { problems } = await judge(typeof given === 'string' ? given : { ...GOOD, ...given }, page);
    assert.equal(problems.length, 1, problems.join('\n'));
    assert.match(problems[0], why);
  };
  await says({}, /^the page came over http/, { isSafe: false });
  await says({}, /^the page names no manifest/, { manifest: undefined });
  await says({}, /^the manifest https:\/\/shop\.example\/none answers 404$/, { manifest: `${SITE}/none` });
  await says({}, /^the icon for iPhones \(apple-touch-icon\) https:\/\/shop\.example\/gone\.png answers 404$/, { touchIcons: [`${SITE}/gone.png`] });
  await says('<!doctype html><p>App</p>', /is a web page and no manifest/);
  await says('{"name": "Tea",}', /is not valid JSON/);
  await says('[]', /has to be an object/);
  await says({ name: '', short_name: undefined }, /has no name/);
  await says({ short_name: 'React App' }, /"short_name" in the manifest is still "React App"/);
  await says({ start_url: undefined }, /has no "start_url"/);
  await says({ start_url: 'https://other.example/' }, /is not on the site of this page/);
  await says({ start_url: '/gone' }, /"start_url" https:\/\/shop\.example\/gone answers 404$/);
  await says({ scope: '/app/' }, /"start_url" \/ does not lie in "scope" \/app\/$/);
  await says({ display: 'browser' }, /"display" in the manifest is "browser"/);
  await says({ display: undefined }, /"display" in the manifest is missing/);
  await says({ prefer_related_applications: true }, /offers the app of a store/);
  await says({ icons: [] }, /has no "icons"/);
  await says({ icons: [GOOD.icons[0]] }, /has 512 x 512 or more, and says so in "sizes"$/);
  await says({ icons: [GOOD.icons[0], { ...GOOD.icons[1], purpose: 'maskable' }] }, /has 512 x 512 or more.*only "maskable"/);
  await says({ icons: [...GOOD.icons, { src: '/gone.png', sizes: '96x96' }] }, /^the icon https:\/\/shop\.example\/gone\.png answers 404$/);
  await says({ icons: [...GOOD.icons, { src: '/icons/192.png', sizes: '256x256' }] }, /is 192 x 192, and the manifest says 256x256$/);
  await says({ icons: [...GOOD.icons, { src: '/icons/wide.png' }] }, /is 512 x 200, and has to be square$/);
  await says({ icons: [...GOOD.icons, { src: '/', sizes: '96x96' }] }, /is no picture$/);
});

test('a real page is read as it is after its scripts, and opens without a network', async () => {
  const files = {
    ...FILES,
    '/': `<!doctype html><title>Tea</title><p>Tea from the cache</p><script>
      document.head.insertAdjacentHTML('beforeend', '<link rel="manifest" href="/app.webmanifest">');
      navigator.serviceWorker.register('/worker.js').then(() => navigator.serviceWorker.ready).then(() => document.body.append('Ready'));
    </script>`,
    '/bad': '<!doctype html><title>Tea</title><link rel="apple-touch-icon" href="/gone.png?key=t0ken">',
    '/app.webmanifest': JSON.stringify(GOOD),
    '/worker.js': `addEventListener('install', (event) => event.waitUntil(caches.open('a').then((cache) => cache.add('/'))));
      addEventListener('fetch', (event) => event.respondWith(fetch(event.request).catch(() => caches.match(event.request))));`,
  };
  const server = createServer((req, res) => {
    const path = req.url.split('?')[0];
    res.writeHead(files[path] ? 200 : 404, { 'content-type': path.endsWith('.js') ? 'text/javascript' : 'text/html' }).end(files[path]);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  const run = (step) => runStep(driver, normalizeStep(step));
  try {
    await run({ open: `${base}/` });
    await run({ assertVisible: 'Ready' });
    assert.deepEqual(await run('assertInstallable'), { text: 'installs as "Tea"' });
    await run({ network: 'offline' });
    await run('reload');
    await run({ assertVisible: 'Tea from the cache' });
    await run({ network: 'online' });
    await run({ open: `${base}/bad` });
    await assert.rejects(run('assertInstallable'), (err) => {
      assert.equal(err.message, `people cannot install this web app as they should:
the page names no manifest. Add <link rel="manifest" href="/manifest.webmanifest">
the icon for iPhones (apple-touch-icon) ${base}/gone.png answers 404`);
      return true;
    });
    assert.deepEqual(await run({ assertInstallable: { except: ['no manifest', 'apple-touch-icon'] } }), {});
  } finally {
    await driver.stop();
    server.close();
  }
});
