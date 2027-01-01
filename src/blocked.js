/** What the lists of ad blockers stop, such as EasyList and EasyPrivacy in uBlock Origin, Brave or Firefox, for the step `assertAdBlocker`. */

const HOSTS = [
  'googletagmanager.com', 'google-analytics.com', 'analytics.google.com', 'doubleclick.net', 'googleadservices.com', 'googlesyndication.com', 'adservice.google.com', 'googletagservices.com',
  'connect.facebook.net', 'analytics.tiktok.com', 'clarity.ms', 'bat.bing.com', 'bat.bing.net', 'hotjar.com', 'hotjar.io', 'contentsquare.net', 'snap.licdn.com', 'px.ads.linkedin.com',
  'static.ads-twitter.com', 'analytics.twitter.com', 'ct.pinterest.com', 'sc-static.net', 'tr.snapchat.com', 'alb.reddit.com', 'mixpanel.com', 'mxpnl.com', 'amplitude.com', 'cdn.segment.com', 'api.segment.io',
  'fullstory.com', 'i.posthog.com', 'mc.yandex.ru', 'track.hubspot.com', 'hs-analytics.net', 'klaviyo.com', 'heapanalytics.com', 'heap-api.com', 'criteo.com', 'criteo.net', 'taboola.com', 'outbrain.com',
  'plausible.io', 'static.cloudflareinsights.com', 'browser.sentry-cdn.com', 'js-agent.newrelic.com', 'bam.nr-data.net', 'cdn.optimizely.com', 'adnxs.com', 'amazon-adsystem.com', 'scorecardresearch.com', 'quantserve.com', 'mouseflow.com', 'luckyorange.com', 'crazyegg.com',
];
/** Names of files that the lists stop on every site. */
const FILES = /\/(analytics|ga|gtag|gtm|matomo|piwik|fbevents|adsbygoogle|prebid)(\.min)?\.js$/i;

/** What a blocker calls a request that it stops: its host, or its path on the site itself. `own` are more parts of addresses. */
export function stoppedBy(address, own = []) {
  if (!/^https?:/.test(address)) return undefined;
  const { hostname, pathname } = new URL(address);
  const host = HOSTS.find((name) => hostname === name || hostname.endsWith(`.${name}`));
  if (host) return hostname;
  return FILES.test(pathname) || own.some((part) => address.includes(part)) ? `${hostname}${pathname}` : undefined;
}
