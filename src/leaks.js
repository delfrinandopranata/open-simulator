/** Keys that only a server may know, in what a browser received or an app holds, for the step `assertNoSecrets`. */

/** How many different letters a real key has at least. An example such as `sk_live_xxxxxxxx` has fewer. */
const VARIETY = 8;
const isRandom = (text) => new Set(text).size >= VARIETY;
/** In a program, names stand side by side without a gap, and some look like a key. Names have few digits, and what follows a key does not count. */
const isRandomInProgram = (text) => isRandom(text) && /\d/.test(text.slice(0, 80));

const EXAMPLE_PASSWORD = /^(pass(word)?|passwd|secret|changeme|example|your[-_]?.*|x+|\*+)$/i;
const OWN_MACHINE = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|host|hostname)$/i;

/** What a signed token says about itself. */
function claimsOf(token) {
  try {
    return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
  } catch {
    return undefined;
  }
}

/**
 * What the keys look like. `head` is what every key of a kind begins with, and all that a report may show of it.
 * Every length has an end or a class of its own letters, so that a long script is read once.
 */
const KINDS = [
  { what: 'an OpenAI key', find: /(?<head>sk-(?:proj|svcacct|admin)-)(?<key>[\w-]{40,300})/g },
  { what: 'an OpenAI key', find: /(?<head>sk-)(?<key>[A-Za-z0-9]{20}T3BlbkFJ[A-Za-z0-9]{20})/g },
  { what: 'an Anthropic key', find: /(?<head>sk-ant-(?:api|admin)\d\d-)(?<key>[\w-]{80,200})/g },
  { what: 'an OpenRouter key', find: /(?<head>sk-or-v1-)(?<key>[0-9a-f]{64})/g },
  { what: 'a Groq key', find: /(?<head>gsk_)(?<key>[A-Za-z0-9]{50,60})/g },
  { what: 'an xAI key', find: /(?<head>xai-)(?<key>[A-Za-z0-9]{70,90})/g },
  { what: 'a Hugging Face token', find: /(?<head>hf_)(?<key>[A-Za-z]{34})/g },
  { what: 'a Replicate token', find: /(?<head>r8_)(?<key>[A-Za-z0-9]{37})/g },
  { what: 'a Stripe secret key', find: /(?<head>[sr]k_(?:live|test)_)(?<key>[A-Za-z0-9]{24,250})/g },
  { what: 'a Stripe webhook secret', find: /(?<head>whsec_)(?<key>[A-Za-z0-9+/]{32,64})/g },
  { what: 'a Supabase secret key', find: /(?<head>sb_secret_)(?<key>[\w-]{20,80})/g },
  { what: 'a Supabase service_role key', find: /(?<head>ey)(?<key>J[\w-]{10,500}\.eyJ[\w-]{10,2000}\.[\w-]{20,500})/g, fits: ({ text }) => claimsOf(text)?.role === 'service_role' },
  { what: 'a GitHub token', find: /(?<head>gh[pousr]_)(?<key>[A-Za-z0-9]{36,250})/g },
  { what: 'a GitHub token', find: /(?<head>github_pat_)(?<key>\w{82})/g },
  { what: 'a GitLab token', find: /(?<head>glpat-)(?<key>[\w-]{20,60})/g },
  { what: 'an npm token', find: /(?<head>npm_)(?<key>[A-Za-z0-9]{36})/g },
  { what: 'a Slack token', find: /(?<head>xox[abposr]-)(?<key>\d{8,15}-[\w-]{20,200})/g },
  { what: 'a Slack webhook', find: /(?<head>hooks\.slack\.com\/services\/)(?<key>T\w{6,14}\/B\w{6,14}\/\w{20,30})/g },
  { what: 'a Discord webhook', find: /(?<head>discord(?:app)?\.com\/api\/webhooks\/)(?<key>\d{15,22}\/[\w-]{60,80})/g },
  { what: 'a Telegram bot token', find: /(?<head>)(?<key>\d{8,10}:AA[\w-]{33})/g },
  { what: 'a SendGrid key', find: /(?<head>SG\.)(?<key>[\w-]{22}\.[\w-]{43})/g },
  { what: 'a Resend key', find: /(?<head>re_)(?<key>[A-Za-z0-9]{8}_[A-Za-z0-9]{24})/g },
  { what: 'a Shopify token', find: /(?<head>shp(?:at|ca|pa|ss)_)(?<key>[0-9a-fA-F]{32})/g },
  // The id alone also stands in links to files that are meant to be public. Only the secret beside it opens the account.
  { what: 'an AWS key with its secret', find: /(?<head>AKIA)(?<key>[A-Z0-9]{16})/g, fits: ({ after }) => [...after.matchAll(/["'`]([A-Za-z0-9/+]{40})["'`]/g)].some(([, s]) => /[a-z]/.test(s) && /[A-Z]/.test(s) && /\d/.test(s)) },
  // Libraries hold the first line alone, to read such files.
  { what: 'a private key', find: /(?<head>-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----)(?:\\r|\\n|\s){0,4}(?<key>[A-Za-z0-9+/]{40,80})/g },
  {
    what: 'a database password',
    find: /(?<head>(?:postgres|postgresql|mysql|mariadb|mongodb|mongodb\+srv|redis|rediss|amqp|amqps):\/\/)[^\s:/@"'`<>{}$\\]{0,80}:(?<key>[^\s/@"'`<>{}$\\]{6,120})@(?<host>[\w.-]{1,200})/g,
    varied: false,
    fits: ({ key, host }) => !EXAMPLE_PASSWORD.test(key) && !OWN_MACHINE.test(host),
  },
];

const BESIDE = 300;

/** The name that a key has in a script or an answer, such as `OPENAI_KEY` in `OPENAI_KEY:"sk-..."`. */
const nameBefore = (text) => /([\w$-]{2,60})["'`]?\s{0,4}[:=]\s{0,4}["'`]$/.exec(text)?.[1];

/**
 * The secret keys in a text, each once, with what it is, how it begins and the name before it.
 * The key itself is in `key`, to tell two apart. Nothing may show it.
 * With `packed`, the text is that of a program, where a key can stand right behind another word.
 */
export function secretsIn(text, { packed = false } = {}) {
  const found = new Map();
  for (const { what, find, varied = true, fits = () => true } of KINDS) {
    for (const match of text.matchAll(find)) {
      const { head, key, host } = match.groups;
      const end = match.index + match[0].length;
      // Part of a longer word, such as a line of a picture written as text.
      if (!packed && /[\w-]/.test(text[match.index - 1] ?? '') && /^\w/.test(match[0])) continue;
      if (varied && !(packed ? isRandomInProgram : isRandom)(key)) continue;
      if (found.has(match[0]) || !fits({ text: match[0], key, host, after: text.slice(end, end + BESIDE) })) continue;
      found.set(match[0], { what, head, key: match[0], name: nameBefore(text.slice(Math.max(0, match.index - 80), match.index)) });
    }
  }
  return [...found.values()];
}
