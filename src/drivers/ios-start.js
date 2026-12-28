import { appendFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { exec } from '../exec.js';
import { idOf } from '../targets.js';

const versionOf = (runtime) => runtime.match(/iOS-(\d+)-(\d+)/)?.slice(1).map(Number) ?? [0, 0];

export const isOn = ({ state }) => state === 'Booted' || state === 'Booting';

/** Pick the named device, or the iPhone on the newest iOS. One that is on, or starting, wins. */
export function pickSimulator(list, name) {
  const all = Object.entries(list.devices)
    .filter(([runtime]) => runtime.includes('.iOS-'))
    .flatMap(([runtime, devices]) => devices.map((d) => ({ ...d, version: versionOf(runtime) })))
    .filter((d) => d.isAvailable && (name ? idOf(d.name) === idOf(name) || d.udid === name : d.name.startsWith('iPhone')))
    .sort(
      (a, b) =>
        isOn(b) - isOn(a) || b.version[0] - a.version[0] || b.version[1] - a.version[1],
    );
  if (!all.length) throw new Error(name ? `no iOS simulator named "${name}"` : 'no iPhone simulator is installed');
  return all[0];
}

/**
 * iOS starts about 250 services, and on a free cloud Mac they keep its four processors busy for ten minutes.
 * These belong to Siri, widgets, push notifications, fitness, mail, news and the like.
 * Measure before adding one: without biomed, dmd, sleepd or diagnosticd, for example, other parts of iOS
 * ask for them again and again, and then it never finishes starting.
 * assistantd has to stay too: without it, an app freezes for good once its keyboard closes, because the
 * keyboard asks for dictation without end.
 */
export const UNNEEDED = `
  SafariBookmarksSyncAgent ScreenTimeAgent amsengagementd ap.adprivacyd ap.promotedcontentd apsd assistant_service
  chronod corespeechd email.maild fitcore fitcore.session fitnessintelligenced homed icloudmailagent
  intelligenceplatformd linkd mediaanalysisd nanotimekitcompaniond newsd photoanalysisd searchd siriactionsd
  siriinferenced siriknowledged spotlightknowledged.updater suggestd translationd triald voicebankingd
`.trim().split(/\s+/).map((name) => `com.apple.${name}`);

const FOLDER = '/private/var/tmp/com.apple.CoreSimulator.SimDevice.';

const entries = UNNEEDED.map((name) => `<key>${name}</key><true/>`).join('\n');
const LIST = `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict>\n${entries}\n</dict></plist>\n`;

/** Leave the services above out of the next start of a simulator that is off. */
export async function switchOffServices(udid, { folder = FOLDER } = {}) {
  await mkdir(`${folder}${udid}`, { recursive: true });
  // A list that is already there belongs to somebody, so it stays.
  await writeFile(`${folder}${udid}/disabled.plist`, LIST, { flag: 'wx' }).catch((err) => {
    if (err.code !== 'EEXIST') throw err;
  });
}

/** Whether services are off because of us. */
export const servicesAreOff = async (udid, { folder = FOLDER } = {}) =>
  (await readFile(`${folder}${udid}/disabled.plist`, 'utf8').catch(() => '')) === LIST;

/** Undo switchOffServices for the next start. */
export async function switchOnServices(udid, { folder = FOLDER } = {}) {
  if (await servicesAreOff(udid, { folder })) await rm(`${folder}${udid}/disabled.plist`);
}

/** GitHub's own machines are thrown away after the job. Anybody's own Mac keeps its simulators as they are. */
export const mayChangeSimulators = (env = process.env) =>
  env.RUNNER_ENVIRONMENT === 'github-hosted' && env.OPEN_SIMULATOR_ALL_SERVICES !== 'true';

/**
 * Start the iPhone in a step of its own. The driver then waits for the rest.
 * A problem here is not an error yet, because the driver tries again and reports it.
 */
async function startEarly(name) {
  const { stdout } = await exec('xcrun', ['simctl', 'list', 'devices', 'available', '-j'], { timeout: 5 * 60_000 });
  const { udid, state } = pickSimulator(JSON.parse(stdout), name || undefined);
  if (state !== 'Shutdown') return;
  if (mayChangeSimulators()) await switchOffServices(udid);
  await exec('xcrun', ['simctl', 'boot', udid], { timeout: 5 * 60_000 });
  if (process.env.GITHUB_ENV) await appendFile(process.env.GITHUB_ENV, `OPEN_SIMULATOR_STARTED=${udid}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // Of several devices, the first one runs first.
  await startEarly(process.argv[2]?.split(',')[0].trim()).catch((err) => console.log(`The iPhone starts later, because: ${err.message}`));
}
