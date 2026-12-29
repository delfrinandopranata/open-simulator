/** Who follows the visitors of a page, for the step `assertNoTracking`. */

/** The host is this one, or lies under it. */
const under = (...hosts) => ({ hostname }) => hosts.some((host) => hostname === host || hostname.endsWith(`.${host}`));
const both = (first, second) => (url) => first(url) && second(url);
const either = (...all) => (url) => all.some((one) => one(url));
const path = (pattern) => ({ pathname }) => pattern.test(pathname);

/**
 * The services, each with the requests that tell it about a visitor and the names under which it knows one again.
 * What a service is also used for without following anybody, such as a sign-in with Facebook, is not in here.
 */
const SERVICES = [
  ['Google Analytics', either(both(under('google-analytics.com', 'analytics.google.com'), path(/\/collect$/)), ({ pathname, searchParams }) => /\/g\/collect$/.test(pathname) && /^G-/.test(searchParams.get('tid') ?? '')), /^(_ga|_ga_\w+|_gid|_gat\w*|__utm[abcvz])$/],
  ['Google Ads', either(under('doubleclick.net', 'googleadservices.com'), both(({ hostname }) => /^www\.google\.[a-z.]+$/.test(hostname), path(/^\/(pagead|ccm\/collect|ads\/ga-audiences)/))), /^(_gcl_\w+|IDE|__gads|__gpi)$/],
  ['Meta Pixel', either(both(under('facebook.com'), path(/^\/tr\/?$/)), both(under('connect.facebook.net'), path(/\/fbevents\.js$|^\/signals\//))), /^_fb[pc]$/],
  ['TikTok Pixel', under('analytics.tiktok.com'), /^(_ttp|_tt_\w+|ttcsid\w*)$/],
  ['Microsoft Clarity', under('clarity.ms'), /^(_clck|_clsk|CLID)$/],
  ['Microsoft Advertising', under('bat.bing.com', 'bat.bing.net'), /^(_uetsid|_uetvid)(_exp)?$/],
  ['Hotjar', under('hotjar.com', 'hotjar.io'), /^_hj[A-Z]\w*$/],
  ['Contentsquare', under('contentsquare.net'), /^_cs_(id|s|c)$/],
  ['LinkedIn Insight', either(under('px.ads.linkedin.com', 'px4.ads.linkedin.com'), both(under('snap.licdn.com'), path(/insight/))), /^(li_sugr|li_fat_id|UserMatchHistory|AnalyticsSyncHistory)$/],
  ['X Pixel', either(under('static.ads-twitter.com', 'analytics.twitter.com', 'analytics.x.com'), both(under('t.co'), path(/adsct$/))), /^(personalization_id|muc_ads|guest_id_ads|guest_id_marketing|_twclid)$/],
  ['Pinterest Tag', either(under('ct.pinterest.com'), both(under('s.pinimg.com'), path(/^\/ct\//))), /^(_pin_unauth|_pinterest_ct_\w+)$/],
  ['Snap Pixel', either(under('tr.snapchat.com'), both(under('sc-static.net'), path(/scevent/))), /^(_scid\w*|_sctr)$/],
  ['Reddit Pixel', either(under('alb.reddit.com'), both(under('redditstatic.com'), path(/^\/ads\//))), /^_rdt_uuid$/],
  ['Mixpanel', under('mixpanel.com', 'mxpnl.com'), /^mp_\w+_mixpanel$/],
  ['Amplitude', under('amplitude.com'), /^(AMP_(?!TEST)\w+|amp_[0-9a-f]{6}|amplitude_id_\S+)$/],
  ['Segment', either(under('api.segment.io'), both(under('cdn.segment.com'), path(/analytics/))), /^ajs_(anonymous|user)_id$/],
  ['FullStory', under('fullstory.com'), /^(fs_uid|_fs_uid)$/],
  ['PostHog', under('i.posthog.com'), /^ph_\w+_posthog$/],
  ['Yandex Metrica', under('mc.yandex.ru', 'mc.yandex.com'), /^_ym_(uid|d)$/],
  ['HubSpot', under('track.hubspot.com'), /^(hubspotutk|__hstc|__hssc)$/],
  ['Klaviyo', under('klaviyo.com'), /^__kla_id$/],
  ['Heap', under('heapanalytics.com', 'heap-api.com'), /^_hp2_(id|ses_props|props)\b/],
  ['Matomo', () => false, /^_pk_(id|ses|ref)\b/],
  ['Criteo', under('criteo.com', 'criteo.net'), /^cto_(bundle|bidid)$/],
  ['Taboola', under('trc.taboola.com'), /^(t_gid|t_pt_gid)$/],
];

const DAY = 24 * 60 * 60;

/** Google's own mark that the visitor agreed to neither ads nor statistics. Such a request comes without a cookie. */
const isDenied = (url) => url.searchParams.get('gcs') === 'G100';

/** The service that this request tells about a visitor: `{service, place, denied}`, or undefined. */
export function trackerOf(address) {
  let url;
  try {
    url = new URL(address);
  } catch {
    return undefined;
  }
  if (!/^(https?|wss?):$/.test(url.protocol)) return undefined;
  const [service] = SERVICES.find(([, hears]) => hears(url)) ?? [];
  return service && { service, place: url.host + url.pathname, denied: /^Google/.test(service) && isDenied(url) };
}

const lasting = (seconds) => {
  if (!(seconds > DAY)) return '';
  const days = Math.round(seconds / DAY);
  return ` for ${days} ${days === 1 ? 'day' : 'days'}`;
};

/**
 * One line for each service that follows a visitor.
 * @param {{requests: string[], cookies: {name: string, expires: number}[], stored: string[]}} seen `expires` in seconds since 1970, -1 for a cookie that ends with the visit
 */
export function findTracking({ requests, cookies, stored }, now = Date.now() / 1000) {
  const found = new Map();
  let denied = 0;
  const add = (service, kind, what) => {
    if (!found.has(service)) found.set(service, { sent: new Set(), kept: new Set() });
    found.get(service)[kind].add(what);
  };
  for (const address of requests) {
    const tracker = trackerOf(address);
    if (tracker?.denied) denied++;
    else if (tracker) add(tracker.service, 'sent', tracker.place);
  }
  const ownerOf = (name) => SERVICES.find(([, , names]) => names.test(name))?.[0];
  for (const { name, expires } of cookies) if (ownerOf(name)) add(ownerOf(name), 'kept', `the cookie ${name}${lasting(expires - now)}`);
  for (const name of stored) if (ownerOf(name)) add(ownerOf(name), 'kept', `${name} in the storage of the page`);
  const lines = [...found].map(([service, { sent, kept }]) => {
    const more = sent.size > 1 ? ` and ${sent.size - 1} more` : '';
    return `${service}: ${[sent.size && `asked ${[...sent][0]}${more}`, kept.size && `keeps ${[...kept].join(', ')}`].filter(Boolean).join('; ')}`;
  });
  return { lines, denied };
}
