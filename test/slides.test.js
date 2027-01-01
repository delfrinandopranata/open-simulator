import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

let phone, desktop;
before(async () => { [phone, desktop] = await Promise.all(['Pixel 9', 'Desktop Chrome'].map((device) => createDriver('browser', { device }))); });
after(() => Promise.all([phone?.stop(), desktop?.stop()]));
const check = async (driver, body, step = {}) => {
  await driver.open(`data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Tea</title><h1>Green tea</h1>${body}<p style="height:2000px">Write to us</p>`)}`);
  try {
    return (await runStep(driver, normalizeStep({ assertSlides: { text: 'Next', timeout: 500, ...step } }))).text;
  } catch (err) {
    return err.message;
  }
};
const WRONG = 'the carousel that "Next" turns does not work for everybody:\n';
/** Three slides side by side. Each name in `wrong` takes one thing away that a good one has. */
const slides = (...wrong) => `<section id="s" style="overflow:hidden;touch-action:${wrong.includes('stuck') ? 'none' : 'pan-y'}"><div id="row" style="display:flex;transition:transform .2s">${['Sencha', 'Matcha', 'Hojicha'].map((name) => `<div style="flex:0 0 100%;height:300px"><h2 style="margin-top:90px">${name}</h2><a href="#${name}">Buy ${name}</a></div>`).join('')}</div></section>
<${wrong.includes('span') ? 'span' : 'button'} id="next">Next</${wrong.includes('span') ? 'span' : 'button'}>${wrong.includes('pause') ? '<button>Pause</button>' : ''}<script>
  const wrong = new Set('${wrong.join(' ')}'.split(' '));
  let at = 0, from;
  const go = (i) => { at = (i + 3) % 3; row.style.transform = 'translateX(-' + at * 100 + '%)'; [...row.children].forEach((one, n) => { if (!wrong.has('hidden')) one.inert = n !== at; }); };
  go(0);
  next.onclick = ({ detail }) => { if (!(wrong.has('keys') && !detail)) go(at + 1); };
  s.ontouchstart = (e) => { from = e.touches[0].clientX; };
  s.ontouchend = (e) => { const by = e.changedTouches[0].clientX - from; if (!wrong.has('finger') && Math.abs(by) > 40) go(at - Math.sign(by)); };
  if (wrong.has('itself')) setInterval(() => go(at + 1), 2500);
</script>`;

test('carousels that everybody can use pass', async () => {
  const [touch, mouse] = await Promise.all([check(phone, slides()), check(desktop, slides('finger'))]);
  assert.equal(touch, 'turns with "Next", the keyboard and a finger');
  assert.equal(mouse, 'turns with "Next" and the keyboard');
  // The browser itself scrolls this one, also to what Tab leads to.
  const scrolls = `<div id="s" style="display:flex;overflow-x:auto;scroll-snap-type:x mandatory">${['Sencha', 'Matcha', 'Hojicha'].map((name) => `<div style="flex:0 0 100%;scroll-snap-align:start;height:300px"><h2>${name}</h2><a href="#a">Buy ${name}</a></div>`).join('')}</div><button onclick="s.scrollBy({ left: s.clientWidth, behavior: 'smooth' })">Next</button>`;
  assert.equal(await check(phone, scrolls), 'turns with "Next", the keyboard and a finger');
});

test('what carousels do wrong is found', async () => {
  const cases = {
    keys: 'neither Enter nor the space bar turns it with "Next"',
    finger: 'a finger that swipes over it does not turn it',
    stuck: 'a finger that scrolls down over it does not move the page. Give it touch-action: pan-y',
    span: 'the Tab key does not reach "Next". Use a button',
    itself: 'it moves by itself, and has no button that stops it. Give it one that is called "Pause", or let people turn it themselves',
  };
  for (const [wrong, line] of Object.entries(cases)) assert.equal(await check(phone, slides(wrong)), WRONG + line, wrong);
  assert.match(await check(phone, slides('hidden')), /\nTab leads to "Buy \w+", "Buy \w+" on slides that nobody sees\. Give them inert/);
  assert.equal(await check(phone, slides('itself', 'pause')), 'turns with "Next", the keyboard and a finger');
  assert.equal(await check(desktop, slides('keys'), { except: 'space bar' }), 'turns with "Next" and the keyboard');
});

test('what turns nothing says so', async () => {
  assert.match(await check(desktop, '<button>Next</button>'), /^no other slide shows after a tap on "Next"/);
});
