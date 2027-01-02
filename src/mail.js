/** A mail server for tests: it takes every mail that an app on this computer sends, and passes none on. */
import { createServer } from 'node:net';
import { UsageError } from './errors.js';

const MOST_BYTES = 25 * 1024 * 1024;
/** How many mails are kept. */
const MOST_MAILS = 200;
/** How deep the parts of a mail can lie in each other. */
const MOST_LEVELS = 10;

const esc = (text) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const decode = (bytes, charset = 'utf-8') => {
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes); // a name that nobody knows
  }
};

/** `=C3=A9` as its bytes. In a header, `_` is a space. */
const unquoted = (text) => Buffer.from(text.replace(/=\r?\n/g, '').replace(/=([0-9a-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16))), 'latin1');

/** A header as people read it, with `=?utf-8?B?...?=` decoded. The space between two such words does not count. */
function words(text) {
  return decode(Buffer.from(text, 'latin1'))
    .replace(/(=\?[^?\s]+\?[bq]\?[^?\s]*\?=)\s+(?==\?)/gi, '$1')
    .replace(/=\?([^?*\s]+)(?:\*[^?\s]*)?\?([bq])\?([^?\s]*)\?=/gi, (_, charset, how, rest) => decode(how.toLowerCase() === 'b' ? Buffer.from(rest, 'base64') : unquoted(rest.replace(/_/g, ' ')), charset));
}

