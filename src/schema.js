/**
 * What a flow file can hold, as a JSON Schema, for editors and other programs.
 * It is made from the lists in flow.js, so a new step or value is in it by itself. A new field needs its kind in KINDS,
 * and a new step its line in ABOUT. `npm run generate` writes it to flow.schema.json.
 *
 * It holds the forms that the documentation shows, and takes nothing for wrong that is right there. What only the program
 * can tell, such as two fields that exclude each other, `open-simulator validate` still has to check.
 */
import {
  ACTIONS, ANSWERS, BIOMETRICS, CALLS, DIRECTIONS, FIELDS, FLOW_FIELDS, LONGER, MAX_COORDINATE, MAX_DELAY, MAX_RETRIES, MAX_ROWS, MAX_SCREENS, MAX_STEPS, MAX_TAP_SIZE, MAX_TIMEOUT, MODES,
  KEPT_AFTER, NETWORK, NO_ANSWER, ORIENTATIONS, PERMISSIONS, PREFERENCES, REPEATABLE, REPLACING, ROUNDS, STATES, MEANWHILE, SWITCHING, TARGET, TEXT_SIZES, VISIONS, ZOOMS,
} from './flow.js';
import { CHECK_NAMES, MOST_PAGES } from './check.js';
import { DATA_KINDS } from './copes.js';
import { SUGGESTED } from './suggest.js';
import { ANSWERS as PERMISSION_ANSWERS, NAMES as PERMISSION_NAMES } from './permissions.js';
import { ENGINES, FOLDS, TARGETS } from './targets.js';
import { CPU_SPEEDS, FORGETS } from './flow.js';

const REPO = 'delfrinandopranata/open-simulator';
export const SCHEMA_URL = `https://raw.githubusercontent.com/${REPO}/v1/flow.schema.json`;
const STEPS_PAGE = `https://github.com/${REPO}/blob/v1/docs/reference/steps.md`;

