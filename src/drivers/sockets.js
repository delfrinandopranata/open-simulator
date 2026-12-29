/** The other end of a page's WebSockets, for the step `socket`. */
import { sentHolds } from '../sent.js';

const textOf = (message) => (typeof message === 'string' ? message : JSON.stringify(message));
/** What servers say when they stop. */
const GOING_AWAY = { code: 1001, reason: 'the socket step closed it' };

export class Sockets {
  /** Each an address that the flow answers for, the newest first: `{address, answers, waiting, open, isClosed}`. */
  #places = [];
  #hear;
  #tell;

  /** `hear` gets the address and text of each message that the page sent, and `tell` that a page connected. */
  constructor({ hear, tell }) {
    this.#hear = hear;
    this.#tell = tell;
  }

  get isUsed() {
    return this.#places.length > 0;
  }

  async route(context) {
    await context.routeWebSocket(/.*/, (socket) => {
      const url = socket.url();
      const place = this.#places.find(({ address }) => url.includes(address) || decoded(url).includes(address));
      if (!place) return void socket.connectToServer();
      if (place.isClosed) return void socket.close(GOING_AWAY);
      this.#tell(url);
      place.open.add(socket);
      socket.onClose((code, reason) => {
        place.open.delete(socket);
        // Taking the closing over means to answer it as well.
        return socket.close({ code, reason }).catch(() => {});
      });
      socket.onMessage((data) => {
        const body = data.toString();
        this.#hear(url, body);
        const answer = place.answers.find(({ on }) => sentHolds({ url: '', body }, on));
        for (const message of answer?.send ?? []) socket.send(textOf(message));
      });
      for (const message of place.waiting.splice(0)) socket.send(textOf(message));
    });
  }

  /** From here on. What is not an answer goes once to every open connection, or to the next one if none is open. */
  async set({ address, on, send = [], closed, off }) {
    let place = this.#places.find((each) => each.address === address);
    if (off) {
      this.#places = this.#places.filter((each) => each !== place);
      if (place) await this.#close(place);
      return;
    }
    if (!place) this.#places.unshift((place = { address, answers: [], waiting: [], open: new Set(), isClosed: false }));
    place.isClosed = Boolean(closed);
    if (closed) return this.#close(place);
    const messages = [send].flat();
    if (on !== undefined) {
      const key = JSON.stringify(on);
      place.answers = [{ key, on, send: messages }, ...place.answers.filter((answer) => answer.key !== key)];
    } else if (place.open.size) for (const socket of place.open) for (const message of messages) socket.send(textOf(message));
    else place.waiting.push(...messages);
  }

  async #close(place) {
    const open = [...place.open];
    place.open.clear();
    // A page that is gone has closed it itself.
    await Promise.all(open.map((socket) => socket.close(GOING_AWAY).catch(() => {})));
  }
}

function decoded(text) {
  try {
    return decodeURI(text);
  } catch {
    return text;
  }
}
