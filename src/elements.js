/**
 * Every driver reports the screen as a flat list of
 * `{text, id, role, x, y, width, height}` in the units its own taps use.
 */
export function findElement(elements, { text, id }) {
  const candidates = elements.filter((e) => e.width > 0 && e.height > 0 && (!id || matchesId(e.id, id)));
  if (!text) return candidates[0];
  const want = text.trim().toLowerCase();
  const label = (e) => e.text.trim().toLowerCase();
  const smallest = (list) => list.sort((a, b) => a.width * a.height - b.width * b.height)[0];
  return (
    smallest(candidates.filter((e) => label(e) === want)) ?? smallest(candidates.filter((e) => label(e).includes(want)))
  );
}

// Android ids look like `com.example:id/login`; accept the short form too.
const matchesId = (actual, wanted) => actual === wanted || Boolean(actual?.endsWith(`:id/${wanted}`));

export const center = (e) => ({ x: Math.round(e.x + e.width / 2), y: Math.round(e.y + e.height / 2) });

export function formatElements(elements) {
  return elements
    .filter((e) => (e.text || e.id) && e.width > 0 && e.height > 0)
    .map((e) => {
      const { x, y } = center(e);
      return `${e.role || 'element'} ${JSON.stringify(e.text)}${e.id ? ` id=${e.id}` : ''} @${x},${y}`;
    })
    .join('\n');
}

/** Start and end of a swipe that moves the finger in `direction`. */
export function swipePoints({ width, height }, direction) {
  const at = (fx, fy) => ({ x: Math.round(width * fx), y: Math.round(height * fy) });
  return {
    up: [at(0.5, 0.75), at(0.5, 0.25)],
    down: [at(0.5, 0.25), at(0.5, 0.75)],
    left: [at(0.85, 0.5), at(0.15, 0.5)],
    right: [at(0.15, 0.5), at(0.85, 0.5)],
  }[direction];
}
