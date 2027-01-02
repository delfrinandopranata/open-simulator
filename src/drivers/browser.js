import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { connect } from 'node:net';
import { basename, extname, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import playwright from 'playwright-core';
import { aimAt, center, pinchPoints, plain, swipePoints } from '../elements.js';
import { CancelledError, UnavailableError, UsageError } from '../errors.js';
import { sleep } from '../exec.js';
import { BROWSER_KEYS, DOUBLE_TAP_GAP, ENGINES, GRIP_TIME, HOLD_TIME, nameIn } from '../targets.js';
import { differences, readPicture } from '../picture.js';
import { judgePreview, pictureKind } from '../preview.js';
import { COMMAND } from '../version.js';
import { isLocal, toAddress } from './address.js';
import { untilStill } from '../explore.js';
import { judgeFindable } from '../findable.js';
import { MailServer } from '../mail.js';
import { textsIn } from '../mail-link.js';
import { bestOf } from '../only-once.js';
import { placesIn, withOriginal } from '../photo-place.js';
import { isRenewal } from '../renews.js';
import { localServers, PHONE_WIDTH, readParts } from '../mail-reads.js';
import { answerLate } from '../latest.js';
import { Answers, judgeChange, MOST_CHANGED, sayChange, watchPauses } from '../copes.js';
import { isInDevelopment, judgeAsked, listenTo } from '../asks-once.js';
import { holds, leftovers, privateLines, Session, textIn, withoutKeys } from '../signs-out.js';
import { changedLines, hearStart, startLate, whoDiffers } from '../hydrates.js';
import { AT_ONCE, MOST_TRIED, fail, failWith, isData, isElsewhere, judgeFailure, judgeRefusal, readLines, watchAnswer, watchLoad, wayOf } from '../failures.js';
import { WHY_NOT, WORKER_TIME, awaitWorker, openCut } from '../offline.js';
import { readIn, shiftedDays, textsOf, ZONES } from '../same-day.js';
import { madeUpFor, typedIn } from '../snooping.js';
import { findTracking, trackerOf } from '../tracking.js';
import { judgeInstallable } from '../installable.js';
import { isRisky, judgeLinks } from '../links.js';
import { judgeSecure } from '../secure.js';
import { restless } from './calm.js';
import { echoes } from './echo.js';
import { isSending, sameness } from '../twice.js';
import { isRefusal } from '../retries.js';
import { stoppedBy } from '../blocked.js';
import { asAnotherSite, asSomebodyElse, changed, isToken, judgeOther, MOST_HELD, TOKEN_NAMES, tokensOn } from '../forbids.js';
import { hasTaken, isSameSite, judgeAnswer, MOST_WRONG, partsFor, readBody } from '../server-checks.js';
import { chosenFiles, rulesOf } from './rules.js';
import { asksPassword, openDialogs, savedFields, yesButton } from './saved-fields.js';
import { uploadSigns } from './upload-signs.js';
import { pictureAddresses, quartersOf, takeLyingPhoto, takePhoto } from './photos.js';
import { placeHere } from './place.js';
import { emptyStores } from './stores.js';
import { paleWords } from './contrast.js';
import { ANSWERS, OTHERWISE } from '../answers.js';
import { lookAround } from './controls.js';
import { awkwardFields } from './fields.js';
import { passBy, poorPictures } from './pictures.js';
import { beforeMenu, menuNow } from './menus.js';
import { slidesAt, slidesNow } from './slides.js';
import { tabsAt, tabsNow } from './tabs.js';
import { beforeExpand, expandNow } from './expands.js';
import { afterPicks, beforePicks, picksNow } from './picks.js';
import { fingerOn } from './touches.js';
import { gesturesNow, leaveGestures, watchGestures } from './gestures.js';
import { askedFor, holdQuestions, isOn, leaveQuestions, sayNo } from './refusals.js';
import { beforeHover, hoverNow } from './hovers.js';
import { boxesNow } from './select-all.js';
import { passwordFields, passwordNow, watchForms } from './password.js';
import { stepperAt, stepperNow } from './stepper.js';
import { startCountdown } from './countdown.js';
import { barsNow, scrollPage } from './bars.js';
import { translatePage } from './translating.js';
import { askedStorage, failStorage } from './storage.js';
import { drawnBy, flipAll, looksOther, partsHere, placesOf, standsOut } from './high-contrast.js';
import { directionNow, sidesNow, slipsNow, turnPage } from './right-to-left.js';
import { switchAt, switchNow } from './switch.js';
import { whereOn } from './where-on.js';
import { autofilled, fillable, fillIn } from './autofill.js';
import { cursorIn, inFocus, keyHit, watchChanges } from './shortcuts.js';
import { textsWithFonts } from './fonts.js';
import { beforeWaiting, waitingNow } from './busy.js';
import { beforeNews, hasNews, whatMoved } from './stays-put.js';
import { watchDrags } from './drops.js';
import { formAt } from './enters.js';
import { besideScrollbars } from './scrollbars.js';
import { keepTimers } from './rests.js';
import { misnamed } from './spoken.js';
import { shiftClock } from './wrong-clock.js';
import { afterPress, pressables, pressedAt, scrollThere } from './lets-go.js';
import { limitNow } from './limits.js';
import { fieldNow, focusField, pasteText, typingFields } from './typing.js';
import { ALSO, meaningOf, PERSON } from '../autofill.js';
import { judgeMissing, wrongAddresses } from '../not-found.js';
import { judgeTyped, jumped, sampleFor } from '../typing.js';
import { kindOf, judgeName, SAMPLES } from '../names.js';
import { counted, counterOf, emojisFor, judgeCounter, judgeEmojis, judgeOver } from '../limits.js';
import { codeBoxes, judgeBoxes, judgeWritten, samplesFor } from '../pastes.js';
import { crampedTexts } from './room.js';
import { beforeDialog, focusOf, openedDialog, pageScroll } from './dialog.js';
import { textsNow } from './amounts.js';
import { calendarField, calendarNow } from './calendar.js';
import { entriesAt, orderNow } from './reorders.js';
import { jumpLinks, jumpNow, scrollSettled } from './jumps.js';
import { rangeNow, sliderNear } from './range.js';
import { tablesShown } from './tables.js';
import { columnNow, headAt } from './column.js';
import { composedNow, fieldInUse } from './composing.js';
import { amountField, amountNow } from './decimals.js';
import { holdBack, untilTold } from './hold-back.js';
import { linkAt } from './new-tab.js';
import { makeOld } from './old-browser.js';
import { lostStyles, makeOldStyles, oldStyles } from './old-styles.js';
import { contactsNow } from './contacts.js';
import { bringTrap, findTraps, leaveTraps, standsNow } from './scroll-traps.js';
import { selectHere } from './selectable.js';
import { fullHeightNow } from './full-height.js';
import { SIDEWAYS, underNotch, UPRIGHT, wholeScreen } from './notch.js';
import { whatIsHere } from './here.js';
import { linesNow, listsNow, pagerAt, toTheEnd } from './list.js';
import { changedList, isSamePage, narrowedList, sameList } from '../pages.js';
import { arrivalNow, beforeArrival, readOn } from './arrives.js';
import { beforeMessage, messagesNow } from './announces.js';
import { formNow, hearRefusals, refusedByBrowser } from './explains.js';
import { misfits } from './fits.js';
import { memoryOf } from './memory.js';
import { paperLosses, sheetOf } from './paper.js';
import { mappedPages } from '../sitemap.js';
import { plainLinks } from './plain-links.js';
import { unheard } from './screen-reader.js';
import { reactions } from './reactions.js';
import { speed } from './speed.js';
import { untilGone } from './gone.js';
import { judgeWait, watchHeld } from '../loading.js';
import { LiveLine } from './live-line.js';
import { HOW, mediaProblems } from './plays.js';
import { Sockets } from './sockets.js';
import { smallTargets } from './tap-size.js';
import { findBrowser } from './installed.js';
import { atStop, focusAgain, hasBars, hiddenBehind, unreachable } from './keyboard.js';
import { answerPicker, ASKED, asWanted, canPlay, clearSide, clearSpecial, closedBranchIn, declineQuestions, dropAt, editorNamedAt, emptySpotBeside, fillNumberParts, fillSpecial, focused, focusLabelled, focusMoves, focusSlider, isDraggableAt, isInFlutter, isMixedUp, isMovingIn, isOtherDay, isPast, keepFromTappingAt, keepOutOfApps, keepsValue, lacksDigits, listsInSight, markText, missingValue, openMenuAt, openPicker, optionsAt, OTHER_APP, pickHere, playDevices, readFrame, hoverPlaceIn, revealIn, scrollAreaAt, scrollAt, scrollList, selectAt, setDrawnSlider, SHARED, shareHere, stayOnPage, staysInPlace, takesFingersAt, textField, typeInPieces, uncoverAt, untaken, wordsAt } from './page.js';
import { written } from './written.js';

// On an emulated phone, Chromium gives a frame from another site the wrong size and sends it touches in the wrong place,
// because that frame gets a process of its own. Sharing one process, as phones with little memory do, avoids both.
const ONE_PROCESS = ['--disable-site-isolation-trials'];

const PICKER_TIMEOUT = 5_000;
// None of its settings changes that.
const NO_SOUND_CARD = 'Firefox plays no sound on a machine without a sound card, so the page finds a microphone that stays silent. Use chromium or webkit to let it hear';
const ONE_FILE = 'this takes one file at a time';
const NO_FILE = 'the page asked for a file; the upload step can pick one';
/** How the three engines say that nobody they know has signed the certificate of a site. */
const REFUSED = /ERR_CONNECTION_REFUSED|NS_ERROR_CONNECTION_REFUSED|Could not connect|Connection refused/i;
const UNTRUSTED = /ERR_CERT_|SEC_ERROR_|SSL_ERROR_|MOZILLA_PKIX|certificate/i;
/** What a browser does itself, unless the page has another use for these keys. Playwright's keys reach only the page. */
const RELOADS = /^F5$|^(Control|Meta|ControlOrMeta)\+(Shift\+)?(R|r|F5)$/;
/** Every page and frame gets a copy of the sound. */
const MAX_SOUND = 10 * 1024 * 1024;
/** What pages ask about a dropped file most. A picker finds the type itself. */
const FILE_TYPES = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', heic: 'image/heic',
  pdf: 'application/pdf', json: 'application/json', zip: 'application/zip', csv: 'text/csv', txt: 'text/plain', md: 'text/markdown', html: 'text/html',
  mp4: 'video/mp4', mov: 'video/quicktime', mp3: 'audio/mpeg', wav: 'audio/wav',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};
/** How many pictures `assertHidesPlace` gets at most, and how long it waits for more once there is one, in milliseconds. */
const MOST_PHOTOS = 80;
const PHOTO_REST = 1500;
/** How long `assertUploads` waits for the page to say something about a file, and how long it has to rest then, in milliseconds. */
const UPLOAD_TIME = 4_000;
const UPLOAD_REST = 1_000;
/** How long an answer that `assertRetries` loses waits before that, and how long the server may take for it, in milliseconds. */
const LOST_AFTER = 500;
const LOST_TIME = 30_000;
/** Whether a file field with this `accept` offers a file. True too where the kind of the file is not known. */
export function isAccepted(name, accept) {
  const kind = (ending) => FILE_TYPES[ending] ?? ending;
  const ending = extname(name).slice(1).toLowerCase();
  const type = FILE_TYPES[ending];
  return accept.toLowerCase().split(',').map((s) => s.trim()).filter(Boolean).some((wanted) => {
    if (wanted.startsWith('.')) return kind(wanted.slice(1)) === kind(ending);
    return wanted.startsWith('*') || !type || (wanted.endsWith('/*') ? type.startsWith(wanted.slice(0, -1)) : type === wanted);
  });
}
// A server can take a while to put an export together.
const DOWNLOAD_TIMEOUT = 30_000;
/** How long after a download started a new empty tab still counts as opened for it, in milliseconds. */
const TAB_AFTER_DOWNLOAD = 2_000;
const CONTROLS = ['button', 'link', 'textbox', 'searchbox', 'combobox', 'checkbox', 'radio', 'switch', 'slider', 'spinbutton', 'tab', 'menuitem'];
const STOP_TIMEOUT = 5_000;
/** How long a tap waits at most for the new tab that it opened, in milliseconds. */
const TAB_TIME = 10_000;
/** For `assertSendsOnce`, in milliseconds: how long after the first tap the second one comes, how long the page has to send something, and how long to look for a second time. */
const TWICE_GAP = 150;
const SENDING_TIME = 3_000;
/** For `assertServerChecks`: so many bytes of files at most go out once more with each wrong value. */
const MOST_BYTES = 10_000_000;
/** How long a reload takes to begin, or to ask, in milliseconds. */
const RELOAD_STARTS = 500;
/** How servers refuse who is not signed in: also 419 as in Laravel, 440 as in IIS, and 400 or 422 for a token that does not fit. */
const EXPIRED = [400, 401, 403, 404, 419, 422, 440];
/** For `assertSaves`: how long to look for one more request after an answer, in milliseconds. */
const SAVED_REST = 300;
const TWICE_TIME = 700;
/** How long typing waits for a field after a tap, and how long the pauses in one text are at most, in milliseconds. */
const FOCUS_TIME = 1_500;
/** How long a script that has just arrived may need to run. */
const SCRIPT_RUN_TIME = 100;
/** How long a field that takes no text may need to open up. */
const UNLOCK_TIME = 2_000;
/** How long a key waits after a tap for the field or dialog that the tap brings, in milliseconds. A page may well bring none. */
const KEY_FOCUS_TIME = 700;
const TYPING_TIME = 3_000;
/** A date, a time or both, in numbers. */
const DATE_TEXT = /^\d+([-/.: ]\d+)+( [ap]m)?\n?$/i;
/** What the browser says about a page that is just going away. */
const MOVING = /context was destroyed|navigat|has been closed|Target closed|Cannot find context|detached/i;
/** How long a tap waits at most for the page to react, in milliseconds. */
const REACTION_TIME = 200;
const INPUT_TIMEOUT = 15_000;
const DRAG_MOVES = 15;
/** How long a finger rests before it draws. Kits that wait before they drag take a quarter of a second, and a long press begins at half a second. */
const BOARD_GRIP_TIME = 300;
const DRAG_PAUSE = 16;
/** How far past its goal a drag goes before it settles there, as a hand does. */
const WOBBLE = 3;
const WHEEL_NOTCH = 100;
/** How often `assertBusy` gets an answer from the page before it says that a tap asks for nothing. */
const LEAST_LOOKS = 15;
const PAN_REST = 100;
// Chromium keeps moving after a finger that left at speed, and takes a tap in that time only as the sign to stop.
const GLIDE_TIME = 600;
// How long a page gets to hide what is private after somebody signed out, and how long nothing of it may appear.
const LEAVE_TIME = 5_000;
const SETTLE_TIME = 1_500;
const MAX_NOTES = 10;
/** A page can log errors without end. */
const MAX_ERRORS = 500;
/** How many requests `assertSent` can look back at. */
const MAX_SENT = 2_000;
// A page with many broken images must leave room for the dialogs and errors of the same step.
const MAX_LOADING_NOTES = 6;

const ADDRESS = /\b((?:https?|wss?):\/\/)(?:[^\s/?#@'"]*@)?([^\s?#'"]*)(?:[?#][^\s'"]*)?/gi;

/**
 * Addresses as a person reads them, so that typed text in them is recognized and hidden, and without what
 * follows `?` or `#`: sign-in tokens are often there, and reports can be public.
 */
const readable = (text) =>
  text.replace(ADDRESS, (_, scheme, rest) => {
    try {
      return scheme + decodeURIComponent(rest);
    } catch {
      return scheme + rest;
    }
  });

/** Whether this request opens a page, rather than something inside one. */
function opensPage(request) {
  if (!request.isNavigationRequest()) return false;
  try {
    return !request.frame().parentFrame();
  } catch {
    return true; // a popup that has no frame yet
  }
}

/** The tab that a request belongs to, or nothing for one of a service worker or of a tab that is just opening. */
function pageOf(request) {
  try {
    return request.frame().page();
  } catch {
    return undefined;
  }
}

/** What `work` finds, or `otherwise` when it fails or takes longer than this. */
async function soon(work, time, otherwise) {
  const stop = new AbortController();
  try {
    return await Promise.race([work, sleep(time, stop.signal).then(() => otherwise)]);
  } catch {
    return otherwise;
  } finally {
    stop.abort();
  }
}

/** An address for a report. Where a file lies on this computer is nobody's business. */
const placeOf = (address) => (address.startsWith('file:') ? basename(decoded(address)) : readable(address));

/** How much of an answer travelled, and how. Nothing for a request that got no answer. */
async function weigh(request) {
  const response = await request.response();
  if (!response) return undefined;
  const headers = response.headers();
  // An answer that `mock` gives does not travel, so the browser may know no size for it.
  const { responseBodySize } = await request.sizes().catch(() => ({}));
  const size = responseBodySize > 0 ? responseBodySize : (await response.body().catch(() => '')).length;
  return { address: request.url(), size, type: headers['content-type'] ?? '', packed: Boolean(headers['content-encoding']) };
}

/** What a server answered, if it is text and no design. */
async function textOf(request) {
  if (/^(image|media|font|stylesheet)$/.test(request.resourceType()) || request.url().startsWith('data:')) return undefined;
  const response = await request.response();
  if (!response) return { unread: true }; // it never came
  if ((response.status() >= 300 && response.status() < 400) || response.status() === 204) return undefined;
  const type = response.headers()['content-type'] ?? '';
  if (type && !/text|script|json|xml|form/i.test(type)) return undefined;
  return { address: placeOf(request.url()), text: await response.text() };
}

/** Whether a request can change something on a server. GraphQL also asks its questions with POST, and says which of them only read. */
export function changesServer(request) {
  if (/^(GET|HEAD|OPTIONS)$/i.test(request.method())) return false;
  try {
    const all = [JSON.parse(request.postData())].flat();
    return !all.length || !all.every(({ query }) => typeof query === 'string' && /^\s*(#[^\r\n]*[\r\n]\s*)*(query|fragment|\{)/.test(query) && !/\b(mutation|subscription)\b/.test(query));
  } catch {
    return true;
  }
}

/** An address as a person reads it. */
function decoded(address) {
  try {
    return decodeURI(address);
  } catch {
    return address; // a stray % sign
  }
}

/** What a server would say that this text is. */
const TYPES = {
  json: 'application/json', html: 'text/html; charset=utf-8', csv: 'text/csv; charset=utf-8', xml: 'application/xml', js: 'text/javascript', css: 'text/css; charset=utf-8',
  svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', pdf: 'application/pdf', mp3: 'audio/mpeg', wav: 'audio/wav', mp4: 'video/mp4', zip: 'application/zip',
};
function typeOf(text) {
  if (text.trimStart().startsWith('<')) return 'text/html; charset=utf-8';
  try {
    JSON.parse(text);
    return 'application/json';
  } catch {
    return 'text/plain; charset=utf-8';
  }
}

/** A weak phone network, with the numbers that Chrome's own tools use for "Slow 4G": bytes per second, and milliseconds. */
const SLOW = { downloadThroughput: 180_000, uploadThroughput: 84_375 };
const SLOW_START = 560;

const NOBODY = { username: '', password: '' };

/** The way to the web, on a computer that has only one. */
const proxy = () => (process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined);

/** `assertNoTracking` looks once the page asked for nothing this long, or after the longer time, in milliseconds. */
const QUIET_TIME = 1000;
const MAX_QUIET_WAIT = 8000;
/** How long the page and what belongs to it may take for `assertPreview` and `assertFindable`, each, in milliseconds. */
const STRANGER_TIME = 15_000;
/** The shorter side of the smallest tablets, in pixels. */
const SMALLEST_TABLET = 600;
/** How long each link may take to answer for `assertLinks`, in milliseconds. */
const LINK_TIME = 15_000;

/** A button looks pressed only from this long after the tap, in milliseconds. */
const PRESS_STARTS = 50;
/** How long a button can look pressed after a tap, in milliseconds. A page may hold it longer, and is not waited for. */
const PRESSED_TIME = 500;
/** The longest page that fits into one picture, in pixels. Chromium draws a longer one wrong. */
const MAX_PAGE = 16_000;
/** Runs in the page: a browser draws a tapped button as pressed for a moment, also when the page has answered already. */
async function untilReleased(most) {
  const until = performance.now() + most;
  // Without a doctype, ":active" alone finds links only.
  while (document.querySelector(':active:not(none)') && performance.now() < until) await new Promise((resolve) => setTimeout(resolve, 20));
}

const placeIn = (address) => new URL(address).host + new URL(address).pathname.replace(/\/$/, '');
/** Files that a link can open and that are no pages. */
const NO_PAGE = /\.(pdf|zip|gz|tgz|dmg|exe|apk|docx?|xlsx?|pptx?|csv|json|xml|rss|atom|txt|ics|png|jpe?g|gif|svg|webp|avif|ico|mp[34]|webm|js|css)$/i;
/** Whether a link leads to a page that can be opened without ending a session or changing something. */
const isPage = (link) => !NO_PAGE.test(new URL(link.address).pathname) && !isRisky(link);
const isSamePlace = (one, other) => placeIn(one) === placeIn(other);

/** How long `assertNoSecrets` waits until nothing loads any more, and then for the text of each answer, in milliseconds. */
const LOADS_TIME = 5_000;
const READ_TIME = 5_000;

/** How many times slower pages run after `cpu`. Lighthouse takes 4 for a usual phone. */
const PACES = { normal: 1, slow: 4, slowest: 8 };

/** How much of a sheet the margins take, 1 cm on each side, in pixels of a page. The page then gets some time to change for it. */
const MARGINS = 76;
const PRINT_TIME = 300;

/** How often `assertKeyboard` presses Tab. Longer lists repeat what came before. */
const MOST_STOPS = 200;
/** How long a page that scrolls gently gets to arrive at the control with the focus, in milliseconds. */
const SCROLL_REST = 600;
/** A page can draw itself anew for a contrast theme. So many screens of it are looked at, and so many controls of each with the focus. */
const THEME_REST = 200;
/** How long what goes out when somebody leaves a page is waited for. */
const SNOOP_END = 500;
const THEME_SCREENS = 6;
const MOST_FOCUSED = 40;

/** What sites call the cookie or the entry that holds the language which somebody chose, such as i18nextLng and NEXT_LOCALE. */
const LANGUAGE_NAME = /lang|locale|i18n|lng/i;

/** For `assertDialog`: how long the focus and the dialog have to get where they belong, in milliseconds, and how often Tab is pressed at most. */
const DIALOG_TIME = 1_000;
const DIALOG_STOPS = 60;
/** For `assertExplains`: how long the answer to a form has to stay the same, and how long that may take, in milliseconds. */
const ANSWER_REST = 400;
/** How many screens down pictures are looked for, how long each stays, and how long a picture may take, in milliseconds. Up to so many times its size, a picture still looks fine. */
const PICTURE_SCREENS = 30;
const PICTURE_REST = 60;
const PICTURE_TIME = 8_000;
const PICTURE_SOFT = 1.2;
/** How long a tooltip may take to come to rest or to go, and how the pointer goes to it: in so many steps, each so long, in milliseconds. */
const HOVER_REST = 500;
/** How long what opens may take to slide, in milliseconds. */
/** How long a page may take to rest once it was scrolled, in milliseconds. */
const TAP_ANSWER = 2_000;
/** How long the texts of a page stand still before `assertFonts` takes them, in milliseconds. */
const FONTS_REST = 1_000;
/** How long the page is watched before the first key, and after each, in milliseconds. */
const BEFORE_KEYS = 1_200;
const AFTER_KEY = 120;
/** How long `assertShortcuts` waits at most for a page with a clock to stand still, since it looks many times. */
const KEYS_REST = 3_000;
/** What goes by at once in the background, and how long an answer may take there, in milliseconds. */
const HIDDEN_STEP = 5_000;
const HIDDEN_ANSWER = 200;
/** One step of the time that passes while the server is down, in milliseconds, and after how many requests it is clear that the page does not wait. */
const DOWN_STEP = 1_000;
const FLOOD = 400;
/** How far a finger slides away from a button, in pixels: farther than any button that is only large. */
const SLIP_LENGTH = 150;
const OPEN_REST = 500;
/** How long a menu may take to follow a key, in milliseconds. */
const MENU_KEY_REST = 100;
/** How long a field gets to show the day that was chosen, and a calendar to open after a key, in milliseconds. */
const CHOICE_TIME = 1_000;
const KEY_TIME = 400;
/** How many times Tab may be pressed on the way to the days of a calendar. */
const CALENDAR_STOPS = 8;
/** How long a page may scroll to one of its parts, and how long it has to stand still then, in milliseconds. */
const JUMP_TIME = 2_500;
const JUMP_REST = 300;
const JUMP_SETTLE = 100;
/** How many links to parts of the page are followed, and how many of their addresses are opened as well. */
const MOST_JUMPS = 10;
const MOST_ADDRESSES = 5;
/** How long a list gets to move an entry after each key, in milliseconds. */
const KEY_REST = 250;
/** How long a carousel may take to follow a finger, in milliseconds. */
const FINGER_TIME = 1_000;
/** How long a carousel is watched before anybody touches it, in milliseconds. Most wait 3 to 5 seconds before they turn. */
const SLIDES_WATCH = 6_500;
/** How many hidden links of a carousel the keyboard is put on. */
const SLIDES_STOPS = 12;
/** What is typed into a tab to see whether it stays. */
const TAB_TEXT = 'tea';
const HOVER_STEPS = 8;
const HOVER_STEP_TIME = 10;
const ANSWER_TIME = 5_000;
/** For `assertTyping`: how long a page has to handle a letter, in milliseconds. */
const LETTER_TIME = 40;
/** What `assertShowsPassword` types. */
const PASSWORD_TEXT = 'Green-tea-42';
/** For `assertBrowserTranslates`: how long after a change new texts are translated, in milliseconds. */
const TRANSLATE_DELAY = 50;
/** For `assertBars`: how long a bar gets to slide away or to come back after the page scrolled, in milliseconds. */
/** How wide the window of a desktop is beside another one, and alone. */
const NARROW_WINDOW = 500;
const WIDE_WINDOW = 1280;
const BAR_REST = 350;
/** An address without what only tells caches apart. */
const plainAddress = (address) => address.split(/[?#]/)[0];
/** For `assertStepper`: how long an amount has to stay the same, how quickly people tap after each other, and how long the server takes meanwhile, in milliseconds. */
const AMOUNT_REST = 150;
const QUICK_GAP = 120;
const SLOW_ANSWER = 400;
/** For `assertLimits`: which limits of a text are tried, in letters, and how long a page may take to tell screen readers about it, in milliseconds. */
const LEAST_ROOM = 15;
const MOST_ROOM = 20_000;
const HEARD_TIME = 1_600;
/** For `assertPages`: how long a page that shows no entries has to stay so, and how long one may load, in milliseconds. */
const EMPTY_REST = 1_200;
const PAGE_TIME = 15_000;

/** What `look` finds in each frame that shows, with the places counted from the corner of the page. */
async function inFrames(page, look) {
  const lists = await Promise.all(
    page.frames().map(async (frame) => {
      const list = await look(frame);
      if (frame === page.mainFrame()) return list;
      const holder = await frame.frameElement();
      const box = await holder.boundingBox();
      if (!box) return undefined;
      const edge = await holder.evaluate((el) => ({ x: el.clientLeft, y: el.clientTop }));
      return { ...list, found: list.found.map((e) => ({ ...e, at: { x: e.at.x + box.x + edge.x, y: e.at.y + box.y + edge.y } })) };
    }),
  );
  return lists.filter(Boolean);
}

/** From the top of the page to its end. */
const inOrder = (lists) => lists.flatMap((list) => list.found).sort((a, b) => a.at.y - b.at.y || a.at.x - b.at.x);

/** The controls of this role in a frame that have no name, each with its tag as the page wrote it and where a tap would go. */
async function unnamedIn(frame, role) {
  const all = await frame.getByRole(role).elementHandles();
  if (!all.length) return [];
  const named = await frame.getByRole(role, { name: /\S/ }).elementHandles();
  const tags = await frame.evaluate(
    ([all, named]) =>
      all.map((el) => {
        if (named.includes(el)) return undefined;
        const own = ['id', 'name', 'class', 'type', 'href'].filter((name) => el.getAttribute(name));
        // What follows ? or # in an address can be private.
        return `<${[el.localName, ...own.map((name) => `${name}="${el.getAttribute(name).split(/[?#]/)[0].slice(0, 80)}"`)].join(' ')}>`;
      }),
    [all, named],
  );
  const found = await Promise.all(tags.map(async (tag, i) => tag && { role, tag, box: await all[i].boundingBox() }));
  return found.filter((e) => e?.box?.width > 0 && e.box.height > 0).map(({ box, ...e }) => ({ ...e, at: center(box) }));
}

/** Where a mail shows. No server has this name, and the page may load pictures from any. */
const MAIL_ADDRESS = 'http://mail.localhost/';
/** Each has a browser of their own, which takes memory. */
const MAX_PEOPLE = 5;
/** How much `textSize` enlarges a page. Android has the same sizes. */
const TEXT_SCALES = { normal: 1, large: 1.3, largest: 2 };
/** The step `vision` in the words of Chrome. */
const VISIONS = { 'no red': 'protanopia', 'no green': 'deuteranopia', 'no blue': 'tritanopia', 'no colors': 'achromatopsia', blurred: 'blurredVision', normal: 'none' };

/** The step `prefers` in the words of Playwright. */
const PREFERS = {
  'reduced motion': { reducedMotion: 'reduce' },
  'more contrast': { contrast: 'more' },
  'forced colors': { forcedColors: 'active' },
  nothing: { reducedMotion: 'no-preference', contrast: 'no-preference', forcedColors: 'none' },
};

/** How long a link of a mail gets to answer a program, and how long its page has to be quiet to be done, in milliseconds. */
const SCAN_TIME = 10_000;
const SCAN_REST = 700;

/** Whether a program of this computer takes connections on this port. Nothing is asked, since that alone can use up a link. */
const isListening = (port) =>
  Promise.any(['127.0.0.1', '::1'].map((host) => new Promise((done, failed) => {
    const socket = connect({ host, port, timeout: 1_000 });
    socket.once('connect', () => (socket.destroy(), done(true)));
    socket.once('timeout', () => (socket.destroy(), failed()));
    socket.once('error', failed);
  }))).catch(() => false);

/** The status of the newest page that this tab opened. */
function landedStatus(tab) {
  let status;
  tab.on('response', (response) => {
    if (response.request().isNavigationRequest() && response.frame() === tab.mainFrame()) status = response.status();
  });
  return () => status;
}

export class BrowserDriver {
  target = 'browser';
  /** The name of the person who uses this browser, and the driver of the one who was there first, if that is somebody else. */
  person;
  host;
  /** Who acts now, and everybody by name, in small letters. Only the driver that a flow began with keeps these. */
  front = this;
  #people = new Map();
  #stopped = false;
  #mailbox;
  #shownMails = 0;
  /** The newest mail that was opened, and the address under which it shows. */
  #openedMail;
  /** What to answer when the page asks something with `alert`, `confirm` or `prompt`. */
  dialogAnswer = 'dismiss';
  /** How long the next page may take to answer, in milliseconds. Most servers give up on a request sooner. */
  answerPatience = 60_000;
  #pages = [];
  #mayConflict = false;
  /** Whether a step ended the session, so that the server has to refuse what comes. */
  #isExpired = false;
  /** The questions of the browser while a step leaves a page, which then stays. */
  #leaving;
  #questions = 0;
  #ownTabs = new WeakSet();
  /** Whether a step opens tabs of its own, for `#aside`. They are not for the flow, and what goes wrong now is no fault of its page. */
  #isAside = false;
  #hasLogin = false;
  #asksNobody = false;
  /** Whether `assertWorksOffline` took the network away. */
  #isCut = false;
  #firstTab;
  #reloading = false;
  /** The field that got a date last, and what was typed. */
  #dated;
  /** Where a finger tapped, until the next text. */
  #tapped;
  /** Where the last tap went, until another input. It can have opened a list of options. */
  #listAt;
  /** What pages asked their servers for and still wait for. */
  #asked = new Set();
  /** Scripts that the page in front still loads, when the last one came, and whether the page had no input yet. */
  #scripts = new Set();
  #scriptAt = 0;
  #sharedWorkers = new Set();
  #untouched = false;
  /** The time that the flow set, as it is written there, and whether the open page was loaded with that clock. */
  #clock;
  #hasClock = false;
  /** What `cookie` and `localStorage` gave before the first page opened. A new window needs it again. */
  #given = { cookies: [], stored: [], session: undefined };
  /** The last requests that pages made, and those that an `assertSent` counted already. */
  #sent = [];
  #counted = new WeakSet();
  /** The addresses that told a service about the visitor, and when the last request of any kind began. */
  #trackers = new Set();
  #requestAt = 0;
  /** Tabs that a tap opened and that are still on their way. */
  #comingTabs = new Set();
  #notes = [];
  #errors = [];
  /** Whether the flow has opened a page, whose data a new window would lose. */
  #visited = false;
  #opening = false;
  /** When the last `open` began, and whether a step has used the page since. */
  #openedAt = 0;
  #used = false;
  /** When a tap or the Enter key last could have changed the page. */
  #touchedAt = 0;
  /** Until when the next key waits for the focus to move. */
  #keyWaits = 0;
  /** Tells the upload step that the page opened a picker of its own. */
  #uploading;
  /** Gets the next download, also one of a tab that opens for it. */
  #downloading;
  /** The last download and when it started, to know the empty tab that a link to a file can leave. */
  #lastDownload;
  /** How pages look for people with other settings, as `emulateMedia` takes it. */
  #media = {};
  /** How the person sees, in the words of Chrome, and what makes each page show that for as long as it lasts. */
  #vision = 'none';
  #visionSessions = new WeakMap();
  /** How many times slower than this computer pages run, and what makes each page do that for as long as it lasts. */
  #pace = 1;
  #paceSessions = new WeakMap();
  /** Resolves when the newest tab runs as slowly as the others. */
  #paceSet;
  /** After `rotate` or `textSize`. New tabs do not get the size by themselves. */
  #resized = false;
  #screen;
  #textScale = 1;
  /** Whether a step may have zoomed a page, so that a part of it can be off the screen. */
  #zoomed = false;
  #settings;
  /** What the camera shows and the microphone hears, and how to take back the script that says so in new pages. */
  #devices = {};
  #devicesScript;
  /** Answers that the flow gives instead of the server, the newest first. */
  #mocks = [];
  #answersSockets = false;
  #sockets = new Sockets({
    hear: (address, text) => this.#said(address, text),
    tell: (address) => this.#note(`the page connected to ${readable(address)}, which the socket step answers for`),
  });
  /** Who wants to know each message that a page sends through a socket. */
  #overhears;
  /** What was not sent, while nothing may change on a server. */
  #held;
  /** What a page sends by itself as soon as it opens, which `holdBack` can let through. */
  #usual;
  /** What makes Chromium load past the service workers of pages, for as long as they last. */
  #workerSessions = [];
  /** While the network is slow: `ended` resolves once it is not any more, and `sessions` keep Chromium slow. */
  #slow;
  #allowed = new Set();
  /** The requests that got one. */
  #mocked = new WeakSet();
  /** The connection to Chrome itself, for what Playwright has no function for. */
  #chrome;
  /** What a page shared last: its title, text, url and the names of its files. */
  #shared;
  /** The page that shows what was copied. */
  #clipboard;

  constructor({ device = 'Desktop Chrome', engine } = {}) {
    const name = nameIn(Object.keys(playwright.devices), device);
    if (!name) throw new UsageError(`unknown browser device "${device}". Try "iPhone 17", "Pixel 9" or "Desktop Chrome"`);
    this.profile = playwright.devices[name];
    this.engine = engine || this.profile.defaultBrowserType;
    if (!ENGINES.includes(this.engine)) throw new UsageError(`unknown engine "${this.engine}". Use ${ENGINES.join(', ')}`);
    this.device = `${name}, ${this.engine}`;
    this.name = name;
  }

  async start() {
    const executablePath = this.#executable();
    this.browser = await playwright[this.engine].launch({
      executablePath,
      args: this.engine === 'chromium' && this.profile.isMobile ? ONE_PROCESS : undefined,
      proxy: proxy(),
    });
    const { defaultBrowserType, ...profile } = this.profile;
    this.#settings = profile;
    // Firefox has no mobile mode and refuses the option.
    if (this.engine === 'firefox') delete profile.isMobile;
    // A full Chrome asks a person for the password of a site, or of a picture in a page, and the page never loads.
    // Playwright's own browser does not ask. An answer that the site refuses lets the page go on in both.
    if (executablePath && this.engine === 'chromium') {
      profile.httpCredentials = NOBODY;
      this.#asksNobody = true;
    }
    await this.#openContext();
    if (this.engine === 'chromium') await this.#watchTabs();
    this.#comingTabs.clear();
  }

  async #openContext() {
    this.context = await this.browser.newContext(this.#settings);
    await this.#lookInNewTabs();
    // Playwright gives Firefox a permission for the address that loaded last, which can be a frame of the page. Given
    // before anything loads, it counts for every address. A page still learns no location before the flow sets one.
    if (this.engine === 'firefox') await this.context.grantPermissions(['geolocation']);
    // Chrome asks whether it may open the other app, and takes no input while it does. Nobody can answer here.
    await this.context.addInitScript(keepOutOfApps, OTHER_APP);
    await this.context.addInitScript(declineQuestions, ASKED);
    if (this.engine === 'chromium') await this.context.addInitScript(pickHere, ASKED);
    if (this.engine === 'chromium') await this.context.addInitScript(stayOnPage);
    if (this.profile.hasTouch) await this.context.addInitScript(shareHere, SHARED);
    if (this.#mocks.length || this.#slow || this.#held) await this.#takeRequests();
    this.#answersSockets = false;
    await this.#answerSockets();
    if (this.#devicesScript) this.#devicesScript = await this.context.addInitScript(playDevices, this.#devices);
    // Follow links that open a new tab, and go back to the tab before when one closes, as a person would.
    this.context.on('page', (page) => {
      if (this.#isAside) return void this.#comingTabs.delete([...this.#comingTabs][0]);
      this.#receive(page).catch(() => {}); // it can be closed already
      if (Object.keys(this.#media).length) page.emulateMedia(this.#media).catch(() => {}); // it can be closed already
      if (this.#vision !== 'none') this.#showAsSeen(page).catch(() => {});
      if (this.#pace > 1) this.#paceSet = this.#setPace(page).catch(() => {}); // it can be closed already
      if (this.#resized) this.#turnTab(page).catch(() => {});
      if (this.#slow) this.#slowDown(page).catch(() => {});
      if (this.#held && this.engine === 'chromium') this.#passWorkers(page).catch(() => {});
      page.on('dialog', (dialog) => this.#answer(dialog).catch(() => {}));
      page.on('pageerror', (err) => this.#wrong(`error in the page: ${readable(String(err?.message ?? err))}`));
      if (Date.now() - this.#lastDownload?.at < TAB_AFTER_DOWNLOAD) this.#closeEmptyTabs();
      page.on('download', (download) => {
        this.#lastDownload = { download, at: Date.now() };
        if (this.#downloading) this.#downloading(download);
        else {
          this.#note(`the page started the download "${download.suggestedFilename()}"; the download step can check it`);
          this.#closeEmptyTabs();
        }
      });
      page.on('domcontentloaded', () => this.#seeReload(page).catch(() => {})); // it can go on to another page already
      page.on('filechooser', () => this.#uploading || this.#note(NO_FILE));
      page.on('close', () => (this.#pages = this.#pages.filter((p) => p !== page)));
    });
    // Heard from the whole browser, because a new tab can load before its own page is known here.
    this.context.on('console', (message) => this.#logged(message));
    this.context.on('response', (response) => this.#answered(response));
    this.context.on('requestfailed', (request) => this.#unanswered(request));
    this.#asked.clear();
    this.context.on('request', (request) => /^(fetch|xhr)$/.test(request.resourceType()) && this.#asked.add(request));
    this.#scripts.clear();
    this.context.on('request', (request) => this.#followScript(request));
    this.#trackers.clear();
    this.context.on('request', (request) => {
      if (this.#isAside) return;
      this.#requestAt = Date.now();
      if (this.#trackers.size < MAX_SENT && trackerOf(request.url())) this.#trackers.add(request.url());
    });
    this.context.on('request', (request) => {
      if (this.#isAside || /^data:|^blob:/.test(request.url())) return;
      this.#sent.push(request);
      if (this.#sent.length > MAX_SENT) this.#sent.shift();
    });
    this.context.on('page', (page) => page.on('websocket', (socket) => socket.on('framesent', ({ payload }) => this.#said(socket.url(), payload.toString()))));
    for (const end of ['requestfinished', 'requestfailed']) this.context.on(end, (request) => {
      this.#asked.delete(request);
      if (this.#scripts.delete(request)) this.#scriptAt = Date.now();
    });
    await this.#give();
    this.#firstTab = await this.context.newPage();
    if (this.#clock) await this.setClock(this.#clock);
    // A person's Chrome lets a "Copy" button work without asking. Playwright's own browser refuses it.
    if (this.engine === 'chromium') await this.#allow('clipboard-write');
    if (this.#settings.geolocation) await this.#allow('geolocation');
    for (const permission of this.#allowed) await this.#grant(permission);
  }

  /**
   * Put a new tab in front. One on a slow connection can arrive after the flow opened another page. It must not cover
   * that page, so a tab goes behind it when it started to load before the `open`.
   */
  async #receive(tab) {
    this.#comingTabs.delete([...this.#comingTabs][0]); // they arrive in order, but for rare cases
    const front = this.#pages.at(-1);
    const place = (behind) => {
      const others = this.#pages.filter((p) => p !== tab);
      const at = behind ? others.indexOf(front) : others.length;
      this.#pages = at < 0 ? [...others, tab] : others.toSpliced(at, 0, tab);
    };
    if (!front || !this.#openedAt) return place(false);
    // Until an input, only the page itself can have opened a new one, which can wait behind the page for the answer.
    place(!this.#used);
    const stop = new AbortController();
    const unknown = sleep(1_000, stop.signal).then(() => Infinity);
    const started = await Promise.race([tab.evaluate(() => performance.timeOrigin), unknown]).finally(() => stop.abort());
    if (this.#ownTabs.has(tab)) return; // the flow itself opened it
    const early = started < this.#openedAt;
    if (this.#pages.at(-1) === (early ? tab : front)) place(early);
  }

  /** A new tab of a turned phone, or after `textSize`, starts with the usual size. Changed while it loads, it can stay as wide as before, and so zoomed in. */
  async #turnTab(tab) {
    await tab.setViewportSize(this.#settings.viewport);
    if (!this.#hasFingers) return;
    await tab.waitForLoadState('domcontentloaded');
    if ((await tab.evaluate(() => visualViewport.scale)) < 1.01) return;
    const session = await this.context.newCDPSession(tab);
    await session.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 });
    await session.detach();
  }

  #followScript(request) {
    if (this.#isAside || request.serviceWorker()) return; // the second has no page
    const isPage = request.isNavigationRequest();
    if (!isPage && request.resourceType() !== 'script') return;
    try {
      if (request.frame().parentFrame()) return; // such as an ad
    } catch {
      // The first request of a new tab has no frame yet.
    }
    if (isPage) {
      this.#scripts.clear();
      this.#untouched = true;
    } else this.#scripts.add(request);
  }

  /** Whether a page that had no input yet still loads scripts. Until they ran, its buttons can show without doing anything. */
  isWakingUp() {
    // Nobody hears when the script of a shared worker has loaded, as MLflow uses one. The page does not wait for it either.
    const loading = [...this.#scripts].some((request) => !this.#sharedWorkers.has(request.url()));
    return this.#untouched && (loading || Date.now() - this.#scriptAt < SCRIPT_RUN_TIME);
  }

  /** A note on something that went wrong in the page, which `assertNoErrors` looks for as well. */
  #wrong(text, limit) {
    if (this.#isAside) return;
    this.#note(text, limit);
    if (this.#errors.length < MAX_ERRORS) this.#errors.push(text.replace(/\s+/g, ' '));
  }

  /** What went wrong in the page since the start or the last call. */
  takeErrors() {
    return this.#errors.splice(0);
  }

  #note(text, limit = MAX_NOTES) {
    // Whoever shows it cuts it, after typed text is hidden. Half of a typed text would not be recognized.
    const line = text.replace(/\s+/g, ' ');
    if (this.#notes.length < limit && !this.#notes.includes(line)) this.#notes.push(line);
  }

  #logged(message) {
    if (this.#isAside) return;
    if (message.text().startsWith(OTHER_APP)) {
      this.#note(`the page tried to open another app with a ${message.text().slice(OTHER_APP.length)} link, and no app is here`);
      return;
    }
    if (message.text().startsWith(SHARED)) {
      try {
        this.#shared = JSON.parse(message.text().slice(SHARED.length));
      } catch {
        return; // a page can log anything
      }
      this.#note(`the page shared its ${Object.keys(this.#shared).join(', ')}. An assertShared step can check it`);
      return;
    }
    if (message.text().startsWith(ASKED)) {
      const what = message.text().slice(ASKED.length);
      if (what === 'a file') {
        if (this.#uploading) return void this.#uploading();
        this.#note(NO_FILE);
        this.#answerPicker(message.page()).catch(() => {});
        return;
      }
      const device = /^a (camera|microphone)$/.exec(what)?.[1];
      if (device) this.#note(`the page asked for ${what}, and none is here; the ${device} step gives it one`);
      else this.#note(`the page asked for ${what}, and nobody is here to allow it${what === 'a passkey' ? '; the step "allow: passkeys" does' : ''}`);
      return;
    }
    // The browser logs every failed request as well, without saying which. Those have notes of their own.
    if (message.type() !== 'error' || /^Failed to load resource/.test(message.text())) return;
    this.#wrong(`the page logged an error: ${readable(message.text())}`, MAX_LOADING_NOTES);
  }

  #answered(response) {
    const request = response.request();
    if (response.status() < 400 || this.#mocked.has(request)) return;
    if (this.#mayConflict && [409, 412, 428].includes(response.status())) return; // the answer that the step hopes for
    if (this.#isExpired && EXPIRED.includes(response.status())) return;
    const answer = `answered ${response.status()} ${response.statusText()}`.trim();
    if (opensPage(request)) this.#wrong(`the server ${answer}`);
    else this.#wrong(`${request.method()} ${readable(request.url())} ${answer}`, MAX_LOADING_NOTES);
  }

  #unanswered(request) {
    const reason = request.failure()?.errorText ?? '';
    // Leaving a page stops what it was loading. An `open` that fails says so itself; a link that leads nowhere does not.
    if (/abort|cancel/i.test(reason) || (this.#opening && opensPage(request))) return;
    this.#wrong(`${request.method()} ${readable(request.url())} failed: ${reason}`, MAX_LOADING_NOTES);
  }

  /** The page sent this over a WebSocket. */
  #said(url, body) {
    this.#overhears?.(url, body);
    this.#sent.push({ message: { method: 'MESSAGE', url, short: `MESSAGE ${readable(url)}`, body, type: '', byScript: true } });
    if (this.#sent.length > MAX_SENT) this.#sent.shift();
  }

  /** What pages sent to servers, the oldest first. `count` takes a request out of the list. */
  sent() {
    return this.#sent
      .filter((request) => !this.#counted.has(request))
      .map((request) => request.message ? { ...request.message, count: () => this.#counted.add(request) } : ({
        method: request.method(),
        url: request.url(),
        short: `${request.method()} ${readable(request.url())}`,
        body: request.postDataBuffer()?.toString('utf8') ?? '',
        type: request.headers()['content-type'] ?? '',
        byScript: /^(fetch|xhr|ping|document|other)$/.test(request.resourceType()),
        count: () => this.#counted.add(request),
      }));
  }

  /** What the page did since the last call that a screenshot does not show. */
  takeNotes() {
    return this.#notes.splice(0);
  }

  async #answer(dialog) {
    if (this.#leaving && ['beforeunload', 'confirm'].includes(dialog.type())) {
      this.#leaving.push(dialog.type() === 'confirm' ? dialog.message() : '');
      return dialog.dismiss();
    }
    // Leaving a page is what the flow asked for.
    if (dialog.type() === 'beforeunload') return dialog.accept();
    this.#questions++;
    const accept = this.dialogAnswer === 'accept';
    this.#note(`the page showed the ${dialog.type()} "${dialog.message()}", answered with ${accept ? 'accept' : 'dismiss'}`);
    return accept ? dialog.accept(dialog.type() === 'prompt' ? dialog.defaultValue() : undefined) : dialog.dismiss();
  }

  get page() {
    const page = this.#pages.at(-1);
    if (!page) throw new Error('every page of the browser was closed');
    return page;
  }

  #executable() {
    const found = findBrowser(this.engine);
    if (!found) throw new UnavailableError(`${this.engine} is not installed. Run: ${COMMAND} setup ${this.engine}`);
    // Playwright knows better which of its own programs to start.
    return found === playwright[this.engine].executablePath() ? undefined : found;
  }

  async stop() {
    this.#stopped = true;
    await this.#mailbox?.stop();
    await Promise.all([this.browser, ...this.others().map((other) => other.browser)].map((browser) => browser?.close()));
  }

  /** Everybody whom `person` steps added. */
  others() {
    return [...this.#people.values()].filter((other) => other !== this);
  }

  /** The mails of everybody in the flow, once a `mail` step has begun to take them. */
  get mailbox() {
    return this.host ? this.host.mailbox : this.#mailbox;
  }

  /** Take the mails that an app sends to this port, beginning with none. */
  async takeMail(port) {
    if (this.host) return this.host.takeMail(port);
    await this.#mailbox?.stop();
    this.#mailbox = undefined;
    const box = new MailServer();
    await box.start(port);
    this.#mailbox = box;
  }

  /**
   * Open the link at this place as the programs do that look for dangerous ones in a mail: they ask for it without a session, and some open it
   * in a browser too. They press nothing. `{link, asked, visited}`, with what each of them got.
   */
  async scanLink(x, y, { scripts }) {
    const link = await this.page.evaluate(linkAt, { x, y });
    if (!link.isReal) return { link };
    const to = new URL(link.href, this.page.url()).href;
    const context = await this.browser.newContext({ ...this.#settings, ...this.#media, serviceWorkers: 'block', viewport: this.page.viewportSize() });
    try {
      const look = async () => {
        try {
          const answer = await context.request.get(to, { timeout: SCAN_TIME });
          const isPage = /html/i.test(answer.headers()['content-type'] ?? '');
          return { status: answer.status(), address: answer.url(), lines: isPage ? await this.page.evaluate(textsIn, await answer.text()) : [] };
        } catch (err) {
          return { error: err.message.split('\n')[0].replace(/^apiRequestContext\.get: /, ''), lines: [] };
        }
      };
      const asked = await look();
      // Some ask only whether there is something. Many frameworks run the same code for that.
      await context.request.head(to, { timeout: SCAN_TIME }).catch(() => {});
      await context.clearCookies();
      return { link, asked, visited: scripts ? await this.#visitAside(context, to) : undefined };
    } finally {
      await context.close();
    }
  }

  /** What a page shows once it rests, in a browser that has just this address. */
  async #visitAside(context, to) {
    const tab = await context.newPage();
    const open = new Set();
    let last = Date.now();
    tab.on('request', (request) => request.resourceType() !== 'eventsource' && open.add(request));
    for (const name of ['requestfinished', 'requestfailed']) {
      tab.on(name, (request) => {
        open.delete(request);
        last = Date.now();
      });
    }
    const status = landedStatus(tab);
    try {
      await tab.goto(to, { waitUntil: 'load', timeout: SCAN_TIME });
    } catch (err) {
      // A slow picture is no reason to stop, and neither is a file that comes in place of a page.
      if (tab.url() === 'about:blank') return { error: err.message.split('\n')[0].replace(/^page\.goto: /, ''), lines: [] };
    }
    for (const until = Date.now() + SCAN_TIME; Date.now() < until && (open.size || Date.now() - last < SCAN_REST); ) await sleep(50);
    const { lines } = await tab.evaluate(readLines).catch(() => ({ lines: [] }));
    return { status: status(), address: tab.url(), lines };
  }

  /**
   * Open the page again while the server says that the key of the session is over (401), until the page has asked for a new one. Nothing that
   * was refused reached the server, and the request for the new session does. `{refused, renewals, failed, before, after, moved}`.
   */
  async whileOutdated({ timeout, wait }) {
    const { page } = this;
    const address = page.url();
    await this.reload();
    const before = (await this.atRest({ timeout })).lines;
    const seen = { refused: [], renewals: [], failed: undefined };
    let isNew = false;
    let renewing;
    const nameOf = (request) => `${request.method()} ${readable(request.url().split(/[?#]/)[0])}`;
    const handler = async (route) => {
      const request = route.request();
      if (!isData(request) || request.method() === 'OPTIONS') return route.fallback().catch(() => {});
      if (isRenewal({ url: request.url(), method: request.method(), body: request.postData() })) {
        seen.renewals.push(nameOf(request));
        // All that the page asks for at once is refused before the new key is there, as on a slow line.
        await sleep(wait);
        // A page can ask again before this hears of the answer, so what comes from now on waits for it.
        renewing = request.response().then((answer) => {
          if (answer && answer.status() < 400) isNew = true;
          else seen.failed ??= answer?.status() ?? 'nothing';
        }, () => {});
        return route.fallback().catch(() => {});
      }
      const headers = await request.allHeaders().catch(() => ({}));
      await renewing;
      if (isNew || !(headers.authorization || headers.cookie)) return route.fallback().catch(() => {});
      seen.refused.push(nameOf(request));
      const origin = headers.origin ?? '*';
      return route.fulfill({
        status: 401,
        contentType: 'application/json',
        headers: { 'www-authenticate': 'Bearer error="invalid_token", error_description="The access token expired"', 'access-control-allow-origin': origin, ...(origin !== '*' && { 'access-control-allow-credentials': 'true' }) },
        body: JSON.stringify({ error: 'invalid_token', message: 'The access token expired' }),
      }).catch(() => {});
    };
    await holdBack(page, handler);
    try {
      await this.reload();
      const { lines } = await this.atRest({ timeout });
      const where = (url) => url.split(/[?#]/)[0];
      return { ...seen, before, after: lines, moved: where(page.url()) === where(address) ? undefined : readable(page.url()) };
    } finally {
      await page.unroute('**/*', handler).catch(() => {}); // the page can be closed
      await this.#react();
    }
  }

  /** Tap a link that leads to another page, in this tab or a new one, and say what came once it rests. */
  async tapAndLand(x, y, { timeout }) {
    const from = this.page.url();
    const seen = [];
    const note = (response) => response.request().isNavigationRequest() && seen.push(response);
    this.context.on('response', note);
    try {
      await this.tap(x, y);
      for (const until = Date.now() + timeout; this.page.url() === from || this.page.url() === 'about:blank'; await sleep(50)) {
        if (Date.now() > until) return { error: 'nothing opens after the tap', lines: [] };
      }
      const { lines } = await this.atRest({ timeout });
      // A new tab is not known yet when its first answer comes, so whose it was is asked only now.
      const own = seen.findLast((response) => response.frame() === this.page.mainFrame());
      return { status: own?.status(), address: this.page.url(), lines };
    } finally {
      this.context.off('response', note);
    }
  }

  /** Show a mail in a tab of its own, as people read it beside the app. */
  async openMail(mail) {
    const html = mail.page;
    const tab = this.hasOpened ? await this.context.newPage() : this.page;
    this.#ownTabs.add(tab);
    this.#pages = [...this.#pages.filter((p) => p !== tab), tab];
    const address = `${MAIL_ADDRESS}${++this.#shownMails}`;
    await tab.route(address, (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
    this.#openedMail = { address, mail };
    this.#openedAt = Date.now();
    await tab.goto(address, { waitUntil: 'load' });
  }

  /** The open mail, what its page holds on a small phone, and which servers of this computer it names although they do not answer. */
  async readMailHere() {
    const { address, mail } = this.#openedMail ?? {};
    if (!mail || this.page.url() !== address) throw new Error('no mail is open here. Open it with openMail before this step');
    const context = await this.browser.newContext({ ...this.#settings, ...this.#media, serviceWorkers: 'block', viewport: { width: PHONE_WIDTH, height: 667 }, screen: undefined });
    try {
      const tab = await context.newPage();
      await tab.route(address, (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: mail.page }));
      await tab.goto(address, { waitUntil: 'load', timeout: SCAN_TIME }).catch(() => {}); // a picture can be slow
      const parts = await tab.evaluate(readParts);
      const answers = await Promise.all(localServers(parts).map(async ({ host, port }) => !(await isListening(port)) && host));
      return { mail, parts, silent: answers.filter(Boolean) };
    } finally {
      await context.close();
    }
  }

  /** Whether the flow has begun to open a page here. */
  get hasOpened() {
    return this.#openedAt > 0;
  }

  /** Let this person act from here on. A new one gets a browser of their own. Returns whether they are new. */
  async become(name, { device } = {}) {
    if (this.host) return this.host.become(name, { device });
    const key = name.toLowerCase();
    // The browser that nobody has used yet belongs to the first name. Later, it belongs to "first".
    if (!this.#people.size) {
      this.person = this.hasOpened ? 'first' : name;
      this.#people.set(this.person.toLowerCase(), this);
    }
    const known = this.#people.get(key);
    const wanted = device && nameIn(Object.keys(playwright.devices), device);
    if (known) {
      if (device && wanted !== known.name) throw new UsageError(`${known.person} already has a ${known.name}. ${known === this ? 'Set the device of the first person for the whole flow' : 'Name the device where a person comes in, or give the new one another name'}`);
      this.front = known;
      return false;
    }
    if (this.#people.size === MAX_PEOPLE) throw new UsageError(`a flow has room for ${MAX_PEOPLE} people, and these are there already: ${[...this.#people.values()].map((p) => p.person).join(', ')}`);
    const other = new BrowserDriver({ device: device ?? this.name, engine: this.engine });
    other.person = name;
    other.host = this;
    await other.start();
    if (this.#stopped) {
      await other.stop();
      throw new CancelledError('cancelled');
    }
    this.#people.set(key, other);
    this.front = other;
    return true;
  }

  async install() {
    throw new Error('install works on ios and android only; use open for a browser');
  }

  async launch(url) {
    await this.open(url);
  }

  async open(url, { timeout = 30_000, login } = {}) {
    const address = toAddress(url);
    this.#hasClock = Boolean(this.#clock);
    // For this site only: a page can load things from others, which must not get the password. Those that ask for one
    // get the empty one.
    if (login) this.#hasLogin = true;
    if (login) await this.context.setHTTPCredentials([{ ...login, origin: new URL(address).origin }, NOBODY]);
    const { page } = this;
    if (this.#used) await this.#stopLoading(page); // what a tap just opened
    this.#opening = true;
    this.#openedAt = Date.now();
    this.#used = false;
    // A tab that an earlier tap opened can arrive only now. It must not cover the page that the flow asks for.
    const toFront = (frame) => {
      if (frame === page.mainFrame() && this.#pages.includes(page)) this.#pages = [...this.#pages.filter((p) => p !== page), page];
    };
    page.on('framenavigated', toFront);
    const goTo = (attempt = 1) =>
      page.goto(address, { waitUntil: 'load', timeout }).catch(async (err) => {
        // The page that a tap opened a moment ago arrives only now.
        if (!/interrupted by another navigation/.test(err.message) || attempt === 5) throw err;
        await sleep(200);
        return goTo(attempt + 1);
      });
    const opened = goTo().finally(() => {
      this.#opening = false;
      page.off('framenavigated', toFront);
    });
    const site = opened.then(() => (this.#visited = true));
    await site.catch(async (err) => {
      // Chromium still opens its error page after this, which would interrupt the next `open`.
      if (this.engine === 'chromium' && /net::/.test(err.message)) await page.waitForURL(/^chrome-error:/, { timeout: 1_000 }).catch(() => {});
      if (err.name === 'TimeoutError') await this.#stopLoading(page);
      if (UNTRUSTED.test(err.message) && isLocal(address)) {
        if (this.#visited) throw new Error(`the certificate of ${new URL(address).host} is not trusted. That is usual for a server of your own, and works when the flow opens it before any other site`, { cause: err });
        if (!this.#settings.ignoreHTTPSErrors) {
          this.#note('the certificate of this address is not trusted, which is usual for a server of your own. A visitor would see a warning');
          await this.#newWindow({ ignoreHTTPSErrors: true });
          return this.open(url, { timeout, login });
        }
      }
      if (isLocal(address) && REFUSED.test(err.message)) throw new Error(`nothing answers at ${new URL(address).host}. Start your app first, and check its port`, { cause: err });
      // The rest is a colored log for terminals.
      throw new Error(err.message.split('\nCall log:')[0], { cause: err });
    });
  }

  /** Send input to the page in front. Input that closes its own popup worked, although the browser reports the page as gone. */
  async #input(send, timeout = INPUT_TIMEOUT) {
    const page = this.page;
    this.#used = true;
    this.#untouched = false;
    this.#tapped = this.#listAt = undefined;
    const stop = new AbortController();
    const late = timeout && sleep(timeout, stop.signal).then(() => {
      throw new Error(`the browser took no input for ${timeout / 1000}s. A question of the browser itself, which no screenshot shows, can be the reason`);
    });
    try {
      await (late ? Promise.race([send(page), late]) : send(page));
    } catch (err) {
      if (!page.isClosed() || !this.#pages.some((p) => p !== page)) throw err;
    } finally {
      stop.abort();
    }
  }

  /** Bring the mouse there, as the first half of a click. Returns false on a phone, which has none. */
  async approach(x, y) {
    if (this.profile.hasTouch) return false;
    await this.#input((page) => page.mouse.move(x, y));
    return true;
  }

  /** Where a click or a touch at this place of the page goes. */
  async #spotOf(page, x, y) {
    if (!this.profile.hasTouch) return { x, y };
    // Safari's engine shows a page made for desktops smaller on a phone. It counts a touch on the glass, but the mouse on the page.
    const { scale, left, top } = this.engine === 'webkit' ? await page.evaluate(() => ({ scale: visualViewport.scale, left: visualViewport.offsetLeft, top: visualViewport.offsetTop })) : { ...(await this.#glass(page)), scale: 1 };
    return { x: (x - left) * scale, y: (y - top) * scale };
  }

  /** One click, or one touch on a phone. */
  #press(page, spot) {
    return this.profile.hasTouch ? page.touchscreen.tap(spot.x, spot.y) : page.mouse.click(spot.x, spot.y);
  }

  async tap(x, y) {
    // Asked before, because a page can move when a field gets the focus. Then something else lies there.
    const page = this.#pages.at(-1);
    const onSlider = page && (await Promise.race([focusSlider(page.mainFrame(), { x, y }, { isQuestion: true }).catch(() => {}), sleep(REACTION_TIME)]));
    await this.#input(async (page) => this.#press(page, await this.#spotOf(page, x, y)));
    await this.#react();
    this.#tapped = { x, y, onSlider: onSlider !== false };
    this.#listAt = { x, y };
    this.#keyWaits = this.#touchedAt + KEY_FOCUS_TIME;
  }

  /**
   * Tap something twice, as impatient people do, before the server has answered. The answer to the first tap waits meanwhile, and
   * what the second one sends again never reaches the server. Resolves to what was sent, and to what was sent `again`.
   */
  async tapTwice(x, y) {
    const { page } = this;
    const sent = [];
    const again = [];
    let isOver = false;
    let isLeaving = false;
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const watch = async (route) => {
      const request = route.request();
      const headers = request.headers();
      const one = { method: request.method(), address: request.url(), type: request.resourceType(), contentType: headers['content-type'], body: request.postDataBuffer()?.toString('latin1') ?? '' };
      if (isOver || !isSending(one)) return route.fallback();
      const what = { same: sameness(one), key: headers['idempotency-key'], short: `${one.method} ${readable(one.address)}` };
      const first = sent.find(({ same }) => same === what.same);
      // With the same key, the server knows that it is the same order.
      if (first && !(what.key && what.key === first.key)) {
        again.push(what.short);
        return route.abort('aborted');
      }
      if (!first) sent.push(what);
      if (request.isNavigationRequest()) isLeaving = true;
      await gate;
      return route.fallback();
    };
    // A page can give up a request that waits.
    const handler = (route) => watch(route).catch(() => {});
    await holdBack(page, handler);
    try {
      const target = await page.evaluateHandle(([left, top]) => document.elementFromPoint(left, top), [x, y]);
      const spot = await this.#spotOf(page, x, y);
      await this.#input((tab) => this.#press(tab, spot));
      await sleep(TWICE_GAP);
      // Something else can lie there by now, such as the button of a question that opened.
      // While a form is on its way, the page answers no questions, and still takes taps.
      const isThere = isLeaving || await target.evaluate((el, [left, top]) => {
        const now = document.elementFromPoint(left, top);
        return Boolean(now && el && (el === now || el.contains(now) || now.contains(el) || (now.localName === el.localName && now.textContent === el.textContent)));
      }, [x, y]).catch(() => false);
      if (isThere) await this.#input((tab) => this.#press(tab, spot));
      for (const started = Date.now(); !sent.length && Date.now() - started < SENDING_TIME; ) await sleep(50);
      if (sent.length) await sleep(TWICE_TIME);
      release();
      // Some pages keep the second one until the first is answered.
      if (sent.length && !again.length) await sleep(TWICE_TIME);
      return { sent: sent.map(({ short }) => short), again, isThere };
    } finally {
      isOver = true;
      release();
      await this.#react();
      await page.unroute('**/*', handler).catch(() => {}); // the page can be closed
    }
  }

  /** Let the answers to the first step arrive after those to the later ones, and tell what the page makes of them. */
  async answerLate(first, later) {
    const late = await answerLate(this.page, first, later);
    return { ...late, held: late.held.map(readable) };
  }

  /** Tap something and let what it asks the server for fail. Resolves to what failed and to what is wrong with the page after it. */
  async tapFailing(x, y, answer) {
    const { page } = this;
    const state = { failed: new Set() };
    const handler = (route) => failWith(state, answer)(route).catch(() => {}); // a page can give up a request that waits
    let spoke = false;
    const onDialog = () => { spoke = true; };
    const before = await this.place();
    const lines = await page.evaluate(readLines);
    const button = await page.evaluateHandle(([left, top]) => document.elementFromPoint(left, top)?.closest('button, input, a, [role=button]'), [x, y]);
    const isOff = () => button.evaluate((el) => Boolean(el?.isConnected && (el.disabled || el.ariaDisabled === 'true'))).catch(() => false);
    const wasOff = await isOff();
    page.on('dialog', onDialog);
    await holdBack(page, handler);
    try {
      await this.#input(async (tab) => this.#press(tab, await this.#spotOf(tab, x, y)));
      const seen = await watchAnswer(page, state, { before: lines, isOff: async () => !wasOff && (await isOff()) });
      const failed = [...state.failed].map(readable);
      if (state.isPlain || !failed.length) return { failed, isPlain: state.isPlain, said: [], problems: [] };
      const after = await this.place();
      return { failed, said: seen.said, spoke, leadsTo: isElsewhere(before, after) ? readable(after.address) : undefined, problems: judgeRefusal({ before, after, spoke, answer, ...seen }) };
    } finally {
      state.isOver = true;
      page.off('dialog', onDialog);
      await this.#react();
      await page.unroute('**/*', handler).catch(() => {}); // the page can be closed
    }
  }

  /** Tap something and answer no to what the page then asks people for. Resolves to what it `asked` for and to what it makes of the answer. */
  async tapAndRefuse(x, y, { waits }) {
    const { page } = this;
    const state = { failed: new Set() };
    const errors = [];
    let spoke = false;
    const onDialog = () => { spoke = true; };
    const onError = (err) => errors.push(String(err.message || err).split('\n')[0]);
    const before = await this.place();
    const lines = await page.evaluate(readLines);
    const button = await page.evaluateHandle(([left, top]) => {
      const el = document.elementFromPoint(left, top);
      return el?.closest('button, input, a, [role=button], [role=switch], [role=checkbox]') ?? el?.closest('label')?.control;
    }, [x, y]);
    const isOff = () => button.evaluate((el) => Boolean(el?.isConnected && (el.disabled || el.ariaDisabled === 'true'))).catch(() => false);
    const wasOff = await isOff();
    const wasOn = await button.evaluate(isOn);
    const questions = await page.evaluateHandle(holdQuestions);
    let askedAt;
    page.on('pageerror', onError);
    try {
      await this.#input(async (tab) => this.#press(tab, await this.#spotOf(tab, x, y)));
      const seen = await watchAnswer(page, state, {
        before: lines,
        isOff: async () => {
          for (const what of await questions.evaluate(askedFor).catch(() => [])) state.failed.add(what);
          if (state.failed.size && !state.answeredAt) {
            askedAt ??= Date.now();
            // Somebody reads the question first, and the page shows meanwhile that it waits.
            if (Date.now() - askedAt > waits) {
              errors.length = 0;
              page.on('dialog', onDialog);
              state.answeredAt = Date.now();
              await questions.evaluate(sayNo).catch(() => {});
            }
          }
          return !wasOff && (await isOff());
        },
      });
      const after = await this.place();
      return {
        ...seen,
        asked: [...state.failed],
        spoke,
        errors,
        moved: isElsewhere(before, after) ? readable(after.address) : undefined,
        hasNewField: after.fields.length > before.fields.length,
        isOn: !wasOn && (await button.evaluate(isOn).catch(() => false)),
      };
    } finally {
      page.off('dialog', onDialog);
      page.off('pageerror', onError);
      await questions.evaluate(leaveQuestions).catch(() => {}); // another page can be there
      await questions.dispose().catch(() => {});
      await button.dispose().catch(() => {});
      await this.#react();
    }
  }

  /**
   * Press Enter in each field that the button at this point sends, and keep what comes of it from the page and the server. Resolves to `tries`,
   * each with the `name` of the field, the `hits` in the page and what it `sent`, and whether the button `isOff`.
   */
  async enterInEach(x, y, { most, settles }) {
    const { page } = this;
    let sent = [];
    const handler = (route) => {
      const request = route.request();
      const isPage = request.isNavigationRequest() && request.frame() === page.mainFrame();
      if (!isPage && !(/^(fetch|xhr)$/.test(request.resourceType()) && !trackerOf(request.url()))) return route.fallback().catch(() => {});
      sent.push(`${request.method()} ${readable(request.url().split(/[?#]/)[0])}`);
      return (isPage ? route.fulfill({ status: 204 }) : route.abort('internetdisconnected')).catch(() => {}); // the page can have given it up
    };
    const form = await page.evaluateHandle(formAt, [x, y]);
    const { names, hasForm, isOff } = await form.evaluate(({ names, hasForm, isOff }) => ({ names, hasForm, isOff }));
    const tries = [];
    if (isOff) return { tries, hasForm, isOff };
    await holdBack(page, handler);
    try {
      for (let i = 0; i < Math.min(names.length, most); i++) {
        if (!(await form.evaluate((state, at) => state.arm(at), i))) continue; // what an Enter before did can have taken it away
        sent = [];
        await this.#input((tab) => tab.keyboard.press('Enter'));
        await sleep(settles);
        tries.push({ name: names[i], hits: await form.evaluate((state) => state.take()), sent });
      }
      return { tries, hasForm, isOff };
    } finally {
      await form.evaluate((state) => state.end()).catch(() => {}); // another page can be open
      await form.dispose().catch(() => {});
      await page.unroute('**/*', handler).catch(() => {}); // the page can be closed
      await this.#react();
    }
  }

  /**
   * Tap something while the server is slow: what the page asks it for goes out only after this time. Resolves to what it `asked` for, how long it took
   * until something `shows` that the page is at work, and whether something still moves once the answer is there. `isPlain` is a page that the browser loads.
   */
  async tapWhileSlow(x, y, { wait, begins, settles }) {
    const { page } = this;
    const asked = [];
    let isPlain = false;
    let release;
    const gate = new Promise((resolve) => (release = resolve));
    const handler = async (route) => {
      const request = route.request();
      if (request.isNavigationRequest() && request.frame() === page.mainFrame()) isPlain = true;
      else if (/^(fetch|xhr)$/.test(request.resourceType()) && request.method() !== 'OPTIONS') {
        asked.push({ name: `${request.method()} ${readable(request.url().split(/[?#]/)[0])}`, at: Date.now() });
        await gate;
      }
      return route.fallback().catch(() => {}); // the page can have given it up
    };
    const state = await page.evaluateHandle(beforeWaiting, [x, y]);
    const look = () => state.evaluate(waitingNow).catch(() => undefined); // another page can be on its way
    await holdBack(page, handler);
    try {
      await this.#input(async (tab) => this.#press(tab, await this.#spotOf(tab, x, y)));
      const tapped = Date.now();
      let shows, after;
      let looks = 0;
      // A page that stands still, or a busy machine, answers late, and then the time alone does not say that it asks for nothing.
      const isSilent = () => !asked.length && Date.now() - tapped > begins && looks >= LEAST_LOOKS;
      for (;;) {
        // A question of the browser's own keeps the page from doing anything else.
        shows = await look();
        looks++;
        after = Date.now() - tapped;
        if (isPlain || shows || (asked.length ? after > asked[0].at - tapped + wait : isSilent())) break;
        await sleep(50);
      }
      // What shows before the page asks can be the answer already, such as a dialog.
      for (; !isPlain && !asked.length && !isSilent(); looks++) {
        await look();
        await sleep(50);
      }
      release();
      if (isPlain || !asked.length) return { asked: asked.map(({ name }) => name), isPlain };
      await this.linesAtRest({ least: SAVED_REST });
      let still;
      if (shows?.what === 'moves') for (const until = Date.now() + settles; (still = await look())?.what === 'moves' && Date.now() < until; ) await sleep(200);
      return { asked: asked.map(({ name }) => name), isPlain, shows, after, still: still?.what === 'moves' ? still : undefined };
    } finally {
      release();
      await page.unroute('**/*', handler).catch(() => {}); // the page can be closed
      await state.dispose().catch(() => {});
      await this.#react();
    }
  }

  /**
   * Tap something while what the page then asks the server for goes out later by this time. Resolves to what it `asked` for, and to the `calls`
   * that browsers allow only right after a tap, each with how long `after` it they came. `settles` is how long they may take once the answer is there.
   */
  async tapForGesture(x, y, { wait, begins, settles }) {
    const { page } = this;
    const asked = [];
    let isPlain = false;
    let release;
    const gate = new Promise((resolve) => (release = resolve));
    const handler = async (route) => {
      const request = route.request();
      if (request.isNavigationRequest() && request.frame() === page.mainFrame()) isPlain = true;
      else if (/^(fetch|xhr)$/.test(request.resourceType()) && request.method() !== 'OPTIONS') {
        asked.push({ name: `${request.method()} ${readable(request.url().split(/[?#]/)[0])}`, at: Date.now() });
        await gate;
      }
      return route.fallback().catch(() => {}); // the page can have given it up
    };
    const state = await page.evaluateHandle(watchGestures);
    let calls = [];
    const look = async () => {
      calls = await state.evaluate(gesturesNow).catch(() => calls); // another page can be on its way
    };
    await holdBack(page, handler);
    try {
      await this.#input(async (tab) => this.#press(tab, await this.#spotOf(tab, x, y)));
      const tapped = Date.now();
      let released;
      for (;;) {
        await look();
        const now = Date.now();
        if (isPlain) break;
        if (asked.length && !released && now - asked[0].at > wait) {
          released = now;
          release();
        }
        // What came at once can be all there is, or the first of two.
        if (asked.length ? released && (calls.some(({ after }) => after > asked[0].at - tapped + wait / 2) || now - released > settles) : now - tapped > begins) break;
        await sleep(50);
      }
      return { asked: asked.map(({ name }) => name), calls, isPlain };
    } finally {
      release();
      await page.unroute('**/*', handler).catch(() => {}); // the page can be closed
      await state.evaluate(leaveGestures).catch(() => {});
      await state.dispose().catch(() => {});
      await this.#react();
    }
  }

  /**
   * Tap something that sends. The server gets it and answers, and the answer is lost on its way, as when a train enters a tunnel. Then `again`
   * sends it once more, with what the page made of the loss. Resolves to the `first` answer and to the `second` one, if something went out again.
   */
  async tapLosing(x, y, again) {
    const { page } = this;
    // `watchAnswer` waits longer once something failed.
    const state = { failed: new Set() };
    const answers = [];
    const nameOf = ({ method, address }) => `${method} ${address.split(/[?#]/)[0]}`;
    const watch = async (route) => {
      const request = route.request();
      const headers = request.headers();
      const one = { method: request.method(), address: request.url(), type: request.resourceType(), contentType: headers['content-type'], body: request.postDataBuffer()?.toString('latin1') ?? '' };
      if (state.isOver || !isSending(one) || (answers.length && nameOf(answers[0].one) !== nameOf(one))) return route.fallback();
      // A form without a script leaves the page, so nobody is there to send it again.
      if (request.isNavigationRequest()) {
        state.isPlain = true;
        return route.fulfill({ status: 204 });
      }
      const answer = { one, short: `${one.method} ${readable(one.address)}`, key: headers['idempotency-key'] };
      const isFirst = !answers.length;
      answers.push(answer);
      if (isFirst) state.failed.add(answer.short);
      const response = await route.fetch();
      Object.assign(answer, { status: response.status(), location: response.headers().location, body: await response.text() });
      if (!isFirst) return route.fulfill({ response });
      // Words such as "Sending" show before, and do not count as a message.
      await sleep(LOST_AFTER);
      state.answeredAt = Date.now();
      return route.abort('connectionreset');
    };
    const handler = (route) => watch(route).catch(() => route.abort().catch(() => {})); // a page can give up a request that waits
    let spoke = false;
    const onDialog = () => { spoke = true; };
    const before = await this.place();
    const lines = await page.evaluate(readLines);
    const button = await page.evaluateHandle(([left, top]) => document.elementFromPoint(left, top)?.closest('button, input, a, [role=button]'), [x, y]);
    const isOff = () => button.evaluate((el) => Boolean(el?.isConnected && (el.disabled || el.ariaDisabled === 'true'))).catch(() => false);
    const wasOff = await isOff();
    const come = async (count) => {
      for (const until = Date.now() + SENDING_TIME; answers.length < count && !state.isPlain && Date.now() < until; ) await sleep(50);
      for (const until = Date.now() + LOST_TIME; answers[count - 1] && answers[count - 1].body === undefined && Date.now() < until; ) await sleep(50);
    };
    page.on('dialog', onDialog);
    await holdBack(page, handler);
    try {
      await this.#input(async (tab) => this.#press(tab, await this.#spotOf(tab, x, y)));
      await come(1);
      const [first] = answers;
      if (state.isPlain || first?.body === undefined) return { isPlain: state.isPlain, sent: first?.short };
      if (isRefusal(first)) return { first, isRefused: true };
      const seen = await watchAnswer(page, state, { before: lines, isOff: async () => !wasOff && (await isOff()) });
      const after = await this.place();
      const byItself = answers.length > 1;
      const problems = byItself ? [] : judgeRefusal({ before, after, spoke, answer: 'none', ...seen });
      if (!byItself && !(await again({ problems, said: seen.said }))) return { first, problems, said: seen.said };
      await come(2);
      await this.#react();
      return { first, second: answers[1]?.body === undefined ? undefined : answers[1], problems, said: byItself ? [] : seen.said, byItself };
    } finally {
      state.isOver = true;
      page.off('dialog', onDialog);
      await page.unroute('**/*', handler).catch(() => {}); // the page can be closed
    }
  }

  /** Do something in a second tab of the same person, which is in front meanwhile. It closes after that, and the first one is in front again. */
  async beside(work) {
    const front = this.page;
    const kept = await this.#keptInTab();
    const tab = await this.context.newPage();
    this.#ownTabs.add(tab);
    this.#pages = [...this.#pages.filter((p) => p !== tab), tab];
    try {
      await this.#giveToTab(tab, kept);
      return await work();
    } finally {
      await tab.close().catch(() => {});
      this.#pages = [...this.#pages.filter((p) => p !== tab && p !== front), ...(front.isClosed() ? [] : [front])];
      if (!front.isClosed()) await front.bringToFront().catch(() => {});
    }
  }

  /** Whether the page asks before it deletes something, and where its button for yes is. */
  async yesButton(name, at) {
    return this.#answerOf((page) => page.evaluate(yesButton, { name, at }));
  }

  /** Say yes to the questions of the browser's own that come meanwhile. Resolves to how many there were. */
  async sayingYes(work) {
    const { dialogAnswer } = this;
    this.dialogAnswer = 'accept';
    const before = this.#questions;
    try {
      await work();
      return this.#questions - before;
    } finally {
      this.dialogAnswer = dialogAnswer;
    }
  }

  /** What stands in the fields of this page, or of the form that the button at this place sends. */
  async fieldsNow(at, { show } = {}) {
    return this.#answerOfNext((page) => page.evaluate(savedFields, { at, show }));
  }

  /** Tap a button that saves something, and wait for the answers to what it sends. Resolves to what was `sent`, and what a server `refused`. */
  async tapSaving(x, y, how) {
    return this.whileSaving(() => this.tap(x, y), how);
  }

  /** Do something that saves, and wait for the answers to what it sends. `within` is how long it may take to send something. */
  async whileSaving(work, { timeout, mayConflict = false, within = SENDING_TIME }) {
    const { page } = this;
    this.#mayConflict = mayConflict;
    const sent = [];
    const watch = (request) => {
      if (/^https?:/.test(request.url()) && changesServer(request) && request.resourceType() !== 'ping' && !trackerOf(request.url())) sent.push(request);
    };
    page.on('request', watch);
    try {
      await work();
      for (const started = Date.now(); !sent.length && Date.now() - started < within; ) await sleep(50);
      const refused = [];
      // Some forms save one thing after the other.
      for (let i = 0, until = Date.now() + timeout; i < sent.length && Date.now() < until; i++) {
        const answer = await Promise.race([sent[i].response(), new Promise((resolve) => setTimeout(resolve, until - Date.now()).unref())]).catch(() => undefined);
        const line = `${sent[i].method()} ${readable(sent[i].url())}`;
        if (!answer) refused.push(`${line} got no answer`);
        else if (answer.status() >= 400) refused.push(`${line} answered ${answer.status()}`);
        await sleep(SAVED_REST);
      }
      await this.#react();
      return { sent: sent.length, refused };
    } finally {
      this.#mayConflict = false;
      page.off('request', watch);
    }
  }

  /**
   * Do something after the session ended, as it does by itself when a form was open for long: its cookies are gone, and requests go out without
   * their keys. `bringBack` afterwards gives the old session back.
   */
  async withoutSession(work, { bringBack }) {
    const { page } = this;
    const cookies = await this.context.cookies();
    // A token against forged requests lives longer than the session, and so does a note that somebody closed a banner.
    const others = cookies.filter(({ name }) => !/csrf|xsrf/i.test(name));
    const keys = others.filter(({ name, httpOnly }) => httpOnly || /sess|sid$|auth|token|jwt|login|remember/i.test(name));
    const ended = keys.length ? keys : others;
    const handler = async (route) => {
      const headers = route.request().headers();
      const open = withoutKeys(headers);
      await route.fallback(Object.keys(open).length < Object.keys(headers).length ? { headers: open } : undefined).catch(() => {}); // the page can be closed
    };
    this.#isExpired = true;
    await holdBack(page, handler);
    try {
      for (const { name, domain, path } of ended) await this.context.clearCookies({ name, domain, path });
      return await work();
    } finally {
      await page.unroute('**/*', handler).catch(() => {}); // the page can be closed
      if (bringBack()) await this.context.addCookies(ended).catch(() => {});
      this.#isExpired = false;
    }
  }

  /** Whether a page sets out for this host during the work, which gets a function that tells so at any time. */
  async leadsTo(host, work) {
    let isThere = false;
    const look = (request) => {
      if (request.isNavigationRequest() && new URL(request.url()).hostname === host) isThere = true;
    };
    this.context.on('request', look);
    try {
      await work(() => isThere);
      return isThere;
    } finally {
      this.context.off('request', look);
    }
  }

  /** Do something that leaves the page. Resolves to what it asked in a dialog of the browser, and then the page stays. Browsers use words of their own for the first kind, so that one is empty. */
  async leaving(work) {
    const asked = [];
    this.#leaving = asked;
    try {
      await work();
      await this.#react();
      return asked;
    } catch (err) {
      if (asked.length) return asked; // what was to come did not, since the page stays
      throw err;
    } finally {
      this.#leaving = undefined;
    }
  }

  /** Reload as a person does, who can say no to it. */
  async tryReload() {
    await this.page.evaluate(() => setTimeout(() => location.reload()));
    await sleep(RELOAD_STARTS);
  }

  openDialogs() {
    return this.#answerOfNext((page) => page.evaluate(openDialogs));
  }

  /** Whether the page asks for a password. */
  asksToSignIn() {
    return this.#answerOfNext((page) => page.evaluate(asksPassword));
  }

  /**
   * Tap a button that sends a form. Before that goes out, its server gets the same with one wrong value at a time, `with` more of them by the
   * names of their fields, and `to` a server of another site if the form goes there. Resolves to what the server did with each.
   */
  async tapWrong(x, y, { with: given, to }) {
    const { page } = this;
    const { fields, unknown } = await page.evaluate(rulesOf, { at: [x, y], given });
    const rules = fields.flatMap(({ wrong, ...field }) => wrong.map((one) => ({ ...field, right: field.value, ...one })));
    const found = { fields: fields.length, unknown, rules: rules.length, tried: [], strangers: [], unsent: [], left: 0, right: { error: 'no answer came' } };
    if (!fields.length || unknown.length || !rules.length) return found;
    const files = await page.evaluate(chosenFiles, MOST_BYTES).catch(() => []);
    let request;
    let settle;
    const settled = new Promise((resolve) => { settle = resolve; });
    const { send, leave } = await this.#stranger();
    const tryAll = async (asked, body) => {
      const { 'content-length': _, ...headers } = await asked.allHeaders();
      const tries = rules.map((rule) => ({ ...rule, parts: partsFor({ ...rule, value: rule.right }, body.parts) }));
      found.unsent = [...new Set(tries.filter(({ parts }) => !parts.length).map(({ label }) => label))];
      const sendable = tries.filter(({ parts }) => parts.length);
      found.left = Math.max(0, sendable.length - MOST_WRONG);
      for (const one of sendable.slice(0, MOST_WRONG)) {
        // With the same key, the server would only repeat its last answer.
        const own = Object.fromEntries(Object.entries(headers).filter(([name]) => !name.startsWith(':')).map(([name, value]) => [name, name === 'idempotency-key' ? randomUUID() : value]));
        const answer = await send(asked.url(), { method: asked.method(), headers: own, body: body.write(new Map(one.parts.map((part) => [part, one.value]))) });
        found.tried.push({ ...one, answer });
        if (answer.status === 429) break;
      }
    };
    const watch = async (route) => {
      const asked = route.request();
      const address = asked.url();
      if (request || !/^https?:/.test(address) || trackerOf(address) || !changesServer(asked)) return route.fallback();
      const body = readBody(asked.postDataBuffer() ?? '', asked.headers()['content-type']);
      if (!body || !fields.some((field) => field.value && partsFor(field, body.parts).length)) return route.fallback();
      if (!isSameSite(address, page.url()) && !(to && address.includes(to))) {
        found.strangers.push(new URL(address).host);
        return route.fallback();
      }
      request = asked;
      found.sent = `${asked.method()} ${readable(address)}`;
      found.isMocked = this.#mocks.some((mock) => mock.isOwn && mock.left && decoded(address).includes(mock.address) && (!mock.method || mock.method === asked.method()));
      // Whatever goes wrong here, the form of the flow still has to go out. It does so when this function ends.
      found.isUnread = body.fill?.(files) === false;
      if (!found.isMocked && !found.isUnread) await tryAll(asked, body).catch(() => {});
      settle();
      return route.fallback();
    };
    const handler = (route) => watch(route).catch(() => {}); // a page can give up a request that waits
    await holdBack(page, handler);
    try {
      await this.#input(async (tab) => this.#press(tab, await this.#spotOf(tab, x, y)));
      for (const started = Date.now(); !request && Date.now() - started < SENDING_TIME; ) await sleep(50);
      if (request) {
        await settled;
        const response = await Promise.race([request.response(), new Promise((resolve) => setTimeout(resolve, STRANGER_TIME).unref())]).catch(() => undefined);
        const isPlain = response && (response.status() < 300 || response.status() >= 400);
        if (response) found.right = { status: response.status(), location: response.headers().location, text: isPlain ? await response.text().catch(() => '') : '' };
      }
      await this.#react();
    } finally {
      await page.unroute('**/*', handler).catch(() => {}); // the page can be closed
      await leave();
    }
    const { right } = found;
    found.isTaken = hasTaken(right);
    found.tried = found.tried.map(({ answer, ...one }) => ({ ...one, status: answer.status, verdict: found.isTaken ? judgeAnswer(answer, right, one) : 'unclear' }));
    return found;
  }

  /**
   * Tap something that changes something on the server. It gets that `times` at the same moment, and once more after that. The page sees one
   * answer, of a request that was taken if there is one. Resolves to the `answers` and the `late` one.
   */
  async tapAtOnce(x, y, { times, to }) {
    const { page } = this;
    const found = { strangers: [], answers: [] };
    let request;
    let settle;
    const settled = new Promise((resolve) => { settle = resolve; });
    const { send, leave } = await this.#stranger();
    const sendAll = async (route, asked) => {
      const headers = Object.fromEntries(Object.entries(await asked.allHeaders()).filter(([name]) => !name.startsWith(':') && name !== 'content-length'));
      const body = asked.postDataBuffer() ?? undefined;
      // Two people, or one with two tabs, have keys of their own.
      const one = () => send(asked.url(), { method: asked.method(), headers: { ...headers, ...(headers['idempotency-key'] && { 'idempotency-key': randomUUID() }) }, body });
      // With a connection that is open already, all of them arrive at the same moment.
      await Promise.all(Array.from({ length: times }, () => send(new URL('/favicon.ico', asked.url()).href, { method: 'HEAD', headers: {} })));
      found.answers = await Promise.all(Array.from({ length: times }, one));
      found.late = await one();
      const shown = bestOf(found.answers, found.late);
      if (!shown) return route.abort();
      const { 'content-length': _, 'content-encoding': __, 'transfer-encoding': ___, location, ...rest } = shown.headers;
      if (!location || shown.status < 300 || shown.status >= 400) return route.fulfill({ status: shown.status, headers: rest, body: shown.text });
      // A route cannot lead on, so a page does.
      const place = new URL(location, asked.url()).href.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
      return route.fulfill({ status: 200, headers: { ...rest, 'content-type': 'text/html' }, body: `<!doctype html><meta http-equiv="refresh" content="0;url=${place}">` });
    };
    const handler = async (route) => {
      const asked = route.request();
      const address = asked.url();
      if (request || !/^https?:/.test(address) || trackerOf(address) || !changesServer(asked)) return route.fallback().catch(() => {});
      if (!isSameSite(address, page.url()) && !(to && address.includes(to))) {
        found.strangers.push(new URL(address).host);
        return route.fallback().catch(() => {});
      }
      request = asked;
      found.sent = `${asked.method()} ${readable(address)}`;
      found.isMocked = this.#mocks.some((mock) => mock.isOwn && mock.left && decoded(address).includes(mock.address) && (!mock.method || mock.method === asked.method()));
      // Chromium gives out a form with files without them.
      found.isUnread = /^multipart\/form-data/i.test(asked.headers()['content-type'] ?? '') && /filename="[^"]/.test(asked.postData() ?? '');
      try {
        await (found.isMocked || found.isUnread ? route.fallback() : sendAll(route, asked));
      } catch {
        await route.fallback().catch(() => {}); // the page can have given it up
      }
      settle();
    };
    await holdBack(page, handler);
    try {
      await this.#input(async (tab) => this.#press(tab, await this.#spotOf(tab, x, y)));
      for (const started = Date.now(); !request && Date.now() - started < SENDING_TIME; ) await sleep(50);
      if (request) await settled;
      await this.#react();
      return found;
    } finally {
      await page.unroute('**/*', handler).catch(() => {}); // the page can be closed
      await leave();
    }
  }

  /** The options of the list that the last tap opened. It is the browser's own, so no page shows them. */
  async openOptions() {
    if (!this.#listAt) return [];
    return optionsAt(this.page.mainFrame(), this.#listAt).catch(() => []); // the page can go away meanwhile
  }

  async pick(option) {
    const { x, y } = this.#listAt;
    await this.select(x, y, option);
  }

  /** Let the page react to a tap. One that sends a form does so a moment later, and the next step would still use the page before. */
  async #react() {
    this.#touchedAt = Date.now();
    const page = this.#pages.at(-1);
    if (page) await Promise.race([page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 30))).catch(() => {}), sleep(REACTION_TIME)]);
    await this.#checkDate();
    // Until its server answers, a new tab is not known here, and the next step would still use the page before.
    for (const started = Date.now(); this.#comingTabs.size && Date.now() - started < TAB_TIME; ) await sleep(20);
    this.#comingTabs.clear();
    // On a busy machine, the first scripts of the new tab would still run at full speed.
    if (this.#paceSet) {
      const stop = new AbortController();
      await Promise.race([this.#paceSet, sleep(TAB_TIME, stop.signal).catch(() => {})]);
      stop.abort();
      this.#paceSet = undefined;
    }
  }

  #forgetDate() {
    this.#dated?.field.dispose().catch(() => {});
    this.#dated = undefined;
  }

  /** Some fields read a date only when the focus leaves them, or with the Enter key, and make another day of one in an order that they do not know. */
  async #checkDate({ stays = false } = {}) {
    if (!this.#dated) return;
    const { field, text } = this.#dated;
    const look = (el, stays) => {
      if (el.getRootNode().activeElement === el && !stays) return null;
      if (!el.isConnected) return {};
      // Atlaskit empties the field and writes the date before it.
      const drawn = el.value ? [] : [...(el.parentElement?.parentElement?.children ?? [])].filter((e) => !e.children.length && !/placeholder/.test(e.id) && /\d/.test(e.textContent));
      return { value: el.value || (drawn.length === 1 ? drawn[0].textContent : ''), isRefused: el.ariaInvalid === 'true' };
    };
    const now = await Promise.race([field.evaluate(look, stays).catch(() => ({})), sleep(REACTION_TIME)]);
    if (!now) return;
    const shows = isOtherDay(now.value ?? '', text) ? `now shows ${now.value}` : now.value === text && now.isRefused ? 'says that it is not valid' : '';
    if (stays && !shows) return;
    this.#forgetDate();
    if (shows) this.#note(`the field that got the date ${text} ${shows}. Write the date in the order that this field shows`);
  }

  /** Hear of new tabs at once, and not only when they have something to show. Only Chromium tells. */
  async #watchTabs() {
    const session = await this.browser.newBrowserCDPSession();
    session.on('Target.targetCreated', ({ targetInfo }) => {
      if (targetInfo.type === 'page') this.#comingTabs.add(targetInfo.targetId);
      if (targetInfo.type === 'shared_worker') this.#sharedWorkers.add(targetInfo.url);
    });
    session.on('Target.targetDestroyed', ({ targetId }) => this.#comingTabs.delete(targetId));
    await session.send('Target.setDiscoverTargets', { discover: true });
  }

  async doubleTap(x, y) {
    await this.#input(async (page) => {
      // In the other engines two touches are no double click, which is what most pages listen to.
      if (!this.#hasFingers) return page.mouse.dblclick(x, y, { delay: 50 }); // Flutter takes two clicks less than 40 ms apart for one
      const { left, top } = await this.#glass(page);
      const session = await this.context.newCDPSession(page);
      const finger = fingerOn(page, session);
      const touch = (type, ...touchPoints) => finger.send({ type, touchPoints });
      // A page that is busy with the first tap answers late, and a finger does not wait for that.
      const tap = () => Promise.all([touch('touchStart', { x: x - left, y: y - top }), touch('touchEnd')]);
      const first = tap();
      // A browser that is busy itself would pass on both at once. It answers this as soon as it took the first, whatever the page does.
      await session.send('Browser.getVersion');
      const second = sleep(DOUBLE_TAP_GAP).then(tap);
      await Promise.all([first, second]);
      await finger.leave();
      this.#zoomed = true; // which is what a page made for desktops does then
    });
  }

  /** Point at something without clicking, which opens the menus of many desktop pages. */
  async hover(x, y) {
    if (!(await this.approach(x, y))) throw new Error('a phone has no mouse to point with. Tap instead, or use a desktop such as "Desktop Chrome"');
  }

  /**
   * Point at this place from afar, and look at what comes up. Resolves to its `text` and its place, and to whether it stays while the pointer goes to it,
   * goes away on Escape and comes with the focus of the keyboard too. Without a text nothing came up, and `title` is what the browser itself would show.
   */
  async tryHover(x, y, { timeout }) {
    const { page } = this;
    const leave = async () => {
      await page.mouse.move(1, 1);
      await sleep(HOVER_REST);
    };
    await leave();
    const state = await page.evaluateHandle(beforeHover, [x, y]);
    const now = () => state.evaluate(hoverNow);
    /** Resolves to what shows once it is `there`, or to nothing once it is gone. */
    const wait = async (isThere, within, text) => {
      for (const until = Date.now() + within; ; await sleep(50)) {
        const one = (await now()).find((each) => text === undefined || each.text === text);
        if (Boolean(one) === isThere || Date.now() > until) return one;
      }
    };
    const point = () => page.mouse.move(x, y, { steps: 5 });
    try {
      const { title, hasStop } = await state.evaluate(({ title, stop }) => ({ title, hasStop: Boolean(stop) }));
      await point();
      if (!(await wait(true, timeout))) return { title };
      await sleep(HOVER_REST); // it can slide in, and load what it says
      const [first] = await now();
      if (!first) return { title, flashes: true };
      const { text, box, beyond, covers } = first;
      const size = page.viewportSize();
      const inside = (from, to, at) => Math.round(Math.min(Math.max(at, from + Math.min(4, (to - from) / 2)), to - Math.min(4, (to - from) / 2)));
      const to = { x: inside(Math.max(box.left, 0), Math.min(box.right, size.width), x), y: inside(Math.max(box.top, 0), Math.min(box.bottom, size.height), y) };
      for (let n = 1; n <= HOVER_STEPS; n++) {
        await page.mouse.move(x + ((to.x - x) * n) / HOVER_STEPS, y + ((to.y - y) * n) / HOVER_STEPS);
        await sleep(HOVER_STEP_TIME);
      }
      await sleep(HOVER_REST);
      const stays = (await now()).some((each) => each.text === text);

      let closes = true;
      if (covers) {
        await leave();
        await wait(false, timeout, text);
        await point();
        if (await wait(true, timeout, text)) {
          await page.keyboard.press('Escape');
          closes = !(await wait(false, HOVER_REST * 2, text));
        }
      }
      await leave();
      await wait(false, timeout, text);
      let focuses = false;
      if (hasStop) {
        // Pages tell the keyboard from a click by the last key.
        await page.keyboard.press('Tab');
        await state.evaluate(({ stop }) => {
          stop.blur();
          stop.focus();
        });
        focuses = Boolean(await wait(true, timeout, text));
        if (!focuses && (await state.evaluate(({ stop }) => stop.hasAttribute('aria-haspopup') || stop.hasAttribute('aria-expanded')))) {
          // A menu opens with a key, so that nobody has to go through it.
          for (const key of ['Enter', 'ArrowDown']) {
            if (await state.evaluate(({ stop }) => stop.matches('a[href]')) && key === 'Enter') continue;
            await page.keyboard.press(key);
            if ((focuses = Boolean(await wait(true, HOVER_REST * 2, text)))) break;
          }
          if (focuses) await page.keyboard.press('Escape');
        }
        await state.evaluate(({ stop }) => stop.blur());
      }
      return { title, text, beyond, stays, closes, hasStop, focuses };
    } finally {
      await state.dispose().catch(() => {});
    }
  }

  /**
   * Open and close what the control at this place opens, with taps and then with the keyboard. Resolves to nothing if nothing opens. `open` and
   * `closed` are what shows then, `closes` tells whether a second tap closes it, and `opensByKey` whether a key opens it.
   */
  async tryExpanding(x, y, { timeout }) {
    const { page } = this;
    const address = page.url();
    const state = await page.evaluateHandle(beforeExpand, [x, y]);
    const leaves = () => new Error('the tap leads to another page, so nothing opens on this one');
    const now = (how) => state.evaluate(expandNow, how).catch((err) => { throw MOVING.test(err.message) ? leaves() : err; });
    const wait = async (isDone) => {
      for (const until = Date.now() + timeout; ; await sleep(50)) {
        if (page.url() !== address) throw leaves();
        const one = await now();
        if (!isDone(one) && Date.now() < until) continue;
        await sleep(OPEN_REST);
        return now();
      }
    };
    const isOpen = ({ texts }) => texts.length > 0;
    const act = async (work, isDone) => {
      await work();
      return wait(isDone);
    };
    const tap = async () => {
      const at = await now();
      if (!at.isGone) await this.tap(at.x, at.y);
    };
    try {
      let closed = await now({ mark: true });
      let open = await act(tap, (one) => isOpen(one) || one.gone > 0);
      if (!isOpen(open) && open.gone) {
        // It was open already.
        closed = await now({ mark: true });
        open = await act(tap, isOpen);
      }
      if (!isOpen(open)) return undefined;
      const hasStop = await state.evaluate(({ hasStop: has }) => has);
      const after = open.isGone ? open : await act(tap, (one) => one.isGone || !isOpen(one));
      if (after.isGone) return { open, closed, hasStop, isGone: true };
      if (isOpen(after)) return { open, closed, after, hasStop, closes: false };
      let opensByKey = false;
      if (hasStop) {
        for (const key of ['Enter', 'Space']) {
          await now({ focus: true });
          opensByKey = isOpen(await act(() => page.keyboard.press(key), isOpen));
          if (opensByKey) break;
        }
      }
      return { open, closed, after, hasStop, closes: true, opensByKey };
    } finally {
      await state.dispose().catch(() => {}); // the page can be another one
    }
  }

  /**
   * Follow the switch at this place. `now` tells how it is, `turn` does something and tells whether it is the other way then and whether that
   * was sent to the server or kept in the browser. With `byLooks`, what it says about itself does not count.
   */
  async switchHere(x, y, { timeout, byLooks }) {
    const { page } = this;
    // With a mouse, it looks different as soon as that is over it.
    if (!this.profile.hasTouch) await this.hover(x, y);
    const state = await page.evaluateHandle(switchAt, [x, y]);
    const now = (how) => state.evaluate(switchNow, how).catch((err) => { throw MOVING.test(err.message) ? new Error('the tap leads to another page, so this is no switch') : err; });
    const turn = async (work) => {
      const before = await now();
      const from = this.#sent.length;
      const last = this.#sent.at(-1);
      await work();
      let after = await now();
      const isOther = (one) => one.isGone || (byLooks || before.on === undefined ? one.looks !== before.looks || one.name !== before.name : one.on !== before.on);
      for (const until = Date.now() + timeout; !isOther(after) && Date.now() < until; after = await now()) await sleep(50);
      await sleep(OPEN_REST); // it can slide, and a request can wait for a second tap
      for (const until = Date.now() + ANSWER_TIME; this.loading() && Date.now() < until; ) await sleep(50);
      const sent = this.#sent.slice(last === this.#sent[from - 1] ? from : this.#sent.lastIndexOf(last) + 1).filter((request) => changesServer(request) && !trackerOf(request.url()));
      // Where a finger was, some paint a circle that fades.
      for (let last = await now(), until = Date.now() + timeout; ; last = after) {
        await sleep(OPEN_REST / 2);
        after = await now();
        if (after.looks === last.looks || Date.now() > until) break;
      }
      return { before, after, isTurned: isOther(after), looksOther: after.looks !== before.looks, isSent: sent.length > 0, isKept: after.kept !== before.kept };
    };
    return { now, turn, tap: () => turn(() => this.tap(x, y)), press: (key) => turn(() => page.keyboard.press(key)), end: () => state.dispose().catch(() => {}) };
  }

  /**
   * Type into each password field that has a button to show it, and show and hide the text with a tap and with the keyboard. No form goes out
   * meanwhile, and what stood in the fields is there again afterwards. Resolves to how each was after every step.
   */
  async tryShowingPasswords({ most, timeout }) {
    const { page } = this;
    const fields = await page.evaluateHandle(passwordFields);
    const forms = await page.evaluateHandle(watchForms);
    try {
      const all = await fields.evaluate((list) => list.map(({ eye, text, before }) => ({ text, before, hasEye: Boolean(eye) })));
      const tried = [];
      for (const [i, { text, before, hasEye }] of all.entries()) {
        if (!hasEye || tried.length === most) continue;
        const now = (how) => page.evaluate(passwordNow, { fields, i, ...how });
        const turn = async (work) => {
          const first = await now();
          await work();
          let after = await now();
          for (const until = Date.now() + timeout; !after.isGone && after.isOpen === first.isOpen && Date.now() < until; after = await now()) await sleep(50);
          return { ...after, isTurned: after.isOpen !== first.isOpen };
        };
        const tap = () =>
          turn(async () => {
            const { at } = await now({ bring: true });
            await this.tap(at.x, at.y);
          });
        await now({ focus: 'el' });
        await page.keyboard.type(PASSWORD_TEXT);
        const closed = await now();
        const open = await tap();
        const { sent, refused } = await forms.evaluate(({ seen }) => ({ ...seen }));
        let byKey, shut;
        if (open.isTurned) {
          await now({ focus: 'eye' });
          if ((await now()).eye.hasFocus) byKey = await turn(() => page.keyboard.press(open.eye.isLink ? 'Enter' : 'Space'));
          shut = byKey?.isTurned ? byKey : await tap();
        }
        if (!open.isGone) {
          await now({ focus: 'el' });
          if (before) await page.keyboard.insertText(before);
          else await page.keyboard.press('Delete');
        }
        await forms.evaluate(({ seen }) => Object.assign(seen, { sent: 0, refused: 0 }));
        tried.push({ text, typed: PASSWORD_TEXT, closed, open, byKey, shut, sent, refused });
      }
      return { tried, count: all.length };
    } finally {
      await forms.evaluate(({ end }) => end()).catch(() => {}); // the page can be another one
      for (const one of [fields, forms]) await one.dispose().catch(() => {});
    }
  }

  /** Does this while the browser stops trackers and ads, and resolves to what it stopped, the errors of the scripts of the page and the error that ended the work. */
  async withBlocker(own, work) {
    const { page } = this;
    const stopped = new Set();
    const handler = (route) => {
      const name = stoppedBy(route.request().url(), own);
      if (!name || (route.request().isNavigationRequest() && route.request().frame() === page.mainFrame())) return route.fallback().catch(() => {}); // a page can give up a request that waits
      stopped.add(name);
      return route.abort('blockedbyclient').catch(() => {});
    };
    const before = this.takeErrors();
    await holdBack(page, handler);
    let error;
    try {
      await work();
    } catch (err) {
      error = err;
    } finally {
      await page.unroute('**/*', handler).catch(() => {}); // the page can be closed
    }
    const errors = this.takeErrors();
    this.#errors.push(...before);
    return { stopped: [...stopped], errors, error };
  }

  /** Does this while the browser keeps nothing for the page, and resolves to whether the page asked for it, the errors of its scripts and the error that ended the work. */
  async withoutStorage(how, work) {
    const before = this.takeErrors();
    const script = await this.page.addInitScript(failStorage, how);
    let error;
    try {
      await work();
    } catch (err) {
      error = err;
    } finally {
      await script.dispose().catch(() => {}); // the page can be closed
    }
    const isAsked = await this.page.evaluate(askedStorage).catch(() => false);
    const errors = this.takeErrors();
    this.#errors.push(...before);
    return { isAsked, errors, error };
  }

  /**
   * Does this, and resolves to what the site itself answered to its scripts and forms meanwhile: for each request its method, address, status, text,
   * where it leads to, and how long the server took for it in milliseconds.
   */
  async withAnswers(work) {
    const { page } = this;
    const asked = [];
    const onRequest = (request) => {
      const isForm = request.isNavigationRequest() && request.method() !== 'GET';
      if ((isForm || /^(fetch|xhr)$/.test(request.resourceType())) && isSameSite(request.url(), page.url())) asked.push(request);
    };
    page.on('request', onRequest);
    try {
      await work();
    } finally {
      page.off('request', onRequest);
    }
    const read = async (request) => {
      const response = await Promise.race([request.response().catch(() => null), sleep(1000)]);
      if (!response) return undefined;
      const body = request.isNavigationRequest() ? '' : await Promise.race([response.text().catch(() => ''), sleep(1000, undefined)]);
      const { requestStart, responseStart } = request.timing();
      return { method: request.method(), url: request.url(), status: response.status(), body: body ?? '', leadsTo: response.headers().location, took: responseStart - requestStart };
    };
    return (await Promise.all(asked.map(read))).filter(Boolean);
  }

  /** Does this, and resolves to the files with scripts and with styles that the page loaded meanwhile, by their address, and the errors of its scripts. */
  async withFiles(work) {
    const { page } = this;
    const files = { script: new Map(), stylesheet: new Map() };
    const before = this.takeErrors();
    const onResponse = (response) => {
      files[response.request().resourceType()]?.set(response.url(), response.text().catch(() => '')); // a page can go on before all of it came
    };
    page.on('response', onResponse);
    try {
      await work();
    } finally {
      page.off('response', onResponse);
    }
    const errors = this.takeErrors();
    this.#errors.push(...before, ...errors);
    const read = async (some) => new Map(await Promise.all([...some].map(async ([address, text]) => [address, await text])));
    return { scripts: await read(files.script), styles: await read(files.stylesheet), errors };
  }

  /**
   * Does this as in an older browser, which lacks these objects and functions, cannot read these files and does not know this `news` in `styles`.
   * Resolves to the errors of the scripts of the page, the error that ended the work and the names of the styles that were left out.
   */
  async asOldBrowser({ unreadable, styles, news, ...old }, work) {
    const { page } = this;
    const before = this.takeErrors();
    const script = await page.addInitScript(makeOld, old);
    const inPage = await page.addInitScript({ content: `(${makeOldStyles})(${oldStyles}, ${JSON.stringify(news)})` });
    const gone = new Set();
    const older = new Map();
    for (const [address, css] of styles) {
      const read = oldStyles(css, news);
      for (const name of read.gone) gone.add(name);
      if (read.css !== css) older.set(address, read.css);
    }
    const hasOlder = (url) => older.has(url.href);
    const answerOlder = (route) => route.fulfill({ contentType: 'text/css; charset=utf-8', headers: { 'access-control-allow-origin': '*' }, body: older.get(route.request().url()) }).catch(() => {}); // the page can be gone
    if (older.size) await page.route(hasOlder, answerOlder);
    const isUnreadable = (url) => unreadable.has(url.href);
    const refuse = (route) => route.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: "throw new SyntaxError('this browser cannot read the file')" }).catch(() => {}); // the page can be gone
    if (unreadable.size) await page.route(isUnreadable, refuse);
    let error;
    try {
      await work();
    } catch (err) {
      error = err;
    } finally {
      await script.dispose().catch(() => {}); // the page can be closed
      await inPage.dispose().catch(() => {});
      if (unreadable.size) await page.unroute(isUnreadable, refuse).catch(() => {});
      if (older.size) await page.unroute(hasOlder, answerOlder).catch(() => {});
    }
    for (const name of await page.evaluate(lostStyles).catch(() => [])) gone.add(name);
    const errors = this.takeErrors();
    this.#errors.push(...before);
    return { errors, error, gone: [...gone] };
  }

  /**
   * Does this on a device whose clock is off by this many milliseconds, and puts back what sites keep in the browser. Resolves to the errors
   * of the scripts of the page and the error that ended the work.
   */
  async withClockOff(by, work) {
    const { page } = this;
    const before = this.takeErrors();
    const kept = await this.context.storageState({ indexedDB: true }).catch(() => this.context.storageState());
    const ofTab = await page.evaluate(() => [location.origin, { ...sessionStorage }]).catch(() => undefined); // a file may keep nothing
    const script = by ? await page.addInitScript(shiftClock, by) : undefined;
    let error;
    try {
      await work();
    } catch (err) {
      error = err;
    } finally {
      await script?.dispose().catch(() => {}); // the page can be closed
      if (ofTab) await page.evaluate(([origin, items]) => { if (location.origin === origin) { sessionStorage.clear(); for (const [name, value] of Object.entries(items)) sessionStorage.setItem(name, value); } }, ofTab).catch(() => {});
      await page.goto('about:blank').catch(() => {});
      await this.context.setStorageState(kept).catch(() => {});
    }
    const errors = this.takeErrors();
    this.#errors.push(...before);
    return { errors, error };
  }

  /**
   * Does `open`, translates the page as Chrome does, and then does `work`. Resolves to how many texts were translated, or `no`, the errors of the
   * scripts of the page since then and the error that ended the work.
   */
  async whileTranslated(open, work) {
    await open();
    const before = this.takeErrors();
    const count = await this.page.evaluate(translatePage, { delay: TRANSLATE_DELAY });
    if (count === 'no') {
      this.#errors.push(...before);
      return { count, errors: [] };
    }
    const script = await this.page.addInitScript(translatePage, { isLater: true, delay: TRANSLATE_DELAY });
    let error;
    try {
      await work();
    } catch (err) {
      error = err;
    } finally {
      await script.dispose().catch(() => {}); // the page can be closed
    }
    const errors = this.takeErrors();
    this.#errors.push(...before);
    return { count, errors, error };
  }

  /** What lies under the edge of a phone's screen while its browser shows an address bar as high as this. Resolves to nothing on a desktop. */
  async fullHeightHere(bar) {
    return this.#hasFingers ? this.page.evaluate(fullHeightNow, bar) : undefined;
  }

  /** What keeps the page from scrolling when the finger or the wheel is over it. */
  async trapsHere() {
    if (this.engine !== 'chromium') throw new UsageError(`assertScrolls works in Chromium only, and this is ${this.engine}`);
    const { page } = this;
    const isPhone = this.profile.hasTouch;
    // Beside a narrower one there is room for a thumb, and for a mouse even more.
    const seen = await page.evaluate(findTraps, { wide: isPhone ? 0.85 : 0.5, high: 0.4, most: 6 });
    const traps = [];
    let tried = 0;
    try {
      for (const [i, one] of (seen.isLocked ? [] : seen.names).entries()) {
        let moved;
        // Once more where nothing moved: the first stroke can come while a map still loads.
        for (let time = 0; time < 2 && !moved; time++) {
          const at = await page.evaluate(bringTrap, i);
          if (!at?.isFree) break;
          await sleep(REACTION_TIME);
          const way = at.isDown ? -1 : 1;
          if (isPhone) await this.#slide({ x: at.x, y: at.y - way * at.reach }, { x: at.x, y: at.y + way * at.reach });
          else await this.#wheel(at, { x: 0, y: at.isDown ? 200 : -200 });
          await sleep(300);
          moved = Math.abs((await page.evaluate(standsNow)) - at.before) > 15;
        }
        if (moved === undefined) continue;
        tried++;
        if (!moved) traps.push(one);
      }
    } finally {
      await page.evaluate(leaveTraps).catch(() => {}); // it can have gone on to another page
    }
    return { ...seen, traps, tried, isPhone };
  }

  /** What people get who copy numbers, codes and texts of the page, up to `most` of them. */
  async selects(most) {
    return this.page.evaluate(selectHere, most);
  }

  /** The links that call or write to somebody, and the numbers that are none. */
  async contactsHere() {
    return this.page.evaluate(contactsNow);
  }

  /** What lies under the camera and the home bar of a phone, upright and sideways. Nothing for a computer. */
  async notchHere() {
    const { page } = this;
    if (!this.#hasFingers) return undefined;
    if (this.engine !== 'chromium') throw new UsageError(`${this.engine} cannot pretend to have a camera in its screen. Use device: Pixel 9 for assertNotch`);
    const { isWhole, isTranslucent } = await page.evaluate(wholeScreen);
    if (!isWhole) return { isWhole, seen: [] };
    const session = await this.context.newCDPSession(page);
    const scroll = async (how) => {
      const state = await page.evaluate(scrollPage, how);
      await sleep(BAR_REST);
      return state;
    };
    const look = async (how, room) => {
      const insets = { top: 0, bottom: 0, left: 0, right: 0, ...room };
      await session.send('Emulation.setSafeAreaInsetsOverride', { insets });
      const { places } = await scroll({ to: 'start' });
      const start = await page.evaluate(underNotch, { insets, sides: ['top', 'left', 'right'] });
      for (let tries = 0, length = -1; tries < 4; tries++) {
        const now = await scroll({ to: 'end' });
        if (now.length === length) break;
        length = now.length;
      }
      const end = await page.evaluate(underNotch, { insets, sides: ['bottom'] });
      await scroll({ to: 'was', was: places });
      return { how, found: [...start, ...end], insets };
    };
    const screen = this.#screen;
    const { width, height } = screen ?? this.profile.viewport;
    const [long, short] = [Math.max(width, height), Math.min(width, height)];
    const seen = [];
    try {
      for (const [how, size, room] of [['upright', { width: short, height: long }, { ...UPRIGHT, top: isTranslucent ? UPRIGHT.top : 0 }], ['sideways', { width: long, height: short }, SIDEWAYS]]) {
        this.#screen = size;
        await this.#resize();
        seen.push(await look(how, room));
      }
    } finally {
      await session.send('Emulation.setSafeAreaInsetsOverride', { insets: {} }).catch(() => {});
      await session.detach().catch(() => {});
      this.#screen = screen;
      await this.#resize();
    }
    return { isWhole, seen };
  }

  /** What bars that stay in their place hide at the start and the end of the page, and how much they leave free, as it is, with the phone held sideways and with the largest text. */
  async barsHere() {
    const { page } = this;
    const scroll = async (how) => {
      const state = await page.evaluate(scrollPage, how);
      await sleep(BAR_REST); // some bars slide away or come back
      return state;
    };
    const look = async () => {
      const { places } = await scroll({ to: 'middle' });
      const middle = await page.evaluate(barsNow);
      let end;
      for (let tries = 0, length = -1; tries < 4 && !end; tries++) {
        const now = await scroll({ to: 'end' });
        // A list that loads more each time has no end.
        if (now.length === length) end = await page.evaluate(barsNow);
        length = now.length;
      }
      await scroll({ to: 'start' });
      const start = await page.evaluate(barsNow);
      await scroll({ to: 'was', was: places });
      return { free: middle.free, height: middle.height, bars: middle.bars, end: end?.hidden.filter(({ side }) => side === 'bottom') ?? [], start: start.hidden.filter(({ side }) => side === 'top') };
    };
    const [screen, scale] = [this.#screen, this.#textScale];
    const { width, height } = screen ?? this.profile.viewport;
    const seen = [{ how: 'now', ...(await look()) }];
    try {
      if (this.profile.hasTouch && height > width) {
        this.#screen = { width: height, height: width };
        await this.#resize();
        seen.push({ how: 'sideways', ...(await look()) });
        this.#screen = screen;
      }
      if (scale === 1) {
        this.#textScale = TEXT_SCALES.largest;
        await this.#resize();
        seen.push({ how: 'large', ...(await look()) });
      }
    } finally {
      [this.#screen, this.#textScale] = [screen, scale];
      await this.#resize();
    }
    return seen;
  }

  /**
   * What is wrong with the page where it is laid out from right to left. One in such a language is looked at as it is, and another one is turned
   * and compared with how it was, and then turned back.
   */
  async rightToLeftHere() {
    const { page } = this;
    const now = await page.evaluate(directionNow);
    if (now.direction === 'rtl') return { ...now, found: await page.evaluate(slipsNow) };
    if (now.isRight) return { ...now, found: [] };
    const before = await page.evaluateHandle(sidesNow);
    const was = await page.evaluate(turnPage, { turn: true });
    try {
      await sleep(BAR_REST); // things can glide to the other side
      await this.linesAtRest();
      const turned = await page.evaluate(directionNow);
      return { ...turned, isTurned: true, found: turned.direction === 'rtl' ? await page.evaluate(sidesNow, { before }) : [] };
    } finally {
      await page.evaluate(turnPage, { turn: false, was }).catch(() => {});
      await before.dispose().catch(() => {});
    }
  }

  /**
   * What goes missing in the contrast themes of Windows, screen by screen: each part of the page is compared with how it looks without one,
   * as it is, as if it was not chosen, and as if it had the focus of the keyboard. Nothing is tapped.
   */
  async highContrastHere() {
    if (this.engine !== 'chromium') throw new UsageError(`${this.engine} cannot show a page as this step needs it. Use Chromium for assertHighContrast`);
    const { page } = this;
    const session = await this.context.newCDPSession(page);
    const { x, y: start, view, height } = await page.evaluate(() => ({ x: scrollX, y: scrollY, view: innerHeight, height: document.scrollingElement.scrollHeight }));
    const goTo = (left, top) => page.evaluate(([left, top]) => (scrollTo({ left, top, behavior: 'instant' }), new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(scrollY))))), [left, top]);
    const wear = async (media) => {
      await page.emulateMedia(media);
      await sleep(THEME_REST);
    };
    const plain = { colorScheme: 'light', ...this.#media, forcedColors: 'none' };
    const picture = async () => readPicture(await page.screenshot({ scale: 'css', animations: 'disabled', timeout: INPUT_TIMEOUT }), 'the screenshot');
    const things = await page.evaluateHandle(partsHere);
    const infos = await things.evaluate((all) => all.map(({ name, tag, kind }) => ({ name, tag, kind })));
    const found = new Map();
    const judged = new Set();
    /** Draws the focus of the keyboard on all of them at once. No script of the page hears of it. */
    const focus = async (nodes, isOn) => {
      for (const nodeId of nodes) await session.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: isOn ? ['focus', 'focus-visible'] : [] }).catch(() => {});
    };
    const look = async ({ flips, nodes }) => {
      const seen = { places: await things.evaluate(placesOf), still: await picture() };
      if (flips) {
        await things.evaluate(flipAll);
        seen.flipped = await picture().finally(() => things.evaluate(flipAll, true));
      }
      if (nodes.size) {
        await focus(nodes.values(), true);
        seen.focused = await picture().finally(() => focus(nodes.values(), false));
      }
      return seen;
    };
    try {
      await session.send('DOM.enable');
      await session.send('CSS.enable');
      for (let screen = 0; screen < THEME_SCREENS && screen * view < height; screen++) {
        await wear(plain);
        await goTo(0, screen * view);
        const places = await things.evaluate(placesOf);
        const here = infos.map((_, i) => i).filter((i) => places[i] && !judged.has(i));
        if (!here.length) continue;
        for (const i of here) judged.add(i);
        const nodes = new Map();
        const { root } = await session.send('DOM.getDocument', { depth: -1, pierce: true });
        await things.evaluate((all, some) => some.forEach((i) => all[i].el.setAttribute('data-open-simulator', i)), here);
        for (const i of here.filter((i) => infos[i].kind === 'control').slice(0, MOST_FOCUSED)) {
          const { nodeId } = await session.send('DOM.querySelector', { nodeId: root.nodeId, selector: `[data-open-simulator="${i}"]` }).catch(() => ({}));
          if (nodeId) nodes.set(i, nodeId);
        }
        await things.evaluate((all) => all.forEach(({ el }) => el.removeAttribute('data-open-simulator')));
        const flips = here.some((i) => places[i].flips);
        const usual = await look({ flips, nodes });
        const again = await picture();
        for (const colorScheme of ['dark', 'light']) {
          await wear({ ...plain, forcedColors: 'active', colorScheme });
          const themed = await look({ flips, nodes });
          for (const i of here) {
            const [was, is] = [usual.places[i], themed.places[i]];
            if (!was || !is) continue;
            const note = async (what) => {
              const key = `${i} ${what}`;
              if (!found.has(key)) found.set(key, { ...infos[i], what, in: [], ...(what === 'gone' && (await things.evaluate(drawnBy, i))) });
              found.get(key).in.push(colorScheme);
            };
            const isField = infos[i].kind === 'field';
            const before = isField ? standsOut(usual.still, was.box, { edge: 3 }) : standsOut(usual.still, was.inner);
            const now = isField ? standsOut(themed.still, is.box, { edge: 3 }) : standsOut(themed.still, is.inner);
            if (isField ? before >= 1.05 && now < 1.05 && !is.isFramed : !was.hasWords && before >= 1.3 && now < (before >= 3 ? 2 : 1.3)) {
              await note(isField ? 'edge' : 'gone');
              continue;
            }
            const differs = (kind) => usual[kind] && looksOther(usual.still, usual[kind], was.box, { again }) && !looksOther(themed.still, themed[kind], is.box);
            const [offWas, offIs] = [usual.places[was.off], themed.places[was.off]];
            if (was.flips && differs('flipped')) await note('state');
            else if (offWas && offIs && looksOther(usual.still, usual.still, was.box, { there: offWas.box }) && !looksOther(themed.still, themed.still, is.box, { there: offIs.box })) await note('state');
            if (nodes.has(i) && differs('focused')) await note('focus');
          }
        }
      }
      return { found: [...found.values()], count: judged.size, isLong: height > THEME_SCREENS * view };
    } finally {
      await page.emulateMedia({ forcedColors: 'none', colorScheme: 'light', ...this.#media }).catch(() => {});
      await goTo(x, start).catch(() => {});
      await things.dispose().catch(() => {});
      await session.detach().catch(() => {});
    }
  }

  /** Does this, and resolves to the scripts and designs of the app that the open page loaded for it and did not have before. */
  async partsFor(work) {
    const { page } = this;
    const had = new Set((await page.evaluate(() => performance.getEntriesByType('resource').map(({ name }) => name))).map(plainAddress));
    const parts = new Set();
    let isOther = false;
    const note = (request) => {
      if (request.isNavigationRequest() && request.frame() === page.mainFrame()) isOther = true;
      const address = plainAddress(request.url());
      if (!isOther && /^(script|stylesheet)$/.test(request.resourceType()) && request.method() === 'GET' && !had.has(address)) parts.add(address);
    };
    page.on('request', note);
    try {
      await work();
    } finally {
      page.off('request', note);
    }
    return [...parts];
  }

  /**
   * Does this while the server answers that it does not have these files, as after a release. Once the page is opened anew it is the new
   * version, which has all it needs. Resolves to the files that it asked for, whether it opened itself anew, and the error that stopped the work.
   */
  async withoutParts(addresses, work) {
    const { page } = this;
    const gone = new Set(addresses);
    const asked = new Set();
    let isNew = false;
    const handler = async (route) => {
      const request = route.request();
      if (request.isNavigationRequest() && request.frame() === page.mainFrame()) isNew = true;
      const address = plainAddress(request.url());
      if (isNew || !gone.has(address)) return route.fallback().catch(() => {}); // a page can give up a request that waits
      asked.add(address);
      return route.fulfill({ status: 404, contentType: 'text/html', body: '<!doctype html><title>Not found</title>' }).catch(() => {});
    };
    const errors = this.takeErrors();
    await holdBack(page, handler);
    let error;
    try {
      await work();
    } catch (err) {
      error = err;
    } finally {
      await page.unroute('**/*', handler).catch(() => {}); // the page can be closed
      // These come from the files that this step took away.
      this.takeErrors();
      this.#errors.push(...errors);
    }
    return { asked: [...asked], isNew, error };
  }

  /** Notes all texts with a number, to find the one that counts down and to look at it. */
  async countdownHere({ label }) {
    const state = await this.page.evaluateHandle(startCountdown, { label });
    return {
      find: () => state.evaluate((all) => all.find()),
      look: () => state.evaluate((all) => all.look()),
      sleep: (time) => state.evaluate((all, ms) => all.sleep(ms), time),
      next: (name) => state.evaluate((all, text) => all.next(text), name),
      end: () => state.dispose().catch(() => {}),
    };
  }

  /**
   * The button at this place that makes an amount larger, with ways to tap it or the other one, also quickly `times` after each other while
   * the server takes its time, and to type an amount. Each resolves to how all is once it stays the same.
   */
  async stepperHere(x, y, { timeout }) {
    const { page } = this;
    const state = await page.evaluateHandle(stepperAt, [x, y]);
    const now = (how) => state.evaluate(stepperNow, how).catch((err) => { throw MOVING.test(err.message) ? new Error('the tap leads to another page, so this is no button for an amount') : err; });
    const turn = async (work, patience = timeout) => {
      const signOf = (one) => JSON.stringify([one.isGone, one.amounts.map(({ text }) => text)]);
      const before = await now();
      await work();
      let after = await now();
      for (const until = Date.now() + patience; (signOf(after) === signOf(before) || this.loading()) && Date.now() < until; after = await now()) await sleep(50);
      // What the server says can come behind what the page shows at once.
      for (let last, until = Date.now() + ANSWER_TIME; (last !== signOf(after) || this.loading()) && Date.now() < until; after = await now()) {
        last = signOf(after);
        await sleep(AMOUNT_REST);
      }
      return after;
    };
    const tap = (which) =>
      turn(async () => {
        const { at } = await now({ bring: which });
        await this.tap(at.x, at.y);
      });
    const tapQuickly = async (times) => {
      let wasOff = false;
      const handler = async (route) => {
        if (/^(fetch|xhr)$/.test(route.request().resourceType())) await sleep(SLOW_ANSWER);
        await route.fallback().catch(() => {}); // a page can give up a request that waits
      };
      await holdBack(page, handler);
      try {
        const after = await turn(async () => {
          const { at } = await now({ bring: 'more' });
          const spot = await this.#spotOf(page, at.x, at.y);
          for (let n = 0; n < times; n++) {
            if (n) await sleep(QUICK_GAP);
            wasOff ||= (await now()).more.isOff;
            await this.#input((tab) => this.#press(tab, spot));
          }
        });
        return { ...after, wasOff };
      } finally {
        await page.unroute('**/*', handler).catch(() => {}); // the page can be closed
      }
    };
    /** Empties the field as people do, and types. `typed` is what it holds before the keyboard goes on to the next field. */
    const write = async (i, text) => {
      await now({ focus: i });
      await page.keyboard.press('Backspace');
      await sleep(AMOUNT_REST);
      await page.keyboard.type(text, { delay: LETTER_TIME });
      await sleep(AMOUNT_REST);
      const typed = (await now()).amounts[i];
      const left = await turn(() => page.keyboard.press('Tab'), 2 * AMOUNT_REST);
      return { ...left, typed };
    };
    return { now, tap, tapQuickly, write, end: () => state.dispose().catch(() => {}) };
  }

  /** The box at this place that ticks all entries of a list, with ways to tap it or one of them. Each resolves to how all are afterwards. */
  async boxesHere(x, y, { timeout }) {
    const { page } = this;
    const state = await page.evaluateHandle(switchAt, [x, y]);
    const now = (how) => state.evaluate(boxesNow, how).catch((err) => { throw MOVING.test(err.message) ? new Error('the tap leads to another page, so this is no list to choose from') : err; });
    const turn = async (work) => {
      const signOf = ({ on, entries, counted }) => JSON.stringify([on, entries.map((one) => one.on), counted]);
      const before = await now();
      await work();
      let after = await now();
      for (const until = Date.now() + timeout; signOf(after) === signOf(before) && Date.now() < until; after = await now()) await sleep(50);
      // The boxes come first and a count beside them later.
      for (let last, until = Date.now() + timeout; last !== signOf(after) && Date.now() < until; after = await now()) {
        last = signOf(after);
        await sleep(OPEN_REST);
      }
      return { ...after, isSame: signOf(after) === signOf(before) };
    };
    const tap = (which) =>
      turn(async () => {
        const { at } = await now({ bring: which });
        if (!at) throw new Error('a box of the list is too small to tap');
        await this.tap(at.x, at.y);
      });
    return { now, tap, press: (key) => turn(() => page.keyboard.press(key)), end: () => state.dispose().catch(() => {}) };
  }

  /**
   * Turn a carousel with the button at this place, by the keyboard, by a tap and by a finger, after it was left alone for a while.
   * Resolves to nothing if nothing else shows afterwards.
   */
  async trySlides(x, y, { timeout }) {
    const { page } = this;
    const state = await page.evaluateHandle(slidesAt, [x, y]);
    const now = (how) => state.evaluate(slidesNow, how).catch((err) => { throw MOVING.test(err.message) ? new Error('the tap leads to another page, so this is no carousel') : err; });
    /** Whether something else shows after this, once it rests. */
    const turns = async (work, time = timeout) => {
      await now({ mark: true });
      await work();
      for (const until = Date.now() + time; ; await sleep(50)) {
        const one = await now();
        if (!one.changed && Date.now() < until) continue;
        await sleep(OPEN_REST);
        return one.changed > 0;
      }
    };
    try {
      const { hasStop } = await state.evaluate(({ hasStop: has }) => ({ hasStop: has }));
      await now({ mark: true });
      for (const until = Date.now() + SLIDES_WATCH; Date.now() < until && !(await now({ watch: true })).changed; await sleep(200));
      const seen = { hasStop };
      for (const key of hasStop ? ['Enter', 'Space'] : []) {
        seen.byKey = await turns(async () => {
          await now({ focus: true });
          await this.#input((tab) => tab.keyboard.press(key));
        });
        if (seen.byKey) break;
      }
      if (!seen.byKey && !(await turns(() => this.tap(x, y)))) return undefined;
      await now({ learn: true });
      const learnt = await now();
      Object.assign(seen, { moves: learnt.moves, canPause: learnt.canPause });

      const { frame, row } = learnt;
      if (this.#hasFingers && frame && row !== undefined && frame.right - frame.left > 60) {
        const wide = frame.right - frame.left;
        const at = (share) => ({ x: Math.round(frame.left + wide * share), y: Math.round(row) });
        // At the last slide it goes back only.
        seen.byFinger = (await turns(() => this.#slide(at(0.8), at(0.15)), FINGER_TIME)) || (await turns(() => this.#slide(at(0.2), at(0.85)), FINGER_TIME));
        const before = await now();
        if (before.room > 150 && row > 110) {
          await this.#slide(at(0.5), { x: at(0.5).x, y: Math.round(row) - 100 });
          await sleep(OPEN_REST);
          seen.letsScroll = before.top - (await now()).top > 20;
        }
      }

      seen.lost = [];
      const { stops } = await now();
      for (let i = 0, tried = 0; i < stops.length && tried < SLIDES_STOPS; i++) {
        if (stops[i].part >= 0.3) continue;
        tried++;
        await now({ stop: i });
        let one;
        for (let wait = 0; wait < 5; wait++) {
          await sleep(150);
          one = (await now()).stops[i];
          if (!one || one.part >= 0.3) break;
        }
        if (one?.has && one.part < 0.3) seen.lost.push(one.name);
      }
      return seen;
    } finally {
      await state.dispose().catch(() => {}); // the page can be another one
    }
  }

  /** The two entries of a list at these places, for `tryReorder`. Resolves to nothing if they are in no list together. */
  async orderAt(from, to, names) {
    const { page } = this;
    const state = await page.evaluateHandle(entriesAt, [[from.x, from.y], [to.x, to.y]]);
    const known = await state.evaluate(({ names: all }) => all);
    if (!known || known[0] === known[1]) return undefined;
    // The name of an entry can hold its number, which changes when it moves.
    const told = names.map((name, i) => (name && known[i].toLowerCase().includes(name.toLowerCase()) && !known[1 - i].toLowerCase().includes(name.toLowerCase()) ? name : known[i]));
    return { now: (how) => state.evaluate(orderNow, { names: told, ...how }), end: () => state.dispose().catch(() => {}) };
  }

  /** Waits until the order is as wanted and rests, or the time is over. Resolves to the last look. */
  async #ordered(now, isDone, timeout) {
    let last;
    let since = Date.now();
    for (const until = Date.now() + timeout; ; await sleep(50)) {
      const look = await now();
      const text = JSON.stringify([look.at, look.to, look.copies, look.count]);
      if (text !== last) [last, since] = [text, Date.now()];
      if ((isDone(look) && Date.now() - since >= OPEN_REST) || Date.now() > until) return look;
    }
  }

  /** Drag the first entry to the place of the second. Resolves to how they stood before and after. */
  async dragEntry({ now }, { timeout }) {
    const before = await now();
    // Some show the handle only while the pointer is on the entry.
    if (!this.#hasFingers) await this.page.mouse.move(before.from.x, before.from.y);
    const grip = before.handle ?? before.from;
    await this.drag(grip, { x: grip.x + before.by.x, y: grip.y + before.by.y });
    const isDown = before.at < before.to;
    const after = await this.#ordered(now, (look) => look.copies !== 1 || look.at < look.to !== isDown, timeout);
    return { before, after, byFinger: this.#hasFingers };
  }

  /** Scroll with a finger that starts on an entry. Resolves to nothing where that cannot be tried. */
  async scrollOverEntries({ now }) {
    const before = await now();
    if (!this.#hasFingers || before.room < 150 || before.below.y < 120) return undefined;
    await this.#slide(before.below, { x: before.below.x, y: before.below.y - 100 });
    await sleep(OPEN_REST);
    const { top } = await now();
    await this.page.evaluate((y) => scrollTo({ top: y, behavior: 'instant' }), before.top);
    await sleep(SAVED_REST);
    return top - before.top > 20;
  }

  /** The buttons and links in the window, for `assertLetsGo`. */
  pressables() {
    return this.page.evaluate(pressables);
  }

  /**
   * Put a finger here, slide it off and lift it, or do the same with the mouse where there is no finger. Resolves to what the page was before and is after.
   * What would change something on the server is held back meanwhile. With `isAlone` the page moves as it does then, and nothing touches it.
   */
  async slipOff({ x, y, height }, { isAlone = false } = {}) {
    const { page } = this;
    const address = page.url();
    const before = await this.linesAtRest();
    const pressed = await page.evaluateHandle(pressedAt, [x, y]);
    const by = Math.max(SLIP_LENGTH, height / 2 + 60);
    const { height: room } = await page.evaluate(() => ({ height: innerHeight }));
    // Up, as people do who read on. Down could pull a sheet away.
    const end = { x, y: y - by > 4 ? y - by : Math.min(y + by, room - 4) };
    const tabs = this.context.pages().length;
    const wasHeld = Boolean(this.#held);
    await this.holdBack(true);
    const held = this.#held.length;
    try {
      if (!isAlone) await this.#slide({ x, y }, end);
      else if (this.#hasFingers) await pressed.evaluate(scrollThere, y - end.y);
      else {
        await page.mouse.move(x, y);
        await pressed.evaluate(({ el }) => el?.focus?.({ preventScroll: true })); // as a mouse does too, which can bring up a tooltip
        await page.mouse.move(end.x, end.y, { steps: DRAG_MOVES });
      }
      const after = await this.linesAtRest({ least: SAVED_REST });
      const state = await pressed.evaluate(afterPress).catch(() => undefined); // gone with its page
      return { before, after, address, landed: page.url(), sent: this.#held.slice(held), tabs: this.context.pages().length - tabs, state };
    } finally {
      await pressed.dispose().catch(() => {});
      if (!wasHeld) await this.holdBack(false).catch(() => {});
    }
  }

  /** Move the first entry to the other side of the second with the keyboard alone. */
  async moveByKeys({ now }, { timeout }) {
    const start = await now();
    const { at, to, isRow, keyed, buttons, hasMenu } = start;
    const isDown = at < to;
    const key = (isRow ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'])[Number(isDown)];
    const isMoved = (look) => look.at >= 0 && look.to >= 0 && look.at < look.to !== isDown;
    const press = async (name) => {
      await this.#input((tab) => tab.keyboard.press(name));
      await sleep(KEY_REST);
    };
    for (let i = 0; i < keyed; i++) {
      for (const pick of ['Space', 'Enter', undefined]) {
        await now({ focus: i });
        if (pick) await press(pick);
        for (let step = 0; step < Math.abs(at - to); step++) await press(pick ? key : `Alt+${key}`);
        if (pick) await press(pick);
        if (isMoved(await this.#ordered(now, isMoved, timeout))) return { byKey: true };
        await press('Escape');
      }
    }
    return { byKey: false, buttons, hasMenu, canFocus: keyed > 0 };
  }

  /**
   * Open the menu of the button at this place with a tap, tap beside it, and then use it with the keyboard alone. Nothing in it is chosen.
   * Resolves to nothing if none opens.
   */
  async tryMenu(x, y, { timeout }) {
    const { page } = this;
    const state = await page.evaluateHandle(beforeMenu, [x, y]);
    const now = (how) => state.evaluate(menuNow, how).catch((err) => { throw MOVING.test(err.message) ? new Error('the tap leads to another page, so no menu opens on this one') : err; });
    /** What is there once that is as wanted and rests, or when the time is over. */
    const wait = async (isDone, time = timeout) => {
      for (const until = Date.now() + time; ; await sleep(50)) {
        const one = await now();
        if (!isDone(one) && Date.now() < until) continue;
        await sleep(OPEN_REST);
        return now();
      }
    };
    const isOpen = ({ items }) => items.length > 0;
    const isClosed = (one) => !isOpen(one);
    const press = async (key) => {
      await this.#input((tab) => tab.keyboard.press(key));
      await sleep(MENU_KEY_REST);
      return now();
    };
    try {
      await this.tap(x, y);
      if (isClosed(await wait(isOpen))) return undefined;
      const open = await now({ edges: true });
      if (open.isDialog) return { open };
      const seen = { open, hasStop: await state.evaluate(({ hasStop }) => hasStop) };
      let last = open;
      if (open.outside) {
        await this.tap(open.outside.x, open.outside.y);
        last = await wait(isClosed);
        seen.closesOutside = isClosed(last);
      }
      if (isOpen(last)) {
        await this.tap(last.x, last.y);
        last = await wait(isClosed);
      }
      if (isOpen(last)) {
        await press('Escape');
        last = await wait(isClosed);
      }
      if (!seen.hasStop || isOpen(last) || last.isGone) return seen;
      for (const key of ['Enter', 'Space', 'ArrowDown']) {
        await now({ focus: true });
        await press(key);
        last = await wait(isOpen);
        seen.opensByKey = isOpen(last);
        if (seen.opensByKey) break;
      }
      if (!seen.opensByKey) return seen;
      seen.byKey = last;
      if (last.isList) {
        const goThrough = async (at) => {
          const places = [at];
          for (const key of ['ArrowDown', 'ArrowDown', 'ArrowUp']) places.push((await press(key)).at);
          // A menu that closes meanwhile has no place in it.
          return new Set(places.filter((place) => place >= 0)).size >= Math.min(2, last.items.length);
        };
        // In some, Tab leads from the button into the menu first.
        seen.reaches = (await goThrough(last.at)) || (last.place === 'button' && (await goThrough((await press('Tab')).at)));
      } else {
        let { at } = last;
        for (let i = 0; i < 3 && at < 0; i++) {
          const one = await press('Tab');
          at = one.at;
          if (at < 0 && one.place !== 'menu') {
            seen.leaves = one.on ?? 'nothing';
            break;
          }
        }
        seen.reaches = at >= 0;
      }
      // From the entry or the button, and not from where a lost Tab went.
      if (seen.leaves) await now({ focus: true });
      if (isClosed(await now())) return seen; // the page scrolled with the arrow keys, for example
      await press('Escape');
      seen.end = await wait(isClosed);
      seen.closes = isClosed(seen.end);
      return seen;
    } finally {
      await state.dispose().catch(() => {}); // the page can be another one
    }
  }

  /**
   * Go from one tab to the one at this place and back, with taps and with the keyboard, and with something typed in one of them. Resolves to
   * nothing if it has no others beside it. `first` and `there` are what shows in the tabs, `back` is the first one again, and `lost` names the
   * field that is empty after that.
   */
  async tryTabs(x, y, { timeout }) {
    const { page } = this;
    const state = await page.evaluateHandle(tabsAt, [x, y]);
    const leaves = () => new Error('the tap leads to another page, so it is a link and no tab');
    const now = (how) => state.evaluate(tabsNow, how).catch((err) => { throw MOVING.test(err.message) ? leaves() : err; });
    /** What shows once that is something else than `before` and stays so. */
    const settled = async (before) => {
      let one;
      let last;
      let since = Date.now();
      for (const until = Date.now() + timeout; ; await sleep(100)) {
        one = await now();
        const text = JSON.stringify(one.texts);
        if (text !== last) [last, since] = [text, Date.now()];
        const isOther = text !== JSON.stringify(before.texts);
        if (isOther && !this.loading() && Date.now() - since >= OPEN_REST) return one;
        if (Date.now() > until && !(isOther && this.loading() && Date.now() < until + PAGE_TIME)) return one;
      }
    };
    try {
      const { at: wanted, isTab, isVertical } = await state.evaluate(({ tab, tabs, isTab: is, isVertical: down }) => ({ at: tabs?.indexOf(tab) ?? -1, isTab: is, isVertical: down }));
      if (wanted < 0) return undefined;
      const to = async (i, before) => {
        const { tabs } = await now({ focus: i });
        await this.tap(tabs[i].x, tabs[i].y);
        return settled(before);
      };
      let first = await now();
      const open = first.tabs.findIndex((tab, i) => tab.says && i !== wanted);
      const from = open >= 0 ? open : first.tabs.findIndex((tab, i) => i !== wanted && !tab.isOff);
      if (from < 0) return undefined;
      // Without a mark nobody knows which one is open, and with one it can be the wanted one.
      if (open < 0) first = await to(from, first);
      const there = await to(wanted, first);
      const names = { from: first.tabs[from].name, to: first.tabs[wanted].name };
      if (JSON.stringify(there.texts) === JSON.stringify(first.texts)) return { names, isSame: true };
      const back = await to(from, there);
      const seen = { names, first, there, back, from, wanted, isTab };

      const hasField = (look, field) => look.fields.find((one) => one.name === field.name && one.nth === field.nth);
      const own = (look, other) => look.fields.findIndex((field) => !field.value && !hasField(other, field));
      for (const [here, away, look, other] of [[from, wanted, back, there], [wanted, from, there, back]]) {
        const i = own(look, other);
        if (i < 0) continue;
        if (here === wanted) await to(wanted, back);
        await now({ field: i });
        await page.keyboard.type(TAB_TEXT);
        const typed = await now();
        if (typed.fields[i]?.value !== TAB_TEXT) break; // one with rules of its own
        await to(away, typed);
        const again = await to(here, await now());
        const field = hasField(again, look.fields[i]);
        if (field && field.value !== TAB_TEXT) seen.lost = { name: look.fields[i].name, tab: here === from ? names.from : names.to };
        if (here === wanted) await to(from, again);
        break;
      }

      const before = await now({ focus: isTab ? from : wanted });
      seen.isStop = before.tabs[wanted].isStop || isTab;
      if (isTab) {
        const key = (isVertical ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight'])[Number(wanted > from)];
        for (let i = 0; i < before.tabs.length && (await now()).at !== wanted; i++) {
          await page.keyboard.press(key);
          await sleep(60);
        }
        seen.goes = (await now()).at === wanted;
      }
      if (isTab ? seen.goes : before.at === wanted) {
        const isThere = (look) => JSON.stringify(look.texts) !== JSON.stringify(before.texts);
        let look = isTab ? await now() : before;
        if (isTab && !isThere(look)) await sleep(OPEN_REST);
        look = await now();
        for (const key of ['Enter', 'Space']) {
          if (isThere(look)) break;
          await page.keyboard.press(key);
          look = await settled(before);
        }
        seen.opensByKey = isThere(look);
      }
      return seen;
    } finally {
      await state.dispose().catch(() => {}); // the page can be another one
    }
  }

  /** Watch what the field at this place suggests while `work` goes on, which gets a function that looks. Forms are not sent meanwhile. */
  async watchPicks([x, y], work) {
    const { page } = this;
    const address = page.url();
    const state = await page.evaluateHandle(beforePicks, [x, y]);
    try {
      return await work(async () => {
        const now = page.url() === address ? await state.evaluate(picksNow).catch(() => undefined) : undefined;
        return now ?? { hasLeft: true, options: [], values: [], value: '', sent: 0 };
      });
    } finally {
      await state.evaluate(afterPicks).catch(() => {}); // the page can be another one
      await state.dispose().catch(() => {});
    }
  }

  /**
   * Writes a word into the field that has the focus as people write Japanese: they type how it sounds, and Enter takes what the keyboard
   * offers. Resolves to what that Enter did to the page, in Chrome and in Safari, and to what the field holds.
   */
  async tryComposing({ sounds, word, rest }) {
    if (this.engine !== 'chromium') throw new UsageError(`${this.engine} has no keyboard for Japanese here. Use Chromium for assertComposes`);
    const { page } = this;
    const handle = await page.evaluateHandle(fieldInUse);
    const field = handle.asElement();
    if (!field) return undefined;
    const session = await this.context.newCDPSession(page);
    const asked = [];
    const onRequest = (request) => {
      if (/^https?:/.test(request.url())) asked.push(`${request.method()} ${new URL(request.url()).pathname}`);
    };
    const look = async () => ({ address: page.url(), ...(await field.evaluate(composedNow, word).catch(() => ({ hasLeft: true }))) });
    const key = (type, code) => session.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: code });
    const write = async () => {
      for (const text of [...sounds, word]) {
        await session.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
        await sleep(50);
      }
      await sleep(rest);
    };
    const clear = async () => {
      if (!(await look()).value) return;
      await page.keyboard.press('ControlOrMeta+A');
      await page.keyboard.press('Backspace');
      await sleep(100);
    };
    /** What `work` did to the page that it does not do by itself. */
    const effectOf = async (work, known) => {
      const before = await look();
      const from = asked.length;
      await work();
      await sleep(rest);
      const after = await look();
      return { after, asked: [...new Set(asked.slice(from))].filter((one) => !known.includes(one)), hasLeft: !!after.hasLeft || after.address !== before.address, isEmpty: !!before.value && !after.hasLeft && !after.value, isShown: after.shown > before.shown };
    };
    page.on('request', onRequest);
    try {
      const { value: old } = await look();
      await clear();
      await write();
      const known = asked.splice(0); // also what comes by itself every now and then, and what looks for suggestions
      await sleep(rest);
      known.push(...asked.splice(0));
      const chrome = await effectOf(() => key('rawKeyDown', 229), known);
      if (chrome.asked.length || chrome.hasLeft || chrome.isEmpty || chrome.isShown) return { chrome };
      await session.send('Input.insertText', { text: word });
      await key('keyUp', 13);
      await sleep(rest);
      known.push(...asked.splice(0));
      const { value } = await look();
      if (value !== word) return { chrome, value };
      await clear();
      await write();
      // Older versions of Safari say that the word is done before they tell of the key (WebKit bug 165004).
      const safari = await effectOf(async () => {
        await session.send('Input.insertText', { text: word });
        await key('rawKeyDown', 229);
        await key('keyUp', 13);
      }, known);
      if (!safari.hasLeft) {
        await clear();
        if (old) await page.keyboard.insertText(old);
      }
      return { chrome, value, safari };
    } finally {
      page.off('request', onRequest);
      await session.detach().catch(() => {}); // the page can be closed
      await handle.dispose().catch(() => {});
    }
  }

  /**
   * Types an amount into the field that has the focus, with a dot, with a comma and with its thousands apart, and leaves the field each time.
   * Resolves to what the field and the page then show. What stood in it before is there again afterwards.
   */
  async tryAmounts({ amounts, plain, written, rest }) {
    const { page } = this;
    const handle = await page.evaluateHandle(fieldInUse);
    const el = handle.asElement();
    if (!el) return undefined;
    try {
      const look = async () => {
        let last;
        for (const until = Date.now() + ANSWER_TIME; ; ) {
          const now = await el.evaluate(amountNow);
          if ((last && isDeepStrictEqual(last, now)) || Date.now() > until) return now;
          last = now;
          await sleep(rest);
        }
      };
      const field = await el.evaluate(amountField, amounts);
      if (!field.amount) return { field };
      const write = async (text) => {
        await el.evaluate((at) => at.focus());
        await page.keyboard.press('ControlOrMeta+A');
        await page.keyboard.press('Backspace');
        // Some fields, such as PrimeReact's, do not take that for all of the text.
        const left = await el.evaluate((at) => (at.value ?? at.innerText).trim().length);
        if (left) await page.keyboard.press('End');
        for (let n = 0; n < Math.min(left, 30); n++) await page.keyboard.press('Backspace');
        if (text) await page.keyboard.type(text, { delay: LETTER_TIME });
        await el.evaluate((at) => at.blur());
        await sleep(rest);
        return look();
      };
      const before = await look();
      const calm = [...new Set([...before.lines, ...(await write('')).lines])];
      const dot = await write(field.amount);
      const seen = { field, calm, dot };
      if (!field.isNumber) {
        seen.comma = await write(field.amount.replace('.', ','));
        seen.plain = await write(plain);
        seen.grouped = [];
        for (const text of written) seen.grouped.push(await write(text));
      }
      await write(field.value);
      return seen;
    } finally {
      await handle.dispose().catch(() => {}); // what was typed can have led to another page
    }
  }

  /**
   * Opens what is at this place in a new tab, as Ctrl or a long press does, and then follows it in this one. Resolves to the link there, to
   * where each of both leads, and to how the server answers when the address is opened anew.
   */
  async tryNewTab(x, y, { time, rest }) {
    if (this.engine !== 'chromium') throw new UsageError(`assertNewTab works in Chromium only, and this is ${this.engine}`);
    const { page } = this;
    const from = page.url();
    const link = await page.evaluate(linkAt, { x, y });
    if (link.isForm) return { link, from };
    /** The address of a tab once it stays the same, or undefined if it never leaves `start`. */
    const landed = async (tab, start) => {
      let last = tab.url();
      let since = Date.now();
      for (const until = Date.now() + time; Date.now() < until; await sleep(50)) {
        if (tab.url() !== last) [last, since] = [tab.url(), Date.now()];
        if (last !== start && Date.now() - since >= rest) break;
      }
      return last === start ? undefined : last;
    };
    const seen = { link, from };
    if (link.isReal) {
      await this.#aside(async () => {
        const opened = [];
        const onPage = (tab) => opened.push(tab);
        this.context.on('page', onPage);
        try {
          await page.keyboard.down('ControlOrMeta');
          try {
            await page.mouse.click(x, y);
          } finally {
            await page.keyboard.up('ControlOrMeta');
          }
          for (const until = Date.now() + time; !opened.length && page.url() === from && Date.now() < until; ) await sleep(50);
          const [tab] = opened;
          if (tab) {
            seen.tab = await landed(tab, 'about:blank');
            await tab.waitForLoadState('load', { timeout: time }).catch(() => {}); // a slow page is no mistake here
            const answer = await tab.goto(tab.url(), { timeout: 2 * time, waitUntil: 'commit' }).catch(() => undefined);
            seen.status = answer?.status();
          } else if (page.url() !== from) seen.isHere = true;
        } finally {
          this.context.off('page', onPage);
          for (const tab of opened) await tab.close().catch(() => {});
        }
      });
      if (seen.isHere) return { ...seen, here: await landed(page, from) };
    }
    const count = this.#pages.length;
    await this.tap(x, y);
    for (const until = Date.now() + time; page.url() === from && this.#pages.length === count && Date.now() < until; ) await sleep(50);
    seen.here = this.#pages.length > count ? await landed(this.#pages.at(-1), 'about:blank') : await landed(page, from);
    return seen;
  }

  async rightClick(x, y) {
    if (this.profile.hasTouch) throw new Error('a phone has no right mouse button. Use longPress instead, or a desktop such as "Desktop Chrome"');
    await this.#input((page) => page.mouse.click(x, y, { button: 'right' }));
  }

  async longPress(x, y) {
    await this.#input(async (page) => {
      if (this.#hasFingers) {
        const { left, top } = await this.#glass(page);
        const finger = fingerOn(page, await this.context.newCDPSession(page));
        await finger.send({ type: 'touchStart', touchPoints: [{ x: x - left, y: y - top }] });
        await sleep(HOLD_TIME);
        // As in Chrome on Android. The emulated one does not say it.
        await openMenuAt(page.mainFrame(), { x, y });
        await keepFromTappingAt(page.mainFrame(), { x, y });
        await finger.send({ type: 'touchEnd', touchPoints: [] });
        return finger.leave();
      }
      // Playwright holds no finger down in the other engines. Pages that listen to pointers hear the mouse too.
      await page.mouse.move(x, y);
      await page.mouse.down();
      await sleep(HOLD_TIME);
      if (this.profile.hasTouch) await keepFromTappingAt(page.mainFrame(), { x, y });
      await page.mouse.up();
    });
  }

  /** What `look` finds in the page. A tap can bring a field that takes the focus a moment later, or a page that has one. */
  async #findField(look) {
    let until = this.#touchedAt + FOCUS_TIME;
    for (;;) {
      const asked = Date.now();
      let found;
      try {
        found = await this.#answerOf((page) => look(page.mainFrame()));
      } catch (err) {
        if (!MOVING.test(err.message) || asked > this.#touchedAt + this.answerPatience) throw err;
        until = Date.now() + FOCUS_TIME;
      }
      if (Date.now() - asked > 200) until = Date.now() + FOCUS_TIME; // it was on its way to the next page
      if (found || Date.now() > until) return found;
      await sleep(50);
    }
  }

  /** Returns what is still missing, if anything. */
  async type(text) {
    if (this.#tapped?.onSlider) await focusSlider(this.page.mainFrame(), this.#tapped).catch(() => {});
    const isSet = await setDrawnSlider(this.page.mainFrame(), text, (key) => this.page.keyboard.press(key), (from, to) => this.#slide(from, to)).catch((err) => {
      if (!MOVING.test(err.message)) throw err;
    });
    if (isSet) return undefined;
    const editing = await this.#findField(async (frame) => ((await fillSpecial(frame, text, (key) => this.page.keyboard.press(key))) ? { filled: true } : textField(frame)));
    if (editing?.filled) return undefined;
    // Some pages handle a letter only after a moment, and lose the next one until then. Boxes for one digit each pass
    // the focus on.
    const inPieces = { type: (word) => this.#input((page) => page.keyboard.type(word, { delay: 20 })), press: (key) => this.#input((page) => page.keyboard.press(key)) };
    if (editing?.isLine && DATE_TEXT.test(text) && (await fillNumberParts(this.page.mainFrame(), text))) return undefined;
    if (editing && (await typeInPieces(this.page.mainFrame(), text, inPieces))) return undefined;
    if (editing && (await isInFlutter(this.page.mainFrame()).catch(() => false))) {
      for (const [i, line] of text.split('\n').entries()) {
        await this.#input(async (page) => {
          if (i) await page.keyboard.press('Enter');
          if (line) await page.keyboard.insertText(line);
        });
      }
      return undefined;
    }
    const delay = editing ? Math.min(editing.single ? 80 : 20, TYPING_TIME / text.length) : 0;
    // RSuite writes "dd/MM/yyyy" into an empty field once it has the focus.
    const isEmpty = !editing?.text || !/[\p{L}\p{N}]/u.test(editing.text) || Boolean(asWanted('2000-01-01', editing.text));
    const own = editing?.isLine && isEmpty && !text.includes('\n') ? await focused(this.page.mainFrame()).catch(() => undefined) : undefined;
    await this.#typeParts(text, editing, delay);
    if (own) await this.#mend(own, text, editing, delay).catch((err) => {
      own.dispose().catch(() => {});
      throw err;
    });
    const untook = own && text.trim() ? await untaken(own, text).catch((err) => {
      own.dispose().catch(() => {});
      throw err;
    }) : undefined;
    this.#forgetDate();
    if (own && DATE_TEXT.test(text)) this.#dated = { field: own, text: text.trim() };
    else own?.dispose().catch(() => {});
    // Not a mistake where the page itself listens to keys, as a game does.
    if (!editing) return 'no text field was selected, so only the page itself got the keys';
    // Typing can also open another page.
    return (await missingValue(this.page.mainFrame()).catch(() => undefined)) ?? untook;
  }

  /** Write once more into a field that was empty, where the page disturbed the typing. Not where the focus went on to another field, as with boxes for one digit each. */
  async #mend(field, text, editing, delay) {
    const isWrong = async (check) => {
      const value = await field.evaluate((el) => (el.getRootNode().activeElement === el ? el.value : undefined)).catch(() => undefined);
      return value !== undefined && check(value, text);
    };
    if (await isWrong(isMixedUp)) {
      await this.clear();
      await this.#typeParts(text, editing, delay);
    }
    // PrimeReact reads "2026-07-1" as a whole date and writes over the field before the last digit comes. Pasted, it is whole at once.
    // React Datetime makes "PM" of the "P" by itself, and then the "M" comes as well.
    const isDoubled = (value) => /[a-z]$/i.test(text) && value === text + text.at(-1);
    if (DATE_TEXT.test(text) && (await isWrong((value) => lacksDigits(value, text) || isDoubled(value)))) {
      await this.clear();
      await this.#input((page) => page.keyboard.insertText(text));
    }
    // Some take the signs and the order of their own only, as "mm/dd/yyyy" in Grommet.
    const wanted = asWanted(text, await field.evaluate((el) => el.placeholder).catch(() => ''));
    // And RSuite goes on by itself after "09", so that the sign after it would skip the month.
    for (const way of wanted ? [wanted, wanted.replace(/\D/g, '')] : []) {
      if (!(await isWrong((value) => !value || lacksDigits(value, text) || isOtherDay(value, wanted)))) break;
      await this.clear();
      await this.#input((page) => page.keyboard.type(way, { delay }));
    }
  }

  /** A date or a time goes in part by part. */
  async #typeParts(text, editing, delay) {
    for (const part of editing && DATE_TEXT.test(text) ? text.split(/(?<=\d)(?=[-/.: ])/) : [text]) {
      const skipped = part !== text && (await isPast(this.page.mainFrame(), part[0]).catch(() => false));
      await this.#input((page) => page.keyboard.type(skipped ? part.slice(1) : part, { delay }), null); // a long text takes its time
    }
  }

  /** Returns false when the text is still there. `toType` leaves alone what cannot be empty but takes a new value. */
  async clear({ toType = false } = {}) {
    if (toType && this.#tapped?.onSlider) await focusSlider(this.page.mainFrame(), this.#tapped).catch(() => {}); // a finger does not, nor a mouse on some that a page draws
    // A finger on such a label leaves the focus where it was, so the text would go into another field.
    const editor = toType && this.#tapped && (await editorNamedAt(this.page.mainFrame(), this.#tapped).catch(() => {}));
    if (editor) await this.tap(editor.x, editor.y);
    const find = () => this.#findField(async (frame) => (toType && (await keepsValue(frame)) ? { keeps: true } : textField(frame)));
    let before = await find();
    // A page can keep a field closed until it has loaded, or for a moment after the tap.
    for (const until = Date.now() + UNLOCK_TIME; before?.fixed && Date.now() < until; before = await find()) await sleep(100);
    if (!before && toType && this.#tapped) {
      const words = await focusLabelled(this.page.mainFrame(), this.#tapped).catch(() => {});
      if (words) await this.tap(words.x, words.y);
      before = await find();
    }
    if (before?.keeps) return true;
    if (!before) throw new Error('no text field is selected. Tap one first');
    if (before.fixed) throw new Error('this field cannot be changed by typing. If a tap on it opens a calendar or a list, tap the day or the option there');
    if (await clearSpecial(this.page.mainFrame())) return true;
    // In an empty field beside chips, such a key goes to the last chip.
    if (before.isLine && !before.text) return true;
    await this.page.keyboard.press('ControlOrMeta+A');
    await this.page.keyboard.press('Backspace');
    // Some pages put a text back, such as the 0 of an amount. Only one that is all there was not emptied.
    let after = await textField(this.page.mainFrame());
    // The number field of SAP's UI5 keeps that key for itself. A person marks the text with the mouse or a finger there.
    if (before.isLine && after?.text && before.text.includes(after.text) && (await markText(this.page.mainFrame()))) {
      await this.page.keyboard.press('Backspace');
      after = await textField(this.page.mainFrame());
    }
    // What comes next goes in its place, and not beside it.
    if (toType && after?.text) await markText(this.page.mainFrame());
    return !before.text.trim() || after?.text !== before.text;
  }

  /** Returns what the page made of the choice, if it did not keep it. */
  async select(x, y, option) {
    this.#listAt = undefined;
    return selectAt(this.page.mainFrame(), { x, y }, option);
  }

  /** Pick one file, or a list of them. Where no picker opens, drop them there, as on a "Drop files here" area. Returns what is odd about them, if anything. */
  async upload(x, y, file) {
    const files = [file].flat();
    const missing = files.find((name) => !existsSync(name));
    if (missing) throw new Error(`no such file: ${missing}`);
    const { page } = this;
    this.picker = undefined;
    const own = new Promise((resolve) => (this.#uploading = () => resolve('own')));
    try {
      const picker = page.waitForEvent('filechooser', { timeout: PICKER_TIMEOUT }).catch(() => null);
      await this.tap(x, y);
      const chooser = await Promise.race([picker, own]);
      if (!chooser || chooser === 'own') {
        const contents = files.map(async (name) => ({
          name: basename(name),
          type: FILE_TYPES[extname(name).slice(1).toLowerCase()] ?? '',
          content: (await readFile(name)).toString('base64'),
        }));
        if (chooser === 'own') return await this.#answerPicker(page, await Promise.all(contents));
        const dropped = await dropAt(this.page.mainFrame(), { x, y }, await Promise.all(contents));
        if (dropped === 'one') throw new Error(ONE_FILE);
        if (dropped) return;
        throw new Error('tapping this did not open a file picker, and it takes no dropped files');
      }
      if (files.length > 1 && !chooser.isMultiple()) throw new Error(ONE_FILE);
      const accept = await chooser.element().getAttribute('accept').catch(() => null);
      await chooser.setFiles(files.map((name) => resolve(name)));
      this.picker = { accept, field: chooser.element(), isAccepted: (name) => isAccepted(name, accept ?? '*') };
      const odd = accept?.trim() && files.find((name) => !isAccepted(name, accept));
      return odd ? `the page asks for ${accept}, so a person could not easily pick ${basename(odd)}` : undefined;
    } finally {
      this.#uploading = undefined;
    }
  }

  /** Whether the field that took the last file is still on the page and holds one. A browser does not tell the page when the same file is picked again. */
  async holdsFile() {
    return Boolean(await this.picker?.field.evaluate((el) => el.isConnected && el.files.length > 0).catch(() => false)); // the page can be another one by now
  }

  /**
   * Do something with a file, and tell what people see of it: new `texts` that show at any time until the page rests, the `questions` of its
   * scripts, whether it `hasNewPicture`, `holdsFile` in a field that shows, `hasMoved` to another address, `hasSent` something, and how many fields are `invalid`.
   */
  async seeUpload(work, { timeout = UPLOAD_TIME, signal } = {}) {
    const { page } = this;
    const look = () => this.#answerOfNext((tab) => tab.evaluate(uploadSigns));
    const before = await look();
    const address = page.url();
    const [texts, pictures, questions] = [new Set(), new Set(), []];
    const [knownTexts, knownPictures] = [new Set(before.texts), new Set(before.pictures)];
    let hasSent = false;
    const onDialog = (dialog) => questions.push(dialog.message());
    const onRequest = (request) => { hasSent ||= changesServer(request) && !trackerOf(request.url()); };
    page.on('dialog', onDialog);
    page.on('request', onRequest);
    try {
      await work();
      let last;
      let restsSince = Date.now();
      for (const until = Date.now() + timeout; ; await sleep(150, signal)) {
        const now = await look();
        for (const text of now.texts) if (!knownTexts.has(text)) texts.add(text);
        for (const one of now.pictures) if (!knownPictures.has(one)) pictures.add(one);
        const state = JSON.stringify(now);
        if (state !== last || this.loading()) restsSince = Date.now();
        last = state;
        const hasMoved = page.url().split('#')[0] !== address.split('#')[0];
        const isSaid = texts.size > 0 || questions.length > 0 || pictures.size > 0;
        // Silence needs a longer look than an answer.
        if (Date.now() > until || (isSaid && Date.now() - restsSince > UPLOAD_REST)) return { texts: [...texts], questions, hasNewPicture: pictures.size > 0, holdsFile: now.holdsFile, hasMoved, hasSent, invalid: now.invalid };
      }
    } finally {
      page.off('dialog', onDialog);
      page.off('request', onRequest);
    }
  }

  /** A photo that no server has seen before, as a JPEG. With `isLying` it lies on its side, as phones store one that is taken upright. */
  async takePhoto({ isLying } = {}) {
    return Buffer.from(await this.#answerOfNext((tab) => tab.evaluate(isLying ? takeLyingPhoto : takePhoto)), 'base64');
  }

  /** How many quarters to the right the lying photo is turned in these bytes, as people see it. Nothing if they are another picture. */
  async quartersOf(bytes) {
    return this.#answerOfNext((tab) => tab.evaluate(quartersOf, bytes.toString('base64')));
  }

  /**
   * Do something that uploads a photo, and get the pictures that the page, or `page` in a tab of its own, shows then. `judge` gets the bytes of each
   * and tells whether it is wrong, or nothing if it is another picture. Resolves to the addresses of those `shown` that were not there before, of those that
   * are `wrong`, and whether the page `hasSent` something.
   */
  async seePhotos(work, { judge, page: other, timeout, signal }) {
    const { page } = this;
    const at = other && new URL(other, page.url()).href;
    const named = new Set();
    let hasSent = false;
    /** What a picture is now. A server can put the new one at the address of the old one. */
    const get = async (address) => {
      try {
        const answer = await this.context.request.get(address, { timeout: PAGE_TIME });
        // A drawing is no photo.
        return answer.ok() && !/^(text\/|image\/svg|application\/(json|javascript))/i.test(answer.headers()['content-type'] ?? '') ? await answer.body() : undefined;
      } catch {
        return undefined; // it can be gone, or not for everybody
      }
    };
    const look = async () => {
      const shown = (await this.#answerOfNext((tab) => tab.evaluate(pictureAddresses))) ?? [];
      const all = [...new Set([...named, ...shown].flatMap(withOriginal))].filter((address) => !trackerOf(address)).slice(0, MOST_PHOTOS);
      return new Map((await Promise.all(all.map(async (address) => [address, await get(address)]))).filter(([, bytes]) => bytes));
    };
    const lookThere = () => (at ? this.beside(async () => {
      await this.open(at);
      await this.page.waitForLoadState('networkidle', { timeout: PAGE_TIME }).catch(() => {}); // one that asks all the time is never idle
      return look();
    }) : look());
    const before = new Map([...(await lookThere())].map(([address, bytes]) => [address, createHash('sha256').update(bytes).digest('hex')]));
    const onRequest = (request) => { hasSent ||= changesServer(request) && !trackerOf(request.url()); };
    const onResponse = async (response) => {
      if (!changesServer(response.request()) || !/json/i.test(response.headers()['content-type'] ?? '')) return;
      const text = await response.text().catch(() => ''); // the page can have moved on
      for (const address of placesIn(text, response.url())) named.add(address);
    };
    page.on('request', onRequest);
    page.on('response', onResponse);
    try {
      await work();
      let news = [];
      let isSure = false;
      for (const until = Date.now() + timeout; ; await sleep(400, signal)) {
        const now = await lookThere();
        news = [];
        for (const [address, bytes] of now) {
          if (before.get(address) === createHash('sha256').update(bytes).digest('hex')) continue;
          const isWrong = await judge(bytes);
          if (isWrong !== undefined) news.push({ address, isWrong });
        }
        const wrong = news.filter(({ isWrong }) => isWrong).map(({ address }) => address);
        // A small picture often comes before the large one, so one more look follows.
        if (wrong.length || (news.length && isSure) || (!news.length && Date.now() > until)) return { shown: news.map(({ address }) => address), wrong, hasSent };
        isSure = news.length > 0;
        if (isSure) await sleep(PHOTO_REST, signal);
      }
    } finally {
      page.off('request', onRequest);
      page.off('response', onResponse);
    }
  }

  /**
   * Drag a file onto this point and around the page, as people do from another window, and call `drop` once it may fall. Resolves to whether the page `takes`
   * it there, `shows` that it would, still `looksHeld` once the file is gone, which places around `leave` it to the browser, and whether it `hasPicker`, a way without dragging.
   */
  async dragFile(x, y, file, { settles }) {
    if (this.engine !== 'chromium') throw new UsageError(`assertDrops works in Chromium only, and this is ${this.engine}`);
    if (this.profile.hasTouch) throw new UsageError('nobody drags a file onto a page on a phone. Use a desktop device for assertDrops, such as "Desktop Chrome"');
    if (!existsSync(file)) throw new Error(`no such file: ${file}`);
    const { page } = this;
    const session = await this.context.newCDPSession(page);
    const state = await page.evaluateHandle(watchDrags);
    const data = { items: [], files: [resolve(file)], dragOperationsMask: 1 };
    const send = (type, at) => session.send('Input.dispatchDragEvent', { type, ...at, data });
    /** The first one only says that the file came. */
    const over = async (at) => {
      await state.evaluate((one) => one.forget());
      for (let i = 0; i < 2; i++) await send('dragOver', at);
      await sleep(30);
      return state.evaluate((one) => one.last);
    };
    const picture = () => page.screenshot({ animations: 'disabled', caret: 'hide' });
    const isSame = (a, b) => a.equals(b);
    try {
      await page.mouse.move(0, 0);
      const before = await picture();
      const area = { x, y };
      await send('dragEnter', area);
      const here = await over(area);
      await sleep(settles);
      const held = await picture();
      const takes = Boolean(here?.isTaken || here?.isField);
      const { width, height } = page.viewportSize();
      const leave = [];
      for (const down of [0.03, 0.35, 0.65, 0.97]) {
        for (const aside of [0.03, 0.5, 0.97]) {
          const at = { x: Math.round(width * aside), y: Math.round(height * down) };
          const there = await over(at);
          if (there && !there.isHandled && !there.isField && !there.isFrame) leave.push(at);
        }
      }
      await send('dragCancel', leave[0] ?? area);
      await sleep(settles);
      const after = await picture();
      const hasPicker = await state.evaluate((one) => one.hasPicker());
      return {
        takes, leave, hasPicker,
        shows: !isSame(before, held),
        looksHeld: !isSame(before, held) && isSame(held, after),
        drop: async () => {
          await send('dragEnter', area);
          await send('dragOver', area);
          await send('drop', area);
        },
        end: () => session.detach().catch(() => {}), // the page can be closed
      };
    } catch (err) {
      await session.detach().catch(() => {});
      throw err;
    } finally {
      await state.evaluate((one) => one.end()).catch(() => {});
      await state.dispose().catch(() => {});
    }
  }

  /** Whether a tap here opens a picker for files. It is closed without one. */
  async opensPicker(x, y) {
    const picker = this.page.waitForEvent('filechooser', { timeout: PICKER_TIMEOUT }).then(() => true, () => false);
    await this.tap(x, y);
    return picker;
  }

  /** Pick files in a picker that the page itself opened, or close it without any. */
  async #answerPicker(page, files) {
    for (const frame of page.frames()) {
      const wants = await frame.evaluate(openPicker).catch(() => undefined);
      if (!wants) continue;
      const tooMany = files?.length > 1 && !wants.multiple;
      await frame.evaluate(answerPicker, tooMany ? undefined : files);
      if (tooMany) throw new Error(ONE_FILE);
      return;
    }
  }

  /** Every page finds a camera that shows this picture, and no page has to ask for it. */
  async camera(file) {
    await this.#connect({ picture: (await readFile(file)).toString('base64') });
  }

  /** Every page finds a microphone that hears this sound, once each time a page starts to listen, and at once where one listens already. */
  async microphone(file) {
    const { size } = await stat(file);
    if (size > MAX_SOUND) throw new Error(`the sound is too big: ${Math.ceil(size / 1024 / 1024)} MB, and at most ${MAX_SOUND / 1024 / 1024} MB fit`);
    const sound = (await readFile(file)).toString('base64');
    if (!(await this.page.evaluate(canPlay, sound))) throw new Error(`this browser cannot play ${basename(file)}. Use a wav file`);
    await this.#connect({ sound });
    if (this.engine === 'firefox' && process.platform === 'linux' && !existsSync('/dev/snd')) this.#note(NO_SOUND_CARD);
  }

  async #connect(device) {
    Object.assign(this.#devices, device);
    await this.#devicesScript?.dispose();
    this.#devicesScript = await this.context.addInitScript(playDevices, this.#devices);
    // A frame can go away meanwhile.
    const frames = this.#pages.flatMap((page) => page.frames());
    await Promise.all(frames.map((frame) => frame.evaluate(playDevices, device).catch(() => {})));
  }

  /**
   * A link to a file can open a tab that stays empty. Not every browser closes it, and the flow goes on in the page
   * before. Playwright can report the download on that page, and the tab before or after it, so this looks at all tabs.
   */
  async #closeEmptyTabs() {
    await this.#lastDownload.download.path().catch(() => {}); // closing the tab earlier could stop the download
    for (const page of this.#pages.slice(1)) {
      if (!/^(about:blank)?$/.test(page.url())) continue;
      const empty = await page.evaluate(() => !document.body?.hasChildNodes()).catch(() => false);
      if (empty) await page.close().catch(() => {});
    }
  }

  /** The calendar of the field at this place, for `assertCalendar`, with what can be done with it. */
  async calendarOf(x, y, { timeout }) {
    const { page } = this;
    const state = await page.evaluateHandle(calendarField, [x, y]);
    const now = (how) => state.evaluate(calendarNow, how).catch((err) => { throw MOVING.test(err.message) ? new Error('the tap leads to another page, so no calendar opens there') : err; });
    const wait = async (isDone, time = timeout) => {
      for (const until = Date.now() + time; ; await sleep(50)) {
        if (!isDone(await now()) && Date.now() < until) continue;
        await sleep(SAVED_REST);
        return now();
      }
    };
    const isOpen = ({ days }) => days.length > 0;
    const press = async (key) => {
      await this.#input((tab) => tab.keyboard.press(key));
      await sleep(MENU_KEY_REST);
      return now();
    };
    /** Resolves to what the field holds after something was chosen, once more with the button that confirms it. */
    const chosen = async (before) => {
      const isOther = (look) => look.value !== before.value;
      const look = await wait(isOther, CHOICE_TIME);
      if (isOther(look) || !look.confirm) return look;
      await this.tap(look.confirm.x, look.confirm.y);
      return wait(isOther, CHOICE_TIME);
    };
    let opener = { x, y };
    return {
      isNative: await state.evaluate(({ isNative }) => isNative),
      end: () => state.dispose().catch(() => {}),
      /** Opens the calendar with a tap, and taps a day. Resolves to nothing if none opens. */
      pick: async () => {
        await now({ remember: true });
        await this.tap(x, y);
        let open = await wait(isOpen);
        if (!isOpen(open) && open.beside) {
          opener = open.beside;
          await this.tap(opener.x, opener.y);
          open = await wait(isOpen);
        }
        if (!isOpen(open)) return undefined;
        const free = open.days.filter(({ isOff, isIn, isHere }) => !isOff && isIn && !isHere);
        // One that cannot be a month or the end of a year.
        const isClear = ({ day }) => day > 12 && day < 24 && !open.value.includes(String(day));
        const day = free.find((one) => isClear(one) && one.day > 14) ?? free.find(isClear) ?? free.find((one) => one.day > 12) ?? free[0];
        if (!day) return { isFull: true };
        await this.tap(day.x, day.y);
        const after = await chosen(open);
        return { day: day.day, before: open, after, other: free.find(({ day: one }) => one > 12 && one !== day.day && Math.abs(one - day.day) < 3)?.day };
      },
      /** Writes a date into the field as it stands there, with another day. */
      write: async (text) => {
        await now({ focus: true });
        await this.#input(async (tab) => {
          await tab.keyboard.press('ControlOrMeta+a');
          await tab.keyboard.type(text);
          await tab.keyboard.press('Tab');
        });
        await sleep(OPEN_REST);
        const { value } = await now();
        await press('Escape');
        return value;
      },
      /** Opens the calendar with keys alone and chooses another day with them. */
      byKeys: async () => {
        await press('Escape');
        await this.page.evaluate(() => document.activeElement?.blur());
        await sleep(SAVED_REST);
        let look = await now({ remember: true });
        if (isOpen(look)) return { isStuck: true };
        const before = look;
        look = await now({ focus: true });
        // Enter in a text field would send the form.
        const keys = !look.hasStop ? [] : look.isField ? ['', 'ArrowDown', 'Alt+ArrowDown'] : ['', 'Enter', 'Space', 'ArrowDown'];
        for (const key of keys) {
          if (key) await press(key);
          look = await wait(isOpen, KEY_TIME);
          if (isOpen(look)) break;
        }
        // The button with the calendar on it stands beside the field.
        for (let i = 0; i < 2 && !isOpen(look) && (look.isField || !look.hasStop); i++) {
          look = await press('Tab');
          if (!look.onButton) continue;
          await press('Enter');
          look = await wait(isOpen, KEY_TIME);
        }
        if (!isOpen(look)) return { opens: false, noStop: !before.hasStop };
        const seen = { opens: true };
        // Some keep the keyboard in the field and only mark the day.
        if (look.at === undefined) {
          const { marked } = look;
          look = await press('ArrowRight');
          if (isOpen(look) && look.at === undefined && look.marked !== undefined && look.marked !== marked) {
            await press('Enter');
            const { value } = await chosen(before);
            return { ...seen, moves: true, day: look.marked, value, takes: value !== before.value };
          }
        }
        for (let i = 0; i < CALENDAR_STOPS && isOpen(look) && look.at === undefined; i++) look = await press(i || !look.isField ? 'Tab' : 'ArrowDown');
        if (look.at !== undefined) {
          const from = look.at;
          for (const key of ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp']) {
            look = await press(key);
            if (!isOpen(look) || (look.at !== undefined && look.at !== from)) break;
          }
          seen.moves = isOpen(look) && look.at !== undefined && look.at !== from;
          if (seen.moves) {
            seen.day = look.at;
            await press('Enter');
            seen.value = (await chosen(before)).value;
            seen.takes = seen.value !== before.value;
          }
        }
        return seen;
      },
      /** Whether Escape closes the calendar and leaves the keyboard somewhere. */
      close: async () => {
        await now({ remember: true });
        await this.tap(opener.x, opener.y);
        if (!isOpen(await wait(isOpen))) return undefined;
        await press('Escape');
        return !isOpen(await wait((look) => !isOpen(look), CHOICE_TIME));
      },
    };
  }

  /** Does the work with the page as somebody in this time zone sees it when it is opened anew. Resolves to nothing where no zone can be set. */
  async inZone(timezoneId, work) {
    if (this.engine !== 'chromium' || this.#settings.timezoneId) return undefined;
    const session = await this.context.newCDPSession(this.page);
    try {
      await session.send('Emulation.setTimezoneOverride', { timezoneId });
      await this.reload();
      return await work();
    } finally {
      await session.send('Emulation.setTimezoneOverride', { timezoneId: '' }).catch(() => {});
      await session.detach().catch(() => {});
    }
  }

  /** The slider at this place, for `assertRange`, with what can be done with it. Resolves to nothing if there is none. */
  async rangeOf(x, y) {
    const state = await this.page.evaluateHandle(sliderNear, [x, y]);
    const end = () => state.dispose().catch(() => {});
    if (!(await state.evaluate(({ knobs }) => Boolean(knobs)))) return void (await end());
    const now = (how) => state.evaluate(rangeNow, how);
    /** Resolves to the slider once it rests. */
    const rest = async () => {
      let last;
      for (const until = Date.now() + CHOICE_TIME; ; ) {
        await sleep(KEY_REST);
        const look = await now();
        const text = JSON.stringify(look.knobs.map(({ share, said }) => [share, said]));
        if (text === last || Date.now() > until) return look;
        last = text;
      }
    };
    const placeAt = ({ line, isVertical }, share) => {
      const along = line.start + line.length * share;
      return isVertical ? { x: line.across, y: along } : { x: along, y: line.across };
    };
    return {
      now,
      end,
      byFinger: this.#hasFingers,
      /** Takes the knob of this number to a share of the way. */
      drag: async (knob, share) => {
        const look = await now();
        const { at } = look.knobs[knob];
        const to = placeAt(look, share);
        await this.#slide(at, look.isVertical ? { x: at.x, y: to.y } : { x: to.x, y: at.y });
        return rest();
      },
      tap: async (share) => {
        const { x: left, y: top } = placeAt(await now(), share);
        await this.tap(left, top);
        return rest();
      },
      press: async (knob, key) => {
        const before = await now({ focus: knob });
        await this.#input((tab) => tab.keyboard.press(key));
        return { before, after: await rest() };
      },
    };
  }

  /** Follows the links to parts of the page, and opens the addresses of these parts. Resolves to where people land each time. */
  async followJumps() {
    const { page } = this;
    const links = await page.evaluateHandle(jumpLinks);
    const rest = async (now) => {
      let last;
      let since = Date.now();
      for (const until = Date.now() + JUMP_TIME; ; await sleep(50)) {
        const look = await now();
        const text = JSON.stringify(look);
        if (text !== last) [last, since] = [text, Date.now()];
        if ((look.isIn && Date.now() - since >= JUMP_REST) || Date.now() > until) return look;
      }
    };
    try {
      const all = await links.evaluate((found) => found.map(({ hash, name }) => ({ hash, name })));
      const start = await page.evaluate(() => scrollY);
      const jumps = [];
      for (const [i, { hash, name }] of all.slice(0, MOST_JUMPS).entries()) {
        const now = (how) => links.evaluate(jumpNow, { i, ...how });
        const { at } = await now({ go: true });
        // The Tab key after the last jump can have started a smooth scroll to the next link, which would cut off this one.
        await page.evaluate(scrollSettled, JUMP_SETTLE);
        await (at ? this.tap(at.x, at.y) : this.#input((tab) => tab.keyboard.press('Enter')));
        const landed = await rest(now);
        // Safari's Tab key passes over links.
        let focus;
        if (landed.isIn && this.engine !== 'webkit') {
          await this.#input((tab) => tab.keyboard.press('Tab'));
          ({ focus } = await now());
        }
        jumps.push({ hash, name, landed, focus });
      }
      const address = page.url().split('#')[0];
      await page.evaluate((top) => scrollTo({ top, behavior: 'instant' }), start);
      await this.#aside(async (inTab) => {
        for (const jump of jumps.slice(0, MOST_ADDRESSES)) jump.opened = await inTab(async (tab) => {
          await tab.goto(address + jump.hash, { waitUntil: 'load' });
          const nothing = await tab.evaluateHandle(() => undefined);
          return rest(() => nothing.evaluate(jumpNow, { hash: jump.hash }));
        });
      });
      return { jumps, more: all.length - jumps.length };
    } finally {
      await links.dispose().catch(() => {});
    }
  }

  /** What the tables of the page show, for `assertExports`. */
  async tablesShown() {
    return (await this.#answerOf((page) => page.evaluate(tablesShown))) ?? { tables: [] };
  }

  /** Tap what starts a download, and wait for the whole file. */
  async download(x, y, { timeout = DOWNLOAD_TIMEOUT } = {}) {
    const timer = new AbortController();
    const late = sleep(timeout, timer.signal).then(() => null, () => null);
    const started = new Promise((resolve) => (this.#downloading = resolve));
    try {
      await this.tap(x, y);
      const download = await Promise.race([started, late]);
      if (!download) throw new Error(`no download started within ${timeout / 1000}s after tapping this`);
      const name = download.suggestedFilename();
      const path = await Promise.race([download.path().catch(() => undefined), late]);
      if (path === null) throw new Error(`the download "${name}" was not complete after ${timeout / 1000}s`);
      await this.#closeEmptyTabs();
      if (!path) throw new Error(`the download "${name}" failed: ${readable((await download.failure()) ?? 'unknown reason')}`);
      return { name, content: await readFile(path) };
    } finally {
      this.#downloading = undefined;
      timer.abort();
    }
  }

  async network(state) {
    const before = this.#slow;
    this.#slow = undefined;
    before?.end();
    await Promise.all((before?.sessions ?? []).map((session) => session.detach().catch(() => {}))); // its page can be closed
    this.#settings.offline = state === 'offline';
    await this.context.setOffline(this.#settings.offline);
    if (state !== 'slow') return;
    let end;
    const ended = new Promise((resolve) => (end = resolve));
    this.#slow = { sessions: [], end, ended };
    if (!this.#mocks.length) await this.#takeRequests();
    await Promise.all(this.#pages.map((page) => this.#slowDown(page).catch((err) => page.isClosed() || Promise.reject(err))));
  }

  /** Only Chromium can bring data slowly. The late start of each request comes from `#takeRequests`, in every engine. */
  async #slowDown(page) {
    if (this.engine !== 'chromium') return;
    const slow = this.#slow;
    const session = await this.context.newCDPSession(page);
    slow.sessions.push(session);
    await session.send('Network.emulateNetworkConditions', { offline: false, latency: 0, ...SLOW });
    if (slow !== this.#slow) await session.detach(); // it ended meanwhile
  }

  /** From here on, answer requests to an address that holds this one, or let them through to the server again. */
  async mock({ address, method, status, body, file, times = Infinity, delay, off }) {
    const first = !this.#mocks.length;
    const saved = file === undefined ? undefined : await readFile(file);
    // One that ends by itself lies over those before it, which go on after it.
    const isOver = (m) => m.address === address && (!method || m.method === method) && times === Infinity;
    // What still waits for its answer gets it now.
    for (const old of this.#mocks.filter(isOver)) old.end();
    this.#mocks = this.#mocks.filter((m) => !isOver(m));
    if (off) return;
    const text = typeof body === 'string' ? body : body === undefined ? '' : JSON.stringify(body);
    let end;
    const ended = new Promise((resolve) => (end = resolve));
    const isOwn = status !== undefined || body !== undefined || Boolean(saved);
    const contentType = (saved && TYPES[extname(file).slice(1).toLowerCase()]) ?? typeOf(saved?.toString() ?? text);
    this.#mocks.unshift({ address, method, isOwn, status: status ?? 200, body: saved ?? text, contentType, left: times, delay, end, ended });
    if (first && !this.#slow) await this.#takeRequests();
  }

  /** Answer for the server at the other end of a WebSocket. Only what connects from now on. */
  async socket(settings) {
    await this.#sockets.set(settings);
    await this.#answerSockets();
  }

  /** The live connections of this tab, from the next page on. They go to the real server. */
  async liveLine(address) {
    const line = new LiveLine(address);
    await line.route(this.page);
    return line;
  }

  async #answerSockets() {
    if (this.#answersSockets || !this.#sockets.isUsed) return;
    this.#answersSockets = true;
    await this.#sockets.route(this.context);
  }

  /** Take every request first, for the answers of `mock` and for a slow network. */
  async #takeRequests() {
    await this.context.unrouteAll();
    await this.context.route('**/*', untilGone(async (route) => {
      if (this.#isCut) return route.abort('internetdisconnected');
      const request = route.request();
      const address = decoded(request.url());
      // Before some requests to another site, the browser asks whether that site allows them.
      const asked = await request.headerValue('access-control-request-method');
      const mock = this.#mocks.find((m) => m.left && address.includes(m.address) && (!m.method || m.method === (asked ?? request.method())));
      if (mock && !asked) mock.left--;
      if (mock?.isOwn) this.#mocked.add(request);
      if (this.#held && !mock?.isOwn && !asked && changesServer(request)) {
        const line = `${request.method()} ${readable(request.url())}`;
        if (this.#usual?.isOpening) this.#usual.lines.add(line);
        else if (!this.#usual?.lines.has(line)) {
          this.#held.push(line);
          return route.abort('aborted');
        }
      }
      // The timers must not keep the program alive at the end of a flow.
      const wait = (time, ended) => Promise.race([ended, new Promise((resolve) => setTimeout(resolve, time).unref())]);
      const isLate = Boolean(!asked && (mock?.delay || this.#slow));
      if (isLate && !mock?.delay) await wait(SLOW_START, this.#slow.ended);
      // After a wait, the page can be gone.
      const send = (work) => (isLate ? work.catch(() => {}) : work);
      if (!mock) return send(route.fallback());
      if (mock.delay && !asked) await wait(mock.delay, mock.ended);
      if (!mock.isOwn) return send(route.fallback());
      if (!asked) this.#note(`${request.method()} ${readable(request.url())} got the answer of the mock step, ${mock.status}`);
      // A page may read an answer from another site only if that site says so.
      const origin = (await request.headerValue('origin')) ?? '*';
      const headers = { 'access-control-allow-origin': origin, ...(origin !== '*' && { 'access-control-allow-credentials': 'true' }) };
      if (asked) {
        Object.assign(headers, { 'access-control-allow-methods': asked, 'access-control-allow-headers': (await request.headerValue('access-control-request-headers')) ?? '' });
        return route.fulfill({ status: 204, headers });
      }
      await send(route.fulfill({ status: mock.status, body: mock.body, contentType: mock.contentType, headers }));
    }));
    await untilTold(this.page);
  }

  /** Leave a cookie or an entry of `localStorage` for a site, as if the browser had been there before. */
  async store(kind, { name, value, address }) {
    const opened = this.#pages.some((page) => page.url() !== 'about:blank');
    const shown = this.page.url();
    const site = new URL(address ? toAddress(address) : shown);
    if (!/^https?:$/.test(site.protocol)) throw new Error(`${kind} needs the address of the site that gets it, such as https://example.com`);
    const { origin } = site;
    if (kind === 'cookie') {
      const cookie = { name, value, url: origin };
      this.#given.cookies.push(cookie);
      await this.context.addCookies([cookie]).catch(() => {
        throw new Error(`the browser refuses the cookie "${name}"`); // its own words repeat the value
      });
    } else if (!opened) {
      this.#given.stored = [...this.#given.stored.filter((e) => e.origin !== origin || e.name !== name), { origin, name, value }];
      await this.#give();
    } else if (new URL(shown).origin === origin) {
      await this.page.evaluate(([key, text]) => localStorage.setItem(key, text), [name, value]);
    } else throw new Error(`localStorage for ${origin} has to come before the first open, or after that site is open`);
  }

  /** All that keeps somebody signed in, on every site of this flow. */
  async session() {
    // A page can keep a key in its database that no script may read. The rest is still worth having.
    const state = await this.context.storageState({ indexedDB: true }).catch(() => this.context.storageState());
    if (!state.cookies.length && !state.origins.length) throw new Error('there is nothing to keep: no page has left a cookie or stored anything. A sign-in in sessionStorage ends with its tab');
    return state;
  }

  async useSession(state) {
    if (this.#pages.some((page) => page.url() !== 'about:blank')) throw new Error('useSession has to come before the first open');
    this.#given.session = state;
    await this.#give();
  }

  async #give() {
    const { cookies, stored, session } = this.#given;
    const origins = new Map(session?.origins.map((site) => [site.origin, { ...site, localStorage: [...(site.localStorage ?? [])] }]));
    for (const { origin, name, value } of stored) {
      const site = origins.get(origin) ?? { origin, localStorage: [] };
      site.localStorage = [...site.localStorage.filter((e) => e.name !== name), { name, value }];
      origins.set(origin, site);
    }
    if (session || origins.size) await this.context.setStorageState({ cookies: session?.cookies ?? [], origins: [...origins.values()] });
    if (cookies.length) await this.context.addCookies(cookies);
  }

  /** Forget who is signed in, or all that sites keep in this browser. The pages stay open, as when a session runs out. */
  async forget(what) {
    const { session } = this.#given;
    if (what === 'cookies') {
      Object.assign(this.#given, { cookies: [], session: session && { ...session, cookies: [] } });
      return this.context.clearCookies();
    }
    this.#given = { cookies: [], stored: [], session: undefined };
    const frames = this.#pages.flatMap((page) => page.frames()).filter((frame) => /^https?:/.test(frame.url()));
    // With a page open, Playwright's own way would leave databases that wait to be deleted, and the page could not open them.
    if (!frames.length) return this.context.setStorageState({ cookies: [], origins: [] });
    await this.context.clearCookies();
    // A frame can leave meanwhile, and some may keep nothing.
    await Promise.all(frames.map((frame) => soon(frame.evaluate(emptyStores), READ_TIME)));
  }

  /** Set the clock of all pages. It goes on from there. A time without an offset counts in the zone of the browser. */
  async setClock(at) {
    const again = Boolean(this.#clock) && this.#hasClock;
    // JavaScript takes a date alone for midnight in London.
    const time = at === 'now' ? Date.now() : await this.page.evaluate((text) => new Date(text).getTime(), /T/.test(at) ? at : `${at}T00:00`);
    if (again) await this.context.clock.setSystemTime(time);
    else await this.context.clock.install({ time });
    this.#clock = at;
  }

  /** Let time pass at once, as for a phone that slept. A timer that was due goes off, but only once. */
  async forward(ms) {
    if (!this.#hasClock) throw new Error('forward needs a clock from the start. Put the step "clock: now" before the open step');
    await this.context.clock.fastForward(ms);
    await this.#react();
  }

  async setLanguage(code) {
    await this.#startOver('language', { locale: code });
  }

  async setTimezone(zone) {
    await this.#startOver('timezone', { timezoneId: zone });
  }

  /** A browser takes these only for a new window. An open page would lose what the flow did in it. */
  async #startOver(step, settings) {
    if (this.#pages.some((page) => page.url() !== 'about:blank')) throw new Error(`in a browser, ${step} has to come before the first open`);
    await this.#newWindow(settings);
  }

  async #newWindow(settings) {
    Object.assign(this.#settings, settings);
    await this.context.close();
    await this.#openContext();
  }

  /** `light` or `dark`, for the pages that are open and those that open later. */
  async appearance(mode) {
    await this.#look({ colorScheme: mode });
  }

  /**
   * Many pages choose their theme in their first script, before `emulateMedia` reaches a new tab. Playwright reads these
   * settings for each tab before it loads, but only takes them for a new context. Without this inner part of it, tabs
   * still get them a moment later. Firefox keeps the settings itself and has to be told.
   */
  async #lookInNewTabs() {
    const inner = this.context._connection?.toImpl?.(this.context);
    if (!inner?._options) return;
    Object.assign(inner._options, this.#media);
    await inner.doUpdateDefaultEmulatedMedia?.();
  }

  /** What the person asks their device for, in addition to what they asked for before. */
  async prefers(what) {
    if (what === 'forced colors' && this.engine === 'webkit') throw new UsageError('Safari has no forced colors. Use Chromium or Firefox');
    await this.#look(PREFERS[what]);
  }

  /** Show pages as somebody sees them who does not see all colors, or not clearly. */
  async vision(sees) {
    if (this.engine !== 'chromium') throw new UsageError(`${this.engine} cannot show a page as other people see it. Use Chromium for vision`);
    this.#vision = VISIONS[sees];
    await Promise.all(this.#pages.map((page) => this.#showAsSeen(page)));
  }

  async #showAsSeen(page) {
    if (!this.#visionSessions.has(page)) this.#visionSessions.set(page, this.context.newCDPSession(page));
    const session = await this.#visionSessions.get(page);
    await session.send('Emulation.setEmulatedVisionDeficiency', { type: this.#vision });
  }

  /** Let pages run as on a slower device. */
  async cpu(speed) {
    if (this.engine !== 'chromium') throw new UsageError(`${this.engine} cannot run pages more slowly. Use Chromium for cpu`);
    this.#pace = PACES[speed];
    await Promise.all(this.#pages.map((page) => this.#setPace(page)));
  }

  async #setPace(page) {
    if (!this.#paceSessions.has(page)) this.#paceSessions.set(page, this.context.newCDPSession(page));
    const session = await this.#paceSessions.get(page);
    await session.send('Emulation.setCPUThrottlingRate', { rate: this.#pace });
  }

  async #look(media) {
    Object.assign(this.#media, media);
    await this.#lookInNewTabs();
    await Promise.all(this.#pages.map((page) => page.emulateMedia(this.#media)));
  }

  /** Turn the phone. The bars of its browser take another part of the screen then, so Playwright has a size for each way. */
  async rotate(orientation) {
    if (!this.profile.hasTouch) throw new UsageError(`rotate needs a phone or a tablet, such as the device "iPhone 17". ${this.name} does not turn`);
    const upright = this.name.replace(/ landscape$/, '');
    this.#screen = playwright.devices[orientation === 'landscape' ? `${upright} landscape` : upright].viewport;
    await this.#resize();
    return true;
  }

  /** Does this while the phone is held the other way, or while the window of a desktop is as narrow as half a screen or wide again. */
  async whileTurned(work) {
    const screen = this.#screen;
    const { width, height } = screen ?? this.profile.viewport;
    const upright = this.name.replace(/ landscape$/, '');
    const other = playwright.devices[height > width ? `${upright} landscape` : upright]?.viewport;
    this.#screen = this.profile.hasTouch ? other ?? { width: height, height: width } : { width: width > NARROW_WINDOW ? NARROW_WINDOW : WIDE_WINDOW, height };
    try {
      await this.#resize();
      return await work();
    } finally {
      this.#screen = screen;
      await this.#resize();
    }
  }

  /** How far down the page is, and how far it can go. */
  async placeNow() {
    return this.page.evaluate(() => ({ top: scrollY, height: innerHeight, most: (document.scrollingElement ?? document.documentElement).scrollHeight - innerHeight }));
  }

  /** Larger text as in Chrome on Android, or after Ctrl and + on a desktop: all of the page grows, so less fits next to each other. */
  async textSize(size) {
    this.#textScale = TEXT_SCALES[size];
    await this.#resize();
  }

  async #resize() {
    const { width, height } = this.#screen ?? this.profile.viewport;
    this.#resized = true;
    this.#settings.viewport = { width: Math.round(width / this.#textScale), height: Math.round(height / this.#textScale) };
    await Promise.all(this.#pages.map((page) => page.setViewportSize(this.#settings.viewport)));
  }

  async key(key) {
    const wait = this.#keyWaits - Date.now();
    this.#keyWaits = 0;
    if (wait > 0) await Promise.race([focusMoves(this.page.mainFrame(), wait).catch(() => {}), sleep(wait)]);
    if (this.#tapped?.onSlider && this.profile.hasTouch) await focusSlider(this.page.mainFrame(), this.#tapped).catch(() => {}); // a finger does not
    // A single letter stays as it is: Playwright holds Shift for a capital one.
    const nameOf = (part) => BROWSER_KEYS[part.toLowerCase()] ?? (part.length > 1 ? part[0].toUpperCase() + part.slice(1) : part);
    const names = key.split(/(?<=.)\+/).map(nameOf).join('+');
    if (RELOADS.test(names)) return this.#reload(names);
    await this.#input((page) => page.keyboard.press(names)).catch((err) => {
      if (!/Unknown key/.test(err.message)) throw err;
      throw new Error(`unknown key "${key}". Use a name such as enter, tab, escape, down, pageDown, f5 or ctrl+k`, { cause: err });
    });
    if (names === 'Enter') {
      await this.#react();
      await this.#checkDate({ stays: true }); // Elastic UI reads the date then, and keeps the focus
    }
    else if (/Tab$/.test(names)) await this.#checkDate();
  }

  /**
   * Presses these keys one after the other while no field has the cursor, for `assertShortcuts`, until something happens. Resolves to the key that did it, or nothing.
   * What would change something on the server is held back.
   */
  async firstKeyThatActs(keys) {
    const { page } = this;
    const address = page.url();
    await page.evaluate(cursorIn);
    await page.evaluate(watchChanges);
    await sleep(BEFORE_KEYS);
    await page.evaluate(() => globalThis.__keys.settle());
    await this.holdBack(true);
    try {
      for (const key of keys) {
        const held = this.#held.length;
        await page.keyboard.press(key);
        await sleep(AFTER_KEY);
        // Without an answer, another page is on its way.
        if (page.url() !== address || this.#held.length > held || (await page.evaluate(keyHit).catch(() => true))) return key;
      }
      return undefined;
    } finally {
      await this.holdBack(false).catch(() => {});
    }
  }

  /** The kinds of fields on the page that take letters. */
  kindsOfFields() {
    return this.page.evaluate(cursorIn);
  }

  /** What the page was before and is after this key, pressed with the cursor in a field of this kind, or in none. Without a key it only waits as long. */
  async afterKey(key, { into } = {}) {
    const { page } = this;
    const address = page.url();
    await page.evaluate(cursorIn, into);
    const before = await this.linesAtRest({ most: KEYS_REST });
    const focus = await page.evaluate(inFocus);
    const tabs = this.context.pages().length;
    await this.holdBack(true);
    try {
      const held = this.#held.length;
      if (key) await page.keyboard.press(key);
      const after = await this.linesAtRest({ least: SAVED_REST, most: KEYS_REST });
      const now = await page.evaluate(inFocus).catch(() => focus);
      return { before, after, address, landed: page.url(), sent: this.#held.slice(held), tabs: this.context.pages().length - tabs, state: now && now !== focus ? { what: 'focus', from: '', to: now } : undefined };
    } finally {
      await this.holdBack(false).catch(() => {});
    }
  }

  /** Press a key that reloads the page, unless the page keeps it for itself. */
  async #reload(names) {
    const { page } = this;
    const heard = await page.evaluateHandle(() => {
      const heard = {};
      addEventListener('keydown', function last(e) {
        if (/^(Control|Shift|Meta)$/.test(e.key)) return;
        removeEventListener('keydown', last);
        heard.kept = e.defaultPrevented;
      });
      return heard;
    });
    await this.#input(() => page.keyboard.press(names));
    const kept = await heard.evaluate((h) => h.kept).catch(() => true); // the page went on by itself
    if (kept) return;
    this.#reloading = true;
    await page.reload().finally(() => (this.#reloading = false));
  }

  /** A page that loads itself again loses what was open or typed in it, and looks just the same. */
  async #seeReload(page) {
    if (this.#reloading) return;
    if (await page.evaluate(() => performance.getEntriesByType('navigation')[0]?.type === 'reload')) this.#note('the page loaded itself again, so what was open or typed in it is gone');
  }

  /**
   * Scrolls what is under the finger. Where nothing moves, a finger of its own pulls, as for a page that loads anew then.
   * Returns whether anything moved, where that is known.
   * `toScroll` is for getting somewhere: a list then moves at once, without a finger that has to rest after each swipe.
   */
  async swipe(direction, on, { toScroll = false } = {}) {
    if (await this.#isEnlarged()) return this.#pan(direction, on);
    const [from, to] = swipePoints(this.screenSize(), direction, on);
    const scroll = () => scrollAt(this.page.mainFrame(), from, { x: from.x - to.x, y: from.y - to.y });
    // The stroke for a low row begins beside it where the screen ends too soon.
    const middle = on && (on.at ?? center(on));
    if (!this.#hasFingers && on && !this.profile.hasTouch) {
      // Some scripts go further than the wheel asks, and rows in between would never show.
      const share = toScroll ? 0.6 : 1;
      if ((await scroll()) || (await this.#movesBy(() => this.#wheel(middle, { x: (from.x - to.x) * share, y: (from.y - to.y) * share })))) return true;
      // Some rows of pictures and rows of a list move to the side for a mouse that pulls them.
      if (toScroll || from.y !== to.y) return false;
      const stroke = await this.#besideButtons(from, to, on);
      return this.#movesBy(() => this.#slide(...stroke, 0, true));
    }
    if (!this.#hasFingers || (toScroll && !on)) {
      if (await scroll()) return true;
      // Flutter moves its lists itself. A wheel turned over a map would zoom it instead.
      if (!(await this.page.mainFrame().evaluate(() => Boolean(document.querySelector('flutter-view,flt-glass-pane'))))) return false;
      if (this.#hasFingers) return this.#movesBy(() => this.#slide(from, to));
      return !this.profile.hasTouch && this.#movesBy(() => this.#wheel(from, { x: from.x - to.x, y: from.y - to.y }));
    }
    if (!on) return (await scroll()) || this.#movesBy(() => this.#slide(from, to));
    // Rows that react to a finger need a real one, which scrolls too. Playwright moves no finger in the other engines.
    const slide = async () => this.#slide(...(await this.#besideButtons(from, to, on)));
    if (!toScroll) return slide();
    if ((await scroll()) || (await this.#movesBy(slide))) return true;
    // A list that a script moves, and that lies all beside that stroke: a short one from the row itself.
    const { width, height } = this.screenSize();
    const end = { up: { y: 0.04 * height }, down: { y: 0.96 * height }, left: { x: 0.1 * width }, right: { x: 0.9 * width } }[direction];
    return this.#movesBy(() => this.#slide(middle, { ...middle, ...end }));
  }

  /** The same stroke, a bit to the side where it would begin on a button that lies over the row, such as an arrow to the next picture. */
  async #besideButtons(from, to, on) {
    if (!on.width || !on.height) return [from, to];
    const isUpright = from.x === to.x;
    const { x: across, y: down } = from;
    const at = isUpright ? on.x + on.width / 2 - across : on.y + on.height / 2 - down;
    const reach = (isUpright ? on.width : on.height) * 0.4;
    const by = [0, at - reach / 2, at + reach / 2, at - reach, at + reach].map((move) => (isUpright ? { x: Math.round(move), y: 0 } : { x: 0, y: Math.round(move) }));
    const side = await this.page.mainFrame().evaluate(clearSide, [from, on.at ?? center(on), by]);
    return [from, to].map(({ x, y }) => ({ x: x + side.x, y: y + side.y }));
  }

  /** Turn the wheel, for a row or a map that a script moves. */
  async #wheel({ x, y }, by) {
    await this.#input(async (page) => {
      await page.mouse.move(x, y);
      await page.mouse.wheel(by.x, by.y);
    });
    await sleep(REACTION_TIME);
  }

  /** Whether the page is zoomed right now, and not only an earlier one or before two fingers made it small again. */
  async #isEnlarged() {
    return this.#zoomed && Math.abs((await this.#glass(this.page)).scale - 1) > 0.01;
  }

  /** On a zoomed page only a finger reaches every part. Returns whether anything moved. */
  async #pan(direction, on) {
    const { left, top, width, height } = await this.#glass(this.page);
    const [from, to] = swipePoints({ width, height }, direction, on && { ...on, x: on.x - left, y: on.y - top, ...(on.at && { at: { x: on.at.x - left, y: on.at.y - top } }) }).map(({ x, y }) => ({ x: x + left, y: y + top }));
    if (on) return this.#slide(from, to);
    // Without a rest at the end, the page would go on moving by itself.
    return this.#movesBy(() => this.#slide(from, to, PAN_REST));
  }

  /** Whether something on the screen is elsewhere or different after `act`. */
  async #movesBy(act) {
    // An enlarged picture can fill the screen, and moves although no element shows it.
    const where = async () => JSON.stringify([await this.elements(), await this.page.evaluate(() => [scrollX, scrollY, visualViewport.offsetLeft, visualViewport.offsetTop])]);
    const before = await where();
    await act();
    // A page that loads anew at this moment has no answer, and did react.
    return (await where().catch(() => undefined)) !== before;
  }

  /** Two fingers on a phone. On a desktop the wheel with Ctrl held, which is also what a browser makes of two fingers on a touchpad. */
  async zoom(direction, on) {
    if (!this.#hasFingers) {
      const { x, y } = center(on ?? { x: 0, y: 0, ...this.screenSize() });
      return this.#input(async (page) => {
        await page.mouse.move(x, y);
        await page.keyboard.down('Control');
        await page.mouse.wheel(0, direction === 'in' ? -WHEEL_NOTCH : WHEEL_NOTCH);
        await page.keyboard.up('Control');
      });
    }
    this.#zoomed = true;
    await this.#input(async (page) => {
      // The fingers move over the glass. Chromium wants them in the size that the page has at that moment.
      let { left, top, width, height, scale } = await this.#glass(page);
      const area = on && { x: (on.x - left) * scale, y: (on.y - top) * scale, width: on.width * scale, height: on.height * scale };
      const [from, to] = pinchPoints({ width: width * scale, height: height * scale }, direction, area);
      const finger = fingerOn(page, await this.context.newCDPSession(page));
      const touch = (type, points) => finger.send({ type, touchPoints: points.map(({ x, y }, id) => ({ x: x / scale, y: y / scale, id })) });
      await touch('touchStart', from);
      for (let i = 1; i <= DRAG_MOVES; i++) {
        const along = (a, b) => a + ((b - a) * i) / DRAG_MOVES;
        ({ scale } = await this.#glass(page));
        await touch('touchMove', from.map((start, id) => ({ x: along(start.x, to[id].x), y: along(start.y, to[id].y) })));
        await sleep(DRAG_PAUSE);
      }
      await touch('touchEnd', []);
      await finger.leave();
    });
  }

  /** Playwright moves fingers in Chromium only. */
  get #hasFingers() {
    return this.profile.hasTouch && this.engine === 'chromium';
  }

  /** The part of the page that is on the screen, and how large it is drawn. Touches count from its corner. */
  async #glass(page) {
    const whole = { left: 0, top: 0, ...page.viewportSize(), scale: 1 };
    if (!this.#zoomed) return whole;
    const look = () => ({ left: visualViewport.offsetLeft, top: visualViewport.offsetTop, width: visualViewport.width, height: visualViewport.height, scale: visualViewport.scale });
    return page.evaluate(look).catch(() => whole); // another page can be on its way
  }

  /** Whether the page still waits for an answer, such as more rows for a list without end. */
  loading() {
    return this.#asked.size > 0;
  }

  /** Whether an element is still on its way to its place, so that a tap would miss it. */
  async isMoving(element) {
    return isMovingIn(this.page.mainFrame(), aimAt(element), { x: element.x, y: element.y, width: element.width, height: element.height, whole: element.whole }).catch(() => false); // the page can go away meanwhile
  }

  /** Where words stand in the longer text of `element`: their `start`, `end` and `middle`. Nothing where they are the whole text. */
  async placeOf(words, element) {
    if (!words || plain(element.text) === plain(words)) return null;
    const place = await wordsAt(this.page.mainFrame(), aimAt(element), words).catch(() => null); // the page can go away meanwhile
    const isIn = ({ x, y }) => x >= element.x && x <= element.x + element.width && y >= element.y && y <= element.y + element.height;
    return place && Object.values(place).every(isIn) ? place : null;
  }

  /** Scroll to words in the longer text of `element` where they are out of sight, as in a log. Returns whether anything moved. */
  async showWords(words, element) {
    if (!words || plain(element.text) === plain(words)) return false;
    return Boolean(await wordsAt(this.page.mainFrame(), aimAt(element), words, { show: true }).catch(() => false)); // the page can go away meanwhile
  }

  /** Tap an empty place beside `element`, which closes a list or a calendar that lies over it. Returns whether there was one to tap. */
  async tapBeside(element) {
    const spot = await emptySpotBeside(this.page.mainFrame(), element, aimAt(element)).catch(() => null); // the page can go away meanwhile
    if (spot) await this.tap(spot.x, spot.y);
    return Boolean(spot);
  }

  /** Scroll `element` out from under a bar that stays in its place. Returns whether the page moved. */
  async uncover(element) {
    const moved = await uncoverAt(this.page.mainFrame(), aimAt(element)).catch(() => false); // the page can go away meanwhile
    if (moved) await sleep(50); // a page can move its own parts along
    return moved;
  }

  /** Why something with this name is in the page and does not show, where only the pointer makes it show. */
  async whyHidden({ text, id }) {
    const words = await hoverPlaceIn(this.page.mainFrame(), { text, id }).catch(() => null);
    if (words === null) return undefined;
    const [part, beside] = words ? [`the row of "${words}"`, `beside "${words}"`] : ['its part of the page', 'beside it'];
    return this.profile.hasTouch ? `It shows only after a tap on ${part}, on a spot ${beside} that does nothing else` : `It shows only while the pointer is over ${part}, so put a hover step on that first`;
  }

  /** Scroll to what has this text or id, in whatever list it is. Returns whether it shows now. */
  async reveal({ text, id, exact }, { onlyAsk = false, enabled = false } = {}) {
    return revealIn(this.page.mainFrame(), { text, id, exact, onlyAsk, enabled }).catch(() => false); // the page can go away meanwhile
  }

  /** The list at a point, or null when only the page scrolls there. */
  async scrollArea(point, direction) {
    return scrollAreaAt(this.page.mainFrame(), point, direction === 'left' || direction === 'right');
  }

  /** Open the next closed branch of a tree that has one of these `words` in its row. Returns whether there was one. */
  async openBranch(words) {
    const at = await closedBranchIn(this.page.mainFrame(), words).catch(() => null); // the page can go away meanwhile
    if (at) await this.tap(at.x, at.y);
    return Boolean(at);
  }

  /** Go down the lists beside the middle of the screen until `shows` is true. Those without it go back to where they were. */
  async searchLists(shows, { until, signal }) {
    const page = this.page;
    const over = () => signal?.aborted || Date.now() >= until;
    const lists = await listsInSight(page.mainFrame()).catch(() => []); // the page can go away meanwhile
    for (const list of lists) {
      const start = await list.evaluate((el) => el.scrollTop).catch(() => 0);
      while (!over()) {
        const moved = await list.evaluate(scrollList).catch(() => false);
        if (moved && (await shows())) return true;
        if (moved) continue;
        if (!this.loading()) break;
        await sleep(200, signal);
      }
      await list.evaluate((el, top) => el.scrollTo({ top, behavior: 'instant' }), start).catch(() => {});
    }
    return false;
  }

  /** Pick up what is at `from`, and drop it at `to`. */
  async drag(from, to) {
    // A phone's browser drags such an element itself once a finger has rested on it. Here Chromium does that for a mouse only.
    const byBrowser = this.#hasFingers && (await isDraggableAt(this.page.mainFrame(), from).catch(() => false)); // the page can go away meanwhile
    // Only where a finger can scroll as well does a page wait for a long rest. A drawing board takes one for something else, and draws nothing.
    const isBoard = this.#hasFingers && !byBrowser && (await takesFingersAt(this.page.mainFrame(), from).catch(() => false));
    await this.#slide(from, to, isBoard ? BOARD_GRIP_TIME : GRIP_TIME, byBrowser);
  }

  /** Move a finger, or the mouse where Playwright has no finger that moves. It rests at both ends for `rest` milliseconds. */
  async #slide(from, to, rest = 0, byMouse = false) {
    await this.#input(async (page) => {
      const finger = this.#hasFingers && !byMouse && fingerOn(page, await this.context.newCDPSession(page));
      const { left, top } = await this.#glass(page);
      // On a busy machine some moves arrive late and others right behind them. Without times of their own that counts as
      // a very fast finger, after which Chromium ignores taps for longer than the pause below.
      let time = Date.now();
      const touch = (type, ...points) => finger.send({ type, touchPoints: points.map(({ x, y }) => ({ x: x - left, y: y - top })), timestamp: time / 1000 });
      if (finger) await touch('touchStart', from);
      else {
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
      }
      await sleep(rest);
      const along = (a, b, i) => a + ((b - a) * i) / DRAG_MOVES;
      const stops = Array.from({ length: DRAG_MOVES }, (_, i) => ({ x: along(from.x, to.x, i + 1), y: along(from.y, to.y, i + 1) }));
      // A list such as SortableJS's puts a card before or after the middle of another, and does nothing at the very middle.
      const past = (a, b) => b + (b < a ? -WOBBLE : WOBBLE);
      if (rest) stops.splice(-1, 0, { x: past(from.x, to.x), y: past(from.y, to.y) });
      for (const at of stops) {
        if (finger.isLost) break;
        time = Math.max(time + DRAG_PAUSE, Date.now());
        await (finger ? touch('touchMove', at) : page.mouse.move(at.x, at.y));
        await sleep(DRAG_PAUSE);
      }
      await sleep(rest / 2);
      time = Math.max(time, Date.now());
      await (finger ? touch('touchEnd') : page.mouse.up());
      if (finger) await finger.leave();
      if (finger && !rest) await sleep(GLIDE_TIME);
    });
  }

  /** Pages get the permission too, because no dialog that asks for it can be tapped here. */
  async setLocation(latitude, longitude) {
    this.#settings.geolocation = { latitude, longitude };
    await this.context.setGeolocation({ latitude, longitude });
    await this.#allow('geolocation');
  }

  /** What a person would allow in the question of the browser, which nobody can answer here. */
  async allow(permission) {
    if (permission === 'clipboard' && this.engine === 'firefox') throw new Error('Firefox has no permission for the clipboard: it asks at every paste. Use chromium or webkit for this step');
    this.#allowed.add(permission);
    await this.#grant(permission);
  }

  async #grant(permission) {
    if (permission === 'passkeys') await this.context.credentials.install();
    else await this.#allow({ notifications: 'notifications', clipboard: 'clipboard-read' }[permission]);
  }

  /** Playwright's grantPermissions makes Chrome refuse everything that it does not name, also what needs no question. */
  async #allow(name) {
    if (this.engine !== 'chromium') return this.context.grantPermissions([name]);
    const session = await this.context.newCDPSession(this.page);
    const { targetInfo } = await session.send('Target.getTargetInfo');
    await session.detach();
    // Chrome takes a permission back when the session that gave it ends, so this one belongs to the whole browser.
    this.#chrome ??= await this.browser.newBrowserCDPSession();
    await this.#chrome.send('Browser.setPermission', { permission: { name }, setting: 'granted', browserContextId: targetInfo.browserContextId });
  }

  /** An empty field in a page of its own. The page under test would have to ask before it may use the clipboard. */
  async #ownField() {
    if (!this.#clipboard) {
      const context = await this.browser.newContext();
      this.#clipboard = await context.newPage();
      await this.#clipboard.setContent('<textarea></textarea>');
    }
    const field = this.#clipboard.locator('textarea');
    await field.fill('');
    return field;
  }

  /** The text on the clipboard. */
  async copied() {
    const field = await this.#ownField();
    await field.press('ControlOrMeta+V');
    return field.inputValue();
  }

  /** Put a text on the clipboard, as if a person had copied it elsewhere. */
  async copy(text) {
    const field = await this.#ownField();
    await field.fill(text);
    await field.press('ControlOrMeta+A');
    await field.press('ControlOrMeta+C');
  }

  /** What a page shared last, as one text. Undefined when it shared nothing. */
  shared() {
    if (!this.profile.hasTouch) throw new UsageError(`assertShared needs a phone or a tablet, such as the device "iPhone 17". ${this.name} has no share menu`);
    return this.#shared && Object.values(this.#shared).join('\n');
  }

  /** The address of the page as a person reads it, and without what reports leave out. A `#/cart` names a page, so it stays. */
  address() {
    const url = new URL(this.page.url());
    url.username = url.password = '';
    const whole = decoded(url.href);
    const [route] = url.hash.startsWith('#/') ? url.hash.split('?') : [''];
    return { whole, short: readable(url.href) + route };
  }

  /** Returns whether there was a page to go back to, or 'closed the tab'. */
  /** Load the page again. Many apps change the address by themselves, and their server does not know the new one. */
  async reload({ timeout = 30_000 } = {}) {
    const { page } = this;
    // The page that a tap opened a moment ago comes first.
    await this.#answerOf(() => page.evaluate(() => 0)).catch(() => {});
    const address = page.url();
    if (address === 'about:blank') throw new Error('there is no page to load again yet. Put this step after open');
    this.#opening = true;
    this.#openedAt = Date.now();
    this.#used = false;
    const answer = await page.reload({ waitUntil: 'load', timeout }).catch((err) => {
      throw new Error(err.message.split('\nCall log:')[0].replace(/^page\.reload: /, ''), { cause: err });
    }).finally(() => (this.#opening = false));
    const status = answer?.status() ?? 200;
    if (status >= 400) throw new Error(`the server answers ${status} for ${readable(address)}. Somebody who reloads the page or opens a link to it sees that instead of the app. An app that changes the address by itself needs a server that sends its first page for every address`);
  }

  async back() {
    const { page } = this;
    // A step before can have changed the address a moment ago, or the next page is still on its way. Hear of that first,
    // or it would count as going back.
    await this.#answerOf(() => page.evaluate(() => 0)).catch(() => {});
    // Before a mail, its tab was empty.
    if (page.url().startsWith(MAIL_ADDRESS) && page !== this.#firstTab && this.#pages.length > 1) {
      await page.close();
      return 'closed the tab';
    }
    let moved = false;
    const onMove = (frame) => (moved ||= frame === page.mainFrame());
    page.on('framenavigated', onMove);
    try {
      // The answer of goBack is empty both when nothing happened and when the page only changed its address.
      const goBack = (attempt = 1) =>
        page.goBack().catch(async (err) => {
          // The page before is just making room for the one that a tap opened.
          if (!/Not attached to an active page|ERR_ABORTED/.test(err.message) || attempt === 10 || page.isClosed()) throw err;
          await sleep(100);
          return goBack(attempt + 1);
        });
      const response = await goBack();
      if (moved || response !== null) return true;
      // Where a new tab begins, a phone closes it and shows the page that opened it.
      if (page === this.#firstTab || page.isClosed() || this.#pages.length < 2) return false;
      await page.close();
      return 'closed the tab';
    } finally {
      page.off('framenavigated', onMove);
    }
  }

  async home() {
    await this.page.goto('about:blank');
  }

  screenSize() {
    return this.page.viewportSize();
  }

  /** Give up on a page that is still on its way, and stay on the one before. */
  async #stopLoading(page) {
    if (this.engine !== 'chromium') return;
    const stop = async () => {
      const session = await page.context().newCDPSession(page);
      await session.send('Page.stopLoading');
      await session.detach();
    };
    await Promise.race([stop().catch(() => {}), sleep(STOP_TIMEOUT)]);
  }

  /** The browser tells nothing about a page while the next one is on its way, which is forever if its server never answers. */
  async #answerOf(ask) {
    const { page } = this;
    const late = Symbol('late');
    const within = async (answer, time) => {
      let timer;
      const limit = new Promise((resolve) => (timer = setTimeout(resolve, time, late)));
      return Promise.race([answer, limit]).finally(() => clearTimeout(timer));
    };
    const answer = ask(page);
    answer.catch(() => {}); // it can fail after nobody waits for it any more
    let result = await within(answer, this.answerPatience);
    if (result !== late) return result;
    await this.#stopLoading(page);
    this.#note(`the next page did not answer within ${this.answerPatience / 1000}s, so its loading was stopped`);
    result = await within(answer, STOP_TIMEOUT);
    if (result === late) throw new Error(`the page did not answer within ${this.answerPatience / 1000}s`);
    return result;
  }

  /** The same, asked again where the next page came in between. */
  async #answerOfNext(ask, tries = 20) {
    for (let i = 1; ; i++) {
      try {
        return await this.#answerOf(ask);
      } catch (err) {
        if (i === tries || !/context was destroyed|Cannot find context/i.test(err.message)) throw err;
        await sleep(100);
      }
    }
  }

  /** `tapScale` draws one pixel per tap position, instead of the sharper picture of a phone's screen. */
  async screenshot({ tapScale = false } = {}) {
    // The limit is the one above, and not Playwright's own of 30 seconds.
    return this.#answerOf(async (page) => {
      await sleep(Math.max(0, this.#touchedAt + PRESS_STARTS - Date.now()));
      await page.evaluate(untilReleased, PRESSED_TIME).catch(() => {}); // a page that is just changing has no such button
      return page.screenshot({ scale: tapScale ? 'css' : 'device', timeout: 0 });
    });
  }

  /**
   * The whole page as one picture, also what lies below the screen. `boxesIn` picks boxes from the elements in sight, and they come back
   * by their place in the page, whose width goes along. With `looks`, the page is gone through first, which also loads what waits for that.
   */
  async wholePage(boxesIn, { looks, signal } = {}) {
    const sizeOf = () => this.#answerOf((page) => page.evaluate(() => ({ width: innerWidth, height: document.scrollingElement.scrollHeight, view: innerHeight, x: scrollX, y: scrollY })));
    const goTo = (x, y) => this.#answerOf((page) => page.evaluate(([left, top]) => (scrollTo({ left, top, behavior: 'instant' }), new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(scrollY))))), [x, y]));
    let size = await sizeOf();
    const { x, y: start } = size;
    const boxes = [];
    for (let y = 0; looks && y < Math.min(size.height, MAX_PAGE); y += size.view) {
      await sleep(0, signal);
      const top = await goTo(0, y);
      const found = boxesIn(await this.elements());
      // What stays in its place while the page scrolls is in the picture once, where it is at the top.
      const stays = y && found.length ? await this.#answerOf((page) => page.evaluate(staysInPlace, found)) : [];
      boxes.push(...found.filter((_, i) => !stays[i]).map((box) => ({ ...box, y: box.y + top })));
      size = await sizeOf();
    }
    if (size.height > MAX_PAGE) throw new Error(`the page is ${size.height} pixels long, and a picture has room for ${MAX_PAGE}. Compare parts of it with of, such as of: { id: prices }`);
    await goTo(0, 0);
    try {
      const png = await this.#answerOf((page) => page.screenshot({ fullPage: true, scale: 'css', timeout: 0 }));
      return { png, boxes, width: png.readUInt32BE(16) };
    } finally {
      await goTo(x, start);
    }
  }

  async elements() {
    // A page that is just loading, or a popup that is just closing, cannot be read for a moment.
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.#readPage();
      } catch (err) {
        if (!MOVING.test(err.message) || attempt === 10 || !this.browser?.isConnected()) throw err;
        await sleep(200);
      }
    }
  }

  nameWith = 'a text, a label or an aria-label';

  /** Controls anywhere on the page that a screen reader could only call "button" or "link". The browser's own rules say what counts as a name. */
  async unnamed() {
    return this.#answerOf(async (page) => {
      const lists = await Promise.all(page.frames().flatMap((frame) => CONTROLS.map((role) => unnamedIn(frame, role))));
      return lists
        .flat()
        .sort((a, b) => a.at.y - b.at.y || a.at.x - b.at.x)
        .map(({ role, tag, at }) => `${role} ${tag} at ${at.x},${at.y}`);
    });
  }

  /** The page once it came to rest, with what a person could tap on it. */
  async settle({ time, pause }) {
    const look = async () => {
      for (let attempt = 1; ; attempt++) {
        try {
          return await this.#answerOf((page) => page.mainFrame().evaluate(lookAround));
        } catch (err) {
          if (!MOVING.test(err.message) || attempt === 20 || !this.browser?.isConnected()) throw err;
          await sleep(200);
        }
      }
    };
    return untilStill(look, { time, pause, isBusy: () => this.#asked.size > 0 || this.isWakingUp() });
  }

  /** Bring one of the controls from `settle` into sight. Says where to tap it, or why that is not possible. */
  async bring(key) {
    return this.#answerOf((page) => page.mainFrame().evaluate(lookAround, { tap: key }));
  }

  /** Fill in what is empty in one of the forms from `settle`. Says what it wrote, or that the form is gone. */
  async fillIn(key) {
    return this.#answerOf((page) => page.mainFrame().evaluate(lookAround, { fill: key, answers: ANSWERS, otherwise: OTHERWISE }));
  }

  /** What the site remembers about the language: its cookies, and its entries of `localStorage`. */
  async languageKept() {
    const cookies = (/^http/.test(this.page.url()) ? await this.context.cookies(this.page.url()) : []).filter(({ name }) => LANGUAGE_NAME.test(name));
    const entries = await this.page.evaluate(() => Object.entries(localStorage)).catch(() => []);
    return { cookies, entries: entries.filter(([name]) => LANGUAGE_NAME.test(name)) };
  }

  /** Put back what `languageKept` gave before. Says whether something had changed since. The page has to open again to see it. */
  async keepLanguage(before) {
    const now = await this.languageKept();
    const plain = ({ cookies, entries }) => JSON.stringify([...cookies.map(({ name, value }) => ['cookie', name, value]), ...entries].sort());
    if (plain(now) === plain(before)) return false;
    for (const { name, domain, path } of now.cookies) await this.context.clearCookies({ name, domain, path });
    if (before.cookies.length) await this.context.addCookies(before.cookies);
    await this.page.evaluate(
      ([old, kept]) => {
        for (const [name] of old) localStorage.removeItem(name);
        for (const [name, value] of kept) localStorage.setItem(name, value);
      },
      [now.entries, before.entries],
    );
    return true;
  }

  /** How many tabs are open. */
  tabs() {
    return this.#pages.length;
  }

  /** Close the tabs that others opened, so that the first one shows again. */
  async closeTabs() {
    const [first, ...others] = this.#pages.includes(this.#firstTab) ? [this.#firstTab, ...this.#pages.filter((page) => page !== this.#firstTab)] : this.#pages;
    await Promise.all(others.map((page) => page.close().catch(() => {})));
    this.#pages = [first];
  }

  /** From here on, let no request through that could change something on a server. Those that were stopped are in `heldBack`. */
  async holdBack(on) {
    const wasOn = Boolean(this.#held);
    if (on === wasOn) return;
    this.#held = on ? [] : undefined;
    this.#usual = undefined;
    if (on && !this.#mocks.length && !this.#slow) await this.#takeRequests();
    if (this.engine !== 'chromium') return;
    // A service worker sends for the page, past the place where requests can be stopped.
    if (on) await Promise.all(this.#pages.map((page) => this.#passWorkers(page).catch((err) => page.isClosed() || Promise.reject(err))));
    else await Promise.all(this.#workerSessions.splice(0).map((session) => session.detach().catch(() => {})));
  }

  async #passWorkers(page) {
    const session = await this.context.newCDPSession(page);
    this.#workerSessions.push(session);
    await session.send('Network.enable');
    await session.send('Network.setBypassServiceWorker', { bypass: true });
  }

  heldBack() {
    return this.#held ?? [];
  }

  /** Do something that a person does without a thought, such as opening the page, and let through now and later what the page sends then, such as the renewal of a session. */
  async letThrough(work) {
    this.#usual ??= { lines: new Set() };
    this.#usual.isOpening = true;
    try {
      return await work();
    } finally {
      this.#usual.isOpening = false;
    }
  }

  /** Every text anywhere on the page, also those that only a screen reader says, for `slipsOn`. */
  async written() {
    return this.#answerOf(async (page) => [
      { text: await page.title(), place: 'the title of the page' },
      ...inOrder(await inFrames(page, async (frame) => ({ found: await frame.evaluate(written) }))),
    ]);
  }

  /** The language that the page says it is in. */
  async pageLanguage() {
    return this.#answerOf((page) => page.evaluate(() => document.documentElement.lang.trim()));
  }

  /** What does not fit on the screen: a page that scrolls sideways or shows small, and what an edge cuts off. */
  async misfits() {
    const isPhone = Boolean(this.profile.hasTouch);
    return this.#answerOf((page) => page.mainFrame().evaluate(misfits, { screenWidth: page.viewportSize().width, isPhone }));
  }

  /**
   * Tap what opens a dialog, and use it as people do who have only a keyboard: what it is, where the focus goes, whether
   * the page behind it scrolls, and what Escape does. Resolves to nothing if no dialog opens within `timeout`.
   */
  async tryDialog(x, y, { timeout }) {
    const { page } = this;
    const state = await page.evaluateHandle(beforeDialog, [x, y]);
    /** Asks until `isDone` likes the answer, or until the time is over. */
    const ask = async (question, isDone, time) => {
      const until = Date.now() + time;
      for (;;) {
        const answer = await state.evaluate(question);
        if (isDone(answer) || Date.now() > until) return answer;
        await sleep(50);
      }
    };
    try {
      await this.tap(x, y);
      const found = await ask(openedDialog, (answer) => answer && !answer.isMoving, timeout);
      if (!found || found.isMoving) return undefined;
      const start = await ask(focusOf, ({ place }) => place === 'in', DIALOG_TIME);
      const result = { ...found, start };
      if (found.isModal) {
        result.scrolls = await this.#scrollsBehind(page);
        for (let i = 0; i < DIALOG_STOPS && start.place === 'in'; i++) {
          await this.#input((tab) => tab.keyboard.press('Tab'));
          // Some send the focus back a moment later.
          const stop = await ask(focusOf, ({ place }) => place !== 'out', 300);
          if (stop.place === 'out') result.leaves = stop.text;
          if (stop.place === 'out' || (stop.place === 'in' && !stop.isFirst && i)) break;
        }
      }
      if (start.place !== 'in' || result.leaves) await state.evaluate(({ dialog }) => dialog.querySelector('button, a[href], input, select, textarea, [tabindex]')?.focus());
      await this.#input((tab) => tab.keyboard.press('Escape'));
      result.closes = !(await ask(focusOf, ({ isOpen }) => !isOpen, DIALOG_TIME)).isOpen;
      if (result.closes) result.end = await ask(focusOf, ({ back }) => back, DIALOG_TIME);
      // In Safari a tap gives a button no focus, so nothing can give it back.
      if (this.engine === 'webkit' && result.end?.place === 'nowhere') result.end.back = true;
      return result;
    } finally {
      await state.dispose().catch(() => {}); // the tap can have led to another page
    }
  }

  /**
   * Tap the head of a column three times, or until `isDone` likes what the taps before did, and tell what the column shows after each.
   * Resolves to nothing if there is no such head.
   */
  async trySorting(x, y, { timeout, isDone }) {
    const { page } = this;
    let state = await page.evaluateHandle(headAt, [x, y]);
    try {
      const looks = [await state.evaluate(columnNow)];
      const name = await state.evaluate((head) => head.name);
      const lookNow = () =>
        state.evaluate(columnNow).catch(async (err) => {
          if (page.isClosed()) throw err;
          // The head was a link, and its table stands on the next page again.
          state = await page.evaluateHandle((known) => ({ name: known }), name).catch(() => state);
        });
      if (!looks[0]) return undefined;
      while (looks.length < 4 && !isDone(looks)) {
        const before = JSON.stringify([looks.at(-1).values, looks.at(-1).says]);
        await this.tap(...(looks.length > 1 ? looks.at(-1).place : [x, y]));
        const until = Date.now() + timeout;
        let last;
        let since = 0;
        for (;;) {
          const look = await lookNow();
          const now = JSON.stringify([look?.values, look?.says]);
          if (now !== last) [last, since] = [now, Date.now()];
          // While the server sorts, some tables are empty for a moment.
          const isAtRest = look?.values.length && !this.loading() && Date.now() - since >= ANSWER_REST;
          if (look && ((isAtRest && now !== before) || Date.now() > until)) {
            looks.push(look);
            break;
          }
          if (Date.now() > until) return looks;
          await sleep(100);
        }
      }
      return looks;
    } finally {
      await state.dispose().catch(() => {}); // the tap can have led to another page
    }
  }

  /** The links that show, each with its name and address. Those that say which language they lead to are left out. */
  async linksHere() {
    return this.page.evaluate(() => [...document.querySelectorAll('a[href]:not([hreflang], [download], [target])')]
      .filter((el) => /^https?:$/.test(el.protocol) && el.innerText.trim() && el.checkVisibility())
      .map((el) => ({ name: el.innerText.replace(/\s+/g, ' ').trim(), href: el.href })));
  }

  /** What the page shows, one text for each line, once it is at rest. After `least` milliseconds, a search that waits for the end of the typing has begun. */
  async linesAtRest({ least = 0, most = PAGE_TIME } = {}) {
    const started = Date.now();
    let last;
    let since = 0;
    for (;;) {
      const lines = await this.page.evaluate(linesNow).catch(() => undefined); // the next page can be on its way
      const now = JSON.stringify(lines);
      if (now !== last) [last, since] = [now, Date.now()];
      const waited = Date.now() - started;
      if (lines && ((waited >= least && !this.loading() && Date.now() - since >= ANSWER_REST) || waited > most)) return lines;
      if (waited > most * 2) return [];
      await sleep(100);
    }
  }

  /** Do something, and tell the first error that a script of the page or its server has meanwhile. */
  async errorDuring(act) {
    const { page } = this;
    let error;
    const onError = (err) => { error ??= `error in the page: ${readable(String(err?.message ?? err))}`; };
    const onAnswer = (answer) => { if (answer.status() >= 500) error ??= `the server answered ${answer.status()}`; };
    page.on('pageerror', onError);
    page.on('response', onAnswer);
    try {
      await act();
    } finally {
      page.off('pageerror', onError);
      page.off('response', onAnswer);
    }
    return error;
  }

  /**
   * Type into the text fields of the page, letter by letter, and once more in the middle. Resolves to how many there were and to what
   * went wrong. What stood in them before is typed in again afterwards.
   */
  async tryTyping({ most }) {
    const { page } = this;
    const fields = await page.evaluateHandle(typingFields);
    const found = [];
    try {
      const all = await fields.evaluate((list) => list.map(({ el: _, ...one }) => one));
      let tried = 0;
      // A box for one letter of a code says so by its size only, and keeps the last letter that it gets.
      const inCode = new Set(codeBoxes(all).boxes.flat());
      for (const [i, field] of all.entries()) {
        // What somebody formatted in an editor would be plain afterwards.
        if (tried === most || inCode.has(field) || (field.isEditor && field.before)) continue;
        const at = (behind) => page.evaluate(focusField, { fields, i, behind });
        const look = () => page.evaluate(fieldNow, { fields, i });
        const type = async (text) => {
          for (const [n, letter] of [...text].entries()) {
            await page.keyboard.press(letter === ' ' ? 'Space' : letter);
            await sleep(LETTER_TIME);
            const now = await look();
            if (!now.hasFocus) return { ...now, lostAt: n + 1 };
          }
          const now = await look();
          if (now.value) return now;
          await sleep(ANSWER_REST); // a busy page can take a moment longer
          return look();
        };
        let kind = field;
        let sample = sampleFor(kind);
        if (!sample || !(await at())) continue;
        tried += 1;
        let first = await type(sample.first);
        if (!first.lostAt && !first.value && !kind.isNumber) {
          // Some take digits only and do not say so.
          kind = { ...field, isNumber: true };
          sample = sampleFor(kind);
          await at();
          first = await type(sample.first);
          if (!first.value) kind = field;
        }
        // Boxes for one letter of a code each pass the focus on.
        const judge = () => (first.isPassedOn ? undefined : judgeTyped({ ...first, first: sample.first, after: first.value, isNumber: kind.isNumber }));
        let why = judge();
        if (why && !first.lostAt) {
          await sleep(ANSWER_REST);
          first = await look();
          why = judge();
        }
        if (!why && !first.isPassedOn && sample.middle && first.value) {
          const how = await at(true);
          if (how === 'keys') for (const key of ['Home', 'ArrowRight']) await page.keyboard.press(key);
          const second = how ? await type(sample.middle) : first;
          if (jumped({ after: first.value, middle: sample.middle, then: second.value })) why = `the cursor jumps to the end when somebody types in the middle, so "${sample.middle}" behind the first letter of "${first.value}" gives "${second.value}"`;
        }
        if (why) found.push({ text: field.text, tag: field.tag, why });
        if (await at()) {
          await page.keyboard.press('Delete');
          if (field.before) await page.keyboard.insertText(field.before);
        }
      }
      return { tried, found };
    } finally {
      await fields.dispose().catch(() => {}); // what was typed can have led to another page
    }
  }

  /**
   * Type names and mail addresses that real people have into the fields for them, and leave the field each time. Resolves to the fields that were
   * tried, each with what it changed or refused. What stood in them before is there again afterwards.
   */
  async tryNames({ most }) {
    const { page } = this;
    const fields = await page.evaluateHandle(typingFields);
    const tried = [];
    try {
      const all = await fields.evaluate((list) => list.map(({ el: _, ...one }) => one));
      for (const [i, field] of all.entries()) {
        const { kind } = kindOf(field) ?? {};
        if (!kind || tried.length === most) continue;
        const write = async (text) => {
          if (!(await page.evaluate(focusField, { fields, i }))) return undefined;
          await page.keyboard.press('Delete');
          await page.keyboard.type(text, { delay: LETTER_TIME / 4 });
          await page.evaluate(fieldNow, { fields, i }); // finds the field again if the page drew it anew
          await page.evaluate(() => document.activeElement?.blur());
          let last; // the words on the name before can still fade out
          for (const until = Date.now() + ANSWER_TIME; ; await sleep(ANSWER_REST)) {
            const { value, isWrong, near, live } = await page.evaluate(limitNow, { fields, i });
            const now = { value, isWrong, texts: [...near.map((one) => one.text), ...live] };
            if ((last && isDeepStrictEqual(last, now)) || Date.now() > until) return now;
            last = now;
          }
        };
        const [plain, ...others] = SAMPLES[kind].filter((text) => !field.limit || text.length <= field.limit);
        const known = plain && (await write(plain));
        if (!known?.value) continue;
        known.text = plain;
        const one = { text: field.text, tag: field.tag, found: [] };
        tried.push(one);
        for (const text of others) {
          const now = await write(text);
          if (!now) break;
          const wrong = judgeName({ text, known, now });
          if (wrong) one.found.push({ text, ...wrong });
        }
        if (await page.evaluate(focusField, { fields, i })) {
          await page.keyboard.press('Delete');
          if (field.before) await page.keyboard.insertText(field.before);
          await page.evaluate(() => document.activeElement?.blur());
        }
      }
      return tried;
    } finally {
      await fields.dispose().catch(() => {}); // what was typed can have led to another page
    }
  }

  /**
   * Type made-up texts into the fields of a form, send nothing, and hear who gets them. Resolves to the fields that were `tried`, what was
   * `heard` of them, each `{i, how, address, service, isOwn}`, and the passwords that the page `kept`. The fields are empty again afterwards.
   */
  async overhear({ most, rest }) {
    const { page } = this;
    const fields = await page.evaluateHandle(typingFields);
    const tried = [];
    const heard = [];
    const judge = (address, body) => {
      if (!/^(https?|wss?):/.test(address)) return;
      const isOwn = isSameSite(address, page.url());
      for (const { i, how } of [...typedIn(address, tried), ...typedIn(body, tried)]) {
        if (heard.some((one) => one.i === i && one.address === address && one.how === how)) continue;
        heard.push({ i, how, address, isOwn, service: trackerOf(address)?.service });
      }
    };
    const onRequest = (request) => {
      if (request.isNavigationRequest() && request.frame() === page.mainFrame()) return;
      judge(request.url(), request.postDataBuffer());
    };
    const name = `__beacon${Date.now()}`;
    this.context.on('request', onRequest);
    this.#overhears = judge;
    try {
      // What goes out while a page closes is not always in the list of the browser with what is in it.
      await page.exposeFunction(name, (address, body) => judge(address, Buffer.from(body, 'base64')));
      await page.evaluate((name) => {
        const send = navigator.sendBeacon;
        window[`${name}Back`] = () => (navigator.sendBeacon = send);
        navigator.sendBeacon = function (address, data) {
          new Response(data).arrayBuffer().then((bytes) => window[name](new URL(address, location.href).href, btoa(Array.from(new Uint8Array(bytes), (one) => String.fromCharCode(one)).join('')))).catch(() => {});
          return send.call(navigator, address, data);
        };
      }, name);
      const all = await fields.evaluate((list) => list.map(({ el: _, ...one }) => one));
      const used = [];
      for (const [i, field] of all.entries()) {
        const made = tried.length < most && madeUpFor(field);
        if (!made || !(await page.evaluate(focusField, { fields, i }))) continue;
        tried.push({ ...made, field: field.text, tag: field.tag });
        used.push(i);
        await page.keyboard.type(made.text, { delay: LETTER_TIME / 4 });
        await page.evaluate(fieldNow, { fields, i }); // finds the field again if the page drew it anew
        await page.evaluate(() => document.activeElement?.blur());
      }
      if (!tried.length) return { tried, heard, kept: [] };
      await sleep(rest);
      // Some collect what they have until somebody leaves.
      await page.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
        document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
        window.dispatchEvent(new PageTransitionEvent('pagehide'));
        delete document.visibilityState;
        document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
      });
      await sleep(SNOOP_END);
      const stores = await page.evaluate(() => ['localStorage', 'sessionStorage'].flatMap((store) => {
        try {
          return Object.entries(window[store]).map(([key, value]) => ({ store, key, value }));
        } catch {
          return []; // the page may not use it
        }
      }));
      const secrets = tried.map((one) => (one.kind === 'password' ? one : { ...one, text: '\0', shapes: [] }));
      const kept = stores.flatMap(({ store, key, value }) => typedIn(value, secrets).map(({ i, how }) => ({ i, how, store, key })));
      for (const i of used) {
        if (!(await page.evaluate(focusField, { fields, i }))) continue;
        await page.keyboard.press('Delete');
        await page.evaluate(() => document.activeElement?.blur());
      }
      return { tried, heard, kept };
    } finally {
      this.context.off('request', onRequest);
      this.#overhears = undefined;
      await page.evaluate((name) => window[`${name}Back`]?.(), name).catch(() => {});
      await fields.dispose().catch(() => {}); // what was typed can have led to another page
    }
  }

  /**
   * Fill the text fields of the page that have a limit or a counter up to that limit and over it. Resolves to how many there were and to what
   * went wrong. What stood in them before is there again afterwards.
   */
  async tryLimits({ most }) {
    const { page } = this;
    const fields = await page.evaluateHandle(typingFields);
    const found = [];
    let tried = 0;
    try {
      const all = await fields.evaluate((list) => list.map(({ el: _, ...one }) => one));
      for (const [i, field] of all.entries()) {
        if (tried === most || field.isNumber || (field.isEditor && field.before) || !['text', 'search', 'textarea'].includes(field.type)) continue;
        const at = () => page.evaluate(focusField, { fields, i });
        /** The field and the texts around it once they stay the same. */
        const look = async () => {
          let last;
          for (const until = Date.now() + ANSWER_TIME; ; await sleep(ANSWER_REST / 2)) {
            await page.evaluate(fieldNow, { fields, i }); // finds the field again if the page drew it anew
            const now = await page.evaluate(limitNow, { fields, i });
            if ((last && isDeepStrictEqual(last, now)) || Date.now() > until) return now;
            last = now;
          }
        };
        const room = field.limit;
        const isLong = field.isEditor || field.type === 'textarea';
        const start = await page.evaluate(limitNow, { fields, i });
        // People know that a name or a city has an end. Only longer texts need a word about it.
        if (!isLong && !start.near.some(({ text }) => /\d/.test(text))) continue;
        if (!(await at())) continue;
        await page.keyboard.press('Delete');
        const none = await look();
        await page.keyboard.type(field.isOneWord ? 'greentea' : 'Green tea', { delay: LETTER_TIME });
        const few = await look();
        const counter = few.value && !none.value ? counterOf({ before: none.near, after: few.near, length: few.value.length, room }) : undefined;
        const limit = room ?? counter?.limit;
        if (few.value && limit >= LEAST_ROOM && limit <= MOST_ROOM && (isLong || counter)) {
          tried += 1;
          const add = (why) => why && found.push({ text: field.text, tag: field.tag, why });
          const paste = async (text) => {
            await at();
            await page.evaluate(pasteText, text);
            return look();
          };
          const wrong = counter && judgeCounter({ counter, says: counted(counter, few.near), value: few.value });
          add(wrong);
          const word = field.isOneWord ? 'greentea' : 'Green tea ';
          const pasted = word.repeat(Math.ceil((limit + 20) / word.length)).slice(0, limit + 12).trim().padEnd(limit + 12, 'a');
          const over = await paste(pasted);
          const isNew = (now) => now.live.some((text) => text && !few.live.includes(text)) || now.near.some(({ text, isHeard }) => isHeard && !few.near.some((one) => one.text === text));
          const said = new Set([...none.near, ...few.near].map(({ text }) => text));
          const isSaid = over.isWrong || isNew(over) || over.near.some(({ text }) => !said.has(text) || new RegExp(`(?<!\\d)${limit}(?!\\d)`).test(text.replace(/(?<=\d)[.,\u00a0\u202f’' ](?=\d{3})/g, '')));
          const own = over.near[counter?.place]?.text;
          const isOther = over.isWrong || [...over.live, ...over.near.map(({ text }) => text)].some((text) => text && text !== own && !said.has(text) && !few.live.includes(text));
          const isLost = !wrong && judgeOver({ counter, says: counter && counted(counter, over.near), limit, pasted, value: over.value, isSaid: counter ? isOther : isSaid });
          add(isLost);
          if (counter && !wrong && !isLost) {
            // Many wait until somebody stops to type.
            let isHeard = isNew(over);
            for (const until = Date.now() + HEARD_TIME; !isHeard && Date.now() < until; await sleep(ANSWER_REST)) isHeard = isNew(await page.evaluate(limitNow, { fields, i }));
            if (!isHeard) add('screen readers do not say what the counter says, also not when the field is full. Put it into an element with role="status", or name it in aria-describedby');
          }
          if (!wrong && !isLost && over.value.length <= limit) {
            const now = await paste(emojisFor(limit));
            add(judgeEmojis({ counter, says: counter && counted(counter, now.near), limit, ...now }));
          }
        }
        if (await at()) {
          await page.keyboard.press('Delete');
          if (field.before) await page.keyboard.insertText(field.before);
        }
      }
      return { tried, found };
    } finally {
      await fields.dispose().catch(() => {}); // what was typed can have led to another page
    }
  }

  /**
   * Fill in the form of the page as the browser does with what it keeps of a person, and then type the same. Resolves to how the fields and the
   * button were after each, or to undefined if there is nothing that a browser would fill in.
   */
  async tryAutofill({ most }) {
    const { page } = this;
    const fields = await page.evaluateHandle(fillable);
    try {
      const all = (await fields.evaluate(({ list }) => list.map(({ el: _, ...one }) => one))).map((field, i) => ({ ...field, i, meaning: meaningOf(field) }));
      const known = all.filter(({ meaning }) => meaning);
      // The browser fills in one form at a time.
      const sizes = known.reduce((sizes, { form }) => sizes.set(form, (sizes.get(form) ?? 0) + 1), new Map());
      const form = [...sizes].sort((a, b) => b[1] - a[1])[0]?.[0];
      const wanted = known.filter((field) => field.form === form).slice(0, most).map((field) => ({ ...field, texts: [field.meaning === 'tel' && field.room < PERSON.tel.length ? PERSON['tel-national'] : PERSON[field.meaning], ...(ALSO[field.meaning] ?? [])] }));
      if (!wanted.length) return undefined;
      const fills = wanted.map(({ i, texts }) => ({ i, texts }));
      const atRest = async () => {
        let last;
        for (const until = Date.now() + ANSWER_TIME; ; await sleep(ANSWER_REST)) {
          const now = await page.evaluate(autofilled, { fields, form });
          if ((last && isDeepStrictEqual(last, now)) || Date.now() > until) return now;
          last = now;
        }
      };
      const done = new Set(await page.evaluate(fillIn, { fields, fills }));
      let filled = await atRest();
      // A list such as the states can come only once the country is there. The browser fills in such a form once more.
      const late = fills.filter(({ i }) => !done.has(i));
      if (late.length && done.size) {
        for (const i of await page.evaluate(fillIn, { fields, fills: late })) done.add(i);
        filled = await atRest();
      }
      const tried = wanted.filter(({ i }) => done.has(i));
      for (const { i, type, texts } of tried) {
        if (type === 'select-one') {
          // To choose the same once more would empty the lists that depend on it.
          await atRest();
          await page.evaluate(fillIn, { fields, fills: [{ i, texts }], isMissing: true });
          continue;
        }
        const isOn = await page.evaluate(({ fields: { list }, i }) => {
          list[i].el.focus();
          list[i].el.select();
          return list[i].el.matches(':focus');
        }, { fields, i });
        if (!isOn) continue;
        await page.keyboard.press('Delete');
        await page.keyboard.type(texts[0], { delay: LETTER_TIME });
        await page.keyboard.press('Tab');
      }
      return { tried, filled, typed: await atRest() };
    } finally {
      await fields.dispose().catch(() => {}); // what was typed can have led to another page
    }
  }

  /**
   * Paste into the text fields of the page what people copy. Resolves to how many there were and to what went wrong. What stood in them before
   * is there again afterwards.
   */
  async tryPasting({ most }) {
    const { page } = this;
    const fields = await page.evaluateHandle(typingFields);
    const found = [];
    let tried = 0;
    try {
      const all = (await fields.evaluate((list) => list.map(({ el: _, ...one }) => one))).map((field, i) => ({ ...field, i }));
      const at = (i) => page.evaluate(focusField, { fields, i });
      const look = (i) => page.evaluate(fieldNow, { fields, i });
      const empty = async (i) => (await at(i)) && page.keyboard.press('Delete');
      /** What is there once the page had its time, or the most that stood there: a page can send a whole code by itself and empty the boxes. */
      const settled = async (read) => {
        let best = await read();
        for (let n = 0; n < 4; n++) {
          await sleep(ANSWER_REST / 4);
          const now = await read();
          if (now.value.length >= best.value.length) best = now;
        }
        return best;
      };
      const paste = async (i, text) => {
        await empty(i);
        if (!(await at(i))) return undefined;
        await page.evaluate(pasteText, text);
        return settled(() => look(i));
      };
      // Boxes for one digit each are one field for people. They come last, because a whole code is often sent at once.
      const { boxes, single } = codeBoxes(all);
      for (const field of single) {
        // What somebody formatted in an editor would be plain afterwards.
        if (tried === most || (field.isEditor && field.before)) continue;
        const sample = samplesFor(field);
        const { i } = field;
        const say = (why) => found.push({ text: field.text, tag: field.tag, why });
        let { plain } = sample;
        let first = await paste(i, plain);
        if (!first) continue;
        tried += 1;
        if (!first.value.trim() && !sample.what && !field.isNumber && field.type !== 'password') {
          // Some take digits only and do not say so.
          plain = '1234';
          first = (await paste(i, plain)) ?? first;
        }
        if (!first.value.trim()) {
          // A field with rules of its own can refuse all that is made up, also when somebody types it.
          for (const key of plain.slice(0, 4)) await page.keyboard.press(key === ' ' ? 'Space' : key);
          if ((await settled(() => look(i))).value.trim()) say('it takes nothing of what somebody pastes, also from a password manager, although people can type into it');
        } else if (sample.written) {
          const second = await paste(i, sample.written);
          const why = second && judgeWritten({ ...sample, kept: first.value, got: second.value, isWrong: sample.what === 'address' && second.isWrong && !first.isWrong });
          if (why) say(why);
        }
        await empty(i);
        if (field.before && (await at(i))) await page.keyboard.insertText(field.before);
      }
      for (const box of boxes) {
        if (tried === most) break;
        const code = '123456789'.slice(0, box.length);
        for (const { i } of box) await empty(i);
        if (!(await at(box[0].i))) continue;
        tried += 1;
        await page.evaluate(pasteText, code);
        const whole = async () => ({ value: (await Promise.all(box.map(({ i }) => look(i)))).map(({ value }) => value).join('') });
        // A page that leads on took the code.
        const got = await settled(whole).catch((err) => (!/context was destroyed|navigat|JSHandle/i.test(err.message) ? Promise.reject(err) : undefined));
        if (!got) break;
        const why = judgeBoxes({ code, got: got.value });
        if (why) found.push({ text: box[0].text, tag: box[0].tag, why });
        for (const { i, before } of box) {
          await empty(i);
          if (before && (await at(i))) await page.keyboard.insertText(before);
        }
      }
      return { tried, found };
    } finally {
      await fields.dispose().catch(() => {}); // a code can have led to another page
    }
  }

  /**
   * Go through a list with the button at `point`, or by scrolling to the end without one, over `most` pages. Resolves to what each
   * page shows, and to how it ended: the button is `off`, `still` nothing changes after a tap, the next page is `empty`, it is one that was
   * there before, `again`, or there were enough, `most`.
   */
  async turnPages(point, { timeout, most }) {
    const { page } = this;
    let button = point ? await page.evaluate(pagerAt, point) : undefined;
    let now = await this.#nextPage({ button, timeout }); // the first page can still be on its way
    if (!now) return { looks: [], end: 'still' };
    let at = now.button ?? point;
    let only;
    const looks = [];
    const entriesOf = ({ lists }) => lists.find(({ place }) => place === only)?.entries ?? [];
    while (looks.length < most) {
      if (button && !at) return { looks, end: 'off' };
      if (button) await this.tap(...at);
      else await page.evaluate(toTheEnd);
      if (button?.number) button = { ...button, number: button.number + 1 };
      const next = await this.#nextPage({ button, only, before: JSON.stringify(now.lists), timeout });
      if (!next) return { looks, end: 'still' };
      if (!only) {
        const grown = changedList(now.lists, next.lists);
        only = grown ?? changedList(next.lists, now.lists);
        looks.push({ entries: entriesOf(now), numbers: now.numbers });
      }
      const entries = entriesOf(next);
      if (!entries.length) return { looks, end: 'empty' };
      if (looks.slice(0, -1).some((look) => isSamePage(look.entries, entries))) return { looks, end: 'again' };
      if (isSamePage(looks.at(-1).entries, entries)) return { looks, end: 'still' };
      looks.push({ entries, numbers: next.numbers });
      now = { ...next, lists: next.lists.filter(({ place }) => place === only) };
      at = next.button;
    }
    return { looks, end: button && !at ? 'off' : 'most' };
  }

  /** Every text of the page with its place, for `assertAddsUp`. Resolves to nothing while the next page is on its way. */
  textsNow(options) {
    return this.page.evaluate(textsNow, options).catch((err) => {
      if (/context was destroyed|navigation/i.test(err.message)) return undefined;
      throw err;
    });
  }

  /** What a list holds before and after `work`, such as choosing a filter. Resolves to nothing if no list changes. */
  async listChange(work, { timeout }) {
    const before = await this.#nextPage({ timeout, least: 1 });
    await work();
    const after = await this.#nextPage({ timeout, least: 1, before: JSON.stringify(before?.lists) });
    if (!before || !after) return undefined;
    // A filter takes entries away, so the list is the one that lost most.
    const place = narrowedList(before.lists, after.lists) ?? changedList(before.lists, after.lists);
    const old = before.lists.find((list) => list.place === place)?.entries ?? [];
    return { before: old, after: sameList(old, after.lists, place), numbers: after.numbers, earlier: before.numbers };
  }

  /** What is on the page that a step can try, for `suggest`. */
  async whatIsHere() {
    const [here, { lists }] = [await this.page.evaluate(whatIsHere), await this.page.evaluate(listsNow, {})];
    const scripts = await this.page.evaluate(() => [...document.scripts].map((el) => el.src));
    return { ...here, lists, hasTrackers: scripts.some((address) => stoppedBy(address)), isPhone: this.#hasFingers };
  }

  /** What the page shows once its lists are others than `before` and stay so. Resolves to nothing if they do not change. */
  async #nextPage({ button, only, least, before, timeout }) {
    const started = Date.now();
    let last;
    let since = 0;
    for (;;) {
      const look = await this.page.evaluate(listsNow, { button, only, least }).catch(() => undefined); // the next page can be on its way
      const now = look && JSON.stringify(look.lists);
      if (now !== last) [last, since] = [now, Date.now()];
      const rest = look?.lists.some(({ entries }) => entries.length) ? ANSWER_REST : EMPTY_REST;
      if (look && now !== before && !this.loading() && Date.now() - since >= rest) return look;
      const waited = Date.now() - started;
      if (waited > PAGE_TIME || (waited > timeout && look && now === before && !this.loading())) return now === before ? undefined : look;
      await sleep(100);
    }
  }

  /**
   * Tap the button of a form that is filled in wrongly, and tell what the page says to it. Resolves to `{ fields: 0 }` without a form,
   * and to an answer without messages if the page says nothing within `timeout`.
   */
  async tryForm(x, y, { timeout }) {
    const { page } = this;
    const before = await page.evaluate(formNow, { at: [x, y] });
    if (!before.fields.length) return { fields: 0 };
    const state = await page.evaluateHandle(hearRefusals, [x, y]);
    const errors = this.#errors.length;
    await this.tap(x, y);
    const until = Date.now() + timeout;
    let last;
    let since = 0;
    for (;;) {
      const refused = await state.evaluate(refusedByBrowser).catch(() => undefined); // the server can answer with a new page
      // While one page goes and the next one comes, there is none to ask.
      const answer = await page.evaluate(formNow, { before }).catch(() => undefined);
      const now = JSON.stringify(answer);
      if (now !== last) [last, since] = [now, Date.now()];
      const isAtRest = answer && !this.loading() && Date.now() - since >= ANSWER_REST;
      const hasSaid = refused || answer?.isGone || answer?.messages.length;
      if ((isAtRest && hasSaid) || Date.now() > until + (hasSaid ? ANSWER_TIME : 0)) {
        const isNew = !(await state.evaluate(() => true).catch(() => false));
        await state.dispose().catch(() => {});
        // The server refuses such a form with a code such as 401 or 422, as it should. That is no error of the page.
        this.#errors.push(...this.#errors.splice(errors).filter((text) => !/ answered 4\d\d\b/.test(text)));
        return { fields: before.fields.length, refused, isNew, ...answer };
      }
      await sleep(100);
    }
  }

  /** Taps, and tells what the page says then: see `messagesNow`. `isOver` looks at that, and says when nothing more is of interest. */
  async tapForMessage(x, y, isOver) {
    const { page } = this;
    const state = await page.evaluateHandle(beforeMessage, [x, y]);
    await this.tap(x, y);
    let last = { button: false, messages: [] };
    for (;;) {
      const seen = await state.evaluate(messagesNow).catch(() => undefined);
      // The button can lead to a new page, which is read from its start.
      const isNew = !seen && !(await state.evaluate(() => true).catch(() => false));
      if (seen) last = seen;
      if (isNew || isOver({ ...last, isLoading: this.loading() })) {
        await state.dispose().catch(() => {});
        return { isNew, ...last };
      }
      await sleep(80);
    }
  }

  /** How the page is before and after a tap on a link, for somebody who read on as far as the link stays in reach: what `judgeArrival` takes. */
  async tapToArrive(x, y) {
    const at = await this.page.evaluate(readOn, { x, y });
    await this.linesAtRest({ most: TAP_ANSWER });
    const look = async () => ({ ...(await this.page.evaluate(arrivalNow)), address: this.page.url() });
    const before = await look();
    await this.page.evaluate(beforeArrival);
    await this.tap(at.x, at.y);
    await this.linesAtRest({ least: SAVED_REST });
    return { before, after: await look() };
  }

  /** Whether the wheel moves the page behind a dialog, or nothing if that cannot be tried. */
  async #scrollsBehind(page) {
    const { at, most } = await page.evaluate(pageScroll);
    if (most < 50) return undefined;
    const { width, height } = page.viewportSize();
    // Beside the dialog, where only the dark layer is, away from the end that the page may be at.
    await page.mouse.move(width - 3, Math.round(height / 2));
    const moved = await page.mouse.wheel(0, at > most / 2 ? -200 : 200).then(() => true, () => false); // Safari's engine has no wheel on a phone
    if (!moved) return undefined;
    await sleep(300);
    const now = await page.evaluate(pageScroll);
    if (now.at !== at) await page.evaluate(pageScroll, at);
    return Math.abs(now.at - at) > 5;
  }

  /** What is cut off or lies over other words once the texts of the page need more room, and how many texts there are. */
  async cramped(longer) {
    return this.#answerOf((page) => page.mainFrame().evaluate(crampedTexts, { longer }));
  }

  /** Words anywhere on the page that are too pale to read, and how many of them nothing could be said about. */
  async pale() {
    return this.#answerOf(async (page) => {
      const lists = await inFrames(page, async (frame) => {
        const { found, unclear } = await frame.evaluate(paleWords, frame !== page.mainFrame());
        return { found, rest: unclear };
      });
      return { found: inOrder(lists), unclear: lists.reduce((sum, list) => sum + list.rest, 0) };
    });
  }

  /** What people miss who hear the page with a screen reader. Frames are often from others, so only the page itself counts. */
  async unheard() {
    return this.#answerOf((page) => page.mainFrame().evaluate(unheard));
  }

  /** The controls of the page that have another name than the words that show, and those words. */
  async misnamed() {
    return this.#answerOf((page) => page.mainFrame().evaluate(misnamed));
  }

  /** Links anywhere on the page that only their color tells from the text around them. */
  async plainLinks() {
    return this.#answerOf(async (page) => inOrder(await inFrames(page, async (frame) => ({ found: await frame.evaluate(plainLinks) }))));
  }

  /** Buttons, links and fields anywhere on the page that a finger hardly hits. */
  async small(min) {
    return this.#answerOf(async (page) => inOrder(await inFrames(page, async (frame) => ({ found: await frame.evaluate(smallTargets, min) }))));
  }

  /** Fields anywhere on the page that are harder to fill in than they need to be. */
  async awkward() {
    return this.#answerOf(async (page) => {
      const { width, height } = page.viewportSize();
      const isPhone = Boolean(this.profile.hasTouch) && Math.min(width, height) < SMALLEST_TABLET;
      // Frames follow the viewport line of the page around them. A page that may not grow stays as it is.
      const zooms = await page.evaluate(() => {
        const line = [...document.querySelectorAll('meta[name=viewport]')].at(-1)?.content ?? '';
        const most = /maximum-scale\s*=\s*([\d.]+)/i.exec(line)?.[1];
        return !(Number(most) <= 1);
      });
      return inOrder(await inFrames(page, async (frame) => ({ found: await frame.evaluate(awkwardFields, { isPhone, zooms }) })));
    });
  }

  /** How the page in front loaded: when its largest part showed, and what jumped. */
  async speed({ atLeast, timeout }) {
    // What still loads can bring the largest part. A page that keeps asking its server never comes to rest.
    await this.page.waitForLoadState('networkidle', { timeout: Math.max(1, timeout) }).catch(() => {});
    return this.#answerOf((page) => page.evaluate(speed, atLeast));
  }

  /** How long the page took to react to each tap and key since it opened, those in frames too. */
  async reactions() {
    const own = await this.#answerOf((page) => page.evaluate(reactions));
    if (!own) return undefined;
    // A frame that leaves meanwhile has nothing left to tell.
    const others = await Promise.all(this.page.frames().slice(1).map((frame) => soon(frame.evaluate(reactions).catch(() => undefined), READ_TIME)));
    const all = [own, ...others.filter(Boolean)];
    return { used: all.reduce((sum, { used }) => sum + used, 0), slow: all.flatMap(({ slow }) => slow).sort((a, b) => b.took - a.took) };
  }

  /** The text of what the open page loaded since it opened: its own, its scripts, its data and its frames. */
  async received() {
    const { page } = this;
    // What still loads belongs to the page as well. One that keeps asking its server never comes to rest.
    await page.waitForLoadState('networkidle', { timeout: LOADS_TIME }).catch(() => {});
    const own = this.#sent.filter((request) => !request.message && pageOf(request) === page);
    const opened = own.findLastIndex(opensPage);
    const answers = await Promise.all(own.slice(Math.max(0, opened)).map((request) => soon(textOf(request), READ_TIME, { unread: true })));
    const texts = answers.filter((answer) => answer?.text);
    // A page that came from no server has its text only here.
    if (opened < 0 || !answers[0]?.text) {
      const text = await soon(this.#answerOf((page) => page.content()), READ_TIME, '');
      if (text) texts.unshift({ address: placeOf(page.url()), text });
      if (text && answers[0]?.unread) answers.shift();
    }
    return [...texts, ...answers.filter((answer) => answer?.unread)];
  }

  /** What the open page loaded since it opened, with its size on the way, and the pictures that it shows. */
  async weight() {
    const { page } = this;
    await page.waitForLoadState('networkidle', { timeout: LOADS_TIME }).catch(() => {});
    const own = this.#sent.filter((request) => !request.message && pageOf(request) === page);
    const asked = own.slice(Math.max(0, own.findLastIndex(opensPage))).filter((request) => /^https?:/.test(request.url()));
    const files = await Promise.all(asked.map((request) => soon(weigh(request), READ_TIME, { unread: true })));
    const pictures = await this.#answerOf(() => page.evaluate(() =>
      [...document.images]
        // Where the page offers several sizes, the browser takes the one that fits.
        .filter((el) => el.currentSrc && el.naturalWidth && el.offsetWidth && el.offsetHeight && !el.srcset && !el.closest('picture'))
        .map((el) => ({ address: el.currentSrc, own: [el.naturalWidth, el.naturalHeight], shown: [el.offsetWidth, el.offsetHeight], dots: devicePixelRatio })),
    ));
    return { files: files.filter((file) => file && !file.unread), unread: files.filter((file) => file?.unread).length, pictures };
  }

  /** The pictures of the page that did not load, that are out of shape or that are blurry. */
  async poorPictures() {
    await this.page.waitForLoadState('networkidle', { timeout: LOADS_TIME }).catch(() => {});
    await this.#answerOf((page) => page.evaluate(passBy, { most: PICTURE_SCREENS, rest: PICTURE_REST }));
    return this.#answerOf((page) => page.evaluate(poorPictures, { patience: PICTURE_TIME, soft: PICTURE_SOFT }));
  }

  /** Where the page and its frames show a text with this mark, and what they made of the tag in it. */
  async echoes(mark) {
    return this.#answerOf(async (page) => (await Promise.all(page.frames().map((frame) => frame.evaluate(echoes, mark).catch(() => undefined)))).filter(Boolean));
  }

  /** Where the person is: the address, how far they scrolled, what they filled in and which dialogs are open. */
  async place() {
    return this.#answerOfNext((page) => page.evaluate(placeHere)); // Back can still be on its way
  }

  /** What moves by itself on the open page for somebody who asked their device for less motion. */
  async restless(time) {
    const { page } = this;
    await page.waitForLoadState('networkidle', { timeout: LOADS_TIME }).catch(() => {});
    const own = this.#media.reducedMotion;
    await page.emulateMedia({ reducedMotion: 'reduce' });
    try {
      return await this.#answerOf(() => page.evaluate(restless, time));
    } finally {
      await page.emulateMedia({ reducedMotion: own ?? null }).catch(() => {});
    }
  }

  /** What the open page loses on paper. It looks as on a sheet meanwhile, and as before afterwards. */
  async paperLosses() {
    const { page } = this;
    const before = page.viewportSize();
    const place = await this.#answerOf(() => page.evaluate(() => [scrollX, scrollY]));
    const tell = (name) => page.evaluate((name) => window.dispatchEvent(new Event(name)), name);
    try {
      await page.emulateMedia({ media: 'print' });
      const { width, height, name } = await page.evaluate(sheetOf);
      await page.setViewportSize({ width: Math.max(100, Math.round(width) - MARGINS), height: Math.max(100, Math.round(height) - MARGINS) });
      await tell('beforeprint'); // many pages open there what is closed on the screen
      await sleep(PRINT_TIME);
      return { ...(await this.#answerOf(() => page.evaluate(paperLosses))), sheet: name };
    } finally {
      await page.emulateMedia({ media: null }).catch(() => {});
      await page.setViewportSize(before).catch(() => {});
      await tell('afterprint').catch(() => {});
      await page.evaluate(([x, y]) => scrollTo({ left: x, top: y, behavior: 'instant' }), place).catch(() => {});
    }
  }

  /** What the page does that makes it easy to take over an account or to read along. It sends no request of its own. */
  async insecure() {
    const { page } = this;
    const address = page.url();
    if (!/^https?:/.test(address)) throw new Error('only a page that a server sends can be checked. Start your app, and open its address');
    await page.waitForLoadState('networkidle', { timeout: LOADS_TIME }).catch(() => {});
    const own = this.#sent.filter((request) => !request.message && pageOf(request) === page);
    const answer = await soon(own.findLast(opensPage)?.response().catch(() => undefined), READ_TIME);
    const headers = await soon(answer?.allHeaders().catch(() => undefined), READ_TIME);
    const written = await this.#answerOf(() => page.evaluate(() => ({
      parts: [...document.querySelectorAll('img[src], script[src], iframe[src], audio[src], video[src], source[src], link[rel~=stylesheet][href]')].map((el) => el.src || el.href),
      forms: [...document.forms].flatMap((form) => [form.getAttribute('action'), ...[...form.querySelectorAll('[formaction]')].map((el) => el.getAttribute('formaction'))])
        .filter(Boolean).filter((to) => URL.canParse(to, document.baseURI)).map((to) => new URL(to, document.baseURI).href),
      hasPassword: Boolean(document.querySelector('input[type=password]')),
    })));
    return { problems: judgeSecure({ page: address, headers, cookies: await this.context.cookies(address), asked: own.map((request) => request.url()), ...written }, { isLocal }) };
  }

  /** Asks servers as somebody who was never there: without cookies, and without running scripts. */
  async #stranger(more) {
    const stranger = await playwright.request.newContext({ ...more, ignoreHTTPSErrors: this.#settings.ignoreHTTPSErrors, proxy: proxy(), timeout: STRANGER_TIME });
    const ask = async (from, headers, data) => {
      try {
        const answer = await (data === undefined ? stranger.get(from, { headers }) : stranger.post(from, { headers, data }));
        return { address: readable(from), url: answer.url(), status: answer.status(), headers: answer.headers(), data: await answer.body() };
      } catch (err) {
        return { address: readable(from), error: err.message.split('\n')[0].replace(/^apiRequestContext\.(get|post): /, '') };
      }
    };
    /** Send exactly this, and follow no redirect. */
    const send = async (to, { method, headers, body }) => {
      try {
        const answer = await stranger.fetch(to, { method, headers, data: body, maxRedirects: 0 });
        return { status: answer.status(), location: answer.headers().location, headers: answer.headers(), text: await answer.text() };
      } catch (err) {
        return { error: err.message.split('\n')[0] };
      }
    };
    return { ask, send, leave: () => stranger.dispose() };
  }

  /** What other apps show of this page. They ask the server for it as strangers: without cookies, and without running scripts. */
  async preview() {
    const address = this.page.url().split('#')[0];
    if (!/^https?:/.test(address)) throw new Error('only a page that a server sends has a preview. Start your app, and open its address');
    const written = await this.#answerOf((page) => page.content());
    const { ask, leave } = await this.#stranger();
    const load = async (picture) => {
      if (!isLocal(address)) return isLocal(picture) ? { address: readable(picture), error: 'nobody else can reach that computer' } : ask(picture);
      // A page that is still being made names the picture where it will be. The server that runs here has it already.
      const { pathname, search } = new URL(picture);
      const here = await ask(new URL(pathname + search, address).href);
      return here.status === 200 && pictureKind(here.data) ? here : ask(picture);
    };
    try {
      const { status, url, data, error } = await ask(address);
      if (error) throw new Error(`the page did not answer a second time: ${error}`);
      return await judgePreview({ status, leadsTo: isSamePlace(url, address) ? undefined : readable(url), html: data.toString(), written }, load);
    } finally {
      await leave();
    }
  }

  /** Who follows the visitor from now on, while `action` runs and after it. What was known before counts again afterwards. */
  async trackingDuring(action) {
    const before = this.#trackers;
    this.#trackers = new Set();
    try {
      await action();
      return await this.tracking();
    } finally {
      this.#trackers = new Set([...before, ...this.#trackers]);
    }
  }

  /** Whether the page is longer than the screen and may not be scrolled. */
  async isScrollLocked() {
    return this.#answerOf((page) => page.evaluate(() => {
      const all = [document.documentElement, document.body].filter(Boolean);
      return Math.max(...all.map((el) => el.scrollHeight)) > innerHeight + 50 && all.some((el) => /^(hidden|clip)$/.test(getComputedStyle(el).overflowY) || (el === document.body && getComputedStyle(el).position === 'fixed'));
    }));
  }

  /** Who followed the visitor since the flow began. Such scripts often load last, so this waits until the page asks for nothing more. */
  async tracking(since) {
    const started = Date.now();
    while (Date.now() - Math.max(since ?? started, this.#requestAt) < QUIET_TIME && Date.now() - started < MAX_QUIET_WAIT) await sleep(100);
    const stored = await this.#answerOf((page) => page.evaluate(() => {
      try {
        return Object.keys(localStorage);
      } catch {
        return []; // a page from a file, or one that may not keep anything
      }
    }));
    return findTracking({ requests: [...this.#trackers], cookies: await this.context.cookies(), stored });
  }

  /** What keeps this page out of search engines, which come as strangers too. */
  async findable() {
    const address = this.page.url().split('#')[0];
    if (!/^https?:/.test(address)) throw new Error('search engines only find a page that a server sends. Start your app, and open its address');
    const written = await this.#answerOf((page) => page.content());
    const { ask, leave } = await this.#stranger();
    try {
      const [{ status, url, data, headers, error }, robots] = await Promise.all([ask(address), ask(new URL('/robots.txt', address).href)]);
      if (error) throw new Error(`the page did not answer a second time: ${error}`);
      return await judgeFindable({
        page: address, status, leadsTo: isSamePlace(url, address) ? undefined : readable(url), html: data.toString(), written,
        header: headers['x-robots-tag'], robots: { status: robots.status, error: robots.error, text: robots.data?.toString() },
      }, { ask, isLocal });
    } finally {
      await leave();
    }
  }

  /** What keeps people from putting this page on their home screen as an app. */
  async installable() {
    const address = this.page.url();
    if (!/^https?:/.test(address)) throw new Error('only a page that a server sends can be installed. Start your app, and open its address');
    const { manifest, isKnown, touchIcons, isSafe } = await this.#answerOf((page) => page.evaluate(() => {
      const link = document.querySelector('link[rel~="manifest" i][href]');
      const icons = [...document.querySelectorAll('link[rel~="apple-touch-icon" i][href], link[rel~="apple-touch-icon-precomposed" i][href]')];
      return { manifest: link?.href, isKnown: link?.crossOrigin === 'use-credentials', touchIcons: icons.map((icon) => icon.href), isSafe: isSecureContext };
    }));
    // Browsers ask for a manifest without the cookies of the page, unless it says otherwise.
    const { ask, leave } = await this.#stranger(isKnown && { storageState: await this.context.storageState() });
    try {
      return await judgeInstallable({ page: address, isSafe, manifest, touchIcons }, ask);
    } finally {
      await leave();
    }
  }

  /** Do something in tabs that the flow does not see. */
  async #aside(work) {
    this.#isAside = true;
    try {
      return await work(async (use) => {
        const tab = await this.context.newPage();
        try {
          return await use(tab);
        } finally {
          await tab.close().catch(() => {});
        }
      });
    } finally {
      this.#isAside = false;
    }
  }

  /** What the page keeps in sessionStorage, such as a sign-in. That stays in its own tab. */
  async #keptInTab() {
    return this.#answerOf((page) => page.evaluate(() => {
      try {
        return { origin: location.origin, entries: Object.entries(sessionStorage) };
      } catch {
        return { entries: [] }; // the page may not use it
      }
    }));
  }

  async #giveToTab(tab, kept) {
    if (kept.entries.length) await tab.addInitScript(({ origin, entries }) => {
      if (location.origin !== origin || sessionStorage.length) return;
      for (const [name, value] of entries) sessionStorage.setItem(name, value);
    }, kept);
  }

  /** Opens the page again in tabs of its own, each time with something else in its answers. `load` takes what `watchLoad` does. */
  async #loader(address = this.page.url()) {
    if (!/^https?:/.test(address)) throw new Error('only a page that a server sends asks for data. Start your app, and open its address');
    const kept = await this.#keptInTab();
    return (inTab, ...how) => inTab(async (tab) => {
      await this.#giveToTab(tab, kept);
      // A service worker would answer in the place of the server.
      if (this.engine === 'chromium') {
        const session = await this.context.newCDPSession(tab);
        await session.send('Network.enable');
        await session.send('Network.setBypassServiceWorker', { bypass: true });
      }
      const { watch } = how.at(-1) ?? {};
      return watch ? watch(tab, address) : watchLoad(tab, address, ...how);
    });
  }

  /** What the site shows at addresses that do not exist. Resolves to what is wrong with each: `{address, lines}`. */
  async missing() {
    const address = this.page.url();
    if (!/^https?:/.test(address)) throw new Error('only a site that a server sends can be asked for a page that it does not have. Start your app, and open its address');
    return this.#aside(async (inTab) => {
      const look = async (at) => {
        const load = await this.#loader(at);
        let status;
        const prepare = (tab) => tab.on('response', (response) => {
          if (response.request().isNavigationRequest() && response.frame() === tab.mainFrame()) status = response.status();
        });
        const finish = async (tab) => ({ landed: tab.url(), ...(await tab.evaluate(whereOn)) });
        try {
          const seen = await load(inTab, undefined, undefined, { prepare, finish });
          const isElsewhere = at !== address && seen.landed !== at && /^https?:/.test(seen.landed) && !seen.asksIn;
          return { ...seen, status, ...(isElsewhere && { there: await (await this.#loader(seen.landed))(inTab) }) };
        } catch (err) {
          if (!/net::|NS_ERROR/.test(err.message)) throw err;
          return { failed: status ? `the server answers ${status} and sends nothing with it` : readable(err.message.split('\n')[0]) };
        }
      };
      const [usual, ...shown] = await Promise.all([address, ...wrongAddresses(address)].map(look));
      if (usual.failed) throw new Error(`the page did not open a second time: ${usual.failed}`);
      return wrongAddresses(address).map((asked, i) => ({ address: readable(asked), lines: judgeMissing(asked, usual, shown[i]) }));
    });
  }

  /** What the page does when its answers hold other data: empty lists, long texts or no value. `kinds` says which. */
  async copes(kinds) {
    const load = await this.#loader();
    const isPhone = Boolean(this.profile.hasTouch);
    const isLong = kinds.includes('many');
    const finish = async (tab) => ({
      ...(isLong && (await tab.evaluate(() => globalThis.__stoodStill?.()))), // before the next line, which takes its time
      misfits: await tab.mainFrame().evaluate(misfits, { screenWidth: tab.viewportSize().width, isPhone }),
    });
    return this.#aside(async (inTab) => {
      const answers = new Answers();
      const usual = await load(inTab, undefined, undefined, { prepare: async (tab) => { answers.listen(tab); if (isLong) await tab.addInitScript(watchPauses); }, finish });
      await answers.read();
      const changes = answers.changes(kinds, usual.lines);
      const found = [];
      const all = changes.slice(0, MOST_CHANGED).map((change, i) => ({ change, i }));
      const tryAll = async (waiting, atOnce) => Promise.all(Array.from({ length: atOnce }, async () => {
        for (let next; (next = waiting.shift()); ) {
          const { change, i } = next;
          const now = await load(inTab, undefined, undefined, { prepare: async (tab) => { await answers.replace(tab, change); if (isLong) await tab.addInitScript(watchPauses); }, finish });
          found[i] = judgeChange(usual, now, change).map((problem) => ({ ...problem, how: sayChange(change), request: readable(change.name) }));
        }
      }));
      await tryAll(all.filter(({ change }) => change.kind !== 'many'), AT_ONCE);
      // Other pages at work would make a long list look slower.
      await tryAll(all.filter(({ change }) => change.kind === 'many'), 1);
      return { problems: found.flat(), tried: found.length, more: changes.slice(MOST_CHANGED).filter(({ weight }) => weight !== 0).length, asked: usual.asked.length, hasParts: answers.hasParts };
    });
  }

  /** What people read on the page and what stands in its fields, once it rests: `{lines, fields}`. */
  async atRest({ timeout }) {
    let last;
    let same = 0;
    for (const until = Date.now() + timeout; ; await new Promise((resolve) => setTimeout(resolve, 150))) {
      const now = await this.#answerOfNext((page) => Promise.all([page.evaluate(readLines), page.evaluate(savedFields, { search: true })]));
      const state = JSON.stringify([now[0].lines, now[1].fields, this.page.url()]);
      same = state === last && !this.loading() && !now[0].turns ? same + 1 : 0;
      last = state;
      if (same >= 4 || Date.now() > until) return { lines: now[0].lines, fields: now[1].fields };
    }
  }

  /** The same for somebody else, who opens this address in a tab that knows nothing of this one. */
  async asOther(address) {
    return this.#aside((inTab) => inTab((tab) => watchLoad(tab, address, undefined, undefined, { finish: async (page) => ({ fields: (await page.evaluate(savedFields, { search: true })).fields, landed: page.url() }) })));
  }

  /** Opens this address in a second tab, as people do who work in two, and leaves it open. It has what this tab keeps for itself, like a copy of it. */
  async secondTab(address, { timeout }) {
    const kept = await this.#keptInTab();
    const asked = new Set();
    this.#isAside = true;
    let tab;
    try {
      tab = await this.context.newPage();
      tab.on('request', (request) => request.resourceType() !== 'eventsource' && asked.add(request));
      for (const name of ['requestfinished', 'requestfailed']) tab.on(name, (request) => asked.delete(request));
      await this.#giveToTab(tab, kept);
      await tab.goto(address, { waitUntil: 'load' });
      // In a page that lies behind another one, a tap on a menu that just opened can miss it (Verdaccio's, made with MUI).
      await this.page.bringToFront();
    } catch (err) {
      await tab?.close().catch(() => {});
      throw err;
    } finally {
      this.#isAside = false;
    }
    const lines = async () => {
      for (let tries = 0; ; tries++) {
        try {
          return (await tab.evaluate(readLines)).lines;
        } catch (err) {
          if (!MOVING.test(err.message) || tries > 20) throw err;
          await sleep(100);
        }
      }
    };
    return {
      /** What it shows once it rests. */
      atRest: async () => {
        let last;
        let same = 0;
        for (const until = Date.now() + timeout; ; await sleep(150)) {
          const now = await lines();
          same = !asked.size && now.length && last?.join('\n') === now.join('\n') ? same + 1 : 0;
          last = now;
          if (same >= 4 || Date.now() > until) return now;
        }
      },
      lines,
      /** What a page hears when somebody comes back to its tab. Here no tab is ever out of sight, so it has to be told. */
      wake: async () => {
        await tab.bringToFront();
        await tab.evaluate(() => {
          document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
          window.dispatchEvent(new Event('focus'));
        }).catch(() => {});
      },
      end: async () => {
        await tab.close().catch(() => {});
        await this.page.bringToFront().catch(() => {});
      },
    };
  }

  /** Starts each video and sound of the page for a moment. */
  async plays() {
    return this.#answerOf((page) => page.evaluate(mediaProblems, HOW));
  }

  /** How the page of the server and its scripts fit together: when the scripts are late, as usual, and for a person with another device. */
  async comesAlive() {
    const address = this.page.url();
    if (!/^https?:/.test(address)) throw new Error('only a page that a server sends can be taken over by scripts. Start your app, and open its address');
    const load = await this.#loader();
    const early = await this.#aside((inTab) => load(inTab, { watch: (tab, at) => startLate(tab, at, { writes: changesServer }) }));
    if (!early.late) return { ...early, differs: [], tried: [] };
    const judge = ({ said, lines }, when) => {
      const who = said.map(whoDiffers).find(Boolean);
      return who ? [{ who, when, pairs: changedLines(early.sent, lines) }] : [];
    };
    const look = async (inTab, tab) => {
      const said = [];
      const { lines } = await (tab ? watchLoad(tab, address, undefined, undefined, { prepare: (one) => hearStart(one, said) }) : load(inTab, undefined, undefined, { prepare: (one) => hearStart(one, said) }));
      return { said, lines };
    };
    const usual = judge(await this.#aside((inTab) => look(inTab)));
    // What differs for everybody differs for the others too.
    if (usual.length || !early.sent.length) return { ...early, differs: usual, tried: [] };
    const now = await this.#answerOf((page) => page.evaluate(() => ({ zone: new Date(2027, 0, 1).getTimezoneOffset(), language: navigator.language, isDark: matchMedia('(prefers-color-scheme: dark)').matches })));
    // Hardly any server stands on the Chatham Islands, so its time is another one wherever it is.
    const others = [
      { when: 'in another time zone', settings: { timezoneId: now.zone === -825 ? 'America/New_York' : 'Pacific/Chatham' } },
      { when: 'with another language', settings: { locale: /^de\b/i.test(now.language) ? 'en-US' : 'de-DE' } },
      { when: now.isDark ? 'who like it bright' : 'who like it dark', settings: { colorScheme: now.isDark ? 'light' : 'dark' } },
    ];
    const kept = await this.#keptInTab();
    const storageState = await this.context.storageState({ indexedDB: true }).catch(() => this.context.storageState());
    const visit = async (when, settings) => {
      const context = await this.browser.newContext({ ...this.#settings, ...this.#media, ...settings, serviceWorkers: 'block', viewport: this.page.viewportSize(), storageState });
      try {
        const tab = await context.newPage();
        await this.#giveToTab(tab, kept);
        return judge(await look(undefined, tab), when);
      } finally {
        await context.close();
      }
    };
    // All at once first. Only when something is wrong does it matter which one it was.
    const all = await visit(undefined, Object.assign({}, ...others.map(({ settings }) => settings)));
    const each = all.length ? (await Promise.all(others.map(({ when, settings }) => visit(when, settings)))).flat() : [];
    return { ...early, differs: each.length ? each : all.map((one) => ({ ...one, when: 'with another time zone, language and theme' })), tried: others.map(({ when }) => when) };
  }

  /** What the page shows while its data is still on the way: `{problems, held}`. */
  async loadsWell() {
    const load = await this.#loader();
    return this.#aside(async (inTab) => {
      const answers = new Answers();
      const usual = await load(inTab, undefined, undefined, { prepare: (tab) => answers.listen(tab) });
      await answers.read();
      const held = answers.shown(usual.lines);
      if (!held.length) return { problems: [], held: [], asked: usual.asked.length };
      const seen = await load(inTab, undefined, undefined, { watch: async (tab, address) => watchHeld(tab, address, await answers.hold(tab, held)) });
      const names = [...new Set(held.map(({ name }) => readable(name)))];
      return { problems: seen.asked ? judgeWait({ ...seen, errors: seen.errors.filter((one) => !usual.errors.includes(one)) }) : [], held: seen.asked ? names : [], asked: usual.asked.length };
    });
  }

  /**
   * Do something while the browser may give pages from its cache, as it does for people. Playwright switches the cache off as long as it
   * has a password to give.
   */
  async #withCache(work) {
    if (this.#hasLogin || !this.#asksNobody) return work();
    await this.context.setHTTPCredentials(null);
    try {
      return await work();
    } finally {
      await this.context.setHTTPCredentials(NOBODY);
    }
  }

  signedIn() {
    return this.#withCache(() => this.#signedIn());
  }

  signedOut(before) {
    return this.#withCache(() => this.#signedOut(before));
  }

  /** What the open page shows and gets because somebody is signed in. The page of the flow stays as it is. */
  async #signedIn() {
    const address = this.page.url();
    const load = await this.#loader();
    const session = new Session();
    const { ask, leave } = await this.#stranger();
    try {
      const { lines } = await this.#aside((inTab) => load(inTab, undefined, undefined, { prepare: (tab) => session.listen(tab) }));
      await session.sort(ask, lines, this.#cookiesFor);
      const { lines: here } = await this.#answerOf((page) => page.evaluate(readLines));
      return { address, session, lines, shown: privateLines([...here, ...lines], session.kept.map(({ facts }) => facts)) };
    } finally {
      await leave();
    }
  }

  #cookiesFor = async (url) => (await this.context.cookies(url)).map(({ name, value }) => `${name}=${value}`).join('; ');

  /** The other people of this flow who have a page open. */
  get company() {
    return [...(this.host ?? this).#people.values()].filter((one) => one !== this && one.hasOpened);
  }

  /**
   * Open an address, or the page that this person sees, in a tab of its own, and hear what the server gives them. A page can rest before it
   * asks for its data, so this waits up to `patience` milliseconds more for the text.
   */
  async #visit(address = this.page.url(), { awaited, patience = 0 } = {}) {
    const session = new Session();
    const load = await this.#loader(address);
    const finish = async (tab) => {
      const started = Date.now();
      for (;;) {
        const text = (await tab.evaluate(readLines).catch(() => undefined))?.lines.join(' ') ?? '';
        const waited = Date.now() - started;
        if (!awaited || text.includes(awaited) || waited >= patience) return { text, waited };
        await sleep(100);
      }
    };
    const { text, waited } = await this.#aside((inTab) => load(inTab, undefined, undefined, { prepare: (tab) => session.listen(tab), finish }));
    return { session, text, waited };
  }

  /** Who else gets this text of the open page: these people with their own sessions, and somebody who is not signed in. */
  async whoElseGets(text, people) {
    const address = this.page.url();
    const mine = await this.#visit(address, { awaited: text, patience: LEAVE_TIME });
    const asked = await mine.session.withText(text, this.#cookiesFor);
    const { ask, leave } = await this.#stranger();
    const found = [];
    try {
      const tell = async (who, keysFor) => {
        for (const { name, url, headers, data } of asked) {
          const answer = await ask(url, { ...withoutKeys(headers), ...(await keysFor(url)) }, data);
          if (holds(textIn(answer), text)) found.push({ who, name: readable(name) });
        }
      };
      await tell(undefined, async () => ({}));
      for (const person of people) {
        const own = await person.#visit();
        await tell(person.person, (url) => own.session.keysFor(url, person.#cookiesFor));
        if ((await person.#visit(address, { awaited: text, patience: 2 * mine.waited })).text.includes(text)) found.push({ who: person.person, address: readable(address) });
      }
    } finally {
      await leave();
    }
    return { found, asked: asked.length };
  }

  /**
   * Do something that changes something, and hold each request for it back until its server got the same from somebody who is not signed in
   * and from these people. `except` names requests that go out as they are, and `to` a server of another site. Resolves to what the server did.
   */
  async asOthers(work, people, { to, except = [], timeout }) {
    const { page } = this;
    const address = page.url();
    const load = await this.#loader(address);
    const finish = async (tab) => ({ fields: (await tab.evaluate(savedFields, { search: true })).fields });
    const lookIn = async (inTab) => {
      const { lines, fields } = await load(inTab, undefined, undefined, { finish });
      return [...lines, ...fields.filter(({ value }) => value).map(({ label, value }) => `${label}: ${value}`)];
    };
    const look = () => this.#aside(lookIn);
    const sinceThen = async () => {
      const now = await look();
      const found = changed(...looks, now);
      return found.went.length + found.came.length ? changed(...looks, now, await look()) : found;
    };
    const others = [{ keysFor: async () => ({}), tokens: {} }, ...(this.engine === 'chromium' ? [{ isForged: true }] : [])];
    const meet = async (person) => {
      const sessions = [];
      const tokens = {};
      for (const at of new Set([address, person.page.url()])) {
        if (!/^https?:/.test(at)) continue;
        const session = new Session();
        const open = await person.#loader(at);
        Object.assign(tokens, await person.#aside((inTab) => open(inTab, undefined, undefined, { prepare: (tab) => session.listen(tab), finish: async (tab) => ({ tokens: await tab.evaluate(tokensOn, TOKEN_NAMES) }) })).then((seen) => seen.tokens, () => ({})));
        sessions.push(session);
      }
      const keysFor = async (url) => Object.assign({}, ...(await Promise.all(sessions.map((one) => one.keysFor(url, person.#cookiesFor)))));
      return { who: person.person, keysFor, tokens };
    };
    const files = await page.evaluate(chosenFiles, MOST_BYTES).catch(() => []);
    const [looks, ...known] = await Promise.all([this.#aside((inTab) => Promise.all([lookIn(inTab), lookIn(inTab)])), ...people.map(meet)]);
    others.push(...known);
    const { send, leave } = await this.#stranger();
    // Playwright calls a cookie "Lax" that says nothing about other sites. Chrome takes it so, and Firefox and Safari send it along.
    const rules = new Map();
    if (this.engine === 'chromium') {
      const session = await this.context.newCDPSession(page);
      for (const { name, domain, sameSite } of (await session.send('Network.getAllCookies')).cookies) rules.set(`${name} ${domain}`, sameSite);
      await session.detach();
    }
    const cookiesOf = async (url) => (await this.context.cookies(url)).map(({ name, value, domain }) => ({ name, value, sameSite: rules.get(`${name} ${domain}`) }));
    const found = { tried: [], strangers: [], more: 0 };
    let before;
    const tryAll = async (asked, name) => {
      const { 'content-length': _, ...all } = await asked.allHeaders();
      const headers = Object.fromEntries(Object.entries(all).filter(([name]) => !name.startsWith(':')));
      headers.cookie ??= await this.#cookiesFor(asked.url());
      const raw = asked.postDataBuffer() ?? undefined;
      const body = raw && readBody(raw, headers['content-type']);
      if (body?.fill?.(files) === false) return found.tried.push({ name, isUnread: true });
      const open = withoutKeys(headers);
      const hasKeys = Object.entries(headers).some(([name, value]) => name !== 'cookie' && open[name] === undefined && value) || headers.cookie.split('; ').some((one) => one && !isToken(one.split('=')[0]));
      // What the request before this one did is no work of other people.
      if (before) looks.splice(0, 2, looks[1], await look());
      const cookies = await cookiesOf(asked.url());
      for (const { who, keysFor, tokens, isForged } of others) {
        const keys = isForged ? {} : await keysFor(asked.url());
        if (who && hasKeys && !Object.keys(keys).length) {
          found.tried.push({ name, who, isKeyless: true });
          continue;
        }
        const asSent = { method: asked.method(), parts: body?.parts ?? [], hasBody: Boolean(raw) };
        const one = isForged ? asAnotherSite({ ...asSent, headers }, cookies) : asSomebodyElse({ ...asSent, headers: { ...open, cookie: headers.cookie } }, { keys, tokens });
        if (!one) continue;
        if (one.headers['idempotency-key']) one.headers['idempotency-key'] = randomUUID(); // or the server only repeats its last answer
        const answer = await send(asked.url(), { method: asked.method(), headers: one.headers, body: body ? body.write(one.others) : raw });
        const verdict = judgeOther(answer);
        const seen = { name, who, isForged, verdict, status: answer.status, isBorrowed: one.isBorrowed };
        found.tried.push(seen);
        if (verdict !== 'maybe') continue;
        Object.assign(seen, await sinceThen());
        if (seen.went.length + seen.came.length) {
          seen.verdict = 'taken';
          return undefined; // it is done, so nobody can do it again
        }
      }
      return undefined;
    };
    let turn = Promise.resolve();
    const held = new Set();
    const watch = async (route) => {
      const asked = route.request();
      const url = asked.url();
      if (!/^https?:/.test(url) || trackerOf(url) || asked.resourceType() === 'ping' || !changesServer(asked)) return route.fallback();
      const name = `${asked.method()} ${readable(url)}`;
      if (except.some((part) => name.includes(part))) return route.fallback();
      if (!isSameSite(url, address) && !(to && url.includes(to))) {
        found.strangers.push(new URL(url).host);
        return route.fallback();
      }
      if (held.size === MOST_HELD) {
        found.more++;
        return route.fallback();
      }
      held.add(asked);
      const mine = turn.then(() => tryAll(asked, name)).catch((err) => { found.failed ??= err; });
      const answered = mine.then(async () => {
        before = asked;
        const response = await Promise.race([asked.response(), sleep(STRANGER_TIME)]).catch(() => undefined);
        found.right ??= response && response.status() >= 400 ? { name, status: response.status() } : undefined;
      });
      turn = answered;
      await mine; // whatever goes wrong here, the request of the flow still has to go out
      return route.fallback();
    };
    const handler = (route) => watch(route).catch(() => {}); // a page can give up a request that waits
    await holdBack(page, handler);
    try {
      await work();
      for (const started = Date.now(); !held.size && !found.strangers.length && Date.now() - started < SENDING_TIME; ) await sleep(50);
      for (let last; last !== turn; ) {
        last = turn;
        await last;
        await this.#react();
      }
      if (found.failed) throw found.failed;
      if (found.tried.some(({ verdict }) => verdict === 'maybe') && !found.right) {
        for (const until = Date.now() + timeout; !found.isSeen; ) {
          const now = await sinceThen();
          found.isSeen = now.went.length + now.came.length > 0;
          if (Date.now() > until) break;
        }
      }
    } finally {
      await page.unroute('**/*', handler).catch(() => {}); // the page can be closed
      await leave();
    }
    return found;
  }

  /** What is left of that after the flow signed out. It looks as somebody does who sits down at this computer next. */
  async #signedOut({ address, session, lines, shown }) {
    const look = async (least) => {
      const started = Date.now();
      for (;;) {
        const now = await this.page.evaluate(readLines).catch(() => undefined); // it can go on to another page
        const there = now && new Set(now.lines);
        const left = there && shown.filter((line) => there.has(line));
        const passed = Date.now() - started;
        if ((left && !left.length && passed > least) || passed > LEAVE_TIME) return { left: left ?? [], lines: now?.lines ?? [] };
        await sleep(200);
      }
    };
    const out = await look(SETTLE_TIME);
    const landing = this.page.url();
    const isStill = landing.split('#')[0] === address.split('#')[0] && out.left.length >= Math.max(1, shown.length / 2);
    const problems = isStill ? [{ where: 'here', text: out.left[0] }] : [];
    // The page for everybody can have some of the same words.
    if (!isStill) shown = shown.filter((line) => !out.left.includes(line));
    const kept = await this.page.evaluate(leftovers, { keys: session.keys, addresses: session.kept.map(({ url }) => url) }).catch(() => []);
    if (!problems.length && (await this.back())) {
      const { left } = await look(SETTLE_TIME);
      if (left.length) problems.push({ where: 'back', text: left[0] });
    }
    const { ask, leave } = await this.#stranger();
    let answered;
    try {
      answered = await session.stillAnswered(ask, lines);
    } finally {
      await leave();
    }
    await this.open(address);
    const { left } = await look(SETTLE_TIME);
    if (left.length) problems.push({ where: 'again', text: left[0], address: readable(address) });
    return { problems, answered: answered.map((one) => ({ ...one, name: readable(one.name) })), kept: kept.map((one) => ({ ...one, ...(one.address && { address: readable(one.address) }) })) };
  }

  /** What the page asks its server for too often while it loads. It is opened once more for that, in a tab of its own. */
  async asksOften() {
    const load = await this.#loader();
    const all = [];
    const { isDevelopment } = await this.#aside((inTab) => load(inTab, undefined, undefined, {
      prepare: (tab) => listenTo(tab, all),
      finish: async (tab) => {
        await Promise.race([Promise.all(all.map(({ done }) => done)), sleep(REACTION_TIME)]);
        return { isDevelopment: await tab.evaluate(isInDevelopment) };
      },
    }));
    const { problems, doubled } = judgeAsked(all, isDevelopment);
    return { problems: problems.map((one) => ({ ...one, name: readable(one.name) })), doubled, asked: all.length };
  }

  /** What the page asks for while it lies in the background for so many minutes, which pass in seconds, in a tab of its own. Resolves to each request as `{ method, url }`. */
  async whileHidden(minutes) {
    const load = await this.#loader();
    const asked = [];
    let open = 0;
    await this.#aside((inTab) => load(inTab, undefined, undefined, {
      prepare: (tab) => tab.addInitScript(keepTimers),
      finish: async (tab) => {
        // What was on its way when the page went to the background does not count.
        const old = new Set();
        const isSent = (request) => /^https?:/.test(request.url()) && !old.has(request);
        let isHidden = false;
        tab.on('request', (request) => {
          if (!isHidden) return void old.add(request);
          if (!isSent(request)) return;
          open++;
          asked.push({ method: request.method(), url: request.url() });
        });
        for (const ended of ['requestfinished', 'requestfailed']) tab.on(ended, (request) => { if (isHidden && isSent(request)) open = Math.max(0, open - 1); });
        await tab.evaluate(() => globalThis.__rests.hide());
        await sleep(SAVED_REST); // many pages save something now
        isHidden = true;
        for (let i = 0; i < (minutes * 60_000) / HIDDEN_STEP; i++) {
          // A page that loads itself again is a new one, which is not in the background.
          if (!(await tab.evaluate((ms) => globalThis.__rests.pass(ms), HIDDEN_STEP).then(() => true, () => false))) break;
          await sleep(10);
          for (let waited = 0; open && waited < HIDDEN_ANSWER; waited += 20) await sleep(20);
        }
        return {};
      },
    }));
    return asked.map(({ method, url }) => ({ method, url: readable(url) }));
  }

  /**
   * What the page asks for while its server is down for so many minutes, which pass in seconds: once where it breaks while the page is open, and once
   * where the page is opened meanwhile, each in a tab of its own. Resolves to both lists of `{ method, url, body }`.
   */
  async whileDown(minutes) {
    const load = await this.#loader();
    const isData = (request) => /^(fetch|xhr)$/.test(request.resourceType());
    const watchTab = async (tab) => {
      const asked = [];
      let open = 0;
      tab.on('request', (request) => {
        const isAgain = request.isNavigationRequest() && request.frame() === tab.mainFrame();
        if (!isAgain && !isData(request)) return;
        asked.push({ method: request.method(), url: readable(request.url()), body: request.postData() ?? undefined });
      });
      await tab.route('**/*', async (route) => {
        if (!isData(route.request())) return route.fallback().catch(() => {});
        open++;
        await fail(route, 503, { 'retry-after': '60', 'access-control-expose-headers': 'retry-after' }).catch(() => {}); // the page can be gone
        open--;
      });
      return { asked, pass: async () => {
        for (let i = 0; i < (minutes * 60_000) / DOWN_STEP && asked.length < FLOOD; i++) {
          // A page that loads itself again is a new one, whose clock has to be taken over anew.
          await tab.evaluate((ms) => { globalThis.__rests.stay(); globalThis.__rests.pass(ms); }, DOWN_STEP).catch(() => tab.waitForLoadState('domcontentloaded', { timeout: PAGE_TIME }).catch(() => {}));
          await sleep(5);
          for (let waited = 0; open && waited < HIDDEN_ANSWER; waited += 5) await sleep(5);
        }
        return asked;
      } };
    };
    const breaks = (inTab) => load(inTab, undefined, undefined, {
      prepare: (tab) => tab.addInitScript(keepTimers),
      finish: async (tab) => ({ whileDown: await (await watchTab(tab)).pass() }),
    });
    const opensMeanwhile = (inTab) => load(inTab, { watch: async (tab, address) => {
      await tab.addInitScript(keepTimers);
      const { pass } = await watchTab(tab);
      await tab.goto(address, { waitUntil: 'load', timeout: PAGE_TIME * 3 });
      return { whileDown: (await pass()).slice(1) }; // the first one opens the page
    } });
    const runs = await this.#aside((inTab) => Promise.all([breaks(inTab), opensMeanwhile(inTab)]));
    return runs.map((run) => run.whileDown);
  }

  /** The height of the page, or of the largest list if the page itself does not scroll, and where the screen ends. With `go`, goes to its end first. */
  async endOfPage({ go = false } = {}) {
    return this.page.evaluate((go) => {
      const page = document.scrollingElement ?? document.documentElement;
      const scrolls = (el) => el.scrollHeight > el.clientHeight + 4 && /auto|scroll|overlay/.test(getComputedStyle(el).overflowY);
      const size = (el) => el.clientWidth * el.clientHeight;
      const lists = page.scrollHeight > innerHeight + 4 ? [] : [...document.querySelectorAll('*')].filter((el) => scrolls(el) && el.checkVisibility()).sort((a, b) => size(b) - size(a));
      const end = lists[0] ?? page;
      if (go) end.scrollTo({ top: end.scrollHeight, behavior: 'instant' });
      return { height: end.scrollHeight, bottom: innerHeight };
    }, go);
  }

  /** Notes what somebody reads, types and has open on the page. Resolves to `hasNews()`, which tells if the page says something else now, `after`, which tells what became of it, and `end`. */
  async watchPlace() {
    const state = await this.page.evaluateHandle(beforeNews);
    return {
      hasNews: () => state.evaluate(hasNews),
      after: (how) => state.evaluate(whatMoved, how),
      end: () => state.dispose().catch(() => {}), // another page can be open
    };
  }

  /** How the page stands beside scrollbars that take room, as on Windows, which only a browser of its own shows. It gets what this one keeps, such as a sign-in. */
  async besideBars() {
    if (this.engine !== 'chromium') throw new UsageError(`assertScrollbars works in Chromium only, and this is ${this.engine}`);
    if (this.profile.hasTouch) throw new UsageError('phones lay scrollbars over the page, where they take no room. Use a desktop device for assertScrollbars, such as "Desktop Chrome"');
    const { page } = this;
    const kept = await this.#keptInTab();
    const browser = await playwright.chromium.launch({ executablePath: this.#executable(), ignoreDefaultArgs: ['--hide-scrollbars'], proxy: proxy() });
    try {
      const context = await browser.newContext({ ...this.#settings, viewport: page.viewportSize(), storageState: await this.context.storageState() });
      const tab = await context.newPage();
      await this.#giveToTab(tab, kept);
      await tab.goto(page.url(), { waitUntil: 'load', timeout: PAGE_TIME * 3 });
      await tab.waitForLoadState('networkidle', { timeout: PAGE_TIME }).catch(() => {}); // one that asks all the time is never idle
      const seen = await tab.evaluate(besideScrollbars);
      if (!seen.bar) throw new UsageError('this computer lays scrollbars over the page, as Macs do. Run assertScrollbars on Linux or Windows');
      return seen;
    } finally {
      await browser.close();
    }
  }

  /** The texts and icons of the page with their fonts: as usual, while the fonts are still on their way, and without them, each in a tab of its own. Nothing if the page asks for no font. */
  async withoutFonts() {
    const load = await this.#loader();
    const look = async (inTab, answer) => {
      let asked = 0;
      const seen = await load(inTab, {
        watch: async (tab, address) => {
          await tab.route(() => true, (route) => {
            if (route.request().resourceType() !== 'font') return route.fallback();
            asked++;
            return answer === 'late' ? undefined : answer === 'never' ? route.abort() : route.fallback();
          });
          // A page is not loaded before its fonts are, so nothing waits for that here.
          await tab.goto(address, { waitUntil: 'commit' });
          const started = Date.now();
          let last, texts, since;
          do {
            await sleep(150);
            texts = await tab.evaluate(textsWithFonts).catch(() => []); // the page can go on to another one
            const now = JSON.stringify(texts);
            if (now !== last) [last, since] = [now, Date.now()];
          } while (Date.now() - started < PAGE_TIME && (!texts.length || Date.now() - since < FONTS_REST));
          await tab.unrouteAll({ behavior: 'ignoreErrors' });
          return texts;
        },
      });
      return { seen, asked };
    };
    return this.#aside(async (inTab) => {
      const usual = await look(inTab);
      if (!usual.asked) return undefined;
      const [late, without] = await Promise.all(['late', 'never'].map((answer) => look(inTab, answer)));
      return { usual: usual.seen, late: late.seen, without: without.seen };
    });
  }

  /** What the page does when its requests for data fail. It is opened again for each, in a tab of its own. */
  async failures(answer) {
    const load = await this.#loader();
    return this.#aside(async (inTab) => {
      const usual = await load(inTab);
      const names = usual.asked.slice(0, MOST_TRIED);
      const problems = [];
      const waiting = names.map((name, i) => ({ name, i }));
      await Promise.all(Array.from({ length: AT_ONCE }, async () => {
        for (let next; (next = waiting.shift()); ) {
          const problem = judgeFailure(usual, await load(inTab, next.name, answer));
          if (problem) problems[next.i] = `when ${readable(next.name)} fails${wayOf(answer)}, ${readable(problem)}`;
        }
      }));
      return { problems: problems.filter(Boolean), tried: names.length, more: usual.asked.length - names.length };
    });
  }

  /** The pages of this site that the links of the open page lead to, without those that could end a session or change something. */
  async sitePages() {
    const all = await this.#answerOf((page) => page.locator('a[href]:not([download])').evaluateAll((links) => links.filter((el) => typeof el.href === 'string' && el.origin === location.origin && /^https?:/.test(el.href))
      .map((el) => ({ address: el.href.split('#')[0], name: (el.innerText || el.getAttribute('aria-label') || el.title || '').trim() }))));
    return [...new Set(all.filter(isPage).map(({ address }) => address))];
  }

  /** The pages that the map of this site names, also those that no link leads to. */
  async mappedPages() {
    const address = this.page.url();
    if (!/^https?:/.test(address)) return [];
    const { ask, leave } = await this.#stranger();
    try {
      return (await mappedPages(address, { ask, isLocal })).filter((page) => isPage({ address: page, name: '' }));
    } finally {
      await leave();
    }
  }

  /** Whether the open page has a manifest, or a service worker. */
  async has(what) {
    return this.#answerOf((page) => page.evaluate(async (name) => (name === 'manifest' ? Boolean(document.querySelector('link[rel~="manifest" i][href]')) : Boolean(await navigator.serviceWorker?.getRegistration().catch(() => undefined))), what));
  }

  /** The dates of the page that show a day too early in some places. It is opened again for each, in a tab of its own. */
  async shiftedDays() {
    if (this.engine !== 'chromium') throw new UsageError(`${this.engine} cannot give a tab another time zone. Use Chromium for assertSameDay`);
    if (this.#settings.timezoneId) throw new UsageError('assertSameDay sets time zones itself. Put it into a flow without the step timezone');
    const address = this.page.url();
    if (!/^https?:/.test(address)) throw new Error('only a page that a server sends can be opened again. Start your app, and open its address');
    const kept = await this.#keptInTab();
    const usual = (await this.#answerOf((page) => page.evaluate(textsOf))).texts.length;
    return this.#aside(async (inTab) => {
      const seen = [];
      // One after another, because all tabs of a phone share one process, and that has one time zone.
      for (const timezoneId of ZONES) seen.push(await inTab(async (tab) => {
        await this.#giveToTab(tab, kept);
        const session = await this.context.newCDPSession(tab);
        await session.send('Emulation.setTimezoneOverride', { timezoneId });
        try {
          // Where the first tab stays short, as at a sign-in, the others need not wait for more.
          return await readIn(tab, address, seen[0]?.texts.length < usual / 2 ? 0 : usual);
        } finally {
          await session.send('Emulation.setTimezoneOverride', { timezoneId: '' }).catch(() => {});
        }
      }));
      return { dates: shiftedDays(seen), read: seen[1].texts.length, usual };
    });
  }

  /** What does not work when somebody opens this web app without a network, in a tab of its own. The page of the flow stays as it is. */
  async offline() {
    if (this.engine !== 'chromium') throw new UsageError(`${this.engine} cannot take the network from a service worker. Use Chromium for assertWorksOffline`);
    const address = this.page.url();
    if (!/^https?:/.test(address)) throw new Error('only a page that a server sends can work without a network. Start your app, and open its address');
    const state = await this.#answerOf((page) => page.evaluate(awaitWorker, WORKER_TIME));
    if (state !== 'ready') return { problems: [WHY_NOT[state]], opened: [] };
    const start = await this.#startOfApp(address);
    const opened = [];
    const problems = new Set();
    this.#isCut = true;
    try {
      await this.#aside(async (inTab) => {
        await this.context.setOffline(true);
        for (const place of new Set([address, start ?? address])) {
          const found = await inTab((tab) => openCut(tab, place, readable));
          for (const problem of found.problems) problems.add(problem);
          opened.push({ address: readable(place), name: found.name, data: found.data });
        }
      });
    } finally {
      await this.context.setOffline(Boolean(this.#settings.offline));
      this.#isCut = false;
    }
    return { problems: [...problems], opened };
  }

  /** The page that an installed app begins with, if its manifest names one on this site. */
  async #startOfApp(address) {
    const link = await this.#answerOf((page) => page.evaluate(() => document.querySelector('link[rel~="manifest" i][href]')?.href));
    if (!link || !/^https?:/.test(link)) return undefined;
    try {
      const answer = await this.context.request.get(link, { timeout: STRANGER_TIME });
      const start = new URL(JSON.parse((await answer.text()).replace(/^\uFEFF/, '')).start_url, link);
      return start.origin === new URL(address).origin ? start.href : undefined;
    } catch {
      return undefined; // assertInstallable says what is wrong with it
    }
  }

  /** The links of the page that lead nowhere. They are asked for with the cookies of the page, whose own cookies stay as they are. */
  async deadLinks() {
    const { page } = this;
    const links = await this.#answerOf(() => page.locator('a[href], area[href]').evaluateAll((all) => {
      const here = location.href.split('#')[0];
      return all.filter((el) => typeof el.href === 'string').map((el) => {
        const [place, ...rest] = el.href.split('#');
        let part = rest.join('#');
        try {
          part = decodeURIComponent(part);
        } catch {} // it stays as it is written
        // Some apps keep their page behind the #, as in #/shop. The top of a page needs no id, and #0 is a known way to go nowhere.
        // One that opens a menu or a panel, as in Bootstrap, goes nowhere. Its address can name anything.
        const isSwitch = el.matches('[data-bs-toggle], [data-toggle], [role=button], [role=tab], [role=menuitem], [aria-haspopup]:not([aria-haspopup=false]), [aria-expanded]');
        const isPart = !isSwitch && place === here && /^[^/!:]/.test(part) && !/^(top|0)$/i.test(part);
        // A tab whose own box is named after its address, as <li id="tab-7"> around #7. A script opens it.
        const isTab = part.length > 0 && Boolean(el.parentElement?.closest('li, [role=presentation]')?.id.endsWith(`-${part}`));
        const isThere = !isPart || isTab || el.getRootNode().getElementById?.(part) || document.getElementById(part) || document.getElementsByName(part).length;
        const words = (el.innerText || el.textContent || '').trim() || el.getAttribute('aria-label') || el.title || el.alt || el.querySelector('img')?.alt || el.getAttribute('href');
        return { address: el.href, name: words.replace(/\s+/g, ' ').slice(0, 60), ...(!isThere && { lost: part }) };
      });
    }));
    const asker = await playwright.request.newContext({
      ignoreHTTPSErrors: this.#settings.ignoreHTTPSErrors,
      userAgent: await page.evaluate(() => navigator.userAgent),
      storageState: await this.context.storageState(),
      proxy: proxy(),
      timeout: LINK_TIME,
    });
    const ask = async (address) => {
      // What the flow answers itself is there, also when no server is.
      const mock = this.#mocks.find((m) => m.left && m.isOwn && decoded(address).includes(m.address) && (!m.method || m.method === 'GET'));
      if (mock) return { status: mock.status };
      let failed;
      // Some servers answer only when the whole page is asked for.
      for (const method of ['HEAD', 'GET']) {
        try {
          const status = (await asker.fetch(address, { method })).status();
          if (status < 400 || method === 'GET') return { status };
        } catch (err) {
          failed = err.message.split('\n')[0].replace(/^apiRequestContext\.\w+: /, '');
        }
      }
      return { error: failed };
    };
    try {
      return await judgeLinks({ page: page.url(), links }, { ask, isLocal });
    } finally {
      await asker.dispose();
    }
  }

  /** What the page in front has in memory. */
  async memory() {
    if (this.engine !== 'chromium') throw new UsageError(`${this.engine} does not tell what a page keeps in memory. Use Chromium for assertNoLeak`);
    const session = await this.context.newCDPSession(this.page);
    try {
      return await this.#answerOf((page) => memoryOf(page, session));
    } finally {
      await session.detach().catch(() => {}); // the page can be closed already
    }
  }

  /** What Tab never reaches, what lies `behind` something when it has the focus, and, in the order of the way that it takes, what does not show the focus or keeps it. */
  async offKeyboard() {
    const missed = await this.#answerOf(async (page) => inOrder(await inFrames(page, async (frame) => ({ found: await frame.evaluate(unreachable) }))));
    const trail = await this.page.evaluateHandle(() => {
      document.activeElement?.blur();
      return [];
    });
    const unseen = [];
    const behind = new Map();
    const bars = await this.page.evaluate(hasBars);
    const lookBehind = async () => {
      if (!bars || !(await this.page.evaluate(hiddenBehind))) return;
      await new Promise((resolve) => setTimeout(resolve, SCROLL_REST)); // the page can still be on its way there
      const found = await this.page.evaluate(hiddenBehind);
      if (found && !found.isAway) behind.set(`${found.tag} ${found.text}`, found);
    };
    let stuck;
    let stops = 0;
    for (let i = 0; i < MOST_STOPS; i++) {
      await this.#input((page) => page.keyboard.press('Tab'));
      await lookBehind();
      stops++;
      const stop = await trail.evaluate(atStop);
      if (stop.unseen !== undefined) unseen.push(stop.unseen);
      if (stop.stuck) ({ stuck } = stop);
      if (stop.done) break;
    }
    // On the way back, the page scrolls up, and controls come out below the bar at its top.
    if (bars && !stuck) for (let i = 0; i < stops; i++) {
      await this.#input((page) => page.keyboard.press('Shift+Tab'));
      await lookBehind();
    }
    const alike = [];
    for (const index of unseen) if (await this.#looksAlike(trail, index)) alike.push(await trail.evaluate((stops, index) => stops[index].name, index));
    await trail.evaluate(() => document.activeElement?.blur());
    await trail.dispose();
    return { missed, unseen: alike, behind: [...behind.values()], stuck };
  }

  /** Whether a stop is the same picture with the focus and without. Browsers draw it on buttons and boxes of their own without a trace in the styles. */
  async #looksAlike(trail, index) {
    const spot = await trail.evaluate(focusAgain, index);
    if (!spot) return true;
    // A phone makes room for a page that is too wide, and its picture ends before the page does. There, nobody can tell.
    const screen = this.page.viewportSize() ?? { width: Infinity, height: Infinity };
    const clip = { ...spot, width: Math.min(spot.width, screen.width - spot.x), height: Math.min(spot.height, screen.height - spot.y) };
    if (clip.width <= 0 || clip.height <= 0) return false;
    const picture = async () => readPicture(await this.page.screenshot({ clip, animations: 'disabled', timeout: INPUT_TIMEOUT }), 'the screenshot');
    const focused = await picture();
    await trail.evaluate(() => document.activeElement?.blur());
    return !differences(focused, await picture()).percent;
  }

  #readPage() {
    return this.#answerOf(async (page) => {
      if (!this.#zoomed) return readFrame(page.mainFrame());
      const { left, top, width, height } = await this.#glass(page);
      return readFrame(page.mainFrame(), { left, top, right: left + width, bottom: top + height });
    });
  }
}
