/** What a page keeps in memory although it is done with it. Only Chromium tells, over its own protocol. For Android apps, see heap.js. */

/** Runs in the page: how many nodes it shows, and from when it is. */
function shown() {
  const count = (root) => {
    const walker = document.createTreeWalker(root);
    let nodes = 1;
    while (walker.nextNode()) nodes += 1 + (walker.currentNode.shadowRoot ? count(walker.currentNode.shadowRoot) : 0);
    return nodes;
  };
  return { nodes: count(document), since: performance.timeOrigin };
}

/** Runs in the page, on a list of all its elements that are still in memory: what was taken off the page, by the outermost part of each. */
function takenOff() {
  const roots = new Set();
  for (const element of this) {
    if (Object.hasOwn(element, 'constructor') || element.isConnected) continue; // the first is a class and not an element
    let root = element;
    while (root.parentNode ?? root.host) root = root.parentNode ?? root.host;
    if (root instanceof Document) continue; // read from a text, and never on the page
    roots.add(root instanceof Element ? root : (root.firstElementChild ?? element));
  }
  const counts = {};
  for (const root of roots) {
    const classes = [...root.classList].slice(0, 2).map((name) => `.${name}`);
    const name = root.localName + (root.id ? `#${root.id}` : classes.join(''));
    counts[name] = (counts[name] ?? 0) + 1;
  }
  return counts;
}

/** What is in memory now, once the page had the time to let go of what it needs no more. */
export async function memoryOf(page, session) {
  await session.send('Runtime.enable');
  // The browser keeps what a page logs for the developer tools, which people do not have open.
  await session.send('Runtime.discardConsoleEntries');
  await session.send('HeapProfiler.collectGarbage');
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 50))));
  await session.send('HeapProfiler.collectGarbage');
  const { nodes } = await session.send('Memory.getDOMCounters');
  const { usedSize: bytes } = await session.send('Runtime.getHeapUsage');
  const all = await Promise.all(page.frames().map((frame) => frame.evaluate(shown).catch(() => ({ nodes: 0 }))));
  const onPage = all.reduce((sum, frame) => sum + frame.nodes, 0);

  const objectGroup = 'leaks';
  const at = async (expression) => (await session.send('Runtime.evaluate', { expression, objectGroup })).result.objectId;
  const listeners = {};
  for (const name of ['window', 'document', 'document.documentElement', 'document.body']) {
    const objectId = await at(name);
    if (!objectId) continue;
    for (const { type } of (await session.send('DOMDebugger.getEventListeners', { objectId })).listeners) {
      const key = `${name.replace('document.documentElement', 'html').replace('document.body', 'body')} ${type}`;
      listeners[key] = (listeners[key] ?? 0) + 1;
    }
  }
  const { objects } = await session.send('Runtime.queryObjects', { prototypeObjectId: await at('Element.prototype'), objectGroup });
  const { result, exceptionDetails } = await session.send('Runtime.callFunctionOn', { objectId: objects.objectId, functionDeclaration: String(takenOff), returnByValue: true });
  await session.send('Runtime.releaseObjectGroup', { objectGroup });
  if (exceptionDetails) throw new Error(`the page does not tell what it keeps: ${result.description}`);
  return { since: all[0].since, onPage, offPage: nodes - onPage, bytes, listeners, parts: result.value };
}

/** How much a number grew in the smallest step, or 0 if it did not grow in every one. */
const growth = (numbers) => Math.max(0, Math.min(...numbers.slice(1).map((n, i) => n - numbers[i])));

/** The least that memory has to grow each time to count, in bytes. Browsers keep a few kilobytes of their own for each tap. */
const HEAP_NOISE = 50_000;

/** What grew in every round, from the first sample to the last. */
export function leaksIn(samples) {
  const each = (kind) =>
    Object.keys(samples.at(-1)[kind] ?? {})
      .map((name) => ({ name, more: growth(samples.map((sample) => sample[kind][name] ?? 0)) }))
      .filter(({ more }) => more > 0)
      .sort((a, b) => b.more - a.more);
  const longer = growth(samples.map((sample) => sample.onPage));
  const bytes = growth(samples.map((sample) => sample.bytes));
  return {
    longer,
    nodes: growth(samples.map((sample) => sample.offPage)),
    parts: each('parts'),
    listeners: each('listeners'),
    // The next ones only a phone app has.
    screens: each('screens'),
    pictures: each('pictures')[0]?.more ?? 0,
    objects: each('objects'),
    // A page that gets longer needs more memory for that alone.
    bytes: bytes >= HEAP_NOISE && !longer ? bytes : 0,
  };
}
