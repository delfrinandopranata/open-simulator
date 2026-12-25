import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import playwright from 'playwright-core';

const SYSTEM_CHROMES = [
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
];

/** Chromium of another Playwright version, newest first. Containers for coding agents often come with one. */
export function otherChromiums() {
  const own = playwright.chromium.executablePath();
  const [, folder, inside] = /^(.*)[\\/]chromium-\d+[\\/](.*)$/.exec(own) ?? [];
  if (!folder || !existsSync(folder)) return [];
  const versions = readdirSync(folder).map((name) => Number(/^chromium-(\d+)$/.exec(name)?.[1])).filter(Boolean);
  // The folder inside had another name in older versions.
  return versions.sort((a, b) => b - a).flatMap((v) => [inside, inside.replace(/^chrome-linux64/, 'chrome-linux')].map((path) => join(folder, `chromium-${v}`, path))).filter(existsSync);
}

/**
 * The program of a browser engine on this machine, or undefined. Only Chromium can come from elsewhere,
 * because Playwright needs its own builds of the other two.
 */
export function findBrowser(engine) {
  if (engine === 'chromium' && process.env.OPEN_SIMULATOR_BROWSER_PATH) return process.env.OPEN_SIMULATOR_BROWSER_PATH;
  const own = playwright[engine].executablePath();
  if (existsSync(own)) return own;
  return engine === 'chromium' ? (SYSTEM_CHROMES.find(existsSync) ?? otherChromiums()[0]) : undefined;
}
