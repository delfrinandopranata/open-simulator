import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { parse } from 'yaml';
import { CHECK_NAMES, MOST_PAGES } from './check.js';
import { DATA_KINDS } from './copes.js';
import { SUGGESTED } from './suggest.js';
import { isNamed, PLACES, recall, wholeText } from './elements.js';
import { UsageError } from './errors.js';
import { bytesOf } from './light.js';
import { AT, cameFrom, withLines } from './lines.js';
import { oldBrowser } from './old-browsers.js';
import { fromOthers } from './others.js';
import { ANSWERS as PERMISSION_ANSWERS, missingOn, NAMES as PERMISSION_NAMES } from './permissions.js';
import { lengthOf, placeOf, speedOf } from './route.js';
import { readRows } from './rows.js';
import { tagsOf } from './tags.js';
import { ANDROID_KEYS, androidProfile, androidSystem, ENGINES, FOLDS, FREE_RUNNERS, IOS_KEYS, OWN_RUNNER, TARGETS } from './targets.js';

/** The largest file that `assertUploads` makes, in bytes. */
const MAX_UPLOAD = 50 * 1024 * 1024;

/** Every action a flow can use, with the type of its shorthand value. */
export const ACTIONS = {
  install: 'path',
  launch: 'app',
  open: 'url',
  tap: 'text',
  doubleTap: 'text',
  longPress: 'text',
  hover: 'text',
  rightClick: 'text',
  drag: 'text',
  type: 'text',
  clear: null,
  select: 'option',
  upload: 'file',
  download: 'text',
  addMedia: 'file',
  compare: 'file',
  camera: 'file',
  microphone: 'file',
  key: 'key',
  swipe: 'direction',
  zoom: 'direction',
  rotate: 'orientation',
  fold: 'state',
  appearance: 'mode',
  prefers: 'what',
  vision: 'sees',
  textSize: 'size',
  biometrics: 'state',
  language: 'language',
  timezone: 'zone',
  clock: 'at',
  cpu: 'speed',
  network: 'state',
  mock: 'address',
  socket: 'address',
  cookie: 'name',
  saveSession: 'name',
  useSession: 'name',
  localStorage: 'name',
  forget: 'what',
  allow: 'permission',
  push: 'body',
  sms: 'text',
  call: 'state',
  battery: 'level',
  clipboard: 'text',
  scrollTo: 'text',
  dialog: 'answer',
  person: 'name',
  location: 'latitude',
  back: null,
  reload: null,
  background: 'time',
  home: null,
  wait: 'ms',
  waitFor: 'text',
  assertVisible: 'text',
  assertNotVisible: 'text',
  remember: 'as',
  request: 'url',
  assertAddress: 'address',
  assertSent: 'address',
  assertCopied: 'text',
  assertQr: 'text',
  assertNotified: 'text',
  openNotification: 'text',
  mail: 'port',
  assertMailed: 'text',
  openMail: 'text',
  assertMailLink: 'text',
  assertMailReads: null,
  assertShared: 'text',
  assertNoErrors: null,
  assertNoSecrets: null,
  assertSecure: null,
  assertEscapes: 'into',
  assertSendsOnce: 'text',
  assertBusy: 'text',
  assertNotBlocked: 'text',
  assertTakesNo: 'text',
  assertOnlyOnce: 'text',
  assertEnter: 'text',
  assertReaches: 'text',
  assertServerChecks: 'text',
  assertSaves: 'text',
  assertNoOverwrite: 'text',
  assertExpires: 'text',
  assertRenews: null,
  assertDeletes: 'text',
  assertUndoes: 'text',
  assertCancels: 'text',
  assertWizard: 'text',
  assertUploads: 'text',
  assertHidesPlace: 'text',
  assertUpright: 'text',
  assertDrops: 'text',
  assertRetries: 'text',
  assertReconnects: 'address',
  assertStaysPut: 'meanwhile',
  assertPreview: null,
  assertPrints: null,
  assertReacts: 'within',
  assertWrongClock: 'by',
  assertLight: 'max',
  assertLinks: null,
  assertFindable: null,
  assertNoTracking: null,
  assertInstallable: null,
  assertWorksOffline: null,
  assertSameDay: null,
  assertLabels: null,
  assertCleanText: null,
  assertBack: 'steps',
  assertUnsaved: 'steps',
  assertFilters: 'steps',
  assertShareable: 'steps',
  assertOtherTab: 'steps',
  assertFresh: 'steps',
  assertNewVersion: 'steps',
  assertAdBlocker: 'steps',
  assertBrowserTranslates: 'steps',
  assertWorksWithoutStorage: 'steps',
  assertOldBrowser: 'browser',
  assertCalm: null,
  assertContrast: null,
  assertLinksShow: null,
  assertPictures: null,
  assertJumps: null,
  assertBars: null,
  assertHighContrast: null,
  assertRightToLeft: null,
  assertFullHeight: null,
  assertNotch: null,
  assertShowsPassword: null,
  assertScreenReader: null,
  assertVoiceControl: null,
  assertFits: null,
  explore: null,
  check: null,
  suggest: null,
  assertTapSize: 'min',
  assertTranslated: 'steps',
  assertKeepsLanguage: 'steps',
  assertLatestWins: 'steps',
  assertRoom: null,
  assertDialog: 'text',
  assertExplains: 'text',
  assertAnnounces: 'text',
  assertSelectsAll: 'text',
  assertSwitch: 'text',
  assertNewTab: 'text',
  assertStepper: 'text',
  assertCountdown: 'text',
  assertConsent: 'text',
  assertHover: 'text',
  assertArrives: 'text',
  assertExpands: 'text',
  assertTabs: 'text',
  assertMenu: 'text',
  assertSlides: 'text',
  assertSorts: 'text',
  assertCalendar: 'text',
  assertRange: 'text',
  assertReorders: 'text',
  assertExports: 'text',
  assertAddsUp: 'text',
  assertPages: 'text',
  assertLetsGo: 'text',
  assertSearch: 'text',
  assertComposes: 'text',
  assertDecimals: 'text',
  assertPicks: 'text',
  assertFields: null,
  assertTyping: null,
  assertLimits: null,
  assertNoSnooping: null,
  assertNames: null,
  assertPastes: null,
  assertNotFound: null,
  assertAutofills: null,
  assertHandlesErrors: null,
  assertCopes: 'with',
  assertLoading: null,
  assertPlays: null,
  assertAsksOnce: null,
  assertRests: null,
  assertBacksOff: null,
  assertScrollbars: null,
  assertFonts: null,
  assertContacts: null,
  assertSelectable: null,
  assertScrolls: null,
  assertHydrates: null,
  assertSignsIn: 'steps',
  assertHidesAccounts: null,
  assertSignsOut: 'steps',
  assertForbids: 'steps',
  assertPrivate: 'text',
  assertKeyboard: null,
  assertShortcuts: null,
  assertFast: 'within',
  assertKeeps: 'after',
  assertNoLeak: 'steps',
  screenshot: 'name',
  tree: null,
  logs: 'app',
};

const UNITS = { s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 };

/** The milliseconds in a text such as `10m`. Undefined for anything else, and for more than ten years. */
export function millisecondsOf(text) {
  const [, count, unit] = /^(\d+(?:\.\d+)?)\s?([smhd])$/.exec(text) ?? [];
  const length = count * UNITS[unit];
  return length > 0 && length <= 3_650 * UNITS.d ? length : undefined;
}

/** A date, maybe with a time and an offset, that exists. JavaScript itself takes February 30 for March 2. */
function isTime(text) {
  const [, day] = /^(\d{4}-\d\d-\d\d)(T\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)?)?$/.exec(text) ?? [];
  return Boolean(day) && !Number.isNaN(Date.parse(text)) && new Date(`${day}T00:00Z`).toISOString().startsWith(day);
}