/** What each step does, in one line that an editor shows. */
export const ABOUT = {
  addMedia: 'Put a photo or video on the phone',
  allow: 'Allow what the page will ask for',
  appearance: 'Turn dark mode on or off',
  assertAddress: 'Wait until the address of the page holds this text',
  assertOldBrowser: 'Open the page and do the steps without what scripts and styles cannot use in an older browser, such as the last one of an iPhone X, and fail if something does not work or cannot be read then',
  assertWorksWithoutStorage: 'Open the page and do the steps while the browser refuses to keep anything for it or has no space, and fail if something does not work then',
  assertBrowserTranslates: 'Do the steps while the browser translates the page as Chrome does, and fail if the page breaks or shows old texts then',
  assertAdBlocker: 'Open the page and do the steps while an ad blocker stops trackers and ads, and fail if something does not work then',
  assertNewVersion: 'Do the steps in a tab that was open while a new version went online, and fail if the page breaks because the server no longer has its old files',
  assertFresh: 'Do steps that change something and come back, and fail if the page still shows what was before, which a reload would not',
  assertOtherTab: 'Do the steps while a second tab is open, and fail if that tab still shows the old state when somebody comes back to it',
  assertShareable: 'Choose something, and fail if somebody else who opens the address of the page does not see it',
  assertFilters: 'Choose a filter, and fail if entries show that do not fit it, or if fitting ones are gone',
  assertUnsaved: 'Leave a filled-in form, and fail if the page neither asks nor keeps what was typed',
  assertBack: 'Do the steps, go back, and fail if people do not land where they were',
  assertCalm: 'Fail if something moves by itself for people who asked for less motion',
  assertCleanText: 'Fail if the screen shows broken text, such as undefined or {{name}}',
  assertContrast: 'Fail if a text is hard to read on its background',
  assertCopied: 'Wait until the copied text holds this',
  assertFast: 'Fail if the page took too long to show, or jumps while it loads',
  assertAutofills: 'Fail if a form does not take what the browser fills in by itself, such as an address or a password',
  assertNotFound: 'Fail if people are lost at an address of the site that does not exist, such as a deleted entry',
  assertPastes: 'Fail if a field refuses what somebody pastes, or cuts off a code, a card number or an IBAN with spaces in it',
  assertTyping: 'Fail if a field loses letters, the focus or the place of the cursor while somebody types',
  assertNoSnooping: 'Type into a form without sending it, and fail if another site gets what was typed, or if a password goes anywhere',
  assertNames: 'Type names and mail addresses that real people have, and fail if a field refuses or changes them',
  assertLimits: 'Fill fields over their limit, and fail if text is cut off without a word or if the counter beside them is wrong',
  assertFields: 'Fail if a form makes phones show the wrong keyboard or fill in nothing',
  assertFindable: 'Fail if search engines cannot find or show the page',
  assertFits: 'Fail if something is cut off or wider than the screen',
  assertRests: 'Fail if the page goes on asking for data while it lies in the background, where nobody sees it',
  assertBacksOff: 'Fail if the page floods a server that is down with requests, in place of waiting longer each time',
  assertScrollbars: 'Fail if the page moves sideways or shows empty bars where scrollbars take room, as on Windows',
  assertFonts: 'Fail if texts do not show while the fonts are on their way, or if icons turn into words or boxes without them',
  assertHydrates: 'Fail if the scripts of a page do not fit what its server sent, or lose what people type before the scripts are there',
  assertScrolls: 'Fail if a map, a frame or a box catches the finger or the wheel, so that the page stands still over it',
  assertSelectable: 'Fail if people cannot copy numbers, codes and texts from the page, or get something else along with them',
  assertContacts: 'Fail if a tap on a phone number or a mail address leads to another one than it shows, or nowhere',
  assertAsksOnce: 'Fail if the page asks for the same data twice while it loads, or for each entry of a list by itself',
  assertPlays: 'Fail if a video or a sound of the page does not play, cannot be started or has no captions',
  assertLoading: 'Fail if the page says nothing, or something untrue, while its data is still on the way',
  assertCopes: 'Fail if the page breaks when the server sends empty lists, long texts or a single entry',
  assertForbids: 'Do something as other people of the flow and without a session too, and fail if the server lets them',
  assertPrivate: 'Fail if other people of the flow, or somebody who is not signed in, get this text from the server',
  assertHidesAccounts: 'Send a form with the name of an account and with names that nobody has, and fail if the answers tell them apart',
  assertSignsIn: 'Open the page without a session, sign in with the steps, and fail if people do not land on it',
  assertSignsOut: 'Do the steps that sign out, and fail if private data can still be seen',
  assertHandlesErrors: 'Fail if the page does not cope when a request for data fails',
  assertInstallable: 'Fail if the page cannot be installed as an app',
  assertKeeps: 'Fail if an app or a page loses what was typed when the phone turns or Android ends the app',
  assertShortcuts: 'Fail if a single letter does something on the page, also while somebody types or copies',
  assertKeyboard: 'Fail if something cannot be reached or used with the keyboard alone',
  assertLabels: 'Fail if a button or a field has no name for screen readers',
  assertLight: 'Fail if the page or the app is heavier than it has to be',
  assertLinks: 'Fail if a link of the page leads nowhere',
  assertPictures: 'Fail if a picture does not load, is squeezed or stretched, or looks blurry',
  assertFullHeight: 'Fail if the address bar of a phone hides buttons or texts of the page, because something is as high as 100vh',
  assertNotch: 'Fail if the camera or the home bar of a phone lies over buttons or texts of the page',
  assertHighContrast: 'Fail if an icon, a switch, a field or the focus goes missing in the contrast themes of Windows',
  assertRightToLeft: 'Fail if the page does not change sides for people who read from right to left, as in Arabic or Hebrew',
  assertBars: 'Fail if a bar that stays in its place hides the start or the end of the page, or takes more than half of a phone held sideways',
  assertJumps: 'Follow the links to parts of the page, and fail if a part is hidden by a bar, or if its address or the keyboard does not lead there',
  assertLinksShow: 'Fail if a link in a text cannot be told from the text',
  assertMailed: 'Wait until the app sent a mail with this text',
  assertNoErrors: 'Fail if a script broke, a request failed or a phone app logged an error',
  assertNoLeak: 'Repeat steps and fail if the page or the app keeps more memory each time',
  assertNoTracking: 'Fail if the page tells services that follow visitors about them',
  assertNoSecrets: 'Fail if the page or the app holds a key that only a server may know',
  assertNotVisible: 'Wait until this does not show',
  assertNotified: 'Wait until the app shows a notification with this text',
  assertPreview: 'Fail if a shared link to the page shows no title, description or picture',
  assertPrints: 'Fail if the page loses something on paper or as a PDF',
  assertReacts: 'Fail if the page took too long to show something after a tap or a key',
  assertVoiceControl: 'Fail if somebody who says the words on a button or beside a field does not reach it, because it has another name',
  assertScreenReader: 'Fail if screen readers miss something, such as a picture without a description',
  assertSecure: 'Fail if the page or the app makes it easy to take over an account or to read along',
  assertEscapes: 'Type a tag and quotes into a field, and fail if the page takes them for HTML or shows them as codes',
  assertSendsOnce: 'Tap a button twice, and fail if what it sends goes out twice',
  assertNotBlocked: 'Tap while the server is slow, and fail if browsers block what the page then opens, copies or shares',
  assertBusy: 'Tap a button while the server is slow, and fail if nothing shows that the page is at work',
  assertEnter: 'Press Enter in each field of a form, and fail if that does not do the same as its button',
  assertReaches: 'Scroll to the end of the page as people do, and fail if something there cannot be reached',
  assertSaves: 'Tap the button that saves a form, open the page again, and fail if something that was filled in is gone',
  assertNoOverwrite: 'Tap the button that saves a form after somebody else changed the same thing, and fail if their change is gone',
  assertExpires: 'End the session, tap a button that saves, and fail if the page says nothing or what was filled in is lost',
  assertRetries: 'Lose the answer to what a button sends, send it again, and fail if that is not possible or is done twice',
  assertReconnects: 'Cut the live connection of the page, and fail if it does not connect again or misses something',
  assertStaysPut: 'Let something new come to the page, and fail if it moves what somebody reads or takes away what they typed',
  assertUploads: 'Pick a good and some wrong files in a file field, and fail if the page says nothing',
  assertDrops: 'Drag a file onto an area, and fail if the page does not take it or leaves it to the browser when it falls beside',
  assertWizard: 'Go on in a form of several steps, back and on again, and fail if an answer is lost',
  assertCancels: 'Tap Cancel in a form that was changed, and fail if the change is kept or still shows',
  assertUndoes: 'Tap a button and then Undo, and fail if not everything is as before, also once the page is opened anew',
  assertDeletes: 'Tap a button that deletes something, and fail if the page neither asks nor offers an undo, or if it comes back',
  assertServerChecks: 'Tap the button of a filled form, and fail if the server takes it with a wrong value',
  assertSent: 'Wait until the page sent a request to an address that holds this text',
  assertShared: 'Wait until a "Share" button shared this text',
  assertTapSize: 'Fail if something to tap is too small for a finger',
  assertDialog: 'Tap what opens a dialog, and fail if it does not work with the keyboard or does not fit',
  assertPicks: 'Type into a field with suggestions, and fail if the keyboard cannot choose one or the choice is lost',
  assertComposes: 'Write Japanese into a field, and fail if the Enter that takes a word sends the text',
  assertDecimals: 'Type an amount with a comma and with a dot, and fail if the page takes them for different ones',
  assertSearch: 'Search for something in several ways, and fail if a field does not find it in all of them',
  assertLetsGo: 'Put a finger on a button, slide it off and lift it, and fail if the button acted although nobody tapped it',
  assertPages: 'Go through a list page by page, and fail if entries come twice or never',
  assertAddsUp: 'Fail if a total is not the sum of its amounts, such as in a cart or an invoice',
  assertExports: 'Tap a button for a CSV or Excel file, and fail if the file does not hold what the table on the page shows',
  assertReorders: 'Drag an entry of a list to another place, and fail if the keyboard cannot do that or if the new order is not kept',
  assertCalendar: 'Pick a day in the calendar of a field, and fail if the field then holds another one, also in other time zones, or if the keyboard cannot do it',
  assertRange: 'Move the knob of a slider, and fail if a finger or the keyboard cannot, if screen readers do not hear its value, or if two knobs get past each other',
  assertSorts: 'Tap the head of a table column, and fail if the column is not in order then',
  assertConsent: 'Refuse cookies, and fail if the page follows people all the same, asks again, or makes it harder than to agree',
  assertSelectsAll: 'Tick the box for all entries of a list, and fail if it and the entries do not fit together, or if a count beside it is wrong',
  assertNewTab: 'Open something in a new tab and in this one, and fail if it is no real link or leads somewhere else there',
  assertSwitch: 'Turn a switch on and off, and fail if the keyboard cannot, if screen readers do not hear it, or if it shows something else than what was saved',
  assertCountdown: 'Watch a countdown, and fail if it falls behind while the phone is locked, goes below zero or stops before its end',
  assertStepper: 'Tap the + beside an amount, and fail if quick taps get lost, if the amount goes below zero or if somebody who types 3 gets 13',
  assertShowsPassword: 'Tap the eye in a password field, and fail if it sends the form, if the keyboard cannot use it or if iPhones change what is typed while it shows',
  assertAnnounces: 'Tap a button, and fail if screen readers do not say what the page says then, or if it is gone too soon',
  assertSlides: 'Turn a carousel, and fail if the keyboard or a finger cannot, if it never stops or if Tab leads to hidden slides',
  assertMenu: 'Open and close a menu, and fail if the keyboard cannot use it, if it goes off the screen or if it stays open',
  assertTabs: 'Switch between tabs, and fail if the keyboard cannot, if screen readers do not hear which is open or if what was typed is lost',
  assertExpands: 'Open and close a part of the page, and fail if the keyboard cannot, if screen readers do not hear it or if text in it is cut off',
  assertHover: 'Point at something, and fail if what comes up goes away too soon, or never comes for people without a mouse',
  assertArrives: 'Tap a link, and fail if the new page starts in its middle, keeps the title of the old one or is not heard by screen readers',
  assertExplains: 'Send a form that is filled in wrongly, and fail if people do not learn what is wrong',
  assertRoom: 'Fail if texts are cut off once they are longer, as in a translation, or spaced wider',
  assertLatestWins: 'Let the answer to the first of these steps arrive last, and fail if the page then shows it',
  assertTranslated: 'Do the steps that switch the language, and fail if texts stay in the old one',
  assertKeepsLanguage: 'Switch the language, and fail if people lose their page or are back in the old language after a reload or a link',
  assertVisible: 'Wait until this shows',
  assertWorksOffline: 'Fail if the web app does not open without a network',
  assertWrongClock: 'Open the page on a device whose clock is wrong, and fail if it shows times that cannot be, signs people out or breaks',
  assertSameDay: 'Fail if a date shows a day too early in some time zones',
  back: 'Go back',
  background: 'Leave the app for a while and come back to it',
  battery: 'Set what the phone says of its battery',
  biometrics: 'Set up or answer Face ID, Touch ID or a fingerprint',
  call: 'Let somebody call the phone, answer or end the call',
  camera: 'Give the page a camera that shows this picture',
  check: 'Run every check that needs no settings, and list what fails by topic',
  clear: 'Empty the field that was tapped',
  clipboard: 'Put a text on the clipboard',
  clock: 'Set the time that pages see, or let time pass',
  compare: 'Compare the screen with a saved picture',
  cookie: 'Leave a cookie for a site',
  cpu: 'Let pages run as slowly as on a cheap phone',
  dialog: 'Say how to answer dialogs from here on',
  doubleTap: 'Tap something twice',
  download: 'Tap a button and check the file that comes',
  drag: 'Drag something onto something else',
  suggest: 'Try the steps that fit what is on the page, and write a flow with them',
  explore: 'Go through the app by itself and list what is broken',
  fold: 'Close or open a foldable phone',
  forget: 'End the sign-in, or empty all that sites keep in the browser',
  home: 'Go to the home screen',
  hover: 'Point the mouse at something',
  install: 'Install an app',
  key: 'Press a key, or keys together such as ctrl+k',
  language: 'Set the language, such as id-ID',
  launch: 'Start an app',
  localStorage: 'Leave a value in the storage of a site',
  location: 'Set where the phone is, or move it along a route',
  logs: 'Show what the app logged',
  longPress: 'Hold something for a second',
  mail: 'Take the mails that the app sends, instead of a mail server',
  microphone: 'Give the page a microphone that hears this sound',
  mock: 'Answer requests of the page instead of the server',
  network: 'Set the network to online, offline or slow',
  open: 'Open an address',
  openMail: 'Wait for a mail with this text and show it in a tab',
  openNotification: 'Wait for a notification with this text and tap it',
  person: 'Go on as another person, on a device of their own',
  prefers: 'Set what people ask their device for, such as reduced motion',
  push: 'Send a push notification to the app',
  reload: 'Load the page again',
  remember: 'Read a text from the screen for later steps, which use it as ${name}',
  request: 'Call a server, to prepare data or to read a value for later steps',
  rightClick: 'Click something with the right mouse button',
  rotate: 'Turn the screen',
  saveSession: 'Keep the sign-in of this flow for later flows',
  screenshot: 'Save a picture of the screen',
  scrollTo: 'Scroll until this shows',
  select: 'Choose an option from a list',
  sms: 'Let a text message arrive',
  socket: 'Answer for the server at the other end of a WebSocket',
  swipe: 'Swipe with a finger',
  tap: 'Tap something',
  textSize: 'Set the text size that people choose for all apps',
  timezone: 'Set the time zone, such as Asia/Jakarta',
  tree: 'List what is on the screen',
  type: 'Type a text',
  upload: 'Tap a button and pick a file',
  useSession: 'Start signed in, with what saveSession kept',
  vision: 'Show pages as people see them who do not see all colors',
  wait: 'Wait for a time, such as 2s',
  waitFor: 'Wait until this shows',
  zoom: 'Zoom in or out with two fingers',
};

