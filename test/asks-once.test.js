import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { judgeAsked } from '../src/asks-once.js';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const ask = (path, at, more) => ({ method: 'GET', url: `http://shop.example${path}`, at, status: 200, data: {}, ...more });
const lines = (...given) => judgeAsked(...given).problems.map(({ kind, name, count, differs }) => [kind, name.replace('http://shop.example', ''), count, differs].filter(Boolean).join(' '));

test('the same question again counts, unless it had to come again', () => {
  assert.deepEqual(lines([ask('/api/me', 0), ask('/api/me', 40), ask('/api/me', 90)]), ['twice GET /api/me 3']);
  assert.deepEqual(lines([ask('/api/me?at=1798700000000', 0), ask('/api/me?at=1798700000040', 40)]), ['twice GET /api/me 2']);
  assert.deepEqual(lines([ask('/api/me?part=1', 0), ask('/api/me?part=2', 40)]), []);
  assert.deepEqual(lines([ask('/api/news', 0), ask('/api/news', 1500), ask('/api/news', 3000)]), [], 'it looks for news');
  assert.deepEqual(lines([ask('/api/me', 0, { status: 401 }), ask('/api/me', 40)]), [], 'the first one failed');
  assert.deepEqual(lines([ask('/api/me', 0, { status: undefined }), ask('/api/me', 40)]), [], 'the first one was called off');
  assert.deepEqual(lines([ask('/api/me', 0, { cache: 'private, max-age=60' }), ask('/api/me', 40)]), [], 'the second one comes from the cache');
  assert.deepEqual(judgeAsked([ask('/api/me', 0), ask('/api/me', 5)], true), { problems: [], doubled: 1 });
  assert.equal(judgeAsked([ask('/api/me', 0), ask('/api/me', 5), ask('/api/me', 9)], true).problems.length, 1);
});

test('one request for each entry is told by its ids, or by values that an answer gave', () => {
  const five = ['green', 'black', 'white', 'red', 'cold'];
  assert.deepEqual(lines([1, 2, 3, 4, 5].map((id) => ask(`/api/teas/${id}/price`, id))), ['series GET /api/teas/1/price 5 the address']);
  assert.deepEqual(lines([1, 2, 3, 4].map((id) => ask(`/api/teas/${id}`, id))), []);
  assert.deepEqual(lines([1, 2, 3, 4, 5].map((id) => ask(`/api/price?currency=eur&tea=${id}`, id))), ['series GET /api/price 5 tea']);
  assert.deepEqual(lines(five.map((name, i) => ask(`/api/${name}`, i))), [], 'these are other questions');
  assert.deepEqual(lines([ask('/api/teas', 0, { data: five.map((name) => ({ name })) }), ...five.map((name, i) => ask(`/api/${name}`, i + 1))]), ['series GET /api/green 5 the address']);
  assert.deepEqual(lines([1, 2, 3, 4, 5].map((id) => ask(`/tiles/${id}`, id, { data: undefined }))), [], 'parts of a map are no entries');
  const query = (id) => ask('/graphql', id, { method: 'POST', body: JSON.stringify({ operationName: 'Tea', query: 'query Tea($id: ID) { tea(id: $id) { name } }', variables: { id } }) });
  assert.deepEqual(lines([1, 2, 3, 4, 5].map(query)), ['series POST /graphql (Tea) 5 id']);
});

const page = (script, head = '') => `<!doctype html><html lang="en"><title>Teas</title>${head}<h1>Teas</h1><ul></ul><script>
  const get = (path) => fetch(path).then((answer) => answer.json());
  const show = (text) => document.querySelector('ul').insertAdjacentHTML('beforeend', '<li>' + text + '</li>');
  ${script}
</script>`;
const PAGES = {
  '/right': page("get('/api/teas').then((teas) => teas.forEach((id) => show('Tea ' + id)))"),
  '/twice': page("for (const part of ['head', 'list']) get('/api/teas').then((teas) => show(part + teas.length))"),
  '/each': page("get('/api/teas').then((teas) => teas.forEach((id) => get('/api/teas/' + id).then(({ name }) => show(name))))"),
  '/dev': page("for (const part of ['head', 'list']) get('/api/teas').then((teas) => show(part + teas.length))", '<script type="module" src="/@vite/client"></script>'),
  '/plain': '<!doctype html><title>Tea</title><p>Tea',
};
let server;
let base;
let driver;
before(async () => {
  server = createServer(({ url }, res) => {
    const id = /^\/api\/teas\/(\d+)$/.exec(url)?.[1];
    const say = (type, body) => res.writeHead(200, { 'content-type': type }).end(body);
    if (id) return say('application/json', JSON.stringify({ name: `Tea number ${Number(id)}` }));
    if (url === '/api/teas') return say('application/json', '[1,2,3,4,5,6]');
    if (url === '/@vite/client') return say('text/javascript', '');
    return say('text/html', PAGES[url] ?? '');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Pixel 9' });
});
after(async () => {
  await driver?.stop();
  server?.close();
});

test('a page is opened once more, and told what it asks too often', async () => {
  const check = async (path, step = 'assertAsksOnce') => {
    await driver.open(base + path);
    return runStep(driver, normalizeStep(step), {}).then(({ text }) => text, (err) => err.message.replaceAll(base, ''));
  };
  assert.equal(await check('/right'), '1 request for data');
  assert.equal(await check('/plain'), 'the page asks for no data while it loads');
  assert.equal(await check('/twice'), 'the page asks its server more often than it has to while it loads:\nGET /api/teas is asked twice with the same words. Ask once and share the answer');
  assert.equal(await check('/twice', { assertAsksOnce: { except: '/api/teas' } }), '2 requests for data');
  assert.match(await check('/each'), /:\nGET \/api\/teas\/1 and 5 more differ only in the address, one request for each entry\. Let the server send them all in one answer$/);
  assert.match(await check('/dev'), /^2 requests for data\. 1 came twice right after one another, as React's StrictMode does/);
});
