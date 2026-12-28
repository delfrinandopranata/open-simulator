# How it works

## Why it is free

Simulators need a computer to run on, and that is what paid services charge for. open-simulator has no computers. It uses two that you already have:

- **The machine your agent works on.** Browsers run there, and Android too if the machine can run virtual machines (`/dev/kvm`).
- **GitHub's machines.** GitHub gives [free standard machines, Macs included, to public repositories](https://docs.github.com/en/billing/concepts/product-billing/github-actions). Apple ships the iOS simulator for macOS only, so for most agents this is the way to an iPhone.

This is why cloud runs happen in **your** public repository and not in ours. GitHub's terms ask that the work belongs to the repository it runs in, and testing your app in your repository does. A service that lends its machines to everybody would break them, and somebody would have to pay for it.

## What happens in a cloud run

1. The command checks your flow, so that a mistake shows before a machine starts.
2. It starts the workflow in your repository, or pushes a small commit that starts it.
3. A fresh GitHub machine builds your app if you added a step for that, starts the simulator, and runs the flow.
4. The machine saves a report. The command downloads it, checks that it belongs to this run, and shows it.

The machine is then thrown away. Nothing is left over for the next run, which makes results repeatable, and makes each run start from zero.

## Why steps name words and not places

A flow says `tap: Log in` and not "tap at 180, 420". Words survive a new layout, another phone and a larger font, and they are what a person looks for. The simulator reads the same description of the screen that a screen reader uses. A button that has no name there is hard to test, and just as hard to use for somebody who cannot see it. The step `assertLabels` finds such buttons.

A step also waits. Apps load, slide and fade, and a tap that comes too early is the usual reason why a test fails now and then. So a tap waits until its target is there, is enabled and has stopped moving.

## Why a flow stops at the first failure

What comes after a failed step would run on a screen that nobody expected, and its errors would hide the first one. The report keeps the last screen instead, because the reason is usually on it.

## Simulator, emulator, real device

The iOS simulator runs your app on a Mac's processor with Apple's own system libraries. The Android emulator runs a whole Android. Both are close to a phone, and neither is one: they have no real camera, and their speed says nothing about a phone's. WebKit on Linux shares Safari's engine, but it is not Safari. Use them to find most problems early, and a real phone before an important release. The [limits](../reference/limits.md) list the differences that matter for a flow.
