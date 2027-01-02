import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { linksToFollow, lostPlace } from '../src/keeps-language.js';
import { runStep } from '../src/runner.js';

const WORDS = { en: ['Home', 'Cart', 'Terms', 'Help'], de: ['Start', 'Korb', 'AGB', 'Hilfe'] };
/** A page of a shop. `links` is where its menu leads, and `go` what a tap on the other language does. */
const page = (lang, { links = ['/', '/cart', '/terms', '/help'], go = '' } = {}) => `<!doctype html><html lang="${lang}"><meta charset="utf-8"><title>Shop</title>
<nav>${WORDS[lang].map((word, i) => `<a href="${links[i]}">${word}</a> `).join('')}</nav><a href="/signout">Sign out</a>
<button onclick="${go}">${lang === 'en' ? 'Deutsch' : 'English'}</button></html>`;
const inFolder = (lang) => ({ links: ['', '/cart', '/terms', '/help'].map((path) => `/good/${lang}${path}`) });
const cookie = (next) => `document.cookie = 'lang=${next}; path=/'; location.reload()`;

const both = (more) => ({ en: page('en', more), de: page('de', more) });
/** What the server answers by the address, and by the language in the cookie where that counts. */
const PAGES = new Map([
  ['/good/en/cart', { en: page('en', { ...inFolder('en'), go: "location.href = '/good/de/cart?page=2'" }) }],
  ...['', '/cart', '/terms', '/help'].map((path) => [`/good/de${path}`, { en: page('de', inFolder('de')) }]),
  ['/mixed/en/cart', { en: page('en', { go: "location.href = '/mixed/de/cart'" }) }],
  ['/mixed/de/cart', { en: page('de', { links: ['/good/de', '/good/de/cart', '/plain/terms', '/good/de/help'] }) }],
  ['/plain/terms', { en: page('en') }],
  ['/home/en/cart', { en: page('en', { go: "location.href = '/de/'" }) }],
  ['/de/', { en: page('de', inFolder('de')) }],
  ['/cart', both({ go: cookie('de') })],
  ...['/', '/terms', '/help'].map((path) => [path, both()]),
  ['/forgets', { en: page('en', { go: "document.querySelector('nav').textContent = 'Start Korb AGB Hilfe'" }) }],
]);
let server, home, driver;
let signedOut = 0;
before(async () => {
  server = createServer((req, res) => {
    const path = req.url.split('?')[0];
    if (path === '/signout') signedOut++;
    res.setHeader('content-type', 'text/html; charset=utf-8');
    const texts = PAGES.get(path);
    res.statusCode = texts ? 200 : 404;
    res.end((req.headers.cookie?.includes('lang=de') && texts?.de) || texts?.en || 'Not here');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  home = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Desktop Chrome' });
});
after(async () => {
  await driver.stop();
  server.closeAllConnections();
  server.close();
});
const check = async (path, more = {}) => {
  await driver.open(home + path);
  return (await runStep(driver, normalizeStep({ assertKeepsLanguage: { steps: [{ tap: 'Deutsch' }], ...more } }), {})).text;
};

test('a site that keeps the language in its addresses or in a cookie passes', async () => {
  assert.equal(await check('/good/en/cart?page=2'), 'the language stays as chosen after a reload and behind 3 links');
  assert.equal(await check('/cart'), 'the language stays as chosen after a reload and behind 3 links');
  assert.equal(signedOut, 0, 'nobody is signed out meanwhile');
  await driver.context.clearCookies();
});

test('a switch that leads home or forgets what was asked for is found', async () => {
  await assert.rejects(check('/home/en/cart'), /people were on \/home\/en\/cart and land on the home page, \/de\/\. Lead to the same page/);
  await assert.rejects(check('/mixed/en/cart?page=2&lang=en'), /"page" is gone from the address/);
});

test('the old language after a reload and behind a link is found', async () => {
  await assert.rejects(check('/forgets'), /after a reload the page is back in the old language\. Keep the choice/);
  await assert.rejects(check('/mixed/en/cart'), /^Error: the choice of the language is not kept:\n"AGB" leads to \/plain\/terms in the old language$/);
  assert.match(await check('/mixed/en/cart', { except: 'AGB' }), /stays as chosen/);
  await assert.rejects(check('/good/en/cart', { steps: [{ hover: 'Cart' }] }), /did not change the language/);
});

test('an address is read without its language', () => {
  const at = (path) => `https://shop.example${path}`;
  assert.deepEqual(lostPlace(at('/en/cart'), at('/de/warenkorb')), {});
  assert.deepEqual(lostPlace(at('/en'), at('/de/')), {});
  assert.deepEqual(lostPlace(at('/#/cart'), at('/#/')), { home: true });
  assert.deepEqual(lostPlace(at('/search?q=tea&lang=en&utm_source=mail'), at('/de/search?lang=de')), { lost: ['q'] });
  const links = ['/de/a', '/b', '/de/cart', '/en/cart', '/de/x.pdf', '/account/delete'].map((path) => ({ name: 'Link', href: at(path) }));
  assert.deepEqual(linksToFollow([...links, { name: 'Elsewhere', href: 'https://other.example/' }], at('/de/cart'), 5).map(({ href }) => href), [at('/b'), at('/de/a')]);
});
