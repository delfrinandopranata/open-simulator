import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { center, findElement, formatElements } from './elements.js';
import { sleep } from './exec.js';
import { writeReport } from './report.js';

const DEFAULT_TIMEOUT = 15_000;
const describe = ({ text, id }) => [text && `"${text}"`, id && `id=${id}`].filter(Boolean).join(' ');

async function waitForElement(driver, selector, timeout = DEFAULT_TIMEOUT) {
  const deadline = Date.now() + timeout;
  for (;;) {
    const elements = await driver.elements();
    const found = findElement(elements, selector);
    if (found) return found;
    if (Date.now() >= deadline) {
      const seen = elements.map((e) => e.text).filter(Boolean).slice(0, 15).join(' | ');
      throw new Error(`${describe(selector)} not on screen after ${timeout / 1000}s. Visible: ${seen || 'nothing'}`);
    }
    await sleep(500);
  }
}

async function waitForGone(driver, selector, timeout = 3_000) {
  const deadline = Date.now() + timeout;
  while (findElement(await driver.elements(), selector)) {
    if (Date.now() >= deadline) throw new Error(`${describe(selector)} is still on screen`);
    await sleep(500);
  }
}

/** Run one normalized step. Returns `{text?, png?}`. */
export async function runStep(driver, step) {
  switch (step.action) {
    case 'install':
      await driver.install(step.path);
      return {};
    case 'launch':
      await driver.launch(step.app);
      return {};
    case 'open':
      await driver.open(step.url);
      return {};
    case 'tap': {
      const byPoint = !step.text && !step.id;
      const point = byPoint ? step : center(await waitForElement(driver, step, step.timeout));
      await driver.tap(point.x, point.y);
      return { text: `tapped ${point.x},${point.y}` };
    }
    case 'type':
      await driver.type(step.text);
      return {};
    case 'key':
      await driver.key(step.key);
      return {};
    case 'swipe':
      await driver.swipe(step.direction);
      return {};
    case 'back':
      await driver.back();
      return {};
    case 'home':
      await driver.home();
      return {};
    case 'wait':
      await sleep(step.ms);
      return {};
    case 'waitFor':
    case 'assertVisible':
      await waitForElement(driver, step, step.timeout);
      return {};
    case 'assertNotVisible':
      await waitForGone(driver, step, step.timeout);
      return {};
    case 'screenshot':
      return { png: await driver.screenshot() };
    case 'tree':
      return { text: formatElements(await driver.elements()) };
    default:
      throw new Error(`unknown action ${step.action}`);
  }
}

const slug = (s) => String(s).replace(/[^\w-]+/g, '-').slice(0, 60);

/**
 * Run every step, stopping at the first failure. A screenshot and the element
 * list are always saved at the end, so a failed run shows what was on screen.
 */
export async function runFlow(driver, flow, { outDir, onStep = () => {} }) {
  await mkdir(outDir, { recursive: true });
  const report = { target: driver.target, device: driver.device, ok: true, steps: [] };
  const save = async (name, png) => {
    await writeFile(join(outDir, name), png);
    return name;
  };
  for (const [i, step] of flow.steps.entries()) {
    const started = Date.now();
    const entry = { ...step, ok: true };
    try {
      const { text, png } = await runStep(driver, step);
      if (text) entry.output = text;
      if (png) entry.screenshot = await save(`${String(i + 1).padStart(2, '0')}-${slug(step.name ?? 'screen')}.png`, png);
    } catch (err) {
      entry.ok = false;
      entry.error = err.message;
      report.ok = false;
    }
    entry.ms = Date.now() - started;
    report.steps.push(entry);
    onStep(entry, i);
    if (!entry.ok) break;
  }
  try {
    report.finalScreenshot = await save('final.png', await driver.screenshot());
    report.finalElements = formatElements(await driver.elements());
  } catch (err) {
    report.captureError = err.message;
  }
  await writeReport(outDir, report);
  return report;
}
