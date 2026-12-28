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

## In GitLab, Jenkins and others

Every run also writes `junit.xml` into the report folder, the form in which most CI servers read test results. Each flow is one test, and a failed one names its step and holds the picture of the screen at the end. In GitLab:

```yaml
simulator:
  image:
    name: ghcr.io/delfrinandopranata/open-simulator:1
    entrypoint: ['']
  script:
    - node /app/bin/open-simulator.js run flows
  artifacts:
    when: always
    paths: [open-simulator-out]
    reports:
      junit: open-simulator-out/junit.xml
```

In Jenkins, use `junit 'open-simulator-out/junit.xml'`.
