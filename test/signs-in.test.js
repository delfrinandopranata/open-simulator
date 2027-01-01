import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, describe, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';
import { foreignWays, isAsked, waysBack } from '../src/signs-in.js';

const form = '<form method="post"><label>Name <input name="name"></label><label>Password <input type="password" name="password"></label><button>Sign in</button></form>';
const page = (body) => `<!doctype html><html lang="en"><title>Tea</title><meta name="viewport" content="width=device-width">${body}</html>`;
/** What the server makes of the way back, by the first part of the address. */
const KINDS = new Map([
  ['right', (next) => (/^\/(?![/\\])/.test(next) ? next : '/right/home')],
  ['home', () => '/home/home'],
  ['stays', (next) => (/^\/(?![/\\])/.test(next) ? next : '/stays/login')],
  ['refuses', (next) => (/^\/(?![/\\])/.test(next) ? next : undefined)],
  ['open', (next) => next],
  ['slash', (next) => (next.startsWith('/') ? next : '/slash/home')],
  ['own', (next, own) => (next.startsWith(own) || /^\/(?![/\\])/.test(next) ? next : '/own/home')],
]);
/** An app that draws its own sign-in and keeps the key in the browser. */
const script = (to) => page(`<main></main><script>
const draw = () => {
  const signedIn = localStorage.getItem('key');
  if (!signedIn && !location.hash.startsWith('#/login')) return location.replace('#/login?back=' + encodeURIComponent(location.hash.slice(1)));
  document.querySelector('main').innerHTML = signedIn ? '<h1>' + location.hash.slice(2).replace(/[^a-z]/g, '') + '</h1>' : '<label>Password <input type="password"></label><button>Sign in</button>';
  const button = document.querySelector('button');
  if (button) button.onclick = () => { localStorage.setItem('key', '1'); const back = new URLSearchParams(location.hash.split('?')[1]).get('back'); ${to}; };
};
addEventListener('hashchange', draw);
draw();</script>`);
const APPS = new Map([['/app-right', script("location.hash = back")], ['/app-home', script("location.hash = '/start'")], ['/app-open', script("location.href = back.startsWith('/o') ? '#' + back : back")]]);

