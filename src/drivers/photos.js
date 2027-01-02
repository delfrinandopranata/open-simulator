/** Run in the page, for `assertHidesPlace`, so they bring all that they need. */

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
