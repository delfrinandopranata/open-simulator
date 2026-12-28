import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeStep } from '../src/flow.js';
import { lengthOf, placeAfter, speedOf } from '../src/route.js';
import { runStep } from '../src/runner.js';
import { fakeDriver } from './helpers/fake-driver.js';

const at = (latitude, longitude) => ({ latitude, longitude });

test('a speed needs its unit', () => {
  assert.equal(speedOf('36 km/h'), 10);
  assert.equal(speedOf('1.5m/s'), 1.5);
  assert.equal(Math.round(speedOf('100 MPH')), 45);
  for (const text of ['50', '0 km/h', 'fast', '-5 m/s', 50, undefined]) assert.equal(speedOf(text), undefined);
});

test('a route goes from place to place, also over the date line', () => {
  const route = [at(0, 0), at(0, 1), at(1, 1)];
  assert.equal(Math.round(lengthOf(route) / 1000), 222);
  assert.deepEqual(placeAfter(route, 0), at(0, 0));
  assert.deepEqual(placeAfter(route, lengthOf(route) / 4), at(0, 0.5));
  assert.deepEqual(placeAfter(route, (lengthOf(route) * 3) / 4), at(0.5, 1));
  assert.deepEqual(placeAfter(route, 1e9), at(1, 1));
  const pacific = [at(0, 179), at(0, -179)];
  assert.equal(Math.round(lengthOf(pacific) / 1000), 222);
  assert.deepEqual(placeAfter(pacific, lengthOf(pacific) * 0.75), at(0, -179.5));
});

test('the phone gets places on the way, and the last one exactly', async (t) => {
  const places = [];
  const driver = fakeDriver({ setLocation: async (...place) => void places.push(place) });
  const step = normalizeStep({ location: { route: ['10, 20', '10, 20.01', '10.01, 20.01'], speed: '1000 m/s' } });
  assert.match((await runStep(driver, step)).text, /^went 2\.2 km in [23]s$/);
  assert.deepEqual(places[0], [10, 20]);
  assert.deepEqual(places.at(-1), [10.01, 20.01]);
  assert.ok(places.length >= 3 && places.length <= 5, String(places.length));
  // Also when some time goes by before the first one, as on a busy computer.
  places.length = 0;
  let now = 0;
  const clock = t.mock.method(Date, 'now', () => (now += 100));
  await runStep(driver, step);
  clock.mock.restore();
  assert.deepEqual(places[0], [10, 20]);
  const stop = new AbortController();
  setTimeout(() => stop.abort(), 50);
  await assert.rejects(runStep(driver, normalizeStep({ location: { route: ['10, 20', '10, 20.02'] } }), { signal: stop.signal }));
});
