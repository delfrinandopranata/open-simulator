import assert from 'node:assert/strict';
import { test } from 'node:test';
import { around, slipIn, slipsOn } from '../src/slips.js';

test('what a program left in a text is found', () => {
  const found = {
    undefined: 'undefined', 'Hello undefined!': 'undefined', 'undefined undefined': 'undefined', '$undefined': 'undefined', null: 'null', 'Hello null': 'null', '$null': '$null', 'null null': 'null null', 'Price: null': ': null',
    'Total: $NaN': 'NaN', 'NaN%': 'NaN', NaNpx: undefined, '$Infinity': '$Infinity', 'Infinity %': 'Infinity %', 'Joined Invalid Date': 'Invalid Date',
    'From [object Object]': '[object Object]', 'function String() { [native code] }': '{ [native code] }', 'com.example.shop.User@1a2b3c4d': 'com.example.shop.User@1a2b3c4d',
    'User(id=7, name=Ann)': 'User(id=7, name=Ann)', 'Hello Optional("Ann")': 'Optional("Ann")', "Instance of 'User'": "Instance of 'User'", '<shop.User object at 0x7f3a>': '<shop.User object at 0x7f3a>',
    'Hi {{ user.name }}': '{{ user.name }}', 'Hi ${name}': '${name}', 'Hi {name}': '{name}', '{0} items': '{0}', '{count, plural, one {# item} other {# items}}': '{count, plural', 'Hi %s,': '%s', 'Hi %1$s': '%1$s', 'Hi %@': '%@', 'Hi %(name)s': '%(name)s', 'Hi %{name}': '%{name}', '<%= title %>': '<%= title %>',
    'checkout.title': 'checkout.title', 'home.hero.welcome_message': 'home.hero.welcome_message', 'cart.submitButton': 'cart.submitButton', 'CHECKOUT.PAY_BUTTON': 'CHECKOUT.PAY_BUTTON', 'translation missing: en.cart': 'translation missing: en.cart', '@string/app_name': '@string/app_name',
    'CafÃ© Rio': 'CafÃ©', 'Donâ€™t': 'Donâ€™t', 'Â£5': 'Â£', 'Caf\ufffd': '\ufffd', 'Tea &amp; milk': '&amp;', 'It&#39;s': '&#39;', 'One<br>two': '<br>', '<b>Now</b>': '<b>', 'Lorem ipsum dolor': 'Lorem ipsum',
  };
  for (const [text, part] of Object.entries(found)) assert.equal(slipIn(text)?.part, part, text);
});

test('what people write is left alone', () => {
  const fine = [
    'Behaviour is undefined here', 'An undefined value', 'undefined behaviour', 'non-null', 'The field is null', 'The answer must not be null.', 'Temperaturen unter null', 'null Toleranz', 'Annullieren', 'Nan', 'Naan 3', 'To Infinity and beyond', 'Infinity', 'Invalid date',
    'ann@example.com', 'Ann.Lee@example.com', 'Ann (id=7)', 'Optional (you can skip it)', '100%', '50 % des', '20 %d', '5 %s', '100 %', 'GET /users/{id}', '{7}', '{ }', 'a < b and c > d', 'I <3 you', 'AT&T', 'R&D; more',
    'example.com', 'docs.example.com', 'report.pdf', 'package.json', 'com.example.app', 'v1.2.3', 'e.g. this', 'user.name', 'Read more.message', 'São Paulo', 'MAÇÃ', '«MAÇÃ»', 'MANHÃ…', '“AMANHÃ”', 'château', 'Âge', 'CAFÉ £5', '•••', '',
  ];
  for (const text of fine) assert.equal(slipIn(text), undefined, text);
  assert.equal(slipIn('bubble.left.and.text', { role: 'Image' }), undefined); // a symbol of Apple's
  assert.equal(slipIn('Dear {{name}}', { isField: true }), undefined);
  assert.equal(slipIn('null', { isField: true }).part, 'null');
});

test('on a phone, a row does not repeat its words, and what is covered or empty does not count', async () => {
  const e = (text, y, more) => ({ text, role: 'TextView', x: 0, y, width: 100, height: 20, ...more });
  const elements = [e('Ann, undefined', 0, { height: 60 }), e('Ann', 0), e('undefined', 30), e('NaN', 100), e('NaN', 130), e('[object Object]', 200, { coveredBy: 'a bar' }), e('{{hint}}', 230, { unseen: true }), e('null', 260, { role: 'EditText' }), e('%s', 290, { role: 'EditText' })];
  const slips = await slipsOn({ elements: async () => elements });
  assert.deepEqual(slips.map(({ text, at, more }) => [text, at.y, more]), [['undefined', 40, 0], ['NaN', 110, 1], ['null', 270, 0]]);
});

test('a long text is cut around what is wrong', () => {
  assert.equal(around('Hello undefined', 'undefined'), 'Hello undefined');
  const cut = around(`${'a'.repeat(200)} undefined ${'b'.repeat(200)}`, 'undefined');
  assert.match(cut, /^\.\.\.a+ undefined b+\.\.\.$/);
  assert.equal(cut.length, 86);
});
