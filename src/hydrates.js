/** What `assertHydrates` does: a page that a server sends and scripts then take over. */
import { readLines } from './failures.js';
import { untilGone } from './drivers/gone.js';

/** What frameworks say when the page that the server sent and the one that the scripts draw differ. Each says it in its own words, and in a build often as a number. */
const DIFFERS = [
  ['React', /react(?:\.dev|js\.org)\/(?:errors|docs\/error-decoder\.html\?invariant=)\/?(?:418|422|423|425)\b|Minified React error #(?:418|422|423|425)\b|Hydration failed because|Text content does not match server-rendered HTML|error occurred during hydration|error while hydrating|didn't match the client properties|Expected server HTML to contain|did not match\. Server:/i],
  ['Vue', /Hydration completed but contains mismatches|Hydration (?:node|text|text content|children|attribute|class|style) mismatch/i],
  ['Svelte', /hydration_(?:mismatch|html_changed|attribute_changed)/],
  ['Angular', /\bNG0?50[0-7]\b/],
  ['Solid', /Hydration Mismatch\. Unable to find DOM nodes/i],
  ['Lit', /Hydration value mismatch/i],
];

/** Who says with this line that the page of the server and the one of the scripts differ. */
export const whoDiffers = (line) => DIFFERS.find(([, said]) => said.test(line))?.[0];

/** The texts that changed when the scripts came: `{sent, shows}`. Only where the page still has the same lines one by one is it clear which belong together. */
export function changedLines(sent, shows) {
  if (sent.length !== shows.length) return [];
  const pairs = sent.map((line, i) => ({ sent: line, shows: shows[i] })).filter((pair) => pair.sent !== pair.shows);
  return pairs.length < sent.length ? pairs : [];
}

/** What is wrong, in words. `say` hides what nobody may read. */
export function judgeStart({ differs = [], lost = [], open = [] }, say) {
  const list = (names) => names.map((name) => say(name)).join(', ');
  return [
    ...differs.map(({ who, when, pairs }) => `${who} reports${when ? `, for people ${when},` : ''} that its own page differs from what the server sent${pairs.length ? `, such as ${say(pairs[0].shows)} instead of ${say(pairs[0].sent)}` : ''}. Draw what depends on the time, the device or the person only after the start`),
    ...open.map(({ secret, names }) => (secret
      ? `who sends the form with ${list(names)} before the scripts are there puts ${say(secret)} into the address of the page, which browsers and servers write down. Give the form method="post"`
      : `who sends the form with ${list(names)} before the scripts are there loads the page again, and what they typed is gone. Keep its button switched off until then, or give the form method="post" and an address that takes it`)),
    ...(lost.length ? [`what people type before the scripts are there gets lost: ${list(lost)}. Take over what stands in the field when the script starts`] : []),
  ];
}

/** How long the page may take to show its fields without scripts, to start with them, and to come to rest, in milliseconds. */
const EARLY_TIME = 3_000;
const START_TIME = 15_000;
const QUIET_TIME = 700;
const pause = (ms = 100) => new Promise((resolve) => setTimeout(resolve, ms));

/** Runs in the page: whether all of it is there, or else the address of the script that it waits for. */
const standsAt = () => {
  const last = [...document.scripts].at(-1);
  return {
    isDone: document.readyState !== 'loading',
    at: last?.src && !last.defer && !last.async && last.type !== 'module' ? last.src : undefined,
    hasField: [...document.querySelectorAll('textarea, input')].some((el) => el.checkVisibility()),
  };
};

/** Runs in the page: types into its empty fields, as people do who are faster than the scripts, and says which form would send what where. */
function typeEarly() {
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const nameOf = (el) => words([el.ariaLabel, el.labels?.[0]?.innerText, el.placeholder, el.name, el.id].find((text) => words(text))) || el.type;
  const samples = { email: 'early@example.com', tel: '5550100', url: 'https://example.com', number: '7' };
  const fields = [...document.querySelectorAll('textarea, input:is([type=text], [type=email], [type=tel], [type=password], [type=search], [type=url], [type=number], :not([type]))')]
    .filter((el) => !el.disabled && !el.readOnly && !el.value && el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && el.getBoundingClientRect().width > 20).slice(0, 12);
  // Kept beside the page and not in it: a new attribute would itself make the page differ.
  window.__early = fields.map((el, i) => {
    el.focus({ preventScroll: true });
    document.execCommand('insertText', false, samples[el.type] ?? 'Early');
    return { el, i, name: nameOf(el), typed: el.value };
  }).filter(({ typed }) => typed);
  const open = [...document.forms].flatMap((form) => {
    const own = fields.filter((el) => el.form === form);
    const sender = [...form.elements].find((el) => el.matches('button:not([type=button], [type=reset]), input:is([type=submit], [type=image])'));
    const method = sender?.getAttribute('formmethod') ?? form.getAttribute('method') ?? 'get';
    if (!own.length || sender?.disabled || form.hasAttribute('onsubmit') || sender?.hasAttribute('onclick') || !/^get$/i.test(method)) return [];
    const secret = own.find((el) => el.name && (el.type === 'password' || /\bcc-(number|csc)\b/.test(el.autocomplete)));
    // A search or a filter works like this, and so does a form that another address takes.
    if (!secret && (form.hasAttribute('action') || sender?.hasAttribute('formaction') || !own.some((el) => el.matches('textarea, [type=email], [type=tel], [type=password]')))) return [];
    return [{ names: own.slice(0, 3).map(nameOf), secret: secret && nameOf(secret) }];
  });
  return { typed: window.__early.length, open };
}

/** Runs in the page once its scripts are there: the fields that forgot what was typed. One more letter in the last field makes the others show what the scripts know. */
async function typeOn() {
  const kept = (window.__early ?? []).filter(({ el }) => el.isConnected && !el.disabled && !el.readOnly);
  const all = [...document.querySelectorAll('textarea, input')];
  const swapped = (window.__early ?? []).filter(({ el }) => !el.isConnected).map((one) => {
    const same = all.filter((el) => el.type === one.el.type && el.name === one.el.name && el.id === one.el.id);
    return { ...one, el: same.length === 1 ? same[0] : undefined };
  });
  const last = kept.at(-1)?.el;
  if (last) {
    last.focus({ preventScroll: true });
    if (/^(text|search|tel|url|password|textarea)$/.test(last.type)) last.setSelectionRange(last.value.length, last.value.length);
    document.execCommand('insertText', false, last.type === 'number' ? '7' : 'x');
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  return [...kept, ...swapped].filter(({ el, typed }) => el && (typed.length > 2 ? !el.value.includes(typed.slice(0, 3)) : !el.value)).map(({ name }) => name);
}

/** Opens the page in this new tab, holds its scripts back while somebody types, and lets them go. `isOwn` says which requests must not reach the server. */
export async function startLate(tab, address, { writes }) {
  const held = [];
  let isHeld = true;
  let through = 0;
  let open = 0;
  await tab.route(() => true, untilGone((route) => {
    const request = route.request();
    if (isHeld && request.resourceType() === 'script') return void held.push(route);
    // What was typed for the trial must not be saved.
    if (writes(request)) return route.abort();
    return route.fallback();
  }));
  tab.on('dialog', (dialog) => dialog.dismiss().catch(() => {})); // the flow may have answered it
  tab.on('request', () => open++);
  for (const end of ['requestfinished', 'requestfailed']) tab.on(end, () => open--);
  await tab.goto(address, { waitUntil: 'commit', timeout: START_TIME * 2 });
  for (const until = Date.now() + EARLY_TIME; Date.now() < until; await pause()) {
    const now = await tab.evaluate(standsAt).catch(() => undefined); // it can still be on its way
    if (!now || (!now.isDone && !now.at)) continue;
    if (now.isDone || now.hasField) break;
    // A script at the top of a page lets nobody see it before it is there.
    const at = held.findIndex((route) => route.request().url() === now.at);
    if (at < 0) continue;
    through++;
    await held.splice(at, 1)[0].fallback().catch(() => {});
  }
  await pause(300);
  const { lines: sent } = await tab.evaluate(readLines);
  const late = held.length;
  const early = late ? await tab.evaluate(typeEarly) : { typed: 0, open: [] };
  isHeld = false;
  await Promise.all(held.map((route) => route.fallback().catch(() => {}))); // the page can have given it up
  const landed = tab.url();
  let last = Date.now();
  let before = '';
  for (const until = Date.now() + START_TIME; Date.now() < until && Date.now() - last < QUIET_TIME; await pause()) {
    const now = await tab.evaluate(readLines).then(({ lines }) => lines.join('\n'), () => undefined); // it can go on to another page
    if (open > 0 || now !== before) last = Date.now();
    before = now;
  }
  const lost = early.typed && tab.url() === landed ? await tab.evaluate(typeOn).catch(() => []) : [];
  return { sent, late: late + through, typed: early.typed, open: early.open, lost };
}

/** Hears what the frameworks of this new tab say about a page that differs. */
export function hearStart(tab, said) {
  tab.on('pageerror', (err) => said.push(String(err.message ?? err)));
  tab.on('console', (message) => /^(error|warning)$/.test(message.type()) && said.push(message.text()));
}
