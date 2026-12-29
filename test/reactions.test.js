import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const PAGE = `<!doctype html><title>Shop</title>
<button id="quick" onclick="this.textContent = 'Opened'">Open</button>
<button id="slow">Sort</button>
<input placeholder="Search" onkeydown="busy(300)">
<script src="/app.js?v=1"></script>`;
const SCRIPT = 'function busy(ms) { const from = performance.now(); while (performance.now() - from < ms); }\nconst sort = document.getElementById("slow");\nsort.addEventListener("click", function sortAll() { busy(500); sort.textContent = "Sorted"; });';

for (const device of ['Desktop Chrome', 'Pixel 9']) {
  test(`a page that reacts too slowly to taps and keys is found (${device})`, async () => {
    const server = createServer((req, res) => {
      if (req.url === '/framed') return res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>Framed</title><iframe src="/" width="350" height="300"></iframe>');
      const isScript = req.url.startsWith('/app.js');
      res.writeHead(200, { 'content-type': isScript ? 'text/javascript' : 'text/html' }).end(isScript ? SCRIPT : PAGE);
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = `http://127.0.0.1:${server.address().port}`;
    const driver = await createDriver('browser', { device });
    const run = (step) => runStep(driver, normalizeStep(step));
    try {
      await run({ open: `${address}/` });
      await assert.rejects(run('assertReacts'), /^Error: nobody tapped or typed on this page/);
      await run({ tap: 'Open' });
      await run({ assertReacts: '400ms' }); // a busy machine can take a while for the first tap

      await run({ tap: 'Sort' });
      await assert.rejects(run({ assertReacts: '400ms' }), /^Error: the page reacts too slowly, and 400ms are allowed:\na tap on button#slow "Sorted" took \d{3,4}ms, \d{3,4}ms of it in sortAll in app\.js$/);
      assert.match((await run({ assertReacts: '10s' })).text, /^the slowest took \d+ms$/);

      await run({ tap: 'Search' });
      await run({ type: 'zq' });
      await assert.rejects(run('assertReacts'), (err) => {
        assert.match(err.message, /\na key in input "Search" took \d{3,4}ms/);
        assert.ok(!err.message.includes('zq'), 'what was typed is not said');
        return true;
      });

      await run({ open: `${address}/framed` });
      await run({ tap: 'Sort' });
      await assert.rejects(run({ assertReacts: '400ms' }), /a tap on button#slow "Sorted" took/);
    } finally {
      await driver.stop();
      await new Promise((resolve) => server.close(resolve));
    }
  });
}
