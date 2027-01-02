import assert from 'node:assert/strict';
import { test } from 'node:test';
import { judgeContacts } from '../src/contacts.js';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const whatOf = (href, text = '', texts = []) => judgeContacts({ links: href ? [{ href, text, name: '' }] : [], texts }).wrong.map(({ what }) => what)[0];

test('a number may show without the codes of its country and town', () => {
  for (const [href, text] of [
    ['tel:+49301234599', '030 / 123 45 99'],
    ['tel:+49301234599', '+49 (0)30 1234599'],
    ['tel:+6281234567801', '0812-3456-7801'],
    ['tel:%2B12128675309,12', '(212) 867-5309 ext. 12'],
    ['tel:112', 'Emergency 112'],
    ['tel:+18003569377', '1-800-FLOWERS'],
    ['https://wa.me/6281234567801?text=Hi', 'WhatsApp 0812 3456 7801'],
    ['https://wa.me/message/ABC123', 'WhatsApp'],
    ['https://wa.me/?text=Look', 'Share'],
  ]) assert.equal(whatOf(href, text), undefined, `${href} ${text}`);
});

test('a number that leads elsewhere or nowhere is found', () => {
  assert.equal(whatOf('tel:+49301234599', '030 1234588'), 'calls +49301234599, another number than it shows');
  assert.equal(whatOf('tel:', 'Call us'), 'calls nobody, as its address holds no number');
  assert.equal(whatOf('tel:{{phone1}}', 'Call us'), 'calls "{{phone1}}", which is no number');
  assert.match(whatOf('tel:+49(0)301234599', 'Call us'), /with the 0 in brackets/);
  assert.match(whatOf('tel:+1-212-555-0123', 'Call us'), /looks like one from a template/);
  assert.match(whatOf('tel:+1111111111', 'Call us'), /looks like one from a template/);
  assert.match(whatOf('tel:+1234567890', 'Call us'), /looks like one from a template/);
  assert.match(whatOf('https://wa.me/081234567801', 'WhatsApp'), /has no code of a country/);
  assert.equal(whatOf('https://api.whatsapp.com/send?phone=6281234567801', '0812 3456 7802'), 'opens WhatsApp with 6281234567801, another number than it shows');
});

test('a mail address that leads elsewhere or nowhere is found', () => {
  assert.equal(whatOf('mailto:Help@shop.test?subject=Hi', 'help@shop.test'), undefined);
  assert.equal(whatOf('mailto:Shop%20%3Chelp@shop.test%3E', 'Write'), undefined);
  assert.equal(whatOf('mailto:?subject=Look', 'Share by mail'), undefined);
  assert.equal(whatOf('mailto:help@shop.test', 'sales@shop.test'), 'writes to help@shop.test, another address than it shows');
  assert.equal(whatOf('mailto:help(at)shop.test', 'Write'), 'writes to "help(at)shop.test", which is no mail address');
  assert.equal(whatOf('mailto:', 'Write'), 'writes to nobody, as its address is empty');
  assert.match(whatOf('mailto:info@example.com', 'Write'), /looks like one from a template/);
  assert.equal(whatOf('mailto:ada@example.com', 'ada@example.com'), undefined, 'a customer in a test');
});

test('a page is read with its closed menus, and a number in the footer that is no link is found', async () => {
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  const check = async (body, step = 'assertContacts') => {
    await driver.open(`data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><html lang="en"><title>Shop</title>${body}</html>`)}`);
    return (await runStep(driver, normalizeStep(step), {})).text;
  };
  try {
    const menu = '<details><summary>Menu</summary><a href="tel:+49301234599">030 1234588</a></details>';
    await assert.rejects(check(menu), /^Error: people do not reach whom they want to:\n"030 1234588" calls \+49301234599, another number than it shows$/);
    assert.equal(await check(menu, { assertContacts: { except: '1234588' } }), '1 link to a phone number fits what shows');
    const footer = '<p>Order +49 30 7654321</p><footer>Call +49 30 1234599</footer>';
    await assert.rejects(check(footer), /^Error: people do not reach whom they want to:\n"\+49 30 1234599" is no link/);
    assert.equal(await check(`${footer}<a href="tel:+49301234599">Call</a><a href="mailto:help@shop.test">Write</a>`), '1 link to a phone number and 1 link to a mail address fit what shows');
    assert.equal(await check('<p>Hello</p>'), 'no link here calls or writes to somebody');
  } finally {
    await driver.stop();
  }
});