/** Every field an action accepts. Anything else is a mistake worth reporting. */
const SELECTOR = ['text', 'id', 'exact', 'timeout', 'matches', 'idMatches', 'nth', ...PLACES];
/** For steps about one element, where several can look the same. */
export const TARGET = [...SELECTOR, 'near'];
export const FIELDS = {
  install: ['path', 'grant', 'update'],
  launch: ['app', 'fresh', 'restart', 'permissions'],
  open: ['url', 'timeout', 'app', 'user', 'secret'],
  tap: [...TARGET, 'x', 'y', 'optional'],
  doubleTap: [...TARGET, 'x', 'y'],
  longPress: [...TARGET, 'x', 'y'],
  hover: [...TARGET, 'x', 'y'],
  rightClick: [...TARGET, 'x', 'y'],
  drag: [...TARGET, 'x', 'y', 'to'],
  type: ['text', 'secret', 'codeFrom', 'reveal', 'into', 'timeout'],
  clear: [],
  reload: ['timeout'],
  select: [...TARGET, 'option'],
  upload: [...TARGET, 'file'],
  download: [...TARGET, 'contains'],
  addMedia: ['file'],
  compare: ['file', 'of', 'whole', 'allow', 'except', 'timeout'],
  camera: ['file'],
  microphone: ['file'],
  key: ['key'],
  swipe: ['direction', ...TARGET, 'x', 'y'],
  zoom: ['direction', ...TARGET, 'x', 'y'],
  rotate: ['orientation'],
  fold: ['state'],
  appearance: ['mode'],
  prefers: ['what'],
  cpu: ['speed'],
  vision: ['sees'],
  textSize: ['size'],
  biometrics: ['state'],
  language: ['language'],
  timezone: ['zone'],
  clock: ['at', 'forward'],
  network: ['state'],
  mock: ['address', 'method', 'status', 'body', 'file', 'times', 'delay', 'off'],
  socket: ['address', 'on', 'send', 'closed', 'off'],
  cookie: ['name', 'value', 'secret', 'address'],
  saveSession: ['name'],
  useSession: ['name'],
  forget: ['what'],
  localStorage: ['name', 'value', 'secret', 'address'],
  allow: ['permission'],
  push: ['body', 'title', 'app', 'data'],
  sms: ['text', 'from'],
  call: ['state', 'from'],
  battery: ['level', 'saver', 'charging'],
  clipboard: ['text', 'secret', 'reveal', 'as'],
  scrollTo: [...SELECTOR, 'direction', 'in'],
  dialog: ['answer'],
  location: ['latitude', 'longitude', 'route', 'speed'],
  back: [],
  background: ['time', 'ended'],
  home: [],
  wait: ['ms'],
  waitFor: [...TARGET, 'state', 'count'],
  assertVisible: [...TARGET, 'state', 'count'],
  assertNotVisible: SELECTOR,
  remember: [...TARGET, 'as'],
  request: ['url', 'method', 'headers', 'body', 'secret', 'status', 'contains', 'read', 'as', 'timeout'],
  assertAddress: ['address', 'timeout'],
  assertSent: ['address', 'method', 'contains', 'count', 'timeout'],
  assertCopied: ['text', 'timeout'],
  assertQr: ['text', 'as', 'timeout'],
  assertNotified: ['text', 'app', 'timeout'],
  openNotification: ['text', 'app', 'timeout'],
  mail: ['port'],
  assertMailed: ['text', 'to', 'timeout'],
  openMail: ['text', 'to', 'timeout'],
  assertMailReads: ['except'],
  assertMailLink: [...TARGET, 'shows', 'scripts', 'timeout'],
  assertShared: ['text', 'timeout'],
  assertNoErrors: ['except'],
  assertNoSecrets: ['except'],
  assertSecure: ['except'],
  assertEscapes: ['into', 'steps'],
  assertSendsOnce: [...TARGET, 'timeout'],
  assertBusy: [...TARGET, 'timeout'],
  assertNotBlocked: [...TARGET, 'timeout'],
  assertTakesNo: [...TARGET, 'timeout'],
  assertOnlyOnce: [...TARGET, 'timeout', 'to'],
  assertEnter: [...TARGET, 'timeout', 'except'],
  assertReaches: [...TARGET],
  assertSaves: [...TARGET, 'timeout', 'steps', 'except'],
  assertRenews: ['timeout', 'except'],
  assertExpires: [...TARGET, 'timeout', 'steps', 'except'],
  assertNoOverwrite: [...TARGET, 'timeout', 'steps', 'with'],
  assertDeletes: [...TARGET, 'timeout', 'gone', 'confirm', 'steps', 'except'],
  assertUndoes: [...TARGET, 'timeout', 'undo', 'confirm', 'steps', 'except'],
  assertWizard: [...TARGET, 'timeout', 'back', 'except'],
  assertCancels: [...TARGET, 'timeout', 'confirm', 'steps', 'except'],
  assertRetries: [...TARGET, 'timeout', 'again', 'once', 'steps', 'except'],
  assertReconnects: ['address', 'timeout', 'meanwhile', 'once', 'steps', 'except'],
  assertStaysPut: ['meanwhile', 'once', 'timeout', 'except'],
  assertHidesPlace: [...TARGET, 'timeout', 'file', 'steps', 'page'],
  assertUpright: [...TARGET, 'timeout', 'steps', 'page'],
  assertDrops: [...TARGET, 'timeout', 'file', 'except'],
  assertUploads: [...TARGET, 'timeout', 'file', 'remove', 'send', 'max', 'steps', 'except'],
  assertServerChecks: [...TARGET, 'timeout', 'with', 'to', 'except'],
  assertPreview: ['except'],
  assertPrints: ['except'],
  assertReacts: ['within'],
  assertWrongClock: ['by', 'steps', 'timeout', 'except'],
  assertLight: ['max', 'except'],
  assertLinks: ['except'],
  assertFindable: ['except'],
  assertNoTracking: ['except'],
  assertInstallable: ['except'],
  assertWorksOffline: ['except'],
  assertSameDay: ['except'],
  assertLabels: ['except'],
  assertCleanText: ['except'],
  assertBack: ['steps'],
  assertUnsaved: ['steps', 'again', 'except'],
  assertFilters: ['steps', 'shows', 'timeout', 'except'],
  assertShareable: ['steps', 'timeout', 'except'],
  assertOtherTab: ['steps', 'timeout', 'except'],
  assertFresh: ['steps', 'timeout', 'except'],
  assertNewVersion: ['steps', 'timeout', 'except'],
  assertAdBlocker: ['steps', 'block', 'timeout', 'except'],
  assertBrowserTranslates: ['steps', 'timeout', 'except'],
  assertWorksWithoutStorage: ['steps', 'timeout', 'except'],
  assertOldBrowser: ['browser', 'steps', 'timeout', 'except'],
  assertCalm: ['except'],
  assertContrast: ['except'],
  assertLinksShow: ['except'],
  assertPictures: ['except'],
  assertJumps: ['except'],
  assertBars: ['except'],
  assertHighContrast: ['except'],
  assertRightToLeft: ['except'],
  assertFullHeight: ['except'],
  assertNotch: ['except'],
  assertShowsPassword: ['except'],
  assertScreenReader: ['except'],
  assertVoiceControl: ['except'],
  assertFits: ['except'],
  check: ['pages', 'without', 'except', 'known'],
  suggest: ['send', 'without'],
  explore: ['screens', 'time', 'send', 'except', 'known'],
  assertTapSize: ['min', 'except'],
  assertTranslated: ['steps', 'except'],
  assertKeepsLanguage: ['steps', 'except'],
  assertLatestWins: ['steps', 'except'],
  assertRoom: ['longer', 'except'],
  assertDialog: [...TARGET, 'timeout', 'except'],
  assertExplains: [...TARGET, 'timeout', 'except'],
  assertConsent: [...TARGET, 'accept', 'timeout', 'except'],
  assertSelectsAll: [...TARGET, 'timeout', 'except'],
  assertSwitch: [...TARGET, 'timeout', 'except'],
  assertNewTab: [...TARGET, 'timeout', 'except'],
  assertStepper: [...TARGET, 'least', 'timeout', 'except'],
  assertCountdown: ['text', 'then', 'keeps', 'timeout', 'except'],
  assertAnnounces: [...TARGET, 'says', 'timeout', 'except'],
  assertHover: [...TARGET, 'timeout', 'except'],
  assertArrives: [...TARGET, 'timeout', 'except'],
  assertExpands: [...TARGET, 'timeout', 'except'],
  assertTabs: [...TARGET, 'timeout', 'except'],
  assertMenu: [...TARGET, 'timeout', 'except'],
  assertSlides: [...TARGET, 'timeout', 'except'],
  assertSorts: [...TARGET, 'timeout', 'except'],
  assertCalendar: [...TARGET, 'timeout', 'except'],
  assertRange: [...TARGET, 'timeout', 'except'],
  assertReorders: [...TARGET, 'to', 'timeout', 'except'],
  assertExports: [...TARGET, 'timeout', 'except'],
  assertAddsUp: ['text', 'of', 'minus', 'times', 'offBy', 'timeout'],
  assertSearch: ['text', 'into', 'timeout', 'except'],
  assertComposes: [...TARGET, 'timeout', 'except'],
  assertDecimals: [...TARGET, 'timeout', 'except'],
  assertPicks: ['text', 'into', 'option', 'timeout', 'except'],
  assertLetsGo: [...TARGET, 'steps', 'timeout', 'except'],
  assertPages: [...TARGET, 'pages', 'timeout', 'except'],
  assertFields: ['except'],
  assertTyping: ['except'],
  assertLimits: ['except'],
  assertNoSnooping: ['except'],
  assertNames: ['except'],
  assertPastes: ['except'],
  assertNotFound: ['except'],
  assertAutofills: ['except'],
  assertHandlesErrors: ['tap', 'answer', 'except'],
  assertCopes: ['with', 'except'],
  assertLoading: ['except'],
  assertPlays: ['except'],
  assertAsksOnce: ['except'],
  assertRests: ['except'],
  assertBacksOff: ['except'],
  assertScrollbars: ['except'],
  assertFonts: ['except'],
  assertContacts: ['except'],
  assertSelectable: ['except'],
  assertScrolls: ['except'],
  assertHydrates: ['except'],
  assertSignsIn: ['steps', 'timeout'],
  assertHidesAccounts: ['account', 'into', 'first', 'steps', 'timeout', 'except'],
  assertSignsOut: ['steps', 'except'],
  assertForbids: ['steps', 'from', 'to', 'except'],
  assertPrivate: ['text', 'from', 'except'],
  assertKeyboard: ['except'],
  assertShortcuts: ['keys', 'except'],
  assertFast: ['within', 'jumps'],
  assertKeeps: ['after', 'except'],
  assertNoLeak: ['steps', 'times'],
  screenshot: ['name'],
  tree: [],
  logs: ['app'],
  person: ['name', 'device'],
};
/** Actions, with an empty list, and fields that a target does not have, and which ones do. */
const ANDROID_ONLY = { background: ['ended'], open: ['app'], sms: [], fold: [], call: [], battery: [] };
const IOS_ONLY = { push: [] };
// A line for each, so that changes to different steps do not conflict.
const BROWSER_ONLY = {
  reload: [],
  person: [],
  hover: [],
  rightClick: [],
  camera: [],
  microphone: [],
  mock: [],
  mail: [],
  assertMailed: [],
  openMail: [],
  assertMailLink: [],
  assertMailReads: [],
  socket: [],
  clock: [],
  cookie: [],
  saveSession: [],
  useSession: [],
  forget: [],
  localStorage: [],
  allow: [],
  download: [],
  assertAddress: [],
  assertSent: [],
  assertShared: [],
  assertEscapes: [],
  assertSendsOnce: [],
  assertBusy: [],
  assertNotBlocked: [],
  assertTakesNo: [],
  assertOnlyOnce: [],
  assertEnter: [],
  assertReaches: [],
  assertServerChecks: [],
  assertSaves: [],
  assertNoOverwrite: [],
  assertExpires: [],
  assertRenews: [],
  assertDeletes: [],
  assertUndoes: [],
  assertCancels: [],
  assertWizard: [],
  assertUploads: [],
  assertHidesPlace: [],
  assertUpright: [],
  assertDrops: [],
  assertRetries: [],
  assertReconnects: [],
  assertStaysPut: [],
  assertBack: [],
  assertUnsaved: [],
  assertFilters: [],
  assertShareable: [],
  assertKeepsLanguage: [],
  assertOtherTab: [],
  assertFresh: [],
  assertNewVersion: [],
  assertAdBlocker: [],
  assertBrowserTranslates: [],
  assertWorksWithoutStorage: [],
  assertOldBrowser: [],
  assertCalm: [],
  assertPreview: [],
  assertPrints: [],
  assertReacts: [],
  assertLinks: [],
  assertFindable: [],
  assertNoTracking: [],
  assertInstallable: [],
  assertWorksOffline: [],
  assertSameDay: [],
  assertFits: [],
  assertFields: [],
  assertTyping: [],
  assertLimits: [],
  assertNoSnooping: [],
  assertNames: [],
  assertPastes: [],
  assertNotFound: [],
  assertAutofills: [],
  assertHandlesErrors: [],
  assertCopes: [],
  assertLoading: [],
  assertPlays: [],
  assertAsksOnce: [],
  assertRests: [],
  assertBacksOff: [],
  assertScrollbars: [],
  assertFonts: [],
  assertContacts: [],
  assertSelectable: [],
  assertScrolls: [],
  assertHydrates: [],
  assertSignsIn: [],
  assertHidesAccounts: [],
  assertSignsOut: [],
  assertForbids: [],
  assertPrivate: [],
  assertLatestWins: [],
  assertRoom: [],
  assertDialog: [],
  assertExplains: [],
  assertAnnounces: [],
  assertSelectsAll: [],
  assertSwitch: [],
  assertNewTab: [],
  assertStepper: [],
  assertCountdown: [],
  assertConsent: [],
  assertHover: [],
  assertArrives: [],
  assertExpands: [],
  assertTabs: [],
  assertMenu: [],
  assertSlides: [],
  assertSorts: [],
  assertCalendar: [],
  assertRange: [],
  assertReorders: [],
  assertExports: [],
  assertAddsUp: [],
  assertPages: [],
  assertLetsGo: [],
  assertWrongClock: [],
  assertSearch: [],
  assertComposes: [],
  assertDecimals: [],
  assertPicks: [],
  assertKeyboard: [],
  assertShortcuts: [],
  assertLinksShow: [],
  assertPictures: [],
  assertJumps: [],
  assertBars: [],
  assertHighContrast: [],
  assertRightToLeft: [],
  assertFullHeight: [],
  assertNotch: [],
  assertShowsPassword: [],
  assertScreenReader: [],
  assertVoiceControl: [],
  assertFast: ['jumps'],
  check: ['pages'],
  suggest: [],
  prefers: [],
  cpu: [],
  vision: [],
  open: ['user', 'secret'],
  compare: ['whole'],
};
const NOT_ON_IOS = { network: [], assertFast: [], assertNoLeak: [] };
const APPS_ONLY = { assertNotified: [], openNotification: [], background: [], logs: [], addMedia: [], biometrics: [], launch: ['fresh', 'restart', 'permissions'], install: ['grant', 'update'] };
const MISSING = {
  android: [[IOS_ONLY, 'ios'], [BROWSER_ONLY, 'browser']],
  ios: [[ANDROID_ONLY, 'android'], [NOT_ON_IOS, 'browser and android'], [BROWSER_ONLY, 'browser']],
  browser: [[ANDROID_ONLY, 'android'], [IOS_ONLY, 'ios'], [APPS_ONLY, 'ios and android']],
};
/** Whether a target has this step. */
export const isFor = (target, action) => !MISSING[target].some(([steps]) => steps[action] && !steps[action].length);
export const ORIENTATIONS = ['portrait', 'landscape'];
/** What an app has to survive. */
export const KEPT_AFTER = ['turned', 'ended'];
export const NETWORK = ['online', 'offline', 'slow'];
export const PERMISSIONS = ['notifications', 'clipboard', 'passkeys'];
/** What a control can be. "not selected" and "enabled" hold for whatever does not say the opposite. */
export const STATES = ['checked', 'not checked', 'partly checked', 'pressed', 'not pressed', 'expanded', 'collapsed', 'selected', 'not selected', 'disabled', 'enabled'];
export const MODES = ['light', 'dark'];
/** What people ask their device for, and pages can ask about. */
/** What a browser can forget in the middle of a flow. */
export const FORGETS = ['cookies', 'everything'];
/** How fast pages run, compared with this computer. */
export const CPU_SPEEDS = ['normal', 'slow', 'slowest'];
export const VISIONS = ['no red', 'no green', 'no blue', 'no colors', 'blurred', 'normal'];
export const PREFERENCES = ['reduced motion', 'more contrast', 'forced colors', 'nothing'];
export const BIOMETRICS = ['enrolled', 'match', 'noMatch'];
export const TEXT_SIZES = ['normal', 'large', 'largest'];
export const FLOW_FIELDS = ['name', 'description', 'tags', 'target', 'device', 'engine', 'api', 'film', 'each', 'steps'];
export const DIRECTIONS = ['up', 'down', 'left', 'right'];
export const ZOOMS = ['in', 'out'];
export const MEDIA = /[^/\\]\.(png|jpe?g|gif|webp|heic|mp4|mov)$/i;
export const PICTURE = /[^/\\]\.(png|jpe?g|gif|webp)$/i;
export const SOUND = /[^/\\]\.(wav|mp3|ogg|flac)$/i;
export const ANSWERS = ['accept', 'dismiss'];
export const MAX_TIMEOUT = 10 * 60_000;
/** What `assertHandlesErrors` calls a connection that is gone. */
export const NO_ANSWER = 'none';
export const MAX_DELAY = 60_000;
export const MAX_STEPS = 500;
const USUAL_SPEED = '50 km/h';
export const MAX_RETRIES = 10;
const MAX_NAME = 30;
/** What `assertNoLeak` can repeat: what stays on the page, and needs no text that has to be kept secret. */
export const REPEATABLE = ['tap', 'doubleTap', 'longPress', 'hover', 'rightClick', 'drag', 'clear', 'select', 'key', 'swipe', 'zoom', 'scrollTo', 'back', 'wait', 'waitFor', 'assertVisible', 'assertNotVisible'];
/** By how many percent `assertRoom` makes texts longer: German and French take about a third more than English. */
export const LONGER = { usual: 35, most: 200 };
/** What `assertLatestWins` can do twice, so that the second makes the first one old. */
export const REPLACING = [...REPEATABLE, 'type'];
/** What `assertTranslated` and `assertKeepsLanguage` can do to switch the language. */
export const SWITCHING = [...REPEATABLE, 'open', 'reload', 'language', 'launch', 'home'];
/** What `assertReconnects` can do while the page has no connection. */
export const MEANWHILE = ['request', 'wait'];
/** Fewer rounds could grow by chance. */
export const ROUNDS = { least: 3, usual: 5, most: 50 };
/** How many pages `explore` opens at most. Each has a picture in the report. */
export const MAX_SCREENS = 200;
export const MAX_COORDINATE = 100_000;
export const MAX_TAP_SIZE = 200;

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = (v) => ['string', 'number', 'boolean'].includes(typeof v);