let server, home, places;
before(async () => {
  server = createServer((req, res) => {
    const url = new URL(req.url, home);
    const [, kind, name] = url.pathname.split('/');
    const send = (body) => res.setHeader('content-type', 'text/html; charset=utf-8').end(body);
    if (APPS.has(url.pathname)) return send(APPS.get(url.pathname));
    if (!KINDS.has(kind)) return res.writeHead(404).end();
    if (name === 'login' && req.method === 'POST') {
      const to = places.get(KINDS.get(kind)(url.searchParams.get('next') ?? '/', home));
      return req.resume().on('end', () => (to ? res.writeHead(303, { location: to, 'set-cookie': 'session=1; HttpOnly; Path=/' }).end() : send(page(form))));
    }
    if (name === 'login') return send(page(form));
    if (name !== 'public' && !/session=1/.test(req.headers.cookie ?? '')) return res.writeHead(302, { location: `/${kind}/login?next=${encodeURIComponent(req.url)}` }).end();
    if (name === 'old') return res.writeHead(302, { location: `/${kind}/orders` }).end();
    return send(page('<h1>Your teas</h1>'));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  home = `http://127.0.0.1:${server.address().port}`;
  // All that the server ever sends somebody to, so that it is no open door itself.
  const own = [...KINDS.keys()].flatMap((kind) => ['home', 'login', 'orders', 'orders?status=open'].map((name) => `/${kind}/${name}`));
  places = new Map([...own, ...foreignWays(home)].map((place) => [place, encodeURI(place)]));
});
after(async () => {
  await new Promise((done) => server.close(done));
});
const SIGN_IN = [{ type: { into: 'Name', text: 'ada' } }, { type: { into: 'Password', text: 'tea' } }, { tap: 'Sign in' }];
/** Each test has a browser of its own, so that they run side by side: a sign-in with each foreign address takes its time. */
const inBrowser = (name, work) => test(name, async () => {
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  const run = (step) => runStep(driver, normalizeStep(step));
  const check = async (path, steps = SIGN_IN) => {
    await driver.forget('all');
    await driver.open('about:blank'); // an address that differs in its # only would not load anew
    await driver.open(home + path);
    if (await driver.asksToSignIn()) for (const step of steps) await run(step);
    await driver.open('about:blank');
    await driver.open(home + path);
    return run({ assertSignsIn: steps });
  };
  try {
    await work({ driver, run, check });
  } finally {
    await driver.stop();
  }
});

describe('assertSignsIn', { concurrency: 3 }, () => {
  inBrowser('people land on the page that they asked for', async ({ driver, check }) => {
    assert.match((await check('/right/orders?status=open')).text, /land on .*\/right\/orders\?status=open after the sign-in, and the sign-in page leads to no foreign site$/);
    assert.equal(driver.page.url(), `${home}/right/orders?status=open`);
    await assert.rejects(check('/home/orders?status=open'), /^Error: people who ask for .*\/home\/orders\?status=open land on .*\/home\/home after the sign-in\. [^\n]*$/);
  });

  inBrowser('a foreign site in the address of the sign-in page', async ({ driver, run, check }) => {
    await assert.rejects(check('/open/orders'), /^Error: the sign-in page sends people to a foreign site that stands in its address as "next".*next=https%3A%2F%2Fopen-simulator\.invalid/);
    await assert.rejects(check('/slash/orders'), /next=%2F%2Fopen-simulator\.invalid/);
    await assert.rejects(check('/own/orders'), /next=http%3A%2F%2F127\.0\.0\.1%3A\d+%40open-simulator\.invalid/);
    // The flow goes on signed in, on the page that it was on.
    assert.equal(driver.page.url(), `${home}/own/orders`);
    await run({ assertVisible: 'Your teas' });
  });

  inBrowser('a sign-in page that does not go on with a foreign address', async ({ check }) => {
    assert.match((await check('/stays/orders')).text, /leads to no foreign site$/);
    assert.match((await check('/refuses/orders')).text, /\. 4 of 4 foreign addresses could not be tried, because the sign-in did not work with them$/);
  });

  inBrowser('an app whose pages stand behind the #', async ({ check }) => {
    const steps = [{ type: { into: 'Password', text: 'tea' } }, { tap: 'Sign in' }];
    assert.match((await check('/app-right#/orders', steps)).text, /no foreign site$/);
    await assert.rejects(check('/app-home#/orders', steps), /land on .*#\/start after the sign-in/);
    await assert.rejects(check('/app-open#/orders', steps), /as "back"/);
  });

  inBrowser('pages where nothing can be told', async ({ driver, run }) => {
    await driver.forget('all');
    await driver.open(`${home}/right/public`);
    await assert.rejects(run({ assertSignsIn: { steps: SIGN_IN, timeout: 500 } }), /asks nobody to sign in/);
    await driver.open(`${home}/right/orders`);
    await assert.rejects(run({ assertSignsIn: SIGN_IN }), /asks for a password already/);
    assert.throws(() => normalizeStep({ assertSignsIn: [] }), /needs the steps that sign in/);
    assert.throws(() => normalizeStep({ assertSignsIn: [{ open: home }] }), /cannot take open/);
  });
});

test('what counts as the same page and as a way back', () => {
  const asked = 'https://shop.example/orders?status=open';
  assert.ok(isAsked(asked, 'https://shop.example/orders/?status=open&welcome=1'));
  assert.ok(!isAsked(asked, 'https://shop.example/orders'));
  assert.ok(!isAsked('https://shop.example/#/orders', 'https://shop.example/#/'));
  const names = (signIn) => waysBack(signIn, asked).map(({ name }) => name);
  assert.deepEqual(names('https://shop.example/login?lang=en&next=%2Forders%3Fstatus%3Dopen'), ['next']);
  assert.deepEqual(names('https://shop.example/login?to=https%3A%2F%2Fshop.example%2Forders'), ['to']);
  assert.deepEqual(names('https://shop.example/login?to=orders'), ['to']);
  assert.deepEqual(waysBack('https://shop.example/admin/login?redirect=%2Forders', 'https://shop.example/admin/orders').map(({ name }) => name), ['redirect']);
  assert.deepEqual(names('https://shop.example/login?to=%2F&from=%2Fteas'), []);
  assert.deepEqual(names('https://login.example/?to=https%3A%2F%2Fshop.example%2Forders'), []);
  assert.equal(waysBack('https://shop.example/#/login?back=%2Forders', 'https://shop.example/#/orders')[0].with('//a.invalid/'), 'https://shop.example/#/login?back=%2F%2Fa.invalid%2F');
});
