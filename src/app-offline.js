/** What an Android app does when a button needs the connection and it is gone, for `assertHandlesErrors` with `tap`. */

import { seen } from './elements.js';
import { LOADING, mostSaid } from './failures.js';
import { lost } from './keeps.js';
import { onScreen } from './translated.js';

/** How long the app has to say something, and how long the screen has to stay the same before that counts, in milliseconds. */
export const ANSWER_TIME = 15_000;
const QUIET_TIME = 1_500;

const keyOf = (text) => seen(text).replace(/\p{N}+/gu, '0');
/** What a button or a line says while the app still tries. */
const BUSY = /^(sending|saving|submitting|uploading|connecting|signing in|processing|mengirim|menyimpan|menghubungkan|memproses|wird gesendet|speichern|senden|envoi|enviando|guardando)\b.{0,30}(\.\.\.|…)$/i;
const isBusy = (text) => LOADING.test(text) || BUSY.test(text);
/** Words by which people learn that it did not work, or why. */
const TOLD = /\b(errors?|fail(ed|ure|s)?|sorry|try again|retry|went wrong|(could|can|did|was|were)(n['’]t| ?not)|unable|unavailable|offline|no (internet|network|connection)|not connected|(internet|network|connection)|later|gagal|maaf|coba lagi|koneksi|jaringan|tidak (ada|dapat|bisa|terhubung)|fehler\w*|erneut|verbindung|keine|nicht|erreur|réessayer|connexion|réseau|conexión|reintentar|sin|conexão|connessione|riprova|errore)\b|オフライン|接続|通信|エラー|失敗|网络|網路|连接|失败|오류|연결|네트워크|интернет|ошибк|соединени|подключени|خطأ|اتصال/iu;
/** What a library says to the programmer. */
const RAW = /[a-z](Exception|Error)\b|[Uu]nable to resolve host|[Ff]ailed host lookup|\b(java|javax|okhttp3|retrofit2|android|kotlin|io)\.\w+\.|\bE(CONN|NET|HOST|AI_)[A-Z]+\b|\bERR_[A-Z_]+|\berrno\b|[Ff]ailed to connect to \/|[Nn]etwork request failed/;

const spinners = (elements) => elements.filter((e) => /ProgressBar$/.test(e.role) && e.width > 0 && e.height > 0).length;
const textsOf = (elements) => onScreen(elements).map((e) => seen(e.text));

/** Collects what is new on the screen, look by look. `before` is the screen while the connection was there, `toasts` the message over it. */
export function listen(before, toasts = []) {
  const known = new Set([...textsOf(before), ...toasts.map((e) => e.text)].map(keyOf));
  const said = [];
  let shown;
  let since = 0;
  let last = before;
  return {
    said,
    /** One look at the time `now`. Tells whether the app has come to rest. */
    look(elements, toasts, now) {
      const texts = [...textsOf(elements), ...toasts.map((e) => seen(e.text))];
      for (const text of texts) {
        if (known.has(keyOf(text)) || isBusy(text)) continue;
        known.add(keyOf(text));
        said.push(text);
      }
      const all = texts.map(keyOf).join('\n');
      if (all !== shown) since = now;
      shown = all;
      last = elements;
      return now - since >= QUIET_TIME;
    },
    loads: () => spinners(last) > spinners(before) || textsOf(last).some((text) => isBusy(text) && !textsOf(before).some((old) => keyOf(old) === keyOf(text))),
    last: () => last,
  };
}

/** What is wrong, as a list of lines, once the app rests or its time is over. `quote` writes a text of the screen as the report may show it. */
export function judgeOffline({ before, after, said, loads, isOff }, quote) {
  const problems = [];
  const raw = said.find((text) => RAW.test(text));
  if (raw) problems.push(`people read ${quote(raw)}, which only a programmer understands`);
  if (loads) problems.push(`the app goes on loading for more than ${ANSWER_TIME / 1000} seconds`);
  else if (!said.length) problems.push('the app does not say that it did not work');
  const gone = lost(before, after);
  if (gone[0]?.kind === 'screen') {
    // A dialog or a page about the lost connection hides the rest, which is right.
    if (said.length && !loads && !raw && !said.some((text) => TOLD.test(text))) problems.push(`the app goes on to another screen as if it had worked: ${quote(mostSaid(said))}`);
    return problems;
  }
  // Fields for passwords are emptied on purpose.
  const names = gone.filter(({ text }) => text).map(({ text }) => quote(text));
  if (names.length) problems.push(`people have to fill in ${names.slice(0, 5).join(', ')}${names.length > 5 ? ` and ${names.length - 5} more` : ''} again`);
  if (isOff && !loads) problems.push('the button stays switched off, so nobody can try again');
  return problems;
}

/** The line that most likely tells people about the lost connection. */
export const toldBy = (said) => said.find((text) => TOLD.test(text)) ?? mostSaid(said);