/** How many letters differ, up to three. */
function distance(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] !== b[j - 1]));
    row = next;
  }
  return Math.min(row[b.length], 3);
}

/** The name that somebody who wrote `name` most likely meant, or nothing. */
function closest(name, names) {
  const near = names.map((other) => [distance(name.toLowerCase(), other.toLowerCase()), other]).sort(([a], [b]) => a - b);
  const [letters, other] = near[0] ?? [];
  return letters <= 2 && letters * 2 < name.length ? other : undefined;
}

function checkFields(where, object, allowed, what) {
  const unknown = Object.keys(object).filter((k) => !allowed.includes(k));
  if (unknown.length) {
    const meant = closest(unknown[0], allowed);
    const hint = meant ? `Did you mean ${meant}?` : allowed.length ? `Use ${allowed.join(', ')}` : 'It takes none';
    throw new UsageError(`${where}: ${what} has no field "${unknown[0]}". ${hint}`);
  }
}

/** How to write a step whose fields stand beside its action: `tap: Next` and `timeout: 300` in one step. */
function rightForm(step) {
  const keys = Object.keys(step);
  const actions = keys.filter((key) => Object.hasOwn(ACTIONS, key));
  if (typeof step.type === 'string' && Object.hasOwn(ACTIONS, step.type)) return `. Write the action as a name: ${step.type}: { ... }`;
  if (actions.length > 1) return `. Make ${actions.join(' and ')} steps of their own`;
  const [action] = actions;
  const fields = keys.filter((key) => key !== action);
  if (!action) return '';
  const unknown = fields.find((name) => !FIELDS[action].includes(name));
  if (unknown) return `. ${action} has no field "${unknown}"`;
  const inside = [...new Set([ACTIONS[action], ...fields])].filter(Boolean);
  return `. Write the fields inside the action: ${action}: { ${inside.map((name) => `${name}: ...`).join(', ')} }`;
}

/** The action and its fields where they stand side by side, such as `{tap: 'Next', timeout: 300}`, if that can only mean one thing. */
function joined(step) {
  const actions = Object.keys(step).filter((key) => Object.hasOwn(ACTIONS, key));
  if (actions.length !== 1) return undefined;
  const [action] = actions;
  const { [action]: value, ...fields } = step;
  const inside = isObject(value) ? value : value == null ? {} : ACTIONS[action] && { [ACTIONS[action]]: value };
  const fits = (name) => FIELDS[action].includes(name) && !Object.hasOwn(inside, name);
  return inside && Object.keys(fields).every(fits) ? [action, { ...inside, ...fields }] : undefined;
}

/** The code in its usual spelling, or nothing for what is no language code. */
function languageCode(text) {
  try {
    const [code] = Intl.getCanonicalLocales(typeof text === 'string' ? text : '');
    // The rules allow up to eight letters for the language itself, but no language has more than three. Browsers refuse them.
    return /^[a-z]{2,3}(-|$)/.test(code) ? code : undefined;
  } catch {
    return undefined;
  }
}

/** The zone in the spelling that phones need. They know no differences such as +07:00. */
function zoneName(text) {
  if (typeof text !== 'string' || !/^[a-z]/i.test(text)) return undefined;
  try {
    const known = new Intl.DateTimeFormat('en', { timeZone: text }).resolvedOptions().timeZone;
    // Node can answer with an older name of the same zone.
    return known.toLowerCase() === text.toLowerCase() ? known : text;
  } catch {
    return undefined;
  }
}

/** What other tools call our steps. */
const OTHER_NAMES = {
  click: 'tap',
  press: 'tap for something on screen, or key for a key such as enter',
  dblclick: 'doubleTap',
  goto: 'open',
  navigate: 'open',
  visit: 'open',
  fill: 'type, with the field as into',
  input: 'type, with the field as into',
  sleep: 'wait, with milliseconds',
  scroll: 'scrollTo with the text to look for, or swipe: up',
  expect: 'assertVisible',
  see: 'assertVisible',
  asserttext: 'assertVisible',
  assertexists: 'assertVisible',
  waituntil: 'waitFor',
  storagestate: 'saveSession after signing in, and useSession in the next flows',
  setcookie: 'cookie',
  addcookies: 'cookie',
  setlocalstorage: 'localStorage',
  waitforrequest: 'assertSent',
  assertrequest: 'assertSent',
  waitforselector: 'waitFor with id or text',
  clickon: 'tap',
  // Maestro's, for one that stands among ours
  tapon: 'tap',
  doubletapon: 'doubleTap',
  longpresson: 'longPress',
  inputtext: 'type',
  erasetext: 'clear',
  launchapp: 'launch',
  openlink: 'open',
  presskey: 'key',
  takescreenshot: 'screenshot',
  scrolluntilvisible: 'scrollTo',
  extendedwaituntil: 'waitFor',
  runflow: 'run, with a file of steps',
};

