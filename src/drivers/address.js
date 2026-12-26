import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const LOCAL = /^(localhost|\d{1,3}(\.\d{1,3}){3}|\[[\da-f:]+\])(:\d+)?([/?#]|$)/i;
const WITH_PORT = /^[\w.-]+:\d+([/?#]|$)/;
const SCHEME = /^[a-z][a-z\d+.-]*:/i;
const DOMAIN = /^([a-z\d-]+\.)+[a-z]{2,}([/?#]|$)/i;
const PAGE_FILE = /^[^/?#]+\.(x?html?|svg|pdf|txt|xml|json|md|png|jpe?g)$/i;

/** Whether an address belongs to this machine, its network, or a name that only exists there. */
export function isLocal(address) {
  const { hostname } = new URL(address);
  return /(^|\.)(localhost|local|test|internal)$|^(127|10)(\.\d+){3}$|^192\.168(\.\d+){2}$|^172\.(1[6-9]|2\d|3[01])(\.\d+){2}$|^\[::1\]$/.test(hostname);
}

/** What a browser should open for `open: <value>`: a file, a full address, or one without its `https://`. */
export function toAddress(value) {
  if (existsSync(value)) return pathToFileURL(resolve(value)).href;
  // A server of your own rarely has a certificate.
  if (LOCAL.test(value) || WITH_PORT.test(value)) return `http://${value}`;
  if (SCHEME.test(value)) return value;
  if (DOMAIN.test(value) && !PAGE_FILE.test(value)) return `https://${value}`;
  throw new Error(`no such file: ${value} (looked in ${process.cwd()}). For a page on the web, start with https://`);
}
