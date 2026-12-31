/** Settings of a phone app that open it to other people and other apps, for the step `assertSecure`. */
import { readAndroidXml } from './drivers/android-xml.js';

/** Addresses of the computer of a developer, which need no encryption. */
const OWN = /^(?:localhost|.+\.local|127\..*|10\..*|192\.168\..*|172\.(?:1[6-9]|2\d|3[01])\..*|\[?::1\]?)$/i;
/** Android asks these of every app that wants to be found by it, a player or a watch, so they have to be open. */
const HAS_TO_BE_OPEN = /^(?:android\.media\.|androidx\.media|com\.google\.android\.gms\.(?:wearable|cast)\.)/;

const READ_ALONG = 'so that others in the same Wi-Fi can read along and change it';
const children = (element, ...tags) => element?.inside.filter(({ tag }) => tags.includes(tag)) ?? [];

/** What the file says that an Android app can have for its connections. */
function judgeConnections(config) {
  const problems = [];
  for (const part of children(config, 'base-config', 'domain-config')) {
    const domains = children(part, 'domain').map(({ text }) => text.trim());
    const where = domains.filter((name) => !OWN.test(name));
    if (part.tag === 'domain-config' && !where.length && !children(part, 'domain-config').length) continue;
    const to = part.tag === 'domain-config' ? where.join(', ') : 'anywhere';
    if (String(part.values.cleartextTrafficPermitted) === 'true') problems.push(`the app may send data without encryption to ${to} (cleartextTrafficPermitted), ${READ_ALONG}`);
    const trusts = children(part, 'trust-anchors').flatMap((anchors) => children(anchors, 'certificates'));
    if (trusts.some(({ values }) => values.src === 'user')) problems.push(`the app trusts certificates that somebody added to the phone, on the way to ${to} (certificates src="user"), so that a program there can read along. Put that into debug-overrides`);
    problems.push(...judgeConnections({ inside: children(part, 'domain-config') }));
  }
  return problems;
}

/** From the files of an Android app, what is wrong as `problems`, and a `note` about what was not judged. */
export async function judgeAndroidApp(files) {
  let manifest;
  let isForDevelopers = false;
  let config;
  for await (const { address, text, debugKey } of files) {
    if (!/\.xml$/.test(address)) continue;
    const xml = readAndroidXml(Buffer.from(text, 'latin1'));
    // An app can come in several archives. Those with only a part of it say so.
    if (address === 'AndroidManifest.xml' && xml && !xml.values.split) {
      manifest = { id: xml.values.package, app: children(xml, 'application')[0] ?? { values: {}, inside: [] }, sdk: children(xml, 'uses-sdk')[0]?.values.targetSdkVersion ?? 1 };
      isForDevelopers = Boolean(debugKey);
    } else if (xml?.tag === 'network-security-config') config = xml;
  }
  if (!manifest) throw new Error('this app has no AndroidManifest.xml that can be read');
  const { id, app, sdk } = manifest;
  const isOpen = app.values.debuggable === true;
  const problems = [];
  if (isOpen && !isForDevelopers) problems.push('the app is signed for people and can still be debugged (android:debuggable), so that whoever holds the phone can read its data. Leave that to builds for development');
  if (!isOpen) {
    if (config && app.values.networkSecurityConfig !== undefined) problems.push(...judgeConnections(config));
    else if (app.values.networkSecurityConfig === undefined && (app.values.usesCleartextTraffic ?? sdk < 28) === true) {
      problems.push(`the app may send data without encryption to anywhere (${app.values.usesCleartextTraffic ? 'android:usesCleartextTraffic' : `targetSdkVersion ${sdk}`}), ${READ_ALONG}`);
    }
  }
  const inApp = app.values.permission;
  for (const { tag, values, inside } of children(app, 'activity', 'service', 'provider')) {
    const filters = inside.filter((part) => part.tag === 'intent-filter');
    const open = values.exported ?? (tag !== 'provider' && sdk < 31 && filters.length > 0);
    if (open !== true || values.enabled === false || values.permission || inApp) continue;
    // A name can stand there without the part that is the same as in the name of the app.
    const name = String(values.name).replace(/^\./, `${id}.`);
    if (tag === 'provider') {
      const free = [!values.readPermission && 'read', !values.writePermission && 'change'].filter(Boolean).join(' and ');
      if (free) problems.push(`every app on the phone can ${free} what ${name} gives out (android:exported). Set it to false, or name a permission`);
    } else if (tag === 'service') {
      const actions = filters.flatMap((filter) => children(filter, 'action')).map((action) => String(action.values.name));
      if (!actions.some((action) => HAS_TO_BE_OPEN.test(action))) problems.push(`every app on the phone can start ${name}, which works in the background (android:exported). Set it to false, or name a permission`);
    } else if (!filters.length && !isOpen) problems.push(`every app on the phone can open the screen ${name} (android:exported), also past a sign-in before it. Set it to false, or name a permission`);
  }
  return { problems, note: isOpen && isForDevelopers ? 'this is a build for development, so its connections were not judged. Check the one for the store, too' : undefined };
}

/** The same from `NSAppTransportSecurity` in the settings of an iPhone app. */
export function judgeIosApp(transport = {}) {
  const problems = [];
  // Next to one of the narrower settings, iOS passes over the wide one.
  const narrower = ['NSAllowsArbitraryLoadsInWebContent', 'NSAllowsArbitraryLoadsForMedia', 'NSAllowsLocalNetworking'].some((name) => name in transport);
  if (transport.NSAllowsArbitraryLoads === true && !narrower) problems.push(`the app may send data without encryption to anywhere (NSAllowsArbitraryLoads), ${READ_ALONG}`);
  for (const [domain, values] of Object.entries(transport.NSExceptionDomains ?? {})) {
    if (values.NSExceptionAllowsInsecureHTTPLoads === true && !OWN.test(domain)) problems.push(`the app may send data without encryption to ${domain} (NSExceptionAllowsInsecureHTTPLoads), ${READ_ALONG}`);
  }
  return { problems };
}