/** Turn `tap: Login`, `{tap: {id: x}}` or `back` into `{action, ...params}`. */
export function normalizeStep(step, index = 0) {
  const where = `step ${index + 1}`;
  const fail = (message) => {
    throw new UsageError(`${where}: ${message}`);
  };
  let action;
  let value;
  if (typeof step === 'string') action = step;
  else if (isObject(step)) {
    if (typeof step.action === 'string') ({ action, ...value } = step);
    else {
      const keys = Object.keys(step);
      if (keys.length === 1) [action, value] = [keys[0], step[keys[0]]];
      else {
        [action, value] = joined(step) ?? [];
        if (!action) fail(`expected one action, got ${keys.length}${rightForm(step)}`);
      }
    }
  } else fail('must be an action name or an object');

  if (!Object.hasOwn(ACTIONS, action)) {
    const [first, rest] = typeof step === 'string' ? step.split(/\s+(.*)/s) : [];
    if (rest && (Object.hasOwn(ACTIONS, first) || OTHER_NAMES[first.toLowerCase()])) {
      const [name] = (Object.hasOwn(ACTIONS, first) ? first : OTHER_NAMES[first.toLowerCase()]).split(/[\s,]/);
      fail(`"${first}" needs a colon after it, and a space: "${name}: ..."`);
    }
    const meant = OTHER_NAMES[action.toLowerCase()];
    if (meant) fail(`unknown action "${action}". Use ${meant}`);
    const similar = closest(action, Object.keys(ACTIONS));
    if (similar) fail(`unknown action "${action}". Did you mean ${similar}?`);
    fail(`unknown action "${action}". Use one of: ${Object.keys(ACTIONS).join(', ')}, or run with a file of steps`);
  }
  const main = ACTIONS[action];
  if (Array.isArray(value) && main !== 'steps') fail(`${action} takes one value, not a list`);
  if (value != null && !isObject(value) && !main) fail(`${action} takes no value`);
  const params = isObject(value) ? { ...value } : value == null ? {} : { [main]: value };
  checkFields(where, params, FIELDS[action], action);
  for (const [name, v] of Object.entries(params)) if (v == null) delete params[name];

  for (const name of ['exact', 'reveal', 'grant', 'fresh', 'restart', 'off', 'optional', 'send', 'ended', 'update', 'scripts']) {
    if (params[name] !== undefined && !(['socket', 'assertUploads'].includes(action) && name === 'send') && typeof params[name] !== 'boolean') fail(`${name} must be true or false`);
  }
  if (action === 'background') params.time ??= 3_000;
  for (const name of ['timeout', 'ms', 'delay', 'time', 'within']) {
    const [, count, unit] = /^(\d+(?:\.\d+)?)\s*(ms|s|m)$/.exec(params[name]) ?? []; // "2s" and "500ms" say what is meant
    if (count) params[name] = Math.round(count * { ms: 1, s: 1_000, m: 60_000 }[unit]);
    const v = params[name];
    if (v !== undefined && !(Number.isFinite(v) && v >= 0 && v <= MAX_TIMEOUT)) {
      fail(`${action} needs milliseconds from 0 to ${MAX_TIMEOUT}${name === 'ms' ? '' : ` for ${name}`}`);
    }
  }

  if (params.screens !== undefined && !(Number.isInteger(params.screens) && params.screens >= 1 && params.screens <= MAX_SCREENS)) fail(`screens must be a whole number from 1 to ${MAX_SCREENS}`);
  if (params.nth !== undefined && !(Number.isInteger(params.nth) && params.nth !== 0)) fail('nth must be a whole number: 1 is the first from the top, and -1 the last');
  if (action === 'scrollTo' && params.direction !== undefined && !DIRECTIONS.includes(params.direction)) {
    fail(`direction must be ${DIRECTIONS.join(', ')}`);
  }
  if (action === 'scrollTo' && params.in !== undefined) {
    if (Array.isArray(params.in)) fail('in must be the text of something in the list, or {id: ...} or {x: ..., y: ...}');
    if (isObject(params.in) && params.in.timeout !== undefined) fail('timeout belongs to the scrollTo, not inside in');
    const { action: _, ...area } = normalizeStep({ tap: params.in }, index);
    params.in = area;
  }
  for (const place of PLACES) {
    if (params[place] === undefined) continue;
    const several = place === 'has' && Array.isArray(params.has);
    const marks = [params[place]].flat().map((value) => {
      const isMark = isText(value) || (isObject(value) && !['x', 'y', 'timeout', 'optional'].some((name) => name in value));
      if (!isMark || (Array.isArray(params[place]) && !several)) fail(`${place} must be the text of something on screen, or {id: ...}${place === 'has' ? ', or a list of these' : ''}`);
      const { action: _, ...mark } = normalizeStep({ tap: value }, index);
      return mark;
    });
    if (!marks.length) fail(`${place} needs at least one text or id`);
    params[place] = several ? marks : marks[0];
  }
  if (params.near !== undefined) {
    if (params.nth !== undefined) fail('near already picks one of several, so leave out nth');
    const { near } = params;
    const text = isText(near) ? { text: near } : near;
    if (!isObject(text) || Object.keys(text).some((name) => !['text', 'id', 'exact', 'matches', 'idMatches'].includes(name))) fail('near must be the text of something beside or above the element, or {id: ...}');
    const { action: _, ...mark } = normalizeStep({ tap: text }, index);
    params.near = mark;
  }
  if (['waitFor', 'assertVisible'].includes(action) && params.state !== undefined && !STATES.includes(params.state)) fail(`state must be ${STATES.join(', ')}`);
  if (['waitFor', 'assertVisible'].includes(action) && params.count !== undefined) {
    if (params.count === 0) fail('to check that nothing shows, use assertNotVisible');
    if (!Number.isInteger(params.count) || params.count < 0) fail('count must be a whole number, such as 3');
    if (['nth', 'near', 'state'].some((name) => params[name] !== undefined)) fail('count is about all that fit, so leave out nth, near and state');
  }
  if ((action === 'remember' || (['clipboard', 'assertQr'].includes(action) && params.as !== undefined)) && !(typeof params.as === 'string' && /^[a-z]\w{0,63}$/i.test(params.as))) {
    fail(action !== 'remember' ? 'as must be a name made of letters, digits and _, such as code' : 'remember needs as, a name made of letters, digits and _, and the text, matches or id of what to read');
  }
  if (action === 'select') {
    if (!isText(params.option) || !String(params.option).trim()) fail('select needs option, and the text or id of the list');
    params.option = String(params.option);
  }
  if (action === 'drag') {
    if (params.to === undefined || Array.isArray(params.to)) fail('drag needs to, the text of the element to drop it on, or {id: ...} or {x: ..., y: ...}');
    // The same rules as for a tap, but the step has one timeout for both ends.
    if (isObject(params.to) && params.to.timeout !== undefined) fail('timeout belongs to the drag, not inside to');
    const { action: _, ...to } = normalizeStep({ tap: params.to }, index);
    params.to = to;
  }
  if (action === 'assertReorders') {
    if ((!isText(params.to) || !String(params.to).trim()) && !isObject(params.to)) fail('assertReorders needs to, an entry of the same list, such as assertReorders: { text: Milk, to: Bread }');
    const { action: _, ...to } = normalizeStep({ tap: params.to }, index);
    if (to.x !== undefined || to.timeout !== undefined) fail('to must be the text of an entry, or {id: ...}');
    params.to = to;
  }
  if (action === 'assertSearch' && (!isText(params.text) || !String(params.text).trim() || (!isText(params.into) && !isObject(params.into)))) fail('assertSearch needs text, something that the search finds, and into, the search field, such as assertSearch: { text: Jasmine, into: Search }');
  if (action === 'assertPicks') {
    if (!isText(params.text) || !String(params.text).trim() || (!isText(params.into) && !isObject(params.into))) fail('assertPicks needs text, the first letters of a suggestion, and into, the field, such as assertPicks: { text: Bog, into: City }');
    if (params.option !== undefined && (!isText(params.option) || !String(params.option).trim())) fail('option must be one of the suggestions, such as option: Bogor');
  }
  if (['type', 'assertSearch', 'assertPicks'].includes(action) && params.into !== undefined) {
    const { into } = params;
    if (!isText(into) && !isObject(into)) fail('into must be the text of the field, or {id: ...}');
    if (isObject(into) && ['timeout', 'optional'].some((name) => name in into)) fail(`timeout belongs to the ${action} step, not inside into`);
    const { action: _, ...field } = normalizeStep({ tap: into }, index);
    params.into = field;
  } else if (action === 'type' && params.timeout !== undefined) fail('timeout is for finding the field that into names');
  if (action === 'assertNoOverwrite' && params.with !== undefined && !(isObject(params.with) && Object.keys(params.with).length === 1 && Object.values(params.with).every((value) => isText(value) && String(value).trim()))) fail('with must name one field and what the other person writes there, such as with: { Notes: Call back }');
  if (action === 'assertCountdown') {
    for (const name of ['text', 'then']) if (params[name] !== undefined && (!isText(params[name]) || !String(params[name]).trim())) fail(`${name} must be ${name === 'text' ? 'a text beside the countdown, such as text: Offer ends in' : 'what people can tap or read once it ended, such as then: Send again'}`);
    if (params.keeps !== undefined && typeof params.keeps !== 'boolean') fail('keeps must be true, if the countdown has to go on when the page is opened anew, or false');
  }
  if (action === 'assertStepper' && params.least !== undefined && !(Number.isFinite(params.least) && params.least >= 0)) fail('least must be the amount at which no tap should make it smaller, such as least: 1');
  if (action === 'assertAddsUp') {
    const isName = (value) => isText(value) && String(value).trim();
    const isNames = (value) => Array.isArray(value) && value.length > 0 && value.every(isName);
    const isList = (value) => isObject(value) && Object.keys(value).length === 1 && isName(value.list);
    if (!isName(params.text)) fail('assertAddsUp needs the name of the total, such as assertAddsUp: { text: Total, of: Price }');
    if (!isName(params.of) && !isNames(params.of) && !isList(params.of)) fail('assertAddsUp needs of: the head of a column, such as of: Price, a list of names, such as of: [Subtotal, Tax], or a text of an entry, such as of: { list: Green tea }');
    if (params.minus !== undefined) params.minus = [params.minus].flat();
    if (params.minus !== undefined && !isNames(params.minus)) fail('minus must name what is taken off, such as minus: Discount');
    if (params.times !== undefined && !(isName(params.times) && isName(params.of))) fail('times must be the head of a column beside the one in of, such as { of: Price, times: Quantity }');
    if (params.offBy !== undefined && !(Number.isFinite(params.offBy) && params.offBy >= 0)) fail('offBy must be how much the total may differ, such as offBy: 0.01');
  }
  if (action === 'assertDeletes') {
    params.gone ??= isText(params.near) ? params.near : params.near?.text;
    if (!isText(params.gone) || !String(params.gone).trim()) fail('assertDeletes needs gone, a text of what is deleted, or near for a button beside it, such as assertDeletes: { text: Delete, near: Green tea }');
  }
  if (action === 'assertUndoes' && params.undo !== undefined) {
    if (!isText(params.undo) && !isObject(params.undo)) fail('undo must be the text of the button that undoes it, or {id: ...}');
    const { action: _, ...button } = normalizeStep({ tap: params.undo }, index);
    params.undo = button;
  }
  if (action === 'assertWizard' && params.back !== undefined) {
    if (!isText(params.back) && !isObject(params.back)) fail('back must be the text of the button that leads to the step before, or {id: ...}');
    const { action: _, ...button } = normalizeStep({ tap: params.back }, index);
    params.back = button;
  }
  if (['assertDeletes', 'assertUndoes', 'assertCancels'].includes(action) && params.confirm !== undefined) {
    if (!isText(params.confirm) && !isObject(params.confirm)) fail('confirm must be the text of the button that says yes, or {id: ...}');
    const { action: _, ...button } = normalizeStep({ tap: params.confirm }, index);
    params.confirm = button;
  }
  if (action === 'assertRetries') {
    if (params.again !== undefined) {
      const isList = Array.isArray(params.again);
      if (isList ? !params.again.length : !isText(params.again) && !isObject(params.again)) fail('again must be the button that tries again, such as again: Try again, or the steps that do, such as again: [{ tap: OK }, { tap: Save }]');
      params.again = (isList ? params.again : [{ tap: params.again }]).map((step, i) => {
        if (isRun(step)) fail('assertRetries cannot take run. Write its steps in the list');
        const inner = normalizeStep(step, i);
        if (!REPEATABLE.includes(inner.action)) fail(`assertRetries cannot take ${inner.action}. It takes ${REPEATABLE.join(', ')}`);
        return inner;
      });
    }
    if (params.once !== undefined && !(isText(params.once) && String(params.once).trim())) fail('once must be a text that stands there one time more after that, such as once: Green tea');
    if (params.steps && params.once === undefined) fail('steps lead to the text in once, so name that too, such as once: Green tea');
  }
  if (action === 'assertReconnects') {
    if (params.address !== undefined && !(isText(params.address) && String(params.address).trim())) fail('address must be a part of the address of the connection, such as /live');
    if (params.address !== undefined) params.address = String(params.address);
    if (params.once !== undefined && !(isText(params.once) && String(params.once).trim())) fail('once must be a text that comes while the connection is away, such as once: Hello');
    if (Boolean(params.meanwhile) !== (params.once !== undefined)) fail('meanwhile and once belong together: what happens while the connection is away, and the text that it brings, such as meanwhile: [{ request: { url: http://localhost:3000/messages, body: { text: Hello } } }], once: Hello');
    if (params.meanwhile) {
      if (!Array.isArray(params.meanwhile)) fail('meanwhile must be a list of steps, such as [{ request: http://localhost:3000/messages }]');
      params.meanwhile = params.meanwhile.map((step, i) => {
        if (isRun(step)) fail('assertReconnects cannot take run. Write its steps in the list');
        const inner = normalizeStep(step, i);
        if (!MEANWHILE.includes(inner.action)) fail(`meanwhile cannot take ${inner.action}. It takes ${MEANWHILE.join(' and ')}`);
        return inner;
      });
      if (params.meanwhile.every(({ action }) => action === 'wait')) fail('meanwhile needs a request that brings the text in once');
    }
  }
  if (action === 'assertStaysPut') {
    if (!Array.isArray(params.meanwhile) || !params.meanwhile.length) fail('assertStaysPut needs meanwhile, what brings something new to the page, such as meanwhile: [{ request: { url: http://localhost:3000/messages, body: { text: Hello } } }]');
    params.meanwhile = params.meanwhile.map((step, i) => {
      if (isRun(step)) fail('assertStaysPut cannot take run. Write its steps in the list');
      const inner = normalizeStep(step, i);
      if (!MEANWHILE.includes(inner.action)) fail(`meanwhile cannot take ${inner.action}. It takes ${MEANWHILE.join(' and ')}`);
      return inner;
    });
    if (params.once !== undefined && !(isText(params.once) && String(params.once).trim())) fail('once must be the text that comes, such as once: Hello');
    if (params.once !== undefined) params.once = String(params.once);
  }
  if (action === 'assertDrops' && (typeof params.file !== 'string' || !params.file.trim())) fail('assertDrops needs file, one that the page should take, such as assertDrops: { text: Drop photos here, file: photo.png }');
  if (['assertHidesPlace', 'assertUpright'].includes(action)) {
    if (params.file !== undefined && (typeof params.file !== 'string' || !/\.jpe?g$/i.test(params.file.trim()))) fail('file must be a JPEG, such as file: me.jpg. Without it, the step makes a photo');
    if (params.page !== undefined && !(typeof params.page === 'string' && params.page.trim())) fail('page must be the address of the page that shows the photo, such as page: /profile');
  }
  if (action === 'assertUploads') {
    if (typeof params.file !== 'string' || !params.file.trim()) fail('assertUploads needs file, one that the page should take, such as assertUploads: { text: Choose photo, file: photo.png }');
    for (const [name, what] of [['remove', 'takes the file away again'], ['send', 'sends the form']]) {
      if (params[name] === undefined) continue;
      if (!isText(params[name]) && !isObject(params[name])) fail(`${name} must be the text of the button that ${what}, or {id: ...}`);
      params[name] = normalizeStep({ tap: params[name] }, index);
    }
    if (params.max !== undefined) params.max = bytesOf(params.max) ?? fail('max must be the largest size that the page takes, such as 500KB or 2MB');
    if (params.max > MAX_UPLOAD) fail('max can be 50MB at most');
  }
  if (['assertSaves', 'assertNoOverwrite', 'assertDeletes', 'assertUndoes', 'assertCancels', 'assertExpires', 'assertUploads', 'assertHidesPlace', 'assertUpright', 'assertRetries', 'assertReconnects'].includes(action) && params.steps !== undefined) {
    const isSignIn = action === 'assertExpires';
    const allowed = ['assertRetries', 'assertReconnects'].includes(action) ? SWITCHING : isSignIn || ['assertUploads', 'assertHidesPlace', 'assertUpright'].includes(action) ? [...REPEATABLE, 'type'] : REPEATABLE;
    if (!Array.isArray(params.steps) || !params.steps.length) fail(isSignIn ? 'steps must sign in again, such as [{ type: { into: Password, secret: test_password } }, { tap: Sign in }]' : ['assertHidesPlace', 'assertUpright'].includes(action) ? 'steps must send the photo, such as [{ tap: Save }]' : 'steps must be the way back to the form, such as [{ tap: Edit }]');
    params.steps = params.steps.map((step, i) => {
      if (isRun(step)) fail(`${action} cannot take run. Write its steps in the list`);
      const inner = normalizeStep(step, i);
      if (!allowed.includes(inner.action)) fail(`${action} cannot take ${inner.action}. It takes ${allowed.join(', ')}`);
      return inner;
    });
  }
  if (action === 'assertServerChecks') {
    const isValue = (value) => ['string', 'number', 'boolean'].includes(typeof value);
    if (params.with !== undefined && !(isObject(params.with) && Object.keys(params.with).length && Object.values(params.with).every((value) => (Array.isArray(value) ? value.length && value.every(isValue) : isValue(value))))) fail('with must name fields and the wrong values for them, such as with: { Quantity: -1 }');
  }
  if (['assertServerChecks', 'assertOnlyOnce'].includes(action) && params.to !== undefined && !(isText(params.to) && String(params.to).trim())) fail('to must be a part of the address of your server, such as to: api.example.com');
  if (action === 'upload') {
    const files = [params.file].flat();
    if (!files.length || !files.every((file) => typeof file === 'string' && file.trim())) fail('upload needs file, and the text or id of the button');
  }
  if (action === 'download' && params.contains !== undefined) {
    if (!isText(params.contains) || !String(params.contains)) fail('contains must be a text that the file holds');
    params.contains = String(params.contains);
  }
  if (action === 'addMedia' && !MEDIA.test(params.file)) fail('addMedia needs a photo or video: a png, jpg, gif, webp, heic, mp4 or mov file');
  if (action === 'compare') {
    if (!/\.png$/i.test(params.file)) fail('compare needs the saved picture: a png file');
    if (params.allow !== undefined && !(Number.isFinite(params.allow) && params.allow >= 0 && params.allow < 100)) fail('allow must be the percentage of the screen that may differ, such as 0.5');
    if (params.whole !== undefined && params.whole !== true) fail('whole must be true, or be left out');
    if (params.whole && params.of !== undefined) fail('whole is the whole page and of a part of the screen, so leave out one of them');
    if (params.of !== undefined) {
      if (!((isText(params.of) && String(params.of).trim()) || (isObject(params.of) && !['x', 'y', 'timeout', 'optional'].some((name) => name in params.of)))) fail('of must be the text of the part to compare, or {id: ...}');
      const { action: _, ...part } = normalizeStep({ tap: params.of }, index);
      params.of = part;
    }
    if (params.except !== undefined) {
      const parts = [params.except].flat();
      const isPart = (value) => (isText(value) && String(value).trim()) || (isObject(value) && !['x', 'y', 'timeout', 'optional'].some((name) => name in value));
      if (!parts.length || !parts.every(isPart)) fail('except must be the text of something on screen that may change, or {id: ...}, or a list of these');
      params.except = parts.map((value) => {
        const { action: _, ...part } = normalizeStep({ tap: value }, index);
        return part;
      });
    }
  }
  if (params.known !== undefined && !(typeof params.known === 'string' && /\.txt$/i.test(params.known))) fail('known must be the list of known problems, a txt file such as known-problems.txt');
  if (action === 'camera' && !PICTURE.test(params.file)) fail('camera needs the picture to show: a png, jpg, gif or webp file');
  if (action === 'microphone' && !SOUND.test(params.file)) fail('microphone needs the sound to hear: a wav, mp3, ogg or flac file');
  if (action === 'swipe' && !DIRECTIONS.includes(params.direction)) fail(`swipe needs direction: ${DIRECTIONS.join(', ')}`);
  if (action === 'zoom' && !ZOOMS.includes(params.direction)) fail(`zoom needs direction: ${ZOOMS.join(' or ')}`);
  // Without anything to swipe or zoom, these are for the whole screen.
  if (action === 'assertWrongClock') {
    if (params.by !== undefined && !(millisecondsOf(params.by) >= 60_000)) fail('assertWrongClock takes how far the clock is off, from 1m on, such as 3h or 2d');
  }
  if (['assertLetsGo', 'assertWrongClock'].includes(action)) {
    if (params.steps !== undefined && (!Array.isArray(params.steps) || !params.steps.length)) fail(`${action} takes ${action === 'assertLetsGo' ? 'the steps that bring the buttons on the page, such as [{ tap: Menu }]' : 'steps to do on the page, such as [{ tap: Messages }]'}, or nothing`);
    params.steps = params.steps?.map((step, i) => {
      if (isRun(step)) fail(`${action} cannot take run. Write its steps in the list`);
      const inner = normalizeStep(step, i);
      if (!REPLACING.includes(inner.action)) fail(`${action} cannot take ${inner.action}. It takes ${REPLACING.join(', ')}`);
      return inner;
    });
    if (!params.steps) delete params.steps;
  }
  const wholeScreen = (['swipe', 'zoom'].includes(action) && Object.keys(params).length === 1) || (['assertPages', 'assertLetsGo'].includes(action) && !TARGET.some((name) => params[name] !== undefined));
  if (FIELDS[action].includes('exact') && !wholeScreen) {
    const byPoint = params.x !== undefined || params.y !== undefined;
    for (const name of ['text', 'id', 'matches', 'idMatches']) {
      if (params[name] === undefined) continue;
      if (!isText(params[name])) fail(`${name} must be text`);
      params[name] = String(params[name]);
      if (!params[name].trim()) delete params[name];
    }
    if (params.matches && (params.text || params.exact !== undefined)) fail('matches stands instead of text and exact');
    if (params.idMatches && params.id) fail('idMatches stands instead of id');
    for (const [name, example] of [['matches', 'Order #\\d+'], ['idMatches', 'row-\\d+']]) {
      if (!params[name]) continue;
      try {
        wholeText(params[name]);
      } catch {
        fail(`${name} must be a regular expression for the whole ${name === 'matches' ? 'text' : 'id'}, such as "${example}"`);
      }
    }
    if (byPoint) {
      const valid = (v) => (Number.isFinite(v) && v >= 0 && v <= MAX_COORDINATE) || (typeof v === 'string' && /^\d{1,3}(\.\d+)?%$/.test(v) && parseFloat(v) <= 100);
      if (!valid(params.x) || !valid(params.y)) fail(`${action} needs both x and y, as numbers from 0 up or as parts of the screen, such as 50%`);
      if (params.optional !== undefined) fail('optional needs text or id, because a position is always there');
      if (TARGET.some((name) => params[name] !== undefined)) {
        fail(`${action} takes either x and y, or text and id, not both`);
      }
    } else if (!isNamed(params)) {
      fail(`${action} needs text or id${FIELDS[action].includes('x') ? ', or x and y' : ''}`);
    }
  } else if (action === 'wait') {
    if (params.ms === undefined) fail('wait needs milliseconds');
  } else if (action === 'rotate') {
    if (!ORIENTATIONS.includes(params.orientation)) fail(`rotate needs ${ORIENTATIONS.join(' or ')}`);
  } else if (action === 'fold') {
    if (!Object.hasOwn(FOLDS, params.state)) fail(`fold needs ${Object.keys(FOLDS).join(', ')}`);
  } else if (action === 'network') {
    if (!NETWORK.includes(params.state)) fail(`network needs ${NETWORK.join(', ')}`);
  } else if (action === 'allow') {
    if (!PERMISSIONS.includes(params.permission)) fail(`allow needs ${PERMISSIONS.join(', ')}. For a place use the location step, and for a camera or a microphone the camera or microphone step`);
  } else if (action === 'appearance') {
    if (!MODES.includes(params.mode)) fail(`appearance needs ${MODES.join(' or ')}`);
  } else if (action === 'prefers') {
    if (!PREFERENCES.includes(params.what)) fail(`prefers needs ${PREFERENCES.join(', ')}. Dark mode has the appearance step`);
  } else if (action === 'forget') {
    if (!FORGETS.includes(params.what)) fail(`forget needs ${FORGETS.join(' or ')}`);
  } else if (action === 'cpu') {
    if (!CPU_SPEEDS.includes(params.speed)) fail(`cpu needs ${CPU_SPEEDS.join(', ')}`);
  } else if (action === 'vision') {
    if (!VISIONS.includes(params.sees)) fail(`vision needs ${VISIONS.join(', ')}`);
  } else if (action === 'biometrics') {
    if (!BIOMETRICS.includes(params.state)) fail(`biometrics needs ${BIOMETRICS.join(', ')}`);
  } else if (action === 'textSize') {
    if (!TEXT_SIZES.includes(params.size)) fail(`textSize needs ${TEXT_SIZES.join(', ')}`);
  } else if (action === 'language') {
    params.language = languageCode(params.language) ?? fail('language needs a code such as id-ID, ar or zh-Hant-TW');
  } else if (action === 'clock') {
    if ((params.at === undefined) === (params.forward === undefined)) fail('clock needs a time such as 2026-12-31T23:59, now, or forward: 10m');
    if (params.at !== undefined && params.at !== 'now' && !isTime(params.at)) fail('clock needs a time such as 2026-12-31 or 2026-12-31T23:59:30, or now');
    if (params.forward !== undefined && !millisecondsOf(params.forward)) fail('forward must be a time such as 30s, 10m, 2h or 7d');
  } else if (action === 'timezone') {
    params.zone = zoneName(params.zone) ?? fail('timezone needs the name of a zone, such as Asia/Jakarta or UTC');
  } else if (action === 'dialog') {
    if (!ANSWERS.includes(params.answer)) fail(`dialog needs ${ANSWERS.join(' or ')}`);
  } else if (action === 'location' && params.route !== undefined) {
    if (params.latitude !== undefined || params.longitude !== undefined) fail('location takes either latitude and longitude, or a route');
    const route = Array.isArray(params.route) ? params.route.map(placeOf) : [];
    if (route.length < 2 || route.includes(undefined)) fail('route needs a list of two or more places, each as "-6.2, 106.8": first the latitude, from -90 to 90, then the longitude, from -180 to 180');
    params.speed ??= USUAL_SPEED;
    const speed = speedOf(params.speed) ?? fail('speed needs a number and its unit, such as 50 km/h, 1.5 m/s or 30 mph');
    const time = (lengthOf(route) / speed) * 1000;
    if (time > MAX_TIMEOUT) fail(`this route takes ${Math.ceil(time / 60_000)} minutes at ${params.speed}, and a step can take ${MAX_TIMEOUT / 60_000}. Raise the speed or shorten the route`);
    params.route = route;
  } else if (action === 'location') {
    if (params.speed !== undefined) fail('speed goes with a route');
    const within = (v, limit) => Number.isFinite(v) && Math.abs(v) <= limit;
    if (!within(params.latitude, 90)) fail('location needs latitude and longitude, and latitude is a number from -90 to 90');
    if (!within(params.longitude, 180)) fail('location needs latitude and longitude, and longitude is a number from -180 to 180');
  } else if (action === 'type' && params.codeFrom !== undefined) {
    if (params.text !== undefined || params.secret !== undefined) fail('type takes one of text, secret and codeFrom');
    if (!/^([a-z]\w{0,63}|\$\{\w+\})$/i.test(params.codeFrom)) fail('codeFrom must be the name of a secret that holds the key of the authenticator app, such as two_step_key, or a remembered one, such as ${key}');
  } else if (['type', 'clipboard'].includes(action) && params.secret !== undefined) {
    if (params.text !== undefined) fail(`${action} takes either text or secret, not both`);
    if (params.as !== undefined) fail('as is for a text. A later step can name the same secret');
  } else if (action === 'assertFast') {
    const { jumps } = params;
    if (jumps !== undefined && !(Number.isFinite(jumps) && jumps >= 0)) fail('jumps must be a number from 0 up, such as 0.1');
  } else if (action === 'assertKeeps') {
    if (params.after !== undefined && !KEPT_AFTER.includes(params.after)) fail(`assertKeeps takes ${KEPT_AFTER.join(' or ')}, or nothing for all that the phone can do`);
  } else if (action === 'assertNoLeak') {
    const { steps, times = ROUNDS.usual } = params;
    if (!Array.isArray(steps) || !steps.length) fail('assertNoLeak needs steps that end where they began, such as [{ tap: Open }, { tap: Close }]');
    if (!(Number.isInteger(times) && times >= ROUNDS.least && times <= ROUNDS.most)) fail(`times must be a number from ${ROUNDS.least} to ${ROUNDS.most}`);
    params.times = times;
    params.steps = steps.map((step, i) => {
      if (isRun(step)) fail('assertNoLeak cannot repeat run. Write its steps in the list');
      const inner = normalizeStep(step, i);
      if (!REPEATABLE.includes(inner.action)) fail(`assertNoLeak cannot repeat ${inner.action}. It takes ${REPEATABLE.join(', ')}`);
      return inner;
    });
  } else if (action === 'assertFilters') {
    if (!Array.isArray(params.steps) || !params.steps.length) fail('assertFilters needs the steps that choose a filter, such as assertFilters: { steps: [{ tap: Green }], shows: Green }');
    params.shows = [params.shows ?? []].flat();
    if (!params.shows.length || !params.shows.every((text) => isText(text) && String(text).trim())) fail('assertFilters needs shows, a text that each entry has to hold then, or a list of them, such as assertFilters: { steps: [{ tap: Green }], shows: Green }');
    params.shows = params.shows.map(String);
    params.steps = params.steps.map((step, i) => {
      if (isRun(step)) fail('assertFilters cannot take run. Write its steps in the list');
      const inner = normalizeStep(step, i);
      if (![...REPEATABLE, 'type'].includes(inner.action)) fail(`assertFilters cannot take ${inner.action}. It takes ${[...REPEATABLE, 'type'].join(', ')}`);
      return inner;
    });
  } else if (action === 'assertShortcuts') {
    if (params.keys !== undefined) {
      params.keys = [params.keys].flat().map(String);
      if (!params.keys.length || params.keys.some((key) => [...key].length !== 1 || !key.trim())) fail("assertShortcuts takes the keys that the page uses on purpose, each a single letter, number or sign, such as { keys: [j, k, '/'] }");
    }
  } else if (action === 'assertUnsaved') {
    for (const [name, what] of [['steps', 'the steps that leave the form, such as [{ tap: Home }]'], ['again', 'the steps that lead to the form again, such as [{ tap: New note }]']]) {
      if (params[name] === undefined) continue;
      if (!Array.isArray(params[name]) || !params[name].length) fail(`${name} must be ${what}`);
      params[name] = params[name].map((step, i) => {
        if (isRun(step)) fail('assertUnsaved cannot take run. Write its steps in the list');
        const inner = normalizeStep(step, i);
        if (!REPEATABLE.includes(inner.action)) fail(`assertUnsaved cannot take ${inner.action}. It takes ${REPEATABLE.join(', ')}`);
        return inner;
      });
    }
    if (params.again && !params.steps) fail('again needs steps that leave the form first, such as steps: [{ tap: Close }]');
  } else if (['assertOtherTab', 'assertFresh', 'assertNewVersion'].includes(action)) {
    if (!Array.isArray(params.steps) || !params.steps.length) fail(action === 'assertOtherTab' ? 'assertOtherTab needs the steps that change something, such as [{ tap: Sign out }]' : action === 'assertFresh' ? 'assertFresh needs the steps that change something and come back, such as [{ tap: Order 7 }, { tap: Delete }, { tap: Orders }]' : 'assertNewVersion needs the steps that lead to another part of the app, such as [{ tap: Reports }]');
    params.steps = params.steps.map((step, i) => {
      if (isRun(step)) fail(`${action} cannot take run. Write its steps in the list`);
      const inner = normalizeStep(step, i);
      if (!REPLACING.includes(inner.action)) fail(`${action} cannot take ${inner.action}. It takes ${REPLACING.join(', ')}`);
      return inner;
    });
  } else if (action === 'assertForbids') {
    if (!Array.isArray(params.steps) || !params.steps.length) fail('assertForbids needs the steps that only this person may do, such as [{ tap: Delete }]');
    params.steps = params.steps.map((step, i) => {
      if (isRun(step)) fail('assertForbids cannot take run. Write its steps in the list');
      const inner = normalizeStep(step, i);
      if (!REPLACING.includes(inner.action)) fail(`assertForbids cannot take ${inner.action}. It takes ${REPLACING.join(', ')}`);
      return inner;
    });
    if (params.from !== undefined) {
      params.from = [params.from].flat();
      if (!params.from.length || !params.from.every(isText)) fail('from must be the name of a person of this flow, such as Ben, or a list of them');
    }
    if (params.to !== undefined && !(isText(params.to) && String(params.to).trim())) fail('to must be a part of the address of your server, such as to: api.example.com');
  } else if (action === 'assertAdBlocker') {
    if (params.steps !== undefined && (!Array.isArray(params.steps) || !params.steps.length)) fail('assertAdBlocker takes steps to do with an ad blocker, such as [{ tap: Sign up }], or nothing');
    if (params.block !== undefined) {
      params.block = [params.block].flat();
      if (!params.block.length || !params.block.every((one) => typeof one === 'string' && one.trim())) fail('block must be a part of an address that is stopped as well, or a list of them, such as block: stats.example.com');
    }
    params.steps = params.steps?.map((step, i) => {
      if (isRun(step)) fail('assertAdBlocker cannot take run. Write its steps in the list');
      const inner = normalizeStep(step, i);
      if (!REPLACING.includes(inner.action)) fail(`assertAdBlocker cannot take ${inner.action}. It takes ${REPLACING.join(', ')}`);
      return inner;
    });
    if (!params.steps) delete params.steps;
  } else if (action === 'assertWorksWithoutStorage') {
    if (params.steps !== undefined && (!Array.isArray(params.steps) || !params.steps.length)) fail('assertWorksWithoutStorage takes steps to do without storage, such as [{ tap: Add to cart }], or nothing');
    params.steps = params.steps?.map((step, i) => {
      if (isRun(step)) fail('assertWorksWithoutStorage cannot take run. Write its steps in the list');
      const inner = normalizeStep(step, i);
      if (!REPLACING.includes(inner.action)) fail(`assertWorksWithoutStorage cannot take ${inner.action}. It takes ${REPLACING.join(', ')}`);
      return inner;
    });
    if (!params.steps) delete params.steps;
  } else if (action === 'assertOldBrowser') {
    if (params.browser !== undefined) params.browser = [params.browser].flat();
    const wrong = params.browser?.find((name) => !oldBrowser(name));
    if (wrong !== undefined || params.browser?.length === 0) fail(`assertOldBrowser does not know ${wrong === undefined ? 'an empty list' : JSON.stringify(wrong)}. It takes names such as iOS 16, Safari 16.3, Chrome 109 and Firefox 115, from iOS and Safari 14, Chrome 80 and Firefox 78 on`);
    if (params.steps !== undefined && (!Array.isArray(params.steps) || !params.steps.length)) fail('assertOldBrowser takes steps to do in the older browser, such as [{ tap: Add to cart }], or nothing');
    params.steps = params.steps?.map((step, i) => {
      if (isRun(step)) fail('assertOldBrowser cannot take run. Write its steps in the list');
      const inner = normalizeStep(step, i);
      if (!REPLACING.includes(inner.action)) fail(`assertOldBrowser cannot take ${inner.action}. It takes ${REPLACING.join(', ')}`);
      return inner;
    });
    if (!params.steps) delete params.steps;
  } else if (action === 'assertBrowserTranslates') {
    if (!Array.isArray(params.steps) || !params.steps.length) fail('assertBrowserTranslates needs the steps that change something on the page, such as [{ tap: Add to cart }]');
    params.steps = params.steps.map((step, i) => {
      if (isRun(step)) fail('assertBrowserTranslates cannot take run. Write its steps in the list');
      const inner = normalizeStep(step, i);
      if (!REPLACING.includes(inner.action)) fail(`assertBrowserTranslates cannot take ${inner.action}. It takes ${REPLACING.join(', ')}`);
      return inner;
    });
  } else if (action === 'assertShareable') {
    if (!Array.isArray(params.steps) || !params.steps.length) fail('assertShareable needs the steps that choose something, such as [{ tap: Green }]');
    params.steps = params.steps.map((step, i) => {
      if (isRun(step)) fail('assertShareable cannot take run. Write its steps in the list');
      const inner = normalizeStep(step, i);
      if (!REPLACING.includes(inner.action)) fail(`assertShareable cannot take ${inner.action}. It takes ${REPLACING.join(', ')}`);
      if (inner.secret || inner.codeFrom) fail('assertShareable cannot type a secret, as what is chosen stands in the address then');
      return inner;
    });
  } else if (action === 'assertBack') {
    if (!Array.isArray(params.steps) || !params.steps.length) fail('assertBack needs the steps that lead away, such as [{ tap: Shoes }]');
    params.steps = params.steps.map((step, i) => {
      if (isRun(step)) fail('assertBack cannot take run. Write its steps in the list');
      const inner = normalizeStep(step, i);
      if (!REPEATABLE.includes(inner.action) || inner.action === 'back') fail(`assertBack cannot take ${inner.action}. It goes back by itself, after ${REPEATABLE.filter((name) => name !== 'back').join(', ')}`);
      return inner;
    });
    if (params.steps.every(({ action }) => ['scrollTo', 'swipe', 'wait', 'waitFor'].includes(action))) fail('assertBack needs a step that leads away, such as { tap: Shoes }');
  } else if (action === 'assertPrivate') {
    if (!isText(params.text) || !String(params.text).trim()) fail('assertPrivate needs a text of the page that only this person may see, such as assertPrivate: Order 1042');
    if (params.from !== undefined) {
      params.from = [params.from].flat();
      if (!params.from.length || !params.from.every(isText)) fail('from must be the name of a person of this flow, such as Ben, or a list of them');
    }
  } else if (action === 'assertHidesAccounts') {
    if (typeof params.account !== 'string' || params.account.trim().length < 3) fail('assertHidesAccounts needs account, the mail address or name of a test account, such as { account: ada@example.com, into: Email, steps: [{ tap: Reset password }] }');
    if (typeof params.into !== 'string' || !params.into) fail('assertHidesAccounts needs into, the field for the mail address or the name, such as Email');
    if (!Array.isArray(params.steps) || !params.steps.length) fail('assertHidesAccounts needs the steps that send the form once the name is in it, such as [{ type: { into: Password, text: wrong } }, { tap: Sign in }]');
    if (params.first !== undefined && !Array.isArray(params.first)) fail('first takes the steps that open the form, such as [{ tap: Log in }]');
    const allowed = [...REPEATABLE, 'type'];
    for (const list of ['first', 'steps']) {
      params[list] = params[list]?.map((step, i) => {
        if (isRun(step)) fail('assertHidesAccounts cannot take run. Write its steps in the list');
        const inner = normalizeStep(step, i);
        if (!allowed.includes(inner.action)) fail(`assertHidesAccounts cannot take ${inner.action}. It takes ${allowed.join(', ')}`);
        return inner;
      });
    }
    if (!params.first) delete params.first;
  } else if (action === 'assertSignsIn') {
    if (!Array.isArray(params.steps) || !params.steps.length) fail('assertSignsIn needs the steps that sign in, such as [{ type: { into: Email, text: ada@example.com } }, { type: { into: Password, secret: test_password } }, { tap: Sign in }]');
    const allowed = [...REPEATABLE, 'type'];
    params.steps = params.steps.map((step, i) => {
      if (isRun(step)) fail('assertSignsIn cannot take run. Write its steps in the list');
      const inner = normalizeStep(step, i);
      if (!allowed.includes(inner.action)) fail(`assertSignsIn cannot take ${inner.action}. It takes ${allowed.join(', ')}`);
      return inner;
    });
  } else if (action === 'assertSignsOut') {
    if (!Array.isArray(params.steps) || !params.steps.length) fail('assertSignsOut needs the steps that sign out, such as [{ tap: Sign out }]');
    params.steps = params.steps.map((step, i) => {
      if (isRun(step)) fail('assertSignsOut cannot take run. Write its steps in the list');
      const inner = normalizeStep(step, i);
      if (!REPEATABLE.includes(inner.action)) fail(`assertSignsOut cannot take ${inner.action}. It takes ${REPEATABLE.join(', ')}`);
      return inner;
    });
  } else if (action === 'assertCopes') {
    if (params.with !== undefined) {
      params.with = [params.with].flat();
      if (!params.with.length || !params.with.every((kind) => DATA_KINDS.includes(kind))) fail(`with must be ${DATA_KINDS.join(', ')}, or a list of them`);
    }
  } else if (action === 'assertHandlesErrors') {
    const { answer } = params;
    if (answer !== undefined && answer !== NO_ANSWER && !(Number.isInteger(answer) && answer >= 400 && answer <= 599)) fail('answer must be a number from 400 to 599, such as 401, or none for a connection that is gone');
    if (params.tap !== undefined) {
      if (!isText(params.tap) && !isObject(params.tap)) fail('tap must be the button that sends something, such as assertHandlesErrors: { tap: Send }');
      const { action: _, ...button } = normalizeStep({ tap: params.tap }, index);
      params.tap = button;
    }
  } else if (action === 'assertEscapes') {
    if (!isText(params.into) && !isObject(params.into)) fail('assertEscapes needs the field to type into, such as assertEscapes: { into: Comment, steps: [{ tap: Send }] }');
    const { action: _, ...field } = normalizeStep({ tap: params.into }, index);
    params.into = field;
    if (!Array.isArray((params.steps ??= []))) fail('steps must be a list, such as [{ tap: Send }]');
    params.steps = params.steps.map((step, i) => {
      if (isRun(step)) fail('assertEscapes cannot take run. Write its steps in the list');
      const inner = normalizeStep(step, i);
      if (!REPEATABLE.includes(inner.action)) fail(`assertEscapes cannot take ${inner.action}. Fill in the other fields before it. It takes ${REPEATABLE.join(', ')}`);
      return inner;
    });
  } else if (action === 'assertRoom') {
    const { longer = LONGER.usual } = params;
    if (!(Number.isInteger(longer) && longer >= 0 && longer <= LONGER.most)) fail(`longer must be a number of percent from 0 to ${LONGER.most}, such as 50`);
    params.longer = longer;
  } else if (action === 'assertLatestWins') {
    const example = 'such as [{ type: { text: tea, into: Search } }, { type: { text: coffee, into: Search } }]';
    if (!Array.isArray(params.steps) || params.steps.length < 2) fail(`assertLatestWins needs two steps, where the second replaces what the first asks for, ${example}`);
    params.steps = params.steps.map((step, i) => {
      if (isRun(step)) fail('assertLatestWins cannot take run. Write its steps in the list');
      const inner = normalizeStep(step, i);
      if (!REPLACING.includes(inner.action)) fail(`assertLatestWins cannot take ${inner.action}. It takes ${REPLACING.join(', ')}`);
      if (inner.secret || inner.codeFrom) fail('assertLatestWins cannot type a secret');
      return inner;
    });
  } else if (action === 'assertTranslated' || action === 'assertKeepsLanguage') {
    if (!Array.isArray(params.steps) || !params.steps.length) fail(`${action} needs the steps that switch the language, such as [{ tap: Deutsch }]`);
    params.steps = params.steps.map((step, i) => {
      if (isRun(step)) fail(`${action} cannot take run. Write its steps in the list`);
      const inner = normalizeStep(step, i);
      if (!SWITCHING.includes(inner.action)) fail(`${action} cannot take ${inner.action}. It takes ${SWITCHING.join(', ')}`);
      if (inner.secret) fail(`${action} cannot sign in. Put the open step with its secret before it`);
      return inner;
    });
  } else if (action === 'assertLight') {
    if (params.max !== undefined) params.max = bytesOf(params.max) ?? fail('max must be a size such as 500KB or 2MB');
  } else if (action === 'assertReacts') {
    // Browsers keep no time of what was quicker.
    if (params.within < 104) fail('within must be 104ms or more, because browsers do not keep shorter times');
  } else if (action === 'assertTapSize') {
    const { min } = params;
    if (min !== undefined && !(Number.isFinite(min) && min >= 1 && min <= MAX_TAP_SIZE)) fail(`min must be a number of pixels from 1 to ${MAX_TAP_SIZE}, such as 44`);
  } else if (main && !(['assertPages', 'assertLetsGo'].includes(action) && wholeScreen) && !['assertReconnects', 'assertStaysPut'].includes(action) && action !== 'assertWrongClock' && action !== 'background') {
    const v = params[main];
    if (v === undefined || v === '') {
      if (!['screenshot', 'logs', 'assertMailed', 'openMail', 'assertCountdown', 'assertQr'].includes(action)) fail(`${action} needs ${main}`);
    } else if (!isText(v)) fail(`${main} must be text`);
    else params[main] = String(v);
  }
  if (params.secret !== undefined && (typeof params.secret !== 'string' || !/^[a-z]\w{0,63}$/i.test(params.secret))) {
    fail('secret must be a name made of letters, digits and _, such as login_password');
  }
  if (action === 'open' && (params.user !== undefined || params.secret !== undefined)) {
    if (!isText(params.user) || !params.secret) fail('open needs both user and secret, for a page that the browser asks a password for');
    params.user = String(params.user);
  }
  // Every address holds a slash, so that alone would check nothing.
  if (action === 'assertAddress' && !/[\p{L}\p{N}]/u.test(params.address)) fail('assertAddress needs a part of the address, such as /thanks');
  if (['mock', 'socket', 'assertSent'].includes(action)) {
    if (!isText(params.address) || !/[\p{L}\p{N}]/u.test(params.address)) fail(`${action} needs a part of the address ${action === 'assertSent' ? 'that the page sent something to' : 'to answer for'}, such as ${action === 'socket' ? '/live' : '/api/cart'}`);
    params.address = String(params.address);
    if (params.method !== undefined && !/^[a-z]+$/i.test(params.method)) fail('method must be one such as GET or POST');
    if (params.method) params.method = params.method.toUpperCase();
  }
  if (action === 'assertSent' && params.count !== undefined && !(Number.isInteger(params.count) && params.count >= 0)) fail('count must be a whole number, such as 1, or 0 for nothing');
  if (action === 'assertSent' && params.contains !== undefined) {
    const { contains } = params;
    if (isText(contains) ? !String(contains).trim() : !isObject(contains) && !Array.isArray(contains)) fail('contains must be a text that was sent, or fields with their values, such as {quantity: 2}');
    if (!isText(contains) && !Object.keys(contains).length) fail('contains is empty; leave it out to check only that something was sent');
    if (isText(contains)) params.contains = String(contains);
  }
  if (['cookie', 'localStorage'].includes(action)) {
    params.name = String(params.name);
    if ((params.value === undefined) === (params.secret === undefined)) fail(`${action} needs either value or secret`);
    // Pages keep objects there as JSON.
    if (action === 'localStorage' && typeof params.value === 'object' && params.value !== null) params.value = JSON.stringify(params.value);
    if (params.value !== undefined && !isText(params.value)) fail('value must be text');
    if (params.value !== undefined) params.value = String(params.value);
    if (action === 'cookie' && (/[=;\s]/.test(params.name) || /[;\r\n]/.test(params.value ?? ''))) fail('a cookie cannot hold a ; or a line break, and its name no = or space');
    if (params.address !== undefined && !isText(params.address)) fail('address must be the site that gets it, such as https://example.com');
  }
  if (['saveSession', 'useSession'].includes(action)) {
    params.name = String(params.name);
    // It names a file.
    if (!/^[a-z\d][\w-]{0,63}$/i.test(params.name)) fail(`${action} needs a name made of letters, digits, _ and -, such as ada`);
  }
  if (action === 'socket') {
    const { on, send, closed, off } = params;
    if (closed !== undefined && typeof closed !== 'boolean') fail('closed must be true or false');
    if ((closed || off) && [on, send, closed && off].some(Boolean)) fail(`${closed ? 'closed' : 'off'} in socket stands alone; put on and send into a step of their own`);
    if (on !== undefined && send === undefined) fail('on in socket needs the answer: send');
    if (on !== undefined && (isText(on) ? !String(on).trim() : !isObject(on) || !Object.keys(on).length)) fail('on must be a text that the page sends, or fields with their values, such as {type: join}');
    if (isText(on)) params.on = String(on);
    if (send !== undefined) {
      const messages = [send].flat();
      if (!messages.length || !messages.every((message) => isText(message) || isObject(message))) fail('send must be a message, as a text or fields that the page gets as JSON, or a list of messages');
      params.send = messages.map((message) => (isObject(message) ? message : String(message)));
    }
  }
  if (action === 'person') {
    if (!isText(params.name) || !String(params.name).trim() || String(params.name).length > MAX_NAME) fail(`person needs a name of up to ${MAX_NAME} letters, such as Ben`);
    params.name = String(params.name).trim();
    if (params.device !== undefined && (typeof params.device !== 'string' || !params.device.trim())) fail('device must be the name of a device, such as Pixel 9');
  }
  if (action === 'request') {
    const { method, headers, status, read, as } = params;
    if (method !== undefined && !/^[a-z]+$/i.test(method)) fail('method must be one such as POST or DELETE');
    if (method) params.method = method.toUpperCase();
    if (params.body !== undefined && /^(GET|HEAD)$/.test(params.method)) fail(`a ${params.method} request has no body`);
    if (headers !== undefined && !(isObject(headers) && Object.values(headers).every(isText))) fail('headers must be names with their value, such as { X-Tenant: demo }');
    if (status !== undefined && !(Number.isInteger(status) && status >= 200 && status <= 599)) fail('status must be a number from 200 to 599');
    const { contains } = params;
    if (contains !== undefined && (isText(contains) ? !String(contains).trim() : !isObject(contains) && !Array.isArray(contains))) fail('contains must be a text of the answer, or fields with their values, such as {state: paid}');
    if (isText(contains)) params.contains = String(contains);
    if (read !== undefined && (!isText(read) || !/^[^.]+(\.[^.]+)*$/.test(read))) fail('read must be the place of a value in the answer, such as id or items.0.id');
    if (read !== undefined) params.read = String(read);
    if (read !== undefined && as === undefined) fail('read in request needs as, the name under which later steps use the value');
    if (as !== undefined && !(typeof as === 'string' && /^[a-z]\w{0,63}$/i.test(as))) fail('as must be a name made of letters, digits and _, such as order');
  }
  if (action === 'mock') {
    if (params.status !== undefined && !(Number.isInteger(params.status) && params.status >= 200 && params.status <= 599)) fail('status must be a number from 200 to 599');
    if (params.delay > MAX_DELAY) fail('delay in mock must be one minute at most');
    if (params.file !== undefined && (typeof params.file !== 'string' || !params.file.trim())) fail('file in mock must be the path of the saved answer');
    if (params.file !== undefined && params.body !== undefined) fail('mock takes either body or file');
    if (params.times !== undefined && !(Number.isInteger(params.times) && params.times >= 1)) fail('times in mock must be a whole number from 1 up');
    if (!params.off && [params.status, params.body, params.file, params.delay].every((v) => v === undefined)) fail('mock needs the answer: status, body or file, or a delay for the answer of the server, or off: true for the real server');
  }
  const fewest = action === 'check' ? 1 : 2;
  if (params.pages !== undefined && !(Number.isInteger(params.pages) && params.pages >= fewest && params.pages <= MOST_PAGES)) fail(`pages must be a whole number from ${fewest} to ${MOST_PAGES}`);
  if (params.without !== undefined) {
    const names = action === 'check' ? CHECK_NAMES : SUGGESTED;
    params.without = [params.without].flat();
    const unknown = params.without.find((name) => !names.includes(name));
    if (!params.without.length || unknown !== undefined) fail(`without must be one of the checks, or a list of them${unknown === undefined ? '' : `, not ${JSON.stringify(unknown)}`}. They are ${names.join(', ')}`);
  }
  if (params.except !== undefined && action !== 'compare') {
    params.except = [params.except].flat();
    if (!params.except.length || !params.except.every((text) => typeof text === 'string' && text.trim())) fail(`except must be a part of ${{ assertNoErrors: 'the errors', explore: 'the problems' }[action] ?? 'the lines'} to pass over, or a list of them`);
  }
  if (action === 'launch' && params.fresh && params.restart === false) fail('launch with fresh always restarts the app; leave out restart');
  if (action === 'launch' && params.permissions !== undefined) {
    const { permissions } = params;
    if (!isObject(permissions) || !Object.keys(permissions).length) fail('permissions must be names with their answer, such as { location: allow, contacts: deny }');
    for (const [name, answer] of Object.entries(permissions)) {
      if (!PERMISSION_NAMES.includes(name)) fail(`there is no permission "${name}". Use ${PERMISSION_NAMES.join(', ')}`);
      if (!PERMISSION_ANSWERS.includes(answer)) fail(`${name} in permissions must be ${PERMISSION_ANSWERS.join(', ')}`);
    }
    if (params.restart === false) fail('an app starts again when its permissions change; leave out restart');
  }
  if (action === 'assertQr' && params.text !== undefined) {
    if (!isText(params.text) || !String(params.text).trim()) fail('assertQr takes what the code holds, or a part of it, such as assertQr: https://example.com/tickets/');
    params.text = String(params.text);
  }
  if (action === 'assertCopied' || action === 'assertShared') {
    if (!isText(params.text) || !String(params.text).trim()) fail(`${action} needs a text that was ${action === 'assertCopied' ? 'copied' : 'shared'}, or a part of it`);
    params.text = String(params.text);
  }
  if (action === 'assertNotified' || action === 'openNotification') {
    if (!isText(params.text) || !String(params.text).trim()) fail(`${action} needs a text that the notification shows, or a part of it`);
    params.text = String(params.text);
  }
  if (action === 'mail') {
    params.port = Number(isText(params.port) ? params.port : NaN);
    if (!(Number.isInteger(params.port) && params.port >= 1 && params.port <= 65_535)) fail('mail needs the port to which your app sends, such as 1025');
  }
  if (action === 'assertMailLink' && params.shows !== undefined && !(isText(params.shows) && String(params.shows).trim())) fail('shows must be a text on the page that the link leads to, such as shows: Welcome');
  if (action === 'assertMailed' || action === 'openMail') {
    if (params.text === undefined && params.to === undefined) fail(`${action} needs a text of the mail, or to with an address`);
    for (const name of ['text', 'to']) {
      if (params[name] === undefined) continue;
      if (!isText(params[name]) || !String(params[name]).trim()) fail(`${name} in ${action} must be ${name === 'to' ? 'the address that got the mail' : 'a part of its subject or its words'}`);
      params[name] = String(params[name]);
    }
  }
  if (action === 'sms') {
    if (!isText(params.text) || !String(params.text).trim() || /[\r\n]/.test(params.text)) fail('sms needs the text of the message, on one line');
    params.text = String(params.text);
    params.from = phoneNumber(params.from, fail);
  }
  if (action === 'call') {
    if (!CALLS.includes(params.state)) fail(`call needs ${CALLS.join(', ')}`);
    if (params.state !== 'ring' && params.from !== undefined) fail('from belongs to call: ring');
    if (params.state === 'ring') params.from = phoneNumber(params.from, fail);
  }
  if (action === 'battery') {
    const level = Number(String(params.level ?? '').replace(/%$/, '') || NaN);
    if (!Number.isInteger(level) || level < 0 || level > 100) fail('battery needs a level from 0 to 100, such as 5 or "5%"');
    for (const name of ['saver', 'charging']) if (params[name] !== undefined && typeof params[name] !== 'boolean') fail(`${name} must be true or false`);
    if (params.saver && params.charging) fail('Android ends its battery saver while the phone charges; leave out one of saver and charging');
    params.level = level;
  }
  if (action === 'push') {
    if (params.title !== undefined && !isText(params.title)) fail('title must be text');
    if (params.data !== undefined && (!isObject(params.data) || Object.hasOwn(params.data, 'aps'))) fail('data must be fields for the app, such as {order: 7}, without aps');
  }
  if (['open', 'push'].includes(action) && params.app !== undefined) {
    if (typeof params.app !== 'string' || !params.app.trim()) fail('app must be the name of an app, such as com.example.myapp');
  }
  return { action, ...params };
}

