import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep, WIDTHS } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const PAGE = `<!doctype html><meta name="viewport" content="width=device-width"><style>
  body { margin: 0 } #menu { width: 700px } @media (max-width: 767px) { #menu { width: auto } } @media (min-width: 1000px) { #side { width: 1300px } }
</style><p id="menu">Menu</p><p id="side">Beside it</p><p style="height: 4000px">Long</p>`;

for (const device of ['Pixel 9', 'Desktop Chrome']) {
  test(`assertFits tries other widths, and puts the page back on ${device}`, async () => {
    const driver = await createDriver('browser', { device });
    const run = (step) => runStep(driver, normalizeStep(step));
    try {
      await driver.page.setContent(PAGE);
      await driver.page.evaluate(() => scrollTo(0, 900));
      const before = driver.page.viewportSize();
      assert.deepEqual(await run({ assertFits: { widths: [320, 768] } }), { text: 'fits at 320, 768' });
      await assert.rejects(run({ assertFits: { widths: 'all' } }), (err) => {
        assert.match(err.message, /^the page does not fit a screen 1024 wide:\np#side "Beside it" at \S+ is 1300 wide and sticks out by 276, so the page scrolls sideways$/);
        return true;
      });
      assert.deepEqual(await run({ assertFits: { widths: 1024, except: 'p#side' } }), { text: 'fits at 1024' });
      assert.deepEqual(driver.page.viewportSize(), before);
      // A page without a viewport line is small at every width, and says so once.
      if (device === 'Pixel 9') {
        await driver.page.setContent('<!doctype html><p>Tea</p>');
        await assert.rejects(run({ assertFits: { widths: 'all' } }), (err) => err.message.match(/shows small on this phone/g).length === 1);
        return;
      }
      assert.equal(await driver.page.evaluate(() => scrollY), 900);
    } finally {
      await driver.stop();
    }
  });
}

test('widths takes all, one or a list, and each only once', () => {
  const widths = (value) => normalizeStep({ assertFits: { widths: value } }).widths;
  assert.deepEqual(widths('all'), WIDTHS.all);
  assert.deepEqual(widths(320), [320]);
  assert.deepEqual(widths([320, 768, 320]), [320, 768]);
});
