import assert from 'node:assert/strict';
import { test } from 'node:test';
import { secretsIn } from '../src/leaks.js';

// None of these keys is real. They are put together here, so that nobody who searches this repository takes them for real ones.
const LETTERS = 'aB3dE5gH7jK9mN1pQ2rS4tU6vW8xY0zC';
const letters = (n, from = LETTERS) => from.repeat(Math.ceil(n / from.length)).slice(0, n);
const hex = (n) => letters(n, '0a1b2c3d4e5f6789');
const token = (claims) => ['{"alg":"HS256","typ":"JWT"}', JSON.stringify(claims)].map((s) => Buffer.from(s).toString('base64url')).join('.') + `.${letters(43)}`;
const kinds = (text) => secretsIn(text).map(({ what }) => what);

const KEYS = {
  'an OpenAI key': [`sk-${'proj'}-${letters(100)}`, `sk-${letters(20)}T3Blbk${'FJ'}${letters(20)}`],
  'an Anthropic key': [`sk-ant-${'api03'}-${letters(95)}`],
  'an OpenRouter key': [`sk-or-${'v1'}-${hex(64)}`],
  'a Groq key': [`gsk${'_'}${letters(52)}`],
  'an xAI key': [`xai${'-'}${letters(80)}`],
  'a Hugging Face token': [`hf${'_'}${letters(34, 'abcdefghijKLMNOP')}`],
  'a Replicate token': [`r8${'_'}${letters(37)}`],
  'a Stripe secret key': [`sk_${'live'}_${letters(24)}`, `rk_${'live'}_${letters(99)}`, `sk_${'test'}_${letters(99)}`],
  'a Stripe webhook secret': [`whsec${'_'}${letters(32)}`],
  'a Supabase secret key': [`sb_${'secret'}_${letters(31)}`],
  'a Supabase service_role key': [token({ iss: 'supabase', role: 'service_role' })],
  'a GitHub token': [`ghp${'_'}${letters(36)}`, `github_${'pat'}_${letters(82)}`],
  'a GitLab token': [`glpat${'-'}${letters(20)}`],
  'an npm token': [`npm${'_'}${letters(36)}`],
  'a Slack token': [`xoxb${'-'}1234567890-${letters(24)}`],
  'a Slack webhook': [`https://hooks.slack${'.com'}/services/T0ABCDEFG/B0ABCDEFG/${letters(24)}`],
  'a Discord webhook': [`https://discord${'.com'}/api/webhooks/123456789012345678/${letters(68)}`],
  'a Telegram bot token': [`123456789${':'}AA${letters(33)}`],
  'a SendGrid key': [`SG${'.'}${letters(22)}.${letters(43)}`],
  'a Resend key': [`re${'_'}${letters(8)}_${letters(24)}`],
  'a Shopify token': [`shpat${'_'}${hex(32)}`],
  'an AWS key with its secret': [`AKIA${letters(16, 'ABCDEFGH23456789')}",secretAccessKey:"${letters(40)}`],
  'a private key': [`-----BEGIN ${'PRIVATE'} KEY-----\\n${letters(64)}`, `-----BEGIN RSA ${'PRIVATE'} KEY-----\n${letters(64)}`],
  'a database password': ['postgres://shop:V3ry-l0ng@db.shop.example:5432/main', 'mongodb+srv://ada:s3cr3t99@cluster0.shop.example/'],
};

test('every kind of key is found once, with its name and without the key', () => {
  for (const [what, keys] of Object.entries(KEYS)) {
    for (const key of keys) {
      const found = secretsIn(`var a={VITE_KEY:"${key}",b:1};fetch("${key}")`);
      assert.deepEqual(found.map((f) => f.what), [what], what);
      assert.equal(found[0].name, /hooks\.|discord/.test(key) ? undefined : 'VITE_KEY', what);
      assert.ok(found[0].head.length < 40 && found[0].key.startsWith(found[0].head));
    }
  }
  assert.deepEqual(kinds(Object.values(KEYS).flat().join('" "')).sort(), Object.entries(KEYS).flatMap(([what, keys]) => keys.map(() => what)).sort());
});

test('what may be public, examples and look-alikes are no secrets', () => {
  for (const text of [
    `pk_live_${letters(24)}`, `sb_publishable_${letters(31)}`, token({ iss: 'supabase', role: 'anon' }), token({ role: 'user' }),
    `AIza${letters(35)}`, // Google's keys for maps and Firebase are made to stand in pages
    `sk_${'live'}_${'x'.repeat(30)}`, `<input placeholder="sk-proj-...">`, 'sk-proj-your-key-here',
    `https://files.example/a.png?X-Amz-Credential=AKIA${letters(16, 'ABCDEFGH23456789')}%2F20261229&X-Amz-Signature=${hex(64)}`,
    'if (text.includes("-----BEGIN PRIVATE KEY-----")) read(text)',
    'postgres://user:password@db.shop.example/main', 'postgres://ada:V3ry-l0ng@localhost/main', 'redis://${user}:${password}@cache', 'https://ada:V3ry-l0ng@shop.example',
    `data:image/png;base64,${letters(40)}sk_${'live'}_${letters(24)}`,
    'class="task-project-abcdefghijklmnopqrstuvwxyz-abcdefghijklmnopqrstuvwxyz"',
  ]) assert.deepEqual(kinds(`"${text}"`), [], text);
});

test('in a program, a key is found right behind another word, and names that look like one are not', () => {
  const inProgram = (text) => secretsIn(text, { packed: true }).map(({ what }) => what);
  const random = (n) => letters(n, 'aB3dEfG7hJkLm9NpQrS2tUvWx');
  assert.deepEqual(inProgram(`getItemsk_${'live'}_${random(24)}`), ['a Stripe secret key']);
  assert.deepEqual(inProgram(`urlpostgres://shop:V3ry-l0ng@db.shop.example/main`), ['a database password']);
  for (const text of [`shf${'_'}${letters(34, 'someLongNameAnotherOne')}`, `are${'_'}useState_useCallbackUseMemoUseEffect`, `task_${'live'}_${letters(40, 'someLongNameAnotherOne')}`]) assert.deepEqual(inProgram(text), [], text);
});

test('a long text without line breaks is read quickly', () => {
  const started = Date.now();
  for (const part of ['sk-', 'eyJ', 'eyJaaaaaaaaaaaa.', 'postgres://a:', '1234567890', 'AKIA', 'a', `"AKIA${letters(16, 'ABCDEFGH23456789')}"`]) secretsIn(part.repeat(Math.ceil(2_000_000 / part.length)));
  assert.ok(Date.now() - started < 15_000, `${Date.now() - started} ms`);
});
