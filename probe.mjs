import { createDriver } from './src/drivers/index.js'; import { runStep } from './src/runner.js'; import { normalizeStep } from './src/flow.js';
const d = await createDriver('ios', {}); const APP = 'com.example.demo'; const wait = (ms) => new Promise((x) => setTimeout(x, ms)); const begin = Date.now();
const raw = async (n) => { const visit = (e) => { if (/Text(Field|Area|View)|Search/.test(e.type)) console.log('FIELD', n, JSON.stringify(e)); (e.children ?? []).forEach(visit); }; [JSON.parse((await d.axe(['describe-ui'])).stdout)].flat().forEach(visit); };
const axe = d.axe.bind(d); let calls = [];
d.axe = async (args, o) => { const t = Date.now(); try { return await axe(args, o); } finally { calls.push(`${args.slice(0, 1)}:${Date.now() - t}`); } };
const step = async (s) => { if (Date.now() - begin > 28 * 60e3) return; calls = []; const t = Date.now(); let r; try { r = (await runStep(d, normalizeStep(s))).text ?? 'ok'; } catch (e) { r = 'ERR ' + e.message.slice(0, 300); } console.log('STEP', JSON.stringify(s), '=>', r, `${Date.now() - t}ms`, calls.join(' ')); console.log('HAS', (await d.elements()).find((e) => /^Has/.test(e.text))?.text); };
const parts = async (label) => { for (const [n, w] of [['tap', () => runStep(d, normalizeStep({ tap: label }))], ['clear', () => d.clear({ toType: true })], ['type', () => d.type('milk')]]) { calls = []; const t = Date.now(); let r; try { r = await w(); } catch (e) { r = e.message.slice(0, 200); } console.log('PART', label, n, `${Date.now() - t}ms`, JSON.stringify(r) ?? '', calls.join(' ')); if (n !== 'tap') await raw(n); } };
try {
  await d.install('a/Demo.app', {}); await d.launch(APP, {}); await wait(12e3); 
  for (const l of ['First', 'Password', 'Mail', 'Older']) await step({ type: { text: 'milk', into: l } });
  await step({ type: { text: 'eggs', into: { id: 'notes' } } }); await step({ type: { text: 'Zoë 中文', into: 'Second' } });
  await step({ type: { text: 'tea', into: { text: 'milk', nth: 1 } } }); await step({ type: { text: 'cake', into: '••••' } }); await step({ type: { text: 'longer one', into: '••••' } });
  await step({ type: { text: 'tea', into: 'tea' } }); await step({ type: { text: 'x', into: { id: 'notes' } } });
  const lost = d.axe; let drop = 2; d.axe = async (a, o) => (drop > 0 && a[0].startsWith('key') ? (drop--, { stdout: '' }) : lost(a, o));
  await step({ type: { text: 'after lost keys', into: 'Mail' } });
} finally { calls.push(`${args.slice(0, 1)}:${Date.now() - t}`); } };
const step = async (s) => { if (Date.now() - begin > 28 * 60e3) return; calls = []; const t = Date.now(); let r; try { r = (await runStep(d, normalizeStep(s))).text ?? 'ok'; } catch (e) { r = 'ERR ' + e.message.slice(0, 300); } console.log('STEP', JSON.stringify(s), '=>', r, `${Date.now() - t}ms`, calls.join(' ')); console.log('HAS', (await d.elements()).find((e) => /^Has/.test(e.text))?.text); };
const parts = async (label) => { for (const [n, w] of [['tap', () => runStep(d, normalizeStep({ tap: label }))], ['clear', () => d.clear({ toType: true })], ['type', () => d.type('milk')]]) { calls = []; const t = Date.now(); let r; try { r = await w(); } catch (e) { r = e.message.slice(0, 200); } console.log('PART', label, n, `${Date.now() - t}ms`, JSON.stringify(r) ?? '', calls.join(' ')); if (n !== 'tap') await raw(n); } };
try {
  await d.install('a/Demo.app', {}); await d.launch(APP, {}); await wait(12e3); 
  for (const l of ['First', 'Password', 'Mail', 'Older']) await parts(l);
  await step({ type: { text: 'eggs', into: { id: 'notes' } } }); await step({ type: { text: 'eggs', into: 'Second' } }); await step({ type: { text: 'eggs', into: 'Second' } }); await step({ type: { text: 'eggs', into: 'milk' } }); await step({ type: { text: 'Older', into: 'Older' } });
} finally { await d.stop(); }
