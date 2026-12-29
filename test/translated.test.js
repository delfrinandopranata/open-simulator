import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';
import { kindOf, untranslated } from '../src/translated.js';

test('a sentence or a button needs a translation, and a price or a brand does not', () => {
  const kinds = {
    missed: ['Add to cart', 'Your cart is empty', '3 items left', 'by Ada Lovelace', 'Ada and Ben', 'ショッピングカートは空です', 'سلة التسوق فارغة'],
    unsure: ['Ada Lovelace', 'Settings', 'Johann van der Berg', 'Bank of Scotland', 'olivia', '田中', 'Dec 29, 2026'],
    undefined: ['$12.50', '29/12/2026', 'ada@example.com', 'https://example.com/a', 'EN', 'FAQ', 'USD 12', '5 kg', 'GitHub', 'iPhone 17', 'Menu', 'E-Mail', 'English', 'Bahasa Indonesia', 'Deutsch', 'English (US)', '日本語', 'v1.2.3', '•', ''],
  };
  for (const [kind, texts] of Object.entries(kinds)) for (const text of texts) assert.equal(String(kindOf(text)), kind, text);
  for (const text of ['Settings', 'Sign Up', 'Save', 'Go']) assert.equal(kindOf(text, true), 'missed', text);
  for (const text of ['Menu', 'GitHub', 'Deutsch', 'OK', '12']) assert.equal(kindOf(text, true), undefined, text);
});

test('texts count once, also when a number in them changes', () => {
  const look = (texts, lang) => ({ lang, texts: texts.map((text) => (typeof text === 'string' ? { text } : text)) });
  const first = look(['3 items left', 'Buy now', 'Your cart', { text: 'typed by me', isField: true }, 'a quote here'], 'en');
  const result = untranslated(first, look(['2 items left', '2 items left', 'Jetzt kaufen', 'Dein Korb', { text: 'typed by me', isField: true }, { text: 'a quote here', isFixed: true }], 'en-US'));
  assert.deepEqual(result, { missed: [{ text: '2 items left', more: 1 }], unsure: [], count: 3, changed: 2, lang: 'en-US' });
  assert.equal(untranslated(first, look(['Jetzt kaufen'], 'de')).lang, undefined);
  assert.equal(untranslated(first, first).changed, 0);
});

const WORDS = {
  en: { title: 'Your cart', head: 'Your cart is empty', buy: 'Go shopping', hint: 'Find a product', photo: 'An empty basket' },
  de: { title: 'Dein Warenkorb', head: 'Dein Warenkorb ist leer', buy: 'Einkaufen gehen', hint: 'Produkt suchen', photo: 'Ein leerer Korb' },
};
const page = (lang, given = {}) => {
  const say = { ...WORDS[lang], ...given };
  return `<!doctype html><html lang="${say.lang ?? lang}"><meta charset="utf-8"><title>${say.title} | Shop</title><nav><a href="/en">English</a> <a href="/de">Deutsch</a></nav>
    <h1>${say.head}</h1><p>Ada Lovelace, $12.50</p><p translate="no">Made with love in Rome</p><blockquote lang="fr">Je pense, donc je suis</blockquote>
    <input placeholder="${say.hint}" value="tea for two"><img alt="${say.photo}" width="40" height="40"><button>${say.buy}</button></html>`;
};

let server;
let driver;
let base;
const run = (step) => runStep(driver, normalizeStep(step));
before(async () => {
  const pages = {
    '/en': page('en'), '/de': page('de'), '/bad': page('de', { buy: WORDS.en.buy, hint: WORDS.en.hint, photo: WORDS.en.photo, title: WORDS.en.title }),
    '/lang': page('de', { lang: 'en' }),
    // The words of a web app come a moment after the tap.
    '/app': `${page('en')}<button id="switch">DE</button><script>document.getElementById('switch').onclick = () => setTimeout(() => {
      document.documentElement.lang = 'de'; document.title = 'Dein Warenkorb | Shop'; document.querySelector('h1').textContent = 'Dein Warenkorb ist leer';
      setTimeout(() => { document.querySelector('input').placeholder = 'Produkt suchen'; document.querySelector('img').alt = 'Ein leerer Korb'; document.querySelector('button').textContent = 'Einkaufen gehen'; }, 900);
    }, 500)</script>`,
  };
  server = createServer((req, res) => res.writeHead(pages[req.url] ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' }).end(pages[req.url]));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Pixel 9' });
});
after(async () => {
  await driver?.stop();
  server?.close();
});

test('a translated page passes, also one that changes late, and names stand in the result', async () => {
  await run({ open: `${base}/en` });
  const { text } = await run({ assertTranslated: [{ tap: 'Deutsch' }] });
  assert.match(text, /^5 texts changed\. Also the same, but maybe names: .*"Ada Lovelace, \$12\.50"/);
  await run({ open: `${base}/app` });
  assert.match((await run({ assertTranslated: [{ tap: 'DE' }] })).text, /^5 texts changed/);
});

test('what nobody translated is listed with its place', async () => {
  await run({ open: `${base}/en` });
  const err = await run({ assertTranslated: [{ open: `${base}/bad` }] }).then(() => assert.fail('passed'), (error) => error);
  const lines = err.message.split('\n');
  assert.match(lines[0], /^4 texts of \d+ stayed in the first language:$/, err.message);
  for (const line of [/^"Your cart \| Shop" in the title of the page$/, /^"Find a product" at \d+,\d+ in the hint of <input>$/, /^"An empty basket" at \d+,\d+ in the alt text of <img>$/, /^"Go shopping" at \d+,\d+$/]) assert.ok(lines.some((l) => line.test(l)), `${line} is not in\n${err.message}`);
  assert.doesNotMatch(err.message, /Made with love|Je pense|tea for two|Deutsch/);
  await run({ open: `${base}/en` });
  const except = ['Your cart', 'Find', 'the alt text', 'Go shopping'];
  assert.match((await run({ assertTranslated: { steps: [{ open: `${base}/bad` }], except } })).text, /^1 text changed/);
  await run({ open: `${base}/en` });
  await assert.rejects(run({ assertTranslated: [{ open: `${base}/lang` }] }), /^Error: the page still says that it is in the first language, with <html lang="en">/);
  await run({ open: `${base}/en` });
  await run({ assertTranslated: { steps: [{ open: `${base}/lang` }], except: 'lang=' } });
});

test('steps that switch nothing, or that fail, say so', async () => {
  await run({ open: `${base}/en` });
  await assert.rejects(run({ assertTranslated: [{ wait: 0 }] }), /these steps did not change the language/);
  await assert.rejects(run({ assertTranslated: [{ tap: { text: 'Suomi', timeout: 0 } }] }), /^Error: switching the language, tap .*Suomi/);
});

test('on a phone, the words on the screen count, and not what is in a field', async () => {
  const e = (text, y, role = 'TextView', more = {}) => ({ text, role, x: 0, y, width: 100, height: 20, ...more });
  const screens = [[e('Your cart', 0), e('Pay', 30, 'Button'), e('for my mother', 60, 'EditText')], [e('Dein Warenkorb', 0), e('Pay', 30, 'Button'), e('for my mother', 60, 'EditText')]];
  let at = 0;
  const phone = { target: 'android', elements: async () => screens[at], home: async () => void (at = 1) };
  await assert.rejects(runStep(phone, normalizeStep({ assertTranslated: ['home'] })), (err) => {
    assert.equal(err.message, '1 text of 2 stayed in the first language:\n"Pay" at 50,40');
    return true;
  });
});
