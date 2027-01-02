# Maintenance and releases

This repository tests, repairs and releases itself on GitHub's free machines. No model, subscription, token or open session is needed. This page is for the owner and for whoever, person or agent, picks up the work next.

## What runs

| Workflow | When | What it does | Can write |
|---|---|---|---|
| [CI](../.github/workflows/ci.yml) | Pull requests | All stable tests, on the pull request merged into `main` | Nothing |
| [Title](../.github/workflows/title.yml) | Pull requests, also when only the title changes | Checks that the title is a [Conventional Commit](../CONTRIBUTING.md#commit-messages) | Nothing |
| [Release](../.github/workflows/release.yml) | Every push to `main` | Tests what landed, and publishes it when something users get has changed | Tags and releases, in two small jobs |
| [Maintenance](../.github/workflows/maintain.yml) | Daily 02:17 UTC (09:17 Jakarta), and 14:43 UTC if that did not happen | Tests everything, looks closer at one area, repairs what a rule can repair, finishes releases | One repair branch and pull request, issues |
| [Catch up](../.github/workflows/catch-up.yml) | Every push to `main` | Starts Maintenance when no cycle finished for 36 hours | Starts that one workflow |
| [Container image](../.github/workflows/image.yml) | After every Release and Maintenance run | Puts the newest version on GitHub Packages, if it is not there yet | The package |
| [Container image test](../.github/workflows/image-test.yml) | Pull requests that change the image | Builds and uses the image on Intel and Arm machines | Nothing |
| [iOS](../.github/workflows/ios.yml) | Saturday, and when its files change | Tries the iOS simulator and shows where the time went | Nothing |
| [Verify](../.github/workflows/verify.yml) | Called by CI, Release and Maintenance | The shared tests: Node 20 and the current LTS, each on four machines that share the test files, a new user's installation, Android on two machines, Chrome, Firefox, WebKit | Nothing |
| [open-simulator](../.github/workflows/open-simulator.yml) | Started by hand, or by the `cloud` command | One flow in the cloud. It is also the template that `init` gives to users | Nothing |

GitHub often starts scheduled runs late, the first one by almost 7 hours, and may skip one. So there are two starts a day; the second ends at once when a cycle of the same UTC day is done. Saturday's cycle adds every engine, Android, five times as many random tests, and a speed comparison with the last release.

A quiet day is a success: the summary of the run shows what was tested, how much of the day's area the tests reach, and what comes next. It makes no commit, pull request or release.

## Commands

```bash
npm ci
npm run maintain -- --dry-run          # one cycle on this machine; changes nothing
npm run maintain -- --dry-run --full   # with the weekly checks
npm run release -- plan                # what would be released, and why
npm run release -- status              # is anything unfinished?
npm run watchdog -- --dry-run          # has a daily cycle been missed?
npm run generate                       # update the files that follow from others
```

`plan` and `status` read GitHub, so they need `gh` signed in or a `GITHUB_TOKEN`. On GitHub, both workflows have a **Run workflow** button with a dry-run choice.

## Pause and resume

Set `"paused": true` in [.github/automation.json](../.github/automation.json) on `main`, with a reason if you like. Set it to `false` to resume. Every writer, the schedule and the watchdog read this file, and read it again right before each change. If it cannot be read, they count as paused. Tests of pull requests keep running, because they write nothing.

## What may merge by itself

Only a repair that a rule in [automation/repairs.mjs](../automation/repairs.mjs) made:

| Rule | Repairs |
|---|---|
| `generated-files` | The consumer template, version references in the documentation, the help on its page, and the list of earlier templates |
| `dependency-patch` | One direct dependency to its newest patch, public for at least 3 days, with no new packages, scripts, sources or licenses |
| `popup-close` | The browser driver that lost its page when a popup closed, as v1.0.0 had it |

Each rule recognizes one exact problem and refuses code it does not know. Before a merge, a job that never ran the repair makes the same change again from `main` and compares the commits. It then checks who opened the pull request, that neither side moved, that every stable test passed on that commit, and that no reviewer asked for changes. GitHub's own branch rules still apply on top.

These always need a reviewed pull request: `.github/`, `automation/`, `action.yml`, this page, the cloud, GitHub, evidence, privacy and runner-list code, the Android driver, more than 8 files, and more than 250 lines. The lists are in [automation/config.mjs](../automation/config.mjs).

A finding gets two attempts, then rests for 7 days or until it changes. Problems without a rule become one issue each, with the command that repeats them. The issue closes itself when the problem is gone.

**The rules do not think.** A new kind of bug is found and written down here, but a person or a coding agent has to fix it.

## Releases

The version follows what changed for users since the last release: a breaking mark (`feat!:` or `BREAKING CHANGE:`) is a major, `feat:` a minor, anything else that ships a patch. Changes to documentation, tests, workflows and scripts release nothing. `Migration: ...` lines in a commit message appear in the release notes.

1. **Plan** the version and build the package once.
2. **Verify** that exact package on every stable target.
3. **Publish**: draft, files with checksums, the tag `vX.Y.Z`, then the release. The tag points to a commit on top of the source that only sets the version, so `main` is never changed. `release.json` records both commits.
4. **Smoke**: install the public release and use the public action.
5. **Promote**: move `v1` to it. Only forward, and never across a major version.
6. **List** it in the [official MCP Registry](https://registry.modelcontextprotocol.io), if that is allowed. A failure here holds nothing back, and the next cycle tries again.

Each release also holds `open-simulator-X.Y.Z.mcpb`: the package with its dependencies in one file, which apps such as Claude Desktop install without npm. The registry lists that file.

`registry` in [.github/automation.json](../.github/automation.json) decides what is listed: `false` for nothing, `"once"` for one version, `"always"` for every release. **Only the owner may turn it on.** A listing accepts the [registry's terms](https://modelcontextprotocol.io/registry/terms-of-service) in the owner's name and can be hidden but not erased.

### The container image

[ghcr.io/delfrinandopranata/open-simulator](https://github.com/delfrinandopranata/open-simulator/pkgs/container/open-simulator) holds the released version with Chrome, Firefox and WebKit, for Intel and Arm machines. GitHub Packages asks for a sign-in to install even public npm packages, but not for public images, so there is an image and no npm package there.

It is made after `v1` moved, by a workflow of its own, so it never holds a release back. If it fails, the next Release or Maintenance run tries again. The tags are the version, the major version and `latest`; the ones that end in `-amd64` and `-arm64` are the parts of a version. The system part and the browsers are built again every week, with the first release of that week.

The last job, `public`, uses the image without signing in. If only that one fails with `denied`, the package is private: **Package settings > Change visibility > Public**.

### Order

Releases wait for each other, up to 100 of them. When several changes land quickly, the run of the newest one releases them all, and the runs before it end at once without testing. No run is cancelled, because the badge in the README would then say "failing" although nothing failed.

`main` keeps `"version": "1.0.0"` in `package.json`; the real version is in the tag.

## When something goes wrong

| Problem | What to do |
|---|---|
| A release stopped halfway | Nothing: the next push or daily cycle finishes it. Sooner: run the Release workflow with dry run off |
| GitHub broke off its answer while a release went public | Nothing: the release looks whether it is public, and tries up to 4 times. If it still fails, the row above applies |
| The daily tests reach a time limit although nothing hangs | The suite grew: raise `PARTS` in `automation/review.mjs`, and the time limit of the job `review` in `.github/workflows/maintain.yml` with it |
| The published version does not install | `v1` still points to the version before. Run `npm run release -- fix-forward vX.Y.Z`, test, and open a pull request with the branch it makes. The merge releases the next patch. Never move or delete a published version |
| `vX.Y.Z already exists with other content` | Somebody made that tag by hand. Look at it; the automation will not touch it |
| `somebody else started a draft` | Publish or delete that draft |
| `v1 points to ..., which is not a release` | Somebody moved it. Point it back to a release |
| `not permitted to create or approve pull requests` | See the one-time settings below |
| `GitHub did not allow the merge` | A [rule on `main`](#who-may-change-what) is not met. The message names it |
| `main moved after it was tested` | Nothing: the next cycle starts again from the new `main` |

## One-time settings

- **Settings > Actions > General > Allow GitHub Actions to create and approve pull requests.** Without it, tests and releases work, but unattended repairs stop at a pushed branch.
- The rules below. No secrets, no apps, no paid features.

## Who may change what

Anybody can open issues and pull requests. These settings protect the repository, and all are free for public ones:

| Setting | What it does |
|---|---|
| Rule [Tested pull requests only](https://github.com/delfrinandopranata/open-simulator/rules), on `main` | Changes come by pull request, with the seven `verify / ...` checks green on the last commit. Nobody can delete `main` or rewrite its history. It asks for no approval, because a single maintainer could not give one |
| Rule [Released versions never change](https://github.com/delfrinandopranata/open-simulator/rules), on tags `v*.*.*` | A released version cannot be moved or deleted. `v1` is not covered, because every release moves it |
| Actions > General | The tests of somebody's first pull request wait until a maintainer has looked at it and presses **Approve and run**. Workflows can only read unless a job asks for more, and actions have to be pinned to a full commit id |
| Advanced Security | Private reports, alerts and pull requests for dependencies with known problems, no pushes that contain secrets, and CodeQL for JavaScript and the workflows |

Nobody is exempt from the two rules, not even the owner or the automation. When a job in `verify.yml` gets another name, change the name in the rule too, or no pull request can merge. `unit` only says whether both parts of the tests passed; when they get too slow again, add a part to `tests`, and no name in the rule changes. A repair by Maintenance starts no CI, so its merge job writes the results of its own tests on the commit.

Before you press **Approve and run**, read the changes to `.github/`, `automation/`, `package.json` and the tests: that code runs on GitHub's machine, without secrets and without write access.

## The website

<https://simulator.delfrinando.workers.dev> is the Cloudflare Worker `simulator`, on the free plan. Its code is [site/worker.js](../site/worker.js). It makes the front page from the README, `examples/` and the pictures (`docs/images/card.png` is the one that shared links show), and the other pages from the files that [docs/README.md](README.md) lists. All of them come from `main`, so a change shows on the site within minutes, and nobody has to publish anything. The name of a file is its address, so a file that moves or gets another name needs a line in `MOVED` in `site/worker.js`.

Only a change to `site/worker.js` or `site/wrangler.jsonc` has to be published by hand, by someone signed in to the owner's Cloudflare account:

```bash
npx wrangler deploy --config site/wrangler.jsonc
```

Other projects share that account and its 100,000 free requests a day. Do not add a paid plan, a timer or storage for the site.

## If the schedule stops

GitHub turns off schedules in public repositories after 60 days without activity, and it can skip runs. A schedule cannot report that it is not running, so something outside GitHub has to look. [automation/watchdog.mjs](../automation/watchdog.mjs) needs only Node.js 20 and one file. It starts one cycle if none finished for 36 hours, and turns the schedule back on only if GitHub turned it off for inactivity. A schedule that a person turned off stays off.

The Catch up workflow runs it whenever a change lands on `main`. **While nothing lands, nothing outside GitHub runs it yet.** To cover that too, on a computer that is usually on add this line with `crontab -e`:

```
0 14 * * * cd /path/to/open-simulator && GITHUB_TOKEN="$(gh auth token)" node automation/watchdog.mjs
```

The token needs Actions write access to this repository only.

## Cost

Everything runs on [standard GitHub-hosted machines, which are free for public repositories](https://docs.github.com/en/billing/concepts/product-billing/github-actions). Jobs do not start in a private copy or a fork, the machine names are a fixed list that a test enforces, and no workflow here may pass `allow-paid`. If the repository becomes private, everything stops. GitHub's [terms](https://docs.github.com/en/site-policy/github-terms/github-terms-for-additional-products-and-features) ask that the work belongs to this repository, and it does.

## The next session

1. Check for a pause, then run `npm run release -- status`, and look at the open issues, open pull requests and the last Maintenance run.
2. Finish what is unfinished before starting something new.
3. Run `npm run maintain -- --dry-run`. Test and review even if `main` has not changed.
4. Pick the most important problem: lost data, privacy, wrong results and broken installs come first. Show it with a failing test, fix the cause, and open a pull request.
5. If all is well, take the area with the least tested lines from the last summary, or compare what the README promises with what happens.
6. When the same kind of repair comes back, turn it into a rule with a test.
7. Update the README and these pages in the same pull request as the change that they describe. [A test](../test/docs.test.js) tries every example step in the reference, and the lesson for beginners.
8. Do not commit, open a pull request or release just to show activity.
