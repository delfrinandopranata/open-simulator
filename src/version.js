import { readFileSync } from 'node:fs';
import { basename } from 'node:path';

/** The one place the version comes from is package.json. */
export const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

/** What the person called this program: an installation has the short name opensim as well. */
export const PROGRAM = basename(process.argv[1] ?? '') === 'opensim' ? 'opensim' : 'open-simulator';

/** How to start this program where it may not be installed, which is what the README tells everyone to do. */
export const COMMAND = PROGRAM === 'opensim' ? PROGRAM : `npx -y github:delfrinandopranata/open-simulator#v${VERSION.split('.')[0]}`;
