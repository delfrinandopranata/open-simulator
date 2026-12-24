import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const summarize = ({ action, ok, error, output, screenshot, ms, ...params }) =>
  `${action} ${Object.keys(params).length ? JSON.stringify(params) : ''}`.trim();

export function toMarkdown(report) {
  const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\s+/g, ' ');
  return [
    `### open-simulator: ${report.ok ? '✅ passed' : '❌ failed'} on ${report.target} (${report.device})`,
    '',
    '| | Step | Time | Detail |',
    '|---|---|---|---|',
    ...report.steps.map(
      (s) => `| ${s.ok ? '✅' : '❌'} | ${cell(summarize(s))} | ${(s.ms / 1000).toFixed(1)}s | ${cell(s.error ?? s.screenshot)} |`,
    ),
    '',
  ].join('\n');
}

export async function writeReport(dir, report) {
  const rows = report.steps
    .map(
      (s) => `<li class="${s.ok ? 'ok' : 'bad'}"><code>${esc(summarize(s))}</code> <small>${s.ms} ms</small>
${s.error ? `<pre>${esc(s.error)}</pre>` : ''}${s.screenshot ? `<img src="${esc(s.screenshot)}" alt="">` : ''}</li>`,
    )
    .join('\n');
  const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>open-simulator report</title><style>
body{font:16px/1.5 system-ui;max-width:760px;margin:2rem auto;padding:0 1rem;color-scheme:light dark}
img{display:block;max-width:300px;margin:.5rem 0;border:1px solid #8886;border-radius:12px}
.ok::marker{content:"✅ "}.bad::marker{content:"❌ "}pre{white-space:pre-wrap}li{margin:.75rem 0;padding-left:.25rem}
</style><h1>${report.ok ? 'Passed' : 'Failed'} on ${esc(report.target)}</h1><p>${esc(report.device)}</p>
<ol>${rows}</ol><h2>Final screen</h2>${report.finalScreenshot ? '<img src="final.png" alt="Final screen">' : `<p>${esc(report.captureError)}</p>`}`;
  await writeFile(join(dir, 'index.html'), html);
  await writeFile(join(dir, 'report.json'), JSON.stringify(report, null, 2));
  await writeFile(join(dir, 'report.md'), toMarkdown(report));
}
