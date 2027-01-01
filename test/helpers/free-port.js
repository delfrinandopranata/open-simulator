import { once } from 'node:events';
import { createServer } from 'node:net';

/**
 * A port that nothing uses. It lies below those that the system itself gives to connections and to servers on port 0
 * (from 32768 on Linux, from 49152 on a Mac), so no browser and no other test takes it before the test does.
 */
export async function freePort() {
  for (;;) {
    const port = 20_000 + Math.floor(Math.random() * 12_000);
    const server = createServer().listen(port, '127.0.0.1');
    const isFree = await once(server, 'listening').then(() => true, () => false);
    if (!isFree) continue;
    await new Promise((done) => server.close(done));
    return port;
  }
}
