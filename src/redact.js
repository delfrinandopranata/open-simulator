import { UsageError } from './errors.js';

export const HIDDEN = '•••';
export const PREFIX = 'OPEN_SIMULATOR_SECRET_';

/** The value behind `type: {secret: name}`. Only variables with the prefix can be read, so a flow cannot type a token. */
export function readSecret(name) {
  const variable = PREFIX + name.toUpperCase();
  const value = process.env[variable];
  if (!value) throw new UsageError(`the secret "${name}" is missing. Set the environment variable ${variable}`);
  return value;
}

/** Refuse to publish a flow that spells out a value this machine keeps as a secret. */
export function refuseLiteralSecrets(flow) {
  for (const [name, value] of Object.entries(process.env)) {
    if (name.startsWith(PREFIX) && value?.length >= 4 && flow.includes(value)) {
      const secret = name.slice(PREFIX.length).toLowerCase();
      throw new UsageError(`the flow spells out the secret "${secret}". Use type: { secret: ${secret} } instead`);
    }
  }
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * What must stay out of reports for one simulator. It outlives a single flow,
 * because text typed earlier can still be on screen later.
 */
export class Privacy {
  #values = new Set();
  #pattern;
  /** Set once a secret was typed: a picture of the screen can no longer be cleaned. */
  screenHidden = false;

  add(value) {
    const text = value.trim();
    if (!text) return;
    this.#values.add(text);
    // Longest first, so that a value inside another one does not leave the rest behind.
    const parts = [...this.#values]
      .sort((a, b) => b.length - a.length)
      .map((v) => {
        const flexible = escape(v).replace(/\s+/g, '\\s+');
        // Hiding every "a" would ruin a report, so short values must be whole words.
        return v.length < 4 ? `(?<![\\p{L}\\p{N}])${flexible}(?![\\p{L}\\p{N}])` : flexible;
      });
    this.#pattern = new RegExp(parts.join('|'), 'giu');
  }

  clean(value) {
    if (!this.#pattern) return value;
    if (typeof value === 'string') return value.replace(this.#pattern, HIDDEN);
    if (Array.isArray(value)) return value.map((v) => this.clean(v));
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, this.clean(v)]));
    }
    return value;
  }
}

/** The password in an address such as https://ada:password@example.com, as it is written and as it is meant. */
export function passwordsIn(address) {
  const [, written] = String(address).match(/^[a-z][a-z\d+.-]*:\/\/[^/?#:]*:([^/?#]+)@/i) ?? [];
  if (!written) return [];
  try {
    return [written, decodeURIComponent(written), encodeURIComponent(decodeURIComponent(written))];
  } catch {
    return [written, encodeURIComponent(written)];
  }
}

/** The secret that a step names, also the key for its one-time code. A key that the flow remembers is not known yet. */
export const secretOf = ({ secret, codeFrom }) => secret ?? (codeFrom?.startsWith('$') ? undefined : codeFrom);

/** Fail before anything boots when a flow names a secret that is not set. */
export function checkSecrets(steps) {
  for (const step of steps) if (secretOf(step)) readSecret(secretOf(step));
}
