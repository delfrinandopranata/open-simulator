/** Whether people can put a web app on their home screen, for the step `assertInstallable`. The rules are those of Chrome: https://web.dev/articles/install-criteria */
import { LEFT_OVER, pictureKind } from './preview.js';

const DISPLAYS = ['fullscreen', 'standalone', 'minimal-ui', 'window-controls-overlay'];
const SIZES = [192, 512];
/** How many icons are loaded. Lists of tools for icons hold about ten. */
const MOST_ICONS = 30;
const NAMED_BY_TOOL = /^(my ?web ?site|my ?site|my ?app|app|pwa|name|short_name)$/i;

const short = (address) => (address.startsWith('data:') ? 'data:...' : address.split(/[?#]/)[0].slice(0, 120));
const resolve = (address, base) => (typeof address === 'string' && URL.canParse(address, base) ? new URL(address, base).href : undefined);
const words = (value) => (typeof value === 'string' ? value.trim() : '');
const isOk = ({ status }) => status >= 200 && status < 300;

/** The sizes that an icon says it has, such as `192x192 512x512`, or `any`. Those that are not square are of no use. */
const claimed = ({ sizes }) =>
  words(sizes).toLowerCase().split(/\s+/).flatMap((size) => {
    if (size === 'any') return [Infinity];
    const [, width, height] = /^(\d+)x(\d+)$/.exec(size) ?? [];
    return width && width === height ? [Number(width)] : [];
  });

/** What is wrong with the file of an icon, if anything. */
function iconProblem(icon, { status, error, data }) {
  if (error) return `could not be loaded: ${error}`;
  if (!isOk({ status })) return `answers ${status}`;
  const found = pictureKind(data);
  if (!found) return 'is no picture';
  if (!found.width) return undefined; // an SVG has any size
  const { width, height } = found;
  const says = claimed(icon).filter((size) => size !== Infinity);
  if (says.length && !says.includes(width)) return `is ${width} x ${height}, and the manifest says ${words(icon.sizes)}`;
  if (width !== height) return `is ${width} x ${height}, and has to be square`;
  return undefined;
}

/**
 * What is wrong, a line for each, and the name under which the app is put on the home screen. `manifest` is the address
 * that the page names, `touchIcons` those for iPhones, and `ask` gets `{status, url, data}` or `{error}` for an address.
 */
export async function judgeInstallable({ page, isSafe, manifest, touchIcons }, ask) {
  const problems = [];
  if (!isSafe) problems.push('the page came over http://. Phones install only what comes over https://');
  const checkTouchIcons = async () => {
    for (const address of touchIcons) {
      const wrong = address.startsWith('data:') ? undefined : iconProblem({}, await ask(address));
      if (wrong) problems.push(`the icon for iPhones (apple-touch-icon) ${short(address)} ${wrong}`);
    }
  };
  const end = async (problem) => {
    problems.push(problem);
    await checkTouchIcons();
    return { problems };
  };

  if (!manifest) return end('the page names no manifest. Add <link rel="manifest" href="/manifest.webmanifest">');
  const answer = await ask(manifest);
  if (answer.error) return end(`the manifest ${short(manifest)} could not be loaded: ${answer.error}`);
  if (!isOk(answer)) return end(`the manifest ${short(manifest)} answers ${answer.status}`);
  const text = answer.data.toString().replace(/^\uFEFF/, '');
  let app;
  try {
    app = JSON.parse(text);
  } catch (err) {
    const why = /^\s*</.test(text) ? 'is a web page and no manifest. Maybe the server answers every address with the app, or asks for a sign-in first' : `is not valid JSON: ${err.message.slice(0, 120)}`;
    return end(`the manifest ${short(manifest)} ${why}`);
  }
  if (!app || typeof app !== 'object' || Array.isArray(app)) return end(`the manifest ${short(manifest)} has to be an object, such as {"name": "Tea"}`);
  const base = answer.url ?? manifest;

  const name = words(app.short_name) || words(app.name);
  if (!name) problems.push('the manifest has no name. Add "name", and "short_name" for the home screen');
  else for (const field of ['name', 'short_name']) {
    const value = words(app[field]);
    if (LEFT_OVER.test(value) || NAMED_BY_TOOL.test(value)) problems.push(`"${field}" in the manifest is still "${value}", which a tool wrote`);
  }

  const start = resolve(app.start_url, base);
  if (!words(app.start_url)) problems.push('the manifest has no "start_url", the page that opens from the home screen. Add "start_url": "/"');
  else if (!start || new URL(start).origin !== new URL(page).origin) problems.push(`"start_url" ${short(words(app.start_url))} is not on the site of this page`);
  else {
    const scope = words(app.scope) ? resolve(app.scope, base) : undefined;
    if (scope && !start.startsWith(scope)) problems.push(`"start_url" ${new URL(start).pathname} does not lie in "scope" ${new URL(scope).pathname}`);
    const { status, error } = await ask(start);
    if (error) problems.push(`"start_url" ${short(start)} could not be loaded: ${error}`);
    else if (status === 404 || status === 410 || status >= 500) problems.push(`"start_url" ${short(start)} answers ${status}`);
  }

  const displays = [app.display_override, app.display].flat().filter(Boolean);
  if (!displays.some((display) => DISPLAYS.includes(display))) problems.push(`"display" in the manifest is ${displays.length ? `"${String(displays.at(-1)).slice(0, 40)}"` : 'missing'}. Use "standalone", so that the app opens without the bars of a browser`);
  if (app.prefer_related_applications === true) problems.push('"prefer_related_applications" is true, so that Chrome offers the app of a store instead of this one');

  const icons = (Array.isArray(app.icons) ? app.icons : []).filter((icon) => icon && typeof icon === 'object');
  const looked = await Promise.all(
    icons.slice(0, MOST_ICONS).map(async (icon) => {
      const address = resolve(icon.src, base);
      if (!words(icon.src) || !address) return { icon, wrong: 'an icon in the manifest has no "src"' };
      const wrong = address.startsWith('data:') ? undefined : iconProblem(icon, await ask(address));
      return { icon, wrong: wrong && `the icon ${short(address)} ${wrong}` };
    }),
  );
  problems.push(...new Set(looked.map(({ wrong }) => wrong).filter(Boolean)));
  const usable = looked.filter(({ wrong }) => !wrong).map(({ icon }) => icon);
  const plain = usable.filter(({ purpose }) => !words(purpose) || words(purpose).split(/\s+/).includes('any'));
  const missing = SIZES.filter((size) => !plain.some((icon) => claimed(icon).some((has) => has >= size)));
  if (!icons.length) problems.push('the manifest has no "icons". Add a PNG of 192 x 192 and one of 512 x 512');
  else if (missing.length) {
    const other = usable.length > plain.length ? '. One whose "purpose" is only "maskable" or "monochrome" does not count' : '';
    problems.push(`no icon in the manifest that loads has ${missing.map((size) => `${size} x ${size}`).join(' or ')} or more, and says so in "sizes"${other}`);
  }
  await checkTouchIcons();
  return { problems, name };
}
