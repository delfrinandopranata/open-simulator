import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const page = (body) => `data:text/html,${encodeURIComponent(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Tea</title><style>body { margin: 8px; font: 16px/1.2 monospace } .box { position: relative; overflow: hidden; width: 120px }</style>${body}`)}`;

test('texts that need more room', async () => {
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  const check = async (body, step = 'assertRoom') => {
    await driver.open(page(body));
    const before = await driver.page.content();
    try {
      return (await runStep(driver, normalizeStep(step))).text;
    } catch (err) {
      return err.message;
    } finally {
      assert.equal(await driver.page.content(), before);
    }
  };
  try {
    assert.equal(await check('<h1>Our teas</h1><p>Green tea</p>'), '2 texts have room to grow');
    // The words fit as they are, and no longer once there are more of them.
    assert.equal(await check('<div class="box" style="white-space: nowrap">Order now</div>'), `texts have too little room when they are 35% longer, as in a translation:
"Order now" in div.box at 8,8 is cut off by 5
Let boxes grow with their words: min-height in place of height, and no fixed width`);
    assert.match(await check('<div class="box" style="height: 40px">Order green tea</div>', { assertRoom: { longer: 0 } }), /^texts have too little room when they are spaced as WCAG 1.4.12 allows people to do:\n"Order green tea" in div.box at 8,8 is cut off by \d+\nLet/);
    assert.match(await check('<div style="height: 20px; width: 120px">Order it now</div><p style="margin: 0">Terms</p>', { assertRoom: { longer: 60 } }), /60% longer.*\n"Order it now" in div at 8,8 lies over "Terms"/);
    assert.match(await check(`<p style="white-space: nowrap">${'Green tea '.repeat(3)}</p>`), /the page scrolls sideways by \d+, up to "Green tea Green tea Green tea" in p/);

    // What ends in dots on purpose, scrolls, or was cut off before.
    for (const style of ['white-space: nowrap; text-overflow: ellipsis', 'white-space: nowrap; overflow-x: auto', 'white-space: nowrap; width: 40px']) assert.equal(await check(`<div class="box" style="${style}">Order now</div>`), '1 text has room to grow');
    // A dialog lies over other words anyway.
    assert.equal(await check('<p style="margin: 0">Terms and more</p><div style="position: absolute; top: 24px; left: 8px; background: white">Hello there</div>'), '2 texts have room to grow');
    assert.equal(await check('<div class="box" style="white-space: nowrap">Order now</div>', { assertRoom: { except: 'Order' } }), '1 text has room to grow');
    assert.equal(await check('<div class="box" style="white-space: nowrap">Order now</div>', { assertRoom: { longer: 0 } }), '1 text has room to grow');
    assert.match(await check('<img alt="Tea">'), /there is no text on the page/);
  } finally {
    await driver.stop();
  }
});

test('how much longer the texts get', () => {
  assert.equal(normalizeStep('assertRoom').longer, 35);
  assert.throws(() => normalizeStep({ assertRoom: { longer: '35%' } }), /longer must be a number of percent from 0 to 200/);
});
