import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { viewDiffers } from '../src/again.js';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

/** An app that draws its pages itself, and whose server knows its first page, `/tea`, `/old` and the ones below `/state`. */
const app = `<!doctype html><title>Tea shop</title><meta name="viewport" content="width=device-width"><main></main><script>
  const start = '<h1>Tea shop</h1><p>Leaves from small farms, sent by post every week</p>';
  const tea = '<h1>Assam</h1><p>Strong and dark, good with milk. Now ' + Date.now() + ' cups sold</p>';
  const show = () => {
    const main = document.querySelector('main');
    if (location.pathname === '/tea' || location.pathname === '/gone') main.innerHTML = tea;
    else if (location.pathname === '/state/kept') main.innerHTML = history.state?.tea && sessionStorage.user ? tea : start;
    else if (location.pathname === '/old') { history.replaceState(null, '', '/'); main.innerHTML = start }
    else main.innerHTML = start;
  };
  const go = (path) => { history.pushState({ tea: 1 }, '', path); sessionStorage.user = 'Ada'; };
  setTimeout(show, 200);
</script>
<button onclick="go('/tea?from=list'); show()">Tea</button><button onclick="go('/gone'); show()">Gone</button><button onclick="go('/state/kept'); show()">Kept</button>
<button onclick="go('/old'); document.querySelector('main').innerHTML = tea">Old</button><button onclick="document.querySelector('main').innerHTML = tea">Same</button>`;

test('assertReloads finds pages that do not come back', async () => {
  const server = createServer((req, res) => {
    const isKnown = /^\/(tea.*|old|state\/.*)?$/.test(req.url);
    res.writeHead(isKnown ? 200 : 404, { 'content-type': 'text/html' }).end(isKnown ? app : 'Not found');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = `http://127.0.0.1:${server.address().port}`;
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  const run = (step) => runStep(driver, normalizeStep(step));
  const check = async (button, step = 'assertReloads') => {
    await run({ open: address });
    await run({ waitFor: 'Leaves' });
    await run({ tap: button });
    return run(step);
  };
  try {
    assert.deepEqual(await check('Tea'), {});
    assert.deepEqual(await check('Kept'), {});
    await assert.rejects(check('Gone'), /do not get it back:\nthe server answers 404\. An app that changes/);
    // What people see in the flow is as before.
    await run({ assertVisible: 'Strong and dark' });
    await assert.rejects(check('Old'), /do not get it back:\nit leads to http:\S+\/ instead\nthe heading "Assam" is gone, and it shows "Tea shop"\n\d+ of its \d+ words are left/);
    await assert.rejects(check('Same'), /do not get it back:\nthe heading "Assam" is gone/);
    assert.deepEqual(await check('Same', { assertReloads: { except: ['the heading', 'words are left'] } }), {});
    await run({ open: 'data:text/html,<p>Hello' });
    await assert.rejects(run('assertReloads'), /only a page with an address on a server/);
  } finally {
    await driver.stop();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('what changes by itself is no difference', () => {
  const view = { address: 'https://shop.example/tea?a=1', headings: ['3 teas'], text: 'Three teas at 10:15 for you' };
  assert.deepEqual(viewDiffers(view, { address: 'https://shop.example/tea/#', headings: ['4 teas'], text: 'Three teas at 10:16 for you' }), []);
  assert.deepEqual(viewDiffers(view, { ...view, headings: [], text: '' }), ['it stays empty']);
  assert.deepEqual(viewDiffers({ ...view, address: 'https://shop.example/#/tea' }, { ...view, address: 'https://shop.example/#/' }), ['it leads to https://shop.example/#/ instead']);
});