/** Either an object or something else. An editor then says what is wrong inside the object, and not that it is no text. */
const objectOr = (object, other) => ({ if: { type: 'object' }, then: object, else: other });
const TEXT = { type: ['string', 'number', 'boolean'] };
const WORDS = { type: 'string', pattern: '\\S' };
const SESSION = { type: ['string', 'number'], pattern: '^[A-Za-z\\d][\\w-]{0,63}$' };
const FLAG = { type: 'boolean' };
const NAME = { type: 'string', pattern: '^[A-Za-z]\\w{0,63}$' };
const TIME = { anyOf: [{ type: 'number', minimum: 0, maximum: MAX_TIMEOUT }, { type: 'string', pattern: '^\\d+(\\.\\d+)?\\s*(ms|s|m)$' }], description: 'Milliseconds, or a time such as 500ms, 30s or 2m' };
const POSITION = { anyOf: [{ type: 'number', minimum: 0, maximum: MAX_COORDINATE }, { type: 'string', pattern: '^\\d{1,3}(\\.\\d+)?%$' }], description: 'A position as tree lists it, or a part of the screen such as 50%' };
const file = (endings) => ({ type: 'string', pattern: `\\.(${[...endings].map((c) => (/[a-z]/.test(c) ? `[${c}${c.toUpperCase()}]` : c)).join('')})$` });
const oneOf = (values) => ({ enum: values });
const orList = (one) => ({ anyOf: [one, { type: 'array', items: one, minItems: 1 }] });
const whole = (minimum, maximum) => ({ type: 'integer', minimum, ...(maximum && { maximum }) });
const about = (kind, description) => ({ ...kind, description });
const ref = (name) => ({ $ref: `#/definitions/${name}` });
const PLACE = ref('element');
const FIELDS_OR_TEXT = { type: ['string', 'number', 'boolean', 'object'] };

