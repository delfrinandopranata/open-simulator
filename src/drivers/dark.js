/**
 * Runs in the page while it is asked for its dark design: what stays bright in it, the outermost box of each. Buttons,
 * pictures and small labels may be bright on purpose.
 */
export function brightParts() {
  const BRIGHT = 0.5; // of the light that white gives
  const FIELDS = 'input:not([type=checkbox], [type=radio], [type=range], [type=color], [type=hidden], [type=image], [type=submit], [type=button], [type=reset]), textarea, select';
  const MAY = 'button, summary, img, picture, video, canvas, svg, iframe, object, embed, mark, [type=submit], [type=button], [type=reset], [role=button], [role=switch], [role=tab], [role=img], [role=slider], [role=progressbar], [role=meter], progress, meter';
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const nameOf = (el) => `${el.localName}${el.id ? `#${el.id}` : el.classList[0] ? `.${el.classList[0]}` : ''}`;

  const pen = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
  /** Any CSS color as numbers. The browser itself knows how to read oklch() and the others. */
  const read = (color) => {
    pen.clearRect(0, 0, 1, 1);
    pen.fillStyle = color;
    pen.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data;
    return { rgb: [r, g, b], isSolid: a > 230 };
  };
  const light = ({ rgb }) => {
    const [r, g, b] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const hex = ({ rgb }) => `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;

  const root = document.documentElement;
  const boxes = [];
  let isTurned = false; // some pages turn all colors around with a filter, and nothing tells the colors then
  const collect = (from, outer) => {
    for (const el of from.children) {
      if (/^(script|style|template|noscript|head)$/.test(el.localName)) continue;
      const style = getComputedStyle(el);
      if (/invert/.test(style.filter)) {
        isTurned = true;
        continue;
      }
      const rect = el.getBoundingClientRect();
      const color = read(style.backgroundColor);
      const isSeen = rect.width > 0 && rect.height > 0 && (el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) ?? true);
      // A link that holds a whole card is no button.
      const mayShine = el.matches(MAY) || (el.localName === 'a' && rect.height < 100);
      let box = outer;
      // A picture or a gradient hides the color, which is often there only until it has loaded.
      if (isSeen && !mayShine && color.isSolid && style.backgroundImage === 'none' && el !== root && el !== document.body) boxes.push((box = { el, rect, color, outer }));
      if (mayShine) continue;
      collect(el, box);
      if (el.shadowRoot) collect(el.shadowRoot, box);
    }
  };
  if (/invert/.test(getComputedStyle(root).filter)) return { isTurned: true, parts: [] };
  const own = [root, document.body].filter(Boolean).map((el) => read(getComputedStyle(el).backgroundColor)).find((color) => color.isSolid);
  // Without a color of its own, a page is white unless it says that it can be dark.
  const probe = document.createElement('div');
  probe.style.cssText = 'position: fixed; width: 0; height: 0; background: Canvas !important';
  root.append(probe);
  const ground = own ?? read(getComputedStyle(probe).backgroundColor);
  probe.remove();
  collect(root, undefined);

  const area = ({ width, height }) => width * height;
  const screen = innerWidth * innerHeight;
  const covers = (top, below) => {
    const width = Math.min(top.right, below.right) - Math.max(top.left, below.left);
    const height = Math.min(top.bottom, below.bottom) - Math.max(top.top, below.top);
    return width > 0 && height > 0 && width * height > 0.9 * Math.min(area(below), screen);
  };
  const isBright = (color) => light(color) > BRIGHT;
  const isUnder = (box) => boxes.some((other) => other !== box && !isBright(other.color) && box.el.contains(other.el) && covers(other.rect, box.rect));
  const parts = [];
  const whole = { left: 0, top: 0, right: innerWidth, bottom: innerHeight, width: innerWidth, height: innerHeight };
  const isPageBright = isBright(ground) && !boxes.some((box) => !isBright(box.color) && covers(box.rect, whole));
  if (isPageBright) parts.push({ isPage: true, color: hex(ground) });
  for (const box of boxes) {
    const { el, rect, color, outer } = box;
    if (!isBright(color) || (outer ? isBright(outer.color) : isPageBright) || isUnder(box)) continue;
    const isField = el.matches(FIELDS);
    if (!isField && !(rect.width >= 100 && rect.height >= 40 && area(rect) >= screen / 100)) continue;
    // What somebody typed stays out, and the name of a field says enough.
    const text = isField ? el.ariaLabel || el.labels?.[0]?.innerText || el.placeholder : el.innerText;
    parts.push({ name: nameOf(el), text: words(text), color: hex(color), at: { x: rect.left + scrollX, y: rect.top + scrollY }, isField });
  }
  return { isTurned, parts };
}
