import { answerTo } from './answers.js';
import { CancelledError } from './errors.js';
import { DEFAULTS, LEAVES, shorten, untilStill } from './explore.js';
import { count, Findings, markAmbiguous, some, tapsAlong } from './findings.js';
import { around, slipsIn } from './slips.js';

/** What a screen says, for `slipsIn`. Nothing tells which words are the name of a picture, and Apple's are called "plus.message", like the key of a text. */
const wordsOf = ({ texts, controls }) => [...texts, ...controls.map(({ label, isField }) => ({ text: label, isField }))].map((one) => ({ ...one, role: 'Image' }));

/** How many taps to go into an app. */
const MAX_DEPTH = 6;
/** Of rows in one list, and of those that differ in a number only, such as "Room 7". */
const MAX_ROWS = 10;
const MAX_ALIKE = 2;
/** So many controls of one size below each other are a list, whose rows may change. */
const IS_LIST = 4;
/** How much of what shows has to be known, for a screen to be one that was seen before. */
const SAME_SCREEN = 0.6;
/** How often to scroll on, to see all of a screen. */
const MAX_SCROLLS = 5;
/** How far to go back, before starting the app again is quicker. */
const MAX_BACK = 2;
/** How often to go back, to get out of another app. */
const MAX_OUT = 3;
/** How long a screen has to come to rest, and an app to show its first one, in milliseconds. */
const SETTLE_TIME = 5_000;
const SETTLE_PAUSE = 300;
const START_TIME = 15_000;
/** Android's own box about an app that crashed or hangs. */
const APP_ERROR = /^android:id\/aerr_/;

/** What sounds as if it sent, bought or deleted something. An app cannot be kept from that as a web page can, so these stay untapped. */
const CHANGES =
  /^(delete|remove|erase|reset|clear (all|data|history)|pay|buy|purchase|place order|order now|checkout|send|submit|post|publish|confirm|unsubscribe|deactivate|cancel (order|booking|subscription)|transfer|withdraw|donate|call|hapus|kirim|bayar|beli|pesan sekarang|löschen|senden|kaufen|bezahlen|eliminar|borrar|enviar|pagar|comprar|supprimer|envoyer|payer|acheter|excluir|apagar)(?![\p{L}\p{N}])/iu;

/** What only looks something up or goes on, so that it is safe to tap with made-up answers in the fields. */
const HARMLESS = /^(search|find|look up|next|continue|go|filter|calculate|convert|translate|show|suche[n]?|weiter|buscar|continuar|siguiente|rechercher|suivant|continuer|cari|lanjut(kan)?|berikutnya|pesquisar|seguinte)(?![\p{L}\p{N}])/iu;
/** Of the fields on one screen, and of the buttons to tap once they are filled in. */
const MAX_FIELDS = 6;
const MAX_FORM_BUTTONS = 2;

const alike = (text) => text.replace(/\d+/g, '#');
const keyOf = ({ kind, id, label }) => [kind, id, label].join('|');
/** What stays the same when the numbers and the texts of a screen change. */
const marksOf = ({ controls, texts }) => [
  ...controls.map((control) => `control ${alike(keyOf(control))}`),
  ...texts.map(({ id, text }) => `text ${id || alike(text)}`),
];
const rowOf = ({ kind, id, x, width }) => [kind, id, x, width].join('|');
const placeOf = (control) => [keyOf(control), control.x, control.y, control.width].join('|');
const pathKey = (path) => path.map(keyOf).join('\n');

/** The reason of a crash, without the many lines on where it came up. */
function reasonOf(text) {
  const [first = '', ...others] = text.split('\n');
  const cause = others.findLast((line) => line.startsWith('Caused by:'));
  return [first, cause].filter(Boolean).join(' ');
}

/**
 * Goes through an app by itself, from its first screen: it taps what can be tapped, scrolls to see the rest, goes back,
 * and starts the app again after a crash. Every problem says how to get there.
 */
