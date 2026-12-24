/** The rules every automated writer follows. Unattended changes may never touch this folder. */
export const REPO = 'delfrinandopranata/open-simulator';
export const MAIN = 'main';
export const BOT = { login: 'github-actions[bot]', name: 'github-actions[bot]', email: '41898282+github-actions[bot]@users.noreply.github.com' };
export const PAUSE_FILE = '.github/automation.json';
export const MAINTAIN_WORKFLOW = 'maintain.yml';
export const BRANCH_PREFIX = 'maintenance/';

/** What the README, the examples and the workflow template tell users to install. */
export const STABLE_REF = 'main';

export const LIMITS = {
  files: 8,
  lines: 250,
  /** Different repair attempts for one finding, before it rests for `cooldownDays`. */
  attempts: 2,
  cooldownDays: 7,
  /** A new dependency version waits this long, so that a bad or hijacked one is noticed first. */
  minAgeDays: 3,
  /** A daily cycle counts as missed after this long. */
  missedHours: 36,
};

/** The jobs of verify.yml that have to pass before an unattended merge or a release. */
export const STABLE_CHECKS = ['unit (Node 20)', 'unit (Node lts/*)', 'consumer', 'android', 'iphone-safari-engine', 'chrome', 'firefox'];

/** Files that reach users in the package or the action. Everything else never causes a release. */
export const isShipped = (path) => /^(bin|src|templates|examples)\/|^(action\.yml|package\.json|package-lock\.json)$/.test(path);

/** Files that only a reviewed pull request may change: rules, permissions, secrets, device ownership, release logic. */
export const isProtected = (path) =>
  /^(\.github|automation)\/|^(action\.yml|LICENSE|\.gitignore|\.npmrc)$|^docs\/maintenance\.md$/.test(path) ||
  /^src\/(cloud|github|evidence|redact|targets|exec)\.js$|^src\/drivers\/(android|index)\.js$/.test(path);
