import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { isLocal } from '../src/drivers/address.js';
import { judgeLinks } from '../src/links.js';

const page = 'https://shop.example/';
const judge = async (links, answers = {}, from = page) => {
  const asked = [];
  const ask = async (address) => {
    asked.push(address);
    return answers[address] ?? { status: 200 };
  };
  return { ...(await judgeLinks({ page: from, links }, { ask, isLocal })), asked };
};

test('links that lead nowhere are listed, and those that only refuse programs are not', async () => {
  const links = ['gone', 'broken', 'refused', 'dead', 'fine'].map((name) => ({ name, address: `${page}${name}` }));
  const { problems, followed } = await judge([...links, { name: 'Mail', address: 'mailto:a@shop.example' }, { name: 'Prices', address: `${page}#prices`, lost: 'prices' }, { name: 'Home', address: `${page}#top` }], {
    [`${page}gone`]: { status: 404 }, [`${page}broken`]: { status: 502 }, [`${page}refused`]: { status: 403 }, [`${page}dead`]: { error: 'getaddrinfo ENOTFOUND' },
  });
  assert.deepEqual(problems, [
    '"Prices" leads to #prices, and nothing on this page has that id',
    '"gone" leads to https://shop.example/gone, which answers 404',
    '"broken" leads to https://shop.example/broken, which answers 502',
    '"dead" leads to https://shop.example/dead, which does not answer: getaddrinfo ENOTFOUND',
  ]);
  assert.equal(followed, 5);
});

test('each page is asked for once, and never one that may sign out or change something', async () => {
  const { asked, risky } = await judge([
    { name: 'A', address: `${page}a` }, { name: 'A again', address: `${page}a#part` },
    { name: 'Bye', address: `${page}logout` }, { name: 'Sign out', address: `${page}bye` }, { name: 'X', address: `${page}items/3/delete` }, { name: 'Y', address: `${page}item?action=delete&id=3` },
  ]);
  assert.deepEqual([asked, risky], [[`${page}a`], 4]);
});

test('a link to the computer of its maker is a problem on a real site only', async () => {
  const links = [{ name: 'Admin', address: 'http://localhost:3000/admin' }];
  assert.match((await judge(links)).problems[0], /^"Admin" leads to http:\/\/localhost:3000\/admin, which only works on the computer/);
  assert.deepEqual((await judge(links, {}, 'http://localhost:3000/')).problems, []);
});

test('a page with very many links says how many were not followed', async () => {
  const { followed, more } = await judge(Array.from({ length: 230 }, (_, i) => ({ name: `${i}`, address: `${page}${i}` })));
  assert.deepEqual([followed, more], [200, 30]);
});

test('a link that opens a menu may name anything', async () => {
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  try {
    await driver.page.setContent(`<title>Tea</title><a href="#menu" data-bs-toggle="dropdown">Shop</a> <a href="#more" role="button" aria-expanded="false">More</a>
      <a href="#prices">Prices</a> <h2 id="teas">Teas</h2><a href="#teas">Teas</a> <a href="#0">Like</a> <ul><li id="tab-8f6b"><a href="#8f6b">Flow 1</a></li></ul>`);
    assert.deepEqual((await driver.deadLinks()).problems, ['"Prices" leads to #prices, and nothing on this page has that id']);
  } finally {
    await driver.stop();
  }
});