/** What each field takes: by its name, or by step and name where the same name means something else. */
const KINDS = {
  above: about(PLACE, 'Only the closest one above this'),
  address: { type: 'string', pattern: '[^\\s/]' },
  'assertSent.contains': { type: ['string', 'number', 'boolean', 'object', 'array'] },
  'assertSent.count': whole(0),
  allow: about({ type: 'number', minimum: 0, exclusiveMaximum: 100 }, 'How many percent of the screen may differ'),
  answer: oneOf(ANSWERS),
  app: WORDS,
  as: about(NAME, 'The name under which later steps use it, as ${name}'),
  at: { type: 'string', pattern: '^(now|\\d{4}-\\d\\d-\\d\\d(T\\d\\d:\\d\\d(:\\d\\d(\\.\\d+)?)?(Z|[+-]\\d\\d:\\d\\d)?)?)$' },
  below: about(PLACE, 'Only the closest one below this'),
  'assertLight.max': { type: 'string', pattern: '^\\d+(\\.\\d+)?\\s*([kK][bB]|[mM][bB])$' },
  body: TEXT,
  'call.state': oneOf(CALLS),
  charging: FLAG,
  closed: FLAG,
  codeFrom: about({ type: 'string', pattern: '^([A-Za-z]\\w{0,63}|\\$\\{\\w+\\})$' }, 'The secret that holds the key of an authenticator app, to type its code'),
  contains: TEXT,
  count: whole(1),
  'forget.what': oneOf(FORGETS),
  'cpu.speed': oneOf(CPU_SPEEDS),
  data: { type: 'object' },
  delay: about(TIME, `How long the answer waits, up to ${MAX_DELAY / 1000}s`),
  direction: oneOf(DIRECTIONS),
  ended: FLAG,
  exact: about(FLAG, 'Only this very text, with the same capital letters'),
  except: about(orList(WORDS), 'Pass over what holds this text, or one of a list'),
  'check.pages': about(whole(1, MOST_PAGES), 'How many pages of the site to check, from the open one on'),
  pages: about(whole(2, MOST_PAGES), 'How many pages of the list to go through at most, 10 if not given'),
  'check.without': about(orList({ enum: CHECK_NAMES }), 'Leave out these checks'),
  'suggest.without': about(orList({ enum: SUGGESTED }), 'Do not try these steps'),
  'compare.file': file('png'),
  of: about(PLACE, 'Compare only this part of the screen'),
  whole: about({ enum: [true] }, 'Compare the whole page, also what lies below the screen'),
  'compare.except': about(orList(PLACE), 'Leave out what holds this text, or {id: ...}, such as a date or an ad'),
  device: WORDS,
  'camera.file': file('png|jpe?g|gif|webp'),
  'microphone.file': file('wav|mp3|ogg|flac'),
  'addMedia.file': file('png|jpe?g|gif|webp|heic|mp4|mov'),
  'upload.file': orList(WORDS),
  file: WORDS,
  'fold.state': oneOf(Object.keys(FOLDS)),
  by: { type: 'string', pattern: '^\\d+(\\.\\d+)?\\s?[smhd]$' },
  forward: { type: 'string', pattern: '^\\d+(\\.\\d+)?\\s?[smhd]$' },
  fresh: about(FLAG, 'Forget the data and permissions of the app first'),
  from: about({ anyOf: [whole(100), { type: 'string', pattern: '^\\+?\\d{3,15}$' }] }, 'A phone number, such as "+15551234567"'),
  grant: FLAG,
  has: about(orList(PLACE), 'Only one with this in it'),
  headers: { type: 'object', additionalProperties: TEXT },
  id: about(TEXT, 'The id of the element'),
  idMatches: about({ type: 'string', format: 'regex' }, 'A regular expression for the whole id'),
  in: about(ref('elementOrPoint'), 'The list to scroll'),
  inside: about(PLACE, 'Only in this part of the screen'),
  into: about(ref('elementOrPoint'), 'The field to type into'),
  jumps: { type: 'number', minimum: 0 },
  key: TEXT,
  keys: about(orList({ type: ['string', 'number'] }), 'The keys that the page uses on purpose, each a single letter, number or sign'),
  known: file('txt'),
  language: { type: 'string', pattern: '^[A-Za-z]{2,3}(-[A-Za-z0-9]+)*$' },
  latitude: { type: 'number', minimum: -90, maximum: 90 },
  leftOf: about(PLACE, 'Only the closest one to the left of this'),
  level: { anyOf: [whole(0, 100), { type: 'string', pattern: '^\\d{1,3}%?$' }] },
  longitude: { type: 'number', minimum: -180, maximum: 180 },
  matches: about({ type: 'string', format: 'regex' }, 'A regular expression for the whole text'),
  method: { type: 'string', pattern: '^[A-Za-z]+$' },
  min: { type: 'number', minimum: 1, maximum: MAX_TAP_SIZE },
  mode: oneOf(MODES),
  ms: TIME,
  name: TEXT,
  'saveSession.name': SESSION,
  'useSession.name': SESSION,
  near: about(ref('mark'), 'Of several, the one beside or below this text'),
  'assertKeeps.after': oneOf(KEPT_AFTER),
  'network.state': oneOf(NETWORK),
  nth: about({ type: 'integer', not: { const: 0 } }, 'Of several, 1 is the first from the top and -1 the last'),
  off: FLAG,
  on: FIELDS_OR_TEXT,
  option: TEXT,
  optional: about(FLAG, 'Go on if it does not show'),
  orientation: oneOf(ORIENTATIONS),
  path: TEXT,
  permission: oneOf(PERMISSIONS),
  permissions: { type: 'object', minProperties: 1, propertyNames: { enum: PERMISSION_NAMES }, additionalProperties: { enum: PERMISSION_ANSWERS } },
  port: whole(1, 65_535),
  read: about(WORDS, 'The place of a value in the answer, such as items.0.id'),
  'request.body': {},
  'request.contains': { type: ['string', 'number', 'boolean', 'object', 'array'] },
  restart: FLAG,
  reveal: about(FLAG, 'Show the text in the report'),
  rightOf: about(PLACE, 'Only the closest one to the right of this'),
  route: { type: 'array', minItems: 2, items: { type: 'string' }, description: 'Places, each as "latitude, longitude"' },
  saver: FLAG,
  screens: whole(1, MAX_SCREENS),
  secret: about({ type: 'string', pattern: '^([A-Za-z]|\\$\\{)[\\w${}]*$' }, 'The name of the environment variable that holds the value'),
  sees: oneOf(VISIONS),
  send: FLAG,
  size: oneOf(TEXT_SIZES),
  'biometrics.state': oneOf(BIOMETRICS),
  'socket.send': orList(FIELDS_OR_TEXT),
  speed: { type: 'string' },
  state: oneOf(STATES),
  status: whole(200, 599),
  steps: { type: 'array', minItems: 1, items: ref('repeatable') },
  text: TEXT,
  time: TIME,
  timeout: TIME,
  times: whole(1),
  'assertEscapes.steps': { type: 'array', items: ref('repeatable') },
  'assertAddsUp.text': about(WORDS, 'The name of the total, such as Total'),
  'assertAddsUp.of': about({ anyOf: [WORDS, { type: 'array', minItems: 1, items: WORDS }, { type: 'object', required: ['list'], properties: { list: WORDS }, additionalProperties: false }] }, 'What it adds up: the head of a column, a list of names, or { list: a text of one entry }'),
  'assertAddsUp.minus': about(orList(WORDS), 'What is taken off, such as Discount'),
  'assertAddsUp.times': about(WORDS, 'The head of the column with how many of each'),
  'assertCountdown.text': about(WORDS, 'A text beside the countdown. Not needed if there is only one'),
  'assertCountdown.then': about(WORDS, 'The start of a button or a text that has to be there once it ended, and no sooner, such as Send again'),
  'assertCountdown.keeps': { type: 'boolean', description: 'Whether it has to go on, and not start over, when the page is opened anew' },
  'assertStepper.least': about({ type: 'number', minimum: 0 }, 'The amount at which the other button is not tapped any more, such as 1 in a cart, where that tap takes the entry out'),
  'assertAddsUp.offBy': about({ type: 'number', minimum: 0 }, 'How far the total may be off, such as 0.01'),
  'assertLetsGo.steps': { type: 'array', minItems: 1, items: ref('replacing') },
  'assertWrongClock.steps': { type: 'array', minItems: 1, items: ref('replacing') },
  'assertOldBrowser.steps': { type: 'array', minItems: 1, items: ref('replacing') },
  'assertOldBrowser.browser': about({ anyOf: [WORDS, { type: 'array', minItems: 1, items: WORDS }] }, 'The older browsers, such as iOS 16, Safari 16.3, Chrome 109 or Firefox 115. Without it, iOS 16 and Chrome 109'),
  'assertWorksWithoutStorage.steps': { type: 'array', minItems: 1, items: ref('replacing') },
  'assertBrowserTranslates.steps': { type: 'array', minItems: 1, items: ref('replacing') },
  'assertAdBlocker.steps': { type: 'array', minItems: 1, items: ref('replacing') },
  'assertAdBlocker.block': about({ anyOf: [WORDS, { type: 'array', minItems: 1, items: WORDS }] }, 'Parts of addresses that the blocker stops as well'),
  'assertNewVersion.steps': { type: 'array', minItems: 1, items: ref('replacing') },
  'assertFresh.steps': { type: 'array', minItems: 1, items: ref('replacing') },
  'assertOtherTab.steps': { type: 'array', minItems: 1, items: ref('replacing') },
  'assertShareable.steps': { type: 'array', minItems: 1, items: ref('replacing') },
  'assertFilters.steps': { type: 'array', minItems: 1, items: ref('replacing') },
  'assertFilters.shows': about(orList(WORDS), 'A text that each entry has to hold then, or a list of them'),
  'assertUnsaved.steps': { type: 'array', minItems: 1, items: ref('repeatable') },
  'assertUnsaved.again': { type: 'array', minItems: 1, items: ref('repeatable') },
  'assertBack.steps': { type: 'array', minItems: 1, items: ref('repeatable') },
  'assertRoom.longer': about(whole(0, LONGER.most), 'By how many percent the texts grow, 35 if left out. 0 only spaces them wider'),
  'assertLatestWins.steps': { type: 'array', minItems: 2, items: ref('replacing') },
  'assertTranslated.steps': { type: 'array', minItems: 1, items: ref('switching') },
  'assertKeepsLanguage.steps': { type: 'array', minItems: 1, items: ref('switching') },
  'assertNoOverwrite.with': about({ type: 'object', minProperties: 1, maxProperties: 1, additionalProperties: { type: ['string', 'number'] } }, 'What the other person writes, under the label of its field, such as Notes: Call back'),
  'assertExpires.steps': { type: 'array', minItems: 1, items: ref('replacing') },
  'assertRetries.steps': { type: 'array', minItems: 1, items: ref('switching') },
  'assertRetries.again': about({ anyOf: [ref('mark'), { type: 'array', minItems: 1, items: ref('repeatable') }] }, 'How people try again: another button, or a list of steps'),
  'assertRetries.once': about(WORDS, 'A text that has to be there one time more afterwards, and not twice, such as what was ordered'),
  'assertReconnects.address': about(WORDS, 'A part of the address of the connection, such as /live. Without it, every connection counts'),
  'assertReconnects.steps': { type: 'array', minItems: 1, items: ref('switching') },
  'assertReconnects.meanwhile': about({ type: 'array', minItems: 1, items: ref('meanwhile') }, 'What happens while the connection is away, such as a request that writes a message'),
  'assertReconnects.once': about(WORDS, 'The text that this brings, which has to be there one time more afterwards'),
  'assertStaysPut.meanwhile': about({ type: 'array', minItems: 1, items: ref('meanwhile') }, 'What brings something new to the page, such as a request that writes a message'),
  'assertStaysPut.once': about(WORDS, 'The text that comes. Without it, any other text on the page counts'),
  'assertUploads.steps': { type: 'array', minItems: 1, items: ref('replacing') },
  'assertUploads.max': about({ type: 'string', pattern: '^\\d+(\\.\\d+)?\\s*([kK][bB]|[mM][bB])$' }, 'The largest size that the page takes, such as 5MB. A larger file is tried then'),
  'assertUploads.remove': about(ref('mark'), 'The button that takes the file away again. The same file is picked once more after it'),
  'assertUploads.send': about(ref('mark'), 'The button that sends the form, if the page or its server looks at the file only then'),
  'assertDeletes.gone': about(WORDS, 'A text of what is deleted. Not needed with near'),
  'assertWizard.back': about(ref('mark'), 'The button that leads to the step before, if its name is not clear'),
  'assertCancels.confirm': about(ref('mark'), 'The button that gives up the change, if the page asks'),
  'assertUndoes.undo': about(ref('mark'), 'The button that undoes it, if its name is not clear'),
  'assertUndoes.confirm': about(ref('mark'), 'The button that says yes, if the page asks and its name is not clear'),
  'assertDeletes.confirm': about(ref('mark'), 'The button that says yes, if the page asks and its name is not clear'),
  'assertServerChecks.with': about({ type: 'object', minProperties: 1, additionalProperties: orList({ type: ['string', 'number', 'boolean'] }) }, 'More wrong values, each under the label of its field, such as Quantity: -1'),
  'assertServerChecks.to': about(WORDS, 'A part of the address of your server, if it belongs to another site'),
  'assertForbids.steps': { type: 'array', minItems: 1, items: ref('replacing') },
  'assertForbids.from': about(orList(WORDS), 'Other people of this flow, by their names. Without this, all of them'),
  'assertForbids.to': about(WORDS, 'A part of the address of your server, if it belongs to another site'),
  'assertPrivate.from': about(orList(WORDS), 'Other people of this flow, by their names. Without this, all of them'),
  'assertConsent.accept': about(WORDS, 'The button that agrees, such as Accept all, to see that both are there at once'),
  'assertAnnounces.says': about(WORDS, 'A text of the message, such as Added to cart'),
  'assertHidesAccounts.first': { type: 'array', items: ref('replacing') },
  'assertHidesAccounts.steps': { type: 'array', minItems: 1, items: ref('replacing') },
  'assertHidesAccounts.account': about(WORDS, 'The mail address or the name of a test account'),
  'assertHidesAccounts.into': about(WORDS, 'The field for it, such as Email'),
  'assertSignsIn.steps': { type: 'array', minItems: 1, items: ref('replacing') },
  'assertSignsOut.steps': { type: 'array', minItems: 1, items: ref('repeatable') },
  'assertCopes.with': about(orList({ enum: DATA_KINDS }), 'What the data is: empty lists, long texts, lists with one entry, a value that is missing, or lists with 2000 entries. Without this, the first three'),
  'assertHandlesErrors.answer': about({ anyOf: [whole(400, 599), { const: NO_ANSWER }] }, 'What the browser answers in place of the server: 500, another code, or none for a connection that is gone'),
  'assertHandlesErrors.tap': about(ref('elementOrPoint'), 'The button that sends something, whose request fails'),
  'assertNoLeak.times': whole(ROUNDS.least, ROUNDS.most),
  title: TEXT,
  to: about(ref('elementOrPoint'), 'Where to drop it'),
  'assertReorders.to': about(ref('elementOrPoint'), 'The entry of the same list whose place it takes'),
  'assertMailed.to': about(WORDS, 'Who got the mail'),
  'openMail.to': about(WORDS, 'Who got the mail'),
  update: FLAG,
  url: TEXT,
  user: TEXT,
  value: TEXT,
  'localStorage.value': { type: ['string', 'number', 'boolean', 'object', 'array'] },
  'mock.body': {},
  what: oneOf(PREFERENCES),
  within: TIME,
  x: POSITION,
  y: POSITION,
  zone: { type: 'string', pattern: '^[A-Za-z]' },
  'zoom.direction': oneOf(ZOOMS),
};