export async function exploreApp(driver, { screens = DEFAULTS.screens, time = DEFAULTS.time, send = false, except = [], known: knownProblems }, { privacy, signal }) {
  const app = driver.opened;
  if (!app) throw new Error('explore needs an app. Put a launch step before it');
  const started = Date.now();
  const isOver = () => Date.now() - started >= time;
  const check = () => {
    if (signal?.aborted) throw new CancelledError('cancelled');
  };
  const cover = (text) => (privacy.screenHidden ? 'hidden text' : shorten(text));
  const nameOf = ({ label, kind, id }) => (label ? `"${cover(label)}"` : `${kind}${id ? ` "${id}"` : ' without a name'}`);
  const doing = (control) => (control.fields ? `fill in ${some(control.fields.map(nameOf), 4)}` : `tap ${nameOf(control)}`);
  const way = (path) => ['the first screen', ...path.map(doing)].join(' > ');

  const findings = new Findings({ privacy, except, known: knownProblems });
  /** The steps that show a problem again: from the first screen along `path`, and then `check`. */
  const repeat = (path, ...check) => {
    const taps = tapsAlong(path);
    return taps && { steps: [{ launch: { app, restart: true } }, ...taps, ...check] };
  };
  const pictures = [];
  const known = []; // screens: {path, name, marks, rows}
  const queue = []; // still to tap: {screen, control, isRepeated}
  const seen = new Set();
  const seenPlaces = new Set();
  const held = new Set();
  const silent = [];
  const outside = new Set();
  const lost = [];
  let tapped = 0;
  let filled = 0; // forms
  let missed = 0;
  let sessions = 0;
  let left = 0; // rows like others
  let unseen = 0; // screens over the limit
  /** Where the app is now: {screen, state}. */
  let here;

  /** A crash since the last look, or Android's box about one, goes into the list. Returns whether there was one. */
  const takeTrouble = async (state, path) => {
    const crash = await driver.takeCrash();
    if (crash) findings.add(privacy.screenHidden ? 'the app crashed' : `${crash.app} crashed: ${reasonOf(crash.text)}`, way(path), { ...repeat(path, { wait: 2_000 }), isVague: privacy.screenHidden });
    else if (state?.stopped) findings.add(state.stopped, way(path), { ...repeat(path, { wait: 2_000 }), isVague: privacy.screenHidden });
    return Boolean(crash || state?.stopped);
  };

  const settle = async () => {
    check();
    const rest = async () => {
      const { look: exact, calm: look, ...screen } = await driver.readScreen();
      return { ...screen, look, exact };
    };
    const still = () => untilStill(rest, { time: SETTLE_TIME, pause: driver.restTime ?? SETTLE_PAUSE });
    const state = await still();
    const close = state.controls.find(({ id }) => id === 'android:id/aerr_close');
    if (!close && !state.controls.some(({ id }) => APP_ERROR.test(id))) return state;
    if (close) await driver.tap(close.aim.x, close.aim.y);
    return { ...(await still()), stopped: state.texts[0]?.text ?? 'the app stopped' };
  };

  const start = async () => {
    here = undefined;
    await driver.launch(app, { restart: true });
    let state = await settle();
    // Behind a picture with the name of the app, the first screen is still loading.
    for (const until = Date.now() + START_TIME; state.isOwn && !state.controls.length && Date.now() < until; ) state = await settle();
    return state;
  };

  const newIn = (screen, { controls }) =>
    controls.filter((control) => !screen.marks.has(`control ${alike(keyOf(control))}`) && (screen.rows.get(rowOf(control))?.size ?? 0) < IS_LIST);
  const shareOf = (screen, state) => {
    const marks = marksOf(state);
    return marks.length ? marks.filter((mark) => screen.marks.has(mark)).length / marks.length : 0;
  };
  /** The screen that this is, if it was seen before. */
  const find = (state) =>
    known
      .filter((screen) => shareOf(screen, state) >= SAME_SCREEN && !newIn(screen, state).length)
      .sort((a, b) => shareOf(b, state) - shareOf(a, state))[0];

  const addAll = (screen, state, fresh) => {
    for (const mark of marksOf(state)) screen.marks.add(mark);
    for (const control of state.controls) {
      const row = rowOf(control);
      const rows = screen.rows.get(row) ?? screen.rows.set(row, new Set()).get(row);
      const key = keyOf(control);
      if (rows.has(key)) continue;
      rows.add(key);
      if (!fresh.includes(control) || control.isField || control.isDisabled || screen.path.length >= MAX_DEPTH) continue;
      if (LEAVES.test(control.label)) sessions++;
      else if (!send && CHANGES.test(control.label.trim())) held.add(nameOf(control));
      else {
        const kin = `${control.kind}|${control.id}|${alike(control.label)}`;
        const same = screen.kin.get(kin) ?? 0;
        const inRow = screen.taken.get(row) ?? 0;
        if (same >= MAX_ALIKE || inRow >= MAX_ROWS) {
          left++;
          continue;
        }
        screen.kin.set(kin, same + 1);
        screen.taken.set(row, inRow + 1);
        // The tabs at the bottom stand on every screen. What is new goes first.
        queue.push({ screen, control, isRepeated: seenPlaces.has(placeOf(control)) || (!control.label && seen.has(key)) });
        seen.add(key);
        seenPlaces.add(placeOf(control));
      }
    }
  };

  /** What is typed can change what the buttons below the fields do. So they get a second turn. */
  const addForm = (screen, state, fresh) => {
    const fields = fresh.filter((control) => control.isField && !control.isDisabled && !control.coveredBy).slice(0, MAX_FIELDS);
    if (!fields.length || screen.path.length + 1 >= MAX_DEPTH) return;
    const form = { kind: 'form', id: '', label: fields.map(({ label }) => label).join(', '), fields };
    if (seen.has(keyOf(form))) return;
    seen.add(keyOf(form));
    const { y } = fields.at(-1);
    const isMeant = ({ label }) => !LEAVES.test(label) && (send || HARMLESS.test(label.trim()));
    const buttons = fresh.filter((each) => !each.isField && !each.isSwitch && !each.isDisabled && each.label && isMeant(each));
    buttons.sort((a, b) => Math.abs(a.y - y) - Math.abs(b.y - y));
    for (const control of buttons.slice(0, MAX_FORM_BUTTONS)) queue.push({ screen, control, form });
  };

  /** Look at a new screen, all the way down. `from` is the one that it opened over. */
  const study = async (first, path, from) => {
    const screen = { path, marks: new Set(), rows: new Map(), kin: new Map(), taken: new Map() };
    // What a menu or a sheet lies over does not name it.
    const title = first.texts.find(({ id, text }) => /\p{L}/u.test(text) && !from?.marks.has(`text ${id || alike(text)}`))?.text;
    screen.name = path.length ? (title ? `"${cover(title)}"` : `screen ${known.length + 1}`) : 'the first screen';
    known.push(screen);
    const isOverlay = from && shareOf(from, first) >= SAME_SCREEN; // a menu, or a button that changed its words
    if (!privacy.screenHidden) pictures.push({ name: way(path), png: await driver.screenshot() });
    if (!first.controls.length && !first.texts.length) findings.add('nothing that a screen reader could read shows on the screen', way(path), { isVague: true });
    let state = first;
    for (let i = 0; ; i++) {
      markAmbiguous(state.controls);
      // iOS also lists what lies below the screen.
      for (const control of state.controls) control.isBelow = i > 0 || Boolean(driver.approach);
      addAll(screen, state, isOverlay ? newIn(from, state) : state.controls);
      if (!i) addForm(screen, state, isOverlay ? newIn(from, state) : state.controls);
      for (const line of await driver.unnamed()) findings.add(`no name for screen readers: ${line}`, way(path), repeat(path, ...Array(i).fill({ swipe: 'up' }), 'assertLabels'));
      for (const { text, part, why } of slipsIn(wordsOf(state))) findings.add(privacy.screenHidden ? why : `"${around(text, part)}" shows: ${why}`, way(path), repeat(path, ...Array(i).fill({ swipe: 'up' }), 'assertCleanText'));
      if (!state.scrolls || i >= MAX_SCROLLS || isOverlay) break;
      await driver.swipe('up', undefined, { slow: true });
      const next = await settle();
      if (!next.isOwn || next.look === state.look) break;
      state = next;
    }
    here = { screen, state };
  };

  /** Bring a control into view and tap it. Returns what showed right before, or undefined if it is not there. */
  const tapOne = async (control, first) => {
    const key = keyOf(control);
    let state = first;
    const isThere = () => state.controls.find((each) => keyOf(each) === key && !each.isDisabled);
    // First to the top of the screen, and from there down.
    for (const direction of ['down', 'up']) {
      for (let i = 0; !isThere() && state.scrolls && i < MAX_SCROLLS; i++) {
        await driver.swipe(direction, undefined, { slow: true });
        const next = await settle();
        if (next.look === state.look) break;
        state = next;
      }
    }
    let at = isThere();
    // iOS also lists what lies below the screen.
    for (let i = 0; at && i < MAX_SCROLLS && (at.aim.y < 0 || (await driver.approach?.(at.aim.x, at.aim.y))); i++) {
      if (at.aim.y < 0) await driver.swipe('down', undefined, { slow: true });
      state = await settle();
      at = isThere();
    }
    if (at && (await driver.coverOf(at))) {
      await driver.back(); // closes the keyboard
      state = await settle();
      at = isThere();
    }
    if (at?.coveredBy && (await driver.uncover(at))) {
      state = await settle();
      at = isThere();
    }
    if (!at || at.coveredBy) return undefined;
    await driver.tap(at.aim.x, at.aim.y);
    return state;
  };

  /** Get to a screen: it is there already, a few steps back, or on the way from the first one. */
  const goTo = async (screen) => {
    if (here?.screen === screen) return here.state;
    const goal = screen.path.map(keyOf);
    if (here) {
      const path = here.screen.path.map(keyOf);
      let common = 0;
      while (common < path.length && path[common] === goal[common]) common++;
      const steps = path.length - common;
      if (steps <= MAX_BACK && (!steps || here.state.canGoBack)) {
        const base = pathKey(screen.path.slice(0, common));
        let state = here.state;
        for (let i = 0; i < steps && state.isOwn && state.canGoBack; i++) {
          await driver.back();
          state = await settle();
        }
        const at = state.isOwn && find(state);
        if (at && pathKey(at.path) === base) return follow(screen.path.slice(common), state);
      }
    }
    return follow(screen.path, await start());
  };

  const follow = async (path, first) => {
    let state = first;
    // A question that comes only once is not in the way any more, so what is missing is passed over.
    for (const control of path) {
      if (control.fields) state = await fillIn(control, state);
      else if (await tapOne(control, state)) state = await settle();
    }
    return state;
  };

  /** Write a made-up answer into each field that is there. */
  const fillIn = async (form, first) => {
    let state = first;
    form.filled = [];
    for (const field of form.fields) {
      // An app can keep what was typed the last time. Then the field has other words, in the same place.
      const isSame = (each) => each.isField && rowOf(each) === rowOf(field) && each.y === field.y;
      const at = state.controls.some((each) => keyOf(each) === keyOf(field)) ? field : (state.controls.find(isSame) ?? field);
      if (!state.isOwn || !(await tapOne(at, state))) continue;
      const value = answerTo(`${field.label} ${field.id}`);
      await driver.clear();
      await driver.type(value);
      form.filled.push({ kind: 'type', name: field.says, value, isAmbiguous: field.isAmbiguous });
      state = await settle();
    }
    if (form.filled.length) filled++;
    return state;
  };

  const press = async ({ screen, control, form }) => {
    const path = [...screen.path, ...(form ? [form] : []), control];
    let there = await goTo(screen);
    here = undefined;
    if (await takeTrouble(there, screen.path)) return;
    if (form) {
      there = await fillIn(form, there);
      if (await takeTrouble(there, [...screen.path, form])) return;
      if (!form.filled.length) return;
    }
    const before = there.isOwn && (await tapOne(control, there));
    if (!before) return void missed++;
    tapped++;
    let after = await settle();
    let isBroken = await takeTrouble(after, path);
    // A busy Mac shows late what a tap did.
    for (const until = Date.now() + (driver.reactTime ?? 0); !isBroken && after.exact === before.exact && Date.now() < until; ) {
      after = await settle();
      isBroken = await takeTrouble(after, path);
    }
    if (isBroken) return;
    if (!after.isOwn) {
      if (!after.app || after.app === driver.homeApp) return;
      outside.add(after.app);
      let state = after;
      for (let i = 0; i < MAX_OUT && !state.isOwn && state.canGoBack && state.app !== driver.homeApp; i++) {
        await driver.back();
        state = await settle();
      }
      const at = state.isOwn && find(state);
      if (at) here = { screen: at, state };
      return;
    }
    if (after.exact === before.exact) {
      if (!control.isSwitch) silent.push(way(path));
      here = { screen, state: after };
      return;
    }
    const at = find(after);
    if (at) here = { screen: at, state: after };
    else if (known.length < screens) await study(after, path, screen);
    else unseen++;
  };

  /** The nearest to the first screen, and of those one that needs no way. */
  const next = () => {
    const rank = ({ screen, isRepeated }) => (isRepeated ? 100 : 0) + screen.path.length * 2 + (screen === here?.screen ? 0 : 1);
    let best = 0;
    for (let i = 1; i < queue.length; i++) if (rank(queue[i]) < rank(queue[best])) best = i;
    return queue.splice(best, 1)[0];
  };

  const first = await start();
  if (!(await takeTrouble(first, []))) {
    if (!first.isOwn) throw new Error(`${app} did not stay in front; ${first.app ?? 'no app'} is there instead`);
    await study(first, []);
  }
  let failures = 0;
  while (queue.length && !isOver() && failures < 3) {
    check();
    const item = next();
    try {
      await press(item);
      failures = 0;
    } catch (err) {
      check();
      here = undefined;
      failures++;
      const path = [...item.screen.path, ...(item.form ? [item.form] : []), item.control];
      if (await takeTrouble(undefined, path)) continue;
      // Once can be the device. Three in a row, and nothing more is looked at, which must not pass for a good app.
      const reason = err.message.split('\n')[0];
      lost.push(`${way(path)} (${reason})`);
      if (failures === 3) findings.add(`could not go on after 3 tries: ${reason}`, way(path));
    }
  }
  // The next step finds the app as it starts.
  await start().catch(() => {});

  return findings.finish(
    [
      `Explored ${count(known.length, 'screen')} with ${count(tapped, 'tap')}${filled ? `, filled in ${count(filled, 'form')}` : ''} in ${Math.round((Date.now() - started) / 1000)}s: ${some(known.map(({ name }) => name), 20)}`,
      held.size && `Not tapped, because it could change something: ${some([...held])}. With send: true it is`,
      silent.length && `Nothing seemed to happen: ${some(silent)}`,
      queue.length && `Not reached: ${count(queue.length, 'more button')}. Raise time to go on`,
      unseen && `Not looked at: ${count(unseen, 'more screen')}. Raise screens to go on`,
      lost.length && `Could not see what happened: ${some(lost)}`,
      missed && `Not tapped, because something lay over it or it was gone: ${count(missed, 'button')}`,
      left && `Left out: ${count(left, 'button')} like others`,
      sessions && 'Left alone: what signs out',
      outside.size && `Not followed into other apps: ${some([...outside])}`,
    ],
    pictures,
    { isWhole: !queue.length && !unseen && !lost.length },
  );
}
