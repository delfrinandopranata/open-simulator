import { readFileSync } from 'node:fs';

/** The one place the version comes from is package.json. */
export const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
