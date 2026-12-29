import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const VIEW = '<!doctype html><meta name="viewport" content="width=device-width">';
const rows = (count, from = 1) => Array.from({ length: count }, (_, i) => `<p>Row ${i + from}</p>`).join('');

for (const device of ['Desktop Chrome', 'Pixel 9']) {
  test(`what a page loses on paper is found (${device})`, async () => {
    const driver = await createDriver('browser', { device });
    const run = (step) => runStep(driver, normalizeStep(step));
    const show = (html) => driver.page.setContent(VIEW + html);
    const fails = async (html, why) => {
      await show(html);
      await assert.rejects(run('assertPrints'), (err) => {
        assert.match(err.message, why);
        assert.equal(err.message.split('\n').length, 2, err.message);
        return true;
      });
    };
    try {
      // A long page goes on on the next sheet, also when its body scrolls, and small overflows on purpose are fine.
      await show(`<style>body { overflow:auto }</style><h1>Invoice</h1>${rows(100)}<p style="width:80px; overflow:hidden; white-space:nowrap; text-overflow:ellipsis">A long name of a product</p>`);
      assert.match((await run('assertPrints')).text, /^about [45] sheets of A4$/);

      const app = `<style>body { margin:0 } main { height:100vh; overflow:auto }</style><main id="list">${rows(100)}</main>`;
      await fails(app, /\nmain#list prints only the part that shows: \d\d texts are missing, from "Row 3\d" on$/);
      await run({ assertPrints: { except: ['main#list'] } });
      await show(`${app}<style>@media print { main { height:auto; overflow:visible } }</style>`);
      await run('assertPrints');

      await fails(`<h1>Prices</h1><div class="table" style="overflow-x:auto"><div style="width:1500px; display:flex; justify-content:space-between"><b>From</b><b>Until</b></div></div>`, /\ndiv\.table prints only the part that shows: 1 text is missing, from "Until" on$/);
      await fails(`<h1>Letter</h1><textarea rows="3">${'Dear Ada\n'.repeat(20)}</textarea>`, /\ntextarea prints only .* somebody wrote in it is missing$/);
      await fails(`<h1>Letter</h1><div id="cookies" style="position:fixed; bottom:0"><p>We use cookies</p><button>Fine</button></div>`, /\ndiv#cookies "We use cookies Fine" is drawn on every sheet, over what stands there$/);
      await fails('<h1>Plan</h1><div id="plan" style="width:1800px">Year</div>', /\ndiv#plan is 2\.\d times as wide as the sheet/);
      // Bootstrap 4 asks for a larger sheet, and tickets for one of their own.
      await show('<style>@media print { @page { size: a3 } body { min-width:992px } }</style><h1>Plan</h1>');
      assert.deepEqual(await run('assertPrints'), { text: 'about 1 sheet of A3' });
      await show('<style>@page { size: A4 landscape } @page :first { size: a5 }</style><h1>Plan</h1><div style="width:1040px">Year</div>');
      assert.deepEqual(await run('assertPrints'), { text: 'about 1 sheet of A4, laid across' });
      await fails('<style>@page { size: 80mm 200mm }</style><h1>Ticket</h1><div id="seat" style="width:500px">Row 3</div>', /\ndiv#seat is 2\.\d times as wide as the sheet/);
      await fails('<style>@media print { body { display:none } }</style><h1>Ticket</h1>', /\nthe sheet stays empty/);

      // What the page opens for printing counts, and everything is as before afterwards.
      await show(`<h1>Recipe</h1><div id="steps" style="height:50px; overflow:auto">${rows(30)}</div><div style="height:3000px"></div><script>
        addEventListener('beforeprint', () => { steps.style.height = 'auto' });
        addEventListener('afterprint', () => { steps.style.height = '50px' })</script>`);
      const state = () => driver.page.evaluate(() => [innerWidth, innerHeight, scrollY, steps.style.height, matchMedia('print').matches]);
      await driver.page.evaluate(() => scrollTo(0, 500));
      const before = await state();
      await run('assertPrints');
      assert.deepEqual(await state(), before);
      assert.equal(before[2], 500);
    } finally {
      await driver.stop();
    }
  });
}
