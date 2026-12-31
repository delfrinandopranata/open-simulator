import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const page = (body) => `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Tea</title><body>${body}`;
/** A form that a script checks, which `broken` leaves something out of. */
const checked = (broken = [], { style = '', gap = 0 } = {}) => {
  const does = (what) => !broken.includes(what);
  return `<form novalidate><p><label>Name <input id="name" name="name"></label></p><div><label for="mail">Mail</label><input id="mail" name="mail"><p id="error" hidden style="${style}">Write an address with an @</p></div>
    <div style="height: ${gap}px"></div><button>Sign up</button></form>
    <script>document.querySelector('form').onsubmit = (e) => {
      e.preventDefault();
      setTimeout(() => {
        if (mail.value.includes('@')) return document.body.textContent = 'Welcome';
        ${does('text') ? 'error.hidden = false;' : "mail.style.border = '1px solid red';"}
        ${does('mark') ? "mail.ariaInvalid = 'true';" : ''}
        ${does('tie') ? "mail.setAttribute('aria-describedby', 'error');" : ''}
        ${does('focus') ? 'mail.focus();' : 'document.activeElement.blur();'}
        ${does('keep') ? '' : "document.getElementById('name').value = '';"}
      }, 100);
    };</script>`;
};

let driver;
let server;
let base;
before(async () => {
  // As many servers do: the same page again, with a message in it.
  server = createServer((req, res) => {
    const { searchParams, pathname } = new URL(req.url, base);
    const name = pathname === '/keeps' ? (searchParams.get('name') ?? '') : '';
    if (pathname === '/refuse') return res.writeHead(422).end();
    if (pathname === '/broken') return res.writeHead(500).end();
    res.setHeader('content-type', 'text/html').end(page(`<form><label>Name <input name="name" value="${name}"></label>${searchParams.has('mail') ? '<p>This field is required</p>' : ''}<label>Mail <input name="mail"></label><button>Sign up</button></form>`));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  driver = await createDriver('browser', { device: 'Pixel 9' });
});
after(async () => {
  await driver?.stop();
  server.close();
});
const run = (step) => runStep(driver, normalizeStep(step));
const check = async (address, step = 'Sign up') => {
  await driver.open(address);
  await run({ type: { text: 'Ann', into: 'Name' } });
  await run({ scrollTo: 'Sign up' });
  try {
    return (await run({ assertExplains: step })).text;
  } catch (err) {
    return err.message;
  }
};
const inPage = (body) => `data:text/html,${encodeURIComponent(page(body))}`;

test('a form that says what is wrong passes', async () => {
  assert.equal(await check(inPage(checked())), 'the page says "Write an address with an @"');
  // The message can also be read out by itself, or by a hidden box.
  const alert = checked(['tie', 'focus', 'mark']).replace('<p id="error"', '<p id="error" role="alert"');
  assert.match(await check(inPage(alert)), /^the page says/);
  assert.match(await check(inPage('<form><label>Name <input></label><label>Mail <input type="email" required></label><button>Sign up</button></form>')), /^the browser says "/);
  assert.equal(await check(`${base}/keeps`), 'the page says "This field is required"');
});

test('each thing that is missing has a line of its own', async () => {
  const cases = [
    [checked(['text']), /^it marks "Mail", but no text says what is wrong$/],
    [checked(['text', 'mark']), /^nothing says what is wrong\./],
    [checked(['focus']), /^screen readers do not say "Write an address with an @"\. Move the focus/],
    [checked(['keep']), /^"Name" is empty again/],
    [checked(['tie', 'focus']).replace('<form', '<h1 id="top" tabindex="-1">Tea</h1><form'), /^screen readers do not say/, /^a screen reader at the field "Mail" does not say "Write an address with an @"/],
    [checked(['tie']), /^the focus goes to "Mail", but screen readers do not say "Write an address with an @" there\. Point aria-describedby/],
    [checked(['focus'], { gap: 1500 }), /^"Write an address with an @" is above the edge of the screen/, /^screen readers do not say/],
    ['<form><label>Name <input></label><input name="plan" required style="display: none"><button>Sign up</button></form>', /^the browser refuses the form because of "plan", which is hidden/],
  ];
  for (const [body, ...lines] of cases) {
    const message = await check(inPage(body), { text: 'Sign up', timeout: '1s' });
    const [first, ...rest] = message.split('\n');
    assert.equal(first, 'the form that "Sign up" sends does not explain to everybody what is wrong:', message);
    assert.equal(rest.length, lines.length, message);
    lines.forEach((line, i) => assert.match(rest[i], line));
  }
  assert.match(await check(`${base}/forgets`), /"Name" is empty again/);
  assert.match(await check(inPage(checked(['keep'])), { text: 'Sign up', except: ['empty again'] }), /^the page says/);
});

test('a message that came before the tap counts too', async () => {
  const early = '<form novalidate onsubmit="return false"><label>Name <input onchange="error.hidden = false"></label><p id="error" hidden style="color: #c00">Too short</p><button>Sign up</button></form>';
  await driver.open(inPage(early));
  await run({ type: { text: 'Ann', into: 'Name' } });
  await run({ key: 'tab' });
  assert.equal((await run({ assertExplains: { text: 'Sign up', timeout: '1s' } })).text, 'the page says "Too short"');
});

test('a form that is taken, or a button without one, is no answer', async () => {
  await driver.open(inPage(checked()));
  await run({ type: { text: 'ann@shop.example', into: 'Mail' } });
  await assert.rejects(run({ assertExplains: 'Sign up' }), /the page took the form/);
  await driver.open(inPage('<button>Sign up</button>'));
  await assert.rejects(run({ assertExplains: 'Sign up' }), /no field belongs to "Sign up"/);
});

test('without a <form>, a box to tick beside the button is not the whole form', async () => {
  const loose = checked().replace(/<form novalidate>/, '<div>').replace('<button>Sign up</button></form>', '<div><label><input type="checkbox"> Remember me</label><button id="go">Sign up</button></div></div>')
    .replace("document.querySelector('form').onsubmit", 'go.onclick').replace("mail.setAttribute('aria-describedby', 'error');", '').replace('mail.focus();', '');
  const message = await check(inPage(loose));
  assert.match(message, /a screen reader at the field "Mail" does not say/);
  assert.doesNotMatch(message, /Remember me/);
});

test('the refusal of the server is no error for assertNoErrors, but a server that breaks is one', async () => {
  const asks = (path) => checked().replace('e.preventDefault();', `e.preventDefault(); fetch('${path}');`);
  for (const [path, isFine] of [['/refuse', true], ['/broken', false]]) {
    await driver.open(base);
    await run('assertNoErrors').catch(() => {}); // the picture of the tab, which this server does not have
    await driver.page.setContent(page(asks(path)));
    await run({ assertExplains: 'Sign up' });
    if (isFine) await run('assertNoErrors');
    else await assert.rejects(run('assertNoErrors'), /broken answered 500/);
  }
});

test('without a timeout of its own, the step gives up as well', { timeout: 60_000 }, async () => {
  assert.match(await check(inPage('<label>Name <input></label><button>Sign up</button>')), /nothing says what is wrong/);
});
