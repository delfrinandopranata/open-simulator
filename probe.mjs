import { execFileSync as run } from 'node:child_process';
import { writeFileSync, readFileSync } from 'node:fs';
import { IosDriver } from './src/drivers/ios.js';
const d = new IosDriver({});
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const thumb = async (name) => {
  writeFileSync('s.png', await d.screenshot());
  log(run('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', 's.png']).toString().replace(/\s+/g, ' '));
  run('sips', ['-Z', '420', '-s', 'format', 'jpeg', '-s', 'formatOptions', '40', 's.png', '--out', 's.jpg']);
  const b = readFileSync('s.jpg').toString('base64').match(/.{1,900}/g);
  b.forEach((l) => console.log(`IMG ${name} ${l}`));
};
try {
  await d.start(); await d.install('Demo.app'); await d.launch('com.example.demo'); await wait(5000);
  let t = Date.now(); log('landscape', await d.rotate('landscape'), Date.now() - t); await thumb('landscape');
  t = Date.now(); log('portrait', await d.rotate('portrait'), Date.now() - t); await thumb('portrait');
  await d.install('Wide.app'); await d.launch('com.example.wide'); await wait(8000);
  log('wide app', (await d.elements())[0]); await thumb('wide');
  await d.home(); await wait(3000);
  t = Date.now(); log('home', await d.rotate('landscape'), Date.now() - t); await thumb('home');
  await d.launch('com.example.wide'); await wait(6000); await thumb('wide-turned');
} catch (e) { log('FAILED', e.stack); process.exitCode = 1; } finally { await d.stop(); }
