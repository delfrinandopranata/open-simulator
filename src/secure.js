/** What makes it easy to take over an account or to read along, as far as an open page shows it, for the step `assertSecure`. */

/** Cookies that say who is signed in. Their names are written in many ways: `connect.sid`, `PHPSESSID`, `accessToken`, `next-auth.session-token`. */
const SIGNED_IN = /(^|[_.\-\s])(sess|session|sessid|sessionid|sid|auth|authorization|jwt|token|remember|phpsessid|jsessionid)([_.\-\s]|$)/i;
/** Those that scripts have to read, that Supabase's own code writes in the browser, and those of services that count visits. */
const FOR_SCRIPTS = /csrf|xsrf|consent|analytics|^sb-.+-auth-token|^_(hj|ga|gid|gcl|pk|cs|sctr|scid|ym|uet|cl)|^(ajs|amp|mp|ph|fs|hubspot)_/i;
/** Too short to be a secret, such as `auth=1`. */
const MIN_SECRET = 12;
const MAX_LINES = 5;

const isSignIn = ({ name, value }) => value.length >= MIN_SECRET && !FOR_SCRIPTS.test(name) && SIGNED_IN.test(name.replace(/([a-z])([A-Z])/g, '$1_$2'));
const place = (address) => address.split(/[?#]/)[0].slice(0, 120);
const isPlain = (address) => /^(http|ws):/i.test(address);

/** Says whether other sites may show this page in a frame, by the headers of its answer. */
function isFramed(headers) {
  const rules = (headers['content-security-policy'] ?? '').split(/[;,]/).map((rule) => rule.trim().toLowerCase());
  const who = rules.find((rule) => rule.startsWith('frame-ancestors'));
  if (who) return /\s(\*|https?:)(\s|$)/.test(who);
  return !/^\s*(deny|sameorigin)\b/i.test(headers['x-frame-options'] ?? '');
}

/**
 * One line for each problem. `cookies` are those that the page sends, `asked` the addresses of all requests so far,
 * `parts` those that the page itself names, `forms` where its forms send to, and `isLocal` tells those of this computer.
 */
export function judgeSecure({ page, headers, cookies, asked, parts, forms, hasPassword }, { isLocal }) {
  const problems = [];
  const isOut = (address) => URL.canParse(address) && isPlain(address) && !isLocal(address);
  const atHome = isLocal(page);
  if (isOut(page)) problems.push(`the page came over http://${hasPassword ? ', and asks for a password' : ''}. Everybody on the way can read and change it. Use https://`);

  for (const cookie of cookies.filter(isSignIn)) {
    const lacks = [];
    if (!cookie.httpOnly) lacks.push('HttpOnly, so that any script in the page can read and send it on');
    if (!cookie.secure && !atHome) lacks.push('Secure, so that it can travel over http:// too');
    if (lacks.length) problems.push(`the cookie ${cookie.name} looks like a sign-in and lacks ${lacks.join(', and ')}`);
    // Only such a cookie goes along when another site shows the page in a frame.
    if (cookie.sameSite === 'None' && !atHome && headers && isFramed(headers)) {
      problems.push(`other sites can show this page in a frame, signed in by the cookie ${cookie.name}, and make people tap what they do not see. Send the header Content-Security-Policy: frame-ancestors 'self'`);
    }
  }

  const passwords = new Set();
  for (const address of [...asked, page]) {
    if (!URL.canParse(address)) continue;
    for (const [name, value] of new URL(address).searchParams) if (value && /^(password|passwd|passwort|pwd|pass)$/i.test(name)) passwords.add(`a password stands in an address, as ${name} in ${place(address)}. Servers write addresses into their logs. Send it with POST`);
  }
  problems.push(...passwords);

  if (!isPlain(page)) {
    const plain = [...new Set([...parts, ...asked].filter(isOut).map(place))];
    for (const address of plain.slice(0, MAX_LINES)) problems.push(`the page loads ${address} without encryption. Browsers block that or warn about it. Use https://`);
    if (plain.length > MAX_LINES) problems.push(`the page loads ${plain.length - MAX_LINES} more without encryption`);
  }
  for (const address of new Set(forms.filter(isOut).map(place))) problems.push(`a form sends what people write to ${address} without encryption. Use https://`);
  return problems;
}