/** Steps that always need fields, because their usual value alone says too little. */
const NEEDS_FIELDS = { assertAddsUp: ['text', 'of'], assertDrops: ['file'], assertHidesAccounts: ['account', 'into', 'steps'], assertReorders: ['to'], assertPicks: ['text', 'into'], assertSearch: ['text', 'into'], cookie: ['name'], drag: ['to'], localStorage: ['name'], location: [], mock: ['address'], remember: ['as'], select: ['option'], assertUploads: ['file'], upload: ['file'] };
/** Steps that also work without a value, although they can have one. */
const NEEDS_NOTHING = ['assertAdBlocker', 'assertCopes', 'assertCountdown', 'assertFast', 'assertKeeps', 'assertLetsGo', 'assertLight', 'assertOldBrowser', 'assertPages', 'assertReacts', 'assertReconnects', 'assertShortcuts', 'assertTapSize', 'assertUnsaved', 'assertWorksWithoutStorage', 'assertWrongClock', 'background', 'logs', 'screenshot'];
/** Steps where another field can stand in the place of the usual one. */
const HAS_CHOICE = ['assertMailed', 'clipboard', 'clock', 'openMail', 'type'];

/** Where the kind of a field stands among the definitions, so that the file says each only once. */
const keyOf = (action, name) => [`${action}.${name}`, name].find((key) => Object.hasOwn(KINDS, key));
const kindOf = (action, name) => ref(keyOf(action, name));
/** A position needs both of its numbers. */
const both = (names) => names.includes('x') && { dependencies: { x: ['y'], y: ['x'] } };
const fieldsOf = (action, names) => Object.fromEntries(names.map((name) => [name, kindOf(action, name)]));

