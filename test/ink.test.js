import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readNodes, wordsOnScreen } from '../src/drivers/android.js';
import { paleInk, readInk } from '../src/drivers/ink.js';

const WHITE = [255, 255, 255];
const rgb = (hex) => [0, 2, 4].map((i) => Number.parseInt(hex.slice(i + 1, i + 3), 16));

/** A picture to draw on, 400 by 200. */
function draw() {
  const picture = { width: 400, height: 200, pixels: Buffer.alloc(400 * 200 * 3, 255) };
  const rect = (x, y, width, height, color) => {
    for (let row = y; row < y + height; row++) for (let col = x; col < x + width; col++) picture.pixels.set(typeof color === 'function' ? color(col, row) : color, (row * 400 + col) * 3);
  };
  /** Letters as high as an "l", with the soft edges that a phone draws. */
  const words = (x, y, count, height, ink, ground = WHITE) => {
    const soft = ink.map((v, i) => Math.round((v + ground[i]) / 2));
    for (let i = 0; i < count; i++) {
      rect(x + i * 12, y, 5, height, soft);
      rect(x + i * 12 + 1, y, 3, height, ink);
    }
  };
  return { picture, rect, words };
}
const box = { x: 0, y: 0, width: 200, height: 60 };
const GREY = rgb('#999999');

test('both colors of words are read from a picture', () => {
  const { picture, words } = draw();
  words(20, 20, 6, 20, GREY);
  const { ink, ground, size } = readInk(picture, box, 'little');
  assert.deepEqual([ink, ground], [GREY, WHITE]);
  assert.equal(Math.round(size), 27);
});

test('the page around a button, the frame and the line of a field, and an icon are not taken for words', () => {
  const blue = rgb('#1a73e8');
  const pale = rgb('#8ab4f8');
  const button = draw();
  button.rect(0, 0, 200, 60, blue);
  for (const [x, y] of [[0, 0], [190, 0], [0, 50], [190, 50]]) button.rect(x, y, 10, 10, WHITE);
  button.words(40, 20, 6, 20, pale, blue);
  assert.deepEqual(readInk(button.picture, box, 'little').ink, pale);

  const field = draw();
  field.rect(4, 4, 192, 1, [0, 0, 0]);
  field.rect(4, 55, 192, 1, [0, 0, 0]);
  field.rect(4, 4, 1, 52, [0, 0, 0]);
  field.rect(195, 4, 1, 52, [0, 0, 0]);
  field.words(20, 20, 6, 20, GREY);
  assert.deepEqual(readInk(field.picture, box, 'little').ink, GREY);

  const line = draw();
  line.rect(4, 55, 192, 2, [0, 0, 0]);
  line.rect(6, 20, 20, 20, [98, 0, 238]);
  line.words(40, 20, 6, 20, GREY);
  assert.deepEqual(readInk(line.picture, box, 'little').ink, GREY);
});

test('words on a gradient, and one letter beside an icon, cannot be judged', () => {
  const sky = draw();
  sky.rect(0, 0, 200, 60, (x) => [255 - x, 0, x]);
  sky.words(20, 20, 6, 20, GREY);
  assert.equal(readInk(sky.picture, box, 'little'), undefined);
  const icon = draw();
  icon.rect(6, 20, 20, 20, [98, 0, 238]);
  icon.words(40, 20, 1, 20, GREY);
  assert.equal(readInk(icon.picture, box, 'l'), undefined);
  assert.equal(readInk(draw().picture, box, 'gone'), undefined);
});

test('in a line of settings the paler of two colors counts, and an icon with a name is not taken for words', () => {
  const { picture, words } = draw();
  words(10, 20, 6, 20, [0, 0, 0]);
  words(120, 20, 4, 20, GREY);
  const row = { ...box, width: 200 };
  assert.deepEqual(readInk(picture, row, 'little, 26.5', { isRow: true }).ink, GREY);
  assert.deepEqual(readInk(picture, row, 'little, 26.5').ink, [0, 0, 0]);
  const icon = draw();
  icon.rect(20, 20, 20, 20, GREY);
  assert.equal(readInk(icon.picture, box, 'Back'), undefined);
});

