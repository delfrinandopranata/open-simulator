# Contributing

[![Conventional Commits 1.0.0](https://img.shields.io/badge/Conventional_Commits-1.0.0-blue)](https://www.conventionalcommits.org/en/v1.0.0/)
[![Semantic Versioning 2.0.0](https://img.shields.io/badge/SemVer-2.0.0-blue)](https://semver.org)
[![Contributor Covenant 3.0](https://img.shields.io/badge/Contributor_Covenant-3.0-blue)](CODE_OF_CONDUCT.md)

Thank you for helping. Everybody here follows the [code of conduct](CODE_OF_CONDUCT.md). Report security problems [in private](SECURITY.md).

## Make a change

```bash
npm ci
node bin/open-simulator.js setup chromium
npm test
```

Android needs a machine with `/dev/kvm`, and iOS needs a Mac. The tests of a pull request run Android and the browsers for you.

- A bug fix comes with a test that fails without it.
- Update the documentation in the same pull request.
- After a change to `.github/workflows/open-simulator.yml` or to the steps of a flow, run `npm run generate`. A new step also needs a line in `src/schema.js`, for editors.
- It has to stay free: no paid services, machines or model APIs.

## Commit messages

We use [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/). A pull request becomes one commit with its title, so the title has to follow the format. A check tells you if it does not.

```
fix(android): close the keyboard before a tap below it

Migration: a tap no longer needs a `back` step before it.
```

| Type | For | Next version |
|---|---|---|
| `feat` | Something new that users can do | Minor |
| `fix` | Something that did not work | Patch |
| `perf`, `refactor`, `build`, `revert`, `style`, `chore` | Other changes to the program | Patch |
| `docs`, `test`, `ci` | What users do not install | None |

- A scope in brackets is optional, such as `(ios)`, `(cli)` or `(site)`.
- A change that breaks something for users has a `!` before the colon, or a `BREAKING CHANGE:` footer that says what to do. That is a major version.
- A `Migration:` footer names something worth checking after an upgrade that breaks nothing. Both footers appear in the release notes.

The files decide as well: a change that touches nothing users install releases nothing, whatever its type.

## Version numbers

We use [Semantic Versioning 2.0.0](https://semver.org). These are the public interface, which only a major version may break:

- the commands and options, their exit codes, and the fields that `--json` prints
- the steps of a flow and what they accept
- the tools for agents and their parameters
- the inputs of the GitHub action
- what `import 'open-simulator'` gives

The wording of messages, the look of reports, and everything else in `src/` may change in any version. A released version never changes. The tag `v1` moves to the newest `1.x.y`.

## The command line

We follow the [Command Line Interface Guidelines](https://clig.dev). In short: help with examples for every command, results on standard output, errors on standard error that say what to do, `--json` for programs, no questions that would stop an agent, and no option that takes a password.

## Documentation

We sort pages as [Diátaxis](https://diataxis.fr) does. A new page goes into one of these folders and into [the list of pages](docs/README.md). Do not mix the kinds; link to the other page instead.

| Folder | A page there | Example |
|---|---|---|
| `docs/tutorials` | Teaches a beginner by doing. Every step works, and a test runs it | [Your first flow](docs/tutorials/first-flow.md) |
| `docs/how-to` | Gets one thing done for somebody who knows the basics | [Use a private repository](docs/how-to/use-a-private-repository.md) |
| `docs/reference` | Describes everything there is, dry and complete | [Steps of a flow](docs/reference/steps.md) |
| `docs/explanation` | Says why it is the way it is | [How it works](docs/explanation/how-it-works.md) |

## Accessibility

The website and the reports follow the [A11Y Project's checklist](https://www.a11yproject.com/checklist/). Look at a change with the keyboard only, at 200% text size, in dark mode and with reduced motion.

## How releases work

They are made without anybody pressing a button. [The guide for maintainers](docs/maintenance.md) explains it.
