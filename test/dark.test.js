import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const page = (css, body) => `<!doctype html><meta name="viewport" content="width=device-width"><style>#card { width: 300px; height: 200px; background: #fff }</style><style>${css}</style>${body}`;
const DARK = '@media (prefers-color-scheme: dark) { body { background: #111; color: #eee; transition: background 0.4s }';

test('assertDark finds what stays bright, and puts the page back', async () => {
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  const run = (step) => runStep(driver, normalizeStep(step));
  const check = async (html, step = 'assertDark') => {
    await driver.page.setContent(html);
    return run(step);
  };
  const card = '<div id="card">Order 7<p style="background: #fff; height: 100px">Tea</p></div>';
  try {
    // White buttons and a cover that lies under something dark are fine.
    const cover = '<div style="background: #fff; height: 100px"><div style="background: #222; height: 100px">Menu</div></div>';
    assert.deepEqual(await check(page(`${DARK} #card { background: #222 } p { background: #333 !important } }`, `${card}${cover}<button style="background: #fff; width: 300px; height: 60px">Buy</button>`)), {});
    assert.equal(await driver.page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches), false);

    await assert.rejects(check(page(`${DARK} }`, `${card}<input placeholder="Name" value="Ada">`)), (err) => {
      assert.match(err.message, /^parts of the dark design are bright:\ndiv#card "Order 7 Tea" at 8,8 stays #ffffff\ninput "Name" at \d+,\d+ stays #ffffff\nFields follow with color-scheme: dark in the CSS$/);
      return true;
    });
    assert.deepEqual(await check(page(`${DARK} }`, card), { assertDark: { except: 'div#card' } }), {});
    await assert.rejects(check(page('', card)), /are bright:\nthe page itself stays #ffffff\nIt has no dark design, or does not follow the device/);
    // Without a color of its own, a page is dark if it says that it can be.
    assert.deepEqual(await check(page(':root { color-scheme: light dark }', '<p>Tea</p><input placeholder="Name">')), {});
    assert.deepEqual(await check(page('', '<div style="background: #111; position: fixed; inset: 0">An app that draws its own ground</div>')), {});
    assert.match((await check(page('@media (prefers-color-scheme: dark) { html { filter: invert(1) } }', card))).text, /turns its colors around/);

    // A flow that is dark already stays so.
    await run({ appearance: 'dark' });
    await check(page(`${DARK} }`, '<p>Tea</p>'));
    assert.equal(await driver.page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches), true);
  } finally {
    await driver.stop();
  }
});