export const CALLS = ['ring', 'answer', 'end'];

function phoneNumber(from = '5551234', fail) {
  if (!/^\+?\d{3,15}$/.test(from)) fail('from must be a phone number, such as "+15551234567", in quotes');
  return String(from);
}

/** What YAML or JSON text says, as `{steps, ...}`. */
function readSource(source) {
  let raw = source;
  if (typeof source === 'string') {
    try {
      raw = parse(source, { maxAliasCount: 20 });
    } catch (err) {
      // The parser's message can quote the line, which may hold a typed value.
      const { line, col } = err.linePos?.[0] ?? {};
      throw new UsageError(`the flow is not valid YAML or JSON${line ? ` (line ${line}, column ${col})` : ''}`);
    }
  }
  // One step alone needs no list.
  const single = isObject(raw) && Object.keys(raw).length === 1 && (Object.hasOwn(ACTIONS, Object.keys(raw)[0]) || isRun(raw));
  const flow = Array.isArray(raw) ? { steps: raw } : single ? { steps: [raw] } : raw;
  if (!isObject(flow) || !Array.isArray(flow.steps) || flow.steps.length === 0) {
    throw new UsageError('a flow needs a list of steps, such as: [{"open": "https://example.com"}, {"tap": "Log in"}]');
  }
  // Only `cloud --update-pictures` adds this. In a file it would make every comparison pass.
  const isRequest = flow.updatePictures === true && process.env.OPEN_SIMULATOR_REQUEST_ID;
  if (!isRequest && flow.updatePictures !== undefined) throw new UsageError('updatePictures does not belong into a flow. Pass --update-pictures to the command that runs it');
  checkFields('flow', flow, isRequest ? [...FLOW_FIELDS, 'updatePictures'] : FLOW_FIELDS, 'a flow');
  tagsOf(flow.tags); // refuses what is no tag
  if (flow.film !== undefined && typeof flow.film !== 'boolean') throw new UsageError('film must be true or false');
  return flow;
}

