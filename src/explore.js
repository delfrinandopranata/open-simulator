import { CancelledError } from './errors.js';
import { sleep } from './exec.js';
import { count, Findings, markAmbiguous, some, tapsAlong } from './findings.js';
import { around, slipsOn } from './slips.js';

export const DEFAULTS = { screens: 20, time: 120_000 };
/** How deep to go into what taps open on one page: a menu, a dialog in it, and a question on top. */
const MAX_DEPTH = 3;
/** Of pages that differ in a number only, such as /product/7, and of many pages in one folder. */
const MAX_ALIKE = 2;
const MAX_SIBLINGS = 6;
/** Of buttons with the same words in the same kind of place, such as "Add to cart" in every row. */
const MAX_SAME_CONTROL = 1;
/** How long a page has to come to rest after a tap, in milliseconds. */
const SETTLE_TIME = 3_000;
const SETTLE_PAUSE = 150;
const MAX_LABEL = 60;

/** What ends the session. It is never tapped, because the rest would only see the page to sign in. */
export const LEAVES = /\b(log|sign)[\s-]?(out|off)\b|^(abmelden|ausloggen|keluar|cerrar sesi[oó]n|(se )?d[eé]connexion|se d[eé]connecter|sair|esci|uitloggen|logga ut|wyloguj( si[eę])?|çıkış( yap)?|выйти|выход|ログアウト|サインアウト|로그아웃|退出(登录)?|登出|تسجيل الخروج)$/iu;
export const LEAVING_ADDRESS = /(^|[/_-])(log|sign)[_-]?(out|off)($|[/_.-])/i;
/** Addresses that sound as if opening them alone changed something. */
export const CHANGING_ADDRESS = /(^|[/_-])(delete|remove|destroy|unsubscribe|cancel|disable|revoke)($|[/_.-])/i;

/** A failed request. Those to another site count as one problem, because they mostly have one reason. */
const REQUEST = /^[A-Z]+ (https?:\/\/\S+)(?= (failed|answered))/;

export const shorten = (text) => (text.length > MAX_LABEL ? `${text.slice(0, MAX_LABEL)}...` : text);

