/** What people see whose tab was open while a new version went online, for the step `assertNewVersion`. */
import { LOADING } from './failures.js';

/** Words that tell people to load the page again. */
const AGAIN = /\b(reload|refresh|new(er)? version|has been updated|was updated|update (now|available)|neu laden|neue version|aktualisier|muat ulang|versi baru|perbarui|recharge|nouvelle version|actualizar?|recargar|nueva versi[oó]n|recarregar|nova vers[aã]o|ricarica|vernieuw|nieuwe versie)|再読み込み|刷新|새로고침/i;
/** What only the program says, such as the default page for errors of a router. */
const RAW = /dynamically imported module|importing a module script|loading (css )?chunk|unable to preload css|ChunkLoadError/i;

const fresh = (lines, ...others) => {
  const there = new Set(others.flat());
  return [...new Set(lines)].filter((line) => !there.has(line) && !LOADING.test(line));
};

/**
 * `before` is what the page showed at first, `usual` what it shows after the steps, and `now` what it shows after them when the server
 * no longer has the `parts` that they load. Gives back what is wrong, or nothing.
 */
export function judgeOldTab({ before, usual, now, parts, say = (text) => `"${text}"`, passes = () => false }) {
  const words = now.filter((line) => line.trim());
  const files = parts.length === 1 ? say(parts[0]) : `${say(parts[0])} and ${parts.length - 1} more`;
  const lost = `the server no longer has ${files}, and`;
  const lacks = fresh(usual, before, now).filter((line) => !passes(line));
  if (!words.length && usual.length) return `${lost} the page is empty`;
  const said = fresh(now, before, usual);
  const raw = said.find((line) => RAW.test(line));
  if (said.some((line) => AGAIN.test(line) && !RAW.test(line))) return undefined;
  if (raw) return `${lost} the page shows ${say(raw)}`;
  if (lacks.length) {
    if (said.length) return `${lost} the page says ${say(said[0])}, but not to load it again`;
    return now.some((line) => LOADING.test(line)) ? `${lost} the page goes on loading` : `${lost} nothing happens. ${say(lacks[0])} does not come, and nobody learns why`;
  }
  // The texts can be there without the design.
  const styles = parts.filter((name) => name.endsWith('.css'));
  return styles.length ? `the server no longer has ${say(styles[0])}, and the page goes on without that design` : undefined;
}
