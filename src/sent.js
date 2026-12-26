/** What a page sent to a server, for the step `assertSent`. */

const parse = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

const isObject = (v) => typeof v === 'object' && v !== null;

/** Whether `wanted` is in `value`: all its fields in an object, and each of its entries somewhere in a list. */
function holds(value, wanted) {
  if (Array.isArray(wanted)) return Array.isArray(value) && wanted.every((w) => value.some((v) => holds(v, w)));
  if (isObject(wanted)) return isObject(value) && Object.entries(wanted).every(([name, w]) => Object.hasOwn(value, name) && holds(value[name], w));
  // A form sends every number as text.
  return value === wanted || (!isObject(value) && value !== null && wanted !== null && String(value) === String(wanted));
}

const FILE = 'a file';

/** The fields of a form that can hold files. */
function readParts(body) {
  const mark = /^--[^\r\n]+/.exec(body)?.[0];
  if (!mark) return undefined;
  const fields = {};
  for (const part of body.split(mark)) {
    const [, name] = /content-disposition: form-data;[^\r\n]*?\bname="([^"]*)"/i.exec(part) ?? [];
    if (name === undefined) continue;
    const file = /\bfilename="([^"]*)"/i.exec(part)?.[1];
    fields[name] = file === undefined ? part.slice(part.indexOf('\r\n\r\n') + 4).replace(/\r\n$/, '') : file || FILE;
  }
  return fields;
}

const readFields = (text) => Object.fromEntries(new URLSearchParams(text));

/** What was sent, as fields where it has some: those in the body, and those in the address after `?`. */
function fieldsOf({ url, body = '', type = '' }) {
  const asked = readFields(url.split('#')[0].split('?').slice(1).join('?'));
  const json = parse(body);
  const inBody = isObject(json) ? json : /form-urlencoded/i.test(type) ? readFields(body) : /multipart\/form-data/i.test(type) ? (readParts(body) ?? {}) : {};
  return { asked, inBody };
}

/** Whether a request holds this: a text anywhere in what it sent, or fields with these values. */
export function sentHolds(request, contains) {
  const { asked, inBody } = fieldsOf(request);
  if (isObject(contains)) return holds(inBody, contains) || (!Array.isArray(contains) && !Array.isArray(inBody) && holds({ ...asked, ...inBody }, contains));
  const texts = [request.body ?? '', JSON.stringify(inBody), ...[asked, inBody].flatMap((fields) => Object.values(fields).filter((v) => !isObject(v)).map(String))];
  return texts.some((text) => text.includes(contains));
}

/** The names of what was sent. The values can be private. */
export function sentNames(request) {
  const { asked, inBody } = fieldsOf(request);
  if (Array.isArray(inBody)) return [`a list of ${inBody.length}`];
  return [...new Set([...Object.keys(asked), ...Object.keys(inBody)])];
}
