import { createDriver } from './src/drivers/index.js';
import { runStep } from './src/index.js';
const d = await createDriver('ios', {}); const wait = (ms) => new Promise((x) => setTimeout(x, ms));
const axe = d.axe.bind(d); let said = [];
d.axe = async (a, ...r) => { const now = Date.now(); try { return await axe(a, ...r); } catch (e) { said.push(`(${e.message.slice(-160).replace(/\n/g, ' ')})`); throw e; } finally { if (/slider|drag/.test(a[0])) said.push(`${a.join(' ')} ${Date.now() - now}ms`); } };
try {
  await d.install('a/Demo.app', {});
  await d.launch('com.example.demo', {}); await wait(9000);
  const show = async () => (await d.elements()).filter((e) => e.role === 'Slider').map((e) => `${e.text} @${e.x}+${e.width}`).join(' | ');
  console.log('START', await show());
  for (const name of ['Tiny', 'Short', 'Wide', 'Steps', 'Stars', 'Right']) for (const value of ['100%', '0%', '37%', '75%', '50%', '99%', '3%']) {
    said = []; const began = Date.now(); let result = 'ok';
    await runStep(d, { action: 'type', text: value, into: { text: name } }).catch((e) => { result = e.message.slice(0, 200); });
    const took = Date.now() - began; await wait(500); const now = (await d.elements()).find((e) => e.text.startsWith(name + ':'))?.text;
    console.log('SET', took, name, value, '=>', now, '|', result, '|', said.join(' ; '));
  }
} finally { await d.stop(); }
