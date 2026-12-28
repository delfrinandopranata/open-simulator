# Security

## Report something in private

Please do not write the details of a security problem, or of a problem with somebody's conduct, in a public issue.

Use GitHub's private form instead: [Report a vulnerability](https://github.com/delfrinandopranata/open-simulator/security/advisories/new). You need a GitHub account. Only you and those who look after the repository can read it. The form asks about software, so for a problem with conduct, write what happened into the description and leave the rest empty.

For a security problem, say what somebody could do with it, which version you use (`--version`), and the smallest flow that shows it. Leave out real passwords and tokens.

This is a small free project without a team on call and without a bounty. A fix is released as soon as it passes the tests, and its release notes say what to do.

## Which versions get fixes

The newest release only. `v1` always points to it, so `npx -y github:delfrinandopranata/open-simulator#v1` and `uses: delfrinandopranata/open-simulator@v1` get a fix by themselves. If you pin an exact version, move it forward yourself.

## What to expect from the simulator

- A flow is code. It can open addresses, install apps, and read files that it names. Run only flows that you trust.
- What a cloud run does in a public repository is public. [What to keep out of a flow](docs/how-to/keep-passwords-out-of-reports.md) says how to use passwords there.
- With `--runner self-hosted`, everybody who can push to the private repository can run code on your computer.

_The form of this page follows the [Basecamp open-source policies](https://github.com/basecamp/policies), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)._