/** The address without what only counts visitors, and without the part to scroll to. Some apps keep their page behind #/. */
export function pageOf(address) {
  const url = new URL(address);
  for (const name of [...url.searchParams.keys()]) if (/^(utm_\w+|gclid|fbclid|ref)$/i.test(name)) url.searchParams.delete(name);
  if (!/^#[!/]/.test(url.hash)) url.hash = '';
  return url.href;
}

/** What pages that only show other things of the same kind have in common: /product/7 and /product/8. */
export function shapeOf(address) {
  const url = new URL(address);
  const path = `${url.pathname}${url.hash.split('?')[0]}`.split('/').map((part) => (/\d/.test(part) ? '#' : part)).join('/');
  return `${path}?${[...new Set(url.searchParams.keys())].sort().join('&')}`;
}
const folderOf = (address) => {
  const parts = `${new URL(address).pathname}${new URL(address).hash.split('?')[0]}`.split('/').filter(Boolean);
  return parts.length > 1 ? parts.slice(0, -1).join('/') : undefined;
};

/** How a person reads an address. What follows ? can be private, so only the names in it stay. */
export function shortAddress(address, home) {
  const url = new URL(address);
  const names = [...new Set(url.searchParams.keys())];
  const path = `${url.pathname}${names.length ? `?${names.map((name) => `${name}=...`).join('&')}` : ''}${url.hash.split('?')[0]}`;
  let shown = path;
  try {
    shown = decodeURI(path);
  } catch {
    // A stray % sign.
  }
  return url.origin === new URL(home).origin ? shown : url.origin + shown;
}

/**
 * Goes through a web app by itself, from the page that is open: it opens every page that a link leads to, taps what
 * can be tapped, and collects what is broken. Every problem says how to get there.
 */
export async function explore(driver, { screens = DEFAULTS.screens, time = DEFAULTS.time, send = false, except = [], known: knownProblems }, { privacy, signal }) {
  const started = Date.now();
  const isOver = () => Date.now() - started >= time;
  const check = () => {
    if (signal?.aborted) throw new CancelledError('cancelled');
  };
  const cover = (text) => (privacy.screenHidden ? 'hidden text' : shorten(text));

  const findings = new Findings({ privacy, except, known: knownProblems });
  const held = new Map();
  const silent = [];
  const pictures = [];
  const visited = new Map(); // page address => its place in the list
  const seenShapes = new Map();
  const seenControls = new Map();
  const covered = new Set();
  const reachable = new Set();
  const missed = new Set(); // that could not be tapped when their turn came
  const pages = []; // still to open: {address, from, label}
  const taps = []; // still to tap: {address, path, control}
  const later = []; // the same, for controls that were tapped elsewhere already
  const known = new Set();
  let left = 0; // pages like others
  const outside = new Set(); // links to other sites or apps
  let tapped = 0;
  let filled = 0; // forms
  let sessions = 0; // buttons to sign out

  const home = await driver.settle({ time: SETTLE_TIME, pause: SETTLE_PAUSE });
  if (!/^https?:|^file:/.test(home.address)) throw new Error('explore needs an open page. Put an open step before it');
  const origin = (address) => new URL(address).origin;
  const short = (address) => shortAddress(address, home.address);
  const nameOf = (control) => (control.label ? `"${cover(control.label)}"` : control.id ? `${control.kind} #${control.id}` : `a ${control.kind} without a name`);
  const doing = (control) => {
    if (control.kind !== 'form') return `tap ${nameOf(control)}`;
    const names = control.names.filter(Boolean).map((name) => `"${cover(name)}"`);
    return `fill in ${names.length ? some(names, 4) : 'the fields'}`;
  };
  const way = ({ address, path = [] }) => [short(address), ...path.map(doing)].join(' > ');

  /**
   * The steps that show a problem again. What follows ? in an address can be private, so such a page is reached the way
   * that led to it, `via`, or not at all.
   */
  const repeat = ({ address, path = [], via, isOpened }, check) => {
    const taps = tapsAlong(path);
    if (isOpened) {
      const start = via && repeat(via);
      return taps && start ? [...start, ...taps, ...(check ? [check] : [])] : null;
    }
    const isPrivate = new URL(address).search && pageOf(address) !== pageOf(home.address);
    const start = isPrivate ? via && repeat(via) : [{ open: address }];
    return taps && start ? [...start, ...taps, ...(check ? [check] : [])] : null;
  };

  /** `check` is the step that sees the problem, in the place `where`. */
  const report = (text, where, check, steps = repeat(where, check)) =>
    findings.add(text, way(where), { steps, isVague: privacy.screenHidden, keyOf: (line) => line.replace(REQUEST, (all, address) => (origin(address) === origin(home.address) ? all : origin(address))) });

  const addPage = (address, from) => {
    const page = pageOf(address);
    if (known.has(page)) return;
    known.add(page);
    const path = new URL(page).pathname;
    if (LEAVING_ADDRESS.test(path)) return void sessions++;
    if (!send && CHANGING_ADDRESS.test(path)) return void held.set(`opening ${short(page)}`, 1);
    const shape = shapeOf(page);
    const folder = folderOf(page);
    const most = /#|\?./.test(shape.replace(/#[!/]/, '')) ? MAX_ALIKE : MAX_SIBLINGS;
    const names = [shape, folder && `in ${folder}`].filter(Boolean);
    if (names.some((name) => (seenShapes.get(name) ?? 0) >= (name === shape ? most : MAX_SIBLINGS))) return void left++;
    for (const name of names) seenShapes.set(name, (seenShapes.get(name) ?? 0) + 1);
    pages.push({ address: page, from });
  };

  /** Look at what shows now: remember its links and buttons, and check it. `before` holds the keys that were there without the last tap. */
  const study = async (state, where, before = new Set(), errors = driver.takeErrors(), { goesOn = true } = {}) => {
    for (const control of state.controls) control.says = control.label;
    markAmbiguous(state.controls);
    for (const text of errors) report(privacy.screenHidden ? 'the page had an error' : text, where, 'assertNoErrors');
    if (state.isEmpty) findings.add('nothing shows on the page', way(where), { isVague: true });
    for (const each of await driver.misfits()) {
      const what = `${each.name ?? 'the page'}${each.text ? ` "${cover(each.text)}"` : ''}`;
      if (each.kind === 'small') report('the page is made for a desktop and shows small on this phone', where, 'assertFits');
      else if (each.kind === 'wide') report(`the page scrolls sideways, because ${what} is ${Math.round(each.width)} wide`, where, 'assertFits');
      else report(`${what} is cut off on the ${each.side}, ${Math.ceil(each.by)} of ${Math.round(each.width)}`, where, 'assertFits');
    }
    for (const line of await driver.unnamed()) report(`no name for screen readers: ${line}`, where, 'assertLabels');
    for (const { text, part, why } of await slipsOn(driver)) report(privacy.screenHidden ? why : `"${around(text, part)}" shows: ${why}`, where, 'assertCleanText');
    if (!goesOn) return;
    const isDeep = (where.path?.length ?? 0) >= MAX_DEPTH;
    const form = where.path?.at(-1)?.kind === 'form' && where.path.at(-1).key;
    for (const each of state.forms) {
      const name = `${shapeOf(where.address)}|${each.key}|${each.names}`;
      if (before.has(each.key) || each.isCovered || isDeep || seenControls.has(name)) continue;
      seenControls.set(name, 1);
      taps.push({ address: where.address, path: where.path ?? [], via: where.via, isOpened: where.isOpened, control: each });
    }
    for (const control of state.controls) {
      // What belongs to a form that was just filled in now does something else.
      const isReady = form && control.form === form;
      if (before.has(control.key) && !isReady) continue;
      if (control.isCovered && !control.href) {
        covered.add(control.key); // its turn comes once a tap has closed what lies over it
        continue;
      }
      reachable.add(control.key);
      if (LEAVES.test(control.label)) sessions++;
      else if (control.isOutside) outside.add(control.href ?? control.key);
      else if (control.isPart || control.isFile) continue;
      else if (control.href) addPage(control.href, { ...where, control });
      else if (!control.isChosen && !isDeep) {
        const name = `${origin(where.address)}|${shapeOf(where.address)}|${where.path?.length ?? 0}|${control.key.replace(/\|\d+$/, '')}`;
        const same = seenControls.get(name) ?? 0;
        if (same >= MAX_SAME_CONTROL) continue;
        seenControls.set(name, same + 1);
        const everywhere = control.key.replace(/\|\d+$/, '');
        const isNew = !seenControls.has(everywhere);
        seenControls.set(everywhere, 1);
        (isNew || isReady ? taps : later).push({ address: where.address, path: where.path ?? [], via: where.via, isOpened: where.isOpened, control });
      }
    }
  };

  const picture = async (address) => {
    if (!privacy.screenHidden) pictures.push({ name: short(address), png: await driver.screenshot() });
  };

  const settle = () => driver.settle({ time: SETTLE_TIME, pause: SETTLE_PAUSE });
  /** What shows now, if nothing was tapped since. A tap that changed nothing needs no new start. */
  let here;
  const goTo = async (address) => {
    here = undefined;
    await driver.closeTabs();
    await driver.open(address);
    return settle();
  };

  const visit = async ({ address, from }) => {
    const where = { address };
    let state;
    try {
      state = await goTo(address);
    } catch (err) {
      check();
      visited.set(address, visited.size);
      report(`the page ${short(address)} did not open: ${err.message.split('\n')[0]}`, from ?? { address }, undefined, repeat({ address }));
      return;
    }
    visited.set(address, visited.size);
    // A page that is not there says little. The one with the link to it has to change.
    const broken = from && driver.takeErrors().filter((text) => {
      if (/^the server answered/.test(text)) report(`a link leads to ${short(address)}, and ${text}`, from, undefined, repeat({ address: from.address, path: [...(from.path ?? []), from.control] }, 'assertNoErrors'));
      return !/^the server answered/.test(text);
    });
    // An address can lead on to another one, such as the page to sign in.
    const end = pageOf(state.address);
    if (end !== address) {
      if (origin(end) !== origin(home.address)) return void outside.add(end);
      if (known.has(end) && visited.has(end)) return;
      known.add(end);
      visited.set(end, visited.size);
      visited.delete(address);
      where.address = end;
    }
    await study(state, where, undefined, broken);
    await picture(where.address);
    here = { address: where.address, path: '', look: state.look, state };
  };

  const pathKey = (path) => path.map((control) => control.key).join('\n');

  const tapOne = async (key) => {
    const at = await driver.bring(key);
    if (at.x === undefined) return undefined;
    await driver.tap(at.x, at.y);
    return at;
  };

  /** Tap a control, or fill in a form. */
  const act = async (control) => {
    if (control.kind !== 'form') return tapOne(control.key);
    const done = await driver.fillIn(control.key);
    if (!done.filled?.length) return undefined;
    control.filled = done.filled;
    return done;
  };

  /** Open the page of `where` and tap along its path. A window that the page opened itself may talk to that page, so it is opened the same way. */
  const reach = async ({ address, path = [], via, isOpened }) => {
    let state = isOpened ? await reach(via) : await goTo(address);
    for (const each of path) {
      // A question about cookies comes only once. Then it is not in the way any more.
      if (await act(each)) state = await settle();
    }
    return state;
  };

  const press = async ({ address, path, via, isOpened, control }) => {
    let before;
    if (here?.address === address && here.path === pathKey(path)) before = here.state;
    else {
      before = await reach({ address, path, via, isOpened });
      driver.takeErrors(); // known from the first time
    }
    here = undefined;
    const tabsBefore = driver.tabs();
    const where = { address, path: [...path, control], via, isOpened };
    const sentBefore = driver.sent().length;
    const heldBefore = driver.heldBack().length;
    const at = await act(control);
    if (!at) return void (control.kind !== 'form' && missed.add(control.key));
    missed.delete(control.key);
    if (control.kind === 'form') filled++;
    else tapped++;
    const after = await settle();
    const nowHeld = driver.heldBack().slice(heldBefore);
    // An app that hears nothing back from its server may well complain.
    if (nowHeld.length) {
      control.sends = true; // a flow would not hold it back
      driver.takeErrors();
    }
    const notes = driver.takeNotes();
    if (after.look === before.look && driver.tabs() === tabsBefore) {
      for (const text of driver.takeErrors()) report(privacy.screenHidden ? 'the page had an error' : text, where, 'assertNoErrors');
      const didNothing = after.scroll === at.scroll && after.drawn === before.drawn && !after.controls.find((each) => each.key === control.key)?.isRefused && !nowHeld.length && !notes.length && driver.sent().length === sentBefore && !/checkbox|radio|switch|option/.test(control.kind);
      if (didNothing) silent.push(way(where));
      here = { address, path: pathKey(path), look: before.look, state: { ...before, drawn: after.drawn } };
      return;
    }
    const end = pageOf(after.address);
    if (origin(end) === origin(home.address) && (await driver.keepLanguage(language))) {
      // The same page in other words. The buttons still to come have those of the first language, so that one is back from here on.
      return void (await study(after, where, undefined, undefined, { goesOn: false }));
    }
    if (origin(end) !== origin(home.address)) {
      driver.takeErrors(); // of another site
      return void outside.add(end);
    }
    if (end !== pageOf(address)) {
      if (known.has(end)) {
        for (const text of driver.takeErrors()) report(privacy.screenHidden ? 'the page had an error' : text, where, 'assertNoErrors');
        return;
      }
      if (visited.size < screens) {
        known.add(end);
        visited.set(end, visited.size);
        await study(after, { address: end, via: where, isOpened: after.isOpened });
        await picture(end);
        return;
      }
      return void addPage(end, where);
    }
    await study(after, where, new Set([...before.controls, ...before.forms].filter((each) => !each.isCovered).map((each) => each.key)));
  };

  const language = await driver.languageKept();
  // What the page already showed belongs to the first screen.
  await driver.holdBack(!send);
  let isCut = false;
  try {
    const first = pageOf(home.address);
    known.add(first);
    visited.set(first, 0);
    await study(home, { address: first });
    await picture(first);
    here = { address: first, path: '', look: home.look, state: home };
    while (pages.length || taps.length || later.length) {
      check();
      if (isOver()) {
        isCut = true;
        break;
      }
      const canOpen = pages.length && visited.size < screens;
      if (!canOpen && !taps.length && !later.length) break;
      if (canOpen) await visit(pages.shift());
      else {
        const next = taps.shift() ?? later.shift();
        try {
          await press(next);
        } catch (err) {
          check();
          here = undefined;
          report(`the page broke off: ${err.message.split('\n')[0]}`, { address: next.address, path: [...next.path, next.control], via: next.via, isOpened: next.isOpened }, 'assertNoErrors');
        }
      }
    }
  } finally {
    for (const line of driver.heldBack()) held.set(line, (held.get(line) ?? 0) + 1);
    await driver.holdBack(false).catch(() => {});
  }
  await driver.closeTabs();
  // The next step finds the page where this one started.
  await driver.open(home.address).catch(() => {});
  await settle().catch(() => {});
  driver.takeErrors();
  driver.takeNotes();

  const open = pages.length;
  const waiting = taps.length + later.length;
  const hidden = new Set([...[...covered].filter((key) => !reachable.has(key)), ...missed]).size;
  return findings.finish(
    [
      `Explored ${count(visited.size, 'page')} with ${count(tapped, 'tap')}${filled ? `, filled in ${count(filled, 'form')}` : ''} in ${Math.round((Date.now() - started) / 1000)}s: ${some([...visited.keys()].map(short), 20)}`,
      held.size && `Held back, so that nothing changes on the server: ${some([...held.keys()])}. With send: true it goes out`,
      silent.length && `Nothing seemed to happen: ${some(silent)}`,
      (open || waiting) && `Not reached: ${[open && count(open, 'more page'), waiting && count(waiting, 'more button')].filter(Boolean).join(' and ')}. Raise ${[isCut && 'time', open && !isCut && 'screens'].filter(Boolean).join(' and ') || 'time'} to go on`,
      hidden && `Not tapped, because something lay over it or it was gone: ${count(hidden, 'button')}`,
      left && `Left out: ${count(left, 'page')} like others`,
      sessions && 'Left alone: what signs out',
      outside.size && `Not followed: ${count(outside.size, 'link')} to other sites or apps`,
    ],
    pictures,
    { isWhole: !open && !waiting },
  );
}

/** Look again and again, until two looks in a row are the same and nothing is on its way any more. */
export async function untilStill(look, { time, pause, isBusy = () => false }) {
  const until = Date.now() + time;
  let last = await look();
  for (;;) {
    await sleep(pause);
    const now = await look();
    if ((now.look === last.look && !now.isBlocked && !now.isMoving && !isBusy()) || Date.now() > until) return now;
    last = now;
  }
}
