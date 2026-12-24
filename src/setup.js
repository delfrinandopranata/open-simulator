import { existsSync } from 'node:fs';
import { copyFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WORKFLOW } from './cloud.js';
import { exec } from './exec.js';

export async function setupBrowser(engine) {
  const cli = join(dirname(createRequire(import.meta.url).resolve('playwright-core/package.json')), 'cli.js');
  // System libraries need root, which CI machines and most agent containers have.
  const withDeps = process.platform === 'linux' && (process.env.CI || process.getuid() === 0);
  await exec(process.execPath, [cli, 'install', ...(withDeps ? ['--with-deps'] : []), engine], { timeout: 15 * 60_000 });
}

/** Add the workflow to the repository in `cwd`. */
export async function init(cwd) {
  const file = join(cwd, '.github', 'workflows', WORKFLOW);
  if (existsSync(file)) return { file, created: false };
  await mkdir(dirname(file), { recursive: true });
  await copyFile(fileURLToPath(new URL('../templates/open-simulator.yml', import.meta.url)), file);
  return { file, created: true };
}

/** What this machine can run by itself. */
export async function doctor() {
  const has = (cmd, args) => exec(cmd, args).then(() => true, () => false);
  const mac = process.platform === 'darwin';
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
  const { BrowserDriver } = await import('./drivers/browser.js');
  const browser = async (engine) => {
    const driver = new BrowserDriver({ engine });
    try {
      await driver.start();
      return null;
    } catch (err) {
      return err.message.split('\n')[0];
    } finally {
      await driver.stop();
    }
  };
  return {
    chromium: await browser('chromium'),
    webkit: await browser('webkit'),
    firefox: await browser('firefox'),
    android: !sdk ? 'ANDROID_HOME is not set' : mac || existsSync('/dev/kvm') ? null : 'no /dev/kvm on this machine',
    ios: !mac
      ? 'needs macOS'
      : !(await has('xcrun', ['simctl', 'help']))
        ? 'Xcode is missing'
        : (await has('axe', ['--version'])) ? null : 'run: brew install cameroncooke/axe/axe',
  };
}
