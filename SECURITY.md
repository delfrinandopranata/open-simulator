# Security

## Report something in private

Please do not write the details of a security problem, or of a problem with somebody's conduct, in a public issue.

1. Open the repository's [Security tab](https://github.com/delfrinandopranata/open-simulator/security). If it shows **Report a vulnerability**, use that form. Only the owner of the repository can read what you send.
2. If the button is not there, [open an issue](https://github.com/delfrinandopranata/open-simulator/issues/new) that says only that you have something to report in private, without any details.

Say what somebody could do with the problem, which version you use (`--version`), and the smallest flow that shows it. Leave out real passwords and tokens.

This is a small free project without a team on call and without a bounty. A fix is released as soon as it passes the tests, and its release notes say what to do.

## Which versions get fixes

The newest release only. `v1` always points to it, so `npx -y github:delfrinandopranata/open-simulator#v1` and `uses: delfrinandopranata/open-simulator@v1` get a fix by themselves. If you pin an exact version, move it forward yourself.

## What to expect from the simulator

- A flow is code. It can open addresses, install apps, and read files that it names. Run only flows that you trust.
- What a cloud run does in a public repository is public. [What to keep out of a flow](README.md#keep-passwords-out-of-reports) says how to use passwords there.
- With `--runner self-hosted`, everybody who can push to the private repository can run code on your computer.

_The form of this page follows the [Basecamp open-source policies](https://github.com/basecamp/policies), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)._
