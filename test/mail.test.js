import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { checkRequest, parseFlow } from '../src/flow.js';
import { findMail, MailServer, readMail } from '../src/mail.js';
import { runFlow } from '../src/runner.js';

const read = (text, envelope) => readMail(Buffer.from(text.replace(/\n/g, '\r\n')), envelope);

test('a mail is read as people see it', () => {
  const mail = read(
    `From: =?UTF-8?B?VGVhIMOpdG9pbGU=?= <hi@shop.example>
To: ada@example.com
Subject: =?utf-8?Q?Your_caf=C3=A9_?=
 =?utf-8?Q?code?=
MIME-Version: 1.0
Content-Type: multipart/mixed; boundary="out er"

--out er
Content-Type: multipart/alternative;
 boundary=inner

--inner
Content-Type: text/plain; charset=utf-8
Content-Transfer-Encoding: quoted-printable

Caf=C3=A9: 123=
456
--inner
Content-Type: text/html; charset=iso-8859-1
Content-Transfer-Encoding: quoted-printable

<!doctype html><style>p { color: red }</style><p>Caf=E9&nbsp;code:</p><p>123&#52;56 &amp;lt;</p><img src=3D"cid:logo@shop">
--inner--
--out er
Content-Type: image/png; name=logo.png
Content-ID: <logo@shop>
Content-Transfer-Encoding: base64

iVBORw0K
--out er
Content-Type: application/pdf
Content-Disposition: attachment; filename*=UTF-8''r%C3%A9sum%C3%A9.pdf

%PDF
--out er--
`,
    { from: 'bounce@shop.example', to: ['ada@example.com', 'hidden@example.com'] },
  );
  const { page, ...rest } = mail;
  assert.deepEqual(rest, { from: 'Tea étoile <hi@shop.example>', to: ['ada@example.com', 'hidden@example.com'], subject: 'Your café code', text: 'Café code: 123456 &lt;', files: ['résumé.pdf'] });
  assert.match(page, /^<!doctype html><meta charset="utf-8">.*script-src 'none'.*<title>Your café code<\/title><style>.*src="data:image\/png;base64,iVBORw0K"/s);
});

test('a mail without HTML has links that can be tapped, and nothing in it becomes HTML', () => {
  const mail = read('Subject: Hi <b>\n\nOpen https://shop.example/yes?a=1&b=2.\n<script>alert(1)</script>', { from: 'a@b.example' });
  assert.equal(mail.from, 'a@b.example');
  assert.match(mail.page, /<title>Hi &lt;b&gt;<\/title>/);
  assert.match(mail.page, /<a href="https:\/\/shop\.example\/yes\?a=1&amp;b=2">https:\/\/shop\.example\/yes\?a=1&amp;b=2<\/a>\.\r?\n&lt;script&gt;/);
  assert.equal(read('').subject, '');
  assert.equal(read('Content-Type: multipart/mixed; boundary=a\n\n--a\nContent-Type: text/plain\n\nCut off').text, 'Cut off');
  assert.equal(read('Content-Type: text/plain; charset=nobody-knows\n\nTea').text, 'Tea');
});

test('a broken header does not keep the computer busy', () => {
  const start = Date.now();
  const mail = read(`Subject: Hi\nContent-Type: text/plain; name="${'\\!'.repeat(40)}\n\nHello`);
  assert.equal(mail.text, 'Hello');
  assert.ok(Date.now() - start < 1_000);
});

test('the newest mail that fits is found', () => {
  const mail = (subject, text, ...to) => ({ subject, text, to });
  const mails = [mail('Welcome', 'Code 1', 'ada@example.com'), mail('Welcome', 'Code 2', 'Ben@example.com'), mail('News', 'Tea', 'ada@example.com')];
  assert.equal(findMail(mails, { text: 'welcome' }), mails[1]);
  assert.equal(findMail(mails, { text: 'Welcome', to: 'ada@example.com' }), mails[0]);
  assert.equal(findMail(mails, { to: 'ben@example.com' }), mails[1]);
  assert.equal(findMail(mails, { text: 'Tea' }), mails[2]);
  assert.equal(findMail(mails, { text: 'Coffee' }), undefined);
});

/** Says each line once the server answered the one before, and gives the answers. */
const talk = (port, lines) =>
  new Promise((done, failed) => {
    const answers = [];
    const socket = connect(port, '127.0.0.1');
    let text = '';
    socket.on('data', (data) => {
      text += data;
      if (!/^\d{3} .*\r\n$/m.test(text)) return;
      answers.push(text.trim().slice(0, 3));
      text = '';
      const line = lines.shift();
      if (line === undefined) socket.end();
      else socket.write(line);
    });
    socket.on('error', failed);
    socket.on('close', () => done(answers));
  });
const send = (port, to, message) => talk(port, ['EHLO app\r\n', 'MAIL FROM:<shop@example.com> SIZE=100\r\n', `RCPT TO:<${to}>\r\n`, 'DATA\r\n', `${message.replace(/\n/g, '\r\n')}\r\n.\r\n`, 'QUIT\r\n']);

const freePort = async () => {
  const server = createServer().listen(0, '127.0.0.1');
  await new Promise((done) => server.once('listening', done));
  const { port } = server.address();
  await new Promise((done) => server.close(done));
  return port;
};

