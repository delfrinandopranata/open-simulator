import { UsageError } from './errors.js';

const WRITTEN = 'text such as smoke, or a list of them. No commas, and none begins with "not" or "!"';

/** The tags of a flow as a list. */
export function tagsOf(given) {
  if (given === undefined) return [];
  const tags = [given].flat().map((tag) => (['string', 'number'].includes(typeof tag) ? String(tag).trim() : ''));
  if (!tags.length || !tags.every((tag) => tag && !/,|^!|^not\s/i.test(tag))) throw new UsageError(`tags must be ${WRITTEN}`);
  return [...new Set(tags)];
}

/** What `--tag "smoke, not slow"` asks for, as a test for the tags of one flow. */
export function taggedAs(option) {
  if (option === undefined) return () => true;
  const words = option.split(',').map((word) => word.trim().toLowerCase());
  const without = words.filter((word) => /^(!|not\s)/.test(word)).map((word) => word.replace(/^(!|not\s)\s*/, ''));
  const wanted = words.filter((word) => !/^(!|not\s)/.test(word));
  if (![...without, ...wanted].every(Boolean)) throw new UsageError('--tag takes the tags to run, such as --tag smoke, --tag "smoke, checkout" or --tag "not slow"');
  return (tags) => {
    const own = tags.map((tag) => tag.toLowerCase());
    return (!wanted.length || wanted.some((tag) => own.includes(tag))) && !without.some((tag) => own.includes(tag));
  };
}
