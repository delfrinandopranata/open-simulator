import { existsSync } from 'node:fs';
import { stringify } from 'yaml';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { aimAt, bare, center, cutsNumber, distinctMatches, edgeOf, formatElements, forTaps, isNamed, matchElements, PLACES, plain, recall, seen, statesOf, wholeText } from './elements.js';
import { CancelledError, UsageError } from './errors.js';
import { checkAll } from './check.js';
import { explore } from './explore.js';
import { count, some } from './findings.js';
import { exploreApp } from './explore-app.js';
import { USUAL_KINDS } from './copes.js';
import { mostSaid, RETRY_TIME, wayOf } from './failures.js';
import { filmOf, pngOf } from './film.js';
import { missingIn, namedIn, newStyles, oldBrowser, unreadableIn, USUAL_OLD } from './old-browsers.js';
import { orderOf } from './order.js';
import { judgeSum, partsOfSum, sumsIn, written } from './adds-up.js';
import { dateIn, holdsDay, withDay } from './calendar.js';
import { judgeExport } from './exports.js';
import { judgeContacts } from './contacts.js';
import { judgeSelectable } from './selectable.js';
import { judgeStart } from './hydrates.js';
import { AMOUNTS, GROUPED, isGrouped, judgeAmounts } from './decimals.js';
import { groupBy } from './groups.js';
import { namesWrong } from './names.js';
import { judgeEnter } from './enters.js';
import { impatient } from './backs-off.js';
import { judgeField } from './autofill.js';
import { judgeOldTab } from './new-version.js';
import { changesOf, unnoticed } from './other-tab.js';
import { judgeFilter, judgePages } from './pages.js';
import { isPicked, pickOf } from './picks.js';
import { foundLines, moreOf, NOWHERE, saysNothingFound, waysToWrite } from './search.js';
import { lengthOf, placeAfter, speedOf } from './route.js';
import { judgeEchoes, probeOf } from './echo.js';
import { sleep } from './exec.js';
import { isLocal } from './drivers/address.js';
import { judgeAppLight } from './app-light.js';
import { judgeLight, sizeOf } from './light.js';
import { isFor, millisecondsOf, normalizeStep, STATES, TARGET } from './flow.js';
import { hasMoved, placeDiffers } from './place.js';
import { chooseOnPhone } from './phone-select.js';
import { cutOut, differences, enlarged, leaveOut, markDifferences, readPicture } from './picture.js';
import { secretsIn } from './leaks.js';
import { ageOf, keepSession, keysIn, readSession } from './sessions.js';
import { HIDDEN, passwordsIn, Privacy, readSecret, secretOf } from './redact.js';
import { freshCode, readKey } from './one-time-code.js';
import { leaksIn } from './drivers/memory.js';
import { FLOW_FILE, PROBLEMS_FILE } from './evidence.js';
import { findMail } from './mail.js';
import { judgeRenewal } from './renews.js';
import { judgeNo, namesOf } from './takes-no.js';
import { findCodes, hardToScan } from './qr.js';
import { holdsPlace, photoPlace, withPlace } from './photo-place.js';
import { AT_THE_SAME_TIME, judgeOnce } from './only-once.js';
import { judgeMail } from './mail-reads.js';
import { saysUnsubscribed, saysUsedUp } from './mail-link.js';
import { summarize, writeReport } from './report.js';
import { IS_KEY, keysOf, partOf, request } from './request.js';
import { sentHolds, sentNames } from './sent.js';
import { around, slipsOn } from './slips.js';
import { restless } from './rests.js';
import { unreached } from './voice-control.js';
import { lostTexts, timeInWords, wrongTimes } from './wrong-clock.js';
import { onlyByTouch, signsOfTouch } from './lets-go.js';
import { onlyIn, signsOf, strangerLike, tellingTimes, withoutName } from './hides-accounts.js';
import { lost } from './keeps.js';
import { linksToFollow, lostPlace, speakerOf } from './keeps-language.js';
import { isSame, textsOn, untranslated } from './translated.js';
import { sayWrong } from './server-checks.js';
import { fieldLike, isKept, judgeSaved, pickOther } from './saves.js';
import { HOLD_TIME } from './loading.js';
import { moreThanBefore, unsaid, withoutQuery } from './reconnects.js';
import { hasChanged, judgeShared } from './shareable.js';
import { isRefusal, judgeTwice } from './retries.js';
import { isShown, isTaken, judgeWrong, refusalIn, wrongFiles } from './uploads.js';
import { FOREIGN_HOST, foreignWays, isAsked, waysBack } from './signs-in.js';
import { judgeUndo, takenAway } from './undoes.js';
import { judgeArrival } from './arrives.js';
import { judgeFonts } from './fonts.js';
import { lettersToType, opening, SUGGESTED_FILE, suggestSteps } from './suggest.js';
import { VERSION } from './version.js';

const DEFAULT_TIMEOUT = 15_000;
const MAIL_TIMEOUT = 15_000;
/** How many mistakes of a mail are named. */
const MAX_MAIL_LINES = 12;
// Long enough for a closing dialog, short enough not to slow a flow that always worked.
const COVERED_TIMEOUT = 3_000;
/** After this long, what covers the element does not go away by itself. A list for several choices and some calendars wait for a tap beside them. */
const BESIDE_TIMEOUT = 1_000;
/** How long a tap waits for a control that says it is disabled, although it can be tapped. */
const OFF_TIMEOUT = 2_000;
/** How long the first tap on a page waits at most for the scripts of the page, in milliseconds. */
const WAKE_TIMEOUT = 5_000;
/** How long an optional tap waits for its target, in milliseconds. A look at an iPhone takes longer. */
const OPTIONAL_TIMEOUT = 3_000;
const SLOW_OPTIONAL_TIMEOUT = 10_000;
const SCREEN_HIDDEN = 'hidden, because a secret was typed. Add reveal: true to that step to keep screenshots';

const DONE = { tap: 'tapped', doubleTap: 'tapped twice on', longPress: 'held', hover: 'pointed at', rightClick: 'right-clicked' };
const SCROLL_TIMEOUT = 60_000;
/** How long `suggest` scrolls to what it tries, in milliseconds. */
const REACH_TIME = 10_000;
const MAX_NOTE = 300;

const PLACE_WORDS = { has: 'with', near: 'near', inside: 'inside', above: 'above', below: 'below', leftOf: 'left of', rightOf: 'right of' };
const describe = ({ text, id, matches, idMatches, nth, ...rest }) =>
  [
    nth && (nth === -1 ? 'the last of' : `number ${nth} of`),
    text && `"${text}"`,
    matches && `/${matches}/`,
    id && `id=${id}`,
    idMatches && `id=/${idMatches}/`,
    !(text || matches || id || idMatches) && (rest.has ? 'the part' : 'the control'),
    ...Object.entries(PLACE_WORDS).map(([place, words]) => rest[place] && `${words} ${[rest[place]].flat().map(describe).join(' and ')}`),
  ]
    .filter(Boolean)
    .join(' ');
const at = (e) => `${e.role || 'element'} at ${center(e).x},${center(e).y}`;

const sessions = new WeakMap();
// Several people in one flow share what is kept here.
const privacyOf = (driver) => {
  const key = driver.host ?? driver;
  if (!sessions.has(key)) sessions.set(key, new Privacy());
  return sessions.get(key);
};

/** What `remember` steps read, for as long as the simulator runs. */
const memories = new WeakMap();
const memoryOf = (driver) => {
  const key = driver.host ?? driver;
  if (!memories.has(key)) memories.set(key, new Map());
  return memories.get(key);
};

/** The list of known problems of a step, and its lines if the file is there. */
const knownOf = async ({ known }) => known && { file: known, lines: existsSync(known) ? (await readFile(known, 'utf8')).split('\n') : undefined };

/** Fails if the page makes it easy to take over an account or to read along. */
async function checkSecure(driver, { except }, { privacy }) {
  const { problems: all, note } = await driver.insecure();
  const problems = all.filter((line) => !except?.some((part) => line.includes(part)));
  if (problems.length) throw new Error(`the ${driver.target === 'browser' ? 'page' : 'app'} is not as safe as it could be:\n${privacy.clean(problems).join('\n')}`);
  const text = [note, problems.length < all.length && `passed over ${all.length - problems.length} for except`].filter(Boolean).join('; ');
  return text ? { text } : {};
}

/** Types a tag, quotes and an ampersand, and fails if the page takes them for HTML or shows them as codes. */
async function checkEscapes(driver, { into, steps }, { privacy, signal }) {
  // A mark of its own each time, because a server can still show those of earlier runs.
  const mark = String(Math.floor(10_000 + Math.random() * 90_000));
  const { text: missing } = await runStep(driver, { action: 'type', text: probeOf(mark), into, reveal: true }, { signal });
  await doInner(driver, steps, 'after typing', { privacy, signal });
  const look = async () => judgeEchoes(await driver.echoes(mark));
  const until = Date.now() + ECHO_TIME;
  let seen = await look();
  // Fails at once, but only believes a page that is good after a second look.
  for (let isSecond = false; !seen.problems.length && !isSecond && Date.now() < until; ) {
    isSecond = seen.shows;
    await sleep(300, signal);
    seen = await look();
  }
  if (seen.problems.length) throw new Error(`the page does not show what people write as they wrote it:\n${seen.problems.map((line) => privacy.clean(line)).join('\n')}`);
  const where = seen.shows ? undefined : `what was typed shows ${seen.showsInField ? 'only in a field' : 'nowhere on this page'}. Add the steps that lead to where people read it, such as steps: [{ tap: Send }]`;
  return { text: [missing, where].filter(Boolean).join('; ') || undefined };
}

/** Why a tap that should send something may have done nothing. */
const whyNothing = (found) => (found.coveredBy ? `It is covered by ${found.coveredBy}` : found.states?.includes('disabled') || found.disabled ? 'It is disabled' : 'Fill in what the page needs before this step');

/** Taps a button twice and fails if what it sends goes out twice. */
async function checkSendsOnce(driver, step, { privacy, signal }) {
  const { found } = await waitForElement(driver, step, { timeout: step.timeout ?? driver.patience, signal, toTap: true });
  const { x, y } = await approach(driver, step, found);
  const { sent, again, isThere } = await driver.tapTwice(x, y);
  const list = (all) => privacy.clean([...new Set(all)].join(', '));
  if (again.length) throw new Error(`who taps ${describe(step)} twice sends it twice: ${list(again)}\nSwitch the button off until the answer comes, or send an Idempotency-Key by which the server knows the second one`);
  if (!sent.length) throw new Error(`a tap on ${describe(step)} sent nothing with POST or PATCH, so there is nothing to check. ${whyNothing(found)}`);
  return { text: `${list(sent)} went out once${isThere ? '' : '. After the first tap something else was in the place of the button'}` };
}

/** How often `assertReaches` goes to the end of the page, how long it stays there, and how long something has to stand still to be tapped, in milliseconds. */
const MOST_ENDS = 10;
const END_TIME = 2_000;
const TAP_REST = 1_000;

/** Goes to the end of the page again and again, and fails if something there never stands still long enough to be tapped. */
async function checkReaches(driver, step, { privacy, signal }) {
  const heights = [];
  let covered;
  let wasSeen = false;
  for (let times = 1; times <= MOST_ENDS; times++) {
    const { height, bottom } = await driver.endOfPage({ go: true });
    heights.push(height);
    let last;
    let since;
    covered = undefined;
    for (const until = Date.now() + (step.timeout ?? END_TIME); Date.now() < until; await sleep(100, signal)) {
      const shown = matchElements(await driver.elements(), step).filter((e) => e.width > 0 && e.y >= -1 && e.y + e.height <= bottom + 1);
      const found = shown.find((e) => !e.coveredBy) ?? shown[0];
      if (found) wasSeen = true;
      covered = found?.coveredBy;
      if (!found || covered) {
        last = undefined;
        continue;
      }
      if (!last || Math.abs(found.x - last.x) > 1 || Math.abs(found.y - last.y) > 1) since = Date.now();
      last = found;
      if (Date.now() - since >= TAP_REST) return { text: times > 1 ? `reached after going to the end ${times} times` : 'reached at the end of the page' };
    }
    if ((await driver.endOfPage()).height <= height) break;
  }
  const isLonger = heights.length === MOST_ENDS;
  if (isLonger) throw new Error(`${describe(step)} cannot be reached: each time somebody comes to the end of the page, more loads and pushes it away, ${MOST_ENDS} times in a row (the page grew from ${heights[0]} to ${heights.at(-1)} px). Load more with a button, or put what stands below the list in another place too`);
  if (covered) throw new Error(`${describe(step)} is still covered by ${privacy.screenHidden ? 'something' : privacy.clean(covered)} at the very end of the page. Leave room for it there, such as with padding-bottom`);
  throw new Error(wasSeen ? `${describe(step)} does not stand still at the end of the page for ${TAP_REST / 1000} second` : `${describe(step)} is not at the end of the page`);
}

/** In how many fields `assertEnter` presses the key at most, and how long it watches what comes of it, in milliseconds. */
const MOST_ENTERED = 12;
const ENTER_TIME = 300;

/** Presses Enter in each field of a form, and fails if that does not do what its button does. */
async function checkEnter(driver, step, { privacy, signal }) {
  const { found } = await waitForElement(driver, step, { timeout: step.timeout ?? driver.patience, signal, toTap: true });
  const { x, y } = await approach(driver, step, found);
  const { tries, hasForm, isOff } = await driver.enterInEach(x, y, { most: MOST_ENTERED, settles: ENTER_TIME });
  if (isOff) throw new Error(`${describe(step)} is switched off, so Enter can send nothing either. Fill in the form before this step`);
  if (!tries.length) throw new Error(`no field of one line belongs to ${describe(step)}, so there is nowhere to press Enter`);
  const say = (names) => names.map((name) => `"${privacy.clean(name)}"`).join(', ');
  const { nothing, wrong, twice, works } = judgeEnter(tries);
  const lines = [
    nothing.length > 0 && `Enter does nothing in ${say(nothing)}. ${hasForm ? 'Make the button one with type="submit"' : 'Put the fields and the button into a <form>, and give the button type="submit"'}`,
    ...wrong.map(({ button, fields }) => `Enter in ${say(fields)} presses "${privacy.clean(button)}". Give that button type="button", so that Enter goes to the one that sends`),
    twice.length > 0 && `Enter in ${say(twice)} sends twice: once by a script for the key and once by the form. Leave out the one for the key`,
  ].filter((line) => line && !step.except?.some((part) => line.includes(part)));
  if (lines.length) throw new Error(`the Enter key does not do what ${describe(step)} does:\n${lines.join('\n')}`);
  return { text: works ? `Enter does the same as ${describe(step)} in ${works === 1 ? 'one field' : `${works} fields`}` : 'the fields keep Enter for themselves' };
}

/** How slow the server is for `assertBusy`, when people begin to doubt their tap, how long a page may take to ask, and a spinner to stop, in milliseconds. */
const SLOW_SERVER = 3_000;
const DOUBT_TIME = 1_000;
const ASKS_WITHIN = 2_000;
const SPINS_ON = 4_000;

/** Taps a button while the server is slow, and fails if people cannot see that something happens. */
async function checkBusy(driver, step, { privacy, signal }) {
  const { found } = await waitForElement(driver, step, { timeout: step.timeout ?? driver.patience, signal, toTap: true });
  const { x, y } = await approach(driver, step, found);
  const { asked, isPlain, shows, after, still } = await driver.tapWhileSlow(x, y, { wait: SLOW_SERVER, begins: ASKS_WITHIN, settles: SPINS_ON });
  if (isPlain) return { text: `${describe(step)} loads a page, and the browser itself shows that it is on its way` };
  if (!asked.length) throw new Error(`a tap on ${describe(step)} asks the server for nothing, so there is nothing to wait for. ${whyNothing(found)}`);
  const what = privacy.clean(asked[0]);
  const way = 'Show a spinner or "Saving...", and switch the button off meanwhile';
  if (!shows || after > SLOW_SERVER - 200) throw new Error(`after a tap on ${describe(step)}, nothing shows that the page is at work while ${what} takes ${SLOW_SERVER / 1000} seconds, so people tap again or leave. ${way}`);
  if (after > DOUBT_TIME + 200) throw new Error(`after a tap on ${describe(step)}, it takes ${(after / 1000).toFixed(1)} seconds until something shows that the page is at work on ${what}, and people doubt their tap after one. ${way} at once`);
  if (still) throw new Error(`${privacy.clean(still.name)} goes on moving ${SPINS_ON / 1000} seconds after the answer to ${what} is there, as if the page were still at work`);
  const how = { moves: 'something turns', text: 'a text changes', new: 'something new shows', gone: 'the button goes away', value: 'a value changes', pale: 'the button turns pale', off: 'the button is off' }[shows.what];
  return { text: `while ${what} is on its way, ${how}` };
}

/** How late the server answers for `assertNotBlocked`, what counts as right after a tap, and how long a page may take once the answer is there, in milliseconds. */
const LATE_ANSWER = 2_000;
const RIGHT_AFTER = 1_000;
const AFTER_ANSWER = 3_000;
const GATED = {
  window: { does: 'opens a new window', advice: "Open it right in the tap, as with const win = window.open('about:blank'), and set win.location when the answer is there. Or show a link that people tap themselves" },
  copy: { does: 'copies something', advice: 'Call navigator.clipboard.write right in the tap, with a ClipboardItem that holds a promise for the text. Or ask for the text before the tap' },
  share: { does: 'opens the menu for sharing', advice: 'Ask for what is shared before the tap' },
  fullscreen: { does: 'fills the screen', advice: 'Call requestFullscreen right in the tap, and load the content then' },
  payment: { does: 'opens the payment', advice: 'Call show right in the tap, and give it a promise for the details' },
  picker: { does: 'opens a picker', advice: 'Open it right in the tap, and ask the server afterwards' },
};

/** Taps something while the server is slow, and fails if the page then does what browsers allow only right after a tap. */
async function checkNotBlocked(driver, step, { privacy, signal }) {
  const { found } = await waitForElement(driver, step, { timeout: step.timeout ?? driver.patience, signal, toTap: true });
  const { x, y } = await approach(driver, step, found);
  const { asked, calls, isPlain } = await driver.tapForGesture(x, y, { wait: LATE_ANSWER, begins: ASKS_WITHIN, settles: AFTER_ANSWER });
  const button = describe(step);
  if (!calls.length) throw new Error(isPlain ? `a tap on ${button} loads a page, which no browser blocks` : `after a tap on ${button}, the page opens no window or picker, copies nothing and shares nothing, so there is nothing that a browser could block. ${whyNothing(found)}`);
  const seconds = (ms) => `${(ms / 1000).toFixed(1)} seconds`;
  const inTime = new Set(calls.filter(({ after }) => after <= RIGHT_AFTER).map(({ what }) => what));
  // Some pages try the way for Safari first, and then another one.
  const late = [...new Map(calls.filter(({ what }) => !inTime.has(what)).reverse().map((call) => [call.what, call])).values()].reverse();
  if (late.length) {
    const why = asked.length ? `only after the answer to ${privacy.clean(asked[0])}` : `only ${seconds(late[0].after)} after the tap`;
    throw new Error(`the page ${late.map(({ what }) => GATED[what].does).join(' and ')} ${why}, and browsers allow that only right after a tap. Safari blocks it often, and every browser does when the answer takes longer than about 5 seconds. Then nothing happens, or people see "Pop-up blocked"\n${late.map(({ what }) => GATED[what].advice).join('\n')}`);
  }
  return { text: `the page ${[...inTime].map((what) => GATED[what].does).join(' and ')} right after the tap${asked.length ? `, and does not wait for ${privacy.clean(asked[0])}` : ''}` };
}

/** Has the server get the same several times at once, and fails if it does more than one of them. */
async function checkOnlyOnce(driver, step, { privacy, signal }) {
  const { found } = await waitForElement(driver, step, { timeout: step.timeout ?? driver.patience, signal, toTap: true });
  const { x, y } = await approach(driver, step, found);
  const { strangers, sent, isMocked, isUnread, answers, late } = await driver.tapAtOnce(x, y, { times: AT_THE_SAME_TIME, to: step.to });
  const button = describe(step);
  if (!sent) {
    if (strangers.length) throw new Error(`a tap on ${button} sends something to ${strangers[0]}, a server of another site, which gets nothing from this step. If it is yours, add to: ${strangers[0]}`);
    throw new Error(`after a tap on ${button}, the page sends nothing that changes something, so nothing can be done twice. ${whyNothing(found)}`);
  }
  const name = privacy.clean(sent);
  if (isMocked) throw new Error(`a mock step answers ${name}, so your server never gets it. Leave it out for this step`);
  if (isUnread) throw new Error(`${name} holds a file, and this step cannot send one. Use it for something without a file`);
  const { verdict, taken, broke } = judgeOnce(answers, late);
  const all = `${AT_THE_SAME_TIME} requests for ${name} came at the same moment`;
  const more = broke ? `. ${broke} of them broke with an error of the server` : '';
  const said = ({ status, error }) => status ?? error;
  const advice = 'Two people, or one with two tabs, can get the same seat or use a coupon twice. Check and write in one go: a unique index, or an update that holds the condition, such as "where left > 0"';
  if (verdict === 'twice') throw new Error(`when ${all}, the server did ${taken} of them, although it refuses one that comes later (${said(late)})${more}. ${advice}`);
  if (verdict === 'always') throw new Error(`when ${all}, the server did each of them, and one more that came later. If people may do this more than once, leave this step out. Otherwise let the server look whether it was done before`);
  if (verdict === 'same') throw new Error(`when ${all}, each got the same answer (${said(late)}), and one that came later too, so it cannot be told how often the server did it. Let it refuse the second one, or name what was made with an id`);
  if (verdict === 'refused') throw new Error(`the server refuses ${name}, with ${said(answers.find(({ error }) => !error))}, so it cannot be told whether it would do it twice. Start with something that is still to be had`);
  if (verdict === 'lost') throw new Error(`the server gave no answer to ${name} that tells something: ${said(late)}`);
  return { text: `${all}, and the server did it once${more}` };
}

/** How long somebody looks at a question of the browser for `assertTakesNo`, and how long a page may load after the answer, in milliseconds. */
const READS_QUESTION = 500;

/** Taps what asks for the location, the camera or the like, says no, and fails if people are left with nothing. */
async function checkTakesNo(driver, step, { privacy, signal }) {
  const { found } = await waitForElement(driver, step, { timeout: step.timeout ?? driver.patience, signal, toTap: true });
  const { x, y } = await approach(driver, step, found);
  const seen = await driver.tapAndRefuse(x, y, { waits: READS_QUESTION });
  const button = describe(step);
  if (!seen.asked.length) throw new Error(`after a tap on ${button}, the page does not ask for the location, the camera, the microphone, the screen, a passkey or notifications, so there is nothing to say no to. ${whyNothing(found)}`);
  const what = namesOf(seen.asked);
  const problems = judgeNo({ ...seen, errors: seen.errors.map((line) => privacy.clean(line)) }, RETRY_TIME);
  if (problems.length) throw new Error(`when somebody taps ${button} and says no to ${what}:\n${problems.join('\n')}`);
  const says = seen.said.length && !privacy.screenHidden ? `, and the page says "${cutText(privacy.clean(mostSaid(seen.said)))}"` : '';
  return { text: `people can say no to ${what}${seen.moved ? `, and land on ${privacy.clean(seen.moved)}` : says}` };
}

/** How long an old message may stay after a second try worked, in milliseconds. Many go by themselves after 5 seconds. */
const OLD_MESSAGE_TIME = 8_000;

/** How long a page may glide after something new came, in milliseconds. */
const STAYS_TIME = 800;

/** How often the page shows a text right now. */
async function timesNow(driver, wanted) {
  const words = (text) => String(text).replace(/\s+/g, ' ').trim().toLowerCase();
  return words((await driver.fieldsNow()).text).split(words(wanted)).length - 1;
}

/** How often the page shows a text, once it rests. */
async function timesShown(driver, wanted, { signal }) {
  const words = (text) => String(text).replace(/\s+/g, ' ').trim().toLowerCase();
  let last;
  let same = 0;
  for (const until = Date.now() + SAVED_TIME; ; await sleep(400, signal)) {
    const { text } = await driver.fieldsNow();
    same = text === last && !driver.loading() ? same + 1 : 0;
    if (same >= 4 || Date.now() > until) return words(text).split(words(wanted)).length - 1;
    last = text;
  }
}

/** How far from its start and its end a list counts as read in the middle, in pixels. */
const MIDDLE = { start: 40, end: 120 };

/** Lets something new come to the page, and fails if it disturbs who reads or types there. */
async function checkStaysPut(driver, step, { privacy, signal }) {
  const timeout = step.timeout ?? driver.patience ?? DEFAULT_TIMEOUT;
  const say = (text) => (privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(String(text).trim()))}"`);
  await driver.linesAtRest();
  const address = driver.page.url();
  const shown = step.once === undefined ? undefined : await timesShown(driver, step.once, { signal });
  const place = await driver.watchPlace();
  try {
    await doInner(driver, step.meanwhile, 'while somebody reads the page', { privacy, signal });
    const isHere = async () => (shown === undefined ? place.hasNews() : (await timesNow(driver, step.once)) > shown);
    for (const until = Date.now() + timeout; !(await isHere()); await sleep(100, signal)) {
      if (Date.now() > until) throw new Error(`${shown === undefined ? 'nothing new came' : `${say(step.once)} did not come`} to the page within ${timeout / 1000} seconds, so nothing is known about what it does there`);
    }
    await driver.linesAtRest({ least: STAYS_TIME });
    if (driver.page.url() !== address) throw new Error('the page went on to another address when something new came');
    const { moved, lost, reads, ends, holds } = await place.after({ once: step.once, ...MIDDLE });
    if (!reads && !ends && !holds) throw new Error('nobody reads or types here yet, so nothing could be disturbed. Scroll into the middle of the list or type half a message before this step');
    const lines = [
      ...moved.map(({ kind, isPage, by, text }) => {
        const what = isPage ? 'page' : 'list';
        if (kind === 'behind') return `the ${what} stood at its end, and ${say(step.once)} comes below what shows. Scroll on to it while somebody is at the end`;
        if (kind === 'gone') return `most of what was on the screen is gone from it, as the ${what} jumped. Scroll only if somebody is at the end already`;
        return `what was on the screen moves ${Math.abs(by)} px ${by > 0 ? 'down' : 'up'}, such as ${say(text)}. Keep the place of the ${what}: add what comes above to scrollTop, or show a button such as "1 new" in its place`;
      }),
      ...lost.map(({ kind, name }) => ({ focus: `the cursor is gone from ${say(name)}`, typed: `what was typed into ${say(name)} is gone or changed`, closed: `${say(name)} was open, and is closed` })[kind]),
    ].filter((line) => !step.except?.some((part) => line.includes(part)));
    if (lines.length) throw new Error(`something new came and disturbs who reads or types:\n${lines.join('\n')}${lost.length ? '\nDraw only what is new, and give each entry of a list a key of its own' : ''}`);
    const kept = [reads && 'what was on the screen stays where it was', ends && !reads && 'the end of the list stays in view', holds && 'what was typed or open is still there'].filter(Boolean);
    return { text: `something new came, and ${kept.join(', and ')}` };
  } finally {
    await place.end();
  }
}

/** How long the connection is away, how long the page then has to come back, and how long it is watched after that, in milliseconds. */
const AWAY_TIME = 3_000;
const RETURN_TIME = 30_000;
const SPEAK_TIME = 3_000;
/** Who asks more often than this while the connection is away leaves no pause. */
const MAX_TRIES = 10;

/** Cuts the live connection of the page in a second tab, and fails if the page does not take it up again. */
async function checkReconnects(driver, step, { privacy, signal }) {
  const timeout = step.timeout ?? driver.patience ?? DEFAULT_TIMEOUT;
  const say = (text) => (privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(String(text).trim()))}"`);
  const address = driver.page.url();
  return driver.beside(async () => {
    const line = await driver.liveLine(step.address);
    await driver.open(address);
    if (step.steps) await doInner(driver, step.steps, 'in the second tab', { privacy, signal });
    for (const until = Date.now() + timeout; !line.open.length; await sleep(100, signal)) {
      if (Date.now() < until) continue;
      if (line.links.length) throw new Error(`the connection to ${privacy.clean(withoutQuery(line.links.at(-1).url))} ended before this step could cut it`);
      throw new Error(`the page opens no WebSocket${step.address ? ` to an address with "${privacy.clean(step.address)}"` : ''} in a second tab. If it does so later, add the steps that lead there, such as steps: [{ tap: Chat }]`);
    }
    // What the page says at the start belongs to the connection.
    const state = () => `${line.links.length} ${line.links.reduce((sum, { sent }) => sum + sent.length, 0)}`;
    let last = state();
    let since = Date.now();
    for (const until = Date.now() + SAVED_TIME; Date.now() - since < 1_500 && Date.now() < until; await sleep(100, signal)) {
      if (state() === last) continue;
      last = state();
      since = Date.now();
    }
    const before = step.once === undefined ? undefined : await timesShown(driver, step.once, { signal });
    const first = line.open;
    if (!first.length) throw new Error('the connection ended by itself before this step could cut it');
    const place = privacy.clean([...new Set(first.map(({ url }) => withoutQuery(url)))].join(', '));
    const old = line.links.length;

    await line.cut();
    const cutAt = Date.now();
    if (step.meanwhile) await doInner(driver, step.meanwhile, 'while the connection was away', { privacy, signal });
    await sleep(Math.max(0, AWAY_TIME - (Date.now() - cutAt)), signal);
    const tries = line.tries.filter((at) => at - cutAt < AWAY_TIME).length;
    line.mend();
    const backAt = Date.now();
    const fresh = () => line.open.filter((link) => line.links.indexOf(link) >= old);
    const isBack = () => fresh().some(({ at }) => Date.now() - at >= 500);
    const patience = step.timeout ?? RETURN_TIME;
    while (!isBack() && Date.now() - backAt < patience) await sleep(100, signal);

    const problems = [];
    if (tries > MAX_TRIES * first.length) problems.push(`the page asks for it ${tries} times in ${AWAY_TIME / 1000} seconds while it is away. Wait longer after each try, because all open pages do this at once when a server starts again`);
    let took;
    if (!isBack()) problems.push(`the page does not connect again within ${patience / 1000} seconds after the server is back${line.tries.length ? '' : ', and never tried'}`);
    else {
      took = Math.max(0, fresh()[0].at - backAt);
      await sleep(SPEAK_TIME, signal);
      const missing = unsaid(first, fresh());
      if (missing.length) problems.push(`on the first connection the page sent ${missing.slice(0, 5).map(say).join(', ')}, and on the new one it does not. So the server may not know what to send`);
      for (const more of moreThanBefore(first, line.open)) problems.push(`the page holds ${more.now} connections to ${privacy.clean(more.place)} now, and ${more.before} before`);
      if (before !== undefined) {
        const more = (await timesShown(driver, step.once, { signal })) - before;
        if (more < 1) problems.push(`${say(step.once)} came while the connection was away, and the page does not show it. Ask the server for what is new after each new connection`);
        else if (more > 1) problems.push(`${say(step.once)} is there ${more} times after that, and not once`);
      }
    }
    const lines = problems.filter((problem) => !step.except?.some((part) => problem.includes(part)));
    if (lines.length) throw new Error(`the page does not cope when its live connection to ${place} is cut:\n${lines.join('\n')}`);
    const shown = before === undefined ? '' : `. ${say(step.once)}, which came meanwhile, is there once`;
    return { text: `${took === undefined ? 'cut' : `the page took its connection to ${place} up again ${(took / 1000).toFixed(1)} s after the server was back`}${shown}` };
  });
}

/** Sends something, loses the answer, sends it again, and fails if that is not possible or if the server did it twice. */
async function checkRetries(driver, step, { privacy, signal }) {
  const timeout = step.timeout ?? driver.patience ?? DEFAULT_TIMEOUT;
  const button = describe(step);
  const say = (text) => (privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(String(text).trim()))}"`);
  const words = (text) => String(text).replace(/\s+/g, ' ').trim().toLowerCase();
  const address = driver.page.url();
  const timesThere = () => driver.beside(async () => {
    await driver.open(address);
    if (step.steps) await doInner(driver, step.steps, 'in the second tab', { privacy, signal });
    return timesShown(driver, step.once, { signal });
  });
  const before = step.once === undefined ? undefined : await timesThere();
  const { found } = await waitForElement(driver, step, { timeout, signal, toTap: true });
  const { x, y } = await approach(driver, step, found);
  const dialogs = new Set(await driver.openDialogs());
  let gone;
  const seen = await driver.tapLosing(x, y, async ({ problems }) => {
    if (problems.some((line) => /stays switched off|goes on|is empty/.test(line))) return false;
    try {
      if (step.again) {
        await doInner(driver, step.again, 'trying again', { privacy, signal });
        return true;
      }
      // Many pages say it in a dialog, which people close first.
      if ((await driver.openDialogs()).some((text) => !dialogs.has(text))) await runStep(driver, { action: 'key', key: 'Escape' }, { signal }).catch(() => {}); // some dialogs close by their button only
      const second = await waitForElement(driver, { ...step, action: 'tap' }, { timeout: Math.min(timeout, SAVED_TIME), signal, toTap: true });
      const at = await approach(driver, step, second.found);
      await driver.tap(at.x, at.y);
      return true;
    } catch (err) {
      if (signal?.aborted) throw err;
      gone = step.again ? err.message.split('\n')[0] : `${button} cannot be tapped again: ${err.message.split('\n')[0]}. Say how people try again, such as again: Try again, or again: [{ tap: OK }, { tap: ${step.text ?? 'Save'} }]`;
      return false;
    }
  });
  if (seen.isPlain) throw new Error(`${button} sends a form without a script, so the browser shows its own page when the answer is lost. There is nothing of yours to check`);
  if (!seen.first) throw new Error(seen.sent ? `${privacy.clean(seen.sent)} got no answer from the server` : `a tap on ${button} sent nothing with POST or PATCH, so there is nothing to check. ${whyNothing(found)}`);
  const { first, second } = seen;
  const sent = privacy.clean(first.short);
  if (seen.isRefused) throw new Error(`the server refused ${sent} at the first try already, with ${first.status}. Fill in the form rightly before this step`);

  const problems = seen.problems.map((line) => `after the answer got lost, ${line}`);
  const notes = [];
  if (gone) problems.push(gone);
  else if (!second && !problems.some((line) => /stays switched off|goes on|is empty/.test(line))) problems.push('a second try sends nothing');
  if (second) {
    const { twice, once } = judgeTwice(first, second);
    const isKnown = Boolean(second.key) && second.key === first.key;
    if (isRefusal(second)) {
      if (second.status >= 500) problems.push(`the server answers ${second.status} to the second try`);
      else notes.push(`the server refuses the second try with ${second.status}`);
    } else {
      if (twice) problems.push(`the server did it twice: ${privacy.clean(twice)}`);
      else if (once) notes.push('the server did it once');
      else if (isKnown) notes.push('both have the same Idempotency-Key');
      else if (before === undefined) notes.push('the answers do not tell whether the server did it twice, so name a text that has to stand there once, such as once: Green tea');
      const old = mostSaid(seen.said);
      if (old) {
        const isThere = async () => (await driver.fieldsNow()).texts.some((text) => words(text) === words(old));
        const until = Date.now() + OLD_MESSAGE_TIME;
        while ((await isThere()) && Date.now() < until) await sleep(250, signal);
        if (await isThere()) problems.push(`the page still says ${say(old)} although the second try worked`);
      }
    }
  }
  if (before !== undefined) {
    const more = (await timesThere()) - before;
    if (more > 1) problems.push(`${say(step.once)} is there ${more} times more than before, and not once`);
    else if (more < 1) problems.push(`${say(step.once)} is not there once more after that`);
    else notes.push(`${say(step.once)} is there once`);
  }
  const lines = [...new Set(problems)].filter((line) => !step.except?.some((part) => line.includes(part)));
  if (lines.length) {
    const hint = lines.some((line) => /did it twice|times more/.test(line)) ? '\nSend an Idempotency-Key that stays the same when people try again, and let the server answer the second one with what it did for the first' : '';
    throw new Error(`sending again after a lost answer goes wrong with ${button}, which sends ${sent}:\n${lines.join('\n')}${hint}`);
  }
  return { text: `${sent} ${seen.byItself ? 'went out again by itself' : 'could be sent again'} after its answer got lost${notes.length ? `. ${notes.map((note) => note[0].toUpperCase() + note.slice(1)).join('. ')}` : ''}` };
}

/** How long `assertSaves` waits for the page to show again what was saved, in milliseconds. */
const SAVED_TIME = 6_000;

/** Saves a form, opens the page again, and fails if something that was filled in is no longer there. */
async function checkSaves(driver, step, { privacy, signal }) {
  const timeout = step.timeout ?? driver.patience ?? DEFAULT_TIMEOUT;
  const { found } = await waitForElement(driver, step, { timeout, signal, toTap: true });
  const { x, y } = await approach(driver, step, found);
  const button = describe(step);
  const address = driver.page.url();
  const { fields } = await driver.fieldsNow([x, y]);
  const filled = fields.filter(({ value, isOff }) => value.trim() && !isOff);
  if (!fields.length) throw new Error(`no field belongs to ${button}. Name the button that saves a form`);
  if (!filled.length) throw new Error(`no field of the form that ${button} saves is filled in. Fill it in before this step`);
  const { sent, refused } = await driver.tapSaving(x, y, { timeout });
  if (refused.length) throw new Error(`the server did not save it: ${privacy.clean(refused.join(', '))}`);
  const landed = driver.page.url();
  const openAnew = async (place) => {
    // A reload could send the form once more.
    if (sent || driver.page.url() !== place) await driver.open(place);
    else await driver.reload();
    // Two addresses that differ only behind the # are one page to the browser.
    if (place.includes('#')) await driver.reload();
  };
  /** What of these fields the page shows, once it had time to load. */
  const look = async (some) => {
    for (const until = Date.now() + SAVED_TIME; ; await sleep(250, signal)) {
      const seen = judgeSaved(some, await driver.fieldsNow());
      if ((!seen.lost.length && !driver.loading()) || Date.now() > until) return seen;
    }
  };
  await openAnew(address);
  if (step.steps) await doInner(driver, step.steps, 'opened again', { privacy, signal });
  let seen = await look(filled);
  // The form for the next new thing is empty, or holds what it always begins with, which says nothing about the last one.
  const texts = filled.filter(({ kind }) => kind === 'text').length;
  const isEmptyIn = ({ lost, unknown }) => texts > 0 && lost.length > 0 && [...lost, ...unknown].filter(({ kind, now }) => kind === 'text' && !now?.trim()).length === texts;
  let isEmpty = isEmptyIn(seen);
  // It often leads to what it made.
  if (isEmpty && !step.steps && landed.split('#')[0] !== address.split('#')[0]) {
    await openAnew(landed);
    const there = await look(filled);
    if (!isEmptyIn(there)) [seen, isEmpty] = [there, false];
  }
  const { kept } = seen;
  const say = (text) => (privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(text.trim()))}"`);
  if (!seen.hasForm && !kept) throw new Error(`the page shows neither the form nor what was in it when it is opened again. Add the steps that lead back to it, such as steps: [{ tap: Edit }]`);
  if (isEmpty) throw new Error(`nothing that was filled in shows again after ${button}: the form is empty when the page is opened again. If it makes something new, add the steps that lead to where that shows, such as steps: [{ tap: My orders }]`);
  const unseen = seen.unknown.filter(({ value }) => value !== 'off');
  const lines = seen.lost
    .map(({ label, value, now, kind }) => `${say(label)} was ${kind === 'box' ? value : say(value)} and ${now === undefined ? 'is nowhere on the page now' : now === '' ? 'is empty now' : `is ${kind === 'box' ? now : say(now)} now`}`)
    .filter((line) => !step.except?.some((part) => line.includes(part)));
  if (lines.length) throw new Error(`not all that ${button} saves is there when the page is opened again:\n${lines.join('\n')}${sent ? '' : '\nThe tap sent nothing to a server'}`);
  return { text: `${kept} of ${kept + seen.lost.length + unseen.length} fields are there after the page was opened again${unseen.length ? `. Not seen: ${privacy.screenHidden ? unseen.length : privacy.clean(unseen.map(({ label }) => label).join(', '))}` : ''}${sent ? '' : '. The tap sent nothing to a server, so they can be kept in this browser only'}` };
}

/** How long a form may take to close after a tap on Cancel, and to open again, in milliseconds. */
const CLOSE_TIME = 3_000;

/** Gives up a change, and fails if it is there all the same. */
async function checkCancels(driver, step, { privacy, signal }) {
  const timeout = step.timeout ?? driver.patience ?? DEFAULT_TIMEOUT;
  const { found } = await waitForElement(driver, step, { timeout, signal, toTap: true });
  const { x, y } = await approach(driver, step, found);
  const button = describe(step);
  const say = (text) => (privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(text.trim()))}"`);
  const address = driver.page.url();
  const { fields: mine } = await driver.fieldsNow([x, y]);
  if (!mine.length) throw new Error(`no field belongs to ${button}. Name the button that closes a form without saving it`);
  const shown = (fields) => fields.filter(({ isHidden }) => !isHidden);
  /** The form, once it shows and its data is there. Resolves to nothing if it does not come. */
  const form = async (within) => {
    let last;
    for (const until = Date.now() + within; ; await sleep(250, signal)) {
      const fields = shown((await driver.fieldsNow()).fields);
      const isThere = mine.some((field) => fieldLike(field, fields));
      const now = JSON.stringify(fields);
      if (isThere && now === last && !driver.loading()) return fields;
      last = now;
      if (Date.now() > until) return isThere ? fields : undefined;
    }
  };
  /** Opens the address anew, and goes to the form with the steps if it does not show by itself. */
  const openAnew = async () => {
    await driver.open(address);
    if (address.includes('#')) await driver.reload();
    const fields = await form(step.steps ? CLOSE_TIME / 2 : CLOSE_TIME);
    if (fields || !step.steps) return fields;
    await doInner(driver, step.steps, 'opened again', { privacy, signal });
    return form(timeout);
  };

  const { fields: old, text: oldText } = await driver.beside(async () => ({ fields: await openAnew(), text: (await driver.fieldsNow()).text }));
  if (!old) throw new Error(`the form does not show when the page is opened anew, so nobody can tell what was changed. Add the steps that lead to it, such as steps: [{ tap: Edit }]`);
  const changed = mine.filter((field) => {
    const before = fieldLike(field, old);
    return !field.isOff && before && !isKept(field.value, before.value);
  }).map((field) => ({ ...field, before: fieldLike(field, old).value }));
  if (!changed.length) throw new Error(`no field of the form that ${button} closes holds something else than when it is opened anew. Change one before this step`);

  const words = (text) => text.replace(/\s+/g, ' ').trim().toLowerCase();
  const asked = new Set(await driver.openDialogs());
  await driver.sayingYes(() => driver.tap(x, y));
  if (step.confirm) await runStep(driver, normalizeStep({ tap: step.confirm }), { signal });
  const isStill = (field, fields) => {
    const now = fieldLike(field, shown(fields));
    return now && isKept(field.value, now.value);
  };
  let now;
  for (const until = Date.now() + CLOSE_TIME; ; ) {
    await sleep(300, signal);
    now = await driver.fieldsNow();
    if ((!changed.some((field) => isStill(field, now.fields)) && !driver.loading()) || Date.now() > until) break;
  }
  const question = !step.confirm && (await driver.openDialogs()).find((text) => !asked.has(text) && ASKS_UNSAVED.test(text));
  if (question) throw new Error(`the page asks ${say(question)} after ${button}. Name the button that gives up the change, such as confirm: Discard`);

  const stays = changed.filter((field) => isStill(field, now.fields));
  const lines = stays.map(({ label, value }) => `${say(label)} still holds ${say(value)} right after the tap, so the form neither closed nor went back`);
  if (!stays.length) {
    // A short text can stand anywhere, and so can one that was there before.
    for (const { label, value, kind } of changed) if (kind === 'text' && words(value).length > 3 && words(now.text).includes(words(value)) && !words(oldText).includes(words(value))) lines.push(`the page shows ${say(value)}, which was given up in ${say(label)}`);
    if (step.steps && driver.page.url() === address && !(await form(0))) {
      await doInner(driver, step.steps, 'opening the form again', { privacy, signal });
      const again = await form(timeout);
      if (again) for (const field of changed.filter((field) => isStill(field, again))) lines.push(`${say(field.label)} holds ${say(field.value)} again when the form is opened again. Begin with the saved values each time, and change a copy of them`);
    }
  }
  const anew = (await openAnew()) ?? [];
  const saved = changed.filter((field) => isStill(field, anew));
  if (saved.length) lines.splice(0, lines.length, ...saved.map(({ label, value, before }) => `${say(label)} holds ${say(value)} and not ${before.trim() ? say(before) : 'nothing'} after the page was opened anew, so the change was kept`));
  const problems = lines.filter((line) => !step.except?.some((part) => line.includes(part)));
  if (problems.length) throw new Error(`${button} does not give up the change:\n${problems.slice(0, MAX_MISFITS).join('\n')}`);
  return { text: `${count(changed.length, 'change is', 'changes are')} gone after ${button}` };
}

/** How long `assertUnsaved` gives the page to ask or to leave, in milliseconds. */
const LEAVE_TIME = 3_000;
/** How long the form has to be gone before it counts, in milliseconds. */
const GONE_REST = 800;
const ASKS_UNSAVED = /unsaved|not saved|discard|leave|lose|lost|ungespeichert|nicht gespeichert|verwerfen|verlassen|belum disimpan|buang|tinggalkan|hilang|non enregistr|quitter|abandonner|sin guardar|descartar|salir|não salv|sair/i;

/** What buttons that lead to the step before are called, with an arrow or without. */
const BACK_BUTTON = /^[\s←‹«<⟵]*(go )?(back|previous|prev)( step)?\s*$|^[\s←‹«<⟵]*(zurück|kembali|sebelumnya|retour|précédent|atrás|volver|anterior|voltar|indietro|vorige|terug|戻る|返回|上一步|이전|назад)\s*$/i;
/** What is typed into the next step to see whether it stays. */
const WIZARD_TEXT = 'Tea';

/** Goes on in a form of several steps, back and on again, and fails if an answer is lost on the way. */
async function checkWizard(driver, step, { privacy, signal }) {
  const timeout = step.timeout ?? driver.patience ?? DEFAULT_TIMEOUT;
  const button = describe(step);
  const say = (text) => (privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(text.trim()))}"`);
  const visible = (fields) => fields.filter(({ isHidden }) => !isHidden);
  const isAnswer = ({ kind, value, isOff }) => !isOff && (kind === 'box' ? value === 'on' : value.trim() !== '');
  const go = async (target) => {
    const { found } = await waitForElement(driver, target, { timeout, signal, toTap: true });
    const { x, y } = await approach(driver, target, found);
    await driver.tap(x, y);
  };
  /** The fields that show once they are as wanted and rest, or what is there when the time is over. */
  const settled = async (isDone, time) => {
    let last;
    for (const until = Date.now() + time; ; ) {
      await sleep(200, signal);
      const fields = visible((await driver.fieldsNow()).fields);
      const now = JSON.stringify(fields);
      if ((isDone(fields) && now === last && !driver.loading()) || Date.now() > until) return fields;
      last = now;
    }
  };
  await waitForElement(driver, step, { timeout, signal, toTap: true });
  const mine = visible((await driver.fieldsNow()).fields).filter(isAnswer);
  if (!mine.length) throw new Error(`no field of this step is filled in, so nothing can get lost. Fill in the form before this step, and leave the tap on ${button} to it`);
  const isFirst = (fields) => mine.some((field) => fieldLike(field, fields));
  const isNext = (fields) => !isFirst(fields);
  const lostIn = (fields, wanted = mine) => wanted.filter((field) => !isKept(field.value, fieldLike(field, fields)?.value ?? ''));
  const on = async () => {
    await go(step);
    return settled(isNext, timeout);
  };
  const names = (lost) => `${lost.slice(0, MAX_MISFITS).map(({ label }) => say(label)).join(', ')}${lost.length > MAX_MISFITS ? ` and ${lost.length - MAX_MISFITS} more` : ''} ${lost.length === 1 ? 'does' : 'do'} not hold what was filled in any more`;
  const lines = [];

  const address = driver.page.url();
  let second = await on();
  if (!isNext(second)) throw new Error(`${button} does not lead to the next step: ${say(mine.find((field) => fieldLike(field, second)).label)} still shows. Fill in all that this step needs before`);
  const back = step.back ?? (await driver.elements()).filter(({ text, disabled }) => !disabled && BACK_BUTTON.test(text ?? '')).map(({ text }) => ({ text, exact: true }))[0];
  if (back) {
    // Something typed here has to live through the way back as well.
    const own = second.find(({ kind, value, takes, isOff }) => kind === 'text' && takes === 'words' && !value && !isOff);
    let typed;
    if (own) {
      const { place } = await driver.fieldsNow(undefined, { show: { kind: own.kind, label: own.label, nth: own.nth } });
      if (place) {
        await driver.tap(...place);
        await driver.type(WIZARD_TEXT);
        const now = fieldLike(own, (await driver.fieldsNow()).fields);
        if (now?.value === WIZARD_TEXT) typed = now;
      }
    }
    const way = describe(back);
    await go(back);
    const first = await settled((fields) => isFirst(fields) && !lostIn(fields).length, Math.min(timeout, SAVED_TIME));
    if (!isFirst(first)) throw new Error(`${way} does not lead back to the step before: ${say(mine[0].label)} does not show. Name the button that does, such as back: Previous`);
    const lost = lostIn(first);
    if (lost.length) lines.push(`after ${way}, ${names(lost)}`);
    second = await on();
    // With an answer missing the page may not go on, which is the same mistake.
    if (!isNext(second)) {
      if (!lost.length) lines.push(`${button} does not lead on a second time, although everything is filled in`);
    } else if (typed) {
      second = await settled((fields) => !lostIn(fields, [typed]).length, CLOSE_TIME);
      if (lostIn(second, [typed]).length) lines.push(`what somebody writes into ${say(typed.label)} is gone when they go back once and on again`);
      else {
        const { place } = await driver.fieldsNow(undefined, { show: { kind: typed.kind, label: typed.label, nth: typed.nth } });
        if (place) {
          await driver.tap(...place);
          await driver.clear({ toType: true });
        }
      }
    }
  }
  if (isNext(second)) {
    let hasLeft = false;
    const asked = await driver.leaving(async () => { hasLeft = (await driver.back()) === false; });
    if (!asked.length) {
      const first = hasLeft ? [] : await settled((fields) => isFirst(fields) && !lostIn(fields).length, Math.min(timeout, SAVED_TIME));
      const lost = lostIn(first);
      if (!isFirst(first)) lines.push(`the Back of the browser or the phone leads out of the form and not to the step before${driver.page.url() === address && !hasLeft ? '' : ', so the answers are gone for whoever presses it'}. Give each step an entry of its own, with history.pushState or an address`);
      else if (lost.length) lines.push(`after the Back of the browser or the phone, ${names(lost)}`);
      else if (!isNext(await on())) lines.push(`${button} does not lead on after the Back of the browser or the phone`);
    }
  }
  const problems = lines.filter((line) => !step.except?.some((part) => line.includes(part)));
  if (problems.length) throw new Error(`the form does not keep its answers on the way back:\n${problems.join('\n')}`);
  return { text: `${count(mine.length, 'answer is', 'answers are')} still there after going back${back ? '' : ' with the browser'}` };
}

/** Leaves a form that is filled in, and fails if the page neither asks nor has the texts when the person comes back. */
async function checkUnsaved(driver, step, { privacy, signal }) {
  const say = (text) => (privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(text.trim()))}"`);
  const address = driver.page.url();
  const before = await driver.fieldsNow();
  const filled = before.fields.filter(({ kind, value, isOff, isHidden }) => kind === 'text' && value.trim() && !isOff && !isHidden);
  if (!filled.length) throw new Error('no field for text is filled in. Type something into the form before this step');
  const dialogs = new Set(await driver.openDialogs());
  const words = new Set(before.texts);
  /** The fields that are empty, hold something else or are gone. A text elsewhere on the page is no draft. */
  const lostIn = (all) => {
    const fields = all.filter(({ isHidden }) => !isHidden);
    return filled.filter((field) => !isKept(field.value, fieldLike(field, fields)?.value ?? ''));
  };
  const way = step.steps ? 'these steps' : 'a reload';
  const asked = await driver.leaving(() => (step.steps ? doInner(driver, step.steps, 'leaving', { privacy, signal }) : driver.tryReload()));
  const names = (lost) => lost.map(({ label }) => say(label)).join(', ');

  let question = asked.length ? asked.find(Boolean) ?? '' : undefined;
  let lost;
  let hasMoved;
  let goneAt;
  for (const until = Date.now() + LEAVE_TIME; ; await sleep(200, signal)) {
    const now = await driver.fieldsNow();
    lost = lostIn(now.fields);
    hasMoved = driver.page.url().split('#')[0] !== address.split('#')[0] || (address.includes('#') && driver.page.url() !== address);
    if (asked.length) break;
    if (!lost.length) question = (await driver.openDialogs()).find((text) => !dialogs.has(text)) ?? now.texts.find((text) => !words.has(text) && ASKS_UNSAVED.test(text));
    // A router can change the address first, and put it back when it asks.
    const isGone = lost.length > 0 || hasMoved;
    goneAt = isGone ? goneAt ?? Date.now() : undefined;
    if (question !== undefined || (isGone && Date.now() - goneAt >= GONE_REST) || Date.now() > until) break;
  }
  if (question !== undefined) {
    if (lost.length && !hasMoved) throw new Error(`the page asks ${question ? say(question) : 'whether to leave'}, but ${names(lost)} ${lost.length === 1 ? 'is' : 'are'} lost although the person stays`);
    return { text: `the page asks before it leaves${question ? `: ${say(question)}` : ''}` };
  }
  if (step.steps && !lost.length && !hasMoved) throw new Error('these steps do not leave the form: it is still there as it was, and no question shows');

  const isSamePage = !hasMoved;
  if (step.again) await doInner(driver, step.again, 'coming back', { privacy, signal });
  else if (hasMoved && step.steps.at(-1).action !== 'back' && (await driver.back()) !== false) await sleep(200, signal);
  else if (hasMoved) await driver.open(address);
  for (const until = Date.now() + SAVED_TIME; ; await sleep(250, signal)) {
    lost = lostIn((await driver.fieldsNow()).fields);
    if ((!lost.length && !driver.loading()) || Date.now() > until || (step.steps && isSamePage && !step.again)) break;
  }
  const lines = lost.map(({ label }) => `${say(label)} was filled in, and is ${step.again || hasMoved || !step.steps ? 'not there any more when the person comes back' : 'gone'}`).filter((line) => !step.except?.some((part) => line.includes(part)));
  if (lines.length) {
    const hint = step.steps && isSamePage && !step.again ? '. If the page keeps it for the next time, add the steps that lead to the form again, such as again: [{ tap: New note }]' : '';
    throw new Error(`${way} ${step.steps ? 'leave' : 'leaves'} the form without a question, and what was not saved is lost:\n${lines.join('\n')}\nAsk before the page leaves, with beforeunload for the browser and a question of your own for links inside the app, or keep a draft${hint}`);
  }
  return { text: `${count(filled.length, 'field is', 'fields are')} still filled in after ${step.steps ? 'the person left and came back' : 'a reload'}` };
}

/** Picks a good file in the field, and then wrong ones in tabs of their own, and fails if the page says nothing. */
async function checkUploads(driver, step, { privacy, signal }) {
  const timeout = step.timeout ?? driver.patience ?? DEFAULT_TIMEOUT;
  const say = (text) => (privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(text.trim()))}"`);
  const field = describe(step);
  const look = (work) => driver.seeUpload(work, { timeout: step.timeout, signal });
  let isAside = false;
  const pick = async (path) => {
    const { found } = await waitForElement(driver, step, { timeout, signal, toTap: true }).catch((err) => {
      if (isAside && !step.steps) err.message += '. The address of this page alone does not lead to it, so add the steps that do, such as steps: [{ tap: Edit }]';
      throw err;
    });
    const { x, y } = await approach(driver, step, found);
    await driver.upload(x, y, path);
  };
  const press = (button, name) => doInner(driver, [button], name, { privacy, signal });
  const address = driver.page.url();
  const inNewTab = (work) => driver.beside(async () => {
    isAside = true;
    await driver.open(address);
    if (step.steps) await doInner(driver, step.steps, 'in another tab', { privacy, signal });
    return work();
  });

  const first = { ...(await look(() => pick(step.file))), path: step.file };
  const { accept, isAccepted } = driver.picker ?? {};
  const refusal = refusalIn(first);
  if (refusal) throw new Error(`the page seems to refuse the good file ${basename(step.file)}: ${say(refusal)}. Name one that it should take`);
  const lines = [];
  const done = [];
  if (isShown(first)) done.push(`${basename(step.file)} shows`);
  else lines.push(`nothing on the page changes when ${basename(step.file)} is picked, so nobody knows whether it worked. Show its name or a small picture`);

  const looksOnlyLater = !isTaken(first) && !step.send;
  if (looksOnlyLater) done.push('the page looks at the file only when it is sent, so add send: with the name of that button to try wrong files');
  else {
    const { files, clean } = await wrongFiles(step.file, { accept, isAccepted, max: step.max });
    try {
      const trial = (path) => inNewTab(async () => ({
        ...(await look(async () => {
          await pick(path);
          if (step.send) await press(step.send, 'sending the form');
        })),
        path,
      }));
      const good = step.send ? await trial(step.file) : first;
      if (step.send && good.invalid) throw new Error(`the form is not sent with ${basename(step.file)} either, because ${count(good.invalid, 'field is', 'fields are')} not filled in rightly. Fill them in with steps: [{ type: { into: Name, text: Ada } }]`);
      const no = step.send && refusalIn(good);
      if (no) throw new Error(`the page seems to refuse the good file ${basename(step.file)}: ${say(no)}. Name one that it should take`);
      for (const { what, short, path } of files) {
        const wrong = judgeWrong(good, await trial(path));
        if (wrong) lines.push(`${what}: ${wrong}`);
        else done.push(`${short} is refused`);
      }
    } finally {
      await clean();
    }
  }

  if (step.remove) {
    const problem = await inNewTab(async () => {
      await look(() => pick(step.file));
      await press(step.remove, 'taking the file away');
      await sleep(REMOVED_TIME, signal);
      const button = describe(step.remove);
      if (await driver.holdsFile()) return `after ${button} the field still holds the file, so picking the same one again does nothing, and a form would still send it. Empty the field too: input.value = ''`;
      const again = await look(() => pick(step.file));
      return isShown(again) ? undefined : `picking the same file again after ${button} does nothing`;
    });
    if (problem) lines.push(problem);
    else done.push('the same file can be picked again');
  }
  const left = lines.filter((line) => !step.except?.some((part) => line.includes(part)));
  if (left.length) throw new Error(`the page does not cope with what people pick for ${field}:\n${left.join('\n')}`);
  return { text: done.join(', ') };
}

/** Reads the QR codes on the screen, and fails if none holds the text, or if the one that does is hard to scan. */
async function checkQr(driver, step, { privacy, signal }) {
  const say = (text) => (privacy.screenHidden ? `a text, which is ${SCREEN_HIDDEN}` : `"${cutText(privacy.clean(text))}"`);
  const until = Date.now() + (step.timeout ?? driver.patience ?? DEFAULT_TIMEOUT);
  let picture;
  let codes;
  let code;
  for (;;) {
    picture = readPicture(await driver.screenshot(), 'the screenshot');
    codes = findCodes(picture);
    // The key of an authenticator app is as good as a password.
    for (const { text } of codes) if (/^otpauth:/i.test(text ?? '')) privacy.add(text);
    code = codes.find(({ text }) => text !== undefined && (step.text === undefined || text.includes(step.text)));
    if (code || Date.now() > until) break;
    await sleep(300, signal);
  }
  const scale = picture.width / (await driver.screenSize()).width;
  const at = ({ x, y }) => `${Math.round(x / scale)},${Math.round(y / scale)}`;
  const read = codes.filter(({ text }) => text !== undefined);
  if (!code) {
    if (read.length) throw new Error(`the QR code at ${at(read[0])} holds ${say(read[0].text)}${read.length > 1 ? `, and ${count(read.length - 1, 'other')} something else too` : ''}, and not ${say(step.text)}`);
    if (codes.length) throw new Error(`the QR code at ${at(codes[0])} cannot be read. Something lies over too much of it, or it is drawn too fine or damaged`);
    throw new Error('no QR code shows on the screen. If it is further down, go there with scrollTo first. One that is dark on a dark page or without its three large corners is none for a phone either');
  }
  const lines = hardToScan(code, scale);
  if (lines.length) throw new Error(`the QR code at ${at(code)} holds ${say(code.text)}, but it is hard to scan with a phone:\n${lines.join('\n')}`);
  if (step.as) memoryOf(driver).set(step.as, code.text);
  return { text: `the QR code holds ${say(code.text)}${step.as ? `; remembered as ${step.as}` : ''}` };
}

/** How long a server may take to show a photo that it got, in milliseconds. */
const PHOTO_TIME = 15_000;

/**
 * Uploads a photo, and looks at the pictures that others get then. `make` gives its bytes, `judge` tells whether a picture is wrong, or nothing if it is another one.
 * Resolves to the addresses of the pictures that are `wrong`, and to all that were `shown`.
 */
async function uploadPhoto(driver, step, { make, judge, privacy, signal }) {
  const find = () => waitForElement(driver, step, { timeout: step.timeout ?? driver.patience ?? DEFAULT_TIMEOUT, signal, toTap: true });
  // The page before can still be on its way out, and its pictures do not count.
  await find();
  const photo = await make();
  const dir = await mkdtemp(join(tmpdir(), 'osp-photo-'));
  const path = join(dir, step.file ? basename(step.file) : 'photo.jpg');
  try {
    await writeFile(path, photo);
    const { shown, wrong, hasSent } = await driver.seePhotos(async () => {
      const { found } = await find();
      const { x, y } = await approach(driver, step, found);
      await driver.upload(x, y, path);
      if (step.steps) await doInner(driver, step.steps, 'sending the photo', { privacy, signal });
    }, { judge, page: step.page, timeout: step.timeout ?? PHOTO_TIME, signal });
    if (shown.length) return { wrong: wrong.slice(0, 3).map((address) => privacy.clean(address)), first: `${privacy.clean(shown[0])}${shown.length > 1 ? ` and ${shown.length - 1} more` : ''}` };
    if (!hasSent) throw new Error('the page sends nothing after the photo is picked. If a button sends it, add it, such as steps: [{ tap: Save }]');
    throw new Error(`the photo was sent, but ${step.page ? privacy.clean(step.page) : 'the page'} shows no new picture from a server, so it cannot be told what others get. Name the page that shows it${step.page ? '' : ', such as page: /profile'}`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Uploads a photo that holds the place where it was taken, and fails if the picture that others get still holds it. */
async function checkHidesPlace(driver, step, { privacy, signal }) {
  let made;
  const make = async () => {
    made = withPlace(step.file ? await readFile(step.file) : await driver.takePhoto());
    if (!made) throw new Error(`${basename(step.file)} is no JPEG. Name one, or leave file out and the step makes a photo`);
    return made.photo;
  };
  const { wrong, first } = await uploadPhoto(driver, step, { make, judge: (bytes) => holdsPlace(bytes, made.seconds), privacy, signal });
  if (!wrong.length) return { text: `the photo does not tell any more where it was taken: ${first}` };
  throw new Error(`the photo still tells where it was taken. Phones write the place into it, and everybody who gets ${wrong.length === 1 ? 'this picture' : 'these pictures'} can read it, here ${photoPlace(made.seconds)}:\n${wrong.join('\n')}\nTake such data out when the photo comes in, by making the picture anew. Turn it the way its Orientation says first`);
}

/** Uploads a photo that a phone took upright, and fails if it lies on its side then. */
async function checkUpright(driver, step, { privacy, signal }) {
  const make = async () => withPlace(await driver.takePhoto({ isLying: true }), { up: 6 }).photo;
  const judge = async (bytes) => {
    const quarters = await driver.quartersOf(bytes);
    return quarters === undefined ? undefined : quarters > 0;
  };
  const { wrong, first } = await uploadPhoto(driver, step, { make, judge, privacy, signal });
  if (!wrong.length) return { text: `the photo stands upright: ${first}` };
  throw new Error(`the photo lies on its side after the upload:\n${wrong.join('\n')}\nPhones store an upright photo lying, with a note (Orientation) on how to turn it. The server made the picture anew and lost that note. Turn the picture first, such as with sharp(photo).rotate() or ImageOps.exif_transpose(image)`);
}

/** How long a page may take to show that a dragged file is over it, in milliseconds. */
const DRAG_TIME = 400;

/** Drags a file over the page and drops it on an area, and fails if the page does not take it or leaves it to the browser beside the area. */
async function checkDrops(driver, step, { privacy, signal }) {
  const { found } = await waitForElement(driver, step, { timeout: step.timeout ?? driver.patience, signal, toTap: true });
  const { x, y } = await approach(driver, step, found);
  const area = describe(step);
  const name = basename(step.file);
  const drag = await driver.dragFile(x, y, step.file, { settles: DRAG_TIME });
  const lines = [];
  try {
    if (!drag.takes) throw new Error(`${area} takes no dropped files. A page takes them where its dragover and drop events are prevented`);
    if (!drag.shows) lines.push(`nothing shows that ${area} takes the file while it is over it. Change its color or its edge meanwhile`);
    else if (drag.looksHeld) lines.push(`the page goes on looking as if a file were over it once the file is gone. Take that back on dragleave, also where it leaves an element inside`);
    if (drag.leave.length) lines.push(`a file that falls beside ${area}, such as at ${drag.leave[0].x},${drag.leave[0].y}, is not taken: the browser opens it, in a new tab or even in place of the page. Prevent dragover and drop on the whole window too`);
    if (!drag.hasPicker && !(await driver.opensPicker(x, y))) lines.push('files can only be dragged here, which not everybody can do. Add a button that opens a picker, an <input type="file">');
    const seen = await driver.seeUpload(() => drag.drop(), { timeout: step.timeout, signal });
    const refusal = refusalIn(seen);
    if (refusal) throw new Error(`the page seems to refuse ${name}: ${privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(refusal.trim()))}"`}. Name a file that it should take`);
    if (!isShown(seen)) lines.push(`nothing on the page changes when ${name} is dropped, so nobody knows whether it worked. Show its name or a small picture`);
  } finally {
    await drag.end();
  }
  const left = lines.filter((line) => !step.except?.some((part) => line.includes(part)));
  if (left.length) throw new Error(`the page does not cope with files that people drag onto it:\n${left.join('\n')}`);
  return { text: `${area} takes ${name}, and the browser opens none that falls beside it` };
}

/** How long `assertUploads` gives the page to take a file away, in milliseconds. */
const REMOVED_TIME = 500;

/** How long a new session takes at least for `assertRenews`, in milliseconds, so that all requests of a page come before it. */
const RENEWAL_TIME = 500;

/** Opens the page again with a key that is over, and fails if it does not get a new one once and go on. */
async function checkRenews(driver, { except, timeout = DEFAULT_TIMEOUT }, { privacy }) {
  const seen = await driver.whileOutdated({ timeout, wait: RENEWAL_TIME });
  if (!seen.refused.length) throw new Error(seen.renewals.length ? `the page asks for a new session each time it opens, with ${privacy.clean(seen.renewals[0])}, so it never uses an old key` : 'the page asks its server for nothing with a session when it opens, so there is no key that could be over. Sign in before this step, and open a page that loads data');
  const say = (text) => (/^[A-Z]+ https?:|^https?:/.test(text) ? privacy.clean(text) : privacy.screenHidden ? 'a text' : `"${cutText(privacy.clean(text))}"`);
  const problems = judgeRenewal(seen, { say, isSame: (line) => line.replace(/\d+/g, '0') }).filter((line) => !except?.some((part) => line.includes(part)));
  if (problems.length) throw new Error(`when the key of the session is over, people notice it:\n${problems.join('\n')}`);
  return { text: `the page got a new session with ${privacy.clean(seen.renewals[0])} and shows the same` };
}

/** How long `assertExpires` waits for a word of the page after the server refused, in milliseconds. */
const REFUSED_TIME = 5_000;
const SAYS_SAVED = /\b(saved|success(ful|fully)?|gespeichert|tersimpan|berhasil|enregistrée?s?|guardad[oa]s?|salv[oa]s?)\b/i;
const SAYS_NOT = /\b(not|no|nicht|tidak|gagal|pas|failed|error|unable|again|log|sign|session)\b|n't/i;
const SAYS_SESSION = /\b(sign(ed)? ?(in|out)|log(ged)? ?(in|out)|session|expired|unauthori[sz]ed|forbidden|anmelden|abgemeldet|sitzung|abgelaufen|masuk|sesi|kedaluwarsa|connecter|connexion|expirée?|sesión|iniciar)\b/i;
const SIGN_IN_PAGE = /\b(log-?in|sign-?in|sso|oauth2?|authorize|auth|session\/new|masuk|anmelden|connexion)\b/i;

/** Ends the session while a form is filled in, saves, and fails if the page says nothing or what was filled in is lost. */
async function checkExpires(driver, step, { privacy, signal }) {
  const timeout = step.timeout ?? driver.patience ?? DEFAULT_TIMEOUT;
  if (step.text || step.id) for (const until = Date.now() + timeout; !(await driver.reveal(step)) && Date.now() < until; ) await sleep(200, signal);
  const { found } = await waitForElement(driver, step, { timeout, signal, toTap: true });
  const { x, y } = await approach(driver, step, found);
  const button = describe(step);
  const say = (text) => (privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(text.trim()))}"`);
  const address = driver.page.url();
  const { fields } = await driver.fieldsNow([x, y]);
  const filled = fields.filter(({ kind, value, isOff }) => kind === 'text' && value.trim() && !isOff);
  if (!filled.length) throw new Error(`no field for text of the form that ${button} saves is filled in. Fill it in before this step`);
  const before = new Set((await driver.fieldsNow()).texts);
  const hadPassword = await driver.asksToSignIn();

  let isRenewed = false;
  const { sent, refused, said, isSignIn } = await driver.withoutSession(async () => {
    const answers = await driver.tapSaving(x, y, { timeout });
    const said = new Set();
    for (const until = Date.now() + REFUSED_TIME; ; await sleep(200, signal)) {
      const { texts } = await driver.fieldsNow();
      // "Saving..." says nothing about the end.
      for (const text of texts) if (!before.has(text) && /\p{L}{2}|\p{Lo}/u.test(text) && !/(\.\.\.|…)$/.test(text)) said.add(text);
      const now = driver.page.url();
      const isSignIn = (!hadPassword && (await driver.asksToSignIn())) || (now.split('#')[0] !== address.split('#')[0] && SIGN_IN_PAGE.test(now));
      if (((said.size || isSignIn) && !driver.loading()) || Date.now() > until) {
        isRenewed = Boolean(step.steps);
        return { ...answers, said: [...said], isSignIn };
      }
    }
  }, { bringBack: () => !isRenewed });
  if (!sent) throw new Error(`a tap on ${button} sent nothing that changes something, so the end of the session did not show. ${whyNothing(found)}`);
  const words = said.find((text) => SAYS_SESSION.test(text)) ?? said[0];
  if (!refused.length && !isSignIn && !said.some((text) => SAYS_SESSION.test(text))) throw new Error(`the server took what ${button} sent without a session, so there was none to end. Sign in before this step. If somebody is signed in, the server does not check it: see assertPrivate`);

  const wrong = said.find((text) => SAYS_SAVED.test(text) && !SAYS_NOT.test(text));
  const answer = refused.length ? `the server refused it (${privacy.clean(refused.join(', '))})` : 'the server wants a sign-in';
  const lines = [];
  if (wrong && !isSignIn) lines.push(`the page says ${say(wrong)}, although ${answer}`);
  else if (!said.length && !isSignIn) lines.push(`${answer}, and the page does not say a word about it, so people think that it is saved`);
  const look = async () => {
    for (const until = Date.now() + (step.steps ? SAVED_TIME : 0); ; await sleep(250, signal)) {
      const seen = judgeSaved(filled, await driver.fieldsNow());
      if ((!seen.lost.length && !seen.unknown.length && !driver.loading()) || Date.now() > until) return [...seen.lost, ...seen.unknown];
    }
  };
  let lost = await look();
  if (step.steps) {
    await doInner(driver, step.steps, 'signing in again', { privacy, signal });
    lost = await look();
  } else if (lost.length && isSignIn) throw new Error(`the page leads to the sign-in, and the form is gone. Add the steps that sign in again, to see whether what was filled in comes back, such as steps: [{ type: { into: Password, secret: test_password } }, { tap: Sign in }]`);
  lines.push(...lost.map(({ label, now }) => `${say(label)} was filled in, and is ${now === undefined ? 'nowhere on the page' : now.trim() ? 'something else' : 'empty'} ${step.steps ? 'after the new sign-in' : 'now'}`));
  const problems = lines.filter((line) => !step.except?.some((part) => line.includes(part)));
  if (problems.length) {
    const advice = lost.length ? '\nAsk for the password in a dialog above the form, or keep what was typed, such as in sessionStorage, and put it back after the sign-in' : '\nSay that the session is over, and offer the sign-in';
    throw new Error(`the page does not cope when the session ends before ${button}:\n${problems.join('\n')}${advice}`);
  }
  return { text: `${isSignIn ? 'the page asks for a new sign-in' : `the page says ${say(words)}`}, and ${count(filled.length, 'field is', 'fields are')} still filled in${step.steps ? ' afterwards' : ''}` };
}

/** How long a page has to stay the same after a sign-in to count as the one that people land on, in milliseconds. */
const LANDED_TIME = 1_500;

/** Opens the page as somebody who is not signed in, signs in, and fails if that leads elsewhere, or to a foreign site that stands in the address. */
async function checkSignsIn(driver, step, { privacy, signal }) {
  const timeout = step.timeout ?? driver.patience ?? DEFAULT_TIMEOUT;
  const asked = driver.page.url();
  const say = (address) => privacy.clean(address);
  const named = (address) => SIGN_IN_PAGE.test(new URL(address).pathname + new URL(address).hash.split('?')[0]);
  if (!/^https?:/.test(asked)) throw new Error('assertSignsIn needs a page with an address. Put it on a page that only people who are signed in see');
  if (await driver.asksToSignIn()) throw new Error(`${say(asked)} asks for a password already. Sign in first, and put assertSignsIn on another page that only people who are signed in see`);
  /** Whether the page asks for a sign-in. Some ask for the name first and for the password later. */
  const asks = async () => (await driver.asksToSignIn()) || (!named(asked) && named(driver.page.url()));
  const landing = async ({ isOver = () => false, within = timeout } = {}) => {
    let last;
    let since = Date.now();
    for (const until = Date.now() + Math.max(within, LANDED_TIME * 2); ; await sleep(200, signal)) {
      const address = driver.page.url();
      const isSignIn = await asks();
      if (address !== last || isSignIn || driver.loading()) since = Date.now();
      last = address;
      if (isOver() || Date.now() - since >= LANDED_TIME || (Date.now() > until && !driver.loading()) || Date.now() > until + timeout) return { address, isSignIn };
    }
  };
  const signIn = () => doInner(driver, step.steps, 'signing in', { privacy, signal });
  const openAsStranger = async (address) => {
    await driver.forget('all');
    await driver.open('about:blank'); // an address that differs in its # only would not load anew
    await driver.open(address);
    for (const until = Date.now() + timeout; !(await asks()); await sleep(200, signal)) if (Date.now() > until) return false;
    return true;
  };

  if (!(await openAsStranger(asked))) throw new Error(`${say(asked)} asks nobody to sign in. Put assertSignsIn on a page that only people who are signed in see`);
  const door = driver.page.url();
  await signIn();
  const { address: landed, isSignIn } = await landing();
  if (isSignIn) throw new Error(`the page still asks for a sign-in after these steps, at ${say(landed)}`);
  const problems = [];
  if (!isAsked(asked, landed)) {
    // The address can lead on by itself, such as from /orders to /orders/open.
    await driver.open(asked);
    const { address } = await landing();
    if (!isAsked(address, landed)) problems.push(`people who ask for ${say(asked)} land on ${say(landed)} after the sign-in. Keep the address that they asked for, such as in ?next=, and lead them there`);
  }

  const ways = waysBack(door, asked);
  let untried = 0;
  for (const way of ways) {
    for (const foreign of foreignWays(asked)) {
      const trap = way.with(foreign);
      const left = await driver.leadsTo(FOREIGN_HOST, async (isThere) => {
        if (!(await openAsStranger(trap)) || isThere()) return;
        // What the steps wait for does not show when they lead somewhere else.
        await signIn().catch((err) => {
          if (err instanceof CancelledError) throw err;
        });
        if (isThere() || !(await landing({ isOver: isThere, within: 0 })).isSignIn || isThere()) return;
        // Some stay on the sign-in page when they do not know the way, although somebody is signed in then.
        await driver.open(asked);
        if ((await landing({ within: 0 })).isSignIn) untried++;
      });
      if (!left) continue;
      problems.push(`the sign-in page sends people to a foreign site that stands in its address as "${way.name}", so a link to your own sign-in can lead them to a copy that asks for the password again: ${say(trap)}. Take only addresses of your own site there, and compare the origin of new URL(value, location.origin)`);
      break;
    }
  }
  if (ways.length) {
    await driver.open(asked);
    if (await asks()) await signIn();
  }
  if (problems.length) throw new Error(problems.join('\n'));
  const more = !ways.length ? '' : untried ? `. ${untried} of ${ways.length * 4} foreign addresses could not be tried, because the sign-in did not work with them` : ', and the sign-in page leads to no foreign site';
  return { text: `people land on ${say(landed)} after the sign-in${more}` };
}

/** How many buttons `assertLetsGo` touches when none is named. */
const MOST_TOUCHED = 15;

/** Puts a finger on buttons, slides it off and lifts it, and fails if they acted. */
async function checkLetsGo(driver, step, { privacy, signal }) {
  const { action: _, steps = [], except, timeout, ...target } = step;
  const passes = (line) => except?.some((part) => line.includes(part));
  const isFinger = driver.profile.hasTouch;
  const address = driver.page.url();
  const reach = () => doInner(driver, steps, 'on the way to the buttons', { privacy, signal });
  const openAnew = async () => {
    await driver.open('about:blank'); // an address that differs in its # only would not load anew
    await driver.open(address);
    await reach();
    await driver.linesAtRest();
  };
  const find = async (name) => {
    if (!isNamed(target)) return (await driver.pressables()).find((one) => one.name === name);
    const { found } = await waitForElement(driver, { ...target, action: 'tap' }, { timeout: timeout ?? driver.patience ?? DEFAULT_TIMEOUT, signal, toTap: true });
    const { x, y } = await approach(driver, { ...target, action: 'tap' }, found);
    return { name, x, y, height: found.height };
  };
  await reach();
  let names = [describe(target)];
  let left = 0;
  if (!isNamed(target)) {
    // With a mouse, menus and tabs of many systems open at once, and a tap beside them takes that back.
    const all = (await driver.pressables()).filter(({ name, opens }) => !passes(name) && (isFinger || !opens));
    if (!all.length) throw new Error('no button or link in the window that could be touched by mistake. Scroll to one first, or name it, as in assertLetsGo: Delete');
    names = all.slice(0, MOST_TOUCHED).map(({ name }) => name);
    left = all.length - names.length;
  }
  const look = async (at, options) => signsOfTouch(await driver.slipOff(at, options));
  const acting = [];
  // What a clock or a header that hides changes by itself.
  let alone;
  let touched = 0;
  for (const name of names) {
    if (signal?.aborted) throw new CancelledError('cancelled');
    const at = await find(name);
    if (!at) continue;
    alone ??= await look(at, { isAlone: true });
    touched++;
    let signs = onlyByTouch(...Array(2).fill(await look(at)), alone);
    if (!signs.length) continue;
    // Once can be chance, so it has to come again on the page as it was, and not without the touch.
    await openAnew();
    const again = await find(name).catch((err) => (isNamed(target) && !steps.length ? undefined : Promise.reject(err)));
    if (again) {
      const without = await look(again, { isAlone: true });
      await openAnew();
      const place = await find(name);
      if (place) signs = onlyByTouch(signs, await look(place), without);
      await openAnew();
    }
    if (signs.length) acting.push({ name, signs });
  }
  const say = (text) => (privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(text))}"`);
  const tell = ({ kind, text }) =>
    ({
      leads: () => `it leads to ${privacy.clean(text)}`,
      tab: () => 'it opens a tab',
      sends: () => `it sends ${privacy.clean(text)}`,
      state: () => 'it changes its state',
      shows: () => `${say(text)} shows`,
      gone: () => `${say(text)} is gone`,
    })[kind]();
  const lines = acting
    .map(({ name, signs }) => {
      const told = signs.map(tell).filter((line) => !passes(line));
      const more = told.length - MAX_SHOWN_SIGNS;
      return told.length && `${isNamed(target) ? name : say(name)}: ${told.slice(0, MAX_SHOWN_SIGNS).join(', ')}${more > 0 ? ` and ${more} more` : ''}`;
    })
    .filter(Boolean);
  const how = isFinger ? 'a finger that comes down on it and slides away, as people do to scroll' : 'a mouse button that goes down on it and up somewhere else, as people do who notice a mistake';
  if (lines.length) {
    throw new Error(`${lines.length > 1 ? `${lines.length} buttons act` : 'a button acts'} on ${how}:\n${lines.slice(0, MAX_SHOWN_LINES).join('\n')}${lines.length > MAX_SHOWN_LINES ? `\n... and ${lines.length - MAX_SHOWN_LINES} more` : ''}\nLet it act on click, and not on pointerdown, touchstart, mousedown or touchend. A click comes only where the ${isFinger ? 'finger' : 'mouse'} also leaves on the button`);
  }
  return { text: `${isNamed(target) ? `${names[0]} does nothing` : touched === 1 ? '1 button does nothing' : `${touched} buttons do nothing`} when ${isFinger ? 'a finger' : 'the mouse'} slides off${left ? `, the first of ${touched + left}` : ''}` };
}

/** How much of what one button did a message names. */
const MAX_SHOWN_SIGNS = 3;

/** How often a form gets each kind of name. Fewer say nothing about the time, and more lock people out. */
const NAME_TRIES = 3;

/** Sends a form with the name of an account and with names that nobody has, and fails if something tells them apart. */
async function checkHidesAccounts(driver, { account: known, into, first = [], steps, except, timeout = DEFAULT_TIMEOUT }, { privacy, signal }) {
  const address = driver.page.url();
  if (!/^https?:/.test(address)) throw new Error('assertHidesAccounts needs a page with an address, such as the one with the sign-in');
  const passes = (line) => except?.some((part) => line.includes(part));
  const rest = { timeout: Math.min(timeout, SAVED_TIME) };
  const openAnew = async () => {
    await driver.forget('all');
    await driver.open('about:blank'); // an address that differs in its # only would not load anew
    await driver.open(address);
  };
  const tries = { known: [], strange: [] };
  const times = { known: new Map(), strange: new Map() };
  const ask = async (kind) => {
    const name = kind === 'known' ? known : strangerLike(known);
    const names = [name, known];
    await openAnew();
    await doInner(driver, first, 'opening the form', { privacy, signal });
    await runStep(driver, normalizeStep({ type: { into, text: name } }), { privacy, signal });
    const before = new Set((await driver.atRest(rest)).lines);
    let now;
    const answers = await driver.withAnswers(async () => {
      await doInner(driver, steps, 'sending the form', { privacy, signal });
      now = (await driver.atRest(rest)).lines;
    });
    if (answers.some(({ status }) => status === 429)) return false;
    tries[kind].push(signsOf({ names, lines: now.filter((line) => !before.has(line)), address: driver.page.url(), answers }));
    for (const { method, url, took } of answers) {
      const key = `${method} ${withoutName(new URL(url).pathname, names)}`;
      if (took >= 0) times[kind].set(key, [...(times[kind].get(key) ?? []), took]);
    }
    return true;
  };
  // By turns, so that a server that gets slower or faster meanwhile does so for both.
  const askAll = async () => {
    for (let i = 0; i < NAME_TRIES; i++) {
      for (const kind of i % 2 ? ['known', 'strange'] : ['strange', 'known']) if (!(await ask(kind))) return false;
    }
    return true;
  };
  const slowest = () => {
    for (const [key, took] of times.known) {
      const telling = tellingTimes(took, times.strange.get(key) ?? []);
      if (telling) return { key, ...telling };
    }
    return undefined;
  };
  const isDone = await askAll();
  const compare = () => [onlyIn(tries.known, tries.strange), onlyIn(tries.strange, tries.known)];
  let telling = compare();
  let time;
  if (isDone && !telling.flat().length && slowest() && (await askAll())) {
    // Once can be chance.
    time = slowest();
    telling = compare();
  }
  await openAnew();
  if (!tries.known.length || !tries.strange.length) throw new Error('the server answers 429 to the first tries already, so nothing could be compared. Wait, or let your test system take more tries');
  const say = (text) => (privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(text))}"`);
  const who = ['an account', 'nobody'];
  const lines = (kind, tell) => telling.flatMap((signs, i) => signs.filter((sign) => sign.kind === kind).map((sign) => `${tell(sign)} only where the name belongs to ${who[i]}`)).filter((line) => !passes(line));
  const onPage = [...lines('line', ({ text }) => `${say(text)} shows`), ...lines('place', ({ text }) => `the page leads to ${privacy.clean(text)}`)];
  const fromServer = [
    ...lines('status', ({ short, text }) => `${short} answers ${privacy.clean(text)}`),
    ...lines('asked', ({ text }) => `the page asks for ${privacy.clean(text)}`),
    ...lines('value', ({ short, text }) => `${short} holds ${privacy.screenHidden ? 'something' : cutText(privacy.clean(text))}`),
  ];
  const problems = [
    ...[onPage, fromServer].flatMap((some) => [...some.slice(0, MAX_SHOWN_LINES), ...(some.length > MAX_SHOWN_LINES ? [`... and ${some.length - MAX_SHOWN_LINES} more`] : [])]),
    ...(time ? [`${time.key} takes ${time.known} ms where the name belongs to an account, and ${time.strange} ms where it belongs to nobody`].filter((line) => !passes(line)) : []),
  ];
  if (problems.length) {
    throw new Error(`the form tells strangers who has an account:\n${problems.join('\n')}\nSay the same to both, such as "This mail address or password is wrong" or "If there is an account, a mail is on its way", with the same status, and do the same work for both, such as checking the password against a made-up one`);
  }
  const count = tries.known.length + tries.strange.length;
  return { text: `an account and nobody get the same answer, in ${count} tries${isDone ? '' : ', after which the server took no more'}` };
}

/** Saves a form after somebody else changed another field of the same thing, and fails if that change is gone. */
async function checkOverwrites(driver, step, { privacy, signal }) {
  const timeout = step.timeout ?? driver.patience ?? DEFAULT_TIMEOUT;
  const button = describe(step);
  const say = (text) => (privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(text.trim()))}"`);
  const findButton = async () => {
    // A page that was opened anew begins at its top.
    if (step.text || step.id) for (const until = Date.now() + timeout; !(await driver.reveal(step)) && Date.now() < until; ) await sleep(200, signal);
    const { found } = await waitForElement(driver, step, { timeout, signal, toTap: true });
    return approach(driver, step, found);
  };
  const { x, y } = await findButton();
  const address = driver.page.url();
  const { fields: mine } = await driver.fieldsNow([x, y]);
  if (!mine.length) throw new Error(`no field belongs to ${button}. Name the button that saves a form`);

  /** Does something with the form in a second tab, as another person has it. */
  const asOther = (work) => driver.beside(async () => {
    await driver.open(address);
    if (step.steps) await doInner(driver, step.steps, 'in the second tab', { privacy, signal });
    return work();
  });
  /** The fields once the page no longer changes them, or as soon as `isDone` finds what it looks for. */
  const settled = async (isDone = () => false) => {
    let last;
    const started = Date.now();
    for (;; await sleep(400, signal)) {
      const { fields } = await driver.fieldsNow();
      const now = JSON.stringify(fields);
      const waited = Date.now() - started;
      // An empty form can be one that still waits for its data.
      const isFull = fields.some(({ kind, value }) => kind === 'text' && value.trim()) || (fields.length > 0 && waited > SAVED_TIME / 2);
      if (isDone(fields) || (isFull && now === last && !driver.loading()) || waited > SAVED_TIME) return fields;
      last = now;
    }
  };

  const [name, value] = Object.entries(step.with ?? {})[0] ?? [];
  const other = await asOther(async () => {
    const theirs = await settled();
    if (!mine.some((field) => fieldLike(field, theirs))) throw new Error(`a second tab at the same address does not show the form that ${button} saves. Add the steps that lead to it, such as steps: [{ tap: Edit }]`);
    const picked = pickOther(theirs, mine, name && { name, value: String(value) });
    if (!picked) throw new Error(name ? `no field for text is called ${say(name)}. These are there: ${theirs.filter(({ kind, isOff }) => kind === 'text' && !isOff).map(({ label }) => say(label)).join(', ') || 'none'}` : 'the form has no second field for text that this flow left as it was. Name one, and what the other person writes there: with: { Notes: Call back }');
    const { field, text } = picked;
    const { place } = await driver.fieldsNow(undefined, { show: { kind: field.kind, label: field.label, nth: field.nth } });
    if (!place) throw new Error(`the field ${say(field.label)} went away in the second tab`);
    await driver.tap(...place);
    await driver.clear({ toType: true, text });
    await driver.type(text);
    const at = await findButton();
    const { refused } = await driver.tapSaving(at.x, at.y, { timeout });
    const advice = 'Name another field, and what the other person writes there: with: { Notes: Call back }';
    if (refused.length) throw new Error(`the server did not save the change of the other person, ${say(text)} in ${say(field.label)}: ${privacy.clean(refused.join(', '))}. ${advice}`);
    return { ...field, text, theirs };
  });
  const isThere = (fields) => isKept(other.text, fieldLike(other, fields)?.value ?? '');
  if (!isThere(await asOther(() => settled(isThere)))) throw new Error(`what the other person saved, ${say(other.text)} in ${say(other.label)}, does not show when the page is opened again. If the form refused it, name another field, and what the other person writes there: with: { Notes: Call back }. A form for something new does not work here, only one that changes what is there already`);

  // This page still shows what it loaded before.
  const before = await driver.fieldsNow();
  const at = await findButton();
  const { sent, refused } = await driver.tapSaving(at.x, at.y, { timeout, mayConflict: true });
  const { text: said } = await driver.fieldsNow();
  const after = await asOther(() => settled(isThere));
  const now = fieldLike(other, after);
  if (!now) throw new Error(`the field ${say(other.label)} is gone after ${button}, so nobody can tell whether the change of the other person is still there`);
  if (!isThere(after)) {
    throw new Error(`${button} wiped out what somebody else saved while this form was open:\n${say(other.label)} was ${say(other.text)} after the other person saved, and is ${now.value.trim() ? `${say(now.value)} ${isKept(now.value, other.value) ? 'again' : 'now'}` : 'empty now'}\nSend only the fields that this person changed, or send along which version they saw, such as its number or If-Match, and let the server answer 409 or 412 if there is a newer one`);
  }
  const changed = mine.filter((field) => {
    const old = fieldLike(field, other.theirs);
    return old && !isKept(field.value, old.value);
  });
  const isMine = changed.length > 0 && changed.every((field) => isKept(field.value, fieldLike(field, after)?.value ?? ''));
  const kept = `what somebody else saved while this form was open is still there, ${say(other.text)} in ${say(other.label)}`;
  if (isMine) return { text: `${kept}, and so is the change of this flow` };
  const silent = said === before.text ? ', and the page shows no word about it' : '';
  if (refused.length) return { text: `${kept}. The later change was refused: ${privacy.clean(refused.join(', '))}${silent}` };
  return { text: `${kept}. ${changed.length ? `The later change was not saved${silent}` : 'This flow changed nothing in the form'}${sent ? '' : `. ${button} sent nothing to a server`}` };
}

/** What a page offers to somebody who deleted something by mistake. */
const UNDO = /(?<!\p{L})(undo|restore|put back|rückgängig|wiederherstellen|annuler|restaurer|deshacer|restaurar|desfazer|annulla|ripristina|ongedaan|urungkan|batalkan|отменить|восстановить)(?!\p{L})|元に戻す|撤销|撤銷|恢复|실행 취소/iu;
/** How long a page that offers an undo can wait before it tells the server, in milliseconds. */
const UNDO_TIME = 12_000;

/** Deletes something, and fails if the page neither asks nor offers an undo, or if it is there again once the page is opened anew. */
async function checkDeletes(driver, step, { privacy, signal }) {
  const timeout = step.timeout ?? driver.patience ?? DEFAULT_TIMEOUT;
  const button = describe(step);
  const words = (text) => String(text).replace(/\s+/g, ' ').trim().toLowerCase();
  const gone = words(step.gone);
  const thing = privacy.screenHidden ? 'it' : `"${cutText(privacy.clean(String(step.gone).trim()))}"`;
  const timesIn = ({ text }) => words(text).split(gone).length - 1;
  const linesIn = ({ texts }) => texts.filter((text) => words(text) === gone).length;
  const { found } = await waitForElement(driver, step, { timeout, signal, toTap: true });
  const { x, y } = await approach(driver, step, found);
  const address = driver.page.url();
  const first = await driver.fieldsNow();
  if (!timesIn(first)) throw new Error(`${thing} is not on this page, so nobody could tell whether it goes away. Name a text of what ${button} deletes: gone: Green tea`);
  /** How many `times` a second tab shows it, once its page no longer changes, and the address where that `landed`. */
  const inNewTab = () => driver.beside(async () => {
    await driver.open(address);
    if (step.steps) await doInner(driver, step.steps, 'in the second tab', { privacy, signal });
    let last;
    let same = 0;
    for (const until = Date.now() + SAVED_TIME; ; await sleep(400, signal)) {
      const seen = await driver.fieldsNow();
      const times = timesIn(seen);
      same = seen.text === last && !driver.loading() ? same + 1 : 0;
      // A list that has not come yet does not show it either, so an absence takes a longer look.
      if (same >= (times ? 1 : 4) || Date.now() > until) return { times, landed: driver.page.url() };
      last = seen.text;
    }
  });
  const before = await inNewTab();
  if (!before.times) throw new Error(`a second tab at the same address does not show ${thing}, so nobody could tell whether it comes back. Add the steps that lead to it, such as steps: [{ tap: Archive }]`);

  let answer = { sent: 0, refused: [] };
  const take = ({ sent, refused }) => { answer = { sent: answer.sent + sent, refused: [...answer.refused, ...refused] }; };
  const isLess = async () => driver.page.url() === address && linesIn(await driver.fieldsNow()) < linesIn(first);
  let asked = await driver.sayingYes(async () => take(await driver.tapSaving(x, y, { timeout }))) > 0;
  const hasUndo = async () => {
    const { text } = await driver.fieldsNow();
    return UNDO.test(text) && !UNDO.test(first.text);
  };
  let canUndo = await hasUndo();
  if (!asked && !answer.sent && !canUndo) {
    const question = await driver.yesButton(found.text, [x, y]);
    if (question.asks || question.place || step.confirm || !(await isLess())) {
      if (step.confirm) take(await driver.whileSaving(() => runStep(driver, normalizeStep({ tap: step.confirm }), { signal }), { timeout }));
      else if (question.place) take(await driver.tapSaving(...question.place, { timeout }));
      else if (question.asks) throw new Error(`the page asks something after ${button}, and none of its buttons is clearly the yes. Name it: confirm: Yes, delete it`);
      else throw new Error(`nothing happened after a tap on ${button}. If it shows a button to confirm that, name it: confirm: Yes`);
      asked = true;
      canUndo = await hasUndo();
    }
  }
  if (answer.refused.length) throw new Error(`the server did not delete ${thing}: ${privacy.clean(answer.refused.join(', '))}`);
  // With an undo, some pages tell the server only once that is over.
  if (!answer.sent && canUndo) take(await driver.whileSaving(() => {}, { timeout, within: UNDO_TIME }));

  const problems = [];
  if (!asked && !canUndo) problems.push(`one tap on ${button} deletes ${thing} at once: the page neither asks nor offers an undo`);
  if (driver.page.url() === address && linesIn(first)) {
    const until = Date.now() + SAVED_TIME / 2;
    while (!(await isLess()) && Date.now() < until) await sleep(250, signal);
    if (!(await isLess()) && driver.page.url() === address) problems.push(`the page still shows ${thing} after that`);
  }
  const after = await inNewTab();
  // The page of a thing that is gone often leads to another one, which can still name it, as in a list of what was done.
  if (after.landed === before.landed && after.times >= before.times) problems.push(`${thing} is there again when the page is opened anew${answer.sent ? '' : ': nothing was sent to a server'}`);
  const lines = problems.filter((line) => !step.except?.some((part) => line.includes(part)));
  if (lines.length) throw new Error(`deleting with ${button} goes wrong:\n${lines.join('\n')}`);
  return { text: `${thing} is gone, also when the page is opened anew. ${asked ? 'The page asked first' : canUndo ? 'The page offers an undo' : 'The page did not ask'}${answer.sent ? '' : '. Nothing was sent to a server, so it is gone in this browser only'}` };
}

/** How long a page may take to offer an undo, and how long it may take to send something after a tap, in milliseconds. */
const OFFER_TIME = 5_000;
const EARLY_TIME = 300;

/** Does something that can be undone and undoes it, and fails if not everything is as before, on the page and once it is opened anew. */
async function checkUndo(driver, step, { privacy, signal }) {
  const timeout = step.timeout ?? driver.patience ?? DEFAULT_TIMEOUT;
  const button = describe(step);
  const say = (text) => (privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(text))}"`);
  const { found } = await waitForElement(driver, step, { timeout, signal, toTap: true });
  const { x, y } = await approach(driver, step, found);
  const address = driver.page.url();
  const textsNow = async () => (await driver.fieldsNow()).texts;
  /** What a second tab shows, once it is `done` or no longer changes. */
  const inNewTab = (isDone) => driver.beside(async () => {
    await driver.open(address);
    if (step.steps) await doInner(driver, step.steps, 'in the second tab', { privacy, signal });
    let last;
    let same = 0;
    for (const until = Date.now() + SAVED_TIME; ; await sleep(400, signal)) {
      const texts = await textsNow();
      same = JSON.stringify(texts) === last && !driver.loading() ? same + 1 : 0;
      if (same >= (isDone(texts) ? 1 : 4) || Date.now() > until) return texts;
      last = JSON.stringify(texts);
    }
  });
  const before = await textsNow();
  const beforeAnew = await inNewTab((texts) => !takenAway(before, texts).length);

  const offers = async () => (await driver.elements()).filter((one) => one.width > 0 && !one.coveredBy && UNDO.test(one.text ?? '')).sort((a, b) => a.text.length - b.text.length);
  const old = (await offers()).map(({ text }) => text);
  /** The button that undoes it. One that was there all the time, as in an editor, counts only if no other comes. */
  const findUndo = async (within) => {
    let one;
    for (const until = Date.now() + within; ; await sleep(100, signal)) {
      if (step.undo) [one] = matchElements(await driver.elements(), { action: 'tap', ...step.undo });
      else {
        const all = await offers();
        one = all.find(({ text }) => !old.includes(text)) ?? (Date.now() > until ? all[0] : undefined);
      }
      if (one || Date.now() > until) return one;
    }
  };
  let undo;
  const act = (work) => driver.whileSaving(async () => {
    await driver.sayingYes(work);
    undo = await findUndo(Math.min(timeout, OFFER_TIME));
  }, { timeout, within: EARLY_TIME });
  let first = await act(() => driver.tap(x, y));
  const isStill = async () => driver.page.url() === address && !takenAway(before, await textsNow()).length;
  if (step.confirm) first = await act(() => runStep(driver, normalizeStep({ tap: step.confirm }), { signal }));
  else if (!undo) {
    const question = await driver.yesButton(found.text, [x, y]);
    if (question.place) first = await act(() => driver.tap(...question.place));
    else if (question.asks) throw new Error(`the page asks something after ${button}, and none of its buttons is clearly the yes. Name it: confirm: Yes, archive it`);
  }
  if (first.refused.length) throw new Error(`the server did not do what ${button} says: ${privacy.clean(first.refused.join(', '))}`);
  if (!undo) throw new Error(step.undo ? `${describe(step.undo)} does not show after a tap on ${button}` : `the page offers no undo after a tap on ${button}. If its button has another name, give it: undo: Bring it back`);
  if (await isStill()) throw new Error(`nothing goes away after a tap on ${button}, so nobody could tell what an undo brings back`);
  const hasLeft = driver.page.url() !== address;
  // What the flow names comes first, and what the button says last.
  const isOf = (text, name) => name !== undefined && text.toLowerCase().includes(String(name).toLowerCase());
  const rank = (text) => (isOf(text, step.near?.text) || (text.length > 3 && isOf(String(step.text ?? ''), text) && text.length < String(step.text).length) ? 0 : isOf(text, step.text) ? 2 : 1);
  const taken = takenAway(before, await textsNow()).sort((a, b) => rank(a) - rank(b));

  // It can still slide in.
  const then = await driver.whileSaving(() => runStep(driver, normalizeStep({ tap: step.undo ?? { text: undo.text, exact: true } }), { signal }), { timeout });
  const linesOf = ({ missing, twice, moved }, where) => [
    missing.length && `${say(missing[0])}${missing.length > 1 ? ` and ${missing.length - 1} more` : ''} ${missing.length > 1 ? 'do' : 'does'} not come back${where}`,
    twice.length && `${say(twice[0])} stands there more often than before${where}`,
    ...moved.map(({ text, from, to }) => `${say(text)} comes back in another place${where}: ${to === undefined ? 'at the start' : `behind ${say(to)}`}, and not ${from === undefined ? 'at the start' : `behind ${say(from)}`}`),
  ].filter(Boolean);
  const problems = [];
  if (then.refused.length) problems.push(`the server did not take the undo: ${privacy.clean(then.refused.join(', '))}`);
  if (!hasLeft) {
    let lines;
    for (const until = Date.now() + SAVED_TIME; ; await sleep(250, signal)) {
      lines = linesOf(judgeUndo({ before, now: await textsNow(), taken }), '');
      if (!lines.length || Date.now() > until) break;
    }
    problems.push(...lines);
  }
  // Some pages wait with the deletion for as long as they offer the undo, and have to call it off then.
  const late = first.sent || problems.length ? { sent: 0 } : await driver.whileSaving(() => {}, { timeout, within: UNDO_TIME });
  const takenAnew = hasLeft ? takenAway(beforeAnew, []) : taken.filter((text) => beforeAnew.includes(text));
  if (!problems.length && takenAnew.length) {
    const judge = (now) => judgeUndo({ before: beforeAnew, now, taken: takenAnew });
    const anew = judge(await inNewTab((texts) => !linesOf(judge(texts), '').length));
    const why = !anew.missing.length ? '' : late.sent ? '. The page sent it to the server after the undo. Call that off' : then.sent ? '' : '. The undo was not sent to the server';
    problems.push(...linesOf(anew, ' when the page is opened anew').map((line, i) => (i ? line : line + why)));
  }
  const lines = problems.filter((line) => !step.except?.some((part) => line.includes(part)));
  if (lines.length) throw new Error(`${describe(step.undo ?? { text: undo.text })} after ${button} does not bring everything back:\n${lines.join('\n')}`);
  return { text: `${describe(step.undo ?? { text: undo.text })} brings back ${say(taken[0] ?? takenAnew[0] ?? '')}${takenAnew.length ? ', also when the page is opened anew' : ''}` };
}

/** Sends a form with one wrong value at a time, and fails if the server takes what the page would refuse. */
async function checkServer(driver, step, { privacy, signal }) {
  const { found } = await waitForElement(driver, step, { timeout: step.timeout ?? driver.patience, signal, toTap: true });
  const { x, y } = await approach(driver, step, found);
  const seen = await driver.tapWrong(x, y, step);
  const button = describe(step);
  const say = (one) => (privacy.screenHidden ? 'a field' : privacy.clean(sayWrong(one)));
  const { sent, right, tried } = seen;
  if (!seen.fields) throw new Error(`no field belongs to ${button}. Name the button that sends a form`);
  if (seen.unknown.length) throw new Error(`the form that ${button} sends has no field ${seen.unknown.map((name) => `"${name}"`).join(', ')} that is filled in. Name fields in "with" by their labels`);
  if (!seen.rules) throw new Error(`the page says of no field of ${button} what is wrong there, such as with required, min or type="email". Fill in the form before this step, and name wrong values, such as with: { Quantity: -1 }`);
  if (!sent) {
    if (seen.strangers.length) throw new Error(`the form goes to ${seen.strangers[0]}, a server of another site, which gets nothing wrong from this step. If it is yours, add to: ${seen.strangers[0]}`);
    throw new Error(`a tap on ${button} sent none of the fields, so there is nothing to check. ${whyNothing(found)}`);
  }
  const where = privacy.clean(sent);
  if (seen.isMocked) throw new Error(`the mock step answers ${where}, so no server could check anything. End it before this step with off: true`);
  if (seen.isUnread) throw new Error(`${where} holds a file that cannot be sent once more: it is larger than 10 MB, or a script made it. Choose a small file before this step`);
  if (!tried.length) throw new Error(`${where} holds none of the fields that have rules, so there is nothing to check`);
  if (!seen.isTaken) throw new Error(`the server refuses the form as it is filled in${right.status ? `, with ${right.status}` : `: ${right.error}`}, so it cannot be told what it checks. Fill in what it takes before this step`);
  const by = (verdict) => tried.filter((one) => one.verdict === verdict);
  const lines = [
    ...by('taken').map((one) => `it takes ${say(one)}`),
    ...by('broke').map((one) => `it breaks with ${one.status} at ${say(one)}`),
  ].filter((line) => !step.except?.some((part) => line.includes(part)));
  const rest = [
    by('unclear').length && `its answer to ${by('unclear').length} wrong ${by('unclear').length === 1 ? 'value' : 'values'} does not tell whether it took them`,
    by('busy').length && 'it takes no more for now (429), so not all were tried',
    seen.left && `${seen.left} more were not tried`,
    seen.unsent.length && `not found in what is sent: ${privacy.screenHidden ? seen.unsent.length : privacy.clean(seen.unsent.join(', '))}`,
  ].filter(Boolean).join('. ');
  if (lines.length) throw new Error(`the server does not check what the page checks. ${where}:\n${lines.join('\n')}\nAnybody can send this without the page, so check it on the server too${rest ? `\n(${rest})` : ''}`);
  const refused = by('refused').length;
  if (!refused && !by('taken').length && !by('broke').length) throw new Error(`nothing could be told about ${where}: ${rest}`);
  return { text: `${where} refuses ${refused} of ${tried.length} wrong ${tried.length === 1 ? 'value' : 'values'}${rest ? `. ${rest}` : ''}` };
}

/** Goes somewhere and back, and fails if people do not land where they were. */
async function checkBack(driver, { steps }, { privacy, signal }) {
  // Somebody scrolls first and then taps, and comes back to where they tapped.
  const first = steps.findIndex(({ action }) => !['scrollTo', 'swipe', 'wait', 'waitFor'].includes(action));
  await doInner(driver, steps.slice(0, first), 'before', { privacy, signal });
  const place = () => driver.place();
  /** Looks until `isDone`, or until the time is over. */
  const lookUntil = async (isDone) => {
    const until = Date.now() + BACK_TIME;
    for (;;) {
      const now = await place();
      if (isDone(now) || Date.now() > until) return now;
      await sleep(200, signal);
    }
  };
  let before = await place();
  // A list can still be on its way to where a swipe sends it.
  before = await lookUntil((now) => {
    const isStill = JSON.stringify(now.scrolls) === JSON.stringify(before.scrolls);
    before = now;
    return isStill;
  });
  await doInner(driver, steps.slice(first), 'away', { privacy, signal });
  const away = await lookUntil((now) => hasMoved(before, now));
  if (!hasMoved(before, away)) throw new Error('these steps lead nowhere: the address is the same and no dialog opened, so there is nothing to come back from');
  if ((await driver.back()) === false) throw new Error('there is no way back: the page before is gone from the history');
  const problems = placeDiffers(before, await lookUntil((now) => !placeDiffers(before, now).length));
  if (problems.length) {
    const more = problems.length > MAX_JUMPS ? `\n... and ${problems.length - MAX_JUMPS} more` : '';
    throw new Error(`Back does not lead to where the person was:\n${problems.slice(0, MAX_JUMPS).map((line) => (privacy.screenHidden ? 'something changed' : cutLines(privacy.clean(line)))).join('\n')}${more}`);
  }
  return before.scrolls.some(({ at }) => at > 0) ? {} : { text: 'the page was at its top. Scroll before this step to see whether the place in a list is kept' };
}

/** Fails if something moves on although a person asked for less motion. It makes some people dizzy or sick. */
async function checkCalm(driver, { except }, { privacy }) {
  const { moving, playing } = await driver.restless(WATCH_TIME);
  const nameOf = ({ name, text }) => (privacy.screenHidden ? 'a part' : `${privacy.clean(name)}${text ? ` "${cutText(privacy.clean(text))}"` : ''}`);
  const problems = [...moving.map((part) => `${nameOf(part)} keeps moving`), ...playing.map((part) => `${nameOf(part)} plays by itself, without a button to stop it`)].filter((line) => !except?.some((text) => line.includes(text)));
  if (!problems.length) return {};
  const more = problems.length > MAX_JUMPS ? `\n... and ${problems.length - MAX_JUMPS} more` : '';
  throw new Error(`the page moves although the person asked for reduced motion. Stop it with @media (prefers-reduced-motion: reduce):\n${problems.slice(0, MAX_JUMPS).join('\n')}${more}`);
}

/** Fails if words are too pale for their background. Those in the same two colors share a line, as one change mends them all. */
async function checkContrast(driver, step, { privacy, signal, since }) {
  const line = (e) => `"${e.text}" ${e.words} on ${e.ground}`;
  const until = fadedAt(since);
  let pale;
  let unclear;
  for (;;) {
    const { found, unclear: count } = await driver.pale();
    pale = found.filter((e) => !step.except?.some((text) => line(e).includes(text)));
    unclear = count;
    if (!pale.length || Date.now() > until) break;
    await sleep(200, signal);
  }
  const where = driver.target === 'browser' ? 'on a picture, a gradient or the like' : 'whose colors a picture of the screen does not tell, such as on a photo or in very small letters';
  if (!pale.length) return unclear ? { text: `not checked: ${unclear === 1 ? '1 text' : `${unclear} texts`} ${where}` } : {};
  const groups = new Map();
  for (const e of pale) {
    const key = `${e.words} on ${e.ground}, needs ${e.needs}`;
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  const lines = [...groups.values()].map(([e, ...others]) => {
    const words = privacy.screenHidden ? 'a text' : `"${cutText(privacy.clean(e.text))}"`;
    const more = others.length ? `, and ${others.length} more in these colors` : '';
    return `${words} at ${Math.round(e.at.x)},${Math.round(e.at.y)}: ${e.words} on ${e.ground} is ${e.ratio}:1, needs ${e.needs}:1${more}`;
  });
  const count = pale.length === 1 ? '1 text is' : `${pale.length} texts are`;
  const rest = lines.length > MAX_PALE ? `\n... and ${lines.length - MAX_PALE} more pairs of colors` : '';
  throw new Error(`${count} too pale to read well:\n${lines.slice(0, MAX_PALE).join('\n')}${rest}\nMake the words darker or the background lighter, or the other way round in a dark design`);
}

/** Fails if people who hear the page with a screen reader miss something that others see. */
async function checkScreenReader(driver, step, { privacy, signal, since }) {
  const until = fadedAt(since);
  let missed;
  for (;;) {
    const { page, found } = await driver.unheard();
    const lines = [...page, ...found.map(({ tag, why, at }) => `${tag} at ${Math.round(at.x)},${Math.round(at.y)}: ${why}`)];
    missed = lines.filter((line) => !step.except?.some((text) => line.includes(text)));
    if (!missed.length) return {};
    if (Date.now() > until) break;
    await sleep(200, signal);
  }
  const count = missed.length === 1 ? '1 thing goes' : `${missed.length} things go`;
  const rest = missed.length > MAX_UNNAMED ? `\n... and ${missed.length - MAX_UNNAMED} more` : '';
  throw new Error(`${count} wrong for people who hear the page with a screen reader:\n${privacy.clean(missed.slice(0, MAX_UNNAMED)).join('\n')}${rest}`);
}

/** What somebody can say or type by mistake. */
const SINGLE_KEYS = [...'abcdefghijklmnopqrstuvwxyz0123456789/?.,'];
/** What these do together with Ctrl in every browser. */
const WITH_CTRL = { a: 'selects all', c: 'copies', d: 'sets a bookmark', f: 'searches the page', p: 'prints', r: 'loads the page again', s: 'saves', v: 'pastes', x: 'cuts', z: 'undoes' };
const MOST_SHORTCUTS = 10;

/** Presses single keys, and fails if they do something outside of fields, or what they do comes also while somebody types or copies. */
async function checkShortcuts(driver, { keys: wanted, except }, { privacy, signal }) {
  const address = driver.page.url();
  const openAnew = async () => {
    await driver.open('about:blank'); // an address that differs in its # only would not load anew
    await driver.open(address);
    await driver.linesAtRest({ most: 3_000 });
  };
  const look = async (key, how) => {
    await openAnew();
    return signsOfTouch(await driver.afterKey(key, how));
  };
  const say = (text) => (privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(text))}"`);
  const tell = ({ kind, text }) => ({ leads: () => `it leads to ${privacy.clean(text)}`, tab: () => 'it opens a tab', sends: () => `it sends ${privacy.clean(text)}`, state: () => `the cursor goes to ${say(text.replace(/^focus +/, ''))}`, shows: () => `${say(text)} shows`, gone: () => `${say(text)} is gone` })[kind]();
  const told = (signs) => `${signs.slice(0, MAX_SHOWN_SIGNS).map(tell).join(', ')}${signs.length > MAX_SHOWN_SIGNS ? ` and ${signs.length - MAX_SHOWN_SIGNS} more` : ''}`;
  const kinds = await driver.kindsOfFields();
  const alone = await look(undefined);
  const acting = [];
  let left = wanted ?? SINGLE_KEYS;
  while (left.length && acting.length < MOST_SHORTCUTS) {
    if (signal?.aborted) throw new CancelledError('cancelled');
    if (!wanted) await openAnew();
    const key = wanted ? left[0] : await driver.firstKeyThatActs(left);
    if (!key) break;
    left = left.slice(left.indexOf(key) + 1);
    const first = await look(key);
    const signs = first.length ? onlyByTouch(first, await look(key), alone) : [];
    if (signs.length) acting.push({ key, signs });
  }
  const problems = [];
  for (const { key, signs } of acting) {
    if (!wanted?.includes(key)) problems.push(`${key} alone: ${told(signs)}`);
    for (const into of kinds) {
      const typed = onlyByTouch(await look(key, { into }), signs, alone);
      if (typed.length) problems.push(`${key} typed into ${into}: ${told(typed)}`);
    }
    if (!WITH_CTRL[key]) continue;
    const together = onlyByTouch(await look(`Control+${key}`), signs, alone);
    if (together.length) problems.push(`ctrl+${key}, which ${WITH_CTRL[key]}: ${told(together)}`);
  }
  await openAnew();
  const lines = problems.filter((line) => !except?.some((part) => line.includes(part)));
  if (lines.length) {
    throw new Error(`single keys do something that people may not want:\n${lines.slice(0, MAX_MISFITS).join('\n')}${lines.length > MAX_MISFITS ? `\n... and ${lines.length - MAX_MISFITS} more` : ''}\nPeople who dictate, or whose hands shake, press such keys without meaning it: let them switch these off, or ask for ctrl or alt with them. Those that are there on purpose go into keys, as in assertShortcuts: { keys: [j, k] }. Do nothing while a field has the cursor (look at event.composedPath()[0], also for isContentEditable), or while ctrlKey, metaKey or altKey is true`);
  }
  return { text: acting.length ? `${acting.map(({ key }) => key).join(', ')} ${acting.length === 1 ? 'does' : 'do'} nothing while somebody types or copies` : 'no single key does anything' };
}

/** How long the server is down for `assertBacksOff`. The minutes pass in seconds. */
const DOWN_MINUTES = 5;

/** Fails if the page floods a server that is down, so that it cannot come up again. */
async function checkBacksOff(driver, { except }, { privacy }) {
  const runs = await driver.whileDown(DOWN_MINUTES);
  const lines = impatient(runs)
    .map(({ name, count }) => `${privacy.clean(name)}: ${count} times`)
    .filter((line) => !except?.some((part) => line.includes(part)));
  if (lines.length) {
    throw new Error(`while the server was down (503) for up to ${DOWN_MINUTES} minutes, the page asked again and again. All open pages together keep a server down that way:\n${lines.slice(0, MAX_SHOWN_LINES).join('\n')}${lines.length > MAX_SHOWN_LINES ? `\n... and ${lines.length - MAX_SHOWN_LINES} more` : ''}\nWait twice as long after each failure, up to a minute, add some chance so that not all ask at once, and keep to the Retry-After of the answer`);
  }
  const asked = Math.max(...runs.map((run) => run.length));
  return { text: `it asks a server that is down for nothing too often: ${asked === 1 ? 'one request' : `${asked} requests`} in ${DOWN_MINUTES} minutes` };
}

/** How long `assertRests` leaves the page in the background. They pass in seconds. */
const HIDDEN_MINUTES = 10;

/** Lets the page lie in the background, and fails if it asks for the same again and again. */
async function checkRests(driver, { except }, { privacy }) {
  const asked = await driver.whileHidden(HIDDEN_MINUTES);
  const problems = restless(asked, HIDDEN_MINUTES)
    .map(({ name, count }) => `${privacy.clean(name)}: ${count} times in ${HIDDEN_MINUTES} minutes`)
    .filter((line) => !except?.some((part) => line.includes(part)));
  if (problems.length) {
    throw new Error(`the page does not rest in the background, where nobody sees it, and uses up battery, data and your server:\n${problems.slice(0, MAX_SHOWN_LINES).join('\n')}${problems.length > MAX_SHOWN_LINES ? `\n... and ${problems.length - MAX_SHOWN_LINES} more` : ''}\nStop the timer while document.hidden is true, and ask once when visibilitychange says that people are back`);
  }
  return { text: asked.length ? `it asks ${asked.length === 1 ? 'once' : `${asked.length} times`} in ${HIDDEN_MINUTES} minutes in the background` : `it asks for nothing in the background` };
}

/** Fails if scrollbars that take room, as on Windows, make the page wider than its window or stand empty beside a box. */
async function checkScrollbars(driver, { except }, { privacy }) {
  const { bar, aside, outside, boxes } = await driver.besideBars();
  const say = (name) => (privacy.screenHidden ? name.replace(/ ".*/, '') : privacy.clean(name));
  const passes = (text) => except?.some((part) => text.includes(part));
  const sticking = outside.filter((name) => !passes(name));
  const lines = [
    ...(aside && (sticking.length || !outside.length) ? [`the page moves ${aside} px sideways${sticking.length ? `, because this sticks out: ${sticking.map(say).join(', ')}` : ''}`] : []),
    ...boxes.filter(({ name }) => !passes(name)).map(({ name, what, way, by }) => (what === 'empty' ? `${say(name)} shows an empty scrollbar at its ${way === 'overflow-y' ? 'side' : 'bottom'}` : `${say(name)} gets a second scrollbar at its bottom, for ${by} px`)),
  ];
  if (!lines.length) return { text: `the page fits beside scrollbars that are ${bar} px wide` };
  const ways = [
    ...(aside ? ['Write width: 100% in place of 100vw, which counts the scrollbar too'] : []),
    ...(boxes.some(({ what }) => what === 'empty') ? ['Write overflow: auto in place of scroll'] : []),
  ];
  throw new Error(`the page does not fit beside scrollbars as on Windows, where they are ${bar} px wide:\n${lines.slice(0, MAX_SHOWN_LINES).join('\n')}${lines.length > MAX_SHOWN_LINES ? `\n... and ${lines.length - MAX_SHOWN_LINES} more` : ''}\n${ways.join('. ') || 'Leave room for the bar in the width of what the box holds'}`);
}

/** Fails if texts or icons are lost where fonts come late or never. */
async function checkFonts(driver, { except }, { privacy }) {
  const seen = await driver.withoutFonts();
  if (!seen) return { text: 'the page brings no fonts of its own' };
  const named = (texts) => {
    const shown = texts.slice(0, MAX_SHOWN_SIGNS).map((text) => (privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(text))}"`)).join(', ');
    return `${shown}${texts.length > MAX_SHOWN_SIGNS ? ` and ${texts.length - MAX_SHOWN_SIGNS} more` : ''}`;
  };
  const problems = judgeFonts(seen.usual, seen.late, seen.without).map((problem) => ({ ...problem, texts: problem.texts?.filter((text) => !except?.some((part) => text.includes(part))) })).filter(({ texts }) => !texts || texts.length);
  const tell = ({ kind, when, count, of, family, texts }) =>
    ({
      all: () => `${when === 'late' ? 'while the fonts are on their way' : 'without the fonts'}, the page shows ${count || 'none'} of its ${of} texts`,
      late: () => `while ${family} is on its way, for up to 3 seconds, ${named(texts)} ${texts.length === 1 ? 'does' : 'do'} not show`,
      words: () => `without ${family}, ${texts.length === 1 ? 'an icon shows as the word' : 'icons show as the words'} ${named(texts)}`,
      box: () => `without ${family}, ${texts.length === 1 ? 'this button shows' : 'these buttons show'} an empty box: ${named(texts)}`,
    })[kind]();
  const lines = problems.map(tell).filter((line) => !except?.some((part) => line.includes(part)));
  if (!lines.length) return { text: 'texts and icons show without the fonts of the page too' };
  const has = (...kinds) => problems.some(({ kind }) => kinds.includes(kind));
  const ways = [
    ...(has('all') ? ['Show the page at once, and do not wait for a script that watches the fonts'] : []),
    ...(has('late') ? ['Write font-display: swap into @font-face, so that another font shows the text meanwhile'] : []),
    ...(has('words', 'box') ? ['Draw the icons as SVG'] : []),
  ];
  throw new Error(`the page loses something where its fonts come late or never, as on a slow network or in the Lockdown Mode of iPhones:\n${lines.join('\n')}\n${ways.join('. ')}`);
}

/** Fails if a control has another name than the words that people see, and say to reach it. */
async function checkVoiceControl(driver, step, { privacy, signal, since }) {
  const until = fadedAt(since);
  const say = (text) => `"${privacy.screenHidden ? 'something' : cutText(privacy.clean(text))}"`;
  let missed;
  for (;;) {
    missed = unreached(await driver.misnamed())
      .map(({ shown, name, at, times }) => ({ line: `${shown} is called ${name}`, text: `${say(shown)} at ${at.x},${at.y} is called ${say(name)}${times > 1 ? `, and ${times - 1} more like it` : ''}` }))
      .filter(({ line, text }) => !step.except?.some((part) => line.includes(part) || text.includes(part)));
    if (!missed.length) return {};
    if (Date.now() > until) break;
    await sleep(200, signal);
  }
  const rest = missed.length > MAX_UNNAMED ? `\n... and ${missed.length - MAX_UNNAMED} more` : '';
  throw new Error(`people who steer with their voice say what they see, and do not reach ${missed.length === 1 ? 'this' : `these ${missed.length}`}:\n${missed.slice(0, MAX_UNNAMED).map(({ text }) => text).join('\n')}${rest}\nTake the aria-label away, or let it begin with the words that show`);
}

/** Fails if links inside a text look like the words around them, but for their color. Those in the same two colors share a line. */
async function checkLinkLooks(driver, step, { privacy, signal, since }) {
  const line = (e) => `"${e.text}" ${e.link} beside ${e.words}`;
  const until = fadedAt(since);
  let plain;
  for (;;) {
    plain = (await driver.plainLinks()).filter((e) => !step.except?.some((text) => line(e).includes(text)));
    if (!plain.length) return {};
    if (Date.now() > until) break;
    await sleep(200, signal);
  }
  const groups = new Map();
  for (const e of plain) {
    const key = `${e.link} beside ${e.words}`;
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  const lines = [...groups.values()].map(([e, ...others]) => {
    const words = privacy.screenHidden ? 'a link' : `"${cutText(privacy.clean(e.text))}"`;
    const look = e.link === e.words ? `looks just like the words around it, ${e.words}` : `${e.link} beside ${e.words} is ${e.ratio}:1, needs ${e.needs}:1`;
    return `${words} at ${Math.round(e.at.x)},${Math.round(e.at.y)}: ${look}${others.length ? `, and ${others.length} more in these colors` : ''}`;
  });
  const count = plain.length === 1 ? '1 link in a text is' : `${plain.length} links in texts are`;
  const rest = lines.length > MAX_PALE ? `\n... and ${lines.length - MAX_PALE} more pairs of colors` : '';
  throw new Error(`${count} hard to tell from the words around:\n${lines.slice(0, MAX_PALE).join('\n')}${rest}\nUnderline the links. People who do not see the colors well cannot find them otherwise`);
}

/** What sticks out of the page or is cut off, in a line. */
function misfitLine(e, text) {
  const place = ` at ${Math.round(e.at?.x)},${Math.round(e.at?.y)}`;
  const subject = `${e.name}${text ? ` "${text}"` : ''}`;
  if (e.kind === 'small') {
    const why = e.hasLine ? 'its <meta name="viewport"> does not say width=device-width' : 'it has no <meta name="viewport" content="width=device-width">';
    return `the page is made for a desktop and shows small on this phone, because ${why}`;
  }
  if (e.kind === 'wide') return `${e.name ? `${subject}${place}` : 'the page'} is ${Math.round(e.width)} wide and sticks out by ${Math.ceil(e.by)}, so the page scrolls sideways`;
  return `${subject}${place} is cut off on the ${e.side}, ${Math.ceil(e.by)} of ${Math.round(e.width)}`;
}

/** Fails if the page is wider than the screen, shows as a small desktop page on a phone, or cuts something off at an edge. */
async function checkFit(driver, step, { privacy, signal, since }) {
  const until = fadedAt(since);
  const { width: screen } = await driver.screenSize();
  let wrong;
  for (;;) {
    wrong = (await driver.misfits()).filter((e) => !step.except?.some((text) => misfitLine(e, e.text).includes(text)));
    if (!wrong.length) return {};
    if (Date.now() > until) break;
    await sleep(200, signal);
  }
  const lines = wrong.slice(0, MAX_MISFITS).map((e) => misfitLine(e, privacy.screenHidden ? '' : cutText(privacy.clean(e.text ?? ''))));
  const rest = wrong.length > MAX_MISFITS ? `\n... and ${wrong.length - MAX_MISFITS} more` : '';
  throw new Error(`the page does not fit a screen ${screen} wide:\n${lines.join('\n')}${rest}`);
}

const cutText = (text) => (text.length > MAX_WORDS ? `${text.slice(0, MAX_WORDS)}...` : text);

const cleanElements = (elements, privacy) => elements.map((e) => ({ ...e, text: privacy.clean(e.text), id: privacy.clean(e.id), ...(e.testId && { testId: privacy.clean(e.testId) }) }));

/** The first words on the screen, each once: those on top, as in a dialog, before those that it covers, and no box whose lines are all there on their own. */
const visibleTexts = (elements, privacy) => {
  if (privacy.screenHidden) return SCREEN_HIDDEN;
  const clean = cleanElements(elements, privacy).filter((e) => e.text);
  const own = new Set(clean.map((e) => e.text));
  const isBox = (text) => text.includes('\n') && text.split('\n').every((line) => !line.trim() || own.has(line.trim()));
  const texts = [...clean.filter((e) => !e.coveredBy), ...clean.filter((e) => e.coveredBy)].map((e) => e.text);
  return [...new Set(texts.filter((text) => !isBox(text)).map((text) => text.slice(0, 200)))].slice(0, 15).join(' | ') || 'nothing';
};

/** Off, but maybe only for a moment: by its own word, while a menu opens, or a label for a file whose field is not there yet. */
const saysOff = (e, action) => Boolean(e.asleep || (e.loose && action === 'upload') || e.states?.includes('disabled'));

/** The steps that only read, and so find the short messages of Android too. Nobody can tap those. */
const READS = new Set(['waitFor', 'assertVisible', 'remember']);
const toastsLike = async (driver, selector) => (driver.toasts && !PLACES.some((place) => selector[place]) && !selector.near && !selector.id && !selector.idMatches ? matchElements(await driver.toasts(), selector) : []);

async function waitForElement(driver, selector, { timeout = DEFAULT_TIMEOUT, signal, toTap = false }) {
  const started = Date.now();
  let moves = 0;
  let left;
  let isBeside = false;
  let aside;
  for (;;) {
    // A slow Mac can take minutes for one look. What it shows is then too old to be the last word.
    const late = Date.now() - started >= timeout;
    const elements = await driver.elements();
    let fits = matchElements(elements, selector);
    if (!fits.length && READS.has(selector.action)) fits = await toastsLike(driver, selector);
    const matches = distinctMatches(/^(tap|doubleTap|longPress|hover|drag|select)$/.test(selector.action) ? forTaps(fits) : fits);
    // Of several, one that reacts. A disabled button often wakes up a moment later.
    let found = (toTap && (matches.find((e) => !e.disabled && !saysOff(e, selector.action)) ?? matches.find((e) => !e.disabled))) || matches[0];
    if (toTap && found) {
      const coveredBy = found.coveredBy ?? (await driver.coverOf?.(found));
      if (coveredBy && moves++ < 3 && (await driver.uncover?.(found))) continue;
      if (coveredBy) found = { ...found, coveredBy };
    }
    const waited = Date.now() - started;
    const ambiguous = selector.exact && matches.length > 1;
    const covered = toTap && found?.coveredBy;
    // An open menu can also keep all taps for itself, wherever they go. The first one only closes it.
    const shut = toTap && !isBeside && selector.action !== 'hover' && found?.shutBy;
    if ((covered || shut) && !isBeside && selector.action !== 'hover' && waited >= Math.min(timeout, BESIDE_TIMEOUT)) {
      isBeside = true;
      if (await driver.tapBeside?.(found)) {
        aside = found.shutBy ?? found.coveredBy;
        await sleep(100, signal);
        continue;
      }
    }
    // Pointing at a disabled button often shows why it is.
    const disabled = toTap && selector.action !== 'hover' && found?.disabled;
    if (found && !ambiguous && !disabled && !shut) {
      // One that only says that it is off may still answer, for example with the reason. It gets a moment to wake up too.
      const early = toTap && waited < Math.min(timeout, OFF_TIMEOUT);
      const off = early && selector.action !== 'hover' && saysOff(found, selector.action);
      if ((toTap || selector.action === 'select') && waited < Math.min(timeout, WAKE_TIMEOUT) && driver.isWakingUp?.()) {
        await sleep(50, signal);
        continue;
      }
      let moving = early && !covered && (found.moving || (!off && (await driver.isMoving?.(found))));
      // It came to rest elsewhere after the look at the screen, so look again. Found at the same place, it only seemed so.
      if (moving === 'left') {
        moving = !(left?.x === found.x && left.y === found.y);
        left = found;
      }
      if (moving) {
        await sleep(30, signal);
        continue;
      }
      if (!covered && !off) return { found, matches, aside };
      if (covered && !selector.exact && waited >= Math.min(timeout, COVERED_TIMEOUT)) return { found, matches };
    }
    if (late) {
      const limit = `after ${timeout / 1000}s`;
      if (ambiguous) {
        throw new Error(`${describe(selector)} matches ${matches.length} elements ${limit}: ${matches.slice(0, 5).map(at).join('; ')}. Add an id or near, or tap by x and y`);
      }
      const { optional, matches: pattern, idMatches } = selector;
      const canAsk = !optional && !pattern && !idMatches && !PLACES.some((place) => selector[place]);
      if (disabled || covered) {
        // The one that is meant can be further down in a dialog, above a page with one of the same name.
        const other = canAsk && !selector.nth && (await driver.reveal?.({ ...selector, exact: true }, { onlyAsk: true, enabled: true }));
        const state = disabled ? 'disabled' : `covered by ${found.coveredBy}`;
        throw new Error(`${describe(selector)} is ${state} ${limit}${other ? '. Another one is on another part of the page, so put a scrollTo step first' : ''}`);
      }
      const elsewhere = canAsk && (await driver.reveal?.(selector, { onlyAsk: true }));
      const why = elsewhere ? 'It is on another part of the page, so put a scrollTo step first' : ((canAsk && (await driver.whyHidden?.(selector))) || (!optional && (await driver.whyAbsent?.())));
      const hint = why ? `. ${why}` : '';
      throw Object.assign(new Error(`${describe(selector)} not on screen ${limit}${hint}. Visible: ${visibleTexts(elements, privacyOf(driver))}`), { absent: true });
    }
    await sleep(Math.min(500, Math.max(timeout - waited, 0)), signal);
  }
}

/** Go along a route, with a new place about once a second, as a phone reports it. A slow simulator gets fewer places and arrives in the same time. */
async function travel(driver, { route, speed }, signal) {
  const started = Date.now();
  const length = lengthOf(route);
  for (let gone = 0; ; gone = ((Date.now() - started) / 1000) * speedOf(speed)) {
    const { latitude, longitude } = placeAfter(route, gone);
    await driver.setLocation(latitude, longitude);
    if (gone >= length) break;
    const left = ((length - gone) / speedOf(speed)) * 1000;
    await sleep(Math.min(1000, Math.ceil(left)), signal);
  }
  const far = length < 1000 ? `${Math.round(length)} m` : `${(length / 1000).toFixed(1)} km`;
  return `went ${far} in ${Math.round((Date.now() - started) / 1000)}s`;
}

/** Wait until a control is, for example, checked. */
async function waitForState(driver, selector, { timeout = DEFAULT_TIMEOUT, signal }) {
  const deadline = Date.now() + timeout;
  await waitForElement(driver, selector, { timeout, signal });
  for (;;) {
    const late = Date.now() >= deadline;
    const matches = matchElements(await driver.elements(), selector);
    const states = matches.length ? statesOf(matches, driver) : [];
    if (states.includes(selector.state)) return;
    if (late) {
      const shown = states.filter((state) => STATES.includes(state) && !['enabled', 'not selected'].includes(state)).join(', ');
      throw new Error(`${describe(selector)} is not ${JSON.stringify(selector.state)} after ${timeout / 1000}s. ${shown ? `It is: ${shown}` : 'The screen says nothing about its state'}`);
    }
    await sleep(Math.min(300, Math.max(deadline - Date.now(), 0)), signal);
  }
}

/** Wait until exactly so many different things show that fit. */
async function waitForCount(driver, selector, { timeout = DEFAULT_TIMEOUT, signal }) {
  const deadline = Date.now() + timeout;
  for (;;) {
    const late = Date.now() >= deadline;
    const matches = distinctMatches(matchElements(await driver.elements(), selector).filter((e) => !e.coveredBy));
    if (matches.length === selector.count) return;
    if (late) {
      const shown = matches.length ? `${matches.length}: ${matches.slice(0, 10).map(at).join('; ')}` : 'none';
      throw new Error(`${describe(selector)} should show ${selector.count} ${selector.count === 1 ? 'time' : 'times'} on the screen, but after ${timeout / 1000}s it shows ${shown}`);
    }
    await sleep(Math.min(300, Math.max(deadline - Date.now(), 0)), signal);
  }
}

/** Whether something shows that may be missing, such as a question about cookies. */
async function isThere(driver, selector, options) {
  try {
    await waitForElement(driver, selector, options);
    return true;
  } catch (err) {
    if (err.absent) return false;
    throw err;
  }
}

/** After how many swipes that change nothing a list has ended, although the page still waits for its server. */
const MAX_STILL = 10;
/** The same where nothing moved at all yet, although a list there says that it can: a busy phone loses swipes. */
const MAX_LOST = 5;

/** How long `select` waits for the option when the step has no timeout, in milliseconds. */
const OPTION_TIMEOUT = 5_000;
/** How long a drawn list gets to open before a look further down in it. */
const LIST_TIME = 400;
/** How long a list that closes after the choice gets to go away. */
const CLOSING_TIME = 300;
/** How often to look again at a field that moves. One that never comes to rest gets its tap all the same. */
const MAX_SLIDES = 20;
/** Fails if buttons or links are too small to hit with a finger, or too close to others. */
async function checkTapSize(driver, step, { privacy, signal, since }) {
  const nameOf = ({ kind, text, tag }, clean = (words) => words) => `${kind} ${text ? `"${clean(text)}"` : clean(tag)}`;
  const until = fadedAt(since);
  let small;
  for (;;) {
    small = (await driver.small(step.min)).filter((e) => !step.except?.some((text) => nameOf(e).includes(text) || e.tag.includes(text)));
    if (!small.length || Date.now() > until) break;
    await sleep(200, signal);
  }
  if (!small.length) return {};
  const unit = { android: 'dp', ios: 'pt' }[driver.target] ?? 'pixels';
  const shown = (e) => (privacy.screenHidden ? e.kind : nameOf(e, (words) => cutText(privacy.clean(words))));
  const lines = small.map((e) => `${shown(e)} at ${Math.round(e.at.x)},${Math.round(e.at.y)}: ${e.width} x ${e.height}${unit === 'pixels' ? '' : ` ${unit}`}${e.near ? `, too close to ${shown(e.near)}` : ''}`);
  const count = small.length === 1 ? '1 control is' : `${small.length} controls are`;
  const rest = lines.length > MAX_SMALL ? `\n... and ${lines.length - MAX_SMALL} more` : '';
  const advice = step.min ? `Make each at least ${step.min} x ${step.min} ${unit} large, for example with padding` : `Make each at least 24 x 24 ${unit} large, for example with padding, or leave more room around it`;
  throw new Error(`${count} hard to hit with a finger:\n${lines.slice(0, MAX_SMALL).join('\n')}${rest}\n${advice}`);
}

/** Fails if pictures did not load, are out of shape or look blurry. */
async function checkPictures(driver, { except }, { privacy }) {
  const nameOf = ({ text, file, tag }, clean = (words) => words) => `picture ${text ? `"${clean(text)}" ` : ''}${clean(file)} ${clean(tag)}`;
  const poor = (await driver.poorPictures()).filter((one) => !except?.some((part) => `${nameOf(one)} ${one.why}`.includes(part)));
  if (!poor.length) return {};
  // The same file in every row of a list is one mistake.
  const groups = new Map();
  for (const one of poor) {
    const key = `${one.kind} ${one.file} ${one.why}`;
    groups.set(key, [...(groups.get(key) ?? []), one]);
  }
  const lines = [...groups.values()].map(([one, ...others]) => `${privacy.screenHidden ? 'a picture' : nameOf(one, (words) => cutText(privacy.clean(words)))} at ${one.at.x},${one.at.y} ${one.why}${others.length ? `, and ${others.length} more like it` : ''}`);
  const rest = lines.length > MAX_SMALL ? `\n... and ${lines.length - MAX_SMALL} more` : '';
  throw new Error(`${count(poor.length, 'picture does', 'pictures do')} not look right:\n${lines.slice(0, MAX_SMALL).join('\n')}${rest}`);
}

/** Fails if fields are harder to fill in than they need to be. */
async function checkFields(driver, { except }, { privacy, signal, since }) {
  const lineOf = ({ text, tag, why }) => `field ${text ? `"${text}" ` : ''}${tag}: ${why}`;
  const until = fadedAt(since);
  let awkward;
  for (;;) {
    awkward = (await driver.awkward()).filter((e) => !except?.some((part) => lineOf(e).includes(part)));
    if (!awkward.length || Date.now() > until) break;
    await sleep(200, signal);
  }
  if (!awkward.length) return {};
  // The same field can have several problems.
  const lines = awkward.map((e) => {
    const shown = privacy.screenHidden ? { tag: 'on this page', why: e.why } : { ...e, text: cutText(privacy.clean(e.text)), tag: privacy.clean(e.tag) };
    return lineOf({ ...shown, tag: `${shown.tag} at ${Math.round(e.at.x)},${Math.round(e.at.y)}` });
  });
  const count = lines.length === 1 ? '1 thing makes' : `${lines.length} things make`;
  throw new Error(`${count} fields hard to fill in:\n${lines.slice(0, MAX_AWKWARD).join('\n')}${lines.length > MAX_AWKWARD ? `\n... and ${lines.length - MAX_AWKWARD} more` : ''}`);
}

const MOST_TYPED = 20;
/** How many fields for names and mail addresses are filled in, each with up to nine of them. */
const MOST_NAMED = 6;

/** Pastes into the fields of the page what people copy, and fails if it is refused or cut off. */
async function checkPastes(driver, { except }, { privacy }) {
  await driver.linesAtRest(); // a form can still be on its way
  const { tried, found } = await driver.tryPasting({ most: MOST_TYPED });
  if (!tried) throw new Error('there is no text field to paste into. Open the form before this step');
  const lines = found.map(({ text, tag, why }) => `field ${text && !privacy.screenHidden ? `"${cutText(privacy.clean(text))}" ` : ''}${privacy.clean(tag)}: ${why}`).filter((line) => !except?.some((part) => line.includes(part)));
  if (lines.length) throw new Error(`pasting does not work as it should:\n${lines.join('\n')}`);
  return { text: `pasted into ${count(tried, 'field')}` };
}

/** Types into the fields of the page, and fails if letters, the focus or the place of the cursor get lost. */
async function checkTyping(driver, { except }, { privacy }) {
  await driver.linesAtRest(); // a form can still be on its way
  const { tried, found } = await driver.tryTyping({ most: MOST_TYPED });
  if (!tried) throw new Error('there is no text field to type into. Open the form before this step');
  const lines = found.map(({ text, tag, why }) => `field ${text && !privacy.screenHidden ? `"${cutText(privacy.clean(text))}" ` : ''}${privacy.clean(tag)}: ${why}`).filter((line) => !except?.some((part) => line.includes(part)));
  if (lines.length) throw new Error(`typing does not work as it should:\n${lines.join('\n')}`);
  return { text: `typed into ${count(tried, 'field')}` };
}

/** A word as people write it in Japanese: how it sounds, and what the keyboard then offers. */
const COMPOSED = { sounds: ['に', 'にほ', 'にほん'], word: '日本' };
/** How long a page gets to send what it should not. */
const COMPOSED_REST = 500;

/** Writes a word as on a Japanese keyboard, and fails if the Enter that takes it does something else as well. */
async function checkComposing(driver, step, { privacy, signal }) {
  const timeout = step.timeout ?? driver.patience ?? DEFAULT_TIMEOUT;
  const target = { ...step, field: 'text' };
  const { found } = await waitForElement(driver, target, { timeout, signal, toTap: true });
  const { x, y } = await approach(driver, target, found);
  await driver.tap(x, y);
  const seen = await driver.tryComposing({ ...COMPOSED, rest: COMPOSED_REST });
  if (!seen) throw new Error(`${describe(step)} takes no text after a tap on it`);
  const { word } = COMPOSED;
  const tell = (effect) => effect && [
    effect.hasLeft && 'leaves the page',
    effect.isShown && `puts "${word}" on the page`,
    effect.isEmpty && 'empties the field',
    effect.asked.length && `sends ${effect.asked.slice(0, 3).map((one) => privacy.clean(one)).join(', ')}`,
  ].filter(Boolean).join(', ');
  const LEAVE_OUT = "Leave it out with if (event.key === 'Enter' && (event.isComposing || event.keyCode === 229)) return";
  const [chrome, safari] = [tell(seen.chrome), tell(seen.safari)];
  const problems = [
    chrome && `the Enter that only takes a word of the keyboard ${chrome}. ${LEAVE_OUT}`,
    seen.value !== undefined && seen.value !== word && `"${word}" becomes ${seen.value ? (privacy.screenHidden ? 'another text' : `"${cutText(privacy.clean(seen.value))}"`) : 'nothing'}. Do not change the text between compositionstart and compositionend`,
    safari && `in older versions of Safari, the Enter that only takes a word of the keyboard ${safari}, since event.isComposing is false there by then. ${LEAVE_OUT}`,
  ].filter((line) => line && !step.except?.some((part) => line.includes(part)));
  if (problems.length) throw new Error(`${describe(step)} does not work for people who write Japanese or Chinese:\n${problems.join('\n')}`);
  return { text: `"${word}" was written as on a Japanese keyboard, and Enter only took it` };
}

/** How long a page gets to work with an amount, in milliseconds. Many wait until somebody stops to type. */
const AMOUNT_REST = 350;

/** Types an amount as people in different countries write it, and fails if the page takes it for another one. */
async function checkDecimals(driver, step, { privacy, signal }) {
  const timeout = step.timeout ?? driver.patience ?? DEFAULT_TIMEOUT;
  const target = { ...step, field: 'text' };
  const { found } = await waitForElement(driver, target, { timeout, signal, toTap: true });
  const { x, y } = await approach(driver, target, found);
  await driver.tap(x, y);
  const seen = await driver.tryAmounts({ amounts: AMOUNTS, ...GROUPED, rest: AMOUNT_REST });
  if (!seen) throw new Error(`${describe(step)} takes no text after a tap on it`);
  const { amount, group, language } = seen.field;
  if (!amount) throw new Error(`${describe(step)} has no room for an amount such as ${AMOUNTS[0]}, by its maxlength, min and max`);
  const say = (text) => (privacy.screenHidden ? 'another text' : `"${cutText(privacy.clean(text))}"`);
  const problems = judgeAmounts(seen, say).filter((line) => !step.except?.some((part) => line.includes(part)));
  if (problems.length) throw new Error(`${describe(step)} does not take an amount as people write it:\n${problems.join('\n')}`);
  if (seen.comma && isGrouped({ group, amount, value: seen.comma.value })) return { text: `it takes ${amount}, and shows that a comma stands between thousands, as in ${language}. Put a step such as language: de-DE before this one to try it as people in other countries have it` };
  return { text: seen.comma ? `${amount} and ${amount.replace('.', ',')} are the same amount` : `it takes ${amount}, and the browser itself reads a comma there` };
}

/** Fills the text fields of the page up to their limit and over it, and fails if text is lost without a word or if a counter is wrong. */
async function checkLimits(driver, { except }, { privacy }) {
  await driver.linesAtRest(); // a form can still be on its way
  const { tried, found } = await driver.tryLimits({ most: MOST_TYPED });
  if (!tried) throw new Error('there is no text field here with a counter, and no field for a longer text with a maxlength. Open the form before this step');
  const lines = found.map(({ text, tag, why }) => `field ${text && !privacy.screenHidden ? `"${cutText(privacy.clean(text))}" ` : ''}${privacy.clean(tag)}: ${why}`).filter((line) => !except?.some((part) => line.includes(part)));
  if (lines.length) throw new Error(`the limit of a text does not work as it should:\n${lines.join('\n')}`);
  return { text: `filled ${count(tried, 'field')} over the limit` };
}

/** Types names and mail addresses that real people have, and fails if a field refuses or changes them. */
async function checkNames(driver, { except }, { privacy }) {
  await driver.linesAtRest(); // a form can still be on its way
  const tried = await driver.tryNames({ most: MOST_NAMED });
  if (!tried.length) throw new Error('there is no field here for a name or a mail address. Open the form before this step');
  const say = (text) => (privacy.screenHidden ? 'another text' : `"${cutText(privacy.clean(text))}"`);
  const lines = tried.flatMap(({ text, tag, found }) => namesWrong(found.filter((one) => !except?.includes(one.text)), say).map((line) => `field ${text && !privacy.screenHidden ? `"${cutText(privacy.clean(text))}" ` : ''}${privacy.clean(tag)}: ${line}`)).filter((line) => !except?.some((part) => line.includes(part)));
  if (lines.length) throw new Error(`names and mail addresses that real people have are not taken:\n${lines.join('\n')}`);
  return { text: `${count(tried.length, 'field')} ${tried.length === 1 ? 'takes' : 'take'} the names and mail addresses that real people have` };
}

/** How many fields a made-up text goes into, and how long those who record a page get to send it on, in milliseconds. */
const SNOOP = { most: 8, rest: 4_000 };

/** Types into a form without sending it, and fails if another site gets that, or if a password goes anywhere. */
async function checkSnooping(driver, { except }, { privacy }) {
  await driver.linesAtRest(); // a form can still be on its way
  const { tried, heard, kept } = await driver.overhear(SNOOP);
  if (!tried.length) throw new Error('there is no empty field here for a name, a mail address, a password or a message. Open the form before this step');
  const name = ({ i }) => `${tried[i].field && !privacy.screenHidden ? `"${cutText(privacy.clean(tried[i].field))}" ` : ''}${privacy.clean(tried[i].tag)}`;
  const shape = ({ how }) => (how ? ` as ${how}` : '');
  const place = (address) => privacy.clean(new URL(address).host + new URL(address).pathname);
  const list = (all) => [...new Set(all.map((one) => name(one) + shape(one)))].join(', ');
  const lines = [];
  for (const all of groupBy(heard.filter(({ isOwn }) => !isOwn), ({ address, service }) => service ?? new URL(address).host).values()) {
    const [{ service, address }] = all;
    lines.push(`${service ? `${service} (${place(address)})` : place(address)} gets ${list(all)}`);
  }
  const secrets = heard.filter(({ i, isOwn }) => isOwn && tried[i].kind === 'password');
  for (const all of groupBy(secrets, ({ address }) => place(address)).values()) lines.push(`your own ${place(all[0].address)} gets ${list(all)} while somebody still types`);
  for (const one of kept) lines.push(`${name(one)} stays in ${one.store} as "${cutText(privacy.clean(one.key))}"${shape(one)}, where every script of the page can read it`);
  const problems = lines.filter((line) => !except?.some((part) => line.includes(part)));
  if (problems.length) throw new Error(`what people type goes out before they send it:\n${problems.join('\n')}\nLet such a service leave out fields, and load it after people agreed`);
  return { text: `nobody else gets what is typed into ${count(tried.length, 'field')} before it is sent` };
}

/** How long a page gets to open, and how long its address has to stay the same, in milliseconds. */
const NEW_TAB = { time: 5_000, rest: 600 };

/** Opens something in a new tab and in this one, and fails if people cannot do the first or land somewhere else. */
async function checkNewTab(driver, step, { privacy, signal }) {
  const timeout = step.timeout ?? driver.patience ?? DEFAULT_TIMEOUT;
  const { found } = await waitForElement(driver, step, { timeout, signal, toTap: true });
  const { x, y } = await approach(driver, step, found);
  const { link, from, tab, status, isHere, here } = await driver.tryNewTab(x, y, NEW_TAB);
  const what = describe(step);
  if (link.isForm) throw new Error(`${what} sends a form, so people do not open it in a new tab`);
  if (!here) throw new Error(`a tap on ${what} leads to no other page, so there is nothing to open in a new tab`);
  /** An address as short as it can be and still be told from the page that it was on. */
  const short = (address) => {
    const url = new URL(address);
    return privacy.clean(url.origin === new URL(from).origin ? url.pathname + url.search + url.hash : address);
  };
  const LINK = `Make it a link, such as <a href="${short(here)}">`;
  const problems = [];
  if (!link.isReal) problems.push(link.href === undefined ? `a tap leads to ${short(here)}, and it is no link but a ${privacy.clean(link.tag)}, so Ctrl and a long press offer no new tab. ${LINK}` : `a tap leads to ${short(here)}, and its href is ${link.href === null ? 'missing' : `"${cutText(privacy.clean(link.href))}"`}, so a new tab does not lead there. ${LINK}`);
  else if (isHere) problems.push('with Ctrl it opens in this tab, and not in a new one. Let the browser follow the link if (event.ctrlKey || event.metaKey || event.shiftKey || event.button)');
  else if (!tab) problems.push('with Ctrl no new tab opens. Let the browser follow the link if (event.ctrlKey || event.metaKey || event.shiftKey || event.button)');
  else {
    if (tab !== here) problems.push(`the new tab shows ${short(tab)}, and a tap leads to ${short(here)}`);
    if (status >= 400) problems.push(`the server answers ${status} when ${short(tab)} is opened by its address, as in a new tab`);
  }
  const lines = problems.filter((line) => !step.except?.some((part) => line.includes(part)));
  if (lines.length) throw new Error(`${what} does not open in a new tab as it should:\n${lines.join('\n')}`);
  return { text: `a new tab leads to ${short(here)} as well` };
}

/** Fills in the form as the browser does, and fails if it is then worse off than when somebody types the same. */
async function checkAutofill(driver, { except }, { privacy }) {
  await driver.linesAtRest(); // a form can still be on its way
  const now = await driver.tryAutofill({ most: MOST_TYPED });
  if (!now?.tried.length) throw new Error('there is no field here that a browser fills in, such as a name, an address, a mail address or a password. Open the form before this step');
  const { tried, filled, typed } = now;
  const problems = tried.flatMap(({ i, text, tag, texts }) => {
    const why = judgeField({ value: texts[0], filled: filled.fields[i], typed: typed.fields[i] });
    return why ? [`field ${text && !privacy.screenHidden ? `"${cutText(privacy.clean(text))}" ` : ''}${privacy.clean(tag)} ${privacy.clean(why)}`] : [];
  });
  if (filled.isOff && !typed.isOff) problems.push(`the button ${filled.button && !privacy.screenHidden ? `"${cutText(privacy.clean(filled.button))}" ` : ''}stays off after the browser filled in the form, and is on when somebody types the same`);
  for (const error of new Set(filled.errors)) problems.push(`the page has an error while the browser fills in the form: ${privacy.clean(error)}. Its "keydown" names no key, so event.key is undefined there`);
  const lines = problems.filter((line) => !except?.some((part) => line.includes(part)));
  if (lines.length) throw new Error(`the form does not take what the browser fills in:\n${lines.join('\n')}`);
  return { text: `filled in ${count(tried.length, 'field')}` };
}

/** Fails if a text shows what only a program should see, such as "Hello undefined" or "{{name}}". */
async function checkText(driver, step, { privacy, signal, since }) {
  const until = fadedAt(since);
  let slips;
  for (;;) {
    slips = (await slipsOn(driver)).filter((e) => !step.except?.some((text) => e.text.includes(text) || e.place?.includes(text)));
    if (!slips.length || Date.now() > until) break;
    await sleep(200, signal);
  }
  if (!slips.length) return {};
  const count = slips.length === 1 ? '1 text shows' : `${slips.length} texts show`;
  const lines = slips.map(({ text, place, part, why, at, more }) => {
    const words = privacy.screenHidden ? 'a text' : `"${around(privacy.clean(text), privacy.clean(part))}"`;
    const which = privacy.screenHidden || part === text ? '' : `, "${privacy.clean(part)}"`;
    return `${words}${at ? ` at ${Math.round(at.x)},${Math.round(at.y)}` : ''}${place && !privacy.screenHidden ? ` in ${privacy.clean(place)}` : ''}: ${why}${which}${more ? `, and ${more} more like it` : ''}`;
  });
  const rest = lines.length > MAX_SLIPS ? `\n... and ${lines.length - MAX_SLIPS} more` : '';
  throw new Error(`${count} what only a program should see:\n${lines.slice(0, MAX_SLIPS).join('\n')}${rest}`);
}

/** Does steps of another step. A mistake says in which of them it happened. */
async function doInner(driver, steps, name, { privacy, signal }) {
  for (const step of steps) {
    if (signal?.aborted) throw new CancelledError('cancelled');
    try {
      await runStep(driver, step, { signal });
    } catch (err) {
      err.message = `${name}, ${summarize(shownStep(step, privacy))}: ${err.message}`;
      throw err;
    }
  }
}

/** Switches the language, and fails if texts stay in the first one. */
async function checkTranslation(driver, { steps, except }, { privacy, signal }) {
  /** What the screen says once two looks are the same, or what it says in the end. `isDone` can ask for more looks. */
  const atRest = async (isDone = () => true) => {
    const until = Date.now() + SWITCH_TIME;
    let last = await textsOn(driver);
    for (;;) {
      await sleep(300, signal);
      const now = await textsOn(driver);
      if ((now.texts.length && isSame(last, now) && isDone(now)) || Date.now() > until) return now;
      last = now;
    }
  };
  const passes = (text) => except?.some((part) => text.includes(part));
  const judge = (before, after) => {
    const { missed, unsure, count, changed, lang } = untranslated(before, after);
    return { missed: missed.filter((e) => !passes(e.text) && !passes(e.place ?? '')), unsure: unsure.filter((e) => !passes(e.text)), count, changed, lang: lang && !passes(`<html lang="${lang}">`) ? lang : undefined };
  };
  const before = await atRest();
  if (!before.texts.length) throw new Error('there is no text on the screen to compare. Put this step after the ones that open it');
  await doInner(driver, steps, 'switching the language', { privacy, signal });
  const after = await atRest((now) => {
    const { missed, changed, lang } = judge(before, now);
    return changed > 0 && !missed.length && !lang;
  });
  const { missed, unsure, count, changed, lang } = judge(before, after);
  if (!count) throw new Error('there are no words on the screen after these steps, so there is nothing to compare');
  if (!changed) throw new Error('these steps did not change the language: every text is still the same. Use the steps that switch it, such as a tap on its name or an open with its address');
  const show = (e) => `"${cutText(privacy.clean(e.text))}"`;
  const lines = missed.map((e) =>
    privacy.screenHidden ? `a text at ${Math.round(e.at?.x ?? 0)},${Math.round(e.at?.y ?? 0)}` : `${show(e)}${e.at ? ` at ${Math.round(e.at.x)},${Math.round(e.at.y)}` : ''}${e.place ? ` in ${privacy.clean(e.place)}` : ''}${e.more ? `, and ${e.more} more like it` : ''}`,
  );
  const names = unsure.length && !privacy.screenHidden ? `Also the same, but maybe names: ${unsure.slice(0, MAX_UNSURE).map(show).join(', ')}${unsure.length > MAX_UNSURE ? `, and ${unsure.length - MAX_UNSURE} more` : ''}` : '';
  if (lines.length || lang) {
    const rest = lines.length > MAX_SLIPS ? `\n... and ${lines.length - MAX_SLIPS} more` : '';
    throw new Error(
      [
        lines.length && `${lines.length === 1 ? '1 text' : `${lines.length} texts`} of ${count} stayed in the first language:\n${lines.slice(0, MAX_SLIPS).join('\n')}${rest}`,
        lang && `the page still says that it is in the first language, with <html lang="${privacy.clean(lang)}">. Change that as well, because screen readers and translation tools go by it`,
        names,
      ].filter(Boolean).join('\n'),
    );
  }
  return { text: `${changed} ${changed === 1 ? 'text' : 'texts'} changed${names ? `. ${names}` : ''}` };
}

/** How many links `assertKeepsLanguage` follows, and how long a page has to say nothing new after the switch, in milliseconds. */
const MOST_FOLLOWED = 5;
const SPEAKS_WITHIN = 1_000;

/** Switches the language, and fails if people lose their place or get the old language again. */
async function checkKeptLanguage(driver, { steps, except }, { privacy, signal }) {
  const say = (text) => (privacy.screenHidden ? 'a link' : `"${cutText(privacy.clean(text))}"`);
  const first = await driver.linesAtRest({ least: 300 });
  const start = driver.page.url();
  await doInner(driver, steps, 'switching the language', { privacy, signal });
  const second = await driver.linesAtRest({ least: SPEAKS_WITHIN });
  const end = driver.page.url();
  const { changed, isOld } = speakerOf(first, second);
  if (!changed) throw new Error('these steps did not change the language: every text is still the same. Use the steps that switch it, such as a tap on its name');
  const { home, lost: gone = [] } = lostPlace(start, end);
  const links = linksToFollow(await driver.linksHere(), end, MOST_FOLLOWED);
  await driver.reload();
  const isBack = isOld(await driver.linesAtRest({ least: SPEAKS_WITHIN }));
  const old = [];
  // Once a reload forgets the choice, so does every link.
  if (!isBack && links.length) {
    await driver.beside(async () => {
      for (const link of links) {
        if (signal?.aborted) throw new CancelledError('cancelled');
        const isThere = await driver.open(link.href).then(() => true, () => false);
        if (isThere && isOld(await driver.linesAtRest({ least: 300 }))) old.push(link);
      }
    });
  }
  const where = (address) => privacy.clean(new URL(address).pathname);
  const lines = [
    home && `people were on ${where(start)} and land on the home page, ${where(end)}. Lead to the same page in the other language`,
    gone.length > 0 && `${gone.map((key) => `"${privacy.clean(key)}"`).join(' and ')} is gone from the address, so people lose what they looked at. Keep it when the language changes`,
    isBack && 'after a reload the page is back in the old language. Keep the choice in the address or in a cookie',
    ...old.map(({ name, href }) => `${say(name)} leads to ${where(href)} in the old language`),
  ].filter((line) => line && !except?.some((part) => line.includes(part)));
  if (lines.length) throw new Error(`the choice of the language is not kept:\n${lines.join('\n')}`);
  return { text: `the language stays as chosen after a reload${links.length ? ` and behind ${links.length === 1 ? 'one link' : `${links.length} links`}` : ''}` };
}

/** How long an app may take to bring back what it showed, in milliseconds. */
const KEEP_TIME = 10_000;

/** Fails if an app loses what a person did when the phone is turned, or when Android ends the app in the background. */
async function checkKeeps(driver, { after, except }, { privacy, signal }) {
  if (driver.target === 'browser') return checkTurned(driver, { after, except }, { privacy, signal });
  if (after === 'ended' && driver.target !== 'android') throw new Error('assertKeeps: ended is for Android only. Use assertKeeps: turned');
  const before = await driver.elements();
  if (!before.some((e) => e.text)) throw new Error('there is nothing on the screen that could be lost. Put this step after the ones that open it and fill it in');
  // A text that is kept out of the report would be dots only, which tell nobody what is meant.
  const quote = (text) => (privacy.screenHidden || !text || privacy.clean(text) !== text ? undefined : `"${cutText(text)}"`);
  const say = {
    screen: (_, now) => `another screen shows: ${visibleTexts(now, privacy)}`,
    typed: ({ text, now }) => `${quote(text) ?? 'a text'} is gone from its field${quote(now) ? `, which shows ${quote(now)}` : ''}`,
    ticked: ({ text, state, now }) => `${quote(text) ?? 'a box'} was ${state} and is ${now}`,
  };
  const notes = [];
  const ways = {
    turned: async () => {
      const { width, height } = await driver.screenSize();
      const [now, other] = width > height ? ['landscape', 'portrait'] : ['portrait', 'landscape'];
      try {
        if (!(await driver.rotate(other))) notes.push('this screen does not turn');
      } finally {
        await driver.rotate(now);
      }
    },
    ended: () => driver.background(1_000, { ended: true, signal }),
  };
  const words = { turned: 'once the phone was turned and turned back', ended: 'once Android had ended the app in the background' };
  const done = after ? [after] : driver.target === 'android' ? ['turned', 'ended'] : ['turned'];
  const problems = [];
  for (const way of done) {
    const known = await driver.elements(); // what the way before lost is not lost again
    await ways[way]();
    const until = Date.now() + Math.max(KEEP_TIME, driver.patience ?? 0);
    let now;
    let found;
    do {
      await sleep(300, signal);
      now = await driver.elements();
      found = lost(known, now).map((one) => ({ ...one, line: say[one.kind](one, now) })).filter(({ line }) => !except?.some((part) => line.includes(part)));
    } while (found.length && Date.now() < until);
    if (!found.length) continue;
    problems.push(`${words[way]}:\n${found.map(({ line }) => line).join('\n')}`);
    if (found[0].kind === 'screen') break; // nothing is left to compare
  }
  if (problems.length) throw new Error(`the app loses what the person did ${problems.join('\nand ')}`);
  return notes.length ? { text: notes.join('; ') } : {};
}

/** How long a page gets to draw itself anew. */
const TURN_REST = 600;

/** Turns the phone, or makes the window narrow, and back, and fails if the page loses what the person did. */
async function checkTurned(driver, { after, except }, { privacy, signal }) {
  if (after === 'ended') throw new UsageError('assertKeeps: ended is for Android only. In a browser, use assertKeeps, or assertUnsaved for a page that is loaded again');
  const state = async () => {
    const [{ fields }, dialogs, place] = [await driver.fieldsNow(), await driver.openDialogs(), await driver.placeNow()];
    // Of two fields with one name, each for its own width, the one that shows is the first.
    const seen = {};
    const shown = fields.filter(({ isHidden }) => !isHidden).map((field) => ({ ...field, nth: (seen[`${field.kind} ${field.label}`] = (seen[`${field.kind} ${field.label}`] ?? 0) + 1) }));
    return { address: driver.page.url(), dialogs, place, fields: shown };
  };
  const before = await state();
  const filled = before.fields.filter(({ value, kind }) => (kind === 'box' ? value === 'on' : value.trim()));
  const isDown = before.place.top > before.place.height / 2;
  if (!filled.length && !before.dialogs.length && !isDown) throw new Error('nothing is filled in, ticked or open here that could be lost. Put this step after the ones that do that');
  const say = (text) => (privacy.screenHidden || !text ? 'a field' : `"${cutText(privacy.clean(text))}"`);
  const lostIn = (now) => {
    if (now.address !== before.address) return [`the page is another one: ${privacy.clean(now.address)}`];
    return [
      ...filled.flatMap((field) => {
        const other = fieldLike(field, now.fields);
        if (other && isKept(field.value, other.value)) return [];
        if (!other) return now.isTurned ? [] : [`${say(field.label)} is gone`]; // one that is not shown can still come back
        // What somebody typed stays out of reports.
        return [`${say(field.label)} ${field.kind === 'box' ? 'is not ticked any more' : field.kind === 'choice' ? 'has lost what was chosen' : 'has lost its text'}`];
      }),
      ...(!now.isTurned && before.dialogs.length && !now.dialogs.length ? ['the dialog that was open is closed'] : []),
      // A turned page that fits the screen cannot stay where it was.
      ...(!now.isTurned && isDown && now.place.top < 2 && turned.place.most > before.place.height / 2 ? ['the page is at its start again'] : []),
    ].filter((line) => !except?.some((part) => line.includes(part)));
  };
  let turned;
  await driver.whileTurned(async () => {
    await sleep(TURN_REST, signal);
    turned = { ...(await state()), isTurned: true };
  });
  await sleep(TURN_REST, signal);
  const [there, back] = [lostIn(turned), lostIn(await state())];
  const isPhone = driver.profile.hasTouch;
  const problems = [
    ...(back.length ? [`${isPhone ? 'once the phone was turned and turned back' : 'once the window was made narrow and wide again'}:`, ...back] : []),
    ...(there.length && !back.length ? [`while ${isPhone ? 'the phone is turned' : 'the window has another width'}:`, ...there] : []),
  ];
  if (problems.length) throw new Error(`the page loses what the person did ${problems.join('\n')}\nKeep one form for all widths and change its looks with CSS. A component that is drawn for one width only loses its state`);
  return { text: `${count(filled.length, 'filled-in field')}${before.dialogs.length ? ', the open dialog' : ''} and the place on the page are still there` };
}

/** What to do about a column in the wrong order. */
const ORDER_ADVICE = {
  text: { numbers: 'It is sorted as text. Compare the numbers themselves', dates: 'It is sorted as text. Compare the dates themselves' },
  units: { numbers: 'The units are left out. Compare the full amounts' },
  capitals: { texts: 'Capital letters come before all others, or letters with an accent after them. Compare with localeCompare()' },
};
const SORT_TIME = 3_000;

/** Taps the head of a column, and fails if the column is not in order then. */
async function checkSorting(driver, step, { privacy, signal }) {
  const { found } = await waitForElement(driver, step, { timeout: step.timeout ?? driver.patience, signal, toTap: true });
  const { x, y } = await approach(driver, step, found);
  const judge = (look) => orderOf(look.values, look.language);
  const isDone = (looks) => {
    const orders = looks.slice(1).map(judge);
    return orders.some(({ tooFew, why }, i) => tooFew || (why && looks[i + 1].says)) || (orders.some(({ up }) => up) && orders.some(({ down }) => down));
  };
  const looks = await driver.trySorting(x, y, { timeout: step.timeout ?? SORT_TIME, isDone });
  if (!looks) throw new Error(`${describe(step)} is not the head of a column of a table that the browser knows as one, so screen readers do not know it either. Name a <th> or an element with role="columnheader"`);
  const say = (text) => (privacy.screenHidden ? 'one value' : `"${cutText(privacy.clean(text))}"`);
  const taps = looks.slice(1);
  const orders = taps.map(judge);
  if (orders.some(({ tooFew }) => tooFew)) throw new Error(`the column ${describe(step)} shows fewer than three different values, which are always in some order. Open a page with more rows before this step`);
  const isSame = taps.every((look) => JSON.stringify(look.values) === JSON.stringify(looks[0].values));
  const sorted = orders.filter(({ up, down }) => up || down);
  // A third tap often takes the order away again, and then the head does not say that there is one.
  const wrong = orders.find(({ why }, i) => why && taps[i].says) ?? (sorted.length ? undefined : orders.find(({ why }) => why));
  // A column that was in order before stays so when a tap does something else, such as opening a menu.
  const isStill = isSame && !(sorted.length && taps.some(({ says }) => says));
  const lines = [
    isStill && 'nothing moves after a tap on it',
    !isStill && wrong && (wrong.why === 'empty' ? 'empty cells stand between the others. Put them all at the end' : [`${say(wrong.pair[0])} stands right above ${say(wrong.pair[1])}`, ORDER_ADVICE[wrong.why]?.[wrong.kind]].filter(Boolean).join('. ')),
    !isStill && sorted.length > 0 && !taps.some(({ says }) => says) && 'screen readers do not say that it is sorted. Give its head aria-sort="ascending" or "descending"',
  ].filter(Boolean);
  const problems = lines.filter((line) => !step.except?.some((part) => line.includes(part)));
  if (problems.length) throw new Error(`the column ${describe(step)} does not sort as it should:\n${problems.join('\n')}`);
  const both = orders.some(({ up }) => up) && orders.some(({ down }) => down);
  return { text: `${taps.at(-1).values.length} rows in order${both ? ', both ways' : ''}` };
}

/** Far ahead of Greenwich and far behind it, where a day that passes through Greenwich becomes another one. */
const FAR_ZONES = [['Pacific/Kiritimati', 'far east, 14 hours ahead of Greenwich'], ['Pacific/Pago_Pago', 'far west, 11 hours behind Greenwich']];

/** Picks a day in the calendar of a field, and fails if another one arrives, or if not everybody can pick one. */
async function checkCalendar(driver, step, { privacy, signal }) {
  const timeout = step.timeout ?? driver.patience ?? DEFAULT_TIMEOUT;
  const name = describe(step);
  const say = (text) => (privacy.screenHidden ? 'another date' : `"${cutText(privacy.clean(text))}"`);
  const open = async (time = timeout) => {
    const { found } = await waitForElement(driver, step, { timeout: time, signal, toTap: true });
    const { x, y } = await approach(driver, step, found);
    return driver.calendarOf(x, y, { timeout: Math.min(time, EXPAND_TIME) });
  };
  /** What is wrong with a day after a tap on it. */
  const judge = ({ day, before, after }, where = '') => {
    if (after.value === before.value) return holdsDay(after.value, day) ? [] : [`a tap on ${day} leaves ${after.value ? say(after.value) : 'nothing'} in the field${where}`];
    const was = new Map(before.sent.map((field) => [field.name, field.value]));
    const sent = after.sent.find((field) => field.value !== was.get(field.name) && dateIn(field.value) && dateIn(field.value).day !== day);
    if (!holdsDay(after.value, day)) return [`a tap on ${day} puts ${say(after.value)} into the field${where}`];
    return sent ? [`a tap on ${day} makes the form send ${say(sent.value)} as ${say(sent.name)}${where}`] : [];
  };
  const calendar = await open();
  const lines = [];
  let picked;
  try {
    if (calendar.isNative) throw new Error(`${name} has the calendar of the browser itself, which everybody can use. assertCalendar is for one that the page draws`);
    picked = await calendar.pick();
    if (!picked) throw new Error(`no calendar opens after a tap on ${name}`);
    if (picked.isFull) throw new Error(`the calendar of ${name} shows no day that can be chosen. Open a month that has one before this step`);
    lines.push(...judge(picked));
    const { after, day, other } = picked;
    const next = after.isText && other && holdsDay(after.value, day) ? withDay(after.value, day, other) : undefined;
    // Who can write the date needs no calendar.
    const canWrite = after.isParts || (next !== undefined && holdsDay(await calendar.write(next), other));
    const keys = canWrite ? undefined : await calendar.byKeys();
    if (keys && !keys.isStuck) {
      const instead = next === undefined ? '' : ', and a date that somebody writes into the field is not taken';
      if (keys.noStop) lines.push(`the Tab key does not reach ${name}${instead}. Use a button or a field`);
      else if (!keys.opens) lines.push(`the keyboard does not open the calendar${instead}`);
      else if (!keys.moves) lines.push(`the arrow keys do not go from day to day${instead}`);
      else if (!keys.takes) lines.push(`Enter does not choose the day that the arrow keys lead to${instead}`);
      else if (!holdsDay(keys.value, keys.day) && !lines.length) lines.push(`Enter on ${keys.day} puts ${say(keys.value)} into the field`);
    }
    if ((await calendar.close()) === false) lines.push('Escape does not close the calendar');
  } finally {
    await calendar.end();
  }
  let zones = 0;
  // A day that is wrong here is so everywhere.
  for (const [zone, where] of lines.some((line) => line.startsWith('a tap on')) ? [] : FAR_ZONES) {
    const wrong = await driver.inZone(zone, async () => {
      const there = await open(Math.max(timeout, REACH_TIME)).catch(() => undefined); // it may have needed steps that the reload took back
      if (!there) return undefined;
      try {
        const seen = await there.pick();
        return seen && !seen.isFull ? judge(seen, `, ${where}`) : undefined;
      } finally {
        await there.end();
      }
    });
    if (wrong) zones++;
    lines.push(...(wrong ?? []).map((line) => `${line}. Build the text from getFullYear(), getMonth() and getDate(), and not with toISOString()`));
  }
  const problems = lines.filter((line) => !step.except?.some((part) => line.includes(part)));
  if (problems.length) throw new Error(`the calendar of ${name} is not right:\n${problems.join('\n')}`);
  return { text: `${picked.day} arrives as ${say(picked.after.value)}${zones ? ', also far east and west of Greenwich' : ''}` };
}

/** Moves the knobs of a slider in every way, and fails if one of them does not work or if nobody learns the value. */
async function checkRange(driver, step, { privacy, signal }) {
  const name = describe(step);
  const say = (text) => (privacy.screenHidden ? 'its value' : `"${cutText(privacy.clean(String(text)))}"`);
  const { found } = await waitForElement(driver, step, { timeout: step.timeout ?? driver.patience ?? DEFAULT_TIMEOUT, signal, toTap: true });
  const { x, y } = await approach(driver, step, found);
  const slider = await driver.rangeOf(x, y);
  if (!slider) throw new Error(`there is no slider at ${name}. If it is one, give its knob role="slider", or use <input type="range">`);
  const lines = [];
  const pointer = slider.byFinger ? 'a finger' : 'the mouse';
  const isMoved = (before, after, knob = 0) => before.knobs[knob].said !== after.knobs[knob].said || Math.abs(before.knobs[knob].share - after.knobs[knob].share) > 0.004;
  /** The place on the way up to the next knob that is farthest from where this one is. */
  const away = ({ knobs: [{ share }, next] }) => [0.2, 0.8].map((part) => part * (next && next.share > share ? next.share : 1)).sort((a, b) => Math.abs(b - share) - Math.abs(a - share))[0];
  try {
    const first = await slider.now({ remember: true });
    const [knob] = first.knobs;
    if (knob.isOff) throw new Error(`the slider of ${name} is switched off. Do what switches it on before this step`);
    const goal = away(first);
    const dragged = await slider.drag(0, goal);
    const isDragged = isMoved(first, dragged);
    const isWrongWay = isDragged && (dragged.knobs[0].share - knob.share) * (goal - knob.share) < 0 && Math.abs(dragged.knobs[0].share - knob.share) > 0.05;
    // A page that scrolls takes the finger away after the first pixels.
    const isLost = isDragged && !isWrongWay && Math.abs(dragged.knobs[0].share - knob.share) < Math.abs(goal - knob.share) / 3;
    if (!isDragged || isLost) lines.push(`${pointer} ${isLost ? 'loses the knob on the way' : 'cannot drag the knob'}${slider.byFinger ? '. If the mouse can, give the slider the style touch-action: none and listen for pointer events' : ''}`);
    else if (isWrongWay) lines.push(`the knob goes the other way than ${pointer}`);
    if (isDragged) {
      if (knob.isKnown && knob.said !== undefined && dragged.knobs[0].said === knob.said) lines.push(`screen readers still hear ${say(knob.said)} after the knob was moved. Keep aria-valuenow up to date`);
      else if (dragged.stale !== undefined) lines.push(`the page still says ${say(dragged.stale)} when the slider stands at ${say(dragged.knobs[0].said)}`);
    }
    if (!knob.isKnown) lines.push('screen readers do not learn that it is a slider. Use <input type="range">, or give the knob role="slider" and aria-valuenow');
    else if (knob.said === undefined) lines.push('screen readers do not hear where the slider stands. Give it aria-valuenow');
    else {
      const wrong = [...first.knobs, ...dragged.knobs].find(({ said, min, max }) => Number(said) < min || Number(said) > max);
      if (wrong) lines.push(`the slider says that it stands at ${say(wrong.said)}, which is not between ${say(wrong.min)} and ${say(wrong.max)}`);
    }
    if (knob.isKnown && first.knobs.some((one) => !one.name)) lines.push(`${first.knobs.length > 1 ? 'a knob' : 'the slider'} has no name for screen readers. Give it aria-label`);
    else if (knob.isKnown && first.knobs.length > 1 && new Set(first.knobs.map((one) => one.name)).size < first.knobs.length) lines.push(`screen readers hear ${say(knob.name)} for both knobs. Name them apart, such as "Lowest price" and "Highest price"`);

    // A tap spares the dragging, which not every hand can do.
    const before = await slider.now();
    const takesTap = async () => {
      const tapped = await slider.tap(away(before));
      return tapped.knobs.some((_, i) => isMoved(before, tapped, i));
    };
    // Some pass over the first tap after a finger has dragged.
    if (!isWrongWay && !before.hasOther && !(await takesTap()) && !(await takesTap())) lines.push('only dragging moves the knob, which not every hand can do. Let a tap on the line move it as well');

    let hasKeys = false;
    if (!knob.canFocus) lines.push('the Tab key does not reach the knob. Give it tabindex="0"');
    else {
      const ways = { back: await slider.press(0, 'ArrowLeft'), on: await slider.press(0, 'ArrowRight') };
      hasKeys = Object.values(ways).some((way) => isMoved(way.before, way.after));
      if (!hasKeys) lines.push('the arrow keys do not move the knob');
      else {
        const home = await slider.press(0, 'Home');
        const { said, min, share } = home.after.knobs[0];
        if (!(min === undefined ? share < 0.1 || share > 0.9 : Number(said) === min)) lines.push('the Home key does not take the knob to the start');
        const end = await slider.press(0, 'End');
        if (!isMoved(end.before, end.after)) lines.push('the End key does not take the knob to the end');
        if ([...Object.values(ways), home, end].some((way) => isMoved(way.before, way.after) && way.before.scrolled !== way.after.scrolled)) lines.push('the keys that move the knob scroll the page too. Call preventDefault() for them');
      }
    }

    if (first.knobs.length === 2) {
      if (!hasKeys) await slider.drag(0, 1);
      const [low, high] = (await slider.now()).knobs;
      if (Math.abs(low.share - high.share) < 0.01) {
        const isStuck = ({ knobs }) => knobs.every(({ share }, i) => Math.abs(share - [low, high][i].share) < 0.01);
        if (low.share > 0.9 && isStuck(await slider.drag(0, 0.4))) lines.push(`once both knobs stand at the end, ${pointer} cannot move them apart again. Bring the knob that can still move to the front`);
      } else if (Number(low.said) > Number(high.said)) lines.push(`the knobs get past each other: the lower one then says ${say(low.said)} and the upper one ${say(high.said)}`);
    }
    const problems = lines.filter((line) => !step.except?.some((part) => line.includes(part)));
    if (problems.length) throw new Error(`the slider of ${name} does not work for everybody:\n${problems.join('\n')}`);
    return { text: `moves with ${pointer}, a tap and the keyboard${first.knobs.length > 1 ? `, and its ${first.knobs.length} knobs stay in order` : ''}` };
  } finally {
    await slider.end();
  }
}

/** How long a list gets to show its new order after an entry was dropped, in milliseconds. */
const DROP_TIME = 2_000;
/** How long it gets after the keys, in milliseconds. */
const KEY_MOVE_TIME = 700;
/** How long a page may take to store the new order, in milliseconds. */
const STORE_TIME = 5_000;

/** Drags an entry to the place of another, and fails if the new order is not kept or if not everybody can change it. */
async function checkReorder(driver, step, { privacy, signal }) {
  const timeout = step.timeout ?? driver.patience ?? DEFAULT_TIMEOUT;
  const drop = Math.min(step.timeout ?? DROP_TIME, DROP_TIME);
  const [name, other] = [describe(step), describe(step.to)];
  const names = [step.text, step.to.text].map((text) => (text === undefined ? undefined : String(text).trim()));
  const find = async () => {
    await waitForElement(driver, step, { timeout, signal, toTap: true });
    const { found: target } = await waitForElement(driver, step.to, { timeout, signal });
    const { found } = await waitForElement(driver, step, { timeout, signal, toTap: true });
    return driver.orderAt(center(found), center(target), names);
  };
  const lines = [];
  let list = await find();
  if (!list) throw new Error(`${name} and ${other} are not two entries of one list`);
  try {
    const { before, after, byFinger } = await driver.dragEntry(list, { timeout: drop });
    const isDown = before.at < before.to;
    if (after.copies === 1 && after.at < after.to === isDown) throw new Error(`nothing moves when ${byFinger ? `a finger drags ${name} to ${other}. If a mouse does it, nobody can sort this list on a phone. Else name` : `${name} is dragged to ${other}. Name`} two entries of one list that can be sorted, or what it is dragged by`);
    if (after.copies !== 1 || after.count !== before.count) lines.push(after.copies ? `after the drop the list shows ${name} ${after.copies} times` : `after the drop ${name} is gone`);
    for (const until = Date.now() + STORE_TIME; driver.loading() && Date.now() < until; ) await sleep(100, signal);
    await sleep(GONE_REST, signal); // some wait a moment before they store it
    await list.end();
    await driver.reload();
    list = await find();
    if (!list) throw new Error(`after a reload ${name} and ${other} are not in one list any more`);
    const again = await list.now();
    if (again.at < again.to === isDown) lines.push('after a reload the old order is back. Store the new one when something is dropped');
    if ((await driver.scrollOverEntries(list)) === false) lines.push('a finger that scrolls down over the list does not move the page. Give the entries a handle, or let them move only after a long press');
    const { byKey, buttons, hasMenu, canFocus } = await driver.moveByKeys(list, { timeout: KEY_MOVE_TIME });
    if (!byKey && !buttons.length && !hasMenu) lines.push(`${canFocus ? `the keyboard does not move ${name}, neither with the space bar or Enter and the arrow keys nor with Alt and the arrow keys` : `the keyboard reaches nothing that moves ${name}`}, and it has no button for that. Add buttons such as "Move up", or let the arrow keys move it`);
    const problems = lines.filter((line) => !step.except?.some((part) => line.includes(part)));
    if (problems.length) throw new Error(`not everybody can sort the list of ${name}, or it does not last:\n${problems.join('\n')}`);
    return { text: `moves ${isDown ? 'behind' : 'before'} ${other}${byKey ? ', and back with the keyboard' : ''}` };
  } finally {
    await list?.end();
  }
}

/** Taps a button for a CSV or Excel file, and fails if the file does not hold what the table on the page shows. */
async function checkExport(driver, step, { privacy, signal }) {
  const { found } = await waitForElement(driver, step, { timeout: step.timeout ?? driver.patience ?? DEFAULT_TIMEOUT, signal, toTap: true });
  const { x, y } = await approach(driver, step, found);
  const page = await driver.tablesShown();
  const file = await driver.download(x, y, { timeout: step.timeout });
  if (!file.content.length) throw new Error(`the file "${file.name}" is empty`);
  const { problems = [], isOther, read, shown } = judgeExport(file, page);
  if (isOther) throw new Error(`"${file.name}" is no CSV or Excel file, and assertExports reads no other. Use download to see that it comes`);
  const say = (text) => (privacy.screenHidden ? 'a value' : `"${cutText(privacy.clean(text.replace(/\s+/g, ' ').trim()))}"`);
  const more = (number) => (number > 1 ? ` (and ${number - 1} more)` : '');
  const SAY = {
    page: () => 'it holds a web page and no table, such as a sign-in or an error. Answer with the file, or with an error status',
    open: ({ line }) => `the quote in line ${line} never ends, so everything after it is one cell. Write a quote inside a cell twice`,
    empty: () => 'it holds no rows',
    torn: ({ line, cells, width, count, mark }) => `line ${line}${more(count)} has ${cells} cells under ${width} heads, so a cell was cut at a "${mark === '\t' ? 'tab' : mark}" of its own. Put such cells in quotes`,
    formula: ({ line, cell, count }) => `a spreadsheet runs ${say(cell)} in line ${line}${more(count)} as a formula, which people can put there to attack others. Put a ' in front of it`,
    old: ({ text }) => `it is not written in UTF-8${text ? `, so ${say(text)} breaks in many programs` : ''}`,
    unmarked: ({ text, as }) => `Excel shows ${say(as)} for ${say(text)}. Begin the file with a byte order mark (U+FEFF)`,
    mangled: ({ text, as }) => `it says ${say(as)} for ${say(text)}, which was written in UTF-8 twice`,
    escaped: ({ text, as }) => `it says ${say(as)} for ${say(text)}. Write the text as it is, without the signs of HTML`,
    other: () => 'it holds nothing of what the table on the page shows',
    missing: ({ texts, of }) => `it lacks ${texts.slice(0, 3).map(say).join(', ')}${texts.length > 3 ? ` and ${texts.length - 3} more` : ''} of the ${count(of, 'row')} on the page`,
    differs: ({ row, head, text, as, count: wrong }) => `for ${say(row)} it says ${as ? say(as) : 'nothing'} under ${say(head)} where the page shows ${say(text)}${wrong > 1 ? `, and ${wrong - 1} more differ there` : ''}`,
    'page only': ({ count: rows }) => `it holds only the ${count(rows, 'row')} of this page, although there are more`,
    fewer: ({ count: rows, total }) => `it holds ${count(rows, 'row')}, and the page says that there are ${total}`,
    text: ({ head, as, count: cells }) => `Excel cannot add up ${say(head)}, since ${say(as)}${more(cells)} is a text there. Write a number, and give the cell a format`,
    name: ({ end }) => `its name does not end in ${end}, so computers do not know what opens it`,
  };
  const lines = problems.map((one) => SAY[one.why](one)).filter((line) => !step.except?.some((part) => line.includes(part)));
  if (lines.length) throw new Error(`the file "${file.name}" is not what the page shows:\n${lines.join('\n')}`);
  return { text: `"${file.name}" holds ${count(read, 'row')}${shown === undefined ? ', with no table on the page to compare' : `, with all ${shown} of the page`}` };
}

/** How long a search field may wait for the end of the typing before it searches, in milliseconds. */
const SEARCH_DELAY = 1_000;

/** Types into a field with suggestions, and fails if one cannot be chosen in every way, or if the choice is lost. */
async function checkPicks(driver, { text, into, option, timeout = driver.patience ?? DEFAULT_TIMEOUT, except }, { privacy, signal }) {
  const start = driver.page.url();
  const typed = String(text);
  const say = (words) => (privacy.screenHidden ? 'a suggestion' : `"${cutText(privacy.clean(words))}"`);
  let isOpen = true;
  let place;
  /** Type into the field, and do `work` once the suggestions are there, with the one that is meant. */
  const suggest = async (work) => {
    if (!isOpen) await driver.open(start);
    isOpen = true;
    const { found } = await waitForElement(driver, { action: 'tap', field: 'text', ...into }, { timeout, signal, toTap: true });
    // A label can float up to the edge of its field once somebody is in it.
    place ??= await approach(driver, { field: 'text', ...into }, found);
    const { x, y } = place;
    return driver.watchPicks([x, y], async (look) => {
      await driver.tap(x, y);
      await driver.clear({ toType: true, text: typed });
      await driver.type(typed);
      let now;
      let pick;
      for (const until = Date.now() + timeout; ; await sleep(100, signal)) {
        now = await look();
        pick = pickOf(now.options, { typed, option: option === undefined ? undefined : String(option) });
        if (pick || Date.now() > until || now.hasLeft) break;
      }
      if (!pick) {
        if (now.isNative) throw new UsageError(`the browser itself draws the suggestions of ${describe(into)}, and lets the keyboard choose. There is nothing to check`);
        throw new Error(now.options.length ? `the suggestions for "${typed}" are ${now.options.slice(0, 5).map((one) => say(one.text)).join(', ')}, and not "${option ?? typed}"` : `nothing is suggested when "${typed}" is typed into ${describe(into)}`);
      }
      // Some come twice, first from what the page has and then from the server.
      await sleep(PICK_REST, signal);
      now = await look();
      pick = pickOf(now.options, { typed, option: option === undefined ? undefined : String(option) }) ?? pick;
      return work({ look, now, pick });
    });
  };
  const settle = async (look, isOver) => {
    let now;
    for (const until = Date.now() + PICK_REST * 4; ; ) {
      await sleep(100, signal);
      now = await look();
      if (now.hasLeft || isOver(now) || Date.now() > until) break;
    }
    if (now.hasLeft) isOpen = false;
    return now;
  };
  const lines = [];

  await suggest(async ({ look }) => {
    await driver.key('escape');
    const after = await settle(look, (one) => !one.options.length);
    if (after.options.length) lines.push('Escape does not close the suggestions, which lie over what comes next');
  });

  let isOnly = false;
  await suggest(async ({ look, now, pick: wanted }) => {
    // Another one than the keyboard chooses afterwards, because some lists take a choice back when it is chosen again.
    const pick = now.options.find((one) => one.text !== wanted.text) ?? wanted;
    isOnly = pick === wanted;
    await driver.tap(pick.x, pick.y);
    const after = await settle(look, (one) => isPicked(one, { pick: pick.text, typed }));
    if (after.hasLeft) return;
    if (!isPicked(after, { pick: pick.text, typed })) return void lines.push(`a tap on ${say(pick.text)} does not take it`);
    await driver.key('tab');
    await sleep(PICK_REST * 2, signal);
    const later = await look();
    if (later.hasLeft) return void (isOpen = false);
    if (!isPicked(later, { pick: pick.text, typed })) lines.push(`${say(pick.text)} is gone again when the person goes on to the next field`);
    else if (later.options.length) lines.push('the suggestions stay open when the person goes on to the next field');
  });

  const choose = () => suggest(async ({ look, now, pick }) => {
    let key = 'down';
    let isSaid = now.isSaid && pick.isActive;
    let marked = now;
    const isMarked = () => marked.options.some((one) => one.isActive && one.text === pick.text);
    const nth = now.options.findIndex((one) => one.text === pick.text);
    for (let i = 0; i < MOST_PICKS && !isMarked() && !marked.hasLeft && (i <= nth || marked.isSaid); i++) {
      const before = marked.options.find((one) => one.isActive)?.text;
      await driver.key(key);
      await sleep(60, signal);
      marked = await look();
      // Some begin at the choice from before, and end at the last one.
      if (before && before === marked.options.find((one) => one.isActive)?.text) key = 'up';
    }
    isSaid ||= isMarked();
    await driver.key('enter');
    const after = await settle(look, (one) => isPicked(one, { pick: pick.text, typed }) || one.sent);
    if (after.hasLeft) return { pick };
    if (after.sent) lines.push(`Enter sends the form, and does not take ${say(pick.text)}, which the arrow key leads to. Keep the form from being sent while the suggestions are open`);
    else if (!isPicked(after, { pick: pick.text, typed })) lines.push(`the arrow keys and Enter do not take ${say(pick.text)}, so nobody can choose without a mouse or a finger`);
    else if (!isSaid) lines.push(`screen readers do not say which suggestion the arrow keys lead to. Give the field role="combobox" and aria-activedescendant, and each suggestion role="option"`);
    return { pick };
  });
  const found = lines.length;
  let first = await choose();
  if (isOnly && lines.length > found && driver.page.url() === start) {
    lines.length = found;
    isOpen = false;
    first = await choose();
  }

  const problems = lines.filter((line) => !except?.some((part) => line.includes(part)));
  if (problems.length) throw new Error(`the suggestions in ${describe(into)} are not right:\n${problems.join('\n')}`);
  return { text: `${say(first.pick.text)} can be chosen with the keyboard and with a tap` };
}

/** How long suggestions may take to come to rest, in milliseconds, and how often the arrow key is pressed at most. */
const PICK_REST = 300;
const MOST_PICKS = 30;

/** Searches for something in the ways that people write it, for something that is nowhere, and for a bracket. */
async function checkSearch(driver, { text, into, timeout, except }, { privacy, signal }) {
  const start = driver.page.url();
  const before = await driver.linesAtRest();
  let needsEnter = false;
  let isOpen = false;
  /** Type into the field, search, and tell what the page shows then. */
  const search = async (typed) => {
    if (needsEnter) {
      await driver.open(start);
      isOpen = false;
    }
    const isKept = isOpen && (await driver.clear({ toType: true, text: typed }).then(() => true, () => false));
    if (isKept) await driver.type(typed);
    else await runStep(driver, { action: 'type', text: typed, into, reveal: true, ...(timeout !== undefined && { timeout }) }, { signal });
    isOpen = true;
    if (needsEnter) await driver.key('enter');
    return driver.linesAtRest({ least: SEARCH_DELAY });
  };
  const isSame = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  let hits = await search(text);
  if (isSame(hits, before)) {
    needsEnter = true;
    await driver.key('enter');
    hits = await driver.linesAtRest({ least: SEARCH_DELAY });
    if (isSame(hits, before)) throw new Error(`nothing changes when "${text}" is typed into ${describe(into)}, and nothing after the Enter key`);
  }
  const nowhere = await search(NOWHERE);
  const found = foundLines(text, hits, nowhere);
  if (!found.length) throw new Error(`the search does not find "${text}", or shows the same for anything else. Name something that it finds`);
  const say = (line) => (privacy.screenHidden ? 'an entry' : `"${cutText(privacy.clean(line))}"`);
  const lines = [];
  for (const { typed, how } of waysToWrite(text)) {
    const shown = moreOf(found, await search(typed), nowhere);
    const missing = found.filter((line) => !shown.includes(line));
    if (missing.length === found.length) lines.push(`"${text}" is not found ${how}`);
    else if (missing.length) lines.push(`"${text}" ${how} finds ${found.length - missing.length} of ${count(found.length, 'entry', 'entries')}, and not ${say(missing[0])}`);
  }
  let empty = before;
  if (!needsEnter) {
    await driver.clear();
    const now = await driver.linesAtRest({ least: SEARCH_DELAY });
    empty = now; // a site can keep the search of the last visit, and `before` shows that one then
    const hidden = before.filter((line) => !nowhere.includes(line));
    // What counts or tells the time is another one now.
    const lost = hidden.filter((line) => !now.includes(line) && !/^\W*\d/.test(line));
    const left = moreOf(found, now, before);
    // A short message that went by meanwhile is no entry.
    if (lost.length && lost.length >= hidden.length / 2) lines.push(`when the field is empty again, ${say(lost[0])}${lost.length > 1 ? ` and ${lost.length - 1} more` : ''} from before the search ${lost.length > 1 ? 'do' : 'does'} not come back`);
    else if (left.length) lines.push(`when the field is empty again, ${say(left[0])} still shows as a result`);
  }
  if (!saysNothingFound(nowhere, { before, empty, hits })) lines.push('nothing says so when there is no result');
  const error = await driver.errorDuring(() => search('('));
  if (error) lines.push(`"(" breaks the search: ${privacy.clean(error)}`);
  // Some pages keep the search for the next visit.
  if (await driver.clear().then(() => true, () => false)) {
    if (needsEnter) await driver.key('enter');
    await driver.linesAtRest({ least: SEARCH_DELAY });
  }
  const problems = lines.filter((line) => !except?.some((part) => line.includes(part)));
  if (problems.length) throw new Error(`the search in ${describe(into)} is not right:\n${problems.join('\n')}`);
  return { text: `finds ${count(found.length, 'entry', 'entries')} for "${text}" in ${count(waysToWrite(text).length + 1, 'way')} of writing it` };
}

const PAGE_CHANGE_TIME = 3_000;
const MOST_LIST_PAGES = 10;

const MOST_SUGGESTING = 2;
/** Letters that stand in most lists, one after the other, and how long to wait for what they bring, in milliseconds. */
const COMMON_LETTERS = ['a', 'an', 'e', 'in'];
const SUGGESTING_TIME = 1_500;

/** The letters that bring something in a field with suggestions, or nothing if it suggests nothing. */
async function suggestedIn(driver, into, { signal }) {
  const field = { action: 'tap', field: 'text', exact: true, ...(typeof into === 'string' ? { text: into } : into) };
  const [found] = matchElements(await driver.elements(), field);
  if (!found) return undefined;
  const { x, y } = aimAt(found);
  return driver.watchPicks([x, y], async (look) => {
    await driver.tap(x, y);
    for (const typed of COMMON_LETTERS) {
      await driver.clear({ toType: true, text: typed });
      await driver.type(typed);
      for (const until = Date.now() + SUGGESTING_TIME; Date.now() < until; ) {
        await sleep(200, signal);
        const text = lettersToType(pickOf((await look()).options, { typed })?.text);
        if (text) return text;
      }
    }
    return undefined;
  });
}

/** Tries the steps that fit what is on the page, and says which of them could be a test from now on. */
async function suggest(driver, step, { signal }) {
  await driver.holdBack(!step.send);
  const address = driver.page.url();
  const open = (to) =>
    driver.letThrough(async () => {
      for (const one of opening(to)) await runStep(driver, normalizeStep(one), { signal });
      await driver.linesAtRest();
    });
  try {
    return await suggestSteps(step, {
      address,
      engine: driver.engine,
      look: async () => {
        const here = { ...(await driver.whatIsHere()), sums: sumsIn((await driver.textsNow()) ?? { texts: [] }) };
        if (driver.profile.hasTouch) here.hovers = []; // no mouse
        const picks = [];
        for (const into of step.without?.includes('assertPicks') ? [] : here.suggesting.slice(0, MOST_SUGGESTING)) {
          const text = await suggestedIn(driver, into, { signal });
          if (text) picks.push({ into, text });
          await open(address);
        }
        return { ...here, picks };
      },
      open,
      reach: (place) => scrollToElement(driver, place, { timeout: REACH_TIME, signal }).then((swipes) => swipes > 0, () => signal?.throwIfAborted()),
      run: (one) => runStep(driver, normalizeStep(one), { signal }),
      heldBack: () => driver.heldBack().length,
      signal,
    });
  } finally {
    await driver.holdBack(false).catch(() => {});
  }
}

/** Goes through a list, and fails if entries come twice or never, or if its button leads nowhere. */
async function checkPages(driver, step, { privacy, signal }) {
  let point;
  if (isNamed(step)) {
    const { action: _, pages: __, except: ___, timeout: ____, ...target } = step;
    // It mostly stands below the list.
    if (!matchElements(await driver.elements(), step).length) await runStep(driver, { ...target, action: 'scrollTo' }, { signal });
    const { found } = await waitForElement(driver, step, { timeout: step.timeout ?? driver.patience, signal, toTap: true });
    const { x, y } = await approach(driver, step, found);
    point = [x, y];
  }
  const { looks, end } = await driver.turnPages(point, { timeout: step.timeout ?? PAGE_CHANGE_TIME, most: step.pages ?? MOST_LIST_PAGES });
  if (!looks.length) throw new Error(point ? `no list changes after a tap on ${describe(step)}` : 'no list gets longer at the end of the page. If a button leads to more entries, name it, as in assertPages: Next');
  if (!looks[0].entries.length) throw new Error('the list was not found again after its first page');
  const { twice, shown, total } = judgePages(looks);
  const say = (text) => (privacy.screenHidden ? 'an entry' : `"${cutText(privacy.clean(text))}"`);
  const isOver = end !== 'most';
  const lines = [
    ...twice.slice(0, MOST_TWICE).map(({ text, pages: [first, again] }) => `${say(text)} stands on page ${first} and again on page ${again}`),
    twice.length > MOST_TWICE && `${twice.length - MOST_TWICE} more entries come twice`,
    isOver && total > shown && `the page counts ${total} entries, but only ${shown} different ones show`,
    end === 'empty' && `after page ${looks.length}, ${describe(step)} leads to a page without entries`,
    end === 'again' && `after page ${looks.length}, ${describe(step)} leads back to a page that was there before`,
    end === 'still' && point && `on page ${looks.length}, the last one, ${describe(step)} can still be tapped and nothing changes`,
  ].filter(Boolean);
  const problems = lines.filter((line) => !step.except?.some((part) => line.includes(part)));
  if (problems.length) {
    const advice = problems.some((line) => / again on page | come twice/.test(line)) ? '\nEntries come twice if the order is not the same for every page, so sort by something that no two share, such as the id, as well. They also do if a new one moves the others on: ask for those after the last one instead of by number' : '';
    throw new Error(`the list is not right:\n${problems.join('\n')}${advice}`);
  }
  return { text: `${count(shown, 'entry', 'entries')} on ${count(looks.length, 'page')}${isOver ? '' : ', and there are more'}` };
}
const MOST_TWICE = 5;

/** How long `assertAddsUp` waits for a total that a server works out, in milliseconds. */
const SUM_TIME = 5_000;

/** Fails if a total is not the sum of its amounts. */
async function checkSum(driver, step, { privacy, signal }) {
  const until = Date.now() + (step.timeout ?? SUM_TIME);
  for (;; await sleep(200, signal)) {
    const look = await driver.textsNow({ list: step.of.list });
    const isLast = Date.now() >= until;
    if (!look) {
      if (isLast) throw new Error('the page did not stop loading');
      continue;
    }
    const { lacks, total, parts } = partsOfSum(look, step);
    const judged = !lacks && judgeSum({ total, parts }, look.language, step.offBy);
    if (judged?.isRight && !judged.currencies.length) return { text: privacy.screenHidden ? 'the total is right' : privacy.clean(`${written(parts)} = ${total.shown}`) };
    if (!isLast) continue;
    if (lacks) throw new Error(privacy.clean(lacks));
    if (privacy.screenHidden) throw new Error(`the amounts do not add up to "${step.text}"`);
    if (judged.currencies.length) throw new Error(privacy.clean(`"${step.text}" adds up amounts of more than one currency: ${judged.currencies.join(' and ')}\n${written(parts)} = ${total.shown}`));
    if (!judged.sum) throw new Error(privacy.clean(`these amounts are not written in the same way, so they cannot be added up: ${[...parts.map(({ amount }) => amount.shown), total.shown].join(', ')}`));
    const advice = judged.isRounding ? '\nEach amount seems to be rounded on its own. Round once and add up what shows, or allow it with offBy' : '';
    throw new Error(privacy.clean(`the amounts do not add up to "${step.text}":\n${written(parts)} = ${judged.sum}, but "${step.text}" shows ${total.shown}, which is ${judged.off} too ${judged.isMore ? 'much' : 'little'}${advice}`));
  }
}

/** Chooses a filter, and fails if entries show that do not fit it, or if fitting ones are gone. */
async function checkFilters(driver, step, { privacy, signal }) {
  const change = await driver.listChange(() => doInner(driver, step.steps, 'the filter', { privacy, signal }), { timeout: step.timeout ?? PAGE_CHANGE_TIME });
  if (!change?.before.length) throw new Error('no list on the page changes with these steps. Open the page that shows the list, without the filter, before this step');
  const { wrong, missing, hasMore } = judgeFilter(change, step.shows);
  const say = (text) => (privacy.screenHidden ? 'an entry' : `"${cutText(privacy.clean(text))}"`);
  const wanted = step.shows.map((text) => `"${privacy.clean(text)}"`).join(' or ');
  const some = (entries, line, more) => [...entries.slice(0, MOST_TWICE).map(({ text }) => line(say(text))), ...(entries.length > MOST_TWICE ? [`${entries.length - MOST_TWICE} more ${more}`] : [])];
  const lines = [
    ...some(wrong, (name) => `${name} shows, and does not hold ${wanted}`, 'show and do not hold it'),
    ...some(missing, (name) => `${name} holds ${wanted}, showed before, and is gone`, 'are gone'),
    ...(!change.after.length && !missing.length ? ['no entry shows any more. If the list was on a later page, go back to the first one when a filter is chosen'] : []),
  ];
  const problems = lines.filter((line) => !step.except?.some((part) => line.includes(part)));
  const isOther = wrong.length > change.after.length / 2 || !change.after.length;
  if (problems.length) throw new Error(`the filter is not right:\n${problems.join('\n')}${isOther && wrong.length ? '\nAs most entries do not hold it, check first whether they show it, and whether these steps choose this filter' : ''}`);
  return { text: `${change.after.length < change.before.length ? `${change.after.length} of ${count(change.before.length, 'entry', 'entries')}` : count(change.after.length, 'entry', 'entries')} ${change.after.length === 1 ? 'shows, and it holds' : 'show, and all hold'} ${wanted}${hasMore ? '. The list goes on, so entries that are missing were not looked for' : ''}` };
}

/** Sends a form that is filled in wrongly, and fails if people do not learn what is wrong, or have to type all again. */
async function checkExplains(driver, step, { privacy, signal }) {
  const timeout = step.timeout ?? driver.patience ?? DEFAULT_TIMEOUT;
  const { found } = await waitForElement(driver, step, { timeout, signal, toTap: true });
  const { x, y } = await approach(driver, step, found);
  const { fields, refused, isNew, isGone, messages = [], earlier = [], marked = [], emptied = [], focused } = await driver.tryForm(x, y, { timeout });
  if (!fields) throw new Error(`no field belongs to ${describe(step)}. Name the button that sends a form`);
  const say = (text) => (privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(text))}"`);
  if (isGone && !refused) throw new Error(`the page took the form, so it had nothing to explain. Leave a field empty or fill in something wrong before this step`);
  const inSight = messages.filter(({ side }) => !side);
  const lines = refused
    ? [refused.isHidden && `the browser refuses the form because of ${say(refused.text)}, which is hidden, so it says nothing and the button seems to be broken. Take "required" off fields that do not show`]
    : [
        !messages.length && !earlier.length && (marked.length ? `it marks ${marked.slice(0, MAX_MISFITS).map(say).join(', ')}, but no text says what is wrong` : `nothing says what is wrong. ${whyNothing(found)}`),
        messages.length > 0 && !inSight.length && `${say(messages[0].text)} is ${messages[0].side} the edge of the screen, so nobody sees it. Move the focus to the first field that is wrong`,
        // A new page is read from its start.
        messages.length > 0 && !isNew && !messages.some(({ isHeard }) => isHeard) && (focused
          ? `the focus goes to ${say(focused)}, but screen readers do not say ${say(messages[0].text)} there. Point aria-describedby of the field at it`
          : `screen readers do not say ${say(messages[0].text)}. Move the focus to the first field that is wrong, or give the message role="alert"`),
        ...messages.filter(({ field, isTied }) => field && !isTied && field !== focused).slice(0, MAX_MISFITS).map(({ text, field }) => `a screen reader at the field ${say(field)} does not say ${say(text)}. Point aria-describedby of the field at it`),
      ];
  lines.push(...emptied.slice(0, MAX_MISFITS).map((label) => `${say(label)} is empty again, so people have to fill it in once more`));
  const problems = lines.filter((line) => line && !step.except?.some((part) => line.includes(part)));
  if (problems.length) throw new Error(`the form that ${describe(step)} sends does not explain to everybody what is wrong:\n${problems.join('\n')}`);
  const [first] = refused ? [refused.message] : [...messages.map(({ text }) => text), ...earlier];
  return { text: `${refused ? 'the browser' : 'the page'} says ${first ? say(first) : 'what is wrong'}` };
}

/** How long a message waits for people who read it, in milliseconds: to notice it, for each of its words, and if it holds a button. */
const NOTICE_TIME = 1_000;
const WORD_TIME = 300;
const BUTTON_TIME = 5_000;
const MOST_READING = 10_000;
/** How long after the first message others count as well, in milliseconds. */
const MESSAGE_REST = 800;

/** How long a tooltip or a menu may take to come, in milliseconds. */
const HOVER_TIME = 2_000;
/** How long something may take to open or to close, in milliseconds. */
const EXPAND_TIME = 2_000;
/** How long a switch gets to turn, in milliseconds. */
const SWITCH_WAIT = 2_000;

/** Points at something, and fails if what comes up is not for everybody. */
async function checkHover(driver, step, { privacy, signal }) {
  if (driver.profile.hasTouch) throw new Error('a phone has no mouse to point with. Use a desktop such as "Desktop Chrome"');
  const { found } = await waitForElement(driver, step, { timeout: step.timeout ?? driver.patience ?? DEFAULT_TIMEOUT, signal });
  const say = (text) => (privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(text))}"`);
  const { x, y } = aimAt(found);
  const { title, text, flashes, beyond, stays, closes, hasStop, focuses } = await driver.tryHover(x, y, { timeout: step.timeout ?? HOVER_TIME });
  const name = describe(step);
  const lines = text
    ? [
      beyond.length && `${say(text)} goes over the ${beyond.join(' and the ')} edge of the window`,
      !stays && `${say(text)} is gone when the pointer goes to it, so nobody can use it, or read it with an enlarged screen. Keep it while the pointer is over it, leave no gap, and wait a moment before it closes`,
      !closes && `Escape does not close ${say(text)}, which lies over other words`,
      !focuses && `${say(text)} never comes for people without a mouse: ${hasStop ? 'show it on focus too' : `the Tab key does not reach ${name}. Use a button`}`,
    ]
    : flashes
      ? [`what comes up is gone again at once while the pointer stays on ${name}`]
      : title
        ? [`${say(title)} stands only in a title attribute, which people on a phone or without a mouse never see. Show it as a text`]
        : undefined;
  if (!lines) throw new Error(`nothing comes up when the pointer is on ${name}`);
  const problems = lines.filter((line) => line && !step.except?.some((part) => line.includes(part)));
  if (problems.length) throw new Error(`what comes up when the pointer is on ${name} is not for everybody:\n${problems.join('\n')}`);
  return { text: text ? `${say(text)} comes up` : 'nothing else comes up' };
}

/** Switches between tabs, and fails if not everybody can, or if something is lost on the way. */
async function checkSlides(driver, step, { privacy, signal }) {
  const { found } = await waitForElement(driver, step, { timeout: step.timeout ?? driver.patience ?? DEFAULT_TIMEOUT, signal, toTap: true });
  const { x, y } = await approach(driver, step, found);
  const say = (text) => (privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(text))}"`);
  const button = describe(step);
  const seen = await driver.trySlides(x, y, { timeout: step.timeout ?? EXPAND_TIME });
  if (!seen) throw new Error(`no other slide shows after a tap on ${button}. ${whyNothing(found)}`);
  const { hasStop, byKey, byFinger, letsScroll, moves, canPause, lost } = seen;
  const lines = [
    moves && !canPause && 'it moves by itself, and has no button that stops it. Give it one that is called "Pause", or let people turn it themselves',
    !hasStop ? `the Tab key does not reach ${button}. Use a button` : !byKey && `neither Enter nor the space bar turns it with ${button}`,
    byFinger === false && 'a finger that swipes over it does not turn it',
    letsScroll === false && 'a finger that scrolls down over it does not move the page. Give it touch-action: pan-y',
    lost.length && `Tab leads to ${lost.slice(0, MAX_MISFITS).map(say).join(', ')}${lost.length > MAX_MISFITS ? ` and ${lost.length - MAX_MISFITS} more` : ''} on slides that nobody sees. Give them inert or visibility: hidden while they are out of sight`,
  ].filter(Boolean);
  const problems = lines.filter((line) => !step.except?.some((part) => line.includes(part)));
  if (problems.length) throw new Error(`the carousel that ${button} turns does not work for everybody:\n${problems.join('\n')}`);
  return { text: `turns with ${button}${byFinger ? ', the keyboard and a finger' : ' and the keyboard'}` };
}

async function checkMenu(driver, step, { privacy, signal }) {
  const { found } = await waitForElement(driver, step, { timeout: step.timeout ?? driver.patience ?? DEFAULT_TIMEOUT, signal, toTap: true });
  const { x, y } = await approach(driver, step, found);
  const say = (text) => (privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(text))}"`);
  const seen = await driver.tryMenu(x, y, { timeout: step.timeout ?? EXPAND_TIME });
  if (!seen) throw new Error(`no menu opens after a tap on ${describe(step)}. ${whyNothing(found)}`);
  const { open, hasStop, closesOutside, opensByKey, byKey, reaches, leaves, closes, end } = seen;
  if (open.isDialog) throw new Error(`${describe(step)} opens a dialog and no menu. Use assertDialog for it`);
  const [beyond, covered] = [open.hidden.filter(({ by }) => by === 'edge'), open.hidden.filter(({ by }) => by !== 'edge')];
  const hears = byKey && (byKey.says === true || (byKey.isList && byKey.place === 'menu'));
  const lines = [
    beyond.length && `${say(beyond[0].text)}${beyond.length > 1 ? ` and ${beyond.length - 1} more` : ''} ${beyond.length > 1 ? 'are' : 'is'} over the edge of the screen, and nothing scrolls there`,
    covered.length && `${say(covered[0].by)} lies over ${say(covered[0].text)}${covered.length > 1 ? ` and ${covered.length - 1} more` : ''}. Give the menu a higher z-index, or put it at the end of the page`,
    closesOutside === false && 'a tap beside it does not close it',
    !hasStop ? `the Tab key does not reach ${describe(step)}, so nobody can open it without a mouse or a finger. Use a button` : opensByKey === false && 'neither Enter, the space bar nor the arrow key opens it',
    opensByKey && !hears && `screen readers do not hear that it is open${byKey.says === false ? ': aria-expanded stays false' : '. Give the button aria-expanded'}`,
    opensByKey && !reaches && (byKey.isList ? `the arrow keys do not go through its entries, as screen readers promise for role="${byKey.role}"` : `Tab does not go into it${leaves ? `, but to ${leaves === 'nothing' ? 'the end of the page' : say(leaves)}` : ''}. Put the menu right after the button in the page, or move the focus into it`),
    opensByKey && closes === false && 'Escape does not close it',
    closes && end.place !== 'button' && !end.isGone && `once Escape has closed it, the focus is ${end.place === 'nowhere' ? 'lost' : `on ${say(end.on)}`} and not back on ${describe(step)}`,
  ].filter(Boolean);
  const problems = lines.filter((line) => !step.except?.some((part) => line.includes(part)));
  if (problems.length) throw new Error(`the menu that ${describe(step)} opens does not work for everybody:\n${problems.join('\n')}`);
  return { text: `a menu of ${open.items.length} opened and closed` };
}

async function checkTabs(driver, step, { privacy, signal }) {
  const { found } = await waitForElement(driver, step, { timeout: step.timeout ?? driver.patience ?? DEFAULT_TIMEOUT, signal, toTap: true });
  const { x, y } = await approach(driver, step, found);
  const say = (text) => (privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(text))}"`);
  const seen = await driver.tryTabs(x, y, { timeout: step.timeout ?? EXPAND_TIME });
  if (!seen) throw new Error(`${describe(step)} is no tab: nothing of its kind stands beside it`);
  const [from, to] = [say(seen.names.from), say(seen.names.to)];
  if (seen.isSame) throw new Error(`the page shows the same after a tap on ${from} and on ${to}`);
  const { first, there, back, wanted, isTab, isStop, goes, opensByKey, lost } = seen;
  const missing = takenAway(first.texts, back.texts);
  const marks = there.tabs.map(({ says }) => says);
  const marked = there.tabs.filter(({ says }) => says);
  const lines = [
    lost && `what somebody types into ${say(lost.name)} is gone when they go to the other tab and come back to ${say(lost.tab)}. Hide the tab in place of taking it out, or keep what is in it`,
    missing.length && `${say(missing[0])}${missing.length > 1 ? ` and ${missing.length - 1} more` : ''} ${missing.length > 1 ? 'are' : 'is'} missing when somebody comes back to ${from}`,
    !isStop ? `the Tab key does not reach ${to}, so nobody can open it without a mouse or a finger. Use a button` : isTab && !goes ? `the arrow keys do not lead from ${from} to ${to}, as screen readers promise for role="tab"` : !opensByKey && `the keyboard does not open ${to}`,
    marks.every((one) => one === undefined)
      ? `screen readers do not say which tab is open. Give the tabs role="tab" and aria-selected, or the open one aria-current="true"`
      : (!marks[wanted] || marked.length > 1) && `screen readers hear that ${marked.length ? marked.map(({ name }) => say(name)).join(' and ') : 'no tab'} is open, and it is ${to}`,
  ].filter(Boolean);
  const problems = lines.filter((line) => !step.except?.some((part) => line.includes(part)));
  if (problems.length) throw new Error(`the tabs ${from} and ${to} are not right:\n${problems.join('\n')}`);
  return { text: `from ${from} to ${to} and back` };
}

/** Opens and closes a part of the page, and fails if not everybody can do that, or read what is in it. */
async function checkExpanding(driver, step, { privacy, signal }) {
  const { found } = await waitForElement(driver, step, { timeout: step.timeout ?? driver.patience ?? DEFAULT_TIMEOUT, signal, toTap: true });
  const { x, y } = await approach(driver, step, found);
  const say = (text) => (privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(text))}"`);
  const name = describe(step);
  const seen = await driver.tryExpanding(x, y, { timeout: step.timeout ?? EXPAND_TIME });
  if (!seen) throw new Error(`nothing opens after a tap on ${name}`);
  const { open, closed, after, hasStop, isGone, closes, opensByKey } = seen;
  const more = (all) => (all.length > 1 ? ` and ${all.length - 1} more` : '');
  const lines = [
    open.cut.length && `${say(open.cut[0])}${more(open.cut)} ${open.cut.length > 1 ? 'are' : 'is'} cut off while it is open. Let its box grow with what is in it`,
    !hasStop ? `the Tab key does not reach ${name}, so nobody can open it without a mouse or a finger. Use a button` : closes && !opensByKey && `neither Enter nor the space bar opens it, so nobody can without a mouse or a finger. Use a button`,
    !isGone && (open.says === undefined
      ? `screen readers do not say that ${name} opens something. Give it aria-expanded`
      : (open.says !== true || closed.says !== false || (closes && after.says !== false)) && `screen readers hear that it is ${open.says ? 'open' : 'closed'} while it is ${open.says ? 'closed' : 'open'}. Change aria-expanded with it`),
    open.stops.length && `Tab leads to ${say(open.stops[0])}${more(open.stops)} while it is closed, and nobody sees that. Hide what is closed with the attribute hidden or with visibility: hidden`,
    closes === false && !after.isFixed && `a second tap on ${name} does not close it`,
  ].filter(Boolean);
  const problems = lines.filter((line) => !step.except?.some((part) => line.includes(part)));
  if (problems.length) throw new Error(`what ${name} opens is not right:\n${problems.join('\n')}`);
  return { text: `${say(open.texts[0])}${more(open.texts)} ${open.texts.length > 1 ? 'come' : 'comes'} up` };
}

/** Taps a button, and fails if what the page says then does not reach everybody. */
async function checkAnnounces(driver, step, { privacy, signal }) {
  const timeout = step.timeout ?? driver.patience ?? DEFAULT_TIMEOUT;
  const { found } = await waitForElement(driver, step, { timeout, signal, toTap: true });
  const { x, y } = await approach(driver, step, found);
  const say = (text) => (privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(text))}"`);
  const needs = ({ text, buttons }) => Math.min(MOST_READING, Math.max(buttons.length ? BUTTON_TIME : 0, NOTICE_TIME + (/\s/.test(text) ? text.split(' ').length : Math.ceil(text.length / 3)) * WORD_TIME));
  const wanted = (messages) => messages.filter(({ text }) => step.says === undefined || text.toLowerCase().includes(String(step.says).toLowerCase()));
  const started = Date.now();
  const { isNew, button, messages: all } = await driver.tapForMessage(x, y, ({ button, messages, isLoading }) => {
    if (signal?.aborted) throw new CancelledError('cancelled');
    const passed = Date.now() - started;
    const those = wanted(messages);
    if (!those.length) return passed > timeout || (button && step.says === undefined && !isLoading && passed > MESSAGE_REST * 2);
    return those.every((one) => (one.isGone || !one.isFloating || one.lasted >= needs(one)) && (one.isGone || one.lasted >= MESSAGE_REST)) && (!isLoading || passed > timeout);
  });
  const messages = wanted(all);
  if (!messages.length) {
    if (isNew) return { text: `${describe(step)} opens a new page, which screen readers read from its start` };
    if (step.says !== undefined) throw new Error(`${say(String(step.says))} did not show after a tap on ${describe(step)}${all.length ? `. The page says ${all.slice(0, 3).map(({ text }) => say(text)).join(', ')}` : ''}`);
    if (button) return { text: `only ${describe(step)} itself changed, and it has the focus` };
    throw new Error(`the page says nothing after a tap on ${describe(step)}. ${whyNothing(found)}`);
  }
  const heard = messages.filter(({ isHeard }) => isHeard);
  const some = heard.length ? heard : messages;
  const first = some.find(({ isReplaced }) => !isReplaced) ?? some[0];
  const seconds = (ms) => `${(ms / 1000).toFixed(1)} s`;
  const lines = [
    !heard.length && !isNew && !(button && step.says === undefined && !messages.some(({ isFloating }) => isFloating)) && `screen readers do not say ${say(first.text)}. Put it into an element with role="status" that is on the page before, or move the focus to it`,
    !messages.some(({ inSight }) => inSight) && `${say(first.text)} is ${first.side} the edge of the screen, so nobody sees it`,
    ...messages.filter((one) => one.isFloating && one.isGone && !one.isReplaced && !isNew && one.lasted < needs(one) - 200).slice(0, MAX_MISFITS).map((one) => (one.buttons.length
      ? `${say(one.text)} is gone after ${seconds(one.lasted)}, and with it the button ${say(one.buttons[0])}. Let it stay until people close it, or for ${seconds(needs(one))} at least`
      : `${say(one.text)} is gone after ${seconds(one.lasted)}, too soon to read it. Let it stay for ${seconds(needs(one))} at least`)),
  ];
  const problems = lines.filter((line) => line && !step.except?.some((part) => line.includes(part)));
  if (problems.length) throw new Error(`what the page says after a tap on ${describe(step)} does not reach everybody:\n${problems.join('\n')}`);
  return { text: `the page says ${say(first.text)}` };
}

/** Taps a link, and fails if people do not notice the new page or do not start at its top. */
async function checkArrival(driver, step, { privacy, signal }) {
  const timeout = step.timeout ?? driver.patience ?? DEFAULT_TIMEOUT;
  const { found } = await waitForElement(driver, step, { timeout, signal, toTap: true });
  const { x, y } = await approach(driver, step, found);
  const { before, after } = await driver.tapToArrive(x, y);
  const say = (text) => (privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(text))}"`);
  const problems = judgeArrival(before, after);
  if (!problems) throw new Error(`a tap on ${describe(step)} leads to no other page, since neither the address nor the heading changes`);
  const lines = problems
    .map((problem) =>
      ({
        address: () => 'the address stays the same, so nobody can open this page again, send it on or go back from it. Change it with history.pushState() or a router',
        title: () => `the title stays ${problem.title ? say(problem.title) : 'empty'}, which tabs, bookmarks and the history show. Set document.title for each page`,
        down: () => `it starts ${problem.by} px further down, where the old page was, so its heading is out of sight. Scroll to the top when the page changes`,
        unheard: () => `screen readers do not say that the page changed, and the focus ${problem.isLost ? 'is lost' : 'stays on the link'}. Move the focus to its heading, or put its title into an element with role="status" that is on the page before`,
      })[problem.kind](),
    )
    .filter((line) => !step.except?.some((part) => line.includes(part)));
  const where = after.heading ? say(after.heading) : 'the new page';
  if (lines.length) throw new Error(`after a tap on ${describe(step)}, people do not arrive well at ${where}:\n${lines.join('\n')}`);
  return { text: after.isSame ? `people arrive at the top of ${where} and hear of it` : `${where} is a page of its own, which browsers read from its start` };
}

/** Opens a dialog, and fails if people without a mouse cannot use it, or if a part of it is out of reach. */
async function checkDialog(driver, step, { privacy, signal }) {
  const timeout = step.timeout ?? driver.patience ?? DEFAULT_TIMEOUT;
  const { found } = await waitForElement(driver, step, { timeout, signal, toTap: true });
  const { x, y } = await approach(driver, step, found);
  const seen = await driver.tryDialog(x, y, { timeout });
  if (!seen) throw new Error(`no dialog opened after a tap on ${describe(step)}. ${whyNothing(found)}`);
  const say = (text) => (privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(text))}"`);
  const { isDialog, isModal, name, heading, lost, start, scrolls, leaves, closes, end } = seen;
  const lines = [
    !isDialog && 'screen readers do not know that it is a dialog. Use <dialog> with showModal(), or role="dialog" and aria-modal="true"',
    isDialog && !name && `it has no name that a screen reader could say. ${heading ? `Point aria-labelledby at its heading ${say(heading)}` : 'Give it an aria-label'}`,
    start.place !== 'in' && 'the focus does not go into it, so the keyboard stays on the page behind it',
    leaves && `Tab leaves it for ${say(leaves)} on the page behind it`,
    ...lost.slice(0, MAX_MISFITS).map(({ text, side }) => `${say(text)} is ${side} the edge of the screen, and nothing there scrolls. Give the dialog max-height: 100dvh and overflow: auto`),
    scrolls && 'the page behind it scrolls. Give the page overflow: hidden while the dialog is open',
    !closes && 'Escape does not close it',
    closes && !end.back && !end.isGone && `once it is closed, the focus is ${end.place === 'nowhere' ? 'lost' : `on ${say(end.text)}`} and not back on ${describe(step)}`,
  ].filter(Boolean);
  const problems = lines.filter((line) => !step.except?.some((part) => line.includes(part)));
  if (problems.length) throw new Error(`the dialog that ${describe(step)} opens does not work for everybody:\n${problems.join('\n')}`);
  return { text: `${isModal ? 'a dialog' : 'a box beside the page'}${name && !privacy.screenHidden ? ` called "${cutText(privacy.clean(name))}"` : ''} opened${closes ? ' and closed' : ''}` };
}

/** Fails if texts are cut off or lie over each other once they are longer, or spaced wider. */
async function checkRoom(driver, { longer, except }, { privacy }) {
  const nameOf = ({ text, name }) => (privacy.screenHidden ? 'a text' : `"${cutText(privacy.clean(text))}" in ${privacy.clean(name)}`);
  const ways = [[0, 'spaced as WCAG 1.4.12 allows people to do'], ...(longer ? [[longer, `${longer}% longer, as in a translation`]] : [])];
  const parts = [];
  let count = 0;
  for (const [more, how] of ways) {
    const { found, count: all, wide } = await driver.cramped(more);
    count = all;
    const lines = found.map((e) => {
      const what = e.kind === 'cut' ? `is cut off by ${e.by}` : `lies over ${privacy.screenHidden ? 'another text' : `"${cutText(privacy.clean(e.other))}"`}`;
      return `${nameOf(e)} at ${Math.round(e.at.x)},${Math.round(e.at.y)} ${what}`;
    });
    if (wide) lines.push(`the page scrolls sideways by ${wide.by}${wide.name ? `, up to ${nameOf(wide)}` : ''}`);
    const problems = lines.filter((line, i) => !except?.some((part) => line.includes(part) || found[i]?.text.includes(part)));
    if (problems.length) parts.push(`${how}:\n${problems.slice(0, MAX_MISFITS).join('\n')}${problems.length > MAX_MISFITS ? `\n... and ${problems.length - MAX_MISFITS} more` : ''}`);
  }
  if (!count) throw new Error('there is no text on the page. Put this step after open');
  if (parts.length) throw new Error(`texts have too little room when they are ${parts.join('\nand when they are ')}\nLet boxes grow with their words: min-height in place of height, and no fixed width`);
  return { text: `${count} ${count === 1 ? 'text has' : 'texts have'} room to grow` };
}

/** Lets the answer to the first step arrive last, and fails if the page then shows it in place of the newer one. */
async function checkLatest(driver, { steps, except }, { privacy, signal }) {
  const [first, ...later] = steps;
  const doing = (list, name) => () => doInner(driver, list, name, { privacy, signal });
  const { held, came = [], went = [], isCancelled, isOneByOne, hasLeft } = await driver.answerLate(doing([first], 'the first step'), doing(later, 'the later steps'));
  if (!held.length) throw new Error('the first step asked the server for nothing, so no answer could come late. Use steps that load something, such as two searches or two filters');
  if (hasLeft) throw new Error('these steps lead to another page, where an old answer can do no harm. Use steps that stay on the page');
  const what = privacy.clean(held.length > 1 ? `${held[0]} and ${held.length - 1} more` : held[0]);
  if (isCancelled) return { text: `the page gave up ${what} when it no longer needed it` };
  if (isOneByOne) return { text: 'the page asks for the next only once it has the answer before' };
  const passes = (line) => except?.some((part) => line.includes(part));
  const shown = came.filter((line) => !passes(line));
  const lost = went.filter((line) => !passes(line));
  if (!shown.length && !lost.length) return { text: `the late answer to ${what} changed nothing` };
  const list = (lines) => (privacy.screenHidden ? 'something else' : `${lines.slice(0, MAX_UNSURE).map((line) => `"${cutText(privacy.clean(line))}"`).join(', ')}${lines.length > MAX_UNSURE ? ` and ${lines.length - MAX_UNSURE} more` : ''}`);
  const change = [shown.length && `it now shows ${list(shown)}`, lost.length && `${shown.length ? 'and' : 'it'} no longer shows ${list(lost)}`].filter(Boolean).join(', ');
  throw new Error(`an old answer replaces the new one. The answer to ${what}, from the first step, came last, and ${change}. Cancel the older request with an AbortController, or drop an answer when a newer request has begun`);
}

/** How long a browser may take to hand over what it measured, in milliseconds. */
const HANDED_OVER = 3_000;

/** Fails if the largest part of a page shows late, or if the page jumps while it loads. */
async function checkSpeed(driver, { within = SHOWS_WITHIN, jumps: allowed = JUMPS }, { privacy, signal }) {
  const seconds = (ms) => `${(ms / 1000).toFixed(1)}s`;
  const nameOf = ({ tag, text }) => (privacy.screenHidden ? 'a part' : `${privacy.clean(tag)}${text ? ` "${cutText(privacy.clean(text))}"` : ''}`);
  const until = Date.now() + within + SPEED_SETTLES;
  const look = () => driver.speed({ atLeast: Math.min(within, SHOWS_WITHIN), timeout: until - Date.now() });
  let found = await look();
  // A busy browser can hand over what it measured a moment later, although the page is at rest.
  let handedOver;
  while ((!found.isAtRest || (!found.main && Date.now() < (handedOver ??= Date.now() + HANDED_OVER))) && Date.now() < until) {
    await sleep(200, signal);
    found = await look();
  }
  const { main, answered, score, jumps } = found;
  if (!main) throw new Error('the page shows nothing whose time could be measured. Put this step after open');
  const problems = [];
  if (main.after > within) {
    const parts = [answered > 0 && `the server answered after ${seconds(answered)}`, main.loaded && `the picture was there after ${seconds(main.loaded)}`].filter(Boolean);
    problems.push(`${nameOf(main)}, its largest part, shows after ${seconds(main.after)}, and ${seconds(within)} are allowed${parts.length ? `: ${parts.join(', ')}` : ''}`);
  }
  if (score > allowed) {
    const way = ({ right, down }) => [down && `${Math.abs(down)} ${down > 0 ? 'down' : 'up'}`, right && `${Math.abs(right)} to the ${right > 0 ? 'right' : 'left'}`].filter(Boolean).join(' and ') || 'into another size';
    const lines = jumps.map((e) => `${nameOf(e)} moved ${way(e)} after ${seconds(e.after)}`);
    const more = lines.length > MAX_JUMPS ? `\n... and ${lines.length - MAX_JUMPS} more` : '';
    problems.push(`it jumps while it loads, by ${score.toFixed(2)}, and ${allowed} is allowed. Keep the room for what comes later:\n${lines.slice(0, MAX_JUMPS).join('\n')}${more}`);
  }
  if (problems.length) throw new Error(`the page is not fast enough:\n${problems.join('\n')}`);
  return { text: `shows after ${seconds(main.after)}, ${score === undefined ? 'jumps are measured in Chromium only' : `jumps by ${score.toFixed(2)}`}` };
}

/** Fails if people have to load too much for the page or the app, on a slow network or a paid one. */
async function checkWeight(driver, { max, except }, { privacy }) {
  if (driver.appWeight) {
    const { total, count, problems } = judgeAppLight(await driver.appWeight(), { max, except, clean: (text) => privacy.clean(text) });
    if (problems.length) throw new Error(`the app is heavier than it has to be:\n${problems.join('\n')}`);
    return { text: `${sizeOf(total)} in ${count === 1 ? '1 file' : `${count} files`}` };
  }
  const { files, unread, pictures } = await driver.weight();
  if (!files.length) throw new Error('the page loaded nothing from a server, so there is nothing to weigh. Put this step after open');
  const { total, count, problems } = judgeLight({ files, pictures }, { max, except, isLocal, clean: (text) => privacy.clean(text.split(/[?#]/)[0]) });
  if (problems.length) throw new Error(`the page is heavier than it has to be:\n${problems.join('\n')}`);
  return { text: `${sizeOf(total)} in ${count === 1 ? '1 file' : `${count} files`}${unread ? `, without ${unread} that did not come to an end` : ''}` };
}

/** Fails if the page loses something on paper or in the PDF that people save of it. */
async function checkPaper(driver, { except }, { privacy }) {
  const { texts, sheets, cut, fixed, wide, sheet } = await driver.paperLosses();
  const quote = (text) => `"${cutText(privacy.clean(text))}"`;
  const problems = [
    ...(texts ? [] : ['the sheet stays empty: nothing that can be read prints']),
    ...cut.map(({ name, count, first }) => `${privacy.clean(name)} prints only the part that shows: ${count ? `${count === 1 ? '1 text is' : `${count} texts are`} missing, from ${quote(first)} on` : 'the rest of what somebody wrote in it is missing'}`),
    ...fixed.map(({ name, text }) => `${privacy.clean(name)}${text ? ` ${quote(text)}` : ''} is drawn on every sheet, over what stands there`),
    ...(wide ? [`${privacy.clean(wide.name)} is ${wide.times.toFixed(1)} times as wide as the sheet, so that it is cut off or very small`] : []),
  ].filter((line) => !except?.some((part) => line.includes(part)));
  if (problems.length) {
    const more = problems.length > MAX_JUMPS ? `\n... and ${problems.length - MAX_JUMPS} more` : '';
    throw new Error(`the page loses something on paper. Give it a design for print, with @media print:\n${problems.slice(0, MAX_JUMPS).join('\n')}${more}`);
  }
  return { text: `about ${sheets === 1 ? '1 sheet' : `${sheets} sheets`} of ${sheet}` };
}

/** Fails if the page kept people waiting after a tap or a key. What was typed is not said. */
async function checkReactions(driver, { within = REACTS_WITHIN }, { privacy }) {
  const found = await driver.reactions();
  if (!found) throw new Error('this browser does not measure how quickly a page reacts. Use Chromium');
  if (!found.used) throw new Error('nobody tapped or typed on this page since it opened, so there is nothing to measure. Put this step after a tap');
  const late = found.slow.filter(({ took }) => took > within);
  const slowest = found.slow[0];
  if (!late.length) return { text: slowest ? `the slowest took ${Math.round(slowest.took)}ms` : 'all took less than 104ms' };
  const lines = new Map();
  for (const { isKey, tag, text, took, script } of late) {
    const name = privacy.screenHidden ? 'a part' : `${privacy.clean(tag)}${text ? ` "${cutText(privacy.clean(text))}"` : ''}`;
    const file = script?.from.split(/[?#]/)[0].split('/').at(-1);
    const from = script && [script.name, file && `in ${file}`].filter(Boolean).join(' ');
    const why = from && !privacy.screenHidden ? `, ${Math.round(script.took)}ms of it in ${privacy.clean(from).replace(/^in /, '')}` : '';
    const key = `${isKey ? 'a key in' : 'a tap on'} ${name}`;
    // The slowest comes first and stands for the others in the same place.
    if (!lines.has(key)) lines.set(key, { line: `${key} took ${Math.round(took)}ms${why}`, more: 0 });
    else lines.get(key).more++;
  }
  const shown = [...lines.values()].map(({ line, more }) => `${line}${more ? `, and ${more} more there` : ''}`);
  const rest = shown.length > MAX_JUMPS ? `\n... and ${shown.length - MAX_JUMPS} more` : '';
  throw new Error(`the page reacts too slowly, and ${within}ms are allowed:\n${shown.slice(0, MAX_JUMPS).join('\n')}${rest}`);
}

/** Fails if a page or an app hands out a key that only a server may know. Reports can be public, so the key itself never shows. */
async function checkLeaks(driver, { except }, { privacy }) {
  const isPage = driver.target === 'browser';
  const found = new Map();
  let [read, unread, passed] = [0, 0, 0];
  for await (const file of await driver.received()) {
    if (file.unread) {
      unread++;
      continue;
    }
    read++;
    for (const { what, head, key, name } of secretsIn(file.text, file)) {
      const line = `${what}${name ? ` in ${name}` : ''}${head ? `, ${head}...,` : ''} from ${file.address}`;
      if (except?.some((part) => line.includes(part))) {
        passed++;
        continue;
      }
      // An app holds its program once for each kind of processor.
      found.set(isPage ? `${key} ${file.address}` : key, line);
      privacy.add(key); // it can show on the screen as well
    }
  }
  const files = (count) => `${count} ${count === 1 ? 'file' : 'files'}`;
  if (!found.size) {
    if (!read) throw new Error(isPage ? 'nothing that this page loaded could be read. Put this step after open' : 'no file of this app could be read');
    return { text: [`looked at ${files(read)}`, unread && `${files(unread)} could not be read`, passed && `passed over ${passed} for except`].filter(Boolean).join('; ') };
  }
  const lines = [...found.values()].map((line) => privacy.clean(line));
  const count = lines.length === 1 ? 'a secret key' : `${lines.length} secret keys`;
  const rest = lines.length > MAX_SECRETS ? `\n... and ${lines.length - MAX_SECRETS} more` : '';
  const [who, whom] = isPage ? ['the page', 'opens it'] : ['the app', 'has it'];
  throw new Error(`${who} gives ${count} to everybody who ${whom}:\n${lines.slice(0, MAX_SECRETS).join('\n')}${rest}\nMake a new key and switch this one off, because it may be known already. Keep the new one on your server, and let ${who} ask that server`);
}

/** Fails if apps such as WhatsApp would show little or nothing of the page to somebody who gets its address. */
async function checkPreview(driver, { except }, { privacy }) {
  const { problems: all, tags, size, isPrivate } = await driver.preview();
  const problems = all.filter((line) => !except?.some((part) => line.includes(part)));
  if (problems.length) throw Object.assign(new Error(`somebody who gets this address sees no good preview of the page:\n${privacy.clean(problems).join('\n')}`), { isPrivate });
  if (!tags) return {};
  const words = [tags.title, tags.description].filter(Boolean).map((text) => `"${cutText(privacy.clean(text))}"`).join(', ');
  return { text: `shows ${[words, size && `a picture of ${size}`].filter(Boolean).join(', ')}` };
}

/** Fails if something keeps the page out of search engines. */
async function checkFindable(driver, { except }, { privacy }) {
  const { problems: all, title, isPrivate } = await driver.findable();
  const problems = all.filter((line) => !except?.some((part) => line.includes(part)));
  if (problems.length) throw Object.assign(new Error(`search engines do not find this page as they should:\n${privacy.clean(problems).join('\n')}`), { isPrivate });
  return title ? { text: `listed as "${cutText(privacy.clean(title))}"` } : {};
}

/** Fails if the page told others about its visitor, or marked them to know them again. */
async function checkTracking(driver, { except }, { privacy, since }) {
  const { lines, denied } = await driver.tracking(since);
  const problems = lines.filter((line) => !except?.some((part) => line.includes(part)));
  if (problems.length) {
    const who = problems.length === 1 ? 'a service follows' : `${problems.length} services follow`;
    throw new Error(`${who} the visitor:\n${privacy.clean(problems).join('\n')}\nStart them only after the visitor agrees. This step belongs before that, or after a tap that refuses`);
  }
  return denied ? { text: `Google got ${denied} ${denied === 1 ? 'request' : 'requests'} marked as refused, without a cookie` } : {};
}

/** Turns a switch on and off in several ways, and fails if it tells people something else than what is. */
async function checkSwitch(driver, step, { privacy, signal }) {
  const { except } = step;
  const timeout = step.timeout ?? driver.patience ?? DEFAULT_TIMEOUT;
  let byLooks = false;
  const find = async () => {
    const { found } = await waitForElement(driver, { ...step, action: 'tap' }, { timeout, signal, toTap: true });
    const { x, y } = await approach(driver, step, found);
    return { x, y, found, ...(await driver.switchHere(x, y, { timeout: SWITCH_WAIT, byLooks })) };
  };
  const word = (on) => (on ? 'on' : 'off');
  const problems = [];
  const address = driver.page.url();
  let at = await find();
  let first = await at.now();
  const one = await at.tap();
  if (one.after.isGone) throw new Error(`${describe(step)} is gone after the tap, so it is no switch`);
  if (!one.isTurned && !one.looksOther) throw new Error(`nothing changes at ${describe(step)} after a tap. ${whyNothing(at.found)}`);
  let isOther = true;
  if (first.on === undefined) {
    // A button can look different just because it was tapped. A switch is as before after the next tap.
    const two = await at.tap();
    if (!two.isTurned) throw new Error(`nothing changes at ${describe(step)} from one tap to the next, so it is no switch`);
    first = two.after;
    isOther = false;
  }
  const isHeard = one.isTurned && first.on !== undefined;
  if (first.on === undefined) problems.push('screen readers do not hear whether it is on. Use role="switch" with aria-checked, or an <input type="checkbox">');
  else if (!isHeard) {
    problems.push(`it looks different after a tap, and screen readers still hear that it is ${word(one.after.on)}`);
    byLooks = true;
    await at.end();
    at = await find();
  }
  /** How it is, in a way that can be compared. */
  const sideOf = (now) => (isHeard ? now.on : `${now.looks}${now.name}`);
  if (!first.hasStop) problems.push('the Tab key does not reach it, so nobody can turn it without a mouse or a finger');
  else {
    await at.now({ focus: true });
    const byKey = await at.press('Space');
    if (byKey.isTurned) isOther = !isOther;
    else problems.push('the space bar does not turn it');
  }
  // It is as at first by now, unless the keyboard did nothing. Kept is what differs from that.
  if (!isOther) isOther = (await at.tap()).isTurned;
  let how = 'it sends and keeps nothing by itself';
  const isSaved = one.isSent || one.isKept;
  if (isSaved && isOther) {
    const wanted = sideOf(await at.now());
    await at.end();
    await driver.open(address);
    if (address.includes('#')) await driver.reload();
    at = await find();
    let now = await at.now();
    for (const until = Date.now() + SWITCH_WAIT; sideOf(now) !== wanted && Date.now() < until; now = await at.now()) await sleep(100, signal);
    const isStill = sideOf(now) === wanted;
    how = 'it is the same once the page is opened anew';
    if (!isStill) problems.push(isHeard ? `it is ${word(now.on)} again once the page is opened anew` : 'it is as before once the page is opened anew');
    if (one.isSent && isStill) {
      const { failed, isPlain } = await driver.tapFailing(at.x, at.y);
      const after = await at.now();
      if (failed.length && !isPlain && !after.isGone && sideOf(after) !== wanted) problems.push(`it shows ${isHeard ? word(after.on) : 'the other side'} although the server did not take it. Turn it back when the request fails`);
      await at.end();
      await driver.open(address);
      if (address.includes('#')) await driver.reload();
      at = await find();
    }
  }
  // Leave it as it was.
  if (sideOf(await at.now()) !== sideOf(first)) await at.tap();
  await at.end();
  const lines = problems.filter((line) => !except?.some((part) => line.includes(part)));
  if (lines.length) throw new Error(`the switch ${describe(step)} does not tell the truth:\n${privacy.clean(lines).join('\n')}`);
  return { text: how };
}

/** Shows and hides what stands in the password fields, and fails if that sends the form, if not everybody can do it or if phones change what is typed meanwhile. */
async function checkShownPassword(driver, { except }, { privacy }) {
  await driver.linesAtRest(); // a form can still be on its way
  const { tried, count: fields } = await driver.tryShowingPasswords({ most: MOST_TYPED, timeout: SWITCH_WAIT });
  if (!fields) throw new Error('there is no password field here. Open the form before this step');
  if (!tried.length) throw new Error(`no button that shows the password was found at ${fields === 1 ? 'the password field' : 'the password fields'}. Such a button helps people on phones, where typing mistakes are common`);
  const problems = tried.flatMap(({ text, typed, closed, open, byKey, shut, sent, refused }) => {
    const { name } = closed.eye;
    const button = name ? `"${name}"` : 'the button with the eye';
    const why = [];
    if (sent || refused) why.push(`a tap on ${button} sends the form${refused ? ', which the browser then refuses' : ''}. Give it type="button"`);
    if (!name) why.push('the button with the eye has no name, so screen readers only say "button". Give it an aria-label such as "Show password"');
    if (open.isGone) why.push(`the field is gone after a tap on ${button}`);
    // It can show the text only while a finger is on it.
    else if (!open.isTurned) why.push(...(open.wasOpen ? [] : [`a tap on ${button} does not show the password`]));
    else {
      if (open.value !== typed) why.push(`what was typed is ${open.value ? 'another text' : 'gone'} once the password shows`);
      if (name && open.eye && open.eye.name === name && open.eye.state === closed.eye.state) why.push(`screen readers hear ${button} in both cases, and not whether the password shows. Change its name to "Hide password", or set aria-pressed`);
      if (open.capitals) why.push('while it shows, iPhones write its first letter large. Give the field autocapitalize="off"');
      if (!open.eye?.hasStop) why.push(`the Tab key does not reach ${button}`);
      else if (!byKey?.isTurned) why.push(`the ${open.eye.isLink ? 'Enter key' : 'space bar'} does nothing at ${button}`);
      if (!shut.isTurned) why.push(`a second tap on ${button} does not hide the password again`);
    }
    return why.map((one) => `field ${text && !privacy.screenHidden ? `"${cutText(privacy.clean(text))}"` : 'for a password'}: ${privacy.clean(one)}`);
  });
  const lines = problems.filter((line) => !except?.some((part) => line.includes(part)));
  if (lines.length) throw new Error(`showing the password does not work as it should:\n${lines.join('\n')}`);
  return { text: `showed and hid ${count(tried.length, 'password')}` };
}

/** For `assertCountdown`, in milliseconds: how long texts are watched to find one that counts down, how long its pace is measured, how long the phone is locked, how long the page has afterwards to catch up, and how long what comes at the end can take. */
const COUNT_WATCH = 2300;
const COUNT_PACE = 3000;
const LOCKED = 4000;
const CATCH_UP = 1500;
const AFTER_END = 2500;
const COUNT_LOOK = 60;
/** A countdown with fewer seconds left is only watched to its end. */
const SHORT_COUNT = 9;
const leftAs = (seconds) => {
  const two = (n) => String(n).padStart(2, '0');
  const [s, m, h] = [seconds % 60, Math.floor(seconds / 60) % 60, Math.floor(seconds / 3600)];
  return h ? `${h}:${two(m)}:${two(s)}` : m ? `${m}:${two(s)}` : `${s} s`;
};

/** Watches a countdown while it runs, over a locked phone and, if it is not too far away, over its end. */
async function checkCountdown(driver, step, { privacy, signal }) {
  const problems = [];
  const label = step.text === undefined ? undefined : String(step.text);
  const then = step.then === undefined ? undefined : String(step.then);
  const beside = label ? ` beside "${label}"` : '';
  const pause = async (ms) => {
    signal?.throwIfAborted();
    await sleep(ms);
  };
  let at;
  const find = async (tries) => {
    let seen;
    for (let n = 0; n < tries; n++) {
      await at?.end();
      at = await driver.countdownHere({ label });
      await pause(COUNT_WATCH);
      seen = await at.find();
      if (seen.value !== undefined) return seen;
    }
    return seen;
  };
  /** Looks until it is so, and gives back what it saw last and when. */
  const until = async (isSo, ms) => {
    for (const end = Date.now() + ms; ; await pause(COUNT_LOOK)) {
      const now = { ...(await at.look()), time: Date.now() };
      if (isSo(now)) return { ...now, isSo: true };
      if (now.time > end) return now;
    }
  };
  try {
    const first = await find(3);
    if (first.value === undefined) throw new Error(first.rises ? `a number${beside} goes up, and none counts down` : `no countdown${beside || ' on the page'} goes down within ${COUNT_WATCH / 1000} s. Put this step after what starts it`);
    if (first.isHeard) problems.push('screen readers read it out each second and nothing else gets through. Give it role="timer" and say only the last seconds, or the end, in a live element');
    if (then && (await at.next(then)) === 'on') problems.push(`"${then}" can be tapped while it still counts`);
    // The moment of a change says most exactly where it stands.
    const change = async (from) => until((now) => now.isGone || now.value !== from.value, 2500);
    let now = await change(first);
    const isRunning = () => !now.isGone && !now.isBroken && now.value > 0;
    let isSteady = true;
    if (isRunning() && now.value >= SHORT_COUNT) {
      const start = now;
      await pause(COUNT_PACE);
      now = await change(await at.look());
      const gone = (now.time - start.time) / 1000;
      const less = start.value - now.value;
      if (isRunning() && Math.abs(less - gone) > 1.5) {
        isSteady = false;
        problems.push(less > gone ? `it loses ${less} s in ${Math.round(gone)} seconds. Two timers may run at once: stop the old one before a new one starts` : `it loses only ${Math.max(less, 0)} s in ${Math.round(gone)} seconds`);
      }
    }
    const isLong = isRunning() && isSteady && now.value >= SHORT_COUNT;
    if (isLong) {
      const start = now;
      const right = (time) => start.value - (time - start.time) / 1000;
      await at.sleep(LOCKED);
      now = await until((one) => one.isGone || Math.abs(one.value - right(one.time)) <= 1.4, CATCH_UP);
      if (!now.isGone && !now.isSo && !now.isBroken) problems.push(`after the phone was locked for ${LOCKED / 1000} seconds it shows ${leftAs(now.value)}, and ${leftAs(Math.max(0, Math.round(right(now.time))))} is right. Work out what is left from the time at which it ends, and do not count ticks`);
    }
    if (step.keeps && isRunning()) {
      const before = { ...now, time: Date.now() };
      await driver.reload();
      now = { ...(await find(3)), time: Date.now() };
      const right = before.value - (now.time - before.time) / 1000;
      if (now.value === undefined) problems.push(`it is gone when the page is opened anew, with ${leftAs(before.value)} left`);
      else if (now.value > right + 3) problems.push(`it starts over when the page is opened anew: ${leftAs(before.value)} before, and ${leftAs(now.value)} after`);
      if (now.value === undefined) now = { isGone: true, isLost: true };
    }
    const patience = (step.timeout ?? 60_000) / 1000;
    let end = 'its end is further away than this step waits';
    if (!now.isLost && (!isRunning() || now.value <= patience)) {
      const isOver = (one) => one.isGone || one.isBroken || one.isBelow || one.value === 0;
      while (!isOver(now)) {
        const next = await until((one) => isOver(one) || one.value !== now.value, 3500);
        if (!next.isSo) break;
        // One that starts over, as for a code that changes, had its end.
        if (next.value > now.value + 2) next.isGone = true;
        now = next;
      }
      if (!isOver(now)) problems.push(`it stops at ${leftAs(now.value)} and does not end`);
      else {
        const wrong = now.isBelow || now.isBroken ? now : await until((one) => one.isBelow || one.isBroken, then ? 1500 : AFTER_END);
        if (wrong.isBelow || wrong.isBroken) problems.push(`it goes on after its end and shows "${cutText(wrong.text ?? 'NaN')}". Stop it at 0`);
        end = 'and over its end';
        if (then) {
          let state;
          for (const last = Date.now() + AFTER_END; ; await pause(COUNT_LOOK)) {
            state = await at.next(then);
            if (['on', 'text'].includes(state) || Date.now() > last) break;
          }
          if (state === 'off') problems.push(`"${then}" is still off after the end`);
          if (state === 'none') problems.push(`"${then}" does not come after the end`);
        }
      }
    } else if (then && !now.isLost) throw new Error(`${leftAs(now.value)} are left, so this step cannot see whether "${then}" comes at the end. Give it a longer timeout, or let the test start with less time`);
    const lines = problems.filter((line) => !step.except?.some((part) => line.includes(part)));
    if (lines.length) throw new Error(`the countdown${beside} is not right:\n${privacy.clean(lines).join('\n')}`);
    return { text: `counts right${isLong ? ' while the phone is locked' : ''}${end.startsWith('and') ? `${isLong ? ' ' : ', '}${end}` : `, ${end}`}` };
  } finally {
    await at?.end();
  }
}

const QUICK_TAPS = 4;
/** So many taps at most lead an amount down to its end. */
const MOST_DOWN = 12;

/** Makes an amount larger and smaller and types one, and fails if taps get lost, if it goes below zero or if it becomes another one. */
async function checkStepper(driver, step, { privacy, signal }) {
  const { found } = await waitForElement(driver, { ...step, action: 'tap' }, { timeout: step.timeout ?? driver.patience ?? DEFAULT_TIMEOUT, signal, toTap: true });
  const { x, y } = await approach(driver, step, found);
  const at = await driver.stepperHere(x, y, { timeout: SWITCH_WAIT });
  const problems = [];
  const name = describe(step);
  try {
    const first = await at.now();
    let now = await at.tap('more');
    if (now.isGone) throw new Error(`the amount is gone after a tap on ${name}, so this is no button for an amount`);
    const i = now.amounts.findIndex(({ value }, n) => value > first.amounts[n].value);
    if (i < 0) {
      const fell = now.amounts.some(({ value }, n) => value < first.amounts[n].value);
      throw new Error(fell ? `the amount goes down after a tap on ${name}. Name the button that makes it larger` : `no amount beside ${name} goes up after a tap. Name the button that makes it larger, and if it is off because nothing more is left, start with less`);
    }
    const start = first.amounts[i].value;
    const by = Number((now.amounts[i].value - start).toFixed(6));
    const amount = () => now.amounts[i].value;
    const plus = (value, times) => Number((value + by * times).toFixed(6));
    const { isHeard, isField, max, hasStop } = now.amounts[i];
    if (!isHeard) problems.push('screen readers do not say the new amount after a tap. Put it into an element with role="status"');
    if (!hasStop && !now.more.hasStop) problems.push('the Tab key reaches neither the button nor the amount, so nobody can change it without a mouse or a finger');

    const before = amount();
    now = await at.tapQuickly(QUICK_TAPS);
    const wanted = plus(before, QUICK_TAPS);
    if (amount() !== wanted && !now.wasOff && !now.more.isOff && !(max < wanted)) {
      const reached = amount();
      now = await at.tap('more');
      // One that goes no further has its end there, as when nothing more is left.
      if (amount() > reached) problems.push(`${QUICK_TAPS} quick taps lead from ${before} to ${reached}, and not to ${wanted}, while the server takes 0.4 s to answer. Count on from what was tapped last, and not from what shows or what the server said`);
    }

    if (isField) {
      const digit = [3, 2, 4].find((one) => one !== amount() && !(one > max)) ?? 1;
      const wrote = await at.write(i, String(digit));
      now = wrote;
      const isLess = amount() < digit && now.more.isOff;
      if (wrote.typed.value !== digit) problems.push(`somebody who empties the field and types ${digit} gets ${JSON.stringify(wrote.typed.text)}. Let the field be empty while somebody types, and set the least amount when it loses the focus`);
      else if (amount() !== digit && !isLess) problems.push(`somebody types ${digit}, and the field holds ${JSON.stringify(now.amounts[i].text)} once the focus is gone`);
      else if (!isLess && !now.more.isOff) {
        now = await at.tap('more');
        if (amount() !== plus(digit, 1)) problems.push(`after somebody typed ${digit}, a tap on ${name} leads to ${now.amounts[i].text}, and not to ${plus(digit, 1)}. Turn what was typed into a number first`);
      }
      if (start >= 0) {
        now = await at.write(i, '-5');
        if (amount() < 0 && !now.amounts[i].isWrong) problems.push('the field takes -5 and does not call it wrong');
      }
      if (amount() !== start) now = await at.write(i, String(Math.max(start, 1)));
    }

    const least = step.least ?? 0;
    let isOut = false;
    if (now.less) {
      for (let n = 0; n < MOST_DOWN && start >= 0 && !now.less.isOff && amount() > -1; n++) {
        const from = amount();
        // A tap at 1 can take the entry out of the cart.
        if (from <= least && (step.least !== undefined || from < 0)) break;
        now = await at.tap('less');
        if (now.isGone || amount() === undefined) {
          isOut = true;
          break;
        }
        if (amount() === from) break;
      }
      if (!isOut && amount() < 0) problems.push('the amount goes below zero. Switch the button off at the least amount');
      for (let n = 0; !isOut && amount() < start && n <= MOST_DOWN && !now.more.isOff; n++) now = await at.tap('more');
    }
    const lines = problems.filter((line) => !step.except?.some((part) => line.includes(part)));
    if (lines.length) throw new Error(`the amount beside ${name} does not do what people ask for:\n${privacy.clean(lines).join('\n')}`);
    return { text: isOut ? `${QUICK_TAPS} quick taps all count, and less than ${by} takes the entry out` : `${QUICK_TAPS} quick taps all count` };
  } finally {
    await at.end();
  }
}

/** Ticks the box for all entries of a list, and fails if it and the entries do not say the same. */
async function checkSelectsAll(driver, step, { privacy, signal }) {
  const { except } = step;
  const timeout = step.timeout ?? driver.patience ?? DEFAULT_TIMEOUT;
  const { found } = await waitForElement(driver, { ...step, action: 'tap' }, { timeout, signal, toTap: true });
  const { x, y } = await approach(driver, step, found);
  const boxes = await driver.boxesHere(x, y, { timeout: SWITCH_WAIT });
  const problems = [];
  try {
    const first = await boxes.now();
    if (first.isNone) throw new Error(`${describe(step)} is no box to tick, so name the one that ticks all entries`);
    const usable = (now) => now.entries.filter((one) => one.isShown && !one.isOff);
    const ticked = (now) => usable(now).filter((one) => one.on).length;
    if (!usable(first).length) throw new Error(`no entry with a box to tick shows beside ${describe(step)}. Open a list that has some first`);
    const some = (entries) => entries.slice(0, 3).map(({ name }) => (name ? `"${name}"` : 'one without a name')).join(', ') + (entries.length > 3 ? ` and ${entries.length - 3} more` : '');
    // Begin with nothing ticked. From some ticks, a box can go to all first.
    for (let taps = 0, now = first; ticked(now) && taps < 2; taps += 1) now = await boxes.tap('all');
    const none = await boxes.now();
    if (ticked(none)) throw new Error(`${describe(step)} does not take the ticks away that are there already: ${some(usable(none).filter((one) => one.on))}`);

    const all = await boxes.tap('all');
    if (all.isSame) throw new Error(`nothing changes at ${describe(step)} after a tap. ${whyNothing(found)}`);
    if (!ticked(all)) throw new Error(`a tap on ${describe(step)} ticks no entry of the list`);
    const left = usable(all).filter((one) => !one.on);
    const unseen = all.entries.filter((one, i) => one.on && !one.isShown && !none.entries[i]?.on);
    if (left.length) problems.push(`it leaves out ${some(left)}`);
    if (unseen.length) problems.push(`it also ticks what does not show, so people delete or send more than they see: ${some(unseen)}`);
    if (all.on !== true) problems.push('it does not look ticked itself after it ticked the entries');
    // It may choose those on other pages as well, so more than what shows is right.
    if (all.counted && all.counted.count < ticked(all)) problems.push(`the page says "${all.counted.line}" when ${ticked(all)} entries are ticked`);

    const one = all.entries.findIndex((entry) => entry.on && entry.isShown && !entry.isOff);
    const { name } = all.entries[one];
    const without = await boxes.tap(one);
    const isOut = !without.entries[one]?.on;
    if (!isOut) problems.push(`the tick of ${some([{ name }])} cannot be taken away once all are ticked`);
    else {
      if (without.on === true) problems.push(`it stays ticked when ${some([{ name }])} is taken out`);
      if (ticked(without) < ticked(all) - 1) problems.push(`taking out ${some([{ name }])} takes out others as well`);
      if (all.counted && !without.counted && ticked(without)) problems.push(`the page no longer says how many are ticked after ${some([{ name }])} was taken out`);
      if (all.counted && without.counted && without.counted.count !== all.counted.count - 1) problems.push(`the page says "${without.counted.line}" after one of ${all.counted.count} was taken out`);
      const again = await boxes.tap(one);
      if (again.entries[one]?.on && !left.length && all.on === true && again.on !== true) problems.push(`it stays empty although every entry is ticked again, so the next tap does not take the ticks away`);
    }

    let end = await boxes.now();
    for (let taps = 0; ticked(end) && taps < 2; taps += 1) end = await boxes.tap('all');
    const still = usable(end).filter((entry) => entry.on);
    if (still.length) problems.push(`it does not take the ticks away from ${some(still)}`);
    else {
      if (end.counted?.count) problems.push(`the page says "${end.counted.line}" when nothing is ticked`);
      if (end.on === true) problems.push('it stays ticked when nothing is');
      if (!end.hasStop) problems.push('the Tab key does not reach it');
      else {
        await boxes.now({ focus: true });
        const byKey = await boxes.press('Space');
        if (!ticked(byKey)) problems.push('the space bar does not tick the entries');
        else await boxes.tap('all');
      }
    }
    const lines = problems.filter((line) => !except?.some((part) => line.includes(part)));
    if (lines.length) throw new Error(`${describe(step)} and the entries of the list do not fit together:\n${privacy.clean(lines).join('\n')}`);
    return { text: `it ticks ${usable(all).length === 1 ? '1 entry' : `${usable(all).length} entries`} and takes the ticks away again` };
  } finally {
    await boxes.end();
  }
}

/** Opens addresses of the site that do not exist, and fails if people are lost there. */
async function checkNotFound(driver, { except }, { privacy }) {
  const all = await driver.missing();
  const found = all.flatMap(({ address, lines }) => lines.map((line) => `${address} ${line}`)).filter((line) => !except?.some((part) => line.includes(part)));
  if (found.length) throw new Error(`people are lost at an address that does not exist:\n${privacy.clean(found).join('\n')}`);
  return { text: `tried ${all.map(({ address }) => privacy.clean(address)).join(' and ')}` };
}

/** Refuses in the question about cookies, and fails if that is harder than to agree, if the page follows people all the same, or if it asks again. */
async function checkConsent(driver, step, { privacy, signal }) {
  const { accept, except, timeout = DEFAULT_TIMEOUT } = step;
  const target = Object.fromEntries([...TARGET, 'exact'].filter((name) => step[name] !== undefined).map((name) => [name, step[name]]));
  const isOn = async (what) => matchElements(await driver.elements(), what).length > 0;
  /** Whether it is on the screen, or leaves it, in time. */
  const turns = async (what, wanted, within) => {
    for (const until = Date.now() + within; ; await sleep(150, signal)) {
      if ((await isOn(what)) === wanted) return true;
      if (Date.now() > until) return false;
    }
  };
  const button = describe(step);
  const problems = [];
  const early = await driver.tracking();
  if (!(await turns(target, true, accept ? Math.min(timeout, SHORT_WAIT) : timeout))) {
    if (!accept || !(await isOn({ text: accept }))) throw new Error(`${button} is not on screen. Put this step right after the page is opened, while it asks about cookies. Some questions hide from programs, such as that of CookieConsent without hideFromBots: false`);
    throw new Error(`"${accept}" is on screen and ${button} is not, so to refuse takes more taps than to agree. Put both side by side`);
  }
  if (accept && !(await isOn({ text: accept }))) throw new Error(`"${accept}" is not on screen beside ${button}`);
  problems.push(...early.lines.map((line) => `before anybody chose, ${line}`));
  await runStep(driver, normalizeStep({ tap: target }), { signal });
  if (!(await turns(target, false, CLOSE_TIME))) throw new Error(`${button} still shows after the tap on it`);
  await sleep(CONSENT_REST, signal); // it can fade out
  const isLocked = await driver.isScrollLocked();
  const late = await driver.trackingDuring(() => driver.reload());
  problems.push(...late.lines.map((line) => `after the refusal, ${line}`));
  const comesBack = await isOn(target);
  if (comesBack) problems.push('the page asks again once it is opened anew, so it did not keep the refusal');
  else if (isLocked && !(await driver.isScrollLocked())) problems.push('the page cannot be scrolled after the tap, only once it is opened anew. Give back its overflow when the question closes');
  const lines = problems.filter((line) => !except?.some((part) => line.includes(part)));
  if (lines.length) throw new Error(`the page does not respect a refusal:\n${privacy.clean(lines).join('\n')}`);
  return { text: `nobody follows, and it does not ask again${late.denied ? `; Google got ${count(late.denied, 'request')} marked as refused, without a cookie` : ''}` };
}

/** Fails if people cannot put the page on their home screen as an app. */
async function checkInstallable(driver, { except }, { privacy }) {
  const { problems: all, name } = await driver.installable();
  const problems = all.filter((line) => !except?.some((part) => line.includes(part)));
  if (problems.length) throw new Error(`people cannot install this web app as they should:\n${privacy.clean(problems).join('\n')}`);
  return name ? { text: `installs as "${cutText(privacy.clean(name))}"` } : {};
}

/** Fails if the page stays empty, loads forever or says nothing when one of its requests for data fails. */
async function checkFailures(driver, { except, tap, answer }, { privacy, signal }) {
  if (tap) return checkRefusal(driver, tap, { except, answer, privacy, signal });
  const { problems: all, tried, more } = await driver.failures(answer);
  const problems = all.filter((line) => !except?.some((part) => line.includes(part)));
  if (problems.length) throw new Error(`the page does not cope with ${problems.length === 1 ? 'a request that fails' : `${problems.length} requests that fail`}:\n${privacy.clean(problems).join('\n')}`);
  if (!tried) return { text: 'the page asks for no data while it loads' };
  return { text: `let ${tried} ${tried === 1 ? 'request' : 'requests'} fail${wayOf(answer)}${more > 0 ? `; ${more} more were not tried` : ''}` };
}

/** Opens the page with other data in its answers, such as empty lists and long names, and fails if it breaks or does not fit any more. */
async function checkCopes(driver, { with: kinds = USUAL_KINDS, except }, { privacy }) {
  const { problems: all, tried, more, asked, hasParts } = await driver.copes(kinds);
  const say = (text) => (privacy.screenHidden ? '' : cutText(privacy.clean(text ?? '')));
  const lines = all.map(({ misfit, why, text, error, how, request }) => {
    const what = misfit ? misfitLine(misfit, say(misfit.text)) : `${why}${text && !privacy.screenHidden && !why.includes(`"${text}"`) ? ` in "${say(text)}"` : ''}${error ? `: ${error}` : ''}`;
    return `${request} ${how}: ${privacy.clean(what)}`;
  });
  const problems = lines.filter((line) => !except?.some((part) => line.includes(part)));
  if (problems.length) {
    const rest = problems.length > MAX_MISSING ? `\n... and ${problems.length - MAX_MISSING} more` : '';
    throw new Error(`the page does not cope with other data than today:\n${privacy.clean(problems.slice(0, MAX_MISSING)).join('\n')}${rest}`);
  }
  if (!tried) return { text: hasParts ? 'the server sends its lists in parts, so none gets long' : asked ? 'the data that this page loads holds no list and no text that it shows' : 'the page asks for no data while it loads' };
  return { text: `tried ${tried} ${tried === 1 ? 'change' : 'changes'} of its data${more > 0 ? `; ${more} more were not tried` : ''}` };
}

/** Chooses something, and fails if the address of the page does not lead somebody else to the same. */
async function checkShareable(driver, { steps, except, timeout = DEFAULT_TIMEOUT }, { privacy, signal }) {
  const rest = { timeout: Math.min(timeout, SAVED_TIME) };
  const before = await driver.atRest(rest);
  const start = driver.page.url();
  await doInner(driver, steps, 'choosing', { privacy, signal });
  const until = Date.now() + timeout;
  let after = await driver.atRest(rest);
  while (!hasChanged(before, after) && driver.page.url() === start && Date.now() < until) after = await driver.atRest(rest);
  const address = driver.page.url();
  if (!hasChanged(before, after)) throw new Error('these steps change nothing that people see, so there is nothing to share');
  const say = (text) => (privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(text))}"`);
  if (address === start) throw new Error(`the address stays ${privacy.clean(address)} after these steps, so whoever gets it does not see what was chosen. Write the choice into the address, such as ?color=green`);
  const other = await driver.asOther(address);
  const { missing, back, fields } = judgeShared(before, after, other);
  const some = (all, line) => [...all.slice(0, MAX_MISFITS).map((text) => line(say(text))), ...(all.length > MAX_MISFITS ? [`... and ${all.length - MAX_MISFITS} more`] : [])];
  const problems = [
    other.isEmpty && 'the page is empty',
    ...(other.isEmpty ? [] : [
      ...fields.map(({ label, value, now }) => `${say(label)} holds ${now ? say(now) : 'nothing'}, and not ${say(value)}`),
      ...some(missing, (text) => `${text} is missing`),
      ...some(back, (text) => `${text} shows, although it was gone after the choice`),
    ]),
  ].filter((line) => line && !except?.some((part) => line.includes(part)));
  if (problems.length) {
    const landed = other.landed.split('#')[0] === address.split('#')[0] ? '' : ` and lands on ${privacy.clean(other.landed)}`;
    throw new Error(`somebody else who opens ${privacy.clean(address)}${landed} does not see the same:\n${problems.join('\n')}`);
  }
  return { text: `${privacy.clean(address)} shows the same to somebody else` };
}

/** How long a question about cookies gets to fade out, and how long a button to refuse gets to come where the one to agree can be there already, in milliseconds. */
const CONSENT_REST = 500;
const SHORT_WAIT = 2_000;
/** How many lines of each kind are named. */
const MAX_SHOWN_LINES = 5;
/** How long a page gets to bring what is new after the steps of `assertFresh`, in milliseconds. */
const FRESH_TIME = 3_000;
/** How long a second tab gets to show what was done in the first, once somebody comes back to it, in milliseconds. */
const OTHER_TAB_TIME = 3_000;

/** Does the steps while a second tab is open, and fails if that tab still shows what was before. */
async function checkOtherTab(driver, { steps, except, timeout = DEFAULT_TIMEOUT }, { privacy, signal }) {
  const rest = { timeout: Math.min(timeout, SAVED_TIME) };
  const address = driver.page.url();
  const here = await driver.atRest(rest);
  const fresh = async () => {
    const tab = await driver.secondTab(address, rest);
    try {
      return await tab.atRest();
    } finally {
      await tab.end();
    }
  };
  const other = await driver.secondTab(address, rest);
  try {
    // What differs from one tab to the next by itself, such as an offer of the day, says nothing.
    const before = await other.atRest();
    const known = new Set(here.lines);
    await doInner(driver, steps, 'in the first tab', { privacy, signal });
    await driver.atRest(rest);
    for (const until = Date.now() + STORE_TIME; driver.loading() && Date.now() < until; ) await sleep(100, signal);
    const changes = changesOf(before, await fresh());
    const again = new Set(changes.came.length ? await fresh() : []);
    changes.came = changes.came.filter((line) => again.has(line));
    changes.went = changes.went.filter((line) => known.has(line));
    if (!changes.came.length && !changes.went.length) throw new Error('a tab that is opened after these steps shows the same as before, so there is nothing that another tab could miss');
    await other.wake();
    let missed;
    for (const until = Date.now() + Math.min(timeout, OTHER_TAB_TIME); ; await sleep(150, signal)) {
      missed = unnoticed(changes, before, await other.lines());
      if ((!missed.lacks.length && !missed.still.length) || Date.now() > until) break;
    }
    const say = (text) => (privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(text))}"`);
    const some = (all, line) => [...all.slice(0, MAX_SHOWN_LINES).map((text) => line(say(text))), ...(all.length > MAX_SHOWN_LINES ? [`... and ${all.length - MAX_SHOWN_LINES} more`] : [])];
    // A page that is another one now has so many lines that the bare numbers among them say nothing.
    const isMeant = (text, i, all) => !except?.some((part) => text.includes(part)) && (all.length <= MAX_SHOWN_LINES || /\p{L}{2}/u.test(text));
    const problems = [...some(missed.still.filter(isMeant), (text) => `it still shows ${text}`), ...some(missed.lacks.filter(isMeant), (text) => `it does not show ${text}`)];
    if (problems.length) throw new Error(`another tab with this page does not notice these steps when somebody comes back to it:\n${problems.join('\n')}\nListen for the event "storage" or a BroadcastChannel, or ask the server again on "visibilitychange"`);
    return { text: 'another tab shows it too' };
  } finally {
    await other.end();
  }
}

/** Does steps that change something, and fails if the page where they end shows something else than the same address opened anew. */
async function checkFresh(driver, { steps, except, timeout = DEFAULT_TIMEOUT }, { privacy, signal }) {
  const rest = { timeout: Math.min(timeout, SAVED_TIME) };
  const anew = async (address) => {
    const tab = await driver.secondTab(address, rest);
    try {
      return await tab.atRest();
    } finally {
      await tab.end();
    }
  };
  const start = driver.page.url();
  const { lines: before } = await driver.atRest(rest);
  const usual = await anew(start);
  await doInner(driver, steps, 'changing something', { privacy, signal });
  await driver.atRest(rest);
  for (const until = Date.now() + STORE_TIME; driver.loading() && Date.now() < until; ) await sleep(100, signal);
  const address = driver.page.url();
  const isBack = address.split('#')[0] === start.split('#')[0];
  // What two new tabs show differently, such as an offer of the day, says nothing.
  const [first, second] = [await anew(address), await anew(address)].map((lines) => new Set(lines));
  const stays = [...first].filter((line) => second.has(line));
  const old = [...new Set([...before, ...(isBack ? usual : [])])];
  const changes = changesOf(old, stays);
  changes.went = changes.went.filter((line) => before.includes(line) && !first.has(line) && !second.has(line) && (!isBack || usual.includes(line)));
  if (isBack && !changes.came.length && !changes.went.length) throw new Error('a tab that is opened after these steps shows the same as before them, so nothing could be old. Change something that this page shows');
  let missed;
  for (const until = Date.now() + Math.min(timeout, FRESH_TIME); ; await sleep(150, signal)) {
    missed = unnoticed(changes, before, (await driver.atRest({ timeout: 0 })).lines);
    if ((!missed.lacks.length && !missed.still.length) || Date.now() > until) break;
  }
  const say = (text) => (privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(text))}"`);
  const some = (all, line) => [...all.slice(0, MAX_SHOWN_LINES).map((text) => line(say(text))), ...(all.length > MAX_SHOWN_LINES ? [`... and ${all.length - MAX_SHOWN_LINES} more`] : [])];
  const isMeant = (text) => !except?.some((part) => text.includes(part));
  const problems = [...some(missed.still.filter(isMeant), (text) => `it still shows ${text}`), ...some(missed.lacks.filter(isMeant), (text) => `it does not show ${text}`)];
  if (problems.length) throw new Error(`${privacy.clean(address)} shows something old after these steps, until somebody loads it again:\n${problems.join('\n')}\nAfter a change, throw away what the app keeps of it, such as with invalidateQueries, mutate, revalidatePath or router.refresh`);
  return { text: 'the page shows the same as when it is opened anew' };
}

/** Opens the page and does the steps as usual and with an ad blocker, and fails if something is missing with it. */
async function checkWithBlocker(driver, { steps = [], block = [], except, timeout = DEFAULT_TIMEOUT }, { privacy, signal }) {
  const rest = { timeout: Math.min(timeout, SAVED_TIME) };
  const address = driver.page.url();
  const passes = (line) => except?.some((part) => line.includes(part));
  const play = async (name) => {
    for (const step of opening(address)) await runStep(driver, normalizeStep(step), { signal });
    const first = (await driver.atRest(rest)).lines;
    try {
      await doInner(driver, steps, name, { privacy, signal });
    } finally {
      play.last = [...new Set([...first, ...(await driver.atRest(rest)).lines])];
    }
    return play.last;
  };
  const usual = await play('without an ad blocker');
  const { stopped, errors, error } = await driver.withBlocker(block, () => play('with an ad blocker'));
  const now = play.last;
  if (signal?.aborted) throw error;
  if (!stopped.length) return { text: `the page asks for nothing that ad blockers stop${block.length ? '' : '. To stop a tracker of your own, name a part of its address in block'}` };
  const names = `${stopped.slice(0, MAX_SHOWN_LINES).join(', ')}${stopped.length > MAX_SHOWN_LINES ? ` and ${stopped.length - MAX_SHOWN_LINES} more` : ''}`;
  const say = (text) => (privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(text))}"`);
  let lacks = changesOf(now, usual).came.filter((line) => !passes(line));
  // What differs each time by itself says nothing.
  if (error || lacks.length) {
    const again = new Set(await play('without an ad blocker'));
    lacks = lacks.filter((line) => again.has(line));
  }
  const problems = [
    ...(error ? [privacy.clean(error.message)] : []),
    ...(!now.length && usual.length ? ['the page is empty'] : [...lacks.slice(0, MAX_SHOWN_LINES).map((line) => `${say(line)} does not come`), ...(lacks.length > MAX_SHOWN_LINES ? [`... and ${lacks.length - MAX_SHOWN_LINES} more`] : [])]),
  ].filter((line) => !passes(line));
  if (!problems.length) return { text: `all comes without ${privacy.clean(names)} too` };
  const reasons = errors.filter((line) => line.startsWith('error in the page')).slice(0, 3).map((line) => privacy.clean(line));
  throw new Error(`the page does not work with an ad blocker, which stops ${privacy.clean(names)}:\n${[...problems, ...reasons].join('\n')}\nDo not wait for a tracker and do not take for granted that it is there: window.gtag?.(...)`);
}

/** How the browser keeps nothing for a page, and who has it so. */
const NO_STORAGE = { refused: 'where the browser refuses to keep anything for the page, as with all cookies blocked', full: 'where there is no space left to keep anything for the page' };

/** Opens the page and does the steps as usual and while the browser keeps nothing for it, and fails if something is missing then. */
async function checkWithoutStorage(driver, { steps = [], except, timeout = DEFAULT_TIMEOUT }, { privacy, signal }) {
  const rest = { timeout: Math.min(timeout, SAVED_TIME) };
  const address = driver.page.url();
  const passes = (line) => except?.some((part) => line.includes(part));
  const play = async (name) => {
    play.last = [];
    for (const step of opening(address)) await runStep(driver, normalizeStep(step), { signal });
    const first = (await driver.atRest(rest)).lines;
    try {
      await doInner(driver, steps, name, { privacy, signal });
    } finally {
      play.last = [...new Set([...first, ...(await driver.atRest(rest)).lines])];
    }
    return play.last;
  };
  const usual = await play('as usual');
  const seen = [];
  for (const how of Object.keys(NO_STORAGE)) {
    const { isAsked, errors, error } = await driver.withoutStorage(how, () => play('without storage'));
    if (signal?.aborted) throw error;
    seen.push({ how, isAsked, errors, error, now: play.last });
  }
  // The page is as the steps leave it, and what differs each time by itself says nothing.
  const again = new Set(await play('as usual'));
  const say = (text) => (privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(text))}"`);
  const parts = seen.flatMap(({ how, errors, error, now }) => {
    const lacks = changesOf(now, usual).came.filter((line) => again.has(line) && !passes(line));
    const problems = [
      ...(error ? [privacy.clean(error.message)] : []),
      ...(!now.length && usual.length ? ['the page is empty'] : [...lacks.slice(0, MAX_SHOWN_LINES).map((line) => `${say(line)} does not come`), ...(lacks.length > MAX_SHOWN_LINES ? [`... and ${lacks.length - MAX_SHOWN_LINES} more`] : [])]),
    ].filter((line) => !passes(line));
    if (!problems.length) return [];
    const reasons = errors.filter((line) => line.startsWith('error in the page')).slice(0, 3).map((line) => privacy.clean(line));
    return [`${NO_STORAGE[how]}:\n${[...problems, ...reasons].join('\n')}`];
  });
  if (parts.length) throw new Error(`the page does not work ${parts.join('\nand ')}\nPut try { ... } catch around each use of localStorage, sessionStorage and indexedDB, and go on without what they keep`);
  return { text: seen.some(({ isAsked }) => isAsked) ? 'all comes too where the browser keeps nothing for the page' : 'the page asks for nothing that the browser keeps for it' };
}

/** Letters with less contrast than this are hard to read for everybody, and WCAG asks for at least as much of the largest. */
const HARD_TO_READ = 3;

/** What people cannot read or reach on the page as it looks now, each by a key that stays the same, with the line that tells it. */
async function looksHere(driver) {
  const [{ found }, wrong] = await Promise.all([driver.pale(), driver.misfits()]);
  return new Map([
    ...found.filter(({ ratio }) => ratio < HARD_TO_READ).map((e) => [`pale ${e.text}`, (say) => `${say(e.text)} can hardly be read: ${e.words} on ${e.ground} is ${e.ratio}:1`]),
    ...wrong.map((e) => [`misfit ${e.kind} ${e.name} ${e.text ?? ''}`, (say) => misfitLine(e, e.text && say(e.text).replace(/^"|"$/g, ''))]),
  ]);
}

/** Opens the page and does the steps as usual and as in older browsers, which lack what scripts can use today, and fails if something is missing then. */
async function checkOldBrowsers(driver, { browser: names = USUAL_OLD, steps = [], except, timeout = DEFAULT_TIMEOUT }, { privacy, signal }) {
  const rest = { timeout: Math.min(timeout, SAVED_TIME) };
  const address = driver.page.url();
  const passes = (line) => except?.some((part) => line.includes(part));
  const play = async (name) => {
    play.last = [];
    for (const step of opening(address)) await runStep(driver, normalizeStep(step), { signal });
    const first = (await driver.atRest(rest)).lines;
    try {
      await doInner(driver, steps, name, { privacy, signal });
    } finally {
      play.last = [...new Set([...first, ...(await driver.atRest(rest)).lines])];
      play.looks = await looksHere(driver);
    }
  };
  const { scripts, styles, errors: known } = await driver.withFiles(() => play('as usual'));
  const usual = play.last;
  const looks = play.looks;
  const seen = [];
  for (const browser of names.map(oldBrowser)) {
    const missing = await missingIn(browser);
    const unreadable = new Map();
    for (const [url, code] of scripts) {
      const why = await unreadableIn(browser, code);
      if (why) unreadable.set(url, why);
    }
    const noLookbehind = Boolean(await unreadableIn(browser, '/(?<=a)b/'));
    const { news, since } = newStyles(browser);
    const { errors, error, gone } = await driver.asOldBrowser({ missing, unreadable, styles, news, noLookbehind, noSets: missing.some(({ name }) => name === 'RegExp.unicodeSets') }, () => play(`in ${browser.label}`));
    if (signal?.aborted) throw error;
    seen.push({ browser, missing, unreadable, errors: errors.filter((line) => line.startsWith('error in the page') && !known.includes(line)), error, now: play.last, looks: play.looks, gone: gone.map((name) => ({ name, since: since.get(name) })) });
  }
  // The page is as the steps leave it, and what differs each time by itself says nothing.
  await play('as usual');
  const again = new Set(play.last);
  const either = new Map([...looks, ...play.looks]);
  const say = (text) => (privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(text))}"`);
  const fileOf = (url) => privacy.clean(decodeURI(new URL(url).pathname).split('/').at(-1) || url);
  const came = (since, { name }) => (since === '-' ? `no ${name} has it` : `it came with ${name} ${since}`);
  const parts = seen.flatMap(({ browser, missing, unreadable, errors, error, now, looks: there, gone }) => {
    const lost = changesOf(now, usual).came.filter((line) => again.has(line) && !passes(line));
    const reasons = errors.filter((line) => !passes(line)).map((line) => ({ line, named: namedIn(line, missing) }));
    const problems = [
      ...(error ? [privacy.clean(error.message)] : []),
      ...(!now.length && usual.length ? ['the page is empty'] : [...lost.slice(0, MAX_SHOWN_LINES).map((line) => `${say(line)} does not come`), ...(lost.length > MAX_SHOWN_LINES ? [`... and ${lost.length - MAX_SHOWN_LINES} more`] : [])]),
      ...[...unreadable].slice(0, MAX_SHOWN_LINES).map(([url, { name, since }]) => `nothing of ${fileOf(url)} runs, because of ${name}: ${came(since, browser)}`),
    ].filter((line) => !passes(line));
    // Without styles that are gone, other looks come from elsewhere, such as a script that asks for the browser.
    const other = gone.length ? [...there].filter(([key]) => !either.has(key)).map(([, tell]) => tell(say)).filter((line) => !passes(line)) : [];
    const shown = gone.length ? changesOf([...usual, ...again], now).came.filter((line) => !passes(line)) : [];
    const look = [...(problems.length ? [] : shown.slice(0, MAX_SHOWN_LINES).map((line) => `${say(line)} shows there, and not otherwise`)), ...other.slice(0, MAX_SHOWN_LINES), ...(other.length > MAX_SHOWN_LINES ? [`... and ${other.length - MAX_SHOWN_LINES} more that look wrong`] : [])];
    if (look.length || problems.length) look.push(...(gone.length ? [`styles that it does not know: ${gone.slice(0, MAX_SHOWN_LINES).map((one) => `${one.name} (${came(one.since, browser)})`).join(', ')}`] : []));
    problems.push(...look);
    // An error that comes only there is a mistake also where all texts are there, such as a button that does nothing.
    if (!problems.length && !reasons.length) return [];
    const why = reasons.map(({ line, named }) => `${privacy.clean(line)}${named.length ? `. ${named[0].name.replace('Window.', '')}: ${came(named[0].since, browser)}` : ''}`);
    return [`in ${browser.label}:\n${[...problems, ...[...new Set(why)].slice(0, 3)].join('\n')}`];
  });
  if (parts.length) throw new Error(`the page does not work ${parts.join('\nand ')}\nAsk first whether it is there, bring a stand-in such as core-js, write an older style before a new one, or let the build write for older browsers`);
  return { text: `all comes in ${seen.map(({ browser }) => browser.label).join(' and ')} too` };
}

/** How far the clock is off when nobody says: what a device shows that was set to the time of another place, but not to its zone. */
const CLOCK_OFF = '3h';

/** Does the steps as usual and on a device whose clock is behind or ahead, and fails if the page shows impossible times or breaks then. */
async function checkWrongClock(driver, { by: length = CLOCK_OFF, steps = [], except, timeout = DEFAULT_TIMEOUT }, { privacy, signal }) {
  const rest = { timeout: Math.min(timeout, SAVED_TIME) };
  const by = millisecondsOf(length);
  const address = driver.page.url();
  const passes = (line) => except?.some((part) => line.includes(part));
  const play = async (off, name) => {
    let seen = { lines: [] };
    const { errors, error } = await driver.withClockOff(off, async () => {
      const lines = [];
      const look = async () => {
        lines.push(...(await driver.atRest(rest)).lines);
        seen = { lines, place: new URL(driver.page.url()).pathname, language: await driver.pageLanguage() };
      };
      for (const step of opening(address)) await runStep(driver, normalizeStep(step), { signal });
      await look();
      if (!steps.length) return;
      try {
        await doInner(driver, steps, name, { privacy, signal });
      } finally {
        await look();
      }
    });
    if (signal?.aborted) throw error;
    return { ...seen, errors: errors.filter((line) => line.startsWith('error in the page')), error };
  };
  const first = await play(0, 'as usual');
  if (first.error) throw first.error;
  const wrong = [];
  for (const [off, way] of [[-by, 'behind'], [by, 'ahead']]) wrong.push({ name: `with a clock that is ${timeInWords(by)} ${way}`, ...(await play(off, `with a clock that is ${way}`)) });
  // What differs each time by itself says nothing. Afterwards the page is as the steps leave it.
  const last = await play(0, 'as usual');
  for (const step of opening(address)) await runStep(driver, normalizeStep(step), { signal });
  await doInner(driver, steps, 'as usual', { privacy, signal });
  const usual = [first, last];
  const say = (text) => (privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(text))}"`);
  const few = (lines) => [...lines.slice(0, MAX_SHOWN_LINES), ...(lines.length > MAX_SHOWN_LINES ? [`... and ${lines.length - MAX_SHOWN_LINES} more`] : [])];
  const parts = wrong.flatMap(({ name, lines, place, language, errors, error }) => {
    const leads = place && usual.every((one) => one.place !== place) && `the page leads to ${privacy.clean(place)}`;
    const lost = lostTexts(lines, usual.map((one) => one.lines)).filter((line) => !passes(line));
    const problems = [
      ...new Set([
        ...wrongTimes(lines, usual.map((one) => one.lines), language).filter((line) => !passes(line)).map((line) => `${say(line)} shows`),
        ...(leads ? [leads] : []),
        ...(error && !last.error ? [privacy.clean(error.message)] : []),
        ...(!leads && !error ? lost.map((line) => `${say(line)} does not show`) : []),
        ...errors.filter((line) => usual.every((one) => !one.errors.includes(line))).map((line) => privacy.clean(line)),
      ]),
    ].filter((line) => !passes(line));
    return problems.length ? [`${name}:\n${few(problems).join('\n')}`] : [];
  });
  if (parts.length) throw new Error(`the page trusts the clock of the device, which can be wrong:\n${parts.join('\n')}\nCount from a time that the server sends along, show "just now" for what would lie ahead and 0 for what would be below it, and let the server say when a session or an offer ends`);
  return { text: `nothing breaks with a clock that is ${timeInWords(by)} behind or ahead` };
}

/** Does the steps as usual and while the browser translates the page, and fails if the page breaks or shows old texts then. */
async function checkTranslating(driver, { steps, except, timeout = DEFAULT_TIMEOUT }, { privacy, signal }) {
  const rest = { timeout: Math.min(timeout, SAVED_TIME) };
  const address = driver.page.url();
  const passes = (line) => except?.some((part) => line.includes(part));
  let first;
  let end;
  const open = async () => {
    for (const step of opening(address)) await runStep(driver, normalizeStep(step), { signal });
    first = (await driver.atRest(rest)).lines;
  };
  const work = async (name) => {
    try {
      await doInner(driver, steps, name, { privacy, signal });
    } finally {
      end = (await driver.atRest(rest)).lines;
    }
  };
  const play = async () => {
    await open();
    await work('as usual');
    return end;
  };
  const usual = await play();
  if (usual.join('\n') === first.join('\n')) throw new Error('no text on the page changes with these steps, so a translation has nothing to break. Name steps that change one, such as [{ tap: Add to cart }]');
  const { count: texts, errors, error } = await driver.whileTranslated(open, () => work('while the browser translates the page'));
  if (signal?.aborted) throw error;
  if (texts === 'no') return { text: 'the page asks browsers not to translate it, so people who need that cannot read it' };
  const [start, now] = [first, end];
  // The page is as the steps leave it, and what differs each time by itself says nothing.
  const again = await play();
  const say = (text) => (privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(text))}"`);
  const some = (all, line) => [...all.slice(0, MAX_SHOWN_LINES).map((text) => line(say(text))), ...(all.length > MAX_SHOWN_LINES ? [`... and ${all.length - MAX_SHOWN_LINES} more`] : [])];
  const isNew = (line) => !passes(line);
  const lacks = changesOf(now, usual).came.filter((line) => again.includes(line) && isNew(line));
  const still = changesOf(usual, now).came.filter((line) => start.includes(line) && !again.includes(line) && isNew(line));
  const problems = [
    ...(error ? [privacy.clean(error.message)] : []),
    ...(!now.length && usual.length ? ['the page is empty'] : [...some(still, (text) => `it still shows ${text}`), ...some(lacks, (text) => `${text} does not come`)]),
  ].filter(isNew);
  if (!problems.length) return { text: `the steps work while the browser translates the page too, with ${count(texts, 'text')}` };
  const reasons = errors.filter((line) => line.startsWith('error in the page')).slice(0, 3).map((line) => privacy.clean(line));
  throw new Error(`the page breaks while the browser translates it, as Chrome does for people who read another language:\n${[...problems, ...reasons].join('\n')}\nChrome puts <font> elements in the place of texts. Give a text that changes an element of its own, such as <span>{count}</span> beside other words, or translate="no"`);
}

/** How much of the height bars have to leave free. */
const FREE = 0.5;
const WHEN = { now: '', sideways: 'with the phone held sideways, ', large: 'with text of twice the size, ' };

/** Looks at the start and the end of the page, and fails if people cannot see them for bars, or see little of the page. */
async function checkBars(driver, { except }, { privacy }) {
  const seen = await driver.barsHere();
  const say = (text) => (privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(text))}"`);
  const known = new Set();
  const problems = seen.flatMap(({ how, free, height, bars, start, end }) => {
    const lines = [];
    for (const [side, hidden] of [['end', end], ['start', start]]) {
      const all = hidden.filter(({ text }) => !known.has(side + text));
      for (const { text } of all) known.add(side + text);
      if (!all.length) continue;
      const [first] = [...all].sort((a, b) => Number(b.isControl) - Number(a.isControl));
      const size = bars.find(({ name }) => name === first.bar)?.height;
      lines.push(`${WHEN[how]}${say(first.text)}${all.length > 1 ? ` and ${all.length - 1} more` : ''} at the ${side} of the page ${all.length > 1 ? 'lie' : 'lies'} behind ${privacy.clean(first.bar)}, and no scrolling brings ${all.length > 1 ? 'them' : 'it'} out. Give the page a padding at the ${side === 'end' ? 'bottom' : 'top'}${size ? ` of ${size}px` : ' as high as the bar'}`);
    }
    if (free < FREE) lines.push(`${WHEN[how]}${bars.map(({ name, height: high }) => `${privacy.clean(name)} (${high}px)`).join(' and ')} leave only ${Math.round(free * 100)}% of the ${height}px of the screen for the page. Let bars scroll away where the screen is low, as with @media (min-height: 500px) around position: fixed`);
    return lines;
  }).filter((line) => !except?.some((part) => line.includes(part)));
  if (problems.length) throw new Error(`bars that stay in their place are in the way:\n${problems.join('\n')}`);
  const count = Math.max(...seen.map(({ bars }) => bars.length));
  return { text: count ? `${count === 1 ? 'the bar hides' : `${count} bars hide`} nothing for good and leave${count === 1 ? 's' : ''} at least ${Math.round(Math.min(...seen.map(({ free }) => free)) * 100)}% of the screen free` : 'no bar stays in its place on this page' };
}

/** Fails if the page is not laid out as people need it who read from right to left, as in Arabic or Hebrew. */
async function checkRightToLeft(driver, { except }, { privacy }) {
  await driver.linesAtRest(); // a list can still be on its way
  const { lang, isRight, direction, root, isTurned, found } = await driver.rightToLeftHere();
  const say = (text) => (privacy.screenHidden ? 'another' : text.startsWith('<') ? privacy.clean(text) : `"${cutText(privacy.clean(text))}"`);
  const what = ({ text, tag }) => `${text && !privacy.screenHidden ? `"${cutText(privacy.clean(text))}" ` : ''}${privacy.clean(tag)}`;
  const lines = [];
  if (direction !== 'rtl') {
    if (isTurned) lines.push(`the page does not turn with dir="rtl": its CSS says direction: ltr for ${root === 'rtl' ? 'body' : 'html'}. Take that line out`);
    else lines.push(`the page is in a language that is written from right to left and is laid out from left to right. Write <html lang="${privacy.clean(lang)}" dir="rtl">`);
  }
  for (const all of groupBy(found, ({ kind, tag, side, css, from }) => (from ? [kind, side, css, from] : [kind, tag, side, css]).join(' ')).values()) {
    const [first] = all;
    const { kind, side, css, use, from, gap, other, more, ground } = first;
    const name = `${what(first)}${all.length > 1 ? ` and ${all.length - 1} more like it` : ''}`;
    const [stays, touches] = all.length > 1 ? ['stay', 'touch'] : ['stays', 'touches'];
    if (from) lines.push(`${name} ${stays} at the ${side}, since ${privacy.clean(from)} has ${css}. Use ${use} there`);
    else if (kind === 'out') lines.push(`${name} ${all.length > 1 ? 'stick' : 'sticks'} out of ${privacy.clean(ground)} by ${more}px. Look for left, right, float or text-align in its CSS, and use the start and the end in their place`);
    else if (kind === 'side') lines.push(`${name} ${stays} at the ${side}. Use ${use} in place of ${css}`);
    else if (kind === 'gap') lines.push(`${name} ${touches} ${say(other)}, from which it is ${gap}px away else. Use margin-inline-start and margin-inline-end, or gap, in place of margin-left and margin-right`);
    else if (kind === 'over') lines.push(`${name} and ${say(other)} lie over each other. Use padding-inline-start and inset-inline-start in place of padding-left and left`);
    else lines.push(`the page scrolls ${more}px to the side${first.tag ? `, as far as ${what(first)}` : ''}. Something stands out at the left there, such as what is hidden with left: -9999px. Hide it with clip-path: inset(50%)`);
  }
  const problems = lines.filter((line) => !except?.some((part) => line.includes(part)));
  if (problems.length) throw new Error(`the page is not right for people who read from right to left, as in Arabic or Hebrew:\n${problems.slice(0, MAX_AWKWARD).join('\n')}${problems.length > MAX_AWKWARD ? `\n... and ${problems.length - MAX_AWKWARD} more` : ''}`);
  return { text: isTurned ? 'everything changes sides when the page is laid out from right to left' : `the page is laid out from right to left${isRight ? '' : ', although its texts are not'}` };
}

/** Fails if something goes missing in a contrast theme of Windows, which replaces the colors of a page. */
async function checkHighContrast(driver, { except }, { privacy }) {
  await driver.linesAtRest();
  const { found, count, isLong } = await driver.highContrastHere();
  const INSTEAD = {
    mask: (tag) => `its icon is a mask over a background color, and the theme takes that color. Write @media (forced-colors: active) { ${tag} { background-color: CanvasText } }`,
    svg: () => 'its icon keeps the color that is written into it. Use fill="currentColor" or stroke="currentColor" in the SVG',
    img: () => 'its picture keeps its colors. Put one with another color into a <picture> with media="(forced-colors: active)", or use an SVG with currentColor',
    background: () => 'it is drawn with background colors alone, which the theme takes. Give its parts a border: 1px solid transparent, which shows there only',
  };
  const TELL = {
    gone: ({ by, part }) => `shows nothing there: ${INSTEAD[by](privacy.clean(part))}`,
    edge: () => 'has no edge, so nobody sees where to type: it is set off by its background or a shadow alone. Give it a border: 1px solid transparent, which shows there only',
    state: () => 'looks the same as one that is not chosen: only colors or a shadow tell it. Add a border, an underline or a tick',
    focus: () => 'does not show when the keyboard is on it: it has a color or a box-shadow in place of an outline. Write outline: 2px solid transparent in place of outline: none',
  };
  const lines = [];
  for (const all of groupBy(found, ({ what, by, part, in: themes }) => [what, by, by === 'mask' && part, themes].join(' ')).values()) {
    const [first] = all;
    const name = first.name && !privacy.screenHidden ? `"${cutText(privacy.clean(first.name))}"` : '';
    const more = all.length > 1 ? ` and ${all.length - 1} more like it` : '';
    const where = first.in.length > 1 ? '' : ` (only in a theme with ${first.in[0] === 'dark' ? 'white on black' : 'black on white'})`;
    lines.push(`${name && `${name} `}<${privacy.clean(first.tag)}>${more} ${TELL[first.what](first)}${where}`);
  }
  const problems = lines.filter((line) => !except?.some((part) => line.includes(part)));
  if (problems.length) throw new Error(`something goes missing in the contrast themes of Windows, which replace the colors of a page:\n${problems.slice(0, MAX_AWKWARD).join('\n')}${problems.length > MAX_AWKWARD ? `\n... and ${problems.length - MAX_AWKWARD} more` : ''}`);
  if (!count) return { text: 'there is no button, field or picture here that a contrast theme could hide' };
  return { text: `${count === 1 ? 'the button, field or picture shows' : `all ${count} buttons, links, fields and pictures show`} in the contrast themes of Windows${isLong ? ', as far as the first screens of this page go' : ''}` };
}

/** How high the address bar of a phone's browser is, about: 81 points in Safari on an iPhone 14, 56 in Chrome on Android. */
const ADDRESS_BAR = 80;

/** Fails if the address bar of a phone pushes something off the screen, since `100vh` does not count it. */
async function checkFullHeight(driver, { except }, { privacy }) {
  const seen = await driver.fullHeightHere(ADDRESS_BAR);
  if (!seen) return { text: 'nothing here goes by the height of a phone. Set device: Pixel 9 or an iPhone for this step' };
  const unread = seen.unread ? `. ${seen.unread === 1 ? 'A style sheet' : `${seen.unread} style sheets`} of another site could not be read` : '';
  if (!seen.uses) return { text: `nothing here goes by the height of a phone in vh${unread}` };
  const say = (text) => (privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(text))}"`);
  const passes = (line) => except?.some((part) => line.includes(part));
  const list = (hidden, tell) => {
    const all = [...hidden].sort((a, b) => Number(!!b.isControl) - Number(!!a.isControl)).filter(({ text }, i, some) => some.findIndex((one) => one.text === text) === i).filter((one) => !passes(tell(one)));
    return [...all.slice(0, MAX_MISFITS).map(tell), ...(all.length > MAX_MISFITS ? [`... and ${all.length - MAX_MISFITS} more`] : [])];
  };
  const problems = [
    ...list(seen.hidden.filter(({ isLost }) => isLost), ({ text, by, isHigh }) => `${say(text)} ${isHigh ? 'begins' : 'ends'} ${by}px ${isHigh ? 'over' : 'under'} the edge of the screen, and nothing there scrolls`),
    ...list(seen.hidden.filter(({ isLost }) => !isLost), ({ text, by }) => `${say(text)} ends ${by}px under the edge of the screen until somebody scrolls`),
  ];
  if (problems.length) throw new Error(`while the browser of a phone shows its address bar, which 100vh does not count:\n${problems.join('\n')}\nUse 100dvh in place of 100vh (h-dvh in place of h-screen in Tailwind)`);
  return { text: `the address bar of a phone hides nothing${unread}` };
}

/** Fails if the scripts of a page do not fit what its server sent, or lose what people do before they are there. */
async function checkStartOfPage(driver, { except }, { privacy }) {
  const seen = await driver.comesAlive();
  const say = (text) => (privacy.screenHidden ? 'a text' : `"${cutText(privacy.clean(text))}"`);
  const lines = judgeStart(seen, say).filter((line) => !except?.some((part) => line.includes(part)));
  if (lines.length) throw new Error(`the page of the server and its scripts do not fit together:\n${lines.join('\n')}`);
  if (!seen.late) return { text: 'this page loads no script, so nothing takes it over' };
  if (!seen.sent.length) return { text: 'the server sends an empty page that scripts fill, so there is nothing that could differ' };
  const parts = [seen.tried.length && `no script objects to what the server sent, also for people ${seen.tried.join(', ')}`, seen.typed && `${count(seen.typed, 'field keeps', 'fields keep')} what people type before the scripts are there`].filter(Boolean);
  return { text: parts.join('; ') };
}

/** Fails if something on the page catches the finger or the wheel, so that people do not get past it. */
async function checkScrolls(driver, { except }, { privacy }) {
  await driver.linesAtRest(); // a map can come late
  const { isLonger, isLocked, traps, tried, more, isPhone } = await driver.trapsHere();
  const lines = [
    isLocked && 'the page is longer than the screen and does not scroll, because overflow: hidden stands on html or body, as a menu or a dialog can leave it behind',
    ...traps.map(({ name, label, isMap }) => {
      const what = `${privacy.clean(name)}${label && !privacy.screenHidden ? ` "${cutText(privacy.clean(label))}"` : ''}`;
      const advice = isPhone
        ? isMap ? 'Let one finger scroll the page and two move the map, such as with cooperativeGestures or gestureHandling: "cooperative"' : 'Give it touch-action: pan-y and no overscroll-behavior: contain, or leave room beside it'
        : isMap ? 'Let it zoom only with Ctrl held, or after a click' : 'Let its script leave the wheel alone, and give it no overscroll-behavior: contain';
      return `${what} catches ${isPhone ? 'the finger and fills the width of the screen' : 'the wheel'}, so the page stands still over it. ${advice}`;
    }),
  ].filter(Boolean).filter((line) => !except?.some((part) => line.includes(part)));
  if (lines.length) throw new Error(`people get stuck while they scroll:\n${lines.join('\n')}`);
  if (!isLonger) return { text: 'the page fits on the screen, so there is nothing to scroll' };
  if (!tried && !traps.length) return { text: 'nothing large on this page could catch the finger or the wheel' };
  return { text: `the page goes on over ${count(tried, 'map, frame or box', 'maps, frames and boxes')}${more ? `; ${more} more were not tried` : ''}` };
}

/** How many texts `assertSelectable` tries to copy. */
const MOST_COPIED = 40;

/** Fails if people cannot copy what they need from the page, or get something else with it. */
async function checkSelectable(driver, { except }, { privacy }) {
  await driver.linesAtRest(); // an order can come from a server
  const { results, more } = await driver.selects(MOST_COPIED);
  const say = (text) => (privacy.screenHidden ? 'a text' : `"${cutText(privacy.clean(text))}"`);
  const lines = judgeSelectable(results).map(({ text, what, more: others }) => {
    const says = typeof what === 'string' ? what : what.adds ? `brings ${say(what.adds)} along, which a script of the page adds` : `becomes ${say(what.becomes)} on the clipboard, because a script of the page changes it`;
    return `${say(text)}${others ? ` and ${others} more` : ''}: ${says}`;
  }).filter((line) => !except?.some((part) => line.includes(part)));
  if (lines.length) throw new Error(`people cannot copy what they need from this page:\n${lines.join('\n')}`);
  if (!results.length) return { text: 'there is no number, code or longer text here that people would copy' };
  return { text: `${count(results.length, 'text can be copied as it shows', 'texts can be copied as they show')}${more ? `; ${more} more were not tried` : ''}` };
}

/** Fails if a link calls or writes to somebody else than it shows, or to nobody. */
async function checkContacts(driver, { except }, { privacy }) {
  await driver.linesAtRest(); // contact details can come from a server
  const { wrong, numbers, mails } = judgeContacts(await driver.contactsHere());
  const lines = wrong.map(({ name, what }) => (privacy.screenHidden ? 'a phone number or a mail address is wrong' : privacy.clean(`"${cutText(name)}" ${what}`))).filter((line) => !except?.some((part) => line.includes(part)));
  if (lines.length) throw new Error(`people do not reach whom they want to:\n${lines.join('\n')}`);
  if (!numbers && !mails) return { text: 'no link here calls or writes to somebody' };
  const parts = [numbers && count(numbers, 'link to a phone number', 'links to phone numbers'), mails && count(mails, 'link to a mail address', 'links to mail addresses')].filter(Boolean);
  return { text: `${parts.join(' and ')} ${numbers + mails === 1 ? 'fits' : 'fit'} what shows` };
}

/** How many texts at one edge `assertNotch` names. */
const MOST_AT_EDGE = 3;

/** Fails if the camera in the screen of a phone or its home bar lies over buttons or texts. */
async function checkNotch(driver, { except }, { privacy }) {
  const result = await driver.notchHere();
  if (!result) return { text: 'a computer has no camera in its screen. Set device: Pixel 9 for this step' };
  if (!result.isWhole) return { text: 'the phone keeps this page away from its camera and its home bar, as it has no viewport-fit=cover' };
  const say = (text) => (privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(text))}"`);
  const EDGE = { top: ['upper', 'camera and the clock'], bottom: ['lower', 'home bar'], left: ['left', 'camera'], right: ['right', 'camera'] };
  const lines = result.seen.flatMap(({ how, found, insets }) => Object.keys(EDGE).flatMap((side) => {
    const all = found.filter((one) => one.side === side).sort((a, b) => Number(b.isControl) - Number(a.isControl));
    const [edge, what] = EDGE[side];
    const tell = ({ text, by }) => `${how}, ${say(text)} reaches ${by} px into the ${insets[side]} px at the ${edge} edge that the ${what} needs`;
    const left = all.filter((one) => !except?.some((part) => tell(one).includes(part)));
    return [...left.slice(0, MOST_AT_EDGE).map(tell), ...(left.length > MOST_AT_EDGE ? [`${how}, ${left.length - MOST_AT_EDGE} more at the ${edge} edge`] : [])];
  }));
  if (lines.length) throw new Error(`the page takes the whole screen of a phone, and something lies under its camera or its home bar:\n${lines.join('\n')}\nAdd the room to the padding there, such as padding-bottom: env(safe-area-inset-bottom), or take viewport-fit=cover out`);
  return { text: 'nothing lies under the camera or the home bar of a phone, upright and sideways' };
}

/** Does the steps twice, the second time without the files that they load, as in a tab from before a release, and fails if people are stuck there. */
async function checkNewVersion(driver, { steps, except, timeout = DEFAULT_TIMEOUT }, { privacy, signal }) {
  const rest = { timeout: Math.min(timeout, SAVED_TIME) };
  const address = driver.page.url();
  const before = (await driver.atRest(rest)).lines;
  const back = async () => {
    for (const step of opening(address)) await runStep(driver, normalizeStep(step), { signal });
    return (await driver.atRest(rest)).lines;
  };
  let usual;
  const parts = await driver.partsFor(async () => {
    await doInner(driver, steps, 'in the version that is online', { privacy, signal });
    usual = (await driver.atRest(rest)).lines;
  });
  if (!parts.length) return { text: 'these steps load no further part of the app, so a tab from before a release has all that it needs for them' };
  const first = await back();
  const names = (all) => all.map((one) => privacy.clean(decodeURIComponent(new URL(one).pathname)));
  let now;
  const { asked, isNew, error } = await driver.withoutParts(parts, async () => {
    try {
      await doInner(driver, steps, 'in a tab from before a release', { privacy, signal });
    } finally {
      now = (await driver.atRest(rest)).lines;
    }
  });
  if (signal?.aborted) throw error;
  if (!asked.length) return { text: 'the browser kept all further parts of the app that these steps need' };
  const say = (text) => (privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(text))}"`);
  let problem;
  let text = 'people learn that they have to load the page again';
  if (isNew) {
    // It can show the first page again, and then one more tap leads on.
    text = 'the page opens itself anew and goes on';
    const isThere = () => changesOf(first, usual).came.every((line) => now.includes(line) || except?.some((part) => line.includes(part)));
    if (error || !isThere()) {
      await doInner(driver, steps, 'after the page opened itself anew', { privacy, signal });
      now = (await driver.atRest(rest)).lines;
      if (!isThere()) problem = 'the page opens itself anew, but the steps do not lead on after that either';
      text = 'the page opens itself anew, and doing the same once more leads on';
    }
  } else problem = judgeOldTab({ before: [...before, ...first], usual, now, parts: names(asked), say, passes: (line) => except?.some((part) => line.includes(part)) });
  if (!isNew && usual.every((line) => now.includes(line))) text = 'the page does the same without the parts that are gone';
  await back();
  if (problem) throw new Error(`a tab that was open during a release breaks: ${problem}.\nLoad the page again once when a part of the app does not come, as with the event "vite:preloadError" or a catch behind import(), or keep the files of the last version online`);
  return { text };
}

/** Follows the links to parts of the page, and fails if people do not land on one, or if its address does not lead there. */
async function checkJumps(driver, { except }, { privacy }) {
  const { jumps, more } = await driver.followJumps();
  if (!jumps.length) return { text: 'no link on this page leads to a part of it' };
  const say = (text) => `"${cutText(privacy.clean(text))}"`;
  const behind = ({ name, isBar, bottom }) => `behind ${name ? say(name) : 'something'} that stays ${isBar ? `at the top. Give the part the style scroll-margin-top: ${bottom}px` : 'in its place'}`;
  const problems = jumps.flatMap(({ hash, name, landed, focus, opened }) => {
    const lines = [];
    if (landed.over) lines.push(`${say(name)} leads to a part that lies ${behind(landed.over)}`);
    else if (!landed.isIn) lines.push(`${say(name)} does not bring its part ${privacy.clean(hash)} to the screen`);
    if (landed.isIn && landed.hash !== hash) lines.push(`${say(name)} does not put ${privacy.clean(hash)} into the address, so nobody can go back or share that part`);
    if (focus !== undefined) lines.push(`after ${say(name)}, the Tab key goes to ${focus ? say(focus) : 'something'} above that part. Move the focus to the part too, or let the browser follow the link`);
    if (opened && !opened.isIn) lines.push(`whoever opens the address with ${privacy.clean(hash)} does not see that part`);
    else if (opened?.over && !landed.over && landed.isIn) lines.push(`whoever opens the address with ${privacy.clean(hash)} finds that part ${behind(opened.over)}`);
    return lines;
  }).filter((line, i, all) => all.indexOf(line) === i && !except?.some((part) => line.includes(part)));
  const rest = more ? ` (${more} more were not tried)` : '';
  if (problems.length) throw new Error(`links to parts of this page do not lead there for everybody:\n${problems.slice(0, MAX_MISSING).join('\n')}${problems.length > MAX_MISSING ? `\n... and ${problems.length - MAX_MISSING} more` : ''}${rest}`);
  return { text: `${jumps.length === 1 ? '1 link leads to its part' : `${jumps.length} links lead to their parts`} of the page, also by its address${rest}` };
}

/** Starts what the page can play, and fails if that does not work for everybody. */
async function checkPlays(driver, { except }, { privacy }) {
  const { problems: all, played, skipped, more } = await driver.plays();
  const problems = all.map(({ name, why }) => privacy.clean(`${name}: ${why}`)).filter((line) => !except?.some((part) => line.includes(part)));
  const notes = [
    skipped.length && `this browser lacks the format of ${privacy.clean(skipped.map(({ name, format }) => `${name} (${format})`).join(', '))}, so nobody tried it. Chrome itself has it`,
    more && `${more} more were not tried`,
  ].filter(Boolean);
  if (problems.length) throw new Error(`not everybody can play what is on the page:\n${problems.slice(0, MAX_MISSING).join('\n')}${problems.length > MAX_MISSING ? `\n... and ${problems.length - MAX_MISSING} more` : ''}${notes.length ? `\n(${notes.join('; ')})` : ''}`);
  if (!all.length && !played && !skipped.length) return { text: 'there is no video and no sound on this page' };
  return { text: [`${played} ${played === 1 ? 'plays' : 'play'}`, ...notes].join('; ') };
}

/** Holds the data of the page back, and fails if the page says nothing about it meanwhile, or something untrue. */
async function checkLoading(driver, { except }, { privacy }) {
  const { problems: all, held, asked } = await driver.loadsWell();
  const say = (text) => (privacy.screenHidden ? 'something untrue' : `"${cutText(privacy.clean(text))}"`);
  const about = {
    breaks: ({ text }) => `a script of the page breaks: ${privacy.clean(text)}`,
    value: ({ text }) => `the page shows ${say(text)}`,
    untrue: ({ text }) => `the page says ${say(text)}, which is gone once the answer is there`,
    silent: () => 'nothing says that something is coming. Show a sign, such as aria-busy="true" on the place where it will be',
    blank: () => 'the page is empty, and nothing says that something is coming',
  };
  const names = privacy.clean(held.join(', '));
  const problems = all.map((one) => about[one.kind](one)).filter((line) => !except?.some((part) => line.includes(part)));
  if (problems.length) throw new Error(`while ${names} ${held.length === 1 ? 'is' : 'are'} still on the way:\n${problems.slice(0, MAX_MISSING).join('\n')}${problems.length > MAX_MISSING ? `\n... and ${problems.length - MAX_MISSING} more` : ''}`);
  if (!held.length) return { text: asked ? 'the data that this page loads holds no text that it shows' : 'the page asks for no data while it loads' };
  return { text: `held ${names} back for ${HOLD_TIME / 1000} seconds` };
}

/** Signs out with these steps, and fails if the next person at this computer, or somebody with the old key, still gets what is private. */
async function checkSignOut(driver, { steps, except }, { privacy, signal }) {
  const before = await driver.signedIn();
  if (!before.session.kept.length) throw new Error('people who are not signed in get the same from your server, so there is nothing to protect here. Sign in first, and open a page that shows something of that person');
  await doInner(driver, steps, 'signing out', { privacy, signal });
  const { problems, answered, kept } = await driver.signedOut(before);
  const says = (text) => (privacy.screenHidden ? 'what is private' : `"${cutText(privacy.clean(text))}"`);
  const lasting = answered.filter(({ isBrief }) => !isBrief);
  const all = [
    ...problems.map(({ where, text, address }) => ({ here: `the page still shows ${says(text)} after signing out`, back: `Back still shows ${says(text)}. Send the page with "Cache-Control: no-store", or ask again who is there when it opens`, again: `${address} still opens and shows ${says(text)}` })[where]),
    ...lasting.map(({ name }) => `the server still answers ${name} with the old session. End the session on the server too`),
    ...kept.filter(({ key }) => !key || answered.length).map(({ key, address, in: place }) => (key ? `the key of the session stays in ${place} as "${key}", and still works` : `the browser keeps the answer of ${address} in the cache "${place}"`)),
  ].map((line) => privacy.clean(line)).filter((line) => !except?.some((part) => line.includes(part)));
  if (all.length) throw new Error(`signing out leaves the door open:\n${all.slice(0, MAX_MISSING).join('\n')}${all.length > MAX_MISSING ? `\n... and ${all.length - MAX_MISSING} more` : ''}`);
  const count = before.session.kept.length;
  return { text: `${count} private ${count === 1 ? 'answer is' : 'answers are'} closed after signing out${answered.length > lasting.length ? '. The old key works for some minutes more, until it ends by itself' : ''}` };
}

/** Fails if the page asks for the same data twice while it loads, or for each entry of a list by itself. */
async function checkAsked(driver, { except }, { privacy }) {
  const { problems: all, doubled, asked } = await driver.asksOften();
  const problems = all.map(({ kind, name, count, differs }) => privacy.clean(kind === 'twice' ? `${name} is asked ${count === 2 ? 'twice' : `${count} times`} with the same words. Ask once and share the answer` : `${name} and ${count - 1} more differ only in ${differs}, one request for each entry. Let the server send them all in one answer`)).filter((line) => !except?.some((part) => line.includes(part)));
  if (problems.length) throw new Error(`the page asks its server more often than it has to while it loads:\n${problems.slice(0, MAX_MISSING).join('\n')}${problems.length > MAX_MISSING ? `\n... and ${problems.length - MAX_MISSING} more` : ''}`);
  const twice = doubled ? `. ${doubled} came twice right after one another, as React's StrictMode does on a development server. Check a build to be sure` : '';
  return { text: asked ? `${asked} ${asked === 1 ? 'request' : 'requests'} for data${twice}` : 'the page asks for no data while it loads' };
}

/** How long `assertPrivate` waits for its text to appear, in milliseconds. */
const SHOW_TIME = 5_000;

/** The other people of the flow: those with these names, or all. */
function peopleOf(driver, from) {
  const others = driver.company;
  return from ? from.map((name) => {
    const one = others.find(({ person }) => person.toLowerCase() === String(name).toLowerCase());
    if (!one) throw new UsageError(`${name} has not opened a page in this flow yet. Sign them in first, with the step person: ${name}`);
    return one;
  }) : others;
}

/** Fails if other people of the flow, or somebody who is not signed in, get a text that only the person who acts may see. */
async function checkPrivate(driver, { text: given, from, except }, { privacy, signal }) {
  const text = String(given).replace(/\s+/g, ' ').trim();
  const people = peopleOf(driver, from);
  // A page can still wait for its data.
  const until = Date.now() + SHOW_TIME;
  const shows = async () => (await driver.elements()).some((e) => e.text?.replace(/\s+/g, ' ').includes(text));
  while (!(await shows())) {
    if (Date.now() < until) await sleep(200, signal);
    else throw new Error(`${privacy.screenHidden ? 'the text' : `"${privacy.clean(text)}"`} is not on this page, so whoever acts now does not get it either. Open the page that shows it`);
  }
  const { found, asked } = await driver.whoElseGets(text, people);
  const problems = found.map(({ who = 'somebody who is not signed in', name, address }) => privacy.clean(name ? `the server gives it to ${who}, who asks for ${name}` : `${address} shows it to ${who}`)).filter((line) => !except?.some((part) => line.includes(part)));
  if (problems.length) throw new Error(`${privacy.screenHidden ? 'the text' : `"${privacy.clean(text)}"`} is not private:\n${problems.slice(0, MAX_MISSING).join('\n')}${problems.length > MAX_MISSING ? `\n... and ${problems.length - MAX_MISSING} more` : ''}\nCheck on the server whose it is each time somebody asks`);
  if (!asked && !people.length) throw new Error('no answer of the server has this text word for word, so nothing could be tried. Name a text that the server sends as it is, such as a name, or let a second person sign in before');
  const names = ['somebody who is not signed in', ...people.map(({ person }) => person)];
  return { text: `${asked ? `tried ${asked} ${asked === 1 ? 'request' : 'requests'} as ${privacy.clean(names).join(' and as ')}` : `no answer of the server has it word for word, so only the page was opened as ${privacy.clean(names.slice(1)).join(' and as ')}`}` };
}

/** How long what the person did gets to show on the page, in milliseconds. */
const DONE_TIME = 3_000;

/** Does something as other people too, and fails if the server lets them. */
async function checkForbids(driver, { steps, from, to, except }, { privacy, signal }) {
  const people = peopleOf(driver, from);
  const { tried, strangers, more, right, isSeen } = await driver.asOthers(() => doInner(driver, steps, 'as other people too', { privacy, signal }), people, { to, except, timeout: DONE_TIME });
  const nameOf = ({ who, isForged }) => (isForged ? 'a page of another site, through the browser of this person' : who ? privacy.clean(who) : 'somebody who is not signed in');
  const say = (text) => (privacy.screenHidden ? 'something' : `"${cutText(privacy.clean(text))}"`);
  if (!tried.length) {
    if (strangers.length) throw new Error(`these steps change something on ${strangers[0]}, a server of another site, which gets nothing from this step. If it is yours, add to: ${strangers[0]}`);
    throw new Error('these steps sent nothing that changes something, so there is nothing that others could do');
  }
  const unread = tried.find((one) => one.isUnread);
  if (unread) throw new Error(`${privacy.clean(unread.name)} holds a file that cannot be sent once more: it is larger than 10 MB, or a script made it. Choose a small file before this step`);
  const taken = tried.filter(({ verdict }) => verdict === 'taken');
  if (taken.length) {
    // Typed texts are hidden, and a line that holds nothing else says nothing.
    const first = (lines) => say(lines.find((line) => /\p{L}/u.test(privacy.clean(line))) ?? 'what was typed').replace('"what was typed"', 'what was typed');
    const lines = taken.map(({ name, went, came, ...one }) => `${privacy.clean(name)} from ${nameOf(one)}: ${[went.length && `${first(went)} is gone`, came.length && `${first(came)} is there`].filter(Boolean).join(', and ')}`);
    const advice = taken[0].isForged
      ? 'Any site that somebody opens while they are signed in can have this sent. Give the cookie of the session SameSite=Lax, and check a token or the header Origin'
      : 'Hiding a button is not enough. Check on the server who asks, and whose it is, each time before it changes something';
    throw new Error(`the server lets others do this:\n${lines.join('\n')}\n${advice}`);
  }
  const keyless = tried.find((one) => one.isKeyless);
  if (keyless) throw new Error(`the open page of ${nameOf(keyless)} sends no session to the server of ${privacy.clean(keyless.name)}, so it cannot be tried as them. Sign them in, and leave a page open that gets something from that server`);
  if (right) throw new Error(`the server also refuses ${privacy.clean(right.name)} from the person who may do it, with ${right.status}, so its other answers say nothing`);
  const maybe = tried.filter(({ verdict }) => verdict === 'maybe');
  if (maybe.length && !isSeen) throw new Error(`the server answers ${nameOf(maybe[0])} with ${maybe[0].status}, and the page shows no change, not even after the right person did it. So it cannot be told whether others can do this. Start on a page that shows what these steps change, and change something that is not so already`);
  const lost = tried.filter(({ verdict }) => verdict === 'unclear' || verdict === 'busy');
  if (lost.length === tried.length) throw new Error(`the server gave no answer that tells something${lost[0].status ? `: ${lost[0].status}` : ''}`);
  const borrowed = [...new Set(tried.filter(({ isBorrowed, verdict, status }) => isBorrowed && verdict === 'refused' && status >= 400).map(nameOf))];
  const names = [...new Set(tried.map(({ name }) => name))];
  const answers = (name) => tried.filter((one) => one.name === name).map(({ status, verdict, ...one }) => `${nameOf(one)} (${verdict === 'maybe' ? `${status}, but nothing changes` : status ?? 'no answer'})`).join(' and ');
  const rest = [
    borrowed.length && `The only reason for the answer to ${borrowed.join(' and ')} can be a missing token against forged requests`,
    more && `${more} more were not tried`,
  ].filter(Boolean).join('. ');
  return { text: `${names.map((name) => `${privacy.clean(name)} does nothing for ${answers(name)}`).join('; ')}${rest ? `. ${rest}` : ''}` };
}

/** Taps a button whose request fails, and fails if people do not learn that, lose what they typed or cannot try again. */
async function checkRefusal(driver, target, { except, answer, privacy, signal }) {
  const { found } = await waitForElement(driver, target, { timeout: target.timeout ?? driver.patience, signal, toTap: true });
  const { x, y } = await approach(driver, target, found);
  const { failed, isPlain, said, spoke, leadsTo, problems: all } = await driver.tapFailing(x, y, answer);
  if (isPlain) return { text: `not checked: the form of ${describe(target)} works without a script, so people see the error page of your server. Nothing was sent` };
  if (!failed.length) throw new Error(`a tap on ${describe(target)} asked the server for nothing, so nothing could fail. ${whyNothing(found)}`);
  const problems = all.filter((line) => !except?.some((part) => line.includes(part)));
  if (problems.length) throw new Error(`the page does not cope when ${privacy.clean(failed.join(', '))} fails${wayOf(answer)} after a tap on ${describe(target)}:\n${privacy.clean(problems).join('\n')}`);
  const words = said.length ? `: "${privacy.screenHidden ? 'a text' : cutText(privacy.clean(mostSaid(said)))}"` : spoke ? ' in a dialog' : '';
  return { text: `let ${privacy.clean(failed.join(', '))} fail${wayOf(answer)}${leadsTo ? `, and the page goes on to ${privacy.clean(leadsTo)}` : words && `, and the page says so${words}`}` };
}

/** Fails if the web app does not open, or misses something, without a network. */
async function checkOffline(driver, { except }, { privacy }) {
  const { problems: all, opened } = await driver.offline();
  const problems = all.filter((line) => !except?.some((part) => line.includes(part)));
  if (problems.length) {
    const more = problems.length > MAX_MISSING ? `\n... and ${problems.length - MAX_MISSING} more` : '';
    throw new Error(`the web app does not work without a network:\n${privacy.clean(problems.slice(0, MAX_MISSING)).join('\n')}${more}`);
  }
  const names = opened.filter(({ name }) => name).map(({ address, name }) => `${address} opens as "${cutText(name)}"`);
  const data = opened.reduce((sum, page) => sum + (page.data ?? 0), 0);
  if (data) names.push(`${data} ${data === 1 ? 'request' : 'requests'} for data got no answer`);
  return names.length ? { text: privacy.clean(names).join('; ') } : {};
}

/** Fails if dates of the page show a day too early in some places. */
async function checkSameDay(driver, { except }, { privacy }) {
  const { dates, read, usual } = await driver.shiftedDays();
  const say = (text) => (privacy.screenHidden ? 'a date' : `"${cutText(privacy.clean(text))}"`);
  const lines = [...new Set(dates.map(({ place, shows, instead }) => `${say(instead)} shows as ${say(shows)} ${place === 'behind' ? 'west' : 'east'} of Greenwich`))];
  const problems = lines.filter((line) => !except?.some((part) => line.includes(part)));
  if (!problems.length) return { text: `compared ${read} ${read === 1 ? 'text' : 'texts'} with a number in three time zones${read < usual / 2 ? `. This page shows ${usual}, but not when it is opened anew` : ''}` };
  const advice = [
    problems.some((line) => / west of Greenwich$/.test(line)) && "West: new Date('2026-12-31') is midnight in Greenwich, which is still the day before in America. Format such a date with timeZone: 'UTC'",
    problems.some((line) => / east of Greenwich$/.test(line)) && 'East: toISOString() turns midnight in Europe, Africa and Asia into the day before. Build the text from getFullYear(), getMonth() and getDate()',
  ].filter(Boolean);
  const more = problems.length > MAX_MISFITS ? [`... and ${problems.length - MAX_MISFITS} more`] : [];
  throw new Error(`${problems.length === 1 ? 'a date shows' : `${problems.length} dates show`} a day too early in some places:\n${[...problems.slice(0, MAX_MISFITS), ...more, ...advice].join('\n')}`);
}

/** Fails if links of the page lead nowhere. */
async function checkLinks(driver, { except }, { privacy }) {
  const { problems: all, followed, risky, more } = await driver.deadLinks();
  const problems = all.filter((line) => !except?.some((part) => line.includes(part)));
  if (problems.length) throw new Error(`${problems.length === 1 ? 'a link leads' : `${problems.length} links lead`} nowhere:\n${privacy.clean(problems).join('\n')}`);
  const rest = [risky && `left out ${risky} that may sign out or change something`, more && `${more} more were not followed`];
  return { text: [`followed ${followed} ${followed === 1 ? 'link' : 'links'}`, ...rest].filter(Boolean).join('; ') };
}

/** Repeats steps, and fails if the page keeps more in memory after each time. */
async function checkMemory(driver, { steps, times }, { privacy, signal }) {
  const inApp = driver.target !== 'browser';
  const round = (name) => doInner(driver, steps, name, { privacy, signal });
  // The first times fill what a page needs only once, such as its pictures and code that loads late.
  for (let i = 1; i <= WARM_UPS; i++) await round(`warming up, time ${i}`);
  const samples = [await driver.memory()];
  for (let i = 1; i <= times; i++) {
    await round(`time ${i} of ${times}`);
    samples.push(await driver.memory());
    if (samples.at(-1).since !== samples[0].since) {
      if (inApp) throw new Error('the app was started again during these steps, which empties the memory. Use steps that stay in the app, such as opening a screen and going back');
      throw new Error('these steps load another page, which empties the memory. Use steps that stay on the page, such as opening and closing a dialog');
    }
  }
  const { nodes, parts, listeners, bytes, longer, screens, pictures, objects } = leaksIn(samples);
  const total = (list) => list.reduce((sum, { more }) => sum + more, 0);
  const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
  const list = (found) => names(found, ({ name, more }) => `${more} x ${privacy.clean(name)}`);
  const own = objects.filter(({ name }) => !NOT_OF_THE_APP.test(name));
  const names = (list, say) => `${list.slice(0, MAX_LEAKS).map(say).join(', ')}${list.length > MAX_LEAKS ? `, and ${list.length - MAX_LEAKS} more` : ''}`;
  const lines = [
    screens.length && `${plural(total(screens), 'screen')} that ${total(screens) === 1 ? 'is' : 'are'} closed: ${list(screens)}`,
    ...screens.slice(0, MAX_HOLDERS).map(({ name }) => samples.at(-1).holders?.[name]).filter(Boolean).map((way) => `   kept by ${privacy.clean(way)}`),
    nodes && `${plural(nodes, inApp ? 'view' : 'node')} that ${inApp ? 'no screen shows' : 'the page no longer shows'}${parts.length ? `: ${list(parts)}` : ''}`,
    listeners.length && `listeners that nobody removes: ${list(listeners)}`,
    pictures && plural(pictures, 'picture'),
    bytes && `${Math.round(bytes / 1000)} kB of data${own.length ? `, with ${list(own)}` : ''}`,
  ].filter(Boolean);
  if (lines.length && inApp) {
    throw new Error(`the app keeps more in memory each time, in all of ${times} times:\n${lines.join('\n')}\nLet go of it when the screen closes, for example in onDestroy, and take it out of static fields, lists, caches and listeners`);
  }
  if (lines.length) {
    throw new Error(`the page keeps more in memory each time, in all of ${times} times:\n${lines.join('\n')}\nLet go of it at the end of these steps, for example with removeEventListener or clearInterval, and take it out of lists and caches`);
  }
  return { text: `nothing stays in memory after ${times} times${longer ? `. The ${inApp ? 'screen' : 'page'} itself gets longer, by ${plural(longer, inApp ? 'view' : 'node')} each time` : ''}` };
}

/** Fails if an app takes too long to start, which is until it says that it is ready, or else until its first picture. */
async function checkStart(driver, { within }) {
  const seconds = (ms) => `${(ms / 1000).toFixed(1)}s`;
  const start = await driver.startTime();
  if (!start) throw new Error('there is no start to measure, because the app was on the screen already. Put this step after launch, with restart: true if the app may already run');
  const { kind, shown, ready } = start;
  const allowed = within ?? STARTS_WITHIN[kind] ?? STARTS_WITHIN.cold;
  const way = kind ? `a ${kind} start` : 'a start';
  const parts = [`its first screen shows after ${seconds(shown)}`, ready !== undefined && `it says that it is ready after ${seconds(ready)}`].filter(Boolean).join(' and ');
  if (Math.max(shown, ready ?? 0) > allowed) throw new Error(`the app does not start fast enough: ${parts}, and ${seconds(allowed)} are allowed for ${way}`);
  return { text: `${way}: ${parts}` };
}

/** Fails if a page cannot be used with the keyboard alone. */
async function checkKeyboard(driver, step, { privacy }) {
  const nameOf = ({ tag, text }, clean = (words) => words) => `${clean(tag)}${text ? ` "${clean(text)}"` : ''}`;
  const { missed, unseen, behind, stuck } = await driver.offKeyboard();
  const problems = [
    ...missed.map((e) => [e, 'Tab never reaches it']),
    ...unseen.map((e) => [e, 'nothing shows that it has the focus']),
    ...behind.map((e) => [e, `it has the focus behind ${privacy.screenHidden ? 'something' : nameOf(e.bar, (words) => cutText(privacy.clean(words)))}`]),
    ...(stuck ? [[stuck, 'Tab does not leave it']] : []),
  ].filter(([e]) => !step.except?.some((text) => nameOf(e).includes(text)));
  if (!problems.length) return {};
  const lines = problems.map(([e, what]) => `${privacy.screenHidden ? 'a control' : nameOf(e, (words) => cutText(privacy.clean(words)))} at ${Math.round(e.at.x)},${Math.round(e.at.y)}: ${what}`);
  const count = lines.length === 1 ? '1 control does' : `${lines.length} controls do`;
  const rest = lines.length > MAX_KEYLESS ? `\n... and ${lines.length - MAX_KEYLESS} more` : '';
  const has = (kind) => problems.some(([, what]) => what.includes(kind));
  const advice = [has('reaches') && 'Use a <button> or a link with an address, or add tabindex="0", a role and a key handler', has('nothing shows') && 'Give :focus-visible an outline', has('behind') && 'Give the page scroll-padding as high as what stays in its place, such as html { scroll-padding-top: 80px }', has('leave') && 'Let Tab move on, or leave the field with Escape'].filter(Boolean);
  throw new Error(`${count} not work with the keyboard alone:\n${lines.slice(0, MAX_KEYLESS).join('\n')}${rest}\n${advice.join('. ')}`);
}

/** How many closed branches of a tree `select` opens in the search for an option. */
const MAX_BRANCHES = 100;
/** How far to go down a drawn list with the arrow key before the next look, so that no option is skipped. */
const KEYS_PER_LOOK = 5;
/** How long `select` presses keys in the search for an option. In a calendar, they lead to new days without end. */
const KEYS_TIMEOUT = 30_000;

/** How long `assertNoErrors` waits for errors that are on their way, in milliseconds, and how many it shows. */
const ERRORS_SETTLE = 500;
const MAX_ERRORS = 10;
const MAX_UNNAMED = 20;
const MAX_SLIPS = 20;
/** How long `assertTranslated` gives a screen to come to rest in the new language, in milliseconds, and how many texts it shows that may be names. */
const SWITCH_TIME = 5_000;
const MAX_UNSURE = 5;
/** How long `assertCleanText`, `assertContrast`, `assertFields`, `assertFits` and `assertTapSize` give what is just loading, fading or sliding in, in milliseconds, and how much they show. */
const FADE_TIME = 2_000;
/** What they give it when the screen had that long before, as in `check`: one picture of a carousel fades into the next. */
const TURN_TIME = 700;
/** When what is just fading in has to be there. `since` is when somebody began to look at this screen, if that was before this step. */
const fadedAt = (since) => (since ? Math.max(since + FADE_TIME, Date.now() + TURN_TIME) : Date.now() + FADE_TIME);
const MAX_PALE = 20;
const MAX_MISFITS = 20;
const MAX_SMALL = 20;
const MAX_AWKWARD = 20;
const MAX_KEYLESS = 20;
const MAX_SECRETS = 20;
/** What Core Web Vitals call good: the time until the largest part of a page shows, in milliseconds, and how far it may jump. */
const SHOWS_WITHIN = 2_500;
const JUMPS = 0.1;
/** What Core Web Vitals call good: the time from a tap or a key until the page shows something new, in milliseconds. */
const REACTS_WITHIN = 200;
/** How long `assertBack` gives a page to open, and to be as before, in milliseconds. */
const BACK_TIME = 5_000;
/** How long `assertEscapes` waits for the page to show what was typed, in milliseconds. */
const ECHO_TIME = 5_000;
/** How long `assertCalm` watches, in milliseconds. Most carousels wait 3 to 5 seconds before they turn, and have to turn twice. */
const WATCH_TIME = 11_000;
/** From where Android calls a start excessive, in milliseconds: with nothing in memory, with the app there but not its screen, and with both. */
const STARTS_WITHIN = { cold: 5_000, warm: 2_000, hot: 1_500 };
/** How long `assertFast` waits for more to come, on top of the time that is allowed, in milliseconds, and how much it shows. */
const SPEED_SETTLES = 3_000;
const MAX_JUMPS = 10;
const MAX_WORDS = 60;
/** How often `assertNoLeak` does its steps before it measures, and how many names it shows. */
const WARM_UPS = 2;
const MAX_LEAKS = 8;
const MAX_HOLDERS = 3;
/** Classes that every Android app has, which say nothing about where its own code keeps something. */
const NOT_OF_THE_APP = /^(?:android|androidx|com\.android|dalvik|java|javax|jdk|kotlin|kotlinx|libcore|sun)\.|\[\]$|^a class without/;
/** How many missing files `assertWorksOffline` names. */
const MAX_MISSING = 20;
/** For `compare`: the percentage of the screen that may differ, and how long the screen has to become the same, in milliseconds. */
const ALLOWED = 0.01;
const COMPARE_TIMEOUT = 10_000;

const OTHER_WAY = { up: 'down', down: 'up', left: 'right', right: 'left' };

/** After how many swipes `scrollTo` asks the page where the text is. */
const SWIPES_BEFORE_JUMP = 10;

/** Swipe until the element shows, or until the end. Returns the number of swipes. */
async function scrollToElement(driver, selector, { timeout, signal }) {
  let on;
  if (selector.in) {
    const { x, y } = selector.in;
    if (isNamed(selector.in)) on = { ...(await waitForElement(driver, selector.in, { timeout: Math.min(timeout, driver.patience ?? DEFAULT_TIMEOUT), signal })).found, inside: true };
    else {
      await checkOnScreen(driver, selector.in);
      on = { x, y, width: 0, height: 0 };
    }
    // One row tells where the list is, but a swipe as long as for a whole screen would skip rows of a low list.
    const area = await driver.scrollArea?.(center(on), selector.direction ?? 'up');
    if (area) on = { ...area, inside: true };
  }
  const named = on?.inside && isNamed(selector.in);
  const anywhere = !on && !/^(up|down)$/.test(selector.direction) && !PLACES.some((place) => selector[place]);
  const canReveal = anywhere && !selector.matches && !selector.idMatches;
  // Of the row that comes next only the edge can show, and a tap would miss it.
  const incoming = { up: 'bottom', down: 'top' }[selector.direction ?? 'up'] ?? 'none';
  const started = Date.now();
  let before;
  let still = 0;
  let moved;
  let everMoved = false;
  let rests = 0;
  let passed;
  for (let swipes = 0; ; swipes++) {
    const elements = await driver.elements();
    const matches = matchElements(elements, selector);
    // "Row 29" shows up long before "Row 2" on the way back up.
    const [other] = matches.filter((e) => cutsNumber(selector.text, e.text ?? ''));
    const found = matches.find((e) => !cutsNumber(selector.text, e.text ?? ''));
    passed ??= found ? undefined : other;
    // After a swipe a list goes on for a while, and can carry what was found out of sight.
    if (found && swipes && rests < 3 && (await driver.isAtRest?.(found)) === false) {
      rests++;
      swipes--;
      continue;
    }
    rests = 0;
    if (found && !found.coveredBy && edgeOf(found, elements) !== incoming && !(await driver.coverOf?.(found))) return swipes;
    const now = JSON.stringify(elements);
    // A long empty part or a picture looks the same all the way, so what the browser says about moving counts more.
    still = now === before && !moved ? still + 1 : 0;
    everMoved ||= swipes > 0 && !still;
    before = now;
    const late = Date.now() - started >= timeout;
    // One swipe that changes nothing can mean that more is still loading. Two mean the end, unless a browser knows better.
    const isLost = !everMoved && still < MAX_LOST && driver.canScroll?.(on && center(on));
    if ((still >= 2 && !isLost && !(still < MAX_STILL && driver.loading?.())) || late) {
      // With no better one up to the end, "Order 12" can be meant for "Order 1234".
      const last = found ?? (late ? undefined : other);
      if (last) {
        // A low list, of which only a part is in sight.
        await driver.uncover?.(last);
        return swipes;
      }
      // It can be in a list beside the middle of the screen, or above. One that moves sideways is seldom in the middle.
      const shows = async () => matchElements(await driver.elements(), selector).some((e) => !e.coveredBy);
      if (!late && canReveal && (await driver.reveal?.(selector)) && matchElements(await driver.elements(), selector).length) return swipes;
      // Long lists hold only the rows in sight, so the others show up only on the way.
      if (!late && anywhere && !selector.direction && (await driver.searchLists?.(shows, { until: started + timeout, signal }))) return swipes;
      const where = late ? `in ${timeout / 1000}s` : 'at the end';
      throw new Error(`${describe(selector)} not found after ${swipes} ${swipes === 1 ? 'swipe' : 'swipes'}, ${where}${on ? '' : '. To scroll a list that is not in the middle of the screen, name it with in'}${late ? '' : `. To look the other way, add direction: ${OTHER_WAY[selector.direction ?? 'up']}`}${passed ? `. It passed "${visibleTexts([passed], privacyOf(driver))}", which holds another number` : ''}. Visible: ${visibleTexts(elements, privacyOf(driver))}`);
    }
    if (still) await sleep(1_000, signal);
    if (signal?.aborted) throw new CancelledError('cancelled');
    // A very long page would take minutes. A part of the text can stand in many places, so only the whole text is worth a jump.
    if (swipes && swipes % SWIPES_BEFORE_JUMP === 0 && canReveal && !selector.direction && (await driver.reveal?.({ ...selector, exact: true }))) continue;
    // The page can move along, and the list with it, as when only its upper edge showed.
    const [row] = named && swipes ? matchElements(elements, selector.in) : [];
    const area = row && (await driver.scrollArea?.(center(row), selector.direction ?? 'up'));
    if (area && Math.abs(area.x - on.x) < 1 && Math.abs(area.width - on.width) < 1) on = { ...area, inside: true };
    moved = await driver.swipe(selector.direction ?? 'up', on, { toScroll: true });
  }
}

async function waitForGone(driver, selector, { timeout = 3_000, signal }) {
  const deadline = Date.now() + timeout;
  // "Milk deleted" may show for some seconds after "Milk" is gone.
  const isToast = async () => (await toastsLike(driver, selector)).some(({ text }) => plain(text) === plain(selector.text ?? '') || selector.matches);
  while (matchElements(await driver.elements(), selector).length || (await isToast())) {
    if (Date.now() >= deadline) throw new Error(`${describe(selector)} is still on screen`);
    await sleep(500, signal);
  }
}

/** Wait until the address of the page holds this text. A page can go on to the next one a moment after a tap. */
async function waitForAddress(driver, { address, timeout = driver.patience ?? DEFAULT_TIMEOUT }, signal) {
  const deadline = Date.now() + timeout;
  for (;;) {
    const now = driver.address();
    if (now.whole.includes(address)) return;
    if (Date.now() >= deadline) {
      throw new Error(`the address does not hold "${address}" after ${timeout / 1000}s. ${privacyOf(driver).screenHidden ? `It is ${SCREEN_HIDDEN}` : `It is ${now.short}`}`);
    }
    await sleep(Math.min(200, Math.max(deadline - Date.now(), 0)), signal);
  }
}

const decoded = (url) => {
  try {
    return decodeURIComponent(url);
  } catch {
    return url;
  }
};

const timesOf = (count) => (count === 1 ? 'once' : count === 2 ? 'twice' : `${count} times`);
/** How long a request that is one too many has to come, after the last one that is right. */
const ONE_TOO_MANY = 1_000;

/** Wait until the page sent this to a server. Each request counts for one step, so two steps need two requests. */
async function waitForSent(driver, { address, method, contains, count, timeout = driver.patience ?? DEFAULT_TIMEOUT }, signal) {
  const privacy = privacyOf(driver);
  const deadline = Date.now() + timeout;
  let isLast = false;
  for (;;) {
    const all = driver.sent();
    const there = all.filter((r) => (r.url.includes(address) || decoded(r.url).includes(address)) && (method ?? r.method) === r.method);
    const fitting = there.filter((r) => contains === undefined || sentHolds(r, contains));
    const [found] = fitting;
    // The question that a browser asks another site before a request is not one that the page sent.
    const counted = count === undefined ? [] : fitting.filter((r) => method || r.method !== 'OPTIONS');
    if (count !== undefined && (counted.length > count || isLast)) {
      for (const r of fitting) r.count();
      if (counted.length === count) return { text: `sent ${timesOf(count)}` };
      const lines = privacy.screenHidden ? `What was sent is ${SCREEN_HIDDEN}` : counted.slice(0, 5).map((r) => privacy.clean(r.short).slice(0, MAX_NOTE)).join(' | ');
      throw new Error(`the page sent this ${timesOf(counted.length)}${count === 0 ? ', and should not have' : ` instead of ${timesOf(count)}`}: ${lines}`);
    }
    if (count !== undefined && counted.length === count) {
      isLast = true;
      await sleep(ONE_TOO_MANY, signal);
      continue;
    }
    if (found && count === undefined) {
      found.count();
      return privacy.screenHidden ? {} : { text: found.short };
    }
    if (Date.now() >= deadline) {
      const what = `"${address}"${method ? ` with ${method}` : ''}`;
      const last = there.at(-1);
      const line = (r) => privacy.clean(r.short).slice(0, MAX_NOTE);
      if (counted.length) throw new Error(`the page sent this only ${timesOf(counted.length)} within ${timeout / 1000}s, instead of ${timesOf(count)}`);
      if (last) {
        const names = privacy.clean(sentNames(last)).slice(0, 20).map((name) => name.slice(0, 50)).join(', ');
        throw new Error(`what was sent to ${what} does not hold what contains asks for, after ${timeout / 1000}s. ${privacy.screenHidden ? `What was sent is ${SCREEN_HIDDEN}` : `${line(last)} sent ${names || 'no fields'}`}`);
      }
      const others = [...new Set(all.filter((r) => r.byScript).map(line))].slice(-5);
      throw new Error(`nothing was sent to ${what} within ${timeout / 1000}s, or an assertSent before this one counted it. ${privacy.screenHidden ? `What was sent is ${SCREEN_HIDDEN}` : `Sent: ${others.join(' | ') || 'nothing'}`}`);
    }
    await sleep(Math.min(200, Math.max(deadline - Date.now(), 0)), signal);
  }
}

/** The boxes of what a comparison leaves out. One that is not there needs no place. */
const boxesOf = (elements, except = []) => except.flatMap((part) => matchElements(elements, part)).map(({ x, y, width, height }) => ({ x, y, width, height }));

/** What `compare` looks at: the screen, one part of it or the whole page, as a picture without what is left out. `png` is its file. */
async function pictureFor(driver, { of, whole, except }, { timeout, signal, isFirst }) {
  const page = whole && (await driver.wholePage((elements) => boxesOf(elements, except), { looks: isFirst || Boolean(except), signal }));
  // First, because it waits until the part is there.
  const part = of && (await waitForElement(driver, { ...of, action: 'compare' }, { timeout, signal })).found;
  const png = page ? page.png : await driver.screenshot();
  let picture = readPicture(png, 'the screenshot');
  if (!of && !except) return { picture, png: () => png };
  const scale = picture.width / (page?.width ?? (await driver.screenSize()).width);
  const inPixels = ({ x, y, width, height }, more = 0) => ({ x: x * scale - more, y: y * scale - more, width: width * scale + 2 * more, height: height * scale + 2 * more });
  // The edges of letters reach a little over their box.
  if (except) leaveOut(picture, (page ? page.boxes : boxesOf(await driver.elements(), except)).map((box) => inPixels(box, 2)));
  if (part) picture = cutOut(picture, inPixels(part));
  return { picture, png: () => pngOf(picture) };
}

/**
 * Compare the screen with a saved picture, until they are the same. Without that picture, take the one to save.
 * With `update`, save it when it is missing or the screen differs. `isWritten` says that the path is the one in the flow, and holds no text from the screen.
 */
async function compareScreen(driver, { file, allow = ALLOWED, except, of, whole, timeout = COMPARE_TIMEOUT }, { signal, update, isWritten }) {
  const hidden = privacyOf(driver).screenHidden;
  const old = existsSync(file) && (await readFile(file));
  const saved = old && readPicture(old, file);
  if (!saved && hidden) throw new Error(`there is no picture ${file}, and the screen is ${SCREEN_HIDDEN}`);
  if ((except || of) && driver.showsRoom) throw new Error(`${of ? 'of' : 'except'} does not work here, because the picture shows a room around the app`);
  await driver.steadyStatusBar?.();
  const options = { except: Boolean(except) };
  const isSize = (a, b) => a.width === b.width && a.height === b.height;
  const what = whole ? 'page' : of ? 'part' : 'screen';
  const deadline = Date.now() + timeout;
  let before;
  for (;;) {
    // The picture to save shows what was left out, so that a longer date tomorrow does not count either.
    const { picture: now, png } = await pictureFor(driver, { of, whole, except }, { timeout: Math.max(deadline - Date.now(), 0), signal, isFirst: !before });
    const fail = (why, pictures) => {
      throw Object.assign(new Error(why), hidden ? {} : { png: png(), pictures });
    };
    const late = Date.now() >= deadline;
    const found = saved && isSize(saved, now) ? differences(saved, now, options) : undefined;
    if (found && found.percent <= allow) return hidden ? {} : { png: png() };
    const share = found && `${found.percent < 0.01 ? 'less than 0.01' : found.percent.toFixed(2)}%`;
    // The next run would compare with a screen that still moved.
    const isStill = before && isSize(before, now) && !differences(before, now, options).percent;
    if (update && !hidden) {
      if (isStill) {
        const path = relative(process.cwd(), resolve(file));
        if (!isWritten && (path === '..' || path.startsWith(`..${sep}`) || resolve(path) === path)) throw new Error(`${file} is outside this folder, and a text from the screen is part of its name, so it is not saved`);
        await mkdir(dirname(file), { recursive: true });
        await writeFile(file, png());
        return { text: saved ? `replaced ${file}: ${share ? `${share} of it was different` : `it had ${saved.width} x ${saved.height} pixels`}` : `saved ${file}`, png: png() };
      }
      if (late) fail(`the ${what} does not come to rest within ${timeout / 1000}s, so ${file} was not saved. Leave out what moves with except, such as except: { id: clock }`);
    } else if (!saved) {
      if (late || isStill) fail(`there is no picture ${file} yet. If the screenshot of this step looks right, save it there, or run the flow with --update-pictures`);
    } else if (late) {
      const was = { name: 'The saved picture', png: old };
      const changed = (a, b) => (hidden ? [] : [{ name: 'What changed, in red', png: pngOf(markDifferences(a, b, options)) }]);
      if (!found) {
        const sizes = `${file} has ${saved.width} x ${saved.height} pixels and the ${what} ${now.width} x ${now.height}`;
        if (what === 'screen' || (whole && saved.width !== now.width)) fail(`${sizes}. Take the picture with the same device`, [was]);
        const size = [Math.max(saved.width, now.width), Math.max(saved.height, now.height)];
        fail(`${sizes}. If the change is meant, run the flow with --update-pictures`, [was, ...changed(enlarged(saved, ...size), enlarged(now, ...size))]);
      }
      const { area } = found;
      const where = hidden ? '' : `, all of it between ${area.left},${area.top} and ${area.right},${area.bottom} in pixels of the picture`;
      fail(`${share} of the ${what} differs from ${file}${where}. If the change is meant, replace the picture with the screenshot of this step, or run the flow with --update-pictures`, [was, ...changed(saved, now)]);
    }
    before = now;
    await sleep(Math.min(300, Math.max(deadline - Date.now(), 0)), signal);
  }
}

/** Wait until this was copied or shared. `what` is the word for it. */
async function waitForHanded(driver, what, { text, timeout = driver.patience ?? DEFAULT_TIMEOUT }, signal) {
  const deadline = Date.now() + timeout;
  for (;;) {
    const handed = (await driver[what]()) ?? '';
    if (handed.includes(text)) return;
    if (Date.now() >= deadline) {
      // It can be a password or a key, and reports can be public.
      const instead = handed ? `another text, ${handed.length} characters long, was` : 'no text was';
      throw new Error(`"${text}" was not ${what} after ${timeout / 1000}s: ${instead}`);
    }
    await sleep(Math.min(200, Math.max(deadline - Date.now(), 0)), signal);
  }
}

/** Wait until an app shows a notification that holds this text, and return it. */
async function waitForNotification(driver, { text, app, timeout = driver.patience ?? DEFAULT_TIMEOUT }, signal) {
  const deadline = Date.now() + timeout;
  for (;;) {
    const notes = await driver.notifications(app);
    const found = notes.find((note) => Object.values(note).some((words) => words.includes(text)));
    if (found) return found;
    if (Date.now() >= deadline) {
      const seen = notes.map(({ title, text: words }) => `"${[title, words].filter(Boolean).join(': ').slice(0, 120)}"`);
      const why = seen.length ? `the app shows ${seen.join(', ')}` : ((await driver.whyNotNotified(app)) ?? 'the app shows none');
      throw new Error(`no notification with "${text}" after ${timeout / 1000}s: ${why}`);
    }
    await sleep(Math.min(300, Math.max(deadline - Date.now(), 0)), signal);
  }
}

/** Fails if a mail program would show the open mail broken, or if it leads nowhere. */
async function checkMailReads(driver, { except }, { privacy }) {
  const { mail, parts, silent } = await driver.readMailHere();
  const say = (text) => (privacy.screenHidden ? 'a text' : `"${cutText(privacy.clean(text))}"`);
  const lines = judgeMail({ ...mail, parts, silent }, say).filter((line) => !except?.some((part) => line.includes(part)));
  if (lines.length) throw new Error(`the mail does not arrive as it should:\n${lines.slice(0, MAX_MAIL_LINES).join('\n')}${lines.length > MAX_MAIL_LINES ? `\n... and ${lines.length - MAX_MAIL_LINES} more` : ''}`);
  const holds = [count(parts.links.length, 'link'), count(parts.pictures.filter((one) => !one.isTiny).length, 'picture')].join(' and ');
  return { text: `it fits a phone and holds nothing that Gmail or Outlook leaves out, in ${holds}` };
}

/** Opens a link of the open mail as a mail scanner does, then taps it, and fails if the scanner has used it up. */
async function checkMailLink(driver, step, { privacy, signal }) {
  const timeout = step.timeout ?? driver.patience ?? DEFAULT_TIMEOUT;
  const { found } = await waitForElement(driver, step, { timeout, signal, toTap: true });
  const { x, y } = await approach(driver, step, found);
  const name = describe(step);
  const { link, asked, visited } = await driver.scanLink(x, y, { scripts: step.scripts !== false });
  if (!link.isReal) throw new Error(link.href === undefined ? `${name} is no link` : `${name} leads to ${link.href ? `"${cutText(privacy.clean(link.href))}"` : 'nowhere'}, and a mail needs the whole address, beginning with https://`);
  const quiet = (text) => text && (privacy.screenHidden ? 'shows that it does not work' : cutText(privacy.clean(text)));
  const left = [asked, visited].map((one) => one && saysUnsubscribed(one.lines)).find(Boolean);
  if (left) throw new Error(`${name} unsubscribes whoever only opens it${privacy.screenHidden ? '' : `: the page says "${cutText(privacy.clean(left))}"`}. Companies have each link of a mail opened by a program before people see it, so they stop getting mails that they want. Let the page ask first, with a button that sends a form (POST)`);
  const landed = await driver.tapAndLand(x, y, { timeout });
  let wrong = quiet(saysUsedUp(landed));
  if (step.shows !== undefined) {
    try {
      await waitForElement(driver, { text: step.shows }, { timeout, signal });
      wrong = undefined;
    } catch (err) {
      if (signal?.aborted) throw err;
      wrong ??= `does not show ${privacy.screenHidden ? 'what it should' : `"${cutText(privacy.clean(String(step.shows)))}"`}`;
    }
  }
  if (!wrong) return { text: `the link still works after a mail scanner has opened it${visited ? ', also with scripts' : ''}` };
  const first = quiet(saysUsedUp(asked));
  if (first) throw new Error(`the link ${name} leads to a page that ${wrong}, and it was so from its first visit on. If the link works without this step, whoever opens it first uses it up, also without a session. If not, it never worked`);
  const isLater = visited && !saysUsedUp(visited);
  throw new Error(`the link ${name} works only once, and a mail scanner was first: now the page ${wrong}. ${isLater ? 'The scripts of the page use it up as soon as it opens, and some scanners run them' : 'Whoever opens it uses it up'}. Companies have each link of a mail opened by a program before people see it, so nobody there gets in. Let the page show a button, and use the link up only when that sends a form (POST), or send a code to type`);
}

/** The newest mail that fits. An app often sends it a moment after it says so. */
async function waitForMail(driver, { text, to, timeout = driver.patience ?? MAIL_TIMEOUT }, signal) {
  const privacy = privacyOf(driver);
  const box = driver.mailbox;
  if (!box) throw new Error('no mail can come before a mail step, such as mail: 1025, says where your app sends it');
  const deadline = Date.now() + timeout;
  for (;;) {
    const found = findMail(box.mails, { text, to });
    if (found) return found;
    if (Date.now() >= deadline) {
      const what = [text !== undefined && ` with "${text}"`, to !== undefined && ` to ${to}`].filter(Boolean).join('');
      const came = box.mails.slice(-5).map((mail) => privacy.clean(mailLine(mail)).slice(0, MAX_NOTE));
      const why = came.length ? (privacy.screenHidden ? `Others came, which are ${SCREEN_HIDDEN}` : `These came: ${came.join('; ')}`) : box.trouble ?? `None came at all. Does your app send to localhost, port ${box.port}, without encryption?`;
      throw new Error(`no mail${what} after ${timeout / 1000}s. ${why}`);
    }
    await sleep(Math.min(100, Math.max(deadline - Date.now(), 0)), signal);
  }
}

const mailLine = ({ subject, to, files }) => `"${subject}" to ${to.join(', ')}${files.length ? `, with ${files.join(', ')}` : ''}`;

/** The same step with positions such as "50%" as points of this screen. */
async function placed(driver, step) {
  if (![step.x, step.y, step.to?.x, step.to?.y, step.in?.x, step.in?.y].some((v) => typeof v === 'string')) return step;
  const { width, height } = await driver.screenSize();
  const point = (v, size) => (typeof v === 'string' ? Math.min(Math.round((parseFloat(v) / 100) * size), size - 1) : v);
  const place = (at) => (at?.x === undefined ? at : { ...at, x: point(at.x, width), y: point(at.y, height) });
  return { ...place(step), ...(step.to && { to: place(step.to) }), ...(step.in && { in: place(step.in) }) };
}

/** Why the steps under this condition do not run, or nothing when they do. */
async function whyNot(driver, condition, signal) {
  const { target, visible, notVisible } = recall(condition, memoryOf(driver));
  if (target && target !== driver.target) return `this is not ${target}`;
  const timeout = driver.patience ? SLOW_OPTIONAL_TIMEOUT : OPTIONAL_TIMEOUT;
  if (visible && !(await isThere(driver, visible, { timeout, signal, ...(visible.timeout !== undefined && { timeout: visible.timeout }) }))) return `${describe(visible)} did not show`;
  if (notVisible) {
    const deadline = Date.now() + (notVisible.timeout ?? timeout);
    while (matchElements(await driver.elements(), notVisible).length) {
      if (Date.now() >= deadline) return `${describe(notVisible)} is on screen`;
      await sleep(300, signal);
    }
  }
  return undefined;
}

/** The option that a tap means while a list is open that the browser draws itself. */
async function openOption(driver, { text, matches, id, idMatches }) {
  if (id || idMatches) return undefined;
  const pattern = matches && wholeText(matches);
  return (await driver.openOptions?.())?.find((option) => (pattern ? pattern.test(seen(option)) : plain(option) === plain(text)));
}

/** Where to tap `found`. A mouse on its way can close a menu that hung open, and the page then moves. */
async function approach(driver, selector, found) {
  let at = aimAt(found);
  for (let attempt = 1; attempt <= 3 && (await driver.approach?.(at.x, at.y)); attempt++) {
    const places = matchElements(await driver.elements(), selector).filter((e) => e.text === found.text && e.id === found.id && e.role === found.role).map(aimAt);
    if (!places.length || places.some((p) => p.x === at.x && p.y === at.y)) break;
    [at] = places;
  }
  return at;
}

const placeOf = (e) => `${e.text} ${Math.round(e.x)} ${Math.round(e.y)}`;
const holds = ({ x, y, width, height }, at) => at.x >= x && at.x <= x + width && at.y >= y && at.y <= y + height;
const isQuestion = (e) => /^(alert)?dialog$/.test(e.role) && !e.coveredBy;

/** Whether a dialog that comes later in the page lies over the element, and holds the list at this point. */
function liesBehind(elements, e, list) {
  const at = elements.findIndex((other) => other.role === e.role && other.id === e.id && placeOf(other) === placeOf(e));
  return at >= 0 && elements.slice(at).some((other) => isQuestion(other) && holds(other, center(e)) && holds(other, list));
}

/** What still has to be done after a choice at this point: a question takes it only with one of its buttons. */
function whatIsLeft(elements, before, at) {
  const question = elements.find((e) => isQuestion(e) && holds(e, at) && !before.some((b) => b.role === e.role && b.text === e.text));
  const buttons = question ? elements.slice(elements.indexOf(question)).filter((e) => e.role === 'button' && e.text && !e.coveredBy && holds(question, center(e)) && e.y > at.y) : [];
  return buttons.length ? { text: `the question stays open until a tap on one of its buttons: ${buttons.map((e) => `"${e.text}"`).join(', ')}` } : {};
}

/** Open a list that the page draws itself, and tap the option. What has the same words but was there before is not the option. */
async function chooseDrawn(driver, { option }, list, { until, signal, within }) {
  // The options of a list of the browser's own, which stand open where several can be chosen, are never those of a drawn one.
  const look = async () => (await driver.elements()).filter((e) => !e.isNative);
  const isInside = ({ x, y }) => !within || (x >= within.x && x <= within.x + within.width && y >= within.y && y <= within.y + within.height);
  const isOption = (e) => /^(option|menuitem|menuitemradio|menuitemcheckbox|treeitem)$/.test(e.role) && isInside(center(e));
  const start = await look();
  // The options of a list that still fades away, from the choice before, come back at the same places.
  const fading = new Set(start.filter((e) => e.coveredBy && (isOption(e) || (list.unmarked && seen(e.text) === seen(option)))).map(placeOf));
  const before = new Set(start.map(placeOf).filter((place) => !fading.has(place)));
  // It can be open from the choice before.
  const isOpen = Boolean(within || list.open);
  const fresh = (elements) => elements.filter((e) => e.text && !e.part && !e.coveredBy && (isOpen || !before.has(placeOf(e))));
  let typed = false;
  const find = async () => {
    const elements = fresh(await look());
    const named = elements.filter((e) => seen(e.text) === seen(option));
    const alike = named.length ? named : elements.filter((e) => plain(e.text) === plain(option));
    const fits = alike.length ? alike : elements.filter((e) => isOption(e) && bare(e.text) && bare(e.text) === bare(option));
    // The field shows what was typed, too. A row can be marked as nothing, as in Ant Design, but it takes taps and stands above or below the field.
    const field = typed && elements.find((e) => e.takes && holds(e, list));
    const isRow = (e) => field && e.reacts && e.x < field.x + field.width && e.x + e.width > field.x && (e.y >= field.y + field.height || e.y + e.height <= field.y);
    return { elements, found: fits.find(isOption) ?? (typed ? fits.find(isRow) : fits.filter((e) => isInside(center(e))).at(isOpen ? -1 : 0)) };
  };
  const isClosed = async (at = list) => (await look()).some((e) => e.opens && !e.coveredBy && holds(e, at) && e.states?.includes('collapsed'));
  if (!isOpen) await driver.tap(list.x, list.y);
  let opened = Date.now();
  let shownBefore = isOpen ? [] : start.filter((e) => (e.role === 'option' || (list.unmarked && e.reacts && seen(e.text) === seen(option))) && !e.coveredBy).map(placeOf);
  let hasLooked = false;
  let showed = [];
  let uncut = false;
  let last;
  let stood;
  let moves = 0;
  for (;;) {
    const { elements, found } = await find();
    // A list takes a moment to open, and until then a key could go to the page.
    const texts = JSON.stringify(elements.map(placeOf));
    const isSettled = texts === last && Date.now() - opened >= LIST_TIME;
    last = texts;
    // After scrolling, a list that holds only the rows in sight can still put them in their places.
    if (found && hasLooked && placeOf(found) !== stood && ++moves < 20) {
      stood = placeOf(found);
      await sleep(100, signal);
      continue;
    }
    // While a list still scrolls, some take no taps.
    if (found && (!found.asleep || Date.now() >= until) && !found.moving && !(await driver.isMoving?.(found))) {
      if (found.disabled || found.states?.includes('disabled')) throw new Error(`the option "${option}" cannot be chosen`);
      // Little more than the edge of the row shows, where a tap can go to the frame of the list.
      if (found.whole > 3 * found.width * found.height && !uncut) {
        uncut = true;
        if (await driver.reveal?.({ text: option, exact: true })) continue;
      }
      const { x, y } = aimAt(found);
      await driver.tap(x, y);
      // A list that fades away would take the next step for its own. One for several choices stays.
      for (const gone = Date.now() + CLOSING_TIME; Date.now() < gone; await sleep(50, signal)) {
        const now = await look();
        if (!now.some((e) => placeOf(e) === placeOf(found))) return whatIsLeft(now, start, { x, y });
      }
      return whatIsLeft(await look(), start, { x, y });
    }
    const late = Date.now() >= until;
    // It was still closing after the choice before, and has to open again.
    if (!found && list.open && !late) {
      if (await isClosed()) return chooseDrawn(driver, { option }, { ...list, open: false }, { until, signal });
    }
    // The field took the tap and stayed closed.
    if (!found && list.arrow && !isOpen && !late && isSettled) {
      const { arrow, ...field } = list;
      list = field;
      // Beside a field that takes text, only the arrow may say whether the list is open.
      if ((await isClosed()) || (await isClosed(arrow))) {
        await driver.tap(arrow.x, arrow.y);
        opened = Date.now();
        continue;
      }
    }
    // A field that takes text can leave the list to its arrow, and say nowhere which one that is. This key opens it as well.
    if (!found && list.byKey && !isOpen && !late && isSettled) {
      list = { ...list, byKey: false };
      if (await isClosed()) {
        await driver.key('Alt+ArrowDown');
        opened = Date.now();
        continue;
      }
    }
    // A list that looks for what is typed can show nothing before that.
    if (!found && list.search && !isOpen && !late && isSettled && !elements.some(isOption)) {
      list = { ...list, search: false };
      typed = true;
      await driver.type(option);
      opened = Date.now();
      continue;
    }
    // It can show only what fits the choice that the field still holds, as in Lion.
    if (!found && list.holds && hasLooked && !isOpen && !late && isSettled) {
      list = { ...list, holds: false };
      typed = true;
      await driver.clear();
      await driver.type(option);
      opened = Date.now();
      continue;
    }
    // It was open all along, and did not say so: the tap closed it, or changed nothing.
    if (!found && isSettled && shownBefore.length) {
      const now = new Set((await look()).map(placeOf));
      if (!shownBefore.some((place) => now.has(place))) await driver.tap(list.x, list.y);
      for (const place of shownBefore) before.delete(place);
      shownBefore = [];
      opened = Date.now();
      continue;
    }
    // Further down in a long list, which may hold only the rows in sight.
    if (!found && !hasLooked && elements.length && isSettled) {
      hasLooked = true;
      showed = elements.map((e) => seen(e.text)).filter((text) => !start.some((e) => seen(e.text) === text)); // looking further can close it, and it can push the rest of the page down
      if (await driver.reveal?.({ text: option, exact: true })) continue;
      if (await driver.searchLists?.(async () => Boolean((await find()).found), { until: Date.now() + SCROLL_TIMEOUT, signal })) continue;
      // It can be in a branch of a tree that is still closed. Opening one draws its rows, and can push others out of sight.
      const words = async () => {
        const now = await look();
        const count = (elements, e) => elements.filter((other) => other.text === e.text).length;
        // The list can push another tree of the page aside, whose rows then stand at new places.
        return fresh(now).filter((e) => (isOpen ? isOption(e) : count(now, e) > count(start, e))).map(center);
      };
      let branches = 0;
      let isThere = false;
      const end = Date.now() + SCROLL_TIMEOUT;
      const lookInside = async () => {
        while (!isThere && branches < MAX_BRANCHES && Date.now() < end && !signal?.aborted && (await driver.openBranch?.(await words()))) {
          branches++;
          for (const drawn = Date.now() + CLOSING_TIME; !isThere && Date.now() < drawn; await sleep(50, signal)) isThere = Boolean((await find()).found);
          isThere ||= Boolean(await driver.reveal?.({ text: option, exact: true }));
        }
        return isThere || Boolean((await find()).found);
      };
      if (await lookInside()) continue;
      if (branches && (await driver.searchLists?.(lookInside, { until: end, signal }))) continue;
      // Some lists scroll only for a wheel, a finger or keys.
      const press = async (key) => {
        for (let i = 0; i < KEYS_PER_LOOK; i++) await driver.key(key);
        await sleep(50, signal);
      };
      const shown = new Set();
      const lastKey = Date.now() + (driver.keysTimeout ?? KEYS_TIMEOUT);
      for (let known = 0; known < 3 && !signal?.aborted && Date.now() < lastKey && !(branches && Date.now() >= end); ) {
        await press('ArrowDown');
        const now = await find();
        const opened = branches;
        if (now.found || (await lookInside())) break;
        if (branches > opened) {
          shown.clear(); // the keys can start at the top again
          known = 0;
          continue;
        }
        const texts = JSON.stringify(now.elements.map((e) => e.text));
        known = shown.has(texts) ? known + 1 : 0;
        shown.add(texts);
        // After its last row the list can start again, before a look at that row.
        if (known === 1) {
          let isNear = false;
          for (let back = 0; back < 2 && !isNear; back++) {
            await press('ArrowUp');
            isNear = Boolean((await find()).found) || (await lookInside());
          }
          if (isNear) break;
          await press('ArrowDown');
          await press('ArrowDown');
        }
      }
      continue;
    }
    if (late) {
      if (typed) await driver.clear().catch(() => {});
      const marked = elements.filter(isOption).map((e) => seen(e.text));
      const options = [...new Set(marked.length || typed ? marked : showed)]; // the page can repeat what was typed
      throw new Error(options.length ? `the list has no option "${option}". It shows: ${options.slice(0, 20).join(' | ')}` : `tapping this opened no list with "${option}"`);
    }
    if (signal?.aborted) throw new CancelledError('cancelled');
    await sleep(100, signal);
  }
}

/** A tap outside the screen does nothing, and no simulator says so. */
async function checkOnScreen(driver, { x, y }) {
  const size = await driver.screenSize?.();
  if (size && (x >= size.width || y >= size.height)) {
    throw new Error(`${x},${y} is outside the screen, which is ${size.width}x${size.height}. A phone's screenshot can have more pixels than that; a tree step lists positions that fit`);
  }
}

/** The screen in the units of a tap, and how many pixels of the picture make one unit. */
async function measure(driver, png) {
  const size = await driver.screenSize?.();
  if (!size || driver.showsRoom) return undefined;
  const pixels = png?.length >= 24 && png.toString('latin1', 12, 16) === 'IHDR' ? png.readUInt32BE(16) : undefined;
  return { ...size, ...(pixels && { scale: Math.round((pixels / size.width) * 100) / 100 }) };
}

/** Run one normalized step. Returns `{text?, png?}`. */
export async function runStep(driver, given, { signal, since, updatePictures } = {}) {
  const step = await placed(driver, recall(given, memoryOf(driver)));
  const privacy = privacyOf(driver);
  if (driver.person && !driver.hasOpened && !BEFORE_OPEN.includes(step.action)) throw new Error(`${driver.person} has not opened a page yet. Put an open step after the person step`);
  switch (step.action) {
    case 'install': {
      const app = await driver.install(step.path, { grant: step.grant, update: step.update });
      const { from, to } = driver.updated ?? {};
      return app ? { text: from !== to ? `updated ${app} from version ${from} to ${to}` : `installed ${app}` } : {};
    }
    case 'launch': {
      const without = await driver.launch(step.app, { fresh: step.fresh, restart: step.restart, permissions: step.permissions });
      return without?.length ? { text: `nothing to set for ${without.join(', ')}: ${driver.target === 'ios' ? 'a simulator cannot set it' : 'the app or this Android does not have it'}` } : {};
    }
    case 'open':
      if (step.secret) privacy.add(readSecret(step.secret));
      await driver.open(step.url, { timeout: step.timeout, app: step.app, login: step.secret && { username: step.user, password: readSecret(step.secret) } });
      return {};
    case 'tap':
    case 'doubleTap':
    case 'longPress':
    case 'hover':
    case 'rightClick': {
      const done = DONE[step.action];
      if (!isNamed(step)) {
        await checkOnScreen(driver, step);
        await driver[step.action](step.x, step.y);
        return { text: `${done} ${step.x},${step.y}` };
      }
      const option = step.action === 'tap' && (await openOption(driver, step));
      if (option) {
        await driver.pick(option);
        return { text: `picked "${option}"` };
      }
      if (step.optional && !(await isThere(driver, step, { timeout: step.timeout ?? (driver.patience ? SLOW_OPTIONAL_TIMEOUT : OPTIONAL_TIMEOUT), signal }))) {
        return { text: `skipped, because ${describe(step)} did not show` };
      }
      const { found, matches, aside } = await waitForElement(driver, step, { timeout: step.timeout ?? driver.patience, signal, toTap: true });
      // Two clicks on a word select it, so of a longer text the words count that the step names.
      const words = /^(doubleTap|longPress|rightClick)$/.test(step.action) && !found.coveredBy && (await driver.placeOf?.(step.text, found));
      const { x, y } = words ? { x: Math.round(words.middle.x), y: Math.round(words.middle.y) } : await approach(driver, step, found);
      await driver[step.action](x, y);
      const notes = [
        aside && `after a tap beside it closed ${aside}`,
        matches.length > 1 && `the first of ${matches.length} matches`,
        found.coveredBy && `covered by ${found.coveredBy}`,
        found.states?.includes('disabled') && 'it says that it is disabled',
      ].filter(Boolean);
      return { text: `${done} ${x},${y}${notes.length ? ` (${notes.join('; ')})` : ''}` };
    }
    case 'type': {
      // What a site shows on the screen to set up an authenticator app can be remembered, and is the key itself then.
      const written = step.codeFrom && (secretOf(given) ? readSecret(step.codeFrom) : step.codeFrom);
      if (written) privacy.add(written);
      const key = written && readKey(written);
      const text = key ? '0'.repeat(key.digits) : step.secret ? readSecret(step.secret) : step.text;
      if (!key && (step.secret || !step.reveal)) privacy.add(text);
      if (step.secret && !step.reveal) privacy.screenHidden = true;
      if (step.into) {
        const tapped = await runStep(driver, { action: 'tap', field: 'text', ...step.into, ...(step.timeout !== undefined && { timeout: step.timeout }) }, { signal });
        let isChosen = false;
        await driver.clear({ toType: true, text }).catch(async (err) => {
          const cover = tapped.text.match(/covered by .+(?=\)$)/)?.[0];
          if (!/^no text field is selected/.test(err.message)) throw err;
          // In a list of the browser's own, the text can be one of its options.
          const isList = (await driver.openOptions?.())?.length > 0;
          if (isList && !cover && (isChosen = await driver.pick(text).then(() => true, () => false))) return;
          const isCalendar = async () => (await driver.elements()).filter((e) => e.role === 'gridcell' && /^\d{1,2}$/.test(e.text)).length >= 28;
          const what = cover ?? (isList ? 'a list of options. Pick one with a select step, which takes a text or id and an option' : (await isCalendar()) ? 'a field that takes its date from the calendar that is open now. Tap the day there' : 'no text field');
          throw new Error(`${describe(step.into)} is ${what}`, { cause: err });
        });
        if (isChosen) return {};
      }
      if (key) {
        // Made last, because it is good for seconds only.
        const { code, waited } = await freshCode(key, { spare: driver.target === 'ios' ? 15_000 : 5_000, signal });
        if (!step.reveal) privacy.add(code);
        const missing = await driver.type(code);
        return { text: [waited && `waited ${Math.ceil(waited / 1000)}s for a new code`, missing].filter(Boolean).join('; ') || undefined };
      }
      const missing = await driver.type(text);
      return missing ? { text: missing } : {};
    }
    case 'clear':
      return (await driver.clear()) === false ? { text: 'no field was emptied' } : {};
    case 'select': {
      if (driver.target !== 'browser') {
        const timeout = step.timeout ?? driver.patience ?? DEFAULT_TIMEOUT;
        const { option, ...list } = step;
        const { found } = await waitForElement(driver, { ...list, field: 'option' }, { timeout, signal, toTap: true });
        const { x, y } = await approach(driver, { ...list, field: 'option' }, found);
        const before = await driver.elements();
        const wheel = found.takes !== 'option' && matchElements(before, { ...list, field: 'text' })[0]?.wheels;
        if (wheel) throw new Error(`${describe(list)} is a wheel, and iOS does not tell its words. Turn it to a row by its number, such as type: { text: "3", into: … }`);
        await driver.tap(x, y);
        return await chooseOnPhone(driver, option, { list: found, before, timeout: Math.max(timeout, OPTION_TIMEOUT), signal });
      }
      // A list that depends on another one gets its options a moment later.
      let covers = 0;
      let slides = 0;
      for (const until = Date.now() + (step.timeout ?? OPTION_TIMEOUT); ; ) {
        const { found } = await waitForElement(driver, { ...step, field: 'option' }, { timeout: step.timeout ?? driver.patience, signal });
        const { x, y } = center(found);
        // The sheet of the choice before can still slide away, and has a field of the same name.
        if (found.moving && slides++ < MAX_SLIDES) {
          await sleep(50, signal);
          continue;
        }
        // The menu of the choice before can keep all taps for itself. It is often about to close.
        if (found.shutBy && covers < 2) {
          if (++covers === 1 || (await driver.tapBeside?.(found))) await sleep(CLOSING_TIME, signal);
          continue;
        }
        // Where several can be chosen, the list stays open after the first, and can keep taps from all else.
        if (found.opens && found.coveredBy && found.states?.includes('expanded')) return await chooseDrawn(driver, step, { x, y, open: true }, { until, signal });
        if (found.role === 'listbox' && !found.coveredBy) return await chooseDrawn(driver, step, { x, y }, { until, signal, within: found });
        try {
          const undone = await driver.select(x, y, step.option);
          return undone ? { text: undone } : {};
        } catch (err) {
          // So can the list of the choice before, which lies over this one. If it does not close by itself, a tap beside it closes it.
          // Its name can stand free beside that list, as in RSuite. A tap on the field would then choose for the list before.
          const now = err.drawn && !found.coveredBy ? await driver.elements() : [];
          const isOver = now.some((e) => /^(option|treeitem)$/.test(e.role) && !e.coveredBy && holds(e, err.drawn));
          const isUnder = err.drawn?.under && { x: err.drawn.x, y: err.drawn.y, width: 0, height: 0 };
          const under = found.coveredBy ? found : (isOver && now.find((e) => e.opens && e.coveredBy && holds(e, err.drawn))) || isUnder;
          if (err.drawn && under && covers < 2) {
            if (++covers === 1 || (await driver.tapBeside?.(under))) await sleep(CLOSING_TIME, signal); // a list that fades away is still open
            continue;
          }
          // A question for another list, which stays open after a choice, would take this one as well, as in Quasar on a phone.
          const isBehind = err.drawn?.asked && liesBehind(await driver.elements(), found, err.drawn);
          if (err.drawn && !err.drawn.unmarked && !isBehind) return await chooseDrawn(driver, step, err.drawn, { until, signal, within: err.drawn.box });
          // Something that shows while a page loads can still lie over it.
          const cover = /^this is not a list/.test(err.message) && (found.coveredBy ?? (await driver.coverOf?.(found)) ?? (isBehind ? 'a dialog' : undefined));
          if (err.drawn && !cover) return await chooseDrawn(driver, step, err.drawn, { until, signal });
          if (!cover && !/^the list has no option|cannot be chosen$/.test(err.message)) throw err;
          if (Date.now() >= until) throw cover ? new Error(`${describe(step)} is covered by ${cover}`, { cause: err }) : err;
        }
        await sleep(200, signal);
      }
    }
    case 'assertUpright':
      return checkUpright(driver, step, { privacy, signal });
    case 'assertHidesPlace':
      return checkHidesPlace(driver, step, { privacy, signal });
    case 'assertDrops':
      return checkDrops(driver, step, { privacy, signal });
    case 'assertUploads':
      return checkUploads(driver, step, { privacy, signal });
    case 'upload': {
      const { found } = await waitForElement(driver, step, { timeout: step.timeout ?? driver.patience, signal, toTap: true });
      const { x, y } = center(found);
      const odd = await driver.upload(x, y, step.file);
      return odd ? { text: odd } : {};
    }
    case 'download': {
      const { found } = await waitForElement(driver, step, { timeout: step.timeout ?? driver.patience, signal, toTap: true });
      const { x, y } = await approach(driver, step, found);
      const { name, content } = await driver.download(x, y, { timeout: step.timeout });
      if (!content.length) throw new Error(`the file "${name}" is empty`);
      const text = `"${name}", ${content.length} bytes`;
      // Spreadsheets often write two bytes for each letter.
      if (step.contains && !['utf8', 'utf16le'].some((code) => content.includes(step.contains, 0, code))) {
        throw new Error(`the file ${text}, does not hold "${step.contains}"`);
      }
      return { text: `downloaded ${text}` };
    }
    case 'addMedia':
      if (!existsSync(step.file)) throw new Error(`no such file: ${step.file}`);
      await driver.addMedia(step.file);
      return {};
    case 'compare':
      return compareScreen(driver, step, { signal, update: updatePictures, isWritten: step.file === given.file });
    case 'camera':
    case 'microphone':
      if (!existsSync(step.file)) throw new Error(`no such file: ${step.file}`);
      await driver[step.action](step.file);
      return {};
    case 'key':
      await driver.key(step.key);
      return {};
    case 'drag': {
      const timeout = step.timeout ?? driver.patience;
      const place = async (selector, toTap) => {
        if (isNamed(selector)) {
          const { found } = await waitForElement(driver, selector, { timeout, signal, toTap });
          return { ...center(found), found };
        }
        await checkOnScreen(driver, selector);
        return { x: selector.x, y: selector.y };
      };
      // The end first: what the finger picks up is then the last thing that was looked up.
      let to = await place(step.to, false);
      let from = await place(step, true);
      // From words to later ones in the same text, which selects all between them.
      if (from.found && to.x === from.x && to.y === from.y) {
        const [first, last] = [await driver.placeOf?.(step.text, from.found), await driver.placeOf?.(step.to.text, from.found)];
        if (first && last) [from, to] = [first.start, last.end];
      }
      await driver.drag(from, to);
      return { text: `dragged ${Math.round(from.x)},${Math.round(from.y)} to ${Math.round(to.x)},${Math.round(to.y)}` };
    }
    case 'swipe': {
      let on;
      if (isNamed(step)) ({ found: on } = await waitForElement(driver, step, { timeout: step.timeout ?? driver.patience, signal }));
      else if (step.x !== undefined) {
        await checkOnScreen(driver, step);
        on = { x: step.x, y: step.y, width: 0, height: 0 };
      }
      // Near an end of a list, a swipe of full length would start beside the list and move the page.
      const list = on && (await driver.scrollArea?.(center(on), step.direction));
      if (list) on = { ...list, inside: true, at: center(on) };
      // Only a browser can tell. A swipe at the end of a page is not a mistake, but it is worth knowing.
      return (await driver.swipe(step.direction, on)) === false ? { text: 'nothing moved' } : {};
    }
    case 'zoom': {
      let on;
      if (isNamed(step)) ({ found: on } = await waitForElement(driver, step, { timeout: step.timeout ?? driver.patience, signal }));
      else if (step.x !== undefined) {
        await checkOnScreen(driver, step);
        on = { x: step.x, y: step.y, width: 0, height: 0 };
      }
      await driver.zoom(step.direction, on);
      return {};
    }
    case 'fold':
      await driver.fold(step.state);
      return {};
    case 'rotate':
      return (await driver.rotate(step.orientation)) ? {} : { text: `turned the phone, but what is on screen does not turn to ${step.orientation}` };
    case 'network':
      await driver.network(step.state);
      return {};
    case 'mock':
      if (step.file && !existsSync(step.file)) throw new Error(`no such file: ${step.file}`);
      await driver.mock(step);
      return {};
    case 'socket':
      await driver.socket(step);
      return {};
    case 'cookie':
    case 'localStorage': {
      const value = step.secret ? readSecret(step.secret) : step.value;
      if (step.secret) privacy.add(value);
      await driver.store(step.action, { name: step.name, value, address: step.address });
      return {};
    }
    case 'saveSession': {
      const state = await driver.session();
      for (const key of keysIn(state)) privacy.add(key);
      await keepSession(step.name, state);
      const { cookies: { length: cookies }, origins: { length: sites } } = state;
      const parts = [cookies && `${cookies} ${cookies === 1 ? 'cookie' : 'cookies'}`, sites && `what ${sites} ${sites === 1 ? 'site' : 'sites'} stored`];
      return { text: `kept as "${step.name}": ${parts.filter(Boolean).join(' and ')}` };
    }
    case 'useSession': {
      const { at, state } = await readSession(step.name);
      for (const key of keysIn(state)) privacy.add(key);
      await driver.useSession(state);
      return { text: `"${step.name}", kept ${ageOf(at)}` };
    }
    case 'allow':
      await driver.allow(step.permission);
      return {};
    case 'appearance':
      await driver.appearance(step.mode);
      return {};
    case 'forget':
      await driver.forget(step.what);
      return {};
    case 'cpu':
      await driver.cpu(step.speed);
      return {};
    case 'vision':
      await driver.vision(step.sees);
      return {};
    case 'prefers':
      await driver.prefers(step.what);
      return {};
    case 'biometrics':
      await driver.biometrics(step.state);
      return {};
    case 'textSize':
      await driver.textSize(step.size);
      return {};
    case 'language':
      await driver.setLanguage(step.language);
      return {};
    case 'clock':
      if (step.forward === undefined) await driver.setClock(step.at);
      else await driver.forward(millisecondsOf(step.forward));
      return {};
    case 'timezone':
      await driver.setTimezone(step.zone);
      return {};
    case 'sms':
      await driver.sms(step.text, step.from);
      return {};
    case 'call':
      await driver.call(step.state, step.from);
      return {};
    case 'background':
      await driver.background(step.time, { ended: step.ended, signal });
      return {};
    case 'battery':
      await driver.battery(step.level, step);
      return {};
    case 'clipboard': {
      const text = step.secret ? readSecret(step.secret) : step.text;
      if (step.secret) privacy.add(text);
      // The app shows it as soon as it is pasted.
      if (step.secret && !step.reveal) privacy.screenHidden = true;
      await driver.copy(text);
      if (step.as) memoryOf(driver).set(step.as, text);
      return {};
    }
    case 'push':
      await driver.push(step);
      return {};
    case 'scrollTo': {
      const swipes = await scrollToElement(driver, step, { timeout: step.timeout ?? driver.scrollPatience ?? SCROLL_TIMEOUT, signal });
      const [found] = driver.showWords && step.text ? matchElements(await driver.elements(), step) : [];
      if (found && (await driver.showWords(step.text, found))) return { text: 'found further on in a long text' };
      return { text: swipes ? `found after ${swipes} ${swipes === 1 ? 'swipe' : 'swipes'}` : 'already on screen' };
    }
    case 'person': {
      const isNew = await driver.become(step.name, { device: step.device });
      return isNew ? { text: `${step.name} comes in, with a ${(driver.host ?? driver).front.device}` } : {};
    }
    case 'dialog':
      driver.dialogAnswer = step.answer;
      return {};
    case 'location':
      if (step.route) return { text: await travel(driver, step, signal) };
      await driver.setLocation(step.latitude, step.longitude);
      return {};
    case 'reload':
      await driver.reload({ timeout: step.timeout });
      return {};
    case 'back': {
      const went = await driver.back();
      if (went === false) return { text: 'there was no page to go back to' };
      return typeof went === 'string' ? { text: went } : {};
    }
    case 'home':
      await driver.home();
      return {};
    case 'wait':
      await sleep(step.ms, signal);
      return {};
    case 'waitFor':
    case 'assertVisible':
      if (step.count) {
        await waitForCount(driver, step, { timeout: step.timeout ?? driver.patience, signal });
        return {};
      }
      if (step.state) {
        await waitForState(driver, step, { timeout: step.timeout ?? driver.patience, signal });
        return {};
      }
      await waitForElement(driver, step, { timeout: step.timeout ?? driver.patience, signal });
      return {};
    case 'remember': {
      const { found } = await waitForElement(driver, step, { timeout: step.timeout ?? driver.patience, signal });
      if (!found.text) throw new Error(`${describe(step)} has no text to remember`);
      const text = seen(found.text);
      // Brackets in the pattern pick a part, such as the number in "Order #(\d+)".
      const value = (step.matches && wholeText(step.matches).exec(text)?.[1]) || text;
      memoryOf(driver).set(step.as, value);
      return { text: privacy.screenHidden ? `remembered a text, which is ${SCREEN_HIDDEN}` : `remembered "${value}"` };
    }
    case 'request': {
      const token = step.secret && readSecret(step.secret);
      if (token) privacy.add(token);
      const { status, text } = await request(step, { token, signal });
      const value = step.as && (step.read ? partOf(text, step.read) : text.trim());
      // A token that the server gave out opens an account as well.
      if (step.as && IS_KEY.test(`${step.as} ${step.read ?? ''}`)) privacy.add(value);
      if (step.as) memoryOf(driver).set(step.as, value);
      return { text: `the server answered ${status}${step.as ? `; remembered ${step.read ? `"${value}"` : 'the answer'} as ${step.as}` : ''}` };
    }
    case 'assertNotVisible':
      await waitForGone(driver, step, { timeout: step.timeout ?? driver.patience, signal });
      return {};
    case 'assertAddress':
      await waitForAddress(driver, step, signal);
      return {};
    case 'assertSent':
      return waitForSent(driver, step, signal);
    case 'assertQr':
      return checkQr(driver, step, { privacy, signal });
    case 'assertCopied':
      await waitForHanded(driver, 'copied', step, signal);
      return {};
    case 'assertNotified':
      await waitForNotification(driver, step, signal);
      return {};
    case 'openNotification':
      await driver.openNotification(await waitForNotification(driver, step, signal), { signal });
      return {};
    case 'assertMailReads':
      return checkMailReads(driver, step, { privacy });
    case 'assertMailLink':
      return checkMailLink(driver, step, { privacy, signal });
    case 'mail':
      await driver.takeMail(step.port);
      return { text: `mails to localhost:${step.port} arrive here, and nowhere else` };
    case 'assertMailed':
    case 'openMail': {
      const mail = await waitForMail(driver, step, signal);
      if (step.action === 'openMail') await driver.openMail(mail);
      return privacy.screenHidden ? {} : { text: mailLine(mail) };
    }
    case 'assertShared':
      await waitForHanded(driver, 'shared', step, signal);
      return {};
    case 'assertNoErrors': {
      // What the last step started can still go wrong.
      await sleep(Math.max(0, (since ?? Date.now()) + ERRORS_SETTLE - Date.now()), signal);
      const errors = [...new Set(await driver.takeErrors())].filter((line) => !step.except?.some((text) => line.includes(text)));
      if (!errors.length) return {};
      const host = driver.target === 'browser' ? 'page' : 'app';
      const count = errors.length === 1 ? 'an error' : `${errors.length} errors`;
      if (privacy.screenHidden) throw new Error(`the ${host} had ${count}. What they say is ${SCREEN_HIDDEN}`);
      const lines = privacy.clean(errors).map((line) => line.slice(0, MAX_NOTE));
      throw new Error(`the ${host} had ${count}:\n${lines.slice(0, MAX_ERRORS).join('\n')}${lines.length > MAX_ERRORS ? '\n...' : ''}`);
    }
    case 'assertLinks':
      return checkLinks(driver, step, { privacy });
    case 'assertNoTracking':
      return checkTracking(driver, step, { privacy, since });
    case 'assertShowsPassword':
      return checkShownPassword(driver, step, { privacy });
    case 'assertCountdown':
      return checkCountdown(driver, step, { privacy, signal });
    case 'assertStepper':
      return checkStepper(driver, step, { privacy, signal });
    case 'assertSwitch':
      return checkSwitch(driver, step, { privacy, signal });
    case 'assertSelectsAll':
      return checkSelectsAll(driver, step, { privacy, signal });
    case 'assertNotFound':
      return checkNotFound(driver, step, { privacy });
    case 'assertConsent':
      return checkConsent(driver, step, { privacy, signal });
    case 'assertInstallable':
      return checkInstallable(driver, step, { privacy });
    case 'assertHandlesErrors':
      return checkFailures(driver, step, { privacy, signal });
    case 'assertAdBlocker':
      return checkWithBlocker(driver, step, { privacy, signal });
    case 'assertWorksWithoutStorage':
      return checkWithoutStorage(driver, step, { privacy, signal });
    case 'assertOldBrowser':
      return checkOldBrowsers(driver, step, { privacy, signal });
    case 'assertBrowserTranslates':
      return checkTranslating(driver, step, { privacy, signal });
    case 'assertNewVersion':
      return checkNewVersion(driver, step, { privacy, signal });
    case 'assertFresh':
      return checkFresh(driver, step, { privacy, signal });
    case 'assertOtherTab':
      return checkOtherTab(driver, step, { privacy, signal });
    case 'assertShareable':
      return checkShareable(driver, step, { privacy, signal });
    case 'assertPlays':
      return checkPlays(driver, step, { privacy });
    case 'assertLoading':
      return checkLoading(driver, step, { privacy });
    case 'assertCopes':
      return checkCopes(driver, step, { privacy });
    case 'assertBacksOff':
      return checkBacksOff(driver, step, { privacy });
    case 'assertRests':
      return checkRests(driver, step, { privacy });
    case 'assertScrollbars':
      return checkScrollbars(driver, step, { privacy });
    case 'assertHydrates':
      return checkStartOfPage(driver, step, { privacy });
    case 'assertScrolls':
      return checkScrolls(driver, step, { privacy });
    case 'assertSelectable':
      return checkSelectable(driver, step, { privacy });
    case 'assertContacts':
      return checkContacts(driver, step, { privacy });
    case 'assertFonts':
      return checkFonts(driver, step, { privacy });
    case 'assertAsksOnce':
      return checkAsked(driver, step, { privacy });
    case 'assertForbids':
      return checkForbids(driver, step, { privacy, signal });
    case 'assertPrivate':
      return checkPrivate(driver, step, { privacy, signal });
    case 'assertWrongClock':
      return checkWrongClock(driver, step, { privacy, signal });
    case 'assertLetsGo':
      return checkLetsGo(driver, step, { privacy, signal });
    case 'assertHidesAccounts':
      return checkHidesAccounts(driver, step, { privacy, signal });
    case 'assertSignsIn':
      return checkSignsIn(driver, step, { privacy, signal });
    case 'assertSignsOut':
      return checkSignOut(driver, step, { privacy, signal });
    case 'assertSameDay':
      return checkSameDay(driver, step, { privacy });
    case 'assertWorksOffline':
      return checkOffline(driver, step, { privacy });
    case 'assertFindable':
      return checkFindable(driver, step, { privacy });
    case 'assertPreview':
      return checkPreview(driver, step, { privacy });
    case 'assertNoSecrets':
      return checkLeaks(driver, step, { privacy });
    case 'assertLabels': {
      const unnamed = (await driver.unnamed()).filter((line) => !step.except?.some((text) => line.includes(text)));
      if (!unnamed.length) return {};
      const count = unnamed.length === 1 ? '1 control has' : `${unnamed.length} controls have`;
      const more = unnamed.length > MAX_UNNAMED ? `\n... and ${unnamed.length - MAX_UNNAMED} more` : '';
      throw new Error(`${count} no name that a screen reader could say:\n${privacy.clean(unnamed.slice(0, MAX_UNNAMED)).join('\n')}${more}\nGive each ${driver.nameWith}`);
    }
    case 'assertCleanText':
      return checkText(driver, step, { privacy, signal, since });
    case 'assertEscapes':
      return checkEscapes(driver, step, { privacy, signal });
    case 'assertSecure':
      return checkSecure(driver, step, { privacy });
    case 'assertReaches':
      return checkReaches(driver, step, { privacy, signal });
    case 'assertEnter':
      return checkEnter(driver, step, { privacy, signal });
    case 'assertNotBlocked':
      return checkNotBlocked(driver, step, { privacy, signal });
    case 'assertBusy':
      return checkBusy(driver, step, { privacy, signal });
    case 'assertSendsOnce':
      return checkSendsOnce(driver, step, { privacy, signal });
    case 'assertRetries':
      return checkRetries(driver, step, { privacy, signal });
    case 'assertStaysPut':
      return checkStaysPut(driver, step, { privacy, signal });
    case 'assertReconnects':
      return checkReconnects(driver, step, { privacy, signal });
    case 'assertSaves':
      return checkSaves(driver, step, { privacy, signal });
    case 'assertNoOverwrite':
      return checkOverwrites(driver, step, { privacy, signal });
    case 'assertOnlyOnce':
      return checkOnlyOnce(driver, step, { privacy, signal });
    case 'assertTakesNo':
      return checkTakesNo(driver, step, { privacy, signal });
    case 'assertRenews':
      return checkRenews(driver, step, { privacy });
    case 'assertExpires':
      return checkExpires(driver, step, { privacy, signal });
    case 'assertCancels':
      return checkCancels(driver, step, { privacy, signal });
    case 'assertUndoes':
      return checkUndo(driver, step, { privacy, signal });
    case 'assertDeletes':
      return checkDeletes(driver, step, { privacy, signal });
    case 'assertServerChecks':
      return checkServer(driver, step, { privacy, signal });
    case 'assertFilters':
      return checkFilters(driver, step, { privacy, signal });
    case 'assertBack':
      return checkBack(driver, step, { privacy, signal });
    case 'assertWizard':
      return checkWizard(driver, step, { privacy, signal });
    case 'assertUnsaved':
      return checkUnsaved(driver, step, { privacy, signal });
    case 'assertCalm':
      return checkCalm(driver, step, { privacy });
    case 'assertContrast':
      return checkContrast(driver, step, { privacy, signal, since });
    case 'assertVoiceControl':
      return checkVoiceControl(driver, step, { privacy, signal, since });
    case 'assertScreenReader':
      return checkScreenReader(driver, step, { privacy, signal, since });
    case 'assertPictures':
      return checkPictures(driver, step, { privacy });
    case 'assertHighContrast':
      return checkHighContrast(driver, step, { privacy });
    case 'assertRightToLeft':
      return checkRightToLeft(driver, step, { privacy });
    case 'assertBars':
      return checkBars(driver, step, { privacy });
    case 'assertNotch':
      return checkNotch(driver, step, { privacy });
    case 'assertFullHeight':
      return checkFullHeight(driver, step, { privacy });
    case 'assertJumps':
      return checkJumps(driver, step, { privacy });
    case 'assertLinksShow':
      return checkLinkLooks(driver, step, { privacy, signal, since });
    case 'check':
      return checkAll({ ...step, known: await knownOf(step) }, {
        run: (action, except, since) => runStep(driver, { ...normalizeStep(action), ...(except && { except }) }, { signal, since }),
        has: (what) => driver.has(what),
        canRun: (action) => isFor(driver.target, action),
        here: async () => driver.page.url().split('#')[0],
        links: () => driver.sitePages(),
        mapped: () => driver.mappedPages(),
        open: (address) => driver.open(address),
        signal,
      });
    case 'suggest':
      return suggest(driver, step, { signal });
    case 'explore':
      return (driver.target === 'browser' ? explore : exploreApp)(driver, { ...step, known: await knownOf(step) }, { privacy, signal });
    case 'assertFits':
      return checkFit(driver, step, { privacy, signal, since });
    case 'assertTapSize':
      return checkTapSize(driver, step, { privacy, signal, since });
    case 'assertDecimals':
      return checkDecimals(driver, step, { privacy, signal });
    case 'assertComposes':
      return checkComposing(driver, step, { privacy, signal });
    case 'assertPicks':
      return checkPicks(driver, step, { privacy, signal });
    case 'assertSearch':
      return checkSearch(driver, step, { privacy, signal });
    case 'assertPages':
      return checkPages(driver, step, { privacy, signal });
    case 'assertSorts':
      return checkSorting(driver, step, { privacy, signal });
    case 'assertCalendar':
      return checkCalendar(driver, step, { privacy, signal });
    case 'assertRange':
      return checkRange(driver, step, { privacy, signal });
    case 'assertReorders':
      return checkReorder(driver, step, { privacy, signal });
    case 'assertExports':
      return checkExport(driver, step, { privacy, signal });
    case 'assertAddsUp':
      return checkSum(driver, step, { privacy, signal });
    case 'assertArrives':
      return checkArrival(driver, step, { privacy, signal });
    case 'assertAnnounces':
      return checkAnnounces(driver, step, { privacy, signal });
    case 'assertSlides':
      return checkSlides(driver, step, { privacy, signal });
    case 'assertMenu':
      return checkMenu(driver, step, { privacy, signal });
    case 'assertTabs':
      return checkTabs(driver, step, { privacy, signal });
    case 'assertExpands':
      return checkExpanding(driver, step, { privacy, signal });
    case 'assertHover':
      return checkHover(driver, step, { privacy, signal });
    case 'assertExplains':
      return checkExplains(driver, step, { privacy, signal });
    case 'assertDialog':
      return checkDialog(driver, step, { privacy, signal });
    case 'assertRoom':
      return checkRoom(driver, step, { privacy });
    case 'assertLatestWins':
      return checkLatest(driver, step, { privacy, signal });
    case 'assertKeeps':
      return checkKeeps(driver, step, { privacy, signal });
    case 'assertKeepsLanguage':
      return checkKeptLanguage(driver, step, { privacy, signal });
    case 'assertTranslated':
      return checkTranslation(driver, step, { privacy, signal });
    case 'assertAutofills':
      return checkAutofill(driver, step, { privacy });
    case 'assertPastes':
      return checkPastes(driver, step, { privacy });
    case 'assertNewTab':
      return checkNewTab(driver, step, { privacy, signal });
    case 'assertNoSnooping':
      return checkSnooping(driver, step, { privacy });
    case 'assertNames':
      return checkNames(driver, step, { privacy });
    case 'assertLimits':
      return checkLimits(driver, step, { privacy });
    case 'assertTyping':
      return checkTyping(driver, step, { privacy });
    case 'assertFields':
      return checkFields(driver, step, { privacy, signal, since });
    case 'assertShortcuts':
      return checkShortcuts(driver, step, { privacy, signal });
    case 'assertKeyboard':
      return checkKeyboard(driver, step, { privacy });
    case 'assertPrints':
      return checkPaper(driver, step, { privacy });
    case 'assertReacts':
      return checkReactions(driver, step, { privacy });
    case 'assertLight':
      return checkWeight(driver, step, { privacy });
    case 'assertNoLeak':
      return checkMemory(driver, step, { privacy, signal });
    case 'assertFast':
      return driver.target === 'android' ? checkStart(driver, step) : checkSpeed(driver, step, { privacy, signal });
    case 'screenshot':
      return privacy.screenHidden ? { text: `screenshot ${SCREEN_HIDDEN}` } : { png: await driver.screenshot() };
    case 'tree':
      return { text: privacy.screenHidden ? `screen text ${SCREEN_HIDDEN}` : formatElements(cleanElements(await driver.elements(), privacy)) };
    case 'logs':
      return { text: privacy.screenHidden ? `app logs ${SCREEN_HIDDEN}` : cutLines(privacy.clean(await driver.logs(step.app))) || 'the app logged nothing' };
    default:
      throw new Error(`unknown action ${step.action}`);
  }
}

const MAX_LINE = 300;
/** Only for text that was cleaned: half of a typed value would no longer be recognized. */
const cutLines = (text) => text.split('\n').map((l) => l.slice(0, MAX_LINE)).join('\n');

/** An app that crashed since the last look, in words. A step can pass while the app behind it is gone. */
async function crashOf(driver, privacy) {
  // If the device cannot be asked, the step or the final screen says so.
  const crash = await driver.takeCrash?.().catch(() => undefined);
  if (!crash) return undefined;
  return `${crash.app} crashed${privacy.screenHidden ? `. The details are ${SCREEN_HIDDEN}` : `:\n${cutLines(privacy.clean(crash.text))}`}`;
}

/** What works in a browser that has no page yet. */
const BEFORE_OPEN = [
  'open', 'mail', 'assertMailed', 'openMail', 'launch', 'person', 'wait', 'mock', 'socket', 'cookie', 'localStorage', 'useSession', 'request', 'allow', 'network', 'appearance', 'vision', 'prefers', 'textSize', 'language', 'timezone', 'clock', 'location', 'rotate',
  'camera', 'microphone', 'dialog', 'cpu', 'forget',
];

/** A device as part of a file name: "iPad (gen 7)" is iPad-gen-7. */
export const folderName = (device) => device.replace(/\W+/g, '-').replace(/^-|-$/g, '') || 'device';

const slug = (s) => String(s).replace(/[^\w-]+/g, '-').slice(0, 60);
const imageName = (i, { name, action }) => `${String(i + 1).padStart(2, '0')}-${slug(name ?? (action === 'compare' ? action : 'screen'))}.png`;
const FILM = 'film.png';
const OWN_IMAGE = /^(\d{2,4}-[\w-]*|final)\.png$/;

/** The files that a run left in this folder, and only those. */
export async function reportFiles(dir) {
  let old;
  try {
    old = JSON.parse(await readFile(join(dir, 'report.json'), 'utf8'));
  } catch {
    return [];
  }
  if (typeof old?.target !== 'string' || !Array.isArray(old.steps)) return [];
  const images = [...old.steps.flatMap((s) => [s?.screenshot, ...(Array.isArray(s?.pictures) ? s.pictures.map((p) => p?.screenshot) : [])]), old.finalScreenshot];
  const own = images.filter((name) => typeof name === 'string' && basename(name) === name && OWN_IMAGE.test(name));
  if (old.film === FILM) own.push(FILM);
  if (old.steps.some((s) => s?.problems)) own.push(PROBLEMS_FILE);
  own.push(...old.steps.flatMap((s) => (Array.isArray(s?.flows) ? s.flows.map((f) => f?.file) : [])).filter((file) => FLOW_FILE.test(file)));
  return [...own, 'index.html', 'report.md', 'report.json'];
}

/** Remove what an earlier run left in this folder. */
export async function clearReport(dir) {
  for (const name of await reportFiles(dir)) await rm(join(dir, name), { force: true });
}

/** A step as the report shows it, without what was typed. */
function shownStep(step, privacy) {
  const { action, when: _, retry: __, ...params } = step;
  if (action === 'type' && params.text !== undefined && !params.reveal) params.text = HIDDEN;
  return { action, ...privacy.clean(params) };
}

/** Steps that only look, or that a flow for one problem does itself. */
const NOT_NEEDED = ['open', 'launch', 'tree', 'logs', 'screenshot', 'wait'];

/** A flow that repeats one problem that `explore` found. `before` are the steps ahead of it, such as those that sign in. */
function repeatFlow(about, before, problem, found) {
  return flowAfter(about, before, [...problem.split('\n').map((line) => line.trim()), 'It fails as long as the problem is there. Other problems of the same kind in this place count too.'], found, 'the exploring');
}

/** The flow that `suggest` writes. What does not work yet stands at its end. */
function suggestedFlow(about, before, { failing, count: all, steps }) {
  const isAll = failing === all;
  const remarks = ['What this page can do, tried by open-simulator. Keep the steps that matter to you, and run the flow after each change.'];
  if (failing) remarks.push(isAll ? 'These steps fail today. Repair the page first.' : `The last ${failing === 1 ? 'step fails' : `${failing} checks fail`} today. Repair the page, or take ${failing === 1 ? 'it' : 'them'} out.`);
  return flowAfter(about, before, remarks, steps, 'these');
}

/** A flow with steps from this run ahead of others, and with remarks on top. */
function flowAfter(about, before, remarks, found, work) {
  const needed = before.filter(({ step }) => !NOT_NEEDED.includes(step.action));
  const start = needed.length > (needed[0]?.step.action === 'install' ? 1 : 0) ? before : needed;
  // What was typed is not in any report, and a condition may not hold again.
  const isWhole = start.every(({ step, shown }) => !step.when && !step.retry && !JSON.stringify(shown).includes(HIDDEN));
  const written = ({ shown: { action, ...params } }) => (Object.keys(params).length ? { [action]: params } : action);
  const first = isWhole ? start : start.filter(({ step }) => step.action === 'install');
  const all = [
    ...remarks,
    ...(isWhole ? [] : [`Put the steps that come before ${work} at the start, such as those that sign in. A report does not repeat them all.`]),
  ];
  return `${all.map((line) => `# ${line}`).join('\n')}\n${stringify({ ...about, steps: [...first.map(written), ...found] }, { lineWidth: 0 })}`;
}

/** In the cloud, say which request this report answers. */
function addRequest(report) {
  const id = process.env.OPEN_SIMULATOR_REQUEST_ID;
  if (id) report.request = { id, run: process.env.GITHUB_RUN_ID, attempt: process.env.GITHUB_RUN_ATTEMPT, sha: process.env.GITHUB_SHA };
}

/** Save a report for a simulator that did not start, so that a cloud run can say why, and after how long. */
export async function reportFailedStart(err, { target, device, flow, outDir }) {
  await mkdir(outDir, { recursive: true });
  await clearReport(outDir);
  const report = {
    version: VERSION,
    target,
    device: device ?? 'not started',
    ok: false,
    state: 'failed',
    startError: String(err?.message ?? err),
    planned: flow.steps.length,
    steps: [],
    timings: { ...err?.timings },
  };
  report.ms = Object.values(report.timings).reduce((sum, ms) => sum + ms, 0);
  addRequest(report);
  await writeReport(outDir, report);
  return report;
}

/** Add to a step what the page did in the meantime. */
function addNotes(entry, driver, privacy, who = '') {
  const notes = (driver.takeNotes?.() ?? []).map((note) => who + note);
  if (!notes.length) return;
  const shown = privacy.screenHidden ? [`page messages are ${SCREEN_HIDDEN}`] : privacy.clean(notes).map((n) => n.slice(0, MAX_NOTE));
  entry.notes = [...new Set([...(entry.notes ?? []), ...shown])];
}

/**
 * Run every step, stopping at the first failure. A screenshot and the element
 * list are always saved at the end, so a failed run shows what was on screen.
 * `deviceName` is what the user calls the device. It stands in for {device} in the file of a `compare` step, and in `known`.
 * With `film: true` in the flow, the report also gets a film with the screen after each step.
 * With `updatePictures`, `compare` saves the picture that is missing or that differs, instead of failing.
 * `tapScale` asks for a final picture whose pixels are tap positions, where the simulator can draw one.
 */
export async function runFlow(host, { steps, film: filmed }, { outDir, deviceName = host.target, onStep = () => {}, signal, tapScale, updatePictures, places = [] } = {}) {
  await mkdir(outDir, { recursive: true });
  await clearReport(outDir);
  /** Whoever acts now. Only a `person` step changes that. */
  let driver = host.front ?? host;
  const own = (file) => file.replaceAll('{device}', folderName(deviceName));
  const flow = { steps: steps.map((s) => (s.action === 'compare' ? { ...s, file: own(s.file) } : s.known ? { ...s, known: own(s.known) } : s)) };
  const privacy = privacyOf(driver);
  // Typed text is known before the first step, so even an early step cannot show it.
  for (const s of flow.steps) if (s.action === 'type' && s.text && !s.reveal) privacy.add(s.text);
  for (const s of flow.steps.flatMap((s) => [s, ...(s.meanwhile ?? [])])) if (s.action === 'request') for (const key of keysOf(s.headers)) if (!key.includes('${')) privacy.add(key);
  // The same for secrets, which a later step can spell out, such as one that looks for the text on the screen.
  for (const step of flow.steps) {
    const secret = secretOf(step);
    try {
      if (secret) privacy.add(readSecret(secret));
    } catch {
      // The step itself says that its secret is missing.
    }
  }
  const started = Date.now();
  const report = {
    version: VERSION,
    target: host.target,
    device: host.device,
    // Until the last step has passed, this is not a pass. A run that dies here leaves that answer behind.
    ok: false,
    state: 'running',
    startedAt: new Date(started).toISOString(),
    planned: flow.steps.length,
    steps: [],
  };
  addRequest(report);
  const save = async (name, png) => {
    await writeFile(join(outDir, name), png);
    return name;
  };
  /** The pages that a step went through, each with its picture. */
  const saveAll = (place, pictures) => Promise.all(pictures.map(async ({ name, png }, i) => ({ name: privacy.clean(name), screenshot: await save(imageName(place, { name: `${i + 1}-${name.slice(0, 40)}` }), png) })));
  const saveProgress = () => writeFile(join(outDir, 'report.json'), JSON.stringify(report, null, 2));
  await saveProgress();
  // Before the first step, because an error page can show the address of a later one.
  for (const step of flow.steps.flatMap((s) => [s, ...(s.steps ?? []), ...(s.meanwhile ?? [])])) for (const password of passwordsIn(step.url ?? step.app ?? '')) privacy.add(password);
  // All of the flow, also what does not run, so that two reports can be told to be of the same one.
  report.flowSteps = flow.steps.map((step) => summarize(shownStep(step, privacy)));

  // Steps under one condition run together or not at all, so it is looked at once, before the first of them.
  const answers = new Map();
  const skipped = async (conditions = []) => {
    for (const condition of conditions) {
      if (!answers.has(condition)) answers.set(condition, await whyNot(driver, condition, signal));
      if (answers.get(condition)) return `skipped, because ${answers.get(condition)}`;
    }
    return undefined;
  };

  const film = filmed ? filmOf() : undefined;
  /** The film has one picture for each step of the flow, so that two runs of a flow can be laid side by side. It changes nothing about the result. */
  const shoot = async () => {
    if (!film || report.filmError) return;
    if (privacy.screenHidden) {
      report.filmError = `The film ends here: the screen is ${SCREEN_HIDDEN}`;
      return;
    }
    try {
      film.add(readPicture(await driver.screenshot(), 'the screenshot'));
    } catch (err) {
      report.filmError = `The film ends early: ${privacy.clean(String(err?.message ?? err))}`;
    }
  };

  const tried = new Map();
  /** After step `i` failed, the step to start again from, if it belongs to a group that has a try left. The innermost goes first. */
  const again = (i) => {
    const { retry = [] } = flow.steps[i];
    const group = retry.findLast((g) => (tried.get(g) ?? 0) < g.times);
    if (!group) return undefined;
    tried.set(group, (tried.get(group) ?? 0) + 1);
    const first = flow.steps.findIndex((s) => s.retry?.includes(group));
    // What stands inside the group starts from new: other tries, and other answers to its conditions.
    for (const s of flow.steps.slice(first, i + 1)) {
      for (const inner of s.retry.slice(s.retry.indexOf(group) + 1)) tried.delete(inner);
      for (const condition of s.when ?? []) if (!group.when.includes(condition)) answers.delete(condition);
    }
    report.planned += i + 1 - first;
    return first;
  };

  const filesSoFar = () => report.steps.flatMap((s) => s.flows ?? []).map(({ file }) => file);
  const aboutRun = () => ({ target: driver.target, ...(deviceName !== driver.target && { device: deviceName }), ...(driver.engine && { engine: driver.engine }) });
  const before = (i) => flow.steps.slice(0, i).map((s) => ({ step: s, shown: shownStep(s, privacy) }));
  /** Put the flow that `suggest` made into the report, and say its name. */
  const addSuggested = (entry, suggested, i) => {
    const earlier = filesSoFar().filter((file) => file.startsWith('suggested')).length;
    const file = earlier ? SUGGESTED_FILE.replace('.', `-${earlier + 1}.`) : SUGGESTED_FILE;
    entry.flows = [{ file, flow: privacy.clean(suggestedFlow(aboutRun(), before(i), suggested)) }];
    const key = entry.ok ? 'output' : 'error';
    entry[key] += `\nAs a test: ${file}`;
  };

  /** Who acted before each step, for when it is tried again. */
  const actors = [];
  for (let i = 0; i < flow.steps.length; i++) {
    const step = flow.steps[i];
    actors[i] = driver;
    const place = report.steps.length;
    const stepStarted = Date.now();
    const entry = { ...shownStep(step, privacy), ...(step.action !== 'person' && driver.person && { person: privacy.clean(driver.person) }), ok: true };
    try {
      if (signal?.aborted) throw new CancelledError('cancelled');
      const skip = await skipped(step.when);
      const { text, png, pictures, flow: suggested } = skip ? { text: skip } : await runStep(driver, step, { signal, updatePictures });
      if (text) entry.output = privacy.clean(text);
      if (png) entry.screenshot = await save(imageName(place, entry), png);
      if (pictures) entry.pictures = await saveAll(place, pictures);
      if (suggested) addSuggested(entry, suggested, i);
    } catch (err) {
      entry.ok = false;
      entry.error = privacy.clean(String(err?.message ?? err));
      if (err?.png) entry.screenshot = await save(imageName(place, entry), err.png);
      if (err?.pictures) entry.pictures = await saveAll(place, err.pictures);
      if (err?.problems) entry.problems = err.problems;
      if (err?.flow) addSuggested(entry, err.flow, i);
      if (err?.flows?.length) {
        const earlier = Math.max(0, ...filesSoFar().map((file) => Number(file.match(/^problem-(\d+)/)?.[1] ?? 0)));
        entry.flows = err.flows.map(({ number, problem, steps: found }) => ({ file: `problem-${earlier + number}.yaml`, flow: repeatFlow(aboutRun(), before(i), problem, found) }));
        entry.error += `\nTo repeat a problem, run its flow: ${some(entry.flows.map(({ file }) => file))}`;
      }
      report.failedStep = place + 1;
    }
    driver = host.front ?? host;
    const crash = await crashOf(driver, privacy);
    if (crash) {
      entry.error = entry.ok ? crash : `${crash}\n\n${entry.error}`;
      entry.ok = false;
      report.failedStep = place + 1;
    }
    const next = entry.ok || crash || signal?.aborted ? undefined : again(i);
    if (next !== undefined) {
      entry.retried = true;
      delete report.failedStep;
    }
    addNotes(entry, driver, privacy);
    entry.ms = Date.now() - stepStarted;
    // The next try replaces this one, also in the film.
    if (next === undefined) await shoot();
    else film?.cut(next);
    report.steps.push(entry);
    await saveProgress();
    onStep(entry, i);
    if (next !== undefined) {
      i = next - 1;
      if (host.front) host.front = driver = actors[next];
    }
    else if (!entry.ok) {
      report.failedFlowStep = i + 1;
      break;
    }
  }
  const captureStarted = Date.now();
  const stepsMs = captureStarted - started;
  if (privacy.screenHidden) {
    report.capture = 'hidden';
    report.captureError = `The final screen is ${SCREEN_HIDDEN}`;
  } else {
    // One of these can fail without the other, and neither changes whether the flow passed.
    const errors = {};
    const capture = (name, work) =>
      work().catch((err) => {
        errors[name] = privacy.clean(String(err?.message ?? err));
      });
    await capture('screenshot', async () => {
      const png = await driver.screenshot({ tapScale });
      report.finalScreenshot = await save('final.png', png);
      report.screen = await measure(driver, png).catch(() => undefined);
    });
    await capture('elements', async () => {
      report.finalElements = formatElements(cleanElements(await driver.elements(), privacy));
    });
    const failed = Object.entries(errors);
    report.capture = ['complete', 'partial', 'failed'][failed.length];
    if (failed.length) {
      report.captureErrors = errors;
      report.captureError = failed.map(([name, message]) => `${name}: ${message}`).join('; ');
    }
  }
  const others = [host, ...(host.others?.() ?? [])].filter((other) => other !== driver);
  if (others.length && report.steps.length && !privacy.screenHidden) {
    const screens = await Promise.all(others.map(async (other) => ({ name: `${other.person} at the end`, png: await other.screenshot().catch(() => undefined) })));
    const last = report.steps.at(-1);
    last.pictures = [...(last.pictures ?? []), ...(await saveAll(report.steps.length, screens.filter(({ png }) => png)))];
  }
  if (film?.length) report.film = await save(FILM, film.png());
  // A request that the last step started is often answered only now.
  addNotes(report.steps.at(-1), driver, privacy);
  for (const other of others) addNotes(report.steps.at(-1), other, privacy, `${other.person}: `);
  // The last step has nothing after it that would notice a crash, and the capture above gave it time to show.
  const last = report.steps.at(-1);
  const crash = last?.ok && (await crashOf(driver, privacy));
  if (crash) {
    Object.assign(last, { ok: false, error: crash });
    report.failedStep = report.steps.length;
    report.failedFlowStep = flow.steps.length;
    onStep(last, report.steps.length - 1);
  }
  report.ok = report.failedStep === undefined;
  report.state = report.ok ? 'passed' : signal?.aborted ? 'cancelled' : 'failed';
  const failedAt = !report.ok && places[report.failedFlowStep - 1];
  if (failedAt) report.failedAt = failedAt;
  report.timings = { ...driver.timings, stepsMs, captureMs: Date.now() - captureStarted };
  report.ms = Date.now() - started;
  await writeReport(outDir, report);
  return report;
}
