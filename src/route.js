// A way over the earth that a simulated phone goes along, at an even speed.

const UNITS = { 'km/h': 1 / 3.6, 'm/s': 1, mph: 0.44704 };
const EARTH = 6_371_000; // meters from the middle
const radians = (degrees) => (degrees * Math.PI) / 180;

/** The meters per second in a text such as `50 km/h`, or undefined for anything else. */
export function speedOf(text) {
  const [, count, unit] = /^\s*(\d+(?:\.\d+)?)\s*(km\/h|m\/s|mph)\s*$/i.exec(text) ?? [];
  return count * UNITS[unit?.toLowerCase()] || undefined;
}

/** A place from `-6.2, 106.8`, a list of the two or an object. Undefined for what is on no map. */
export function placeOf(value) {
  const parts = typeof value === 'string' ? value.split(',').map((part) => (part.trim() ? Number(part) : NaN)) : Array.isArray(value) ? value : [value?.latitude, value?.longitude];
  const [latitude, longitude] = parts;
  const within = (v, limit) => Number.isFinite(v) && Math.abs(v) <= limit;
  return parts.length === 2 && within(latitude, 90) && within(longitude, 180) ? { latitude, longitude } : undefined;
}

/** The degrees to go east. Fiji and Samoa are close, although one has 178 and the other -172. */
const eastward = (from, to) => ((((to.longitude - from.longitude + 180) % 360) + 360) % 360) - 180;

function metersBetween(from, to) {
  const [down, across] = [radians(to.latitude - from.latitude), radians(eastward(from, to))];
  const h = Math.sin(down / 2) ** 2 + Math.cos(radians(from.latitude)) * Math.cos(radians(to.latitude)) * Math.sin(across / 2) ** 2;
  return 2 * EARTH * Math.asin(Math.min(Math.sqrt(h), 1));
}

export const lengthOf = (route) => route.slice(1).reduce((sum, place, i) => sum + metersBetween(route[i], place), 0);

/** Where someone is who went so many meters along the route. */
export function placeAfter(route, meters) {
  let left = meters;
  for (let i = 1; i < route.length; i++) {
    const [from, to] = [route[i - 1], route[i]];
    const length = metersBetween(from, to);
    if (left < length) {
      const share = left / length;
      const longitude = from.longitude + eastward(from, to) * share;
      const round = (v) => Number(v.toFixed(6)); // to about 10 centimeters
      return { latitude: round(from.latitude + (to.latitude - from.latitude) * share), longitude: round(longitude > 180 ? longitude - 360 : longitude < -180 ? longitude + 360 : longitude) };
    }
    left -= length;
  }
  return route.at(-1);
}
