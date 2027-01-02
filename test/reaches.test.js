import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

/** A list that loads more when its end comes near, `rounds` times. */
const page = ({ rounds = 0, wait = 50, style = '', bar = '', start = '<main id="list">', end = '</main><footer><a href="/imprint">Imprint</a></footer>' } = {}) => `<!doctype html><html lang="en"><title>News</title>
<meta name="viewport" content="width=device-width"><style>body { margin: 0 } article { height: 200px } footer { height: 60px } ${style}</style>${start}${end}${bar}<script>
let rounds = ${rounds};
let busy = false;
const add = () => { for (let i = 0; i < 10; i++) document.querySelector('#list').append(Object.assign(document.createElement('article'), { textContent: 'News' })); };
add();
addEventListener('scroll', (e) => {
  const at = e.target === document ? document.scrollingElement : e.target;
  if (busy || !rounds || at.scrollTop + at.clientHeight < at.scrollHeight - 300) return;
  busy = true;
  rounds--;
  setTimeout(() => { add(); busy = false; }, ${wait});
}, true);
</script></html>`;

let driver;
before(async () => {
  driver = await createDriver('browser', { device: 'Desktop Chrome' });
});
after(() => driver.stop());
const check = async (html, more = {}) => {
  // Just more than the second that something has to stand still.
  await driver.open(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  return (await runStep(driver, normalizeStep({ assertReaches: { text: 'Imprint', timeout: 1_300, ...more } }), {})).text;
};

test('a footer that stands still at the end of the page is reached', async () => {
  assert.equal(await check(page()), 'reached at the end of the page');
  assert.equal(await check(page({ rounds: 3 })), 'reached after going to the end 4 times', 'the list is over at some time');
  assert.equal(await check(page({ rounds: 99, wait: 1_500 })), 'reached at the end of the page', 'there is time to tap it');
});

test('a footer that a list without an end pushes away is found', async () => {
  await assert.rejects(check(page({ rounds: 99 })), /"Imprint" cannot be reached: each time somebody comes to the end of the page, more loads and pushes it away, 10 times in a row \(the page grew from 2060 to 20060 px\)/);
  const inList = page({ rounds: 99, style: '#all { height: 100vh; overflow-y: auto }', start: '<div id="all"><main id="list">', end: '</main><footer><a href="/imprint">Imprint</a></footer></div>' });
  await assert.rejects(check(inList), /cannot be reached/, 'also where a list scrolls and not the page');
});

test('a footer under a bar, and one that is not there, are found', async () => {
  const bar = '<div style="position: fixed; bottom: 0; left: 0; right: 0; height: 80px; background: white">Get the app</div>';
  await assert.rejects(check(page({ bar })), /"Imprint" is still covered by .*Get the app.* at the very end of the page\. Leave room/);
  assert.equal(await check(page({ bar, style: 'body { padding-bottom: 80px }' })), 'reached at the end of the page');
  await assert.rejects(check(page(), { text: 'Contact' }), /"Contact" is not at the end of the page/);
});
