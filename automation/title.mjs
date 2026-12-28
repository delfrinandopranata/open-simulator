import { subjectProblem } from './version.mjs';

// A pull request is squashed into one commit with its title, and the release takes the version from that.
const title = process.env.TITLE ?? '';
const problem = subjectProblem(title);
if (problem) {
  console.error(`The title "${title}" is no Conventional Commit: ${problem}. See CONTRIBUTING.md.`);
  process.exitCode = 1;
} else console.log('The title is a Conventional Commit.');
