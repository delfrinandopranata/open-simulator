import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';
import { isReached, unreached } from '../src/voice-control.js';

const page = (body, lang = 'en') => `<!doctype html><html lang="${lang}"><meta charset="utf-8"><title>Test</title><style>.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0) } .icon { font-family: "Material Icons"; }</style>${body}</html>`;
const PAGES = {
  '/wrong': page('<h1>Mail</h1><button aria-label="Submit form">Send</button><a href="/a" aria-label="Opens the start page">Home</a>'),
  '/german': page('<h1>Post</h1><button aria-label="Close">Schließen</button>', 'de'),
  '/field': page('<h1>Sign in</h1><label>Email <input aria-label="User name"></label><input type="submit" aria-label="Log on" value="Go on">'),
  '/list': page('<h1>Cart</h1><ul><li>Tea <button aria-label="Delete">Remove</button><li>Milk <button aria-label="Delete">Remove</button><li>Rice <button aria-label="Delete">Remove</button></ul>'),
  '/shadow': page('<h1>Box</h1><x-box></x-box><script>customElements.define("x-box", class extends HTMLElement { constructor() { super(); this.attachShadow({ mode: "open" }).innerHTML = "<button aria-label=\'Confirm\'>Pay</button>"; } })</script>'),
  '/right': page(`<h1>Fine</h1><button>Send</button><button aria-label="Send the mail to Ann">Send</button><button aria-label="Close">×</button><button aria-label="Cart, 3 items">3 Cart</button>
    <button aria-label="Add to cart"><span class="icon">shopping_cart</span></button><button aria-label="Search"><span class="sr">Find it</span>🔍</button><button aria-label="Monday, January 4">Mon</button>
    <a href="/tea" aria-label="Green tea"><h2>Green tea</h2><p>Grown in Japan, 20 bags for 4 euros</p></a><label>Email (required) <input aria-label="Email"></label>
    <button role="combobox" aria-expanded="false" aria-label="Country">Germany</button><button aria-label="Save as draft"><b>Save</b> <i>as</i><span> draft</span></button><button id="n" aria-labelledby="t n">Edit</button><p id="t">Tea</p>
    <button aria-label="Play">P<wbr>lay</button><div hidden><button aria-label="Other">Gone</button></div>`),
};
let server, home, driver;
before(async () => {
  server = createServer((req, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(PAGES[req.url] ?? page(''));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  home = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Desktop Chrome' });
});
after(async () => {
  await driver.stop();
  server.close();
});
const check = async (path, step = 'assertVoiceControl') => {
  await driver.open(home + path);
  return runStep(driver, normalizeStep(step), {});
};

test('a button and a link with another name than their words are found', async () => {
  await assert.rejects(check('/wrong'), /do not reach these 2:\n"Send" at \d+,\d+ is called "Submit form"\n"Home" at \d+,\d+ is called "Opens the start page"\nTake the aria-label away/);
  await check('/wrong', { assertVoiceControl: { except: ['Send', 'Home is called'] } });
  await assert.rejects(check('/shadow'), /"Pay" at \d+,\d+ is called "Confirm"/);
});

test('a name that nobody translated, and one that hides the label of a field, are found', async () => {
  await assert.rejects(check('/german'), /do not reach this:\n"Schließen" at \d+,\d+ is called "Close"/);
  await assert.rejects(check('/field'), /"Email" at \d+,\d+ is called "User name"\n"Go on" at \d+,\d+ is called "Log on"/);
});

test('buttons that are alike share a line', async () => {
  await assert.rejects(check('/list'), /do not reach this:\n"Remove" at \d+,\d+ is called "Delete", and 2 more like it\n/);
});

test('names that hold the words that show pass, and so do pictures, signs and values', async () => {
  await check('/right');
});

test('the words that show are compared as somebody says them', () => {
  const yes = [['Send', 'send mail'], ['Sign up', 'Signup'], ['検索', '検索する'], ['×', 'Close'], ['12', 'Twelve'], ['Jan', 'January'], ['Green tea, 4 €', 'Green tea'], ['New Green tea from Japan', 'Green tea'], ['Don’t save', 'Don’t save it']];
  const no = [['Send', 'Submit'], ['Save draft', 'Draft save'], ['EN', 'Change language'], ['Read more about tea', 'Article'], ['検索', '閉じる'], ['Learn more', 'more']];
  for (const [shown, name] of yes) assert.equal(isReached(shown, name), true, `${shown} / ${name}`);
  for (const [shown, name] of no) assert.equal(isReached(shown, name), false, `${shown} / ${name}`);
  assert.deepEqual(unreached([{ shown: 'A b', name: 'C', at: 1 }, { shown: 'A b', name: 'C', at: 2 }]), [{ shown: 'A b', name: 'C', at: 1, times: 2 }]);
});