test('pale words are found by the rules of WCAG, and large ones need less', () => {
  const { picture, words } = draw();
  words(20, 10, 6, 20, GREY);
  words(20, 60, 6, 48, rgb('#949494'));
  words(220, 10, 6, 20, rgb('#767676'));
  words(220, 60, 6, 10, GREY);
  const texts = [
    { text: 'little', box: { x: 10, y: 5, width: 90, height: 30 } },
    { text: 'large', box: { x: 10, y: 55, width: 90, height: 60 } },
    { text: 'fine', box: { x: 210, y: 5, width: 90, height: 30 } },
    { text: 'tiny', box: { x: 210, y: 55, width: 90, height: 30 } }, // too small to show its full color
  ];
  assert.deepEqual(paleInk(picture, texts, { unit: 2 }), {
    found: [{ text: 'little', ratio: 2.84, needs: 4.5, words: '#999999', ground: '#ffffff', at: { x: 55, y: 20 } }],
    unclear: 1,
  });
  // 18 units, as in a usual Android field, is not large yet.
  const field = draw();
  field.words(20, 9, 6, 42, rgb('#e6e6e6')); // the letters begin and end within a pixel
  field.words(20, 10, 6, 40, GREY);
  assert.equal(paleInk(field.picture, [{ text: 'little', box: { x: 10, y: 5, width: 90, height: 50 } }], { unit: 3 }).found[0].needs, 4.5);
  assert.equal(paleInk(field.picture, [{ text: 'little', box: { x: 10, y: 5, width: 90, height: 50 } }], { unit: 2.8 }).found[0].needs, 3);
  const halved = texts.map(({ text, box: b }) => ({ text, box: { x: b.x / 2, y: b.y / 2, width: b.width / 2, height: b.height / 2 } }));
  assert.equal(paleInk(picture, halved, { unit: 2, scale: 2 }).found[0].text, 'little');
});

test('of an Android screen, only words count that a person can read there', () => {
  const node = (attrs, inside = '') => `<node ${Object.entries({ class: 'android.widget.TextView', enabled: 'true', ...attrs }).map(([k, v]) => `${k}="${v}"`).join(' ')}>${inside}</node>`;
  const xml = node({ class: 'android.widget.FrameLayout', bounds: '[0,0][1000,2000]' }, [
    node({ text: 'Read me', bounds: '[0,0][200,50]' }),
    node({ text: '', hint: 'Your name', class: 'android.widget.EditText', bounds: '[0,100][200,150]' }),
    node({ text: '•••', password: 'true', bounds: '[0,200][200,250]' }),
    node({ text: 'Sold out', enabled: 'false', bounds: '[0,300][200,350]' }),
    node({ text: '', 'content-desc': 'Cart', bounds: '[0,400][200,450]' }),
    node({ text: 'Under', bounds: '[0,500][200,550]' }),
    node({ text: 'Over', clickable: 'true', bounds: '[100,500][300,550]' }),
    node({ class: 'android.webkit.WebView', bounds: '[0,600][1000,700]' }, node({ text: 'A page', bounds: '[0,600][200,650]' })),
    node({ class: 'android.widget.ScrollView', scrollable: 'true', bounds: '[0,800][1000,1000]' }, node({ text: 'Cut', bounds: '[0,800][200,850]' }) + node({ text: 'Whole', bounds: '[10,860][200,900]' })),
    node({ clickable: 'true', class: 'android.view.View', bounds: '[0,1100][300,1200]' }, node({ text: 'Buy', bounds: '[50,1110][200,1190]' })),
  ].join(''));
  assert.deepEqual(wordsOnScreen(readNodes(xml)).map((e) => e.text), ['Read me', 'Your name', 'Whole', 'Buy']);
  assert.deepEqual(wordsOnScreen(readNodes(xml), (n) => n.box.y > 1000).map((e) => e.text), ['Read me', 'Your name', 'Whole']);
});
