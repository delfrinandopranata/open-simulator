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
    await this.#ready;
    const answer = this.#next(ANSWER_TIMEOUT);
    this.#child.stdin.write(`describe-ui --point ${x},${y}\n`);
    const { data, didError } = JSON.parse(await answer);
    return didError ? undefined : [data.result].flat()[0];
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
// Pages answer for a point near a line of text too, so rows this far apart miss none.
const ROW = 22;
const COLUMN = 36;
const MOST_POINTS = 400;

const holds = (f, { x, y }) => x >= f.x && x <= f.x + f.width && y >= f.y && y <= f.y + f.height;
const moved = (f, by) => ({ ...f, x: f.x + by.x, y: f.y + by.y });
const NOWHERE = { x: 0, y: 0 };

/** The groups that say nothing about what they hold, one for each place. */
function emptyGroups(root) {
  const screen = root.frame;
  const groups = new Map();
  const visit = (node) => {
    if (node.children?.length) return node.children.forEach(visit);
    if (node.type !== 'Group' || node.AXLabel || node.AXValue || !node.frame) return;
    const [x, y] = [Math.max(node.frame.x, 0), Math.max(node.frame.y, 0)];
    const width = Math.min(node.frame.x + node.frame.width, screen.width) - x;
    const height = Math.min(node.frame.y + node.frame.height, screen.height) - y;
    if (width < SMALLEST.width || height < SMALLEST.height) return;
    groups.set([x, y, width, height].map(Math.round).join(), { x, y, width, height, node });
  };
  visit(root);
  return [...groups.values()];
}

/** The tree with what other processes show in it. `ask` tells what is at a point. */
export async function withOutside(tree, ask) {
  const [root] = [tree].flat();
  if (!root?.pid || !root.frame) return tree;
  const answers = new Map();
  const at = async (x, y) => {
    const point = { x: Math.round(x), y: Math.round(y) };
    const key = `${point.x},${point.y}`;
    if (!answers.has(key)) answers.set(key, { point, node: await ask(point) });
    return answers.get(key);
  };

  // Most empty groups are plain backgrounds, and there the app itself answers.
  const open = [];
  for (const group of emptyGroups(root)) {
    for (const [across, down] of [[0.5, 0.5], [0.25, 0.2], [0.75, 0.8]]) {
      const { node } = await at(group.x + group.width * across, group.y + group.height * down);
      if (node?.pid === root.pid) continue;
      open.push(group);
      break;
    }
  }
  if (!open.length) return tree;

  const found = new Map();
  /** Some processes count from the corner of their own part of the screen. */
  const shifts = new Map();
  const take = ({ point, node }) => {
    if (!node?.frame || node.pid === root.pid) return false;
    const group = open.findLast((g) => holds(g, point));
    if (!shifts.has(node.pid)) {
      if (holds(node.frame, point)) shifts.set(node.pid, NOWHERE);
      else if (holds(moved(node.frame, group), point)) shifts.set(node.pid, { x: group.x, y: group.y });
    }
    found.set(JSON.stringify(node), { node, group });
    return true;
  };
  const isKnown = (point) => [...found.values()].some(({ node }) => shifts.has(node.pid) && holds(moved(node.frame, shifts.get(node.pid)), point));
  const look = async (x, y) => {
    const point = { x, y };
    if (answers.size >= MOST_POINTS || !open.some((g) => holds(g, point)) || isKnown(point)) return false;
    return take(await at(x, y));
  };
  for (const answer of answers.values()) if (open.some((g) => holds(g, answer.point))) take(answer);

  const { width, height } = root.frame;
  const rows = [];
  for (let y = ROW / 2; y < height; y += ROW) {
    let some = false;
    for (const share of [1, 3, 5, 7]) some = (await look((width * share) / 8, y)) || some;
    if (some) rows.push(y);
  }
  // Things that stand side by side need a closer look.
  for (const y of rows) for (let x = COLUMN / 2; x < width; x += COLUMN) await look(x, y);
  if (!found.size) return tree;

  const place = (node, by) => ({ ...node, ...(node.frame && { frame: moved(node.frame, by) }), children: (node.children ?? []).map((child) => place(child, by)) });
  const parts = [...found.values()].map(({ node }) => place(node, shifts.get(node.pid) ?? NOWHERE));
  // What the app lists before the group lies behind it.
  const covering = new Set([...found.values()].map(({ group }) => group));
  const last = open.findLast((g) => covering.has(g));
  let before = true;
  const cover = (node) => {
    if (node === last.node) before = false;
    const f = node.frame;
    const hidden = before && f && [...covering].some((g) => holds(g, { x: f.x + f.width / 2, y: f.y + f.height / 2 }));
    return { ...node, ...(hidden && { covered: true }), children: (node.children ?? []).map(cover) };
  };
  return [...[tree].flat().map(cover), ...parts.sort((a, b) => a.frame.y - b.frame.y || a.frame.x - b.frame.x)];
}
