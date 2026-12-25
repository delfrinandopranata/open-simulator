import { createServer } from 'node:http';
import { writeFileSync } from 'node:fs';
import { firefox } from 'playwright-core';
const html = `<button onclick="navigator.geolocation.getCurrentPosition((p) => out.textContent = 'At ' + p.coords.latitude, (e) => out.textContent = 'Error ' + e.code + e.message)">Find</button><p id="out">nothing</p>`;
writeFileSync('/tmp/geo.html', html);
const http = createServer((q, r) => r.writeHead(200, { 'content-type': 'text/html' }).end(html));
await new Promise((r) => http.listen(0, r));
const port = http.address().port;
const browser = await firefox.launch();
console.log(browser.version());
const geo = { latitude: -6.2, longitude: 106.8 };
for (const url of ['file:///tmp/geo.html', `http://127.0.0.1:${port}/`, `http://localhost:${port}/`])
  for (const order of ['set grant open', 'open set grant', 'open grant set', 'open set grant reload', 'grant open set']) {
    const context = await browser.newContext();
    const page = await context.newPage();
    const act = { set: () => context.setGeolocation(geo), grant: () => context.grantPermissions(['geolocation']), open: () => page.goto(url), reload: () => page.reload() };
    for (const a of order.split(' ')) await act[a]();
    const state = await page.evaluate(async () => (await navigator.permissions.query({ name: 'geolocation' })).state).catch((e) => e.message);
    await page.click('button');
    await page.waitForTimeout(3000);
    console.log(url, '|', order, '|', state, '|', await page.textContent('#out'));
    await context.close();
  }
await browser.close();
http.close();
