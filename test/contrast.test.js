import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';

const LONG = 'npx a-command that is much longer than the screen of a phone and so scrolls sideways in its box';
const code = (color, inside = '') => `<div style="background: #1b2550; margin: 9px"><pre style="overflow-x: auto; padding: 9px; color: ${color}">${LONG}${inside}</pre></div>`;
const page = (body) => `data:text/html,${encodeURIComponent(`<!doctype html><meta name="viewport" content="width=device-width"><title>Tea</title><body style="background: #f1f0f6">${body}`)}`;

test('words that scroll sideways are judged on the box around them', async () => {
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  try {
    // The middle of the words lies past the edge of the dark box, where only the page would be behind them.
    await driver.open(page(code('#f1f0f6')));
    assert.deepEqual(await driver.pale(), { found: [], unclear: 0 });
    await driver.open(page(code('#34458c')));
    const { found } = await driver.pale();
    assert.deepEqual(found.map(({ text, words, ground }) => ({ text, words, ground })), [{ text: LONG, words: '#34458c', ground: '#1b2550' }]);
    // A background of their own scrolls with the words.
    await driver.open(page(code('#f1f0f6', '<br><span style="background: #ffffff; color: #eeeeee">' + LONG + '</span>')));
    assert.deepEqual((await driver.pale()).found.map(({ ground }) => ground), ['#ffffff']);
  } finally {
    await driver.stop();
  }
});

test('a button that is switched off by its class alone may be pale', async () => {
  const driver = await createDriver('browser', { device: 'Desktop Chrome' });
  const link = (name) => `<a href="#" class="${name}" style="display: inline-block; background: #dddddd; color: #bbbbbb">Deploy</a>`;
  try {
    await driver.open(page(link('button disabled')));
    assert.deepEqual(await driver.pale(), { found: [], unclear: 0 });
    await driver.open(page(link('button')));
    assert.equal((await driver.pale()).found.length, 1);
  } finally {
    await driver.stop();
  }
});