test('the mail server takes what apps send', async (t) => {
  const port = await freePort();
  const box = new MailServer();
  await box.start(port);
  t.after(() => box.stop());
  assert.deepEqual(await send(port, 'ada@example.com', 'Subject: Dots\n\n..two\n...three'), ['220', '250', '250', '250', '354', '250', '221']);
  assert.equal(box.mails[0].text, '.two\r\n..three');
  // Signed in, two mails in one go, and one in pieces.
  const both = 'MAIL FROM:<a@b.example>\r\nRCPT TO:<ada@example.com>\r\nRCPT TO:<ben@example.com>\r\nDATA\r\nSubject: One\r\n\r\n1\r\n.\r\nMAIL FROM:<>\r\nRCPT TO:<ada@example.com>\r\nDATA\r\nSubject: Two\r\n\r\n2\r\n.\r\n';
  assert.deepEqual((await talk(port, ['EHLO app\r\n', 'AUTH LOGIN\r\n', 'YQ==\r\n', 'Yg==\r\n', 'AUTH PLAIN AGEAYg==\r\n'])).slice(0, 6), ['220', '250', '334', '334', '235', '235']);
  await talk(port, [both]);
  assert.deepEqual(box.mails.slice(1).map(({ subject, to, text }) => [subject, to.length, text]), [['One', 2, '1'], ['Two', 1, '2']]);
  assert.deepEqual(await talk(port, ['DATA\r\n', 'BOO\r\n']), ['220', '503', '502']);
  // A second one on the same port, and an app that speaks TLS.
  await assert.rejects(new MailServer().start(port), /port \d+ is taken/);
  await new Promise((done) => connect(port, '127.0.0.1', function hello() { this.write(Buffer.from([0x16, 3, 1])); }).on('close', done).on('error', () => {}).resume());
  assert.match(box.trouble, /TLS/);
});

test('a flow signs up, opens the mail and confirms', async (t) => {
  const port = await freePort();
  const server = createServer(async (req, res) => {
    const base = `http://${req.headers.host}`;
    if (req.url === '/join') {
      setTimeout(() => send(port, 'ada@example.com', `Subject: Confirm your address\nContent-Type: text/html\n\n<script>document.title = 'ran'</script><p>Your code is T-4711</p><a href="${base}/yes">Confirm</a>`), 300);
      return void res.end();
    }
    res.setHeader('content-type', 'text/html').end(req.url === '/yes' ? '<!doctype html><title>Yes</title><p>Confirmed</p>' : `<!doctype html><title>Shop</title><p>The shop</p><button onclick="fetch('/join')">Join</button><label>Code <input></label>`);
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const outDir = await mkdtemp(join(tmpdir(), 'mail-'));
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  t.after(async () => {
    await driver.stop();
    server.close();
    server.closeAllConnections();
    await rm(outDir, { recursive: true });
  });
  const run = async (steps) => {
    const report = await runFlow(driver, parseFlow({ steps }), { outDir });
    return { ...report, last: report.steps.at(-1) };
  };
  const base = `http://127.0.0.1:${server.address().port}/`;
  assert.match((await run([{ open: base }, { assertMailed: 'Confirm' }])).last.error, /^no mail can come before a mail step/);
  assert.match((await run([{ mail: port }, { assertMailed: { text: 'Confirm', timeout: 100 } }])).last.error, /None came at all\. Does your app send to localhost, port \d+/);
  const { last, steps } = await run([
    { tap: 'Join' }, { assertMailed: { text: 'Confirm your address', to: 'ada@example.com' } }, { openMail: 'T-4711' }, { assertVisible: 'Your code is T-4711' }, { remember: { matches: 'Your code is (\\S+)', as: 'code' } },
    'back', { assertVisible: 'The shop' }, { type: { text: '${code}', into: 'Code' } },
    { openMail: 'Confirm' }, { tap: 'Confirm' }, { assertVisible: 'Confirmed' }, { assertAddress: '/yes' },
  ]);
  assert.equal(last.error, undefined);
  assert.equal(steps[1].output, '"Confirm your address" to ada@example.com');
  assert.match((await run([{ assertMailed: { text: 'Invoice', timeout: 100 } }])).last.error, /^no mail with "Invoice" after 0\.1s\. These came: "Confirm your address" to ada@example\.com$/);
  // Another person sees the same mails, and a new `mail` step begins with none.
  assert.equal((await run([{ person: 'Ben' }, { openMail: 'Confirm' }, { assertVisible: 'Your code is T-4711' }])).last.error, undefined);
  assert.match((await run([{ mail: port }, { assertMailed: { to: 'ada@example.com', timeout: 100 } }])).last.error, /^no mail to ada@example\.com after/);
  await driver.stop();
  await assert.rejects(talk(port, []), /ECONNREFUSED/);
});

test('a mail stays in front, also on a busy computer', async (t) => {
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  t.after(() => driver.stop());
  await driver.open('data:text/html,<p>The shop</p>');
  // A busy computer: the tab answers only once the mail is on its way, and the mail comes later still.
  const Page = Object.getPrototypeOf(driver.page);
  const { evaluate, goto } = Page;
  const pause = (ms) => new Promise((done) => setTimeout(done, ms));
  t.after(() => Object.assign(Page, { evaluate, goto }));
  Page.evaluate = async function late(...args) {
    const answer = await evaluate.apply(this, args);
    if (/timeOrigin/.test(args[0])) await pause(200);
    return answer;
  };
  Page.goto = async function later(...args) {
    await pause(500);
    return goto.apply(this, args);
  };
  await driver.openMail({ page: '<p>Your code</p>' });
  assert.match(driver.page.url(), /mail\.localhost/);
});

test('mail steps are checked before anything starts', () => {
  const bad = [{ mail: 'shop' }, { mail: 0 }, { mail: 70_000 }, { assertMailed: {} }, { assertMailed: { text: ' ' } }, { openMail: { to: ['a'] } }];
  for (const step of bad) assert.throws(() => parseFlow({ steps: [step] }), /mail needs|assertMailed needs|must be/i, JSON.stringify(step));
  assert.throws(() => checkRequest({ target: 'android', steps: parseFlow({ steps: [{ mail: 1025 }] }).steps }), /mail works on browser only/);
});