const tooLong = () => new UsageError(`a flow can have at most ${MAX_STEPS} steps`);

const isRun = (step) => isObject(step) && Object.keys(step).length === 1 && Object.hasOwn(step, 'run');

/** The condition of a `run` step as `{visible, notVisible, target}`. A text alone is something to see. */
function conditionOf(when, fail) {
  const condition = isText(when) ? { visible: when } : when;
  if (!isObject(condition) || !Object.keys(condition).length) fail('when needs a text on screen, or visible, notVisible or target');
  checkFields('when', condition, ['visible', 'notVisible', 'target'], 'it');
  if (condition.target !== undefined && !TARGETS.includes(condition.target)) fail(`target must be ${TARGETS.join(', ')}`);
  const result = { ...condition };
  for (const name of ['visible', 'notVisible']) {
    if (condition[name] === undefined) continue;
    const { action: _, ...selector } = normalizeStep({ assertNotVisible: condition[name] });
    result[name] = selector;
  }
  return result;
}

/** The values of a `run` step, as a list with those of each time that it runs. */
function valuesOf(given, fail) {
  const rows = [given].flat();
  if (!rows.length || !rows.every((row) => isObject(row) && Object.keys(row).length)) fail('with needs names and their values, such as { email: ada@example.com }, or a list of them to run the steps for each');
  for (const [name, value] of rows.flatMap(Object.entries)) {
    if (!/^[a-z]\w{0,63}$/i.test(name)) fail(`"${name}" in with must be a name made of letters, digits and _, such as email`);
    if (!isText(value) && typeof value !== 'boolean') fail(`${name} in with must be a text or a number`);
  }
  return rows;
}

