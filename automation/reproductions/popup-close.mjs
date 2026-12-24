/** Fails when a flow cannot go on after a popup closes. Takes the folder of the code to test. */
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = resolve(process.argv[2]);
const { createDriver } = await import(pathToFileURL(join(dir, 'src/drivers/index.js')));
const driver = await createDriver('browser');
try {
  await driver.open("data:text/html,<h1>Main page</h1><script>const p = window.open('about:blank'); setTimeout(() => p.close(), 200)</script>");
  await new Promise((r) => setTimeout(r, 700));
  const elements = await driver.elements();
  if (!elements.some((e) => e.text === 'Main page')) throw new Error('the page behind the popup is not read');
  console.log('works');
} catch (err) {
  console.log(`broken: ${err.message.split('\n')[0]}`);
  process.exitCode = 1;
} finally {
  await driver.stop();
}
