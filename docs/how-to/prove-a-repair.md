# Show that a repair works

A pull request that says "fixed" is easier to trust when it shows the fault and the repair. Run the same flow before and after the change, and put both runs side by side:

![The same steps on a phone twice: on the left the cart stays empty, on the right it holds one item](../images/proof.png)

## Make the proof

1. Write a flow that fails because of the fault, such as `cart.yaml`. If [`explore`](explore-a-web-app.md#repeat-a-problem-and-prove-its-repair) found it, take the flow that it saved:

   ```yaml
   device: iPhone 17
   steps:
     - open: http://localhost:3000
     - tap: Add to cart
     - assertVisible: 1 in your cart
   ```

2. Run it before the repair. `--film` saves the screen after each step:

   ```bash
   npx -y github:delfrinandopranata/open-simulator#v1 run cart.yaml --film --out before
   ```

3. Repair the app, and run the same flow again:

   ```bash
   npx -y github:delfrinandopranata/open-simulator#v1 run cart.yaml --film --out after
   ```

4. Compare the two:

   ```bash
   npx -y github:delfrinandopranata/open-simulator#v1 proof before after
   ```

   ```
   ✅ Repaired: step 3 failed before, and all 3 steps pass now
   ```

The folder `open-simulator-proof` then holds `proof.md`, the text for the pull request, and `proof.png`, an animated picture that plays on GitHub and in every browser. Drop the picture into the description of the pull request in place of its line in `proof.md`. `index.html` shows both on one page.

## When it proves nothing

`proof` answers `1` and says why if the runs do not show a repair: the first one passed, the second one failed, a simulator did not start, the devices differ, or the flow was changed in between. So a test that was made easier does not pass for a repair. What a flow types is hidden in reports, so a change there goes unnoticed.

## In the cloud, and for agents

Put `film: true` beside the steps, and [cloud runs](run-in-the-cloud.md) film as well:

```yaml
target: ios
film: true
steps:
  - launch: com.example.shop
  - tap: Add to cart
```

Ask [your agent](connect-your-agent.md), for example:

> Repair the cart. Run cart.yaml with --film before and after, and put the result of `open-simulator proof` in the pull request.

A film ends where a flow types a [secret](keep-passwords-out-of-reports.md), and each step makes the run a little longer, by the time of one screenshot.
