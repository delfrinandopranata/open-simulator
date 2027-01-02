/** What the page behind a link in a mail says, for the step `assertMailLink`. */

const THING = String.raw`(?:link|token|url|code|invitation|invite|request|einladung|tautan|kode|undangan|lien|jeton|invitation|enlace|código|invitación)`;
const OVER = String.raw`(?:expired|invalid|not valid|no longer valid|isn['’]t valid|already (?:been )?(?:used|accepted|redeemed)|been used|abgelaufen|ungültig|nicht mehr gültig|bereits (?:benutzt|verwendet)|kedaluwarsa|kadaluarsa|tidak (?:berlaku|valid)|sudah (?:digunakan|dipakai)|expirée?|invalide|n['’]est plus valide|déjà (?:été )?utilisée?|caducad[oa]|expirad[oa]|no es válid[oa]|ya (?:se ha |ha sido )?(?:usado|utilizad[oa]))`;
const USED_UP = new RegExp(String.raw`(?<!\p{L})(?:${THING}(?!\p{L}).{0,60}?(?<!\p{L})${OVER}|${OVER}(?!\p{L}).{0,30}?(?<!\p{L})${THING})(?!\p{L})`, 'iu');
/** Pages also say what to do in case of it: "If the link has expired, ask for a new one". */
const IN_CASE = /^(if|in case|when|should|wenn|falls|jika|kalau|si|en caso)(?!\p{L})/iu;
const NEGATED = /(?<!\p{L})(never|does not|doesn['’]t|cannot|can['’]t) expire/iu;
/** What the address holds where a service leads back with an error, such as `#error=access_denied&error_code=otp_expired`. */
const IN_ADDRESS = /[?#&](error(?:_code|_description)?)=([^&#]{1,80})/i;
const LEFT = /(?<!\p{L})(you (?:have been|are now|were|are|have)|you['’]ve been|successfully|sie (?:wurden|haben sich)|anda (?:telah|sudah)|kamu (?:telah|sudah)|vous (?:avez été|êtes)|te has|se ha).{0,40}?(unsubscribed|opted out|removed from|no longer subscribed|abgemeldet|berhenti berlangganan|désabonnée?|désinscrite?|dado de baja)(?!\p{L})/iu;

const sentences = (lines) => lines.flatMap((line) => line.split(/(?<=[.!?。])\s+/)).map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean);

/** Why this page is not what the link promised, as the end of a sentence, or undefined. */
export function saysUsedUp({ error, status, address = '', lines = [] }) {
  if (error) return `does not load: ${error}`;
  const said = sentences(lines).find((line) => !IN_CASE.test(line) && !NEGATED.test(line) && USED_UP.test(line));
  if (said) return `says "${said}"`;
  const inAddress = IN_ADDRESS.exec(address);
  if (inAddress) return `has ${inAddress[1]}=${inAddress[2]} in its address`;
  return status >= 400 ? `comes with the status ${status}` : undefined;
}

/** The words that say that somebody gets no more mails from now on, or undefined. */
export const saysUnsubscribed = (lines) => sentences(lines).find((line) => !IN_CASE.test(line) && !/\?$/.test(line) && LEFT.test(line));

/** Runs in a page: the texts of this HTML, without loading anything that it names. */
export function textsIn(html) {
  const read = new DOMParser().parseFromString(html, 'text/html');
  for (const el of read.querySelectorAll('script, style, template, noscript, [hidden]')) el.remove();
  for (const el of read.querySelectorAll('p, div, h1, h2, h3, h4, li, td, th, br, section, main, header, footer, button, label')) el.after('\n');
  return read.body.textContent.split('\n').filter((line) => line.trim());
}
