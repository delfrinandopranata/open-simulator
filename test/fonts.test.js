import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

/** A font of this test: m, e, n and u, an icon at U+E001, and the same icon for the word "menu". */
const FONT = Buffer.from('AAEAAAALAIAAAwAwR1NVQrEOtBMAAAMUAAAAVE9TLzJEODGEAAABOAAAAGBjbWFwAW3hGwAAAbQAAABYZ2x5Zn7y6FgAAAIcAAAAnGhlYWQxhh78AAAAvAAAADZoaGVhBnQDjAAAAPQAAAAkaG10eA+gAAAAAAGYAAAAHGxvY2EAdQCpAAACDAAAABBtYXhwAAkABgAAARgAAAAgbmFtZQCZXMgAAAK4AAAAPHBvc3QAAwAAAAAC9AAAACAAAQAAAAEAAOGL4ulfDzz1AAED6AAAAADnXe1+AAAAAOdd7X4AMgAAA4QDIAAAAAMAAgAAAAAAAAABAAADIP84AAAD6AAAAGQDUgABAAAAAAAAAAAAAAAAAAAABwABAAAABwAEAAEAAAAAAAIAAAAAAAAAAAAAAAAAAAAAAAMCOwGQAAUABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAARAAAAAAAAAAAAAAAD8/Pz8AAAAg4AEDIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIAAEAfQAAAH0AAAB9AAAAfQAAAH0AAAB9AAAA+gAAAAAAAIAAAADAAAAFAADAAEAAAAUAAQARAAAAAwACAACAAQAIABlAG4AdeAB//8AAAAgAGUAbQB14AH////h/54AAP+QIAUAAQAAAAAACAAAAAAAAAACAAQAAAANAA0AGgAnADQAQQBOAAEAMgAAAcIB9AADAAAzESERMgGQAfT+DAAAAQAyAAABwgH0AAMAADMRIREyAZAB9P4MAAABADIAAAHCAfQAAwAAMxEhETIBkAH0/gwAAAEAMgAAAcIB9AADAAAzESERMgGQAfT+DAAAAQAyAAABwgH0AAMAADMRIREyAZAB9P4MAAABADIAAAOEAyAAAwAAMxEhETIDUgMg/OAAAAAABAA2AAEAAAAAAAEAAQAAAAEAAAAAAAIAAQABAAMAAQQJAAEAAgACAAMAAQQJAAIAAgAEVFIAVABSAAMAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAAAAoAHgAsAAFERkxUAAgABAAAAAD//wABAAAAAWxpZ2EACAAAAAEAAAABAAQABAAAAAEACAABABYAAQAIAAEABAAGAAQAAwAEAAUAAQABAAI=', 'base64');
const face = (family, how) => `@font-face { font-family: "${family}"; src: url(/${family}.ttf); ${how} }`;
const page = (style, body) => `<!doctype html><html lang="en"><title>Shop</title><style>${style}</style>${body}</html>`;
const PAGES = new Map([
  ['/plain', page('', '<h1>Shop</h1>')],
  ['/late', page(`${face('Head', '')} ${face('Text', 'font-display: swap')} h1 { font-family: Head, sans-serif } p { font-family: Text, sans-serif }`, '<h1>unem</h1><p>nemu</p>')],
  ['/icons', page(`${face('Icons', 'font-display: block')} i { font: normal 24px Icons } .x::before { content: "\\e001"; font: 24px Icons }`, '<h1>Shop</h1><button><i>menu</i> Open</button><button class="x" aria-label="Close"></button><button class="x">Save</button>')],
  ['/swap', page(`${face('Text', 'font-display: swap')} body { font-family: Text, sans-serif }`, '<h1>unem</h1><button aria-label="Close"><svg width="9" height="9"></svg></button>')],
  ['/waits', page(`${face('Text', 'font-display: swap')} body { font-family: Text; opacity: 0 }`, '<h1>unem</h1><p>nemu</p><script>document.fonts.load("1em Text").then(() => { document.body.style.opacity = 1; });</script>')],
]);
let server, home, driver;
before(async () => {
  server = createServer((req, res) => {
    if (req.url.endsWith('.ttf')) return void res.setHeader('content-type', 'font/ttf').end(FONT);
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(PAGES.get(req.url) ?? '');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  home = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Desktop Chrome' });
});
after(async () => {
  await driver.stop();
  server.close();
});
const check = async (path, step = 'assertFonts') => {
  await driver.open(home + path);
  return runStep(driver, normalizeStep(step), {});
};

test('a page without fonts of its own, and one that shows another font meanwhile, pass', async () => {
  assert.equal((await check('/plain')).text, 'the page brings no fonts of its own');
  assert.equal((await check('/swap')).text, 'texts and icons show without the fonts of the page too');
});

test('texts that do not show while their font is on its way are found', async () => {
  await assert.rejects(check('/late'), /iPhones:\nwhile Head is on its way, for up to 3 seconds, "unem" does not show\nWrite font-display: swap/);
  await check('/late', { assertFonts: { except: ['Head'] } });
});

test('icons that turn into words or empty boxes are found', async () => {
  await assert.rejects(check('/icons'), /iPhones:\nwithout Icons, an icon shows as the word "menu"\nwithout Icons, this button shows an empty box: "Close"\nDraw the icons as SVG$/);
});

test('a page that hides itself until its fonts are there is found', async () => {
  await assert.rejects(check('/waits'), /iPhones:\nwhile the fonts are on their way, the page shows none of its 2 texts\nwithout the fonts, the page shows none of its 2 texts\nShow the page at once/);
});
