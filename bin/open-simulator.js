#!/usr/bin/env node
import { main } from '../src/cli.js';

// `head` and others stop reading when they have enough. The run goes on, and its report gets finished.
for (const stream of [process.stdout, process.stderr]) {
  stream.on('error', (err) => {
    if (err.code !== 'EPIPE') throw err;
  });
}

process.exitCode = await main(process.argv.slice(2));
// Output to a pipe is written in the background; leave only once it is out.
process.stdout.write('', () => process.stderr.write('', () => process.exit()));
