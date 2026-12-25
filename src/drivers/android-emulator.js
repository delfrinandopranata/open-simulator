import { readFile, readdir, stat } from 'node:fs/promises';
import { connect } from 'node:http2';
import { homedir } from 'node:os';
import { join } from 'node:path';

const SERVICE = '/android.emulation.control.EmulatorController/';
const TIMEOUT = 15_000;

/** Where a running emulator writes down how to reach it. The file can be read by its owner only. */
const folders = () =>
  [
    process.env.XDG_RUNTIME_DIR,
    process.getuid && `/run/user/${process.getuid()}`,
    join(homedir(), '.android'),
    join(homedir(), 'Library/Caches/TemporaryItems'),
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Temp'),
  ]
    .filter(Boolean)
    .map((folder) => join(folder, 'avd/running'));

/** The port and the password of the emulator that adb calls `serial`. The newest file wins, as a killed emulator leaves its own. */
async function findEmulator(serial) {
  const found = [];
  for (const folder of new Set(folders())) {
    for (const name of await readdir(folder).catch(() => [])) {
      if (!/^pid_\d+\.ini$/.test(name)) continue;
      const file = join(folder, name);
      const text = await readFile(file, 'utf8').catch(() => '');
      const values = Object.fromEntries([...text.matchAll(/^([\w.]+)\s*=\s*(.*?)\s*$/gm)].map(([, key, value]) => [key, value]));
      if (`emulator-${values['port.serial']}` !== serial || !values['grpc.port']) continue;
      found.push({ port: values['grpc.port'], token: values['grpc.token'], since: (await stat(file)).mtimeMs });
    }
  }
  return found.sort((a, b) => b.since - a.since)[0];
}

/** One call of the emulator's gRPC service. Neither side compresses, so a message is a zero byte, its length and itself. */
function call({ port, token }, method, message = Buffer.alloc(0)) {
  return new Promise((resolve, reject) => {
    const connection = connect(`http://127.0.0.1:${port}`);
    const fail = (reason) => {
      connection.destroy();
      reject(new Error(`the emulator did not answer: ${reason}`));
    };
    connection.on('error', (err) => fail(err.message));
    const request = connection.request({
      ':method': 'POST',
      ':path': SERVICE + method,
      'content-type': 'application/grpc',
      te: 'trailers',
      ...(token && { authorization: `Bearer ${token}` }),
    });
    const parts = [];
    let end = {};
    // A refused call has its status in the first headers, any other in the last ones.
    request.on('response', (headers) => (end = headers));
    request.on('trailers', (headers) => (end = headers));
    request.on('data', (part) => parts.push(part));
    request.on('error', (err) => fail(err.message));
    request.setTimeout(TIMEOUT, () => fail(`nothing for ${TIMEOUT / 1000}s`));
    request.on('close', () => {
      if (end['grpc-status'] !== '0') return fail(end['grpc-message'] ?? 'it ended the call');
      connection.close();
      resolve(Buffer.concat(parts).subarray(5));
    });
    const head = Buffer.alloc(5);
    head.writeUInt32BE(message.length, 1);
    request.end(Buffer.concat([head, message]));
  });
}

/** `ClipData` has one field: number 1, the text. */
function encode(text) {
  const bytes = Buffer.from(text);
  if (!bytes.length) return bytes;
  const length = [];
  for (let left = bytes.length; ; left >>>= 7) {
    length.push(left > 127 ? (left & 127) | 128 : left);
    if (left <= 127) break;
  }
  return Buffer.concat([Buffer.from([0x0a, ...length]), bytes]);
}

function decode(message) {
  if (!message.length) return '';
  let start = 1;
  while (message[start] & 128) start++;
  return message.subarray(start + 1).toString();
}

/** `TouchEvent` is a list of `Touch`: x, y, the number of the finger, and how hard it presses, where 0 lifts it. */
function encodeTouches(points, pressure) {
  const number = (value) => {
    const bytes = [];
    for (let left = value; ; left >>>= 7) {
      bytes.push(left > 127 ? (left & 127) | 128 : left);
      if (left <= 127) return bytes;
    }
  };
  const touches = points.map(({ x, y }, finger) => [x, y, finger, pressure].flatMap((value, i) => [(i + 1) << 3, ...number(value)]));
  return Buffer.from(touches.flatMap((touch) => [0x0a, touch.length, ...touch]));
}

/** What adb itself cannot reach in a running emulator: its clipboard, and several fingers at once. Undefined when it offers neither. */
export async function openEmulator(serial) {
  const emulator = await findEmulator(serial);
  if (!emulator) return undefined;
  return {
    read: async () => decode(await call(emulator, 'getClipboard')),
    write: async (text) => void (await call(emulator, 'setClipboard', encode(text))),
    /** One finger at each point, counted on the screen as the device is built, however it is turned. */
    touch: async (points) => void (await call(emulator, 'sendTouch', encodeTouches(points, 1))),
    lift: async (points) => void (await call(emulator, 'sendTouch', encodeTouches(points, 0))),
  };
}
