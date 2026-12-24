import { appendFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { exec } from '../exec.js';

const versionOf = (runtime) => runtime.match(/iOS-(\d+)-(\d+)/)?.slice(1).map(Number) ?? [0, 0];

export const isOn = ({ state }) => state === 'Booted' || state === 'Booting';

/** Pick the named device, or the iPhone on the newest iOS. One that is on, or starting, wins. */
export function pickSimulator(list, name) {
  const all = Object.entries(list.devices)
    .filter(([runtime]) => runtime.includes('.iOS-'))
    .flatMap(([runtime, devices]) => devices.map((d) => ({ ...d, version: versionOf(runtime) })))
    .filter((d) => d.isAvailable && (name ? d.name === name || d.udid === name : d.name.startsWith('iPhone')))
    .sort(
      (a, b) =>
        isOn(b) - isOn(a) || b.version[0] - a.version[0] || b.version[1] - a.version[1],
    );
  if (!all.length) throw new Error(name ? `no iOS simulator named "${name}"` : 'no iPhone simulator is installed');
  return all[0];
}

/**
 * iOS starts about 250 services, and on a free cloud Mac they keep its four processors busy for ten minutes.
 * These belong to Siri, widgets, the Apple Watch, mail, news and the like. Apps under test do not call them.
 * Do not add dmd, sleepd, diagnosticd, financed or searchd: other services ask for them again and again,
 * and then iOS never finishes starting.
 */
export const UNNEEDED = `
  ModelCatalogAgent SafariBookmarksSyncAgent ScreenTimeAgent StatusKitAgent activityawardsd activitysharingd
  amsengagementd ap.adprivacyd ap.promotedcontentd apsd assistant_cdmd assistant_service assistantd biomed
  biomesyncd chronod corespeechd email.maild feedbackd findmy.findmylocated fitcore fitcore.session
  fitnessintelligenced gamed generativeexperiencesd geoanalyticsd homed homeeventsd icloudmailagent
  intelligencecontextd intelligenceflowd intelligenceplatformd intelligencetasksd knowledgeconstructiond linkd
  mediaanalysisd modelcatalogd musicd nanobackupd nanoprefsyncd nanoregistryd nanotimekitcompaniond newsd parsec-fbf
  parsecd peopled photoanalysisd relatived routined sharingd shazamd siriactionsd siriinferenced siriknowledged
  softwareupdateservicesd suggestd tipsd translationd triald voicebankingd voiced weatherd
`.trim().split(/\s+/).map((name) => `com.apple.${name}`);

const FOLDER = '/private/var/tmp/com.apple.CoreSimulator.SimDevice.';

/** Leave the services above out of the next start of a simulator that is off. */
export async function switchOffServices(udid, { folder = FOLDER } = {}) {
  const dir = `${folder}${udid}`;
  await mkdir(dir, { recursive: true });
  const entries = UNNEEDED.map((name) => `<key>${name}</key><true/>`).join('\n');
  // A list that is already there belongs to somebody, so it stays.
  await writeFile(join(dir, 'disabled.plist'), `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict>\n${entries}\n</dict></plist>\n`, { flag: 'wx' }).catch((err) => {
    if (err.code !== 'EEXIST') throw err;
  });
}

/** GitHub's own machines are thrown away after the job. Anybody's own Mac keeps its simulators as they are. */
export const mayChangeSimulators = (env = process.env) =>
  env.RUNNER_ENVIRONMENT === 'github-hosted' && env.OPEN_SIMULATOR_ALL_SERVICES !== 'true';

/**
 * Start the iPhone while the job still installs what it needs. The driver then waits for the rest.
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
  await startEarly(process.argv[2]).catch((err) => console.log(`The iPhone starts later, because: ${err.message}`));
}
