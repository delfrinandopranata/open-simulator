/** Run in the page, for `assertHidesPlace` and `assertUpright`, so they bring all that they need. */

/** A photo as a JPEG, in base64. It looks different each time, because servers can name a picture after what it shows. */
export function takePhoto() {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 900;
  const draw = canvas.getContext('2d');
  const tone = Math.floor(Math.random() * 360);
  for (let i = 0; i < 48; i++) {
    draw.fillStyle = `hsl(${(tone + i * 5 + Math.random() * 40) % 360} 60% ${40 + Math.random() * 30}%)`;
    draw.fillRect((i % 8) * 150, Math.floor(i / 8) * 150, 150, 150);
  }
  return canvas.toDataURL('image/jpeg', 0.9).split(',')[1];
}

/**
 * A photo as a phone that is held upright stores it, as a JPEG in base64: lying on its side, and to be turned a quarter to the right. Then it is red at the
 * top left, green at the top right, yellow at the bottom right and blue at the bottom left.
 */
export function takeLyingPhoto() {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 900;
  const draw = canvas.getContext('2d');
  const shade = () => Math.floor(Math.random() * 40);
  for (const [x, y, r, g, b] of [[0, 0, 0, 160, 0], [600, 0, 215, 215, 0], [0, 450, 215, 0, 0], [600, 450, 0, 0, 215]]) {
    draw.fillStyle = `rgb(${r + shade()} ${g + shade()} ${b + shade()})`;
    draw.fillRect(x, y, 600, 450);
  }
  return canvas.toDataURL('image/jpeg', 0.9).split(',')[1];
}

/** How many quarters to the right this picture is turned, if it is the photo from above, as browsers show it. Nothing if it is another one. */
export async function quartersOf(base64) {
  const bytes = Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0));
  const picture = await createImageBitmap(new Blob([bytes])).catch(() => undefined);
  if (!picture) return undefined;
  const canvas = document.createElement('canvas');
  canvas.width = 40;
  canvas.height = 40;
  const draw = canvas.getContext('2d');
  draw.drawImage(picture, 0, 0, 40, 40);
  const colorAt = (x, y) => {
    const [r, g, b] = draw.getImageData(x, y, 1, 1).data;
    if (b > 120 && r < 110 && g < 110) return 'blue';
    if (b > 110) return undefined;
    if (r > 150) return g > 150 ? 'yellow' : g < 110 ? 'red' : undefined;
    return g > 110 && r < 110 ? 'green' : undefined;
  };
  const around = [[10, 10], [30, 10], [30, 30], [10, 30]].map(([x, y]) => colorAt(x, y));
  const upright = ['red', 'green', 'yellow', 'blue'];
  return [0, 1, 2, 3].find((n) => upright.every((color, i) => around[(i + n) % 4] === color));
}

/** The addresses of all pictures on the page, and of links that lead to one. */
export function pictureAddresses() {
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const found = new Set();
  const add = (address) => {
    try {
      const url = new URL(address, document.baseURI);
      if (/^https?:$/.test(url.protocol)) found.add(url.href.split('#')[0]);
    } catch { /* no address */ }
  };
  for (const el of within(document)) {
    if (el.matches('img')) {
      add(el.currentSrc || el.src);
      // The largest one of a list is the closest to the original.
      for (const one of el.srcset.split(/,\s+/)) if (one.trim()) add(one.trim().split(/\s+/)[0]);
    }
    if (el.localName === 'image' && el.href?.baseVal) add(el.href.baseVal);
    if (el.matches('a[href]') && (el.hasAttribute('download') || el.querySelector('img') || /\.(jpe?g|png|webp|avif|heic)$/i.test(el.pathname))) add(el.href);
    const behind = getComputedStyle(el).backgroundImage;
    for (const [, address] of behind.matchAll(/url\("([^"]+)"\)/g)) add(address);
  }
  return [...found];
}