/** The steps without a line in ABOUT, and the fields without a kind. For the tests. */
export const missing = () => [
  ...Object.keys(ACTIONS).filter((action) => !ABOUT[action]),
  ...Object.entries(FIELDS).flatMap(([action, names]) => names.filter((name) => !keyOf(action, name)).map((name) => `${action}.${name}`)),
];

function valueOf(action) {
  const main = ACTIONS[action];
  const names = FIELDS[action];
  const isAboutElement = names.includes('id');
  const alone = !main || NEEDS_NOTHING.includes(action);
  const object = { type: 'object', properties: fieldsOf(action, names), additionalProperties: false, ...both(names) };
  if (NEEDS_FIELDS[action]) object.required = NEEDS_FIELDS[action];
  else if (!alone && !isAboutElement && !HAS_CHOICE.includes(action)) object.required = [main];
  if (!alone) object.minProperties = 1;
  if (NEEDS_FIELDS[action]) return object;
  const others = [...(main ? [kindOf(action, main)] : []), ...(alone ? [{ type: 'null' }] : [])];
  // With objectOr, VS Code's extension would no longer offer the values of a list, such as up and down.
  if (main && KINDS[keyOf(action, main)].enum) return { anyOf: [...others, object] };
  return objectOr(names.length ? object : { type: 'object', maxProperties: 0 }, others.length > 1 ? { anyOf: others } : others[0]);
}

