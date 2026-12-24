import { readFileSync } from 'node:fs';

/** The one place the version comes from is package.json. */
export const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

/** How to start this program where it is not installed, which is what the README tells everyone to do. */
export const COMMAND = `npx -y github:delfrinandopranata/open-simulator#v${VERSION.split('.')[0]}`;
