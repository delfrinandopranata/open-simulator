import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { parseFlow } from '../src/flow.js';
import { readMail } from '../src/mail.js';
import { runFlow } from '../src/runner.js';
import { freePort } from './helpers/free-port.js';

const DOT = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

test('a mail is shown as it is by Gmail, by Outlook and on a phone', async (t) => {
  const server = createServer((req, res) => res.writeHead(200, { 'content-type': 'image/png' }).end(Buffer.from(DOT, 'base64')));
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const outDir = await mkdtemp(join(tmpdir(), 'mail-reads-'));
  const driver = await createDriver('browser', { device: 'Desktop Chrome' });
  t.after(async () => {
    await driver.stop();
    await rm(outDir, { recursive: true });
    server.close();
    server.closeAllConnections();
  });
  const base = `http://localhost:${server.address().port}`;
  const nobody = `http://localhost:${await freePort()}`;
  const check = async (body, { subject = 'Your order', from = 'shop@shop.example', except, files = '' } = {}) => {
    const html = `Content-Type: text/html; charset=utf-8\r\n\r\n<!doctype html><html><body>${body}</body></html>`;
    const mail = files ? `Content-Type: multipart/related; boundary=b\r\n\r\n--b\r\n${html}\r\n--b\r\n${files}\r\n--b--` : html;
    await driver.openMail(readMail(Buffer.from(`Subject: ${subject}\r\nFrom: ${from}\r\n${mail}`)));
    const { steps } = await runFlow(driver, parseFlow({ steps: [{ assertMailReads: { except } }] }), { outDir });
    return steps.at(-1);
  };
  const passes = async (...args) => assert.equal((await check(...args)).error, undefined, args[0].slice(0, 200));
  const fails = async (wanted, ...args) => assert.match((await check(...args)).error ?? 'passed', wanted, args[0].slice(0, 200));

  const good = `<style>@media (max-width: 600px) { table { width: 100% !important } }</style><table width="600" style="max-width: 100%"><tr><td><a href="${base}"><img src="${base}/logo.png" alt="Tea Shop" width="120"></a><p>Hello Ada</p><p><a href="${base}/order/7">Your order</a> or <a href="mailto:help@shop.example">write to us</a></p><img src="${base}/line.png" alt="" width="50"><img src="${base}/seen.gif" width="1" height="1"></td></tr></table>`;
  assert.equal((await check(good)).output, 'it fits a phone and holds nothing that Gmail or Outlook leaves out, in 3 links and 2 pictures');
  await passes('<p>Hello</p><img src="cid:logo" alt="Tea">', { files: `Content-Type: image/png\r\nContent-ID: <logo>\r\nContent-Transfer-Encoding: base64\r\n\r\n${DOT}` });
  await passes('<p>Hello</p><div style="display:grid"><p>One</p></div><div style="display:flex"><p>A</p><p>B</p></div><div hidden style="position:absolute">Away</div>');

  await fails(/^the mail does not arrive as it should:\n"Hello undefined": a value is missing$/, '<p>Hello undefined</p>');
  await fails(/the subject "Order \{\{id\}\}": a placeholder was not filled in/, '<p>Hello</p>', { subject: 'Order {{id}}' });
  await fails(/it has no subject\nit does not say who sent it/, '<p>Hello</p>', { subject: '', from: '' });
  await fails(/it is empty/, '');
  await fails(/the link "Order" leads to "\/order\/7", and in a mail nobody knows on which site that is/, '<a href="/order/7">Order</a>');
  await fails(/the link "Order" leads to "www\.shop\.example"/, '<a href="www.shop.example">Order</a>');
  await fails(/the link "Order" leads to "https:\/\/undefined\/order", which has no site in it/, '<a href="https://undefined/order">Order</a>');
  await fails(/the link "Order" leads nowhere\nthe link "Pay" leads nowhere/, '<a href="#">Order</a><a href="">Pay</a>');
  await fails(/the link "Confirm" leads to localhost:\d+, where nothing answers/, `<a href="${nobody}/confirm">Confirm</a>`);
  await fails(/the picture "logo\.png" has no alt/, `<p>Hello</p><img src="${base}/a/logo.png?x=1" width="50">`);
  await fails(/the picture "logo\.png" is a link and has an empty alt/, `<p>Hello</p><a href="${base}"><img src="${base}/logo.png" alt="" width="50"></a>`);
  await fails(/the picture "Tea" is an SVG/, `<p>Hello</p><img src="${base}/logo.svg" alt="Tea" width="50" height="50">`);
  await fails(/the picture "Tea" stands in the mail as a data: address/, `<p>Hello</p><img src="data:image/png;base64,${DOT}" alt="Tea" width="50">`);
  await fails(/the picture "Tea" has the address "\/logo\.png"/, '<p>Hello</p><img src="/logo.png" alt="Tea" width="50" height="50">');
  await fails(/the picture "Tea" names a file that is not in the mail/, '<p>Hello</p><img src="cid:gone" alt="Tea" width="50" height="50">');
  await fails(/a drawing stands in the mail as <svg>/, '<p>Hello</p><svg width="20" height="20"><path d="M0 0h9v9z"/></svg>');
  await fails(/its HTML has 1\d\d KB, and Gmail cuts a mail off after 102 KB/, `<p>Hello</p>${'<p>Tea and more tea</p>'.repeat(5000)}`);
  await fails(/a <style> has 9\d\d\d letters/, `<style>${'.a{color:red}'.repeat(700)}${'/* */'.repeat(120)}</style><p>Hello</p>`);
  await fails(/its styles come from "https:\/\/shop\.example\/mail\.css"/, '<link rel="stylesheet" href="https://shop.example/mail.css"><p>Hello</p>');
  await fails(/"One Two" in <div\.row> is laid out with display: grid/, '<div class="row" style="display:grid;grid-template-columns:1fr 1fr"><p>One</p><p>Two</p></div>');
  await fails(/"Sale" in <b> is put in its place with position/, '<p>Hello</p><div style="position:relative"><b style="position:absolute;top:0">Sale</b></div>');
  await fails(/it is 6\d\d wide on a phone with 375.*The widest is <table> with 600/s, '<table width="600"><tr><td>Hello</td></tr></table>');
  await passes('<p>Hello undefined</p>', { except: 'Hello undefined' });

  await driver.open(base);
  const { steps } = await runFlow(driver, parseFlow({ steps: ['assertMailReads'] }), { outDir });
  assert.match(steps[0].error, /^no mail is open here/);
});
