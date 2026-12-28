# Run it with Docker

With Docker, nothing else has to be installed. The [image](https://github.com/delfrinandopranata/open-simulator/pkgs/container/open-simulator) holds the released version with Chrome, Firefox and WebKit, for Intel and Arm machines. Android and iOS simulators do not run in it.

## Run a flow

```bash
docker run --rm -v "$PWD:/work" --user "$(id -u):$(id -g)" ghcr.io/delfrinandopranata/open-simulator run flow.yaml
```

`/work` is the working folder, so flows are read from the current folder and reports are written there.

## Connect an agent

Without arguments, the image is the MCP server:

```json
{
  "mcpServers": {
    "open-simulator": {
      "command": "docker",
      "args": ["run", "-i", "--rm", "ghcr.io/delfrinandopranata/open-simulator"]
    }
  }
}
```

## Stay on one version

The tag `latest` is the newest release, `1` the newest 1.x, and each version from 1.90.1 on has a tag of its own, such as `ghcr.io/delfrinandopranata/open-simulator:1.90.1`.
