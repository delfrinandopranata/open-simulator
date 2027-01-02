import { toAddress } from './drivers/address.js';
import { UsageError } from './errors.js';

/** The fields of steps that hold an address, or a part of one. */
const ADDRESS_FIELDS = ['url', 'address', 'page'];

function webAddress(text) {
  try {
    const address = new URL(toAddress(text));
    return /^https?:$/.test(address.protocol) ? address : undefined;
  } catch {
    return undefined; // a file, an app, or a name that an earlier step fills in
  }
}

/** The address that takes the place of the one in the flows, without a slash at its end. */
export function baseUrlOf(text) {
  const address = webAddress(text);
  if (!address) throw new UsageError(`--base-url takes the address of a site, such as https://preview.example.com, not "${text}"`);
  if (address.search || address.hash) throw new UsageError('--base-url takes an address without ? and #, because the flow adds its own pages to it');
  if (address.username || address.password) throw new UsageError('--base-url shows in reports, so it must hold no password. Put user and secret into the open step');
  return address.href.replace(/\/+$/, '');
}

/**
 * The steps on another site: every address at the site that the first `open` step names is at `base` instead.
 * Other sites, such as one that takes payments, stay. Returns `{from, steps}`.
 */
export function movedTo(base, steps) {
  const first = steps.find((step) => step.action === 'open');
  const site = first && webAddress(first.url);
  if (!site) throw new UsageError(`--base-url takes the place of the site that a flow opens first, and ${first ? `this one opens ${first.url}` : 'this one opens none'}. Write its address into the flow, such as open: http://localhost:3000/cart`);
  const host = site.host.replace(/[.*+?^$()[\]{}|\\]/g, '\\$&');
  const own = new RegExp(`^((?:http|ws)s?://)?${host}(?![\\w.:-])`, 'i');
  const socket = base.replace(/^http/, 'ws');
  // A part of an address, as in assertAddress, stays one.
  const move = (text) => text.replace(own, (_, scheme) => (!scheme ? base.replace(/^https?:\/\//, '') : /^ws/i.test(scheme) ? socket : base));
  const moved = (step) => {
    const fields = Object.fromEntries(ADDRESS_FIELDS.filter((name) => typeof step[name] === 'string').map((name) => [name, move(step[name])]));
    // What has no scheme gets one, since http is only right for this computer.
    if (step.action === 'open' || step.action === 'request') if (own.test(step.url)) fields.url = move(webAddress(step.url)?.href ?? step.url);
    // A code for people holds an address as they see it.
    if (step.action === 'assertQr' && typeof step.text === 'string') fields.text = move(step.text);
    return { ...step, ...fields, ...(step.steps && { steps: step.steps.map(moved) }), ...(step.meanwhile && { meanwhile: step.meanwhile.map(moved) }) };
  };
  return { from: site.origin, steps: steps.map(moved) };
}