/** The value of a header such as `text/html; charset="utf-8"`, and what follows it. */
function valueOf(header = '') {
  const [value, ...rest] = header.match(/(?:"(?:\\.|[^"\\])*"|[^;"])+/g) ?? [''];
  const fields = rest.map((part) => /^\s*([^=\s*]+)(\*?)(?:\d+\*?)?\s*=\s*(.*?)\s*$/s.exec(part)).filter(Boolean);
  return {
    value: value.trim().toLowerCase(),
    ...Object.fromEntries(fields.map(([, name, coded, text]) => {
      const plain = text.replace(/^"(.*)"$/s, '$1').replace(/\\(.)/g, '$1');
      try {
        return [name.toLowerCase(), coded ? decodeURIComponent(plain.replace(/^[^']*'[^']*'/, '')) : words(plain)];
      } catch {
        return [name.toLowerCase(), plain];
      }
    })),
  };
}

/** One part of a mail: `{headers, body}`, both with one letter for each byte. */
function split(raw) {
  const end = /\r?\n\r?\n/.exec(raw);
  const top = /^\r?\n/.test(raw) ? '' : end ? raw.slice(0, end.index) : raw;
  const headers = {};
  for (const line of top.replace(/\r?\n(?=[ \t])/g, '').split(/\r?\n/)) {
    const [, name, value] = /^([^:\s]+)\s*:\s*(.*)$/.exec(line) ?? [];
    if (name) headers[name.toLowerCase()] ??= value;
  }
  return { headers, body: top ? (end ? raw.slice(end.index + end[0].length) : '') : raw.replace(/^\r?\n/, '') };
}

function partsOf(raw, level = 0) {
  const { headers, body } = split(raw);
  const type = valueOf(headers['content-type'] ?? 'text/plain');
  if (type.value.startsWith('multipart/') && type.boundary && level < MOST_LEVELS) {
    const line = `--${type.boundary}`;
    const parts = [];
    let part;
    for (const text of body.split(/(?<=\n)/)) {
      const bare = text.trimEnd();
      if (bare === line || bare === `${line}--`) {
        if (part) parts.push(part.join('').replace(/\r?\n$/, ''));
        part = bare === line ? [] : undefined;
      } else part?.push(text);
    }
    if (part) parts.push(part.join('')); // it ends without its last line
    return parts.flatMap((inner) => partsOf(inner, level + 1));
  }
  const how = headers['content-transfer-encoding']?.trim().toLowerCase();
  const data = how === 'base64' ? Buffer.from(body, 'base64') : how === 'quoted-printable' ? unquoted(body.replace(/[ \t]+(?=\r?\n)/g, '')) : Buffer.from(body, 'latin1');
  const place = valueOf(headers['content-disposition']);
  return [{ type: type.value, charset: type.charset, file: place.filename ?? type.name, isFile: place.value === 'attachment', id: headers['content-id']?.trim().replace(/^<|>$/g, ''), data }];
}

const LINK = /https?:\/\/[^\s<>"]*[^\s<>".,;:!?')\]]/g;

/** A mail without HTML as a page, on which its addresses can be tapped. */
function asPage(text) {
  let html = '';
  let from = 0;
  for (const { 0: link, index } of text.matchAll(LINK)) {
    html += `${esc(text.slice(from, index))}<a href="${esc(link)}">${esc(link)}</a>`;
    from = index + link.length;
  }
  return `<body style="font: 16px/1.5 sans-serif; white-space: pre-wrap; overflow-wrap: anywhere">${html}${esc(text.slice(from))}</body>`;
}

// What nobody sees, then what ends a line (as `apart`), then every other tag.
const TAGS = /<!--[\s\S]*?-->|<(style|script|title)\b[\s\S]*?<\/\1\s*>|(?<apart><\/?(?:p|div|br|tr|td|th|li|h[1-6]|table)\b[^>]*>)|<[^>]*>/gi;

/** What people read of some HTML, to look for words in it. It is never shown as HTML. */
function readable(html) {
  let text = '';
  let from = 0;
  for (const { 0: tag, 1: hidden, index, groups } of html.matchAll(TAGS)) {
    text += html.slice(from, index) + (hidden || groups.apart ? ' ' : '');
    from = index + tag.length;
  }
  return (text + html.slice(from))
    .replace(/&#(x[0-9a-f]{1,6}|\d{1,7});/gi, (all, code) => {
      const number = /^x/i.test(code) ? parseInt(code.slice(1), 16) : Number(code);
      return number <= 0x10ffff ? String.fromCodePoint(number) : all;
    })
    .replace(/&(nbsp|lt|gt|quot|apos|amp);/g, (_, name) => ({ nbsp: ' ', lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[name])
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * A mail as `{from, to, subject, text, files, page, html}`. `to` holds everybody who gets it, also in blind copy, `html` what the app wrote,
 * `text` what people read, and `page` the HTML to show, in which scripts do not run, as in every mail program.
 * @param {Buffer} data
 */
export function readMail(data, { from = '', to = [] } = {}) {
  const raw = data.toString('latin1');
  const { headers } = split(raw);
  const parts = partsOf(raw);
  const shown = (type) => parts.find((part) => part.type === type && !part.isFile);
  const html = shown('text/html');
  const plain = shown('text/plain');
  const written = html && decode(html.data, html.charset);
  const subject = words(headers.subject ?? '');
  const used = new Set([html, plain]);
  let content = written ?? asPage(plain ? decode(plain.data, plain.charset) : '');
  for (const part of parts) {
    if (!part.id || !content.includes(`cid:${part.id}`)) continue;
    content = content.replaceAll(`cid:${part.id}`, `data:${part.type.replace(/[^\w/+.-]/g, '')};base64,${part.data.toString('base64')}`);
    used.add(part);
  }
  const head = `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="script-src 'none'">${/<meta[^>]*viewport/i.test(content) ? '' : '<meta name="viewport" content="width=device-width">'}${/<title\b/i.test(content) ? '' : `<title>${esc(subject)}</title>`}`;
  const start = /^\s*(<!doctype[^>]*>)?/i.exec(content);
  return {
    from: words(headers.from ?? '') || from,
    to,
    subject,
    text: written === undefined ? (plain ? decode(plain.data, plain.charset).trim() : '') : readable(written),
    files: parts.filter((part) => !used.has(part) && (part.file || part.isFile)).map((part) => part.file ?? 'a file without a name'),
    html: written,
    page: `${start[1] ?? '<!doctype html>'}${head}${content.slice(start[0].length)}`,
  };
}

const addressIn = (line) => /<([^>]*)>/.exec(line)?.[1] ?? /:\s*(\S*)/.exec(line)?.[1] ?? '';

export class MailServer {
  /** The mails that came, the oldest first. */
  mails = [];
  /** What went wrong with the last try to send one. */
  trouble;
  #servers = [];
  #sockets = new Set();
  port;

  /** Take mails on this port of this computer. Nobody else can reach it. */
  async start(port) {
    const listen = (host) =>
      new Promise((done, failed) => {
        const server = createServer((socket) => this.#talk(socket));
        server.once('error', failed);
        server.listen(port, host, () => {
          server.unref();
          server.on('error', () => {});
          this.#servers.push(server);
          done();
        });
      });
    try {
      await listen('127.0.0.1');
    } catch (err) {
      if (err.code === 'EADDRINUSE') throw new UsageError(`port ${port} is taken, by another mail server or another flow. Stop that, or use another port here and in your app`);
      if (err.code === 'EACCES') throw new UsageError(`this computer lets only its administrator use port ${port}. Use one from 1024 up, here and in your app`);
      throw err;
    }
    // Some programs take "localhost" for this one. It is not there on every computer.
    await listen('::1').catch(() => {});
    this.port = port;
  }

  async stop() {
    for (const socket of this.#sockets) socket.destroy();
    await Promise.all(this.#servers.splice(0).map((server) => new Promise((done) => server.close(done))));
  }

  #talk(socket) {
    this.#sockets.add(socket);
    socket.setNoDelay(true);
    socket.on('close', () => this.#sockets.delete(socket));
    socket.on('error', () => {}); // the app went away
    socket.setTimeout(5 * 60_000, () => socket.destroy());
    const say = (line) => socket.writable && socket.write(`${line}\r\n`);
    let kept = Buffer.alloc(0);
    let mail = { to: [] };
    /** What the next line is: a command, a part of a sign-in, or a part of a mail. */
    let next = 'command';
    let isFirst = true;
    const begin = () => (mail = { to: [] });
    const command = (line) => {
      const verb = line.slice(0, 4).toUpperCase();
      if (next === 'name') return void ((next = 'password'), say('334 UGFzc3dvcmQ6'));
      if (next === 'password') return void ((next = 'command'), say('235 welcome'));
      if (verb === 'EHLO') return void say(`250-open-simulator\r\n250-SIZE ${MOST_BYTES}\r\n250-8BITMIME\r\n250-SMTPUTF8\r\n250 AUTH PLAIN LOGIN`);
      if (verb === 'HELO') return void say('250 open-simulator');
      if (verb === 'AUTH') {
        // Any name and password will do. They are not looked at.
        const [, how = '', first] = line.split(/\s+/);
        if (/^login$/i.test(how)) return void ((next = first ? 'password' : 'name'), say(first ? '334 UGFzc3dvcmQ6' : '334 VXNlcm5hbWU6'));
        if (/^plain$/i.test(how)) return void (first ? say('235 welcome') : ((next = 'password'), say('334 ')));
        return void say('504 use PLAIN or LOGIN');
      }
      if (verb === 'MAIL') return void ((mail = { from: addressIn(line), to: [] }), say('250 ok'));
      if (verb === 'RCPT') return void (mail.to.push(addressIn(line)), say('250 ok'));
      if (verb === 'DATA') {
        if (!mail.to.length) return void say('503 nobody to send it to');
        next = 'mail';
        return void say('354 go on');
      }
      if (verb === 'RSET') return void (begin(), say('250 ok'));
      if (verb === 'NOOP') return void say('250 ok');
      if (verb === 'QUIT') return void (say('221 bye'), socket.end());
      if (verb === 'STAR') this.trouble = 'the app asks for STARTTLS, which this mail server does not have. Let it send without encryption';
      say('502 not known here');
    };
    socket.on('data', (data) => {
      if (isFirst && data[0] === 0x16) {
        this.trouble = 'the app tried to send with TLS. Let it send without encryption, for example with "secure: false"';
        return void socket.destroy();
      }
      isFirst = false;
      kept = Buffer.concat([kept, data]);
      if (kept.length > MOST_BYTES) {
        this.trouble = `a mail was larger than ${MOST_BYTES / 1024 / 1024} MB`;
        say('552 too large');
        return void socket.destroy();
      }
      for (;;) {
        if (next === 'mail') {
          const isEmpty = kept.subarray(0, 3).toString() === '.\r\n';
          const end = isEmpty ? 0 : kept.indexOf('\r\n.\r\n');
          if (end < 0) return;
          // A line that begins with a dot was sent with one more.
          const body = Buffer.from(`\r\n${kept.subarray(0, end).toString('latin1')}`.replace(/\r\n\./g, '\r\n').slice(2), 'latin1');
          kept = kept.subarray(end + (isEmpty ? 3 : 5));
          next = 'command';
          this.mails.push(readMail(body, mail));
          if (this.mails.length > MOST_MAILS) this.mails.shift();
          begin();
          say('250 taken');
        } else {
          const end = kept.indexOf('\n');
          if (end < 0) return;
          const line = kept.subarray(0, end).toString().trimEnd();
          kept = kept.subarray(end + 1);
          command(line);
        }
      }
    });
    say('220 open-simulator');
  }
}

/** The newest mail that holds this text in its subject or its words, for this person if one is named. */
export function findMail(mails, { text, to }) {
  const has = (whole) => whole.toLowerCase().includes(text.toLowerCase());
  return mails.findLast((mail) => (text === undefined || has(mail.subject) || has(mail.text)) && (to === undefined || mail.to.some((address) => address.toLowerCase() === to.toLowerCase())));
}
