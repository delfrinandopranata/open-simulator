import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseUiAutomator } from '../src/drivers/android.js';
import { distinctMatches, formatElements, matchElements } from '../src/elements.js';
import { CloudError, UsageError } from '../src/errors.js';
import { openReport, readReport } from '../src/evidence.js';
import { ACTIONS, normalizeStep, parseFlow } from '../src/flow.js';
import { HIDDEN, Privacy } from '../src/redact.js';
import { goodReport, zipOf } from './helpers/fake-github.js';

// The same seed always makes the same inputs. Maintenance uses the date, so a failure can be repeated.
const seed = process.env.OPEN_SIMULATOR_SEED ?? 'open-simulator';
const rounds = Number(process.env.OPEN_SIMULATOR_ROUNDS ?? 300);

function random(name) {
  let state = [...`${seed}/${name}`].reduce((h, c) => Math.imul(h ^ c.codePointAt(0), 16777619), 2166136261) >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (n) => Math.floor(next() * n);
  const pick = (list) => list[int(list.length)];
  const text = (max = 12) => Array.from({ length: int(max) }, () => pick([...'abcXYZ 019.*+?^${}()|[]\\/"\'<>&é日\n•'])).join('');
  const value = (depth = 0) => pick([() => text(), () => int(1000) - 500, () => next() * 1e9, () => null, () => true, () => NaN, () => [], () => (depth < 2 ? { [pick(['text', 'id', 'x', 'y', 'timeout', 'action', 'ms', 'exact', text()])]: value(depth + 1) } : {})])();
  return { next, int, pick, text, value };
}

const repeat = (name, body) =>
  test(`${name} (seed ${seed}, ${rounds} rounds)`, () => {
    const r = random(name);
    for (let i = 0; i < rounds; i++) {
      try {
        body(r);
      } catch (err) {
        err.message = `round ${i} of seed ${seed}: ${err.message}`;
        throw err;
      }
    }
  });

repeat('any flow is either refused with a reason or safe to run', (r) => {
  const step = r.pick([() => r.value(), () => ({ [r.pick(Object.keys(ACTIONS))]: r.value() }), () => ({ action: r.pick(Object.keys(ACTIONS)), ...Object(r.value()) })])();
  let steps;
  try {
    ({ steps } = parseFlow([step]));
  } catch (err) {
    assert.ok(err instanceof UsageError, `${JSON.stringify(step)}: ${err.stack}`);
    return;
  }
  const [normal] = steps;
  assert.ok(Object.hasOwn(ACTIONS, normal.action));
  assert.deepEqual(normalizeStep(normal), normal, 'normalizing twice changes nothing');
  for (const name of ['x', 'y', 'ms', 'timeout']) if (name in normal) assert.ok(Number.isFinite(normal[name]) && normal[name] >= 0);
});

repeat('typed text never survives cleaning', (r) => {
  const privacy = new Privacy();
  const values = Array.from({ length: 1 + r.int(3) }, () => `${r.text()}${r.pick(['Q7', 'w-9', 'é8é8'])}`.trim());
  values.forEach((v) => privacy.add(v));
  for (const value of values) {
    const elements = [{ text: privacy.clean(`${r.text()} ${value} ${r.text()}`), id: '', x: 0, y: 0, width: 1, height: 1 }];
    const cleaned = JSON.stringify(privacy.clean({ a: [`<${value}>`], b: { c: value.toUpperCase() } })) + formatElements(elements);
    assert.ok(cleaned.includes(HIDDEN));
    assert.ok(!cleaned.toLowerCase().includes(JSON.stringify(value).slice(1, -1).toLowerCase()), `${JSON.stringify(value)} in ${cleaned}`);
  }
});

repeat('a selector only ever finds what it asks for', (r) => {
  const elements = Array.from({ length: r.int(12) }, () => ({ text: r.pick(['Save', 'save', 'Save all', '', r.text()]), id: r.pick(['', 'go', 'app:id/go']), role: 'x', x: r.int(50), y: r.int(50), width: r.int(20), height: r.int(20), ...(r.next() < 0.3 && { coveredBy: 'y' }) }));
  const selector = { text: 'Save', exact: r.next() < 0.5, ...(r.next() < 0.3 && { id: 'go' }) };
  const matches = matchElements(elements, selector);
  for (const e of matches) {
    assert.ok(e.width > 0 && e.height > 0);
    assert.ok(selector.exact ? e.text.trim() === 'Save' : e.text.toLowerCase().includes('save'));
    if (selector.id) assert.match(e.id, /go$/);
  }
  if (matches.some((e) => !e.coveredBy)) assert.ok(!matches[0].coveredBy);
  assert.equal(distinctMatches(matches)[0], matches[0]);
});

repeat('a damaged report is refused, never read as something else', (r) => {
  const zip = Buffer.from(zipOf(goodReport()));
  for (let i = 0; i <= r.int(6); i++) zip[r.int(zip.length)] = r.int(256);
  const cut = r.next() < 0.3 ? zip.subarray(0, r.int(zip.length)) : zip;
  try {
    const report = readReport(openReport(cut), { target: 'ios', steps: 1, requestId: 'a', run: { id: 1 } });
    assert.equal(report.steps.length, 1);
    assert.equal(report.target, 'ios');
  } catch (err) {
    assert.ok(err instanceof CloudError, err.stack);
  }
});

repeat('any Android screen dump can be read', (r) => {
  const attribute = () => r.text(20).replace(/["<>&]/g, (c) => ({ '"': '&quot;', '<': '&lt;', '>': '&gt;', '&': '&amp;' })[c]);
  const [x, y, w, h] = [r.int(500), r.int(500), 1 + r.int(500), 1 + r.int(500)];
  const label = attribute();
  const [node] = parseUiAutomator(`<hierarchy><node text="${label}" resource-id="${attribute()}" class="a.b.C" content-desc="" bounds="[${x},${y}][${x + w},${y + h}]"/></hierarchy>`);
  assert.deepEqual([node.x, node.y, node.width, node.height, node.role], [x, y, w, h, 'C']);
  assert.ok(!/&(quot|lt|gt);/.test(node.text));
});
