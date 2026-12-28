/**
 * What an app can ask a person for, by the name that flows use, and what each system calls it.
 * On Android, `from` and `to` are the first and last version (as API level) that has it.
 */
const ANDROID = {
  camera: [{ id: 'CAMERA' }],
  microphone: [{ id: 'RECORD_AUDIO' }],
  // In that order, because Android refuses the location in the background before the one in front.
  location: [{ id: 'ACCESS_COARSE_LOCATION' }, { id: 'ACCESS_FINE_LOCATION' }, { id: 'ACCESS_BACKGROUND_LOCATION', from: 29, notToAllow: true }],
  contacts: [{ id: 'READ_CONTACTS' }, { id: 'WRITE_CONTACTS' }, { id: 'GET_ACCOUNTS' }],
  calendar: [{ id: 'READ_CALENDAR' }, { id: 'WRITE_CALENDAR' }],
  photos: [
    { id: 'READ_MEDIA_IMAGES', from: 33 },
    { id: 'READ_MEDIA_VIDEO', from: 33 },
    { id: 'READ_MEDIA_VISUAL_USER_SELECTED', from: 34 },
    { id: 'READ_EXTERNAL_STORAGE', to: 32 },
    { id: 'WRITE_EXTERNAL_STORAGE', to: 32 },
  ],
  notifications: [{ id: 'POST_NOTIFICATIONS', from: 33 }],
  motion: [{ id: 'ACTIVITY_RECOGNITION', from: 29 }, { id: 'BODY_SENSORS', to: 35 }],
  bluetooth: [{ id: 'BLUETOOTH_CONNECT', from: 31 }, { id: 'BLUETOOTH_SCAN', from: 31 }, { id: 'BLUETOOTH_ADVERTISE', from: 31 }],
  phone: [{ id: 'READ_PHONE_STATE' }, { id: 'READ_PHONE_NUMBERS' }, { id: 'CALL_PHONE' }, { id: 'ANSWER_PHONE_CALLS' }],
  sms: [{ id: 'SEND_SMS' }, { id: 'RECEIVE_SMS' }, { id: 'READ_SMS' }],
};

/** The services of `simctl privacy`. A simulator has no camera, and simctl cannot set the notifications. */
const IOS = {
  microphone: ['microphone'],
  location: ['location'],
  contacts: ['contacts'],
  calendar: ['calendar'],
  photos: ['photos', 'photos-add'],
  motion: ['motion'],
  mediaLibrary: ['media-library'],
  reminders: ['reminders'],
  siri: ['siri'],
};

const BY_TARGET = { android: ANDROID, ios: IOS };
export const ANSWERS = ['allow', 'deny', 'ask'];
export const NAMES = ['all', ...new Set([...Object.keys(ANDROID), ...Object.keys(IOS)])];

/** The names that a flow cannot set there. */
export const missingOn = (target, permissions) => Object.keys(permissions).filter((name) => name !== 'all' && !Object.hasOwn(BY_TARGET[target], name));

/** One `[name, answer]` for each that the target has. `all` counts first, so that a name can differ from it. */
export function answersFor(target, { all, ...named }) {
  const own = Object.keys(BY_TARGET[target]);
  return own.filter((name) => named[name] ?? all).map((name) => [name, named[name] ?? all]);
}

/** The services of `simctl privacy` for each answer, as `[verb, service]`. */
export const iosChanges = (permissions) =>
  answersFor('ios', permissions).flatMap(([name, answer]) => IOS[name].map((service) => [{ allow: 'grant', deny: 'revoke', ask: 'reset' }[answer], service]));

/**
 * The commands for a shell on Android. `requested` are the permissions that the app names in its manifest: Android refuses to set others.
 * `without` are the names for which there is nothing to set.
 */
export function androidChanges(app, permissions, requested, api) {
  const commands = [];
  const without = [];
  for (const [name, answer] of answersFor('android', permissions)) {
    const own = ANDROID[name].filter(({ id, from = 0, to = Infinity }) => requested.includes(`android.permission.${id}`) && api >= from && api <= to);
    if (!own.length && permissions[name]) without.push(name);
    for (const { id, notToAllow } of answer === 'allow' ? own : own.toReversed()) {
      if (answer === 'allow' && notToAllow) continue;
      const which = `${app} android.permission.${id}`;
      commands.push(`pm ${answer === 'allow' ? 'grant' : 'revoke'} ${which}`);
      // Android asks again until a person refused twice. These two flags are what it notes then.
      commands.push(`pm ${answer === 'deny' ? 'set' : 'clear'}-permission-flags ${which} user-set user-fixed`);
    }
  }
  return { commands, without };
}

/** What an app names in its manifest, from `dumpsys package`. */
export function requestedIn(dump) {
  const [, list = ''] = /^ {4}requested permissions:\r?\n((?: {6}.*\r?\n?)*)/m.exec(dump) ?? [];
  return [...list.matchAll(/^ {6}([\w.]+)/gm)].map((m) => m[1]);
}
