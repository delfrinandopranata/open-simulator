import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { judgeEchoes } from '../src/echo.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

/** A page for comments. `show` is what its script does with the text `t`, when somebody sends it. */
const page = (show) => `<!doctype html><title>Comments</title><input aria-label="Comment"><button onclick="const t = document.querySelector('input').value; const e = t.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('&quot;', '&amp;quot;'); document.querySelector('input').value = ''; setTimeout(() => { ${show} }, 200)">Send</button><div id="list"></div>`;
const PAGES = {
  '/good': page('list.textContent = t'),
  '/html': page('list.innerHTML = t'),
  '/attribute': page("list.innerHTML = '<img alt=&quot;' + t + '&quot;>'"),
  '/codes': page('list.textContent = e'),
  '/slashes': page("list.textContent = t.replaceAll('\\'', '\\\\\\'')"),
  '/thanks': page("list.textContent = 'Thank you'"),
  '/profile': page("document.querySelector('input').value = t"),
};

test('assertEscapes tells pages that take a comment for HTML from those that show it', async () => {
  const server = createServer((req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(PAGES[req.url] ?? ''));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  const run = (step) => runStep(driver, normalizeStep(step));
  const check = async (path) => {
    await run({ open: `http://127.0.0.1:${server.address().port}${path}` });
    return run({ assertEscapes: { into: 'Comment', steps: [{ tap: 'Send' }] } });
  };
  try {
    assert.equal((await check('/good')).text, undefined);
    await assert.rejects(check('/html'), /as they wrote it:\ndiv#list takes what people write as HTML/);
    await assert.rejects(check('/attribute'), /takes what people write as HTML/);
    await assert.rejects(check('/codes'), /as they wrote it:\ndiv#list shows people the code &quot; instead of the sign$/);
    await assert.rejects(check('/slashes'), /div#list shows people \\' with a backslash that nobody typed$/);
    assert.match((await check('/thanks')).text, /shows nowhere on this page/);
    assert.match((await check('/profile')).text, /shows only in a field/);
    // A field alone, for pages that answer while somebody types.
    assert.match((await run({ assertEscapes: 'Comment' })).text, /shows only in a field/);
  } finally {
    await driver.stop();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('assertEscapes names each place once', () => {
  const texts = [{ place: 'p', text: '&#039;' }, { place: 'p', text: '&#039;' }, { place: 'b', text: 'R & D' }];
  assert.deepEqual(judgeEchoes([{ elements: ['li', 'li'], texts }]).problems, ['li takes what people write as HTML, so that somebody can put a script into the page', 'p shows people the code &#039; instead of the sign']);
});
