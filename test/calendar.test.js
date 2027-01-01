import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { dateIn, holdsDay, withDay } from '../src/calendar.js';
import { createDriver } from '../src/drivers/index.js';
import { normalizeStep } from '../src/flow.js';
import { runStep } from '../src/runner.js';

let driver, server, body;
before(async () => {
  server = createServer((req, res) => res.setHeader('content-type', 'text/html; charset=utf-8').end(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Stay</title><h1>Stay</h1>${body}`)).listen(0);
  driver = await createDriver('browser', { device: 'Pixel 9' });
});
after(() => Promise.all([driver?.stop(), server?.close()]));
/** A field with a calendar. Each word in `how` takes one thing away that a good one has, or changes it. */
const calendar = (...how) => `<form onsubmit="return false"><label for="f">Arrival</label> <input id="f" name="shown" ${how.includes('written') ? '' : 'readonly'} ${how.includes('no-stop') ? 'tabindex="-1"' : ''}><input type="hidden" name="arrival" id="h"></form>
<div id="c" hidden></div><p>Write to us</p><script>
  const how = '${how.join(' ')}'.split(' ');
  const month = new Date(2027, 0, 1);
  let at = 10;
  const two = (n) => String(n).padStart(2, '0');
  const own = (d) => d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
  const close = () => { c.hidden = true; if (!how.includes('no-keys')) f.focus({ preventScroll: true }); };
  const choose = (day) => {
    const d = new Date(2027, 0, day + (how.includes('next') ? 1 : 0));
    if (!how.includes('nothing')) f.value = how.includes('iso') ? d.toISOString().slice(0, 10) : d.toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' });
    h.value = how.includes('hidden') ? d.toISOString().slice(0, 10) : own(d);
    close();
  };
  const draw = () => {
    c.innerHTML = '<b>January 2027</b><table><tr>' + [27, 28, 29, 30, 31, ...Array.from({ length: 31 }, (_, i) => i + 1), 1, 2, 3].map((day, i) => '<td><button type="button" tabindex="-1"' + (i < 5 || i > 35 || (how.includes('taken') && day > 11) ? ' disabled' : '') + '>' + day + '</button></td>' + (i % 7 === 6 ? '</tr><tr>' : '')).join('') + '</table>';
    c.querySelectorAll('button:enabled').forEach((b) => { b.onclick = () => choose(Number(b.textContent)); });
  };
  const open = () => { c.hidden = false; draw(); };
  const day = () => [...c.querySelectorAll('button')].slice(5)[at - 1];
  f.onclick = open;
  f.onkeydown = (e) => { if (how.includes('no-keys')) return; if (e.key === 'ArrowDown') { e.preventDefault(); open(); day().focus(); } };
  c.onkeydown = (e) => {
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (by && !how.includes('no-arrows')) { e.preventDefault(); at += by; day().focus(); }
  };
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !how.includes('stays')) close(); });
  f.onchange = () => { if (how.includes('written')) h.value = own(new Date(f.value)); };
</script>`;
const check = async (how, step = {}) => {
  body = calendar(...how);
  await driver.open(`http://127.0.0.1:${server.address().port}/`);
  try {
    return (await runStep(driver, normalizeStep({ assertCalendar: { text: 'Arrival', timeout: 1000, ...step } }))).text;
  } catch (err) {
    return err.message;
  }
};
const WRONG = 'the calendar of "Arrival" is not right:\n';
const ADVICE = '. Build the text from getFullYear(), getMonth() and getDate(), and not with toISOString()';

test('a calendar that everybody can use passes', async () => {
  assert.equal(await check([]), '15 arrives as "Jan 15, 2027", also far east and west of Greenwich');
  assert.equal(await check(['written', 'no-keys']), '15 arrives as "Jan 15, 2027", also far east and west of Greenwich');
  assert.match(await check(['taken']), /^\d+ arrives as "Jan \d+, 2027"/);
});

test('a day that becomes another one is found', async () => {
  assert.equal(await check(['next']), `${WRONG}a tap on 15 puts "Jan 16, 2027" into the field`);
  assert.equal(await check(['iso']), `${WRONG}a tap on 15 puts "2027-01-14" into the field, far east, 14 hours ahead of Greenwich${ADVICE}`);
  assert.equal(await check(['hidden']), `${WRONG}a tap on 15 makes the form send "2027-01-14" as "arrival", far east, 14 hours ahead of Greenwich${ADVICE}`);
  assert.equal(await check(['nothing'], { except: 'Enter does not' }), `${WRONG}a tap on 15 leaves nothing in the field`);
});

test('a calendar that the keyboard cannot use is found', async () => {
  assert.equal(await check(['no-keys']), `${WRONG}the keyboard does not open the calendar`);
  assert.equal(await check(['no-stop']), `${WRONG}the Tab key does not reach "Arrival". Use a button or a field`);
  assert.equal(await check(['no-arrows']), `${WRONG}the arrow keys do not go from day to day`);
  assert.equal(await check(['stays'], { except: ['arrow keys'] }), `${WRONG}Escape does not close the calendar`);
});

test('what has no calendar of its own says so', async () => {
  body = '<label>Arrival <input type="date"></label>';
  await driver.open(`http://127.0.0.1:${server.address().port}/`);
  await assert.rejects(runStep(driver, normalizeStep({ assertCalendar: 'Arrival' })), /has the calendar of the browser itself/);
  body = '<button>Arrival</button>';
  await driver.open(`http://127.0.0.1:${server.address().port}/`);
  await assert.rejects(runStep(driver, normalizeStep({ assertCalendar: { text: 'Arrival', timeout: 300 } })), /no calendar opens after a tap on "Arrival"/);
});

test('days are read from dates as they are written', () => {
  for (const text of ['Jan 15, 2027', '15.01.2027', '2027-01-15', '١٥ يناير']) assert.ok(holdsDay(text, 15), text);
  assert.ok(!holdsDay('2015-01-14', 15));
  assert.deepEqual(['2027-01-15', '2027-01-14T17:00:00.000Z', 'Zoë'].map(dateIn), [{ day: 15 }, undefined, undefined]);
  assert.equal(withDay('01/15/2027', 15, 16), '01/16/2027');
  assert.equal(withDay('January 15, 2027', 15, 16), 'January 16, 2027');
  assert.equal(withDay('Fri, Jan 15, 2027', 15, 16), undefined);
});
