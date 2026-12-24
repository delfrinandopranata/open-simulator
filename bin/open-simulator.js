#!/usr/bin/env node
import { main } from '../src/cli.js';

process.exitCode = await main(process.argv.slice(2));
// Output to a pipe is written in the background; leave only once it is out.
process.stdout.write('', () => process.stderr.write('', () => process.exit()));
