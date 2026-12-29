# Working on open-simulator

- Read [docs/maintenance.md](docs/maintenance.md) first. It has the rules for merging, releasing, pausing and cost, and what to do in a new session.
- Budget: $0. Only free standard GitHub machines, no paid services or model APIs, never `--allow-paid`.
- Tests: `npm ci`, `node bin/open-simulator.js setup chromium`, `npm test`. Android needs `/dev/kvm`; iOS needs a Mac.
- After changing `.github/workflows/open-simulator.yml` or the steps in `src/flow.js`, run `npm run generate`. A new step or field also needs its line in `src/schema.js`.
- Title pull requests as [Conventional Commits](CONTRIBUTING.md#commit-messages); the title decides the next version, and a check refuses others. Add `Migration: ...` lines for things users have to know, also to the message of the squash commit.
- [CONTRIBUTING.md](CONTRIBUTING.md) names the standards for versions, the command line and accessibility. Something that is done or new on the [roadmap](ROADMAP.md) changes its issue too.
- A new step goes into [docs/reference/steps.md](docs/reference/steps.md), and a limit into [docs/reference/limits.md](docs/reference/limits.md). [CONTRIBUTING.md](CONTRIBUTING.md#documentation) says where other pages belong.
- Update the README and `docs/` in the same pull request as the change that they describe.
- Every bug fix comes with a test that fails without it.
- iOS is supported, but its test is slow and must not block a release.
