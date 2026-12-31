/**
 * What an iPhone app shows but another process draws: web pages, Safari, the share sheet, the photo picker and the
 * question for Face ID. The tree of the app holds only an empty group there, so the screen is asked point by point.
 */
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

const READY_TIMEOUT = 60_000;
const ANSWER_TIMEOUT = 30_000;

/** A running `axe serve`. It answers in a few hundredths of a second, while each start of axe takes about a second. */
export class AxeServer {
  #child;
  #waiting = [];
  #ready;

  constructor(udid) {
    this.#child = spawn('axe', ['serve', '--udid', udid], { stdio: ['pipe', 'pipe', 'ignore'] });
    this.#child.on('error', () => this.close());
    this.#child.on('close', () => this.close());
    this.#child.stdin.on('error', () => {});
    createInterface({ input: this.#child.stdout }).on('line', (line) => this.#waiting.shift()?.resolve(line));
    // A flow that ended must not wait for it.
    for (const part of [this.#child, this.#child.stdin, this.#child.stdout]) part.unref();
    // It says that it is ready before it takes anything.
    this.#ready = this.#next(READY_TIMEOUT);
    this.#ready.catch(() => {});
  }

  /** What is at a point, or undefined when nothing is. */
  async at({ x, y }) {
    const { data, didError } = await this.#ask(`describe-ui --point ${x},${y}`);
    return didError ? undefined : [data.result].flat()[0];
  }

  /** The tree of the app in front. */
  async tree() {
    const { data, didError, error } = await this.#ask('describe-ui');
    if (didError || !data?.result) throw new Error(error?.message ?? 'axe serve read no screen');
    return data.result;
  }

  async #ask(command) {
    await this.#ready;
    const answer = this.#next(ANSWER_TIMEOUT);
    this.#child.stdin.write(`${command}\n`);
    return JSON.parse(await answer);
  }

  #next(timeout) {
    return new Promise((resolve, reject) => {
      if (this.closed) return reject(new Error('axe serve ended'));
      // An answer that comes too late would be taken for the next one.
      const timer = setTimeout(() => this.close(), timeout);
      const done = (settle) => (value) => (clearTimeout(timer), settle(value));
      this.#waiting.push({ resolve: done(resolve), reject: done(reject) });
    });
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.#child.kill();
    for (const { reject } of this.#waiting.splice(0)) reject(new Error('axe serve ended'));
  }
}

// Smaller groups are parts of a button or a scroll bar.
const SMALLEST = { width: 60, height: 40 };
/** The clock and the battery belong to iOS, and change while nothing happens in the app. */
const STATUS_BAR = 54;
/** A list puts empty backgrounds into each row, and a row with a name that takes a tap is the app's own up to this height. */
const TALLEST_ROW = 120;
// A question takes about 0.07 seconds on a free cloud Mac, so the first pass is coarse: nothing to tap is lower than this.
const ROW = 44;
const COLUMNS = [0.1, 0.3, 0.5, 0.7, 0.9];
/** Around a row where something is, for single lines of text and small buttons side by side. */
const LINE = 15;
const COLUMN = 36;
/** How far beside a line of text or a button the next one is looked for. */
const BESIDE = 16;
const MOST_POINTS = 300;
/** For how long a screen that was all the app's own is not asked again while its empty groups stay the same. */
const TRUST_TIME = 5_000;

const NOWHERE = { x: 0, y: 0 };
/** They hold other things, or lie over them without hiding them. */
const SHELLS = /^(Application|Group|ScrollArea|Slider)$/;
const area = (f) => f.width * f.height;
export const holds = (f, { x, y }) => x >= f.x && x <= f.x + f.width && y >= f.y && y <= f.y + f.height;
const moved = (f, by) => ({ ...f, x: f.x + by.x, y: f.y + by.y });
const distance = (f, { x, y }) => Math.hypot(Math.max(f.x - x, 0, x - f.x - f.width), Math.max(f.y - y, 0, y - f.y - f.height));
const all = (node) => [node, ...(node.children ?? []).flatMap(all)];
const nameOf = ({ type, AXLabel, AXValue, frame }) => JSON.stringify([type, AXLabel, AXValue, frame]);

const middleOf = (f) => ({ x: Math.round(f.x + f.width / 2), y: Math.round(f.y + f.height / 2) });
const samePlace = (f, g) => ['x', 'y', 'width', 'height'].every((side) => Math.abs(f[side] - g[side]) < 1);
const CONTROL = /^(Button|Link|RadioButton|CheckBox|PopUpButton|MenuButton)$/;
/** What takes a tap away from the thing below it. */
const BLOCKS = /^(Button|Link|RadioButton|CheckBox|PopUpButton|MenuButton|TextField|SecureTextField|TextArea|Group|Heading)$/;

/** The node of an element with what holds it, outermost first. */
function pathTo(node, element, path = []) {
  const here = [...path, node];
  if (node.type === element.role && node.frame && samePlace(node.frame, element)) return here;
  for (const child of node.children ?? []) {
    const found = pathTo(child, element, here);
    if (found) return found;
  }
  return undefined;
}

/**
 * What lies over the place where a tap on `element` would go, such as a tab bar over the last rows of a list, as
 * `{by, frame}`. iOS lists such rows as if they were in sight. Undefined when nothing does, and when that is not sure.
 */
export async function coverOf(tree, element, ask) {
  const [root] = [tree].flat();
  const path = root?.frame && pathTo(root, element);
  const target = path?.at(-1);
  if (!target || target.pid !== root.pid || SHELLS.test(target.type)) return undefined;
  // A picture on its own often lies under the button that it belongs to.
  if (target.type === 'Image' && !path.some((node) => CONTROL.test(node.type))) return undefined;
  const point = element.aim ?? middleOf(element);
  if (point.x < 0 || point.y < 0 || point.x >= root.frame.width || point.y >= root.frame.height) return { by: 'the edge of the screen' };
  const answer = await ask(point);
  if (!answer) return { by: 'the edge of the part that scrolls' };
  const known = all(root);
  const isAnswer = (node) => node.type === answer.type && node.frame && answer.frame && samePlace(node.frame, answer.frame);
  // iOS names the space key and gives the ground between the keys no name.
  const space = known.find((node) => node.AXUniqueId === 'space' && node.type === 'Button' && node.frame);
  if (space && answer.frame && !path.includes(space) && (isAnswer(space) || (!known.some(isAnswer) && holds(answer.frame, middleOf(space.frame))))) return { by: 'the keyboard', stays: true };
  if (!answer.frame || answer.pid !== root.pid) return undefined;
  if ([...path, ...all(target)].some(isAnswer)) return undefined;
  const [mine, other] = [element.text, String(answer.AXLabel ?? '').trim()];
  // A button without a name, or with the same one, often lies over a text to make it react.
  const reactsForIt = /^(Button|Link)$/.test(answer.type) && other.includes(mine);
  if (!other || !BLOCKS.test(answer.type) || reactsForIt) return undefined;
  if (!known.some(isAnswer)) return undefined;
  return { by: `${answer.type} ${JSON.stringify(other)}`, frame: answer.frame };
}

/**
 * The nearest thing like `element` in the same column that is in sight, so that a finger there moves the list that
 * holds both. `{x, y}`, or undefined.
 */
export async function inSightNear(tree, element, ask) {
  const [root] = [tree].flat();
  const path = pathTo(root, element) ?? [];
  const target = middleOf(element);
  const near = [];
  // `shared` is how much of the path both have: a row of the same list comes before a button below the list.
  const visit = (node, shared) => {
    const f = node.frame;
    if (f?.width > 0 && f.height > 0 && node.type === element.role) {
      const { x, y } = middleOf(f);
      if (Math.abs(x - target.x) < 40 && y !== target.y) near.push({ shared, far: Math.abs(y - target.y), at: { ...f, role: node.type, text: String(node.AXLabel ?? '') } });
    }
    for (const child of node.children ?? []) visit(child, path.includes(child) ? shared + 1 : shared);
  };
  visit(root, 0);
  near.sort((a, b) => b.shared - a.shared || a.far - b.far);
  for (const { at } of near.slice(0, 12)) if (!(await coverOf(tree, at, ask))) return middleOf(at);
  return undefined;
}

/** The groups that say nothing about what they hold, one for each place, small before large. */
function emptyGroups(root) {
  const screen = root.frame;
  const groups = new Map();
  const inRows = new Set(all(root).filter((n) => CONTROL.test(n.type) && n.AXLabel && n.frame?.height <= TALLEST_ROW).flatMap(all));
  for (const node of all(root)) {
    if (inRows.has(node)) continue;
    if (node.children?.length || node.type !== 'Group' || node.AXLabel || node.AXValue || !node.frame) continue;
    const [x, y] = [Math.max(node.frame.x, 0), Math.max(node.frame.y, 0)];
    const width = Math.min(node.frame.x + node.frame.width, screen.width) - x;
    const height = Math.min(node.frame.y + node.frame.height, screen.height) - y;
    if (width < SMALLEST.width || height < SMALLEST.height || y + height <= STATUS_BAR) continue;
    groups.set([x, y, width, height].map(Math.round).join(), { x, y, width, height, node });
  }
  return [...groups.values()].sort((a, b) => area(a) - area(b));
}

/**
 * The tree with what other processes show in it. `ask` tells what is at a point.
 * `memory` is an object that the caller keeps from look to look.
 */
export async function withOutside(tree, ask, memory = {}) {
  const [root, ...others] = [tree].flat();
  if (!root?.pid || !root.frame) return tree;
  const { width, height } = root.frame;
  // The home screen has many empty groups of its own. What iOS asks lies over the whole screen.
  const isSystem = !root.AXLabel?.trim();
  const groups = emptyGroups(root).filter((g) => !isSystem || area(g) > (width * height) / 2);
  const layout = JSON.stringify([root.pid, groups.map(({ x, y, width: w, height: h }) => [x, y, w, h])]);
  if (memory.layout === layout && Date.now() - memory.since < TRUST_TIME) return tree;
  memory.layout = undefined;
  const nodes = all(root);
  const order = new Map(nodes.map((node, i) => [node, i]));
  // What the app lists after a group lies in front of it, so the app itself would answer there.
  const things = nodes.filter((n) => n.frame && !SHELLS.test(n.type) && (n.AXLabel || n.AXValue));
  const isOwn = (group, point) => things.some((n) => order.get(n) > order.get(group.node) && holds(n.frame, point));
  const answers = new Map();
  const at = async (x, y) => {
    const point = { x: Math.round(x), y: Math.round(y) };
    const key = `${point.x},${point.y}`;
    if (!answers.has(key)) answers.set(key, { point, node: await ask(point) });
    return answers.get(key);
  };
  const groupAt = (point) => groups.find((g) => holds(g, point));

  /**
   * The keyboard brings an empty group as large as the screen. What the app lists before it still answers there.
   * Bars at the edges say nothing: they lie in front of a page, also when the app lists them first.
   */
  const isSeeThrough = async (group) => {
    for (const thing of things) {
      if (order.get(thing) > order.get(group.node)) break;
      const { x, y, width: w, height: h } = thing.frame;
      const middle = { x: x + w / 2, y: y + h / 2 };
      const down = (middle.y - group.y) / group.height;
      if (down < 0.15 || down > 0.85 || groupAt(middle) !== group || isOwn(group, middle)) continue;
      return (await at(middle.x, middle.y)).node?.pid === root.pid;
    }
    return false;
  };

  // Most empty groups are plain backgrounds, and there the app itself answers. A blank page answers nothing.
  const open = new Set();
  for (const group of groups) {
    for (const [across, down] of [[0.5, 0.5], [0.25, 0.3]]) {
      const point = { x: group.x + group.width * across, y: group.y + group.height * down };
      if (groupAt(point) !== group || isOwn(group, point)) continue;
      const { node } = await at(point.x, point.y);
      if (node ? node.pid !== root.pid : !isSystem && !(await isSeeThrough(group))) open.add(group);
      if (open.has(group)) break;
    }
  }
  if (!open.size) {
    Object.assign(memory, { layout, since: Date.now() });
    return tree;
  }

  const found = new Map();
  /** Some processes count from the corner of their own part of the screen. */
  const shifts = new Map();
  const onScreen = (node) => moved(node.frame, shifts.get(node.pid) ?? NOWHERE);
  /** Pages answer with the nearest thing, so there is nothing else as close to that point. */
  const blanks = [];
  /** Whether the answer lies elsewhere: a page answers with what is nearest, and does so in the middle of that thing too. */
  const isNearest = async (node) => {
    const { x, y, width: w, height: h } = node.frame;
    const { node: there } = await at(x + w / 2, y + h / 2);
    return Boolean(there) && nameOf(there) === nameOf(node);
  };
  const take = async ({ point, node }) => {
    if (!node?.frame || node.pid === root.pid) return false;
    const group = groupAt(point);
    if (!shifts.has(node.pid)) {
      if (holds(node.frame, point) || (await isNearest(node))) shifts.set(node.pid, NOWHERE);
      else if (holds(moved(node.frame, group), point)) shifts.set(node.pid, { x: group.x, y: group.y });
    }
    const f = onScreen(node);
    if (f.y + f.height <= STATUS_BAR) return false;
    found.set(nameOf(node), { node, group });
    if (shifts.has(node.pid)) blanks.push({ point, radius: distance(f, point) });
    return true;
  };
  const isInside = (point) => [...found.values()].some(({ node }) => shifts.has(node.pid) && holds(onScreen(node), point));
  const isKnown = (point) =>
    isInside(point) ||
    blanks.some((b) => Math.hypot(b.point.x - point.x, b.point.y - point.y) < b.radius);
  /** Whether something is at or near that point. */
  const look = async (x, y) => {
    const point = { x, y };
    if (y <= STATUS_BAR || y >= height || !open.has(groupAt(point))) return false;
    if (isKnown(point)) return true;
    return answers.size < MOST_POINTS && (await take(await at(x, y)));
  };
  for (const answer of [...answers.values()]) if (open.has(groupAt(answer.point))) await take(answer);

  const rows = [];
  for (let y = ROW / 2; y < height; y += ROW) {
    let some = false;
    for (const share of COLUMNS) some = (await look(width * share, y)) || some;
    if (some) rows.push(y);
  }
  for (const row of rows) {
    for (const y of [row, row - LINE, row + LINE]) for (let x = COLUMN / 2; x < width; x += COLUMN) await look(x, y);
  }
  // A page does not always answer with the nearest thing, which hides one of two radio buttons side by side. What is found
  // here is looked at in turn, so a whole line is read.
  for (const { node } of found.values()) {
    if (!shifts.has(node.pid) || SHELLS.test(node.type)) continue;
    const f = onScreen(node);
    if (f.height > SMALLEST.width) continue;
    for (const x of [f.x + f.width + BESIDE, f.x - BESIDE]) {
      const point = { x, y: f.y + f.height / 2 };
      const isOutside = x > 0 && x < width && point.y > STATUS_BAR && point.y < height && open.has(groupAt(point));
      if (isOutside && !isInside(point) && answers.size < MOST_POINTS) await take(await at(x, point.y));
    }
  }
  if (!found.size) return tree;

  // A part of something else that was found. Groups often hold a group of the same size, which is no reason to drop them.
  const inner = new Set([...found].flatMap(([name, { node }]) => all(node).map(nameOf).filter((other) => other !== name)));
  const place = (node, by) => ({ ...node, ...(node.frame && { frame: moved(node.frame, by) }), children: (node.children ?? []).map((child) => place(child, by)) });
  const parts = [...found].filter(([name]) => !inner.has(name)).map(([, { node }]) => place(node, shifts.get(node.pid) ?? NOWHERE));
  parts.sort((a, b) => a.frame.y - b.frame.y || a.frame.x - b.frame.x);

  // What the app lists before the group lies behind it.
  const covering = [...new Set([...found.values()].map(({ group }) => group))];
  const cover = (node) => {
    const f = node.frame;
    const middle = f && { x: f.x + f.width / 2, y: f.y + f.height / 2 };
    const covered = middle && covering.some((g) => order.get(node) < order.get(g.node) && holds(g, middle));
    return { ...node, ...(covered && { covered }), children: (node.children ?? []).map(cover) };
  };
  return [{ ...root, children: (root.children ?? []).map(cover) }, ...others, ...parts];
}
