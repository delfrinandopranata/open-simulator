# Test every change in GitHub Actions

Put a flow into your repository and run it for each pull request:

```yaml
jobs:
  android:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: delfrinandopranata/open-simulator@v1
        with:
          target: android
          flow: flow.yaml
          app: build/app.apk
```

The job fails if the flow fails, and its page holds the report. [All inputs](../reference/github-action.md) of the action.