const VALUES = { type: 'object', minProperties: 1, propertyNames: NAME, additionalProperties: TEXT };
const RUN = {
  description: 'Run the steps of another file, or a list of steps, under a condition or tried again',
  anyOf: [
    file('ya?ml|json'),
    {
      type: 'object',
      properties: { file: file('ya?ml|json'), steps: { type: 'array', minItems: 1, items: ref('step') }, with: about(orList(VALUES), 'Values for ${name} in the steps, or a list of them to run the steps for each'), when: ref('condition'), retry: whole(1, MAX_RETRIES) },
      additionalProperties: false,
      oneOf: [{ required: ['file'] }, { required: ['steps'] }],
    },
  ],
};

const page = (action) => `${ABOUT[action]}.\n\n[All about this step](${STEPS_PAGE})`;

/** One step: a name alone, or an object with one name in it. */
function stepOf(actions, more = {}) {
  const bare = actions.filter((action) => !ACTIONS[action] || NEEDS_NOTHING.includes(action));
  const properties = Object.fromEntries(actions.map((action) => [action, { description: ABOUT[action], markdownDescription: page(action), ...valueOf(action) }]));
  const step = { type: 'object', properties: { ...properties, ...more }, additionalProperties: false, minProperties: 1, maxProperties: 1 };
  return bare.length ? objectOr(step, { enum: bare }) : step;
}