/** Steps as they are written, with these values in the place of `${name}`. A value that stands alone stays a number. */
function filled(part, values, field) {
  if (Array.isArray(part)) return part.map((one) => filled(one, values, field));
  if (isRun(part) && isObject(part.run) && part.run.with !== undefined && Array.isArray(part.run.steps)) {
    // The names that an inner step gives itself count there.
    const { steps, ...rest } = part.run;
    const own = new Set([rest.with].flat().filter(isObject).flatMap(Object.keys));
    const outer = Object.fromEntries(Object.entries(values).filter(([name]) => !own.has(name)));
    return { run: { ...filled(rest, values), steps: filled(steps, outer) } };
  }
  if (isObject(part)) return { ...Object.fromEntries(Object.entries(part).map(([name, one]) => [name, filled(one, values, name)])), ...(part[AT] && { [AT]: part[AT] }) };
  if (typeof part !== 'string') return part;
  const alone = /^\$\{(\w+)\}$/.exec(part)?.[1];
  if (alone && Object.hasOwn(values, alone) && typeof values[alone] !== 'string') return values[alone];
  return recall(part, new Map(Object.entries(values).map(([name, value]) => [name, String(value)])), field);
}

/** The steps with those of each `run` step in it, read from its file. Those under a condition or tried again together stay so, as `{run: {steps, when, retry}}`. */
function withFiles(steps, files = []) {
  const all = [];
  steps.forEach((step, i) => {
    if (!isRun(step)) return void all.push(step);
    const fail = (message) => {
      throw new UsageError(`step ${i + 1}: ${message}`);
    };
    const { with: given, ...run } = isObject(step.run) ? step.run : { file: step.run };
    checkFields(`step ${i + 1}`, isObject(step.run) ? step.run : run, ['file', 'steps', 'with', 'when', 'retry'], 'run');
    const { retry } = run;
    if (retry !== undefined && !(Number.isInteger(retry) && retry >= 1 && retry <= MAX_RETRIES)) fail(`retry must be a number from 1 to ${MAX_RETRIES}`);
    for (const values of given === undefined ? [{}] : valuesOf(given, fail)) {
      const when = filled(run.when, values);
      if (when !== undefined) conditionOf(when, fail);
      const inner = stepsOf(run, values, files, fail, step[AT]);
      if (when === undefined && retry === undefined) all.push(...inner);
      else all.push({ run: { steps: inner, ...(when !== undefined && { when }), ...(retry && { retry }) } });
      if (all.length > MAX_STEPS) throw tooLong();
    }
  });
  return all;
}

