/** Which names and mail addresses real people have that forms often refuse or change, for the step `assertNames`. */

import { groupBy } from './groups.js';

/** For each kind of field, one that every form takes, and then the others. */
export const SAMPLES = {
  // Many people in Indonesia have one name only.
  full: ['Anna Green', "Siobhan O'Brien", 'José Núñez', 'Anne-Marie Bai', 'Nguyễn Thị Ánh', 'Maria de la Cruz', 'Bo Ng', 'John King Jr.', 'Suharto'],
  part: ['Anna', "O'Brien", 'Núñez', 'Smith-Jones', 'Nguyễn', 'de la Cruz', 'Ng'],
  mail: ['anna@example.com', 'anna+shop@example.com', 'anna.de-vries@mail.example.co.uk', 'anna@example.photography', "o'brien@example.com"],
};

const PART = /\b(first|last|given|family|middle|maiden)[ _-]?name|\b(fname|lname|surname|forename)\b|vorname|nachname|familienname|prénom|nombre de pila|apellido|cognome|voornaam|achternaam|sobrenome|nama (depan|belakang)/i;
const FULL = /\b(full[ _-]?|your )?names?\b|\bnama\b|\bnombre\b|\bnom\b|\bnome\b|\bnaam\b/i;
/** Names of other things than people, and those that a service lets people make up. */
const OTHER = /user|nick|display|login|file|domain|host|server|company|firma|business|organi[sz]ation|project|product|brand|team|list|group|card|pet|event|item|tag|street|city|country|bank|school|hotel/i;

/** What a field is for, or undefined if it is for neither a name nor a mail address. `isSure` tells that it can only be for that of a person. */
export function kindOf({ type, names, fills, isNumber, isEditor }) {
  if (isNumber || isEditor || !['text', 'email'].includes(type)) return undefined;
  if (type === 'email' || fills.includes('email')) return { kind: 'mail', isSure: true };
  if (fills.includes('name')) return { kind: 'full', isSure: true };
  if (fills.some((one) => /^(given|additional|family)-name$/.test(one))) return { kind: 'part', isSure: true };
  const text = names.join(' ').replace(/([a-z])([A-Z])/g, '$1 $2');
  if (OTHER.test(text)) return undefined;
  if (PART.test(text)) return { kind: 'part', isSure: true };
  return FULL.test(text) ? { kind: 'full', isSure: false } : undefined;
}

/** The same signs, whichever of several ways to store them was taken. */
const even = (text) => text.normalize('NFC').replace(/[’ʼ`´]/g, "'").replace(/\s+/g, ' ').trim();

/** What the field made of `text`. `known` is how it took one that every form takes. */
export function judgeName({ text, known, now }) {
  const [wanted, got] = [even(text), even(now.value)];
  // Papers and tickets have names in capitals only, and some write mail addresses in small letters.
  if (![wanted, wanted.toUpperCase(), wanted.toLowerCase()].includes(got)) return { becomes: now.value.trim() };
  const fresh = now.texts.filter((one) => one && !known.texts.includes(one) && !even(one).toLowerCase().includes(wanted.toLowerCase()) && !/^\D{0,20}\d+\D{0,20}(\d+\D{0,20})?$/.test(one));
  if (now.isWrong && !known.isWrong) return { refused: fresh[0] ?? '' };
  return undefined;
}

/** The lines on a field: what it changes, and what it refuses with which words. `say` puts a text of the page into quotes. */
export function namesWrong(found, say) {
  const lines = found.filter(({ becomes }) => becomes !== undefined).map(({ text, becomes }) => `"${text}" becomes ${becomes ? say(becomes) : 'nothing'}`);
  const refused = groupBy(found.filter((one) => one.refused !== undefined), (one) => one.refused);
  for (const [words, all] of refused) lines.push(`it calls ${all.map(({ text }) => `"${text}"`).join(', ')} wrong${words ? `, with ${say(words)}` : ''}`);
  return lines;
}
