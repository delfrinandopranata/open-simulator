/** All of these run in the page, for the step `assertTakesNo`, so each brings all that it needs. */

/** Hold back each question for a permission, until `sayNo` answers it as browsers do when somebody taps "Don't allow". */
export function holdQuestions() {
  const state = { asked: [], waiting: [], isOver: false, undo: [] };
  const swap = (owner, name, make) => {
    const own = owner && Object.getOwnPropertyDescriptor(owner, name);
    if (!own?.configurable) return;
    Object.defineProperty(owner, name, make(own));
    state.undo.push(() => Object.defineProperty(owner, name, own));
  };
  const call = (owner, name, other) => swap(owner, name, (own) => ({ ...own, value: function (...given) { return other.call(this, own.value, given); } }));
  const ask = (what, answer) => {
    state.asked.push(what);
    if (state.isOver) setTimeout(answer);
    else state.waiting.push(answer);
  };
  const refused = (what) => new Promise((resolve, reject) => ask(what, () => reject(new DOMException('Permission denied', 'NotAllowedError'))));

  const where = (number) => (real, [, failed]) => {
    ask('location', () => {
      const error = Object.create(globalThis.GeolocationPositionError?.prototype ?? null, { code: { value: 1 }, message: { value: 'User denied Geolocation' } });
      if (typeof failed === 'function') failed(error);
    });
    return number;
  };
  call(globalThis.Geolocation?.prototype, 'getCurrentPosition', where());
  call(globalThis.Geolocation?.prototype, 'watchPosition', where(1));
  call(globalThis.MediaDevices?.prototype, 'getUserMedia', (real, [wanted]) => refused(wanted?.video ? 'camera' : 'microphone'));
  call(globalThis.MediaDevices?.prototype, 'getDisplayMedia', () => refused('screen'));
  // A passkey that the browser only offers in a field asks nobody anything.
  const passkey = function (real, [wanted]) {
    return wanted?.publicKey && wanted.mediation !== 'conditional' ? refused('passkey') : Reflect.apply(real, this, [wanted]);
  };
  call(globalThis.CredentialsContainer?.prototype, 'get', passkey);
  call(globalThis.CredentialsContainer?.prototype, 'create', passkey);
  call(globalThis.Notification, 'requestPermission', (real, [told]) => new Promise((resolve) => ask('notifications', () => {
    if (typeof told === 'function') told('denied');
    resolve('denied');
  })));
  swap(globalThis.Notification, 'permission', (own) => ({ ...own, get: () => (state.isOver ? 'denied' : 'default') }));
  call(globalThis.Permissions?.prototype, 'query', async function (real, [what]) {
    const found = await Reflect.apply(real, this, [what]);
    if (!/^(geolocation|camera|microphone|notifications)$/.test(what?.name)) return found;
    return new Proxy(found, {
      get: (status, name) => {
        if (name === 'state' || name === 'status') return state.isOver ? 'denied' : 'prompt';
        const value = Reflect.get(status, name, status);
        return typeof value === 'function' ? value.bind(status) : value;
      },
      set: (status, name, value) => Reflect.set(status, name, value, status),
    });
  });
  return state;
}

/** Answer what waits, and all that comes later, with a no. */
export function sayNo(state) {
  state.isOver = true;
  for (const answer of state.waiting.splice(0)) setTimeout(answer);
}

export const askedFor = (state) => [...new Set(state.asked)];
export const leaveQuestions = (state) => state.undo.reverse().forEach((undo) => undo());
/** Whether this is a switch or a box that is on. */
export const isOn = (el) => Boolean(el?.checked || el?.ariaChecked === 'true' || el?.ariaPressed === 'true');