/** The steps of one `run` step, with its values in them. */
function stepsOf({ file, steps }, values, files, fail, at) {
  if (steps !== undefined) {
    if (file !== undefined || !Array.isArray(steps) || !steps.length) fail('run takes either a file or a list of steps');
    return withFiles(filled(steps, values), files);
  }
  if (typeof file !== 'string' || !/\.(ya?ml|json)$/i.test(file)) fail('run needs a file with steps, such as login.yaml');
  const path = resolve(file);
  if (files.includes(path)) fail(`${file} runs itself`);
  if (!existsSync(path)) fail(`run needs a file that is not there: ${file} (looked in ${process.cwd()})`);
  try {
    const inner = withFiles(filled(readSource(at ? linesOf(file) : fromOthers(readFileSync(path, 'utf8'), dirname(path))).steps, values), [...files, path]);
    if (at) return cameFrom(inner, at);
    flat(inner); // a mistake is easier to find by its number in this file
    return inner;
  } catch (err) {
    throw err instanceof UsageError ? new UsageError(`${file}: ${err.message}`, { cause: err }) : err;
  }
}

/** Every step in its full form, in one list. `when` holds the conditions around a step, and `retry` the groups that are tried again, the outermost first. */
function flat(steps, when = [], retry = []) {
  const all = steps.flatMap((step, i) => {
    if (!isRun(step)) return { ...normalizeStep(step, i), ...(when.length && { when }), ...(retry.length && { retry }) };
    const condition =
      step.run.when !== undefined &&
      conditionOf(step.run.when, (message) => {
        throw new UsageError(`step ${i + 1}: ${message}`);
      });
    const inner = condition ? [...when, condition] : when;
    return flat(step.run.steps, inner, step.run.retry ? [...retry, { times: step.run.retry, when: inner }] : retry);
  });
  if (all.length > MAX_STEPS) throw tooLong();
  return all;
}

/** A flow file with the place of each step in it. */
function linesOf(file) {
  const text = readFileSync(file, 'utf8');
  const ours = fromOthers(text, dirname(file));
  return withLines(ours, file, ours === text);
}

/**
 * Where each step of a flow file is written, as `{file, line, from}`, in the order of `parseFlow`.
 * `from` is the `run` step that took the file. A file of another tool has no lines.
 */
export function placesOf(file) {
  const all = (steps) => steps.flatMap((step) => (step.run?.steps && !step[AT] ? all(step.run.steps) : [step[AT]]));
  return all(withFiles(readSource(linesOf(file)).steps));
}

/** The same flow without the files of `run` steps, as text that a machine without those files can read. */
export function inOneFile(source) {
  const flow = readSource(source);
  const steps = withFiles(flow.steps);
  return steps.length === flow.steps.length && steps.every((step, i) => step === flow.steps[i]) ? source : JSON.stringify({ ...flow, steps });
}

/** The same flow with the wish that the machine that runs it saves its pictures. */
export const askingForPictures = (source) => JSON.stringify({ ...readSource(source), updatePictures: true });

/** How many tests `each` may make of one flow. */
export const MAX_ROWS = 200;

/**
 * The flow once for each entry of its `each`, as `{source, row, place}` with the values in their places. `row` tells them apart, such as
 * `ada-example-com`, and is empty for a flow without `each`. It has no number where it can, so that one more line in a table
 * does not rename the tests below it, which earlier results know by their names. `place` is for messages, such as `row 2, ada`.
 */
export function oneForEach(source) {
  const { each, steps, ...rest } = readSource(source);
  if (each === undefined) return [{ source, row: '' }];
  const fail = (message) => {
    throw new UsageError(message.replace(/\bwith\b/, 'each'));
  };
  const rows = valuesOf(typeof each === 'string' ? readRows(each) : each, fail);
  if (rows.length > MAX_ROWS) fail(`each can have at most ${MAX_ROWS} entries, and this has ${rows.length}`);
  const taken = new Set();
  return rows.map((values, i) => {
    const about = filled(rest, values);
    // The name stands in every report, where typed text does not.
    const [[column, value]] = Object.entries(values);
    const first = /pass|secret|token|pin$|code/i.test(column) ? '' : String(value).trim();
    const number = String(i + 1).padStart(String(rows.length).length, '0');
    const word = first.replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 30).replace(/^-|-$/g, '') || number;
    let row = word;
    // Some disks do not tell capital letters apart.
    for (let n = 2; taken.has(row.toLowerCase()); n++) row = `${word}-${n}`;
    taken.add(row.toLowerCase());
    // Two tests with one name cannot be told apart in a list.
    if (about.name !== undefined && about.name === rest.name) about.name = `${about.name} (${first && row === word ? first.slice(0, 40) : row})`;
    return { source: JSON.stringify({ ...about, steps: [{ run: { with: values, steps } }] }), row, place: `row ${i + 1}${first && `, ${first.slice(0, 40)}`}` };
  });
}

/** Parse a flow from YAML/JSON text, a list of steps, or `{target, device, steps}`. `device` can be a list. */
export function parseFlow(source) {
  const flow = readSource(source);
  if (Array.isArray(flow.device) && (!flow.device.length || flow.device.some((name) => typeof name !== 'string' || !name.trim()))) {
    throw new UsageError('device must be a name or a list of names');
  }
  if (flow.each !== undefined) throw new UsageError('each makes several tests of a flow, so it works only in a flow file that a command gets');
  return { ...flow, steps: flat(withFiles(flow.steps)) };
}

/** A browser starts with an empty page, where checks wait in vain and a screenshot passes without showing anything. */
export function checkOpens(target, steps) {
  const opens = ({ action, when = [] }) => ['open', 'launch'].includes(action) && when.every((condition) => !condition.target || condition.target === target);
  if (target === 'browser' && !steps.some(opens) && steps.some((step) => step.action !== 'wait')) {
    throw new UsageError('no step opens a page, and a browser starts with an empty one. Put one first, such as open: http://localhost:3000');
  }
}

/** Check that the target, its options and the steps fit together, before anything boots. */
export function checkRequest({ target, device, engine, api, runner, allowPaid, steps = [] }) {
  if (!TARGETS.includes(target)) throw new UsageError(`unknown target "${target}". Use ${TARGETS.join(', ')}`);
  if (device != null && typeof device !== 'string') throw new UsageError('device must be text');
  if (engine != null) {
    if (!ENGINES.includes(engine)) throw new UsageError(`unknown engine "${engine}". Use ${ENGINES.join(', ')}`);
    if (target !== 'browser') throw new UsageError(`engine works with the browser target only, not ${target}`);
  }
  if (api != null) {
    if (target !== 'android') throw new UsageError(`api works with the android target only, not ${target}`);
    if (!/^\d{2}(\.\d)?$/.test(String(api))) throw new UsageError('api must be a number, such as 35');
  }
  if (target === 'android' && device != null) {
    try {
      androidSystem(androidProfile(device), api);
    } catch (err) {
      throw new UsageError(err.message);
    }
  }
  if (runner != null && runner !== OWN_RUNNER && !allowPaid && !FREE_RUNNERS[target].includes(runner)) {
    throw new UsageError(
      `"${runner}" is not a free standard GitHub machine for ${target}. Use ${FREE_RUNNERS[target].join(', ')}, or ${OWN_RUNNER} for your own computer in a private repository`,
    );
  }
  const keys = { android: ANDROID_KEYS, ios: IOS_KEYS }[target];
  const check = (step, i) => {
    if (step.when?.some((condition) => condition.target && condition.target !== target)) return; // it does not run here
    for (const inner of [...(step.steps ?? []), ...(step.meanwhile ?? [])]) check(inner, i);
    if (step.action === 'install' && target === 'browser') {
      throw new UsageError(`step ${i + 1}: install works on ios and android only; use open for a browser`);
    }
    for (const [missing, where] of MISSING[target]) {
      const fields = missing[step.action];
      const field = fields?.find((name) => step[name] !== undefined);
      if (field || fields?.length === 0) throw new UsageError(`step ${i + 1}: ${field ? `${field} in ${step.action}` : step.action} works on ${where} only`);
    }
    const refused = target !== 'browser' && step.permissions && missingOn(target, step.permissions).filter((name) => step.permissions[name] !== 'allow');
    if (refused?.length) throw new UsageError(`step ${i + 1}: ${refused.join(', ')} in permissions cannot be refused on ${target}. When the app asks, tap the answer`);
    if (step.state === 'slow' && target !== 'browser') throw new UsageError(`step ${i + 1}: network: slow works in browsers only`);
    if (step.action === 'upload' && target !== 'browser') throw new UsageError(`step ${i + 1}: upload works in browsers only`);
    if (step.action === 'dialog' && target !== 'browser') {
      throw new UsageError(`step ${i + 1}: dialog works in browsers only; on ${target}, tap the button of the dialog`);
    }
    if (step.action === 'key' && keys && !Object.hasOwn(keys, step.key.toLowerCase())) {
      throw new UsageError(`step ${i + 1}: unknown key "${step.key}". Use ${Object.keys(keys).join(', ')}`);
    }
  };
  steps.forEach(check);
}
