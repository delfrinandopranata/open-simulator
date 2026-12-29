import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

const VIEW = '<!doctype html><meta name="viewport" content="width=device-width">';

/** Everything on one page, because each look takes 11 seconds. */
const RESTLESS = `${VIEW}<style>
  body { margin:0 }
  @keyframes run { from { transform:translateX(0) } to { transform:translateX(-300px) } }
  @keyframes turn { to { transform:rotate(360deg) } }
  #ticker { display:inline-block; white-space:nowrap; animation:run 5s linear infinite }
  #loading { width:30px; height:30px; animation:turn 1s linear infinite }
  #slides { display:flex; width:200px; overflow:hidden } #slides p { flex:0 0 200px; transition:transform .3s }
</style>
<h1>Shop</h1><div id="ticker"><b>Sale</b> until Sunday</div>
<div id="slides"><p>Shoes</p><p>Hats</p><p>Coats</p></div>
<div id="loading"></div><p id="late">Moves once</p>
<video id="film" muted autoplay width="100" height="60"></video>
<div style="height:3000px"></div><div id="below" style="animation:run 1s linear infinite">Far below</div>
<canvas id="canvas" width="100" height="60" hidden></canvas>
<script>
  let turned = 0;
  setInterval(() => { turned = (turned + 1) % 3; for (const slide of slides.children) slide.style.transform = 'translateX(' + turned * -200 + 'px)' }, 3000);
  setTimeout(() => { late.style.marginTop = '40px' }, 1500);
  const context = canvas.getContext('2d');
  setInterval(() => { context.fillStyle = context.fillStyle === '#000000' ? '#ff0000' : '#000000'; context.fillRect(0, 0, 100, 60) }, 100);
  film.srcObject = canvas.captureStream();
</script>`;
const CALM = `${RESTLESS.replace(/<script>.*<\/script>/s, '')}<style>@media (prefers-reduced-motion: reduce) { * { animation:none !important } }</style>`;

test('what moves on although a person asked for less motion is found', async () => {
  const driver = await createDriver('browser', { device: 'Pixel 9' });
  const run = (step) => runStep(driver, normalizeStep(step));
  const wish = () => driver.page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  try {
    await driver.page.setContent(RESTLESS);
    await assert.rejects(run('assertCalm'), (err) => {
      const [, ...lines] = err.message.split('\n');
      assert.deepEqual(lines, ['div#ticker "Sale until Sunday" keeps moving', 'div#slides "Shoes Hats Coats" keeps moving', 'video#film plays by itself, without a button to stop it']);
      return true;
    });
    assert.equal(await wish(), false);

    await run({ prefers: 'reduced motion' });
    await driver.page.goto('about:blank'); // ends the timers of the page before
    await driver.page.setContent(CALM);
    await run('assertCalm');
    assert.equal(await wish(), true, 'what the flow asked for stays');
  } finally {
    await driver.stop();
  }
});