const element = (names) => objectOr({ type: 'object', properties: fieldsOf('tap', names), additionalProperties: false, minProperties: 1, ...both(names) }, TEXT);
const FLOW_KINDS = {
  name: about({ type: 'string' }, 'The name of the flow in reports'),
  description: { type: 'string' },
  tags: about(orList({ type: ['string', 'number'], pattern: '^(?!\\s*(!|[Nn][Oo][Tt]\\s))[^,]*[^,\\s][^,]*$' }), 'Words to choose flows by, such as smoke for run --tag smoke'),
  target: about(oneOf(TARGETS), 'Where the flow runs'),
  device: about(orList(WORDS), 'The device, such as iPhone 17 or Pixel 9, or a list of them'),
  engine: about(oneOf(ENGINES), 'The browser'),
  api: about({ type: ['number', 'string'] }, 'The version of Android, as API level'),
  film: about(FLAG, 'Save the screen after each step as an animated picture'),
  each: about({ anyOf: [file('csv|ya?ml|json'), { type: 'array', minItems: 1, maxItems: MAX_ROWS, items: VALUES }] }, 'Values for ${name} in the steps. Each entry, or each line of a CSV file, is a test of its own'),
  steps: { type: 'array', items: ref('step'), minItems: 1, maxItems: MAX_STEPS },
};

export function flowSchema() {
  const flow = { type: 'object', properties: Object.fromEntries(FLOW_FIELDS.map((name) => [name, FLOW_KINDS[name]])), required: ['steps'], additionalProperties: false };
  const parts = TARGET.filter((name) => name !== 'timeout');
  return {
    $schema: 'http://json-schema.org/draft-07/schema#',
    $id: SCHEMA_URL,
    title: 'open-simulator flow',
    description: 'Steps that open-simulator runs on an iPhone, an Android phone or in a browser',
    if: { type: 'array' },
    then: FLOW_KINDS.steps,
    else: { if: { required: ['steps'] }, then: flow, else: { anyOf: [flow, ref('step')] } },
    definitions: {
      step: stepOf(Object.keys(ACTIONS), { run: RUN }),
      repeatable: stepOf(REPEATABLE),
      replacing: stepOf(REPLACING),
      switching: stepOf(SWITCHING),
      meanwhile: stepOf(MEANWHILE),
      mark: element(['text', 'id', 'exact', 'matches', 'idMatches']),
      element: element(parts),
      elementOrPoint: element([...parts, 'x', 'y']),
      condition: {
        anyOf: [TEXT, { type: 'object', properties: { visible: PLACE, notVisible: PLACE, target: oneOf(TARGETS) }, additionalProperties: false, minProperties: 1 }],
        description: 'Run the steps only if this text shows',
      },
      ...KINDS,
    },
  };
}
