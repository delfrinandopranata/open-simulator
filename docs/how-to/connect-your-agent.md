# Connect your agent

**Claude Code**

```bash
claude mcp add open-simulator -- npx -y github:delfrinandopranata/open-simulator#v1 mcp
```

**Codex**: add this to `~/.codex/config.toml`. Without the two time limits, Codex gives up after 10 seconds of starting and 60 seconds of running, which a slow simulator can exceed.

```toml
[mcp_servers.open-simulator]
command = "npx"
args = ["-y", "github:delfrinandopranata/open-simulator#v1", "mcp"]
startup_timeout_sec = 60
tool_timeout_sec = 1200
```

**Gemini CLI**

```bash
gemini mcp add -s user --timeout 1200000 open-simulator npx -- -y github:delfrinandopranata/open-simulator#v1 mcp
```

**VS Code**

```bash
code --add-mcp '{"name":"open-simulator","type":"stdio","command":"npx","args":["-y","github:delfrinandopranata/open-simulator#v1","mcp"]}'
```

**Cursor and other MCP clients**: add this to the client's MCP file, which is `.cursor/mcp.json` in Cursor.

```json
{
  "mcpServers": {
    "open-simulator": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "github:delfrinandopranata/open-simulator#v1", "mcp"]
    }
  }
}
```

**Claude Desktop**: download the `.mcpb` file of the [latest release](https://github.com/delfrinandopranata/open-simulator/releases/latest) and open it. It holds everything it needs except a browser.

**GitHub Copilot cloud agent**: in the repository, open **Settings > Copilot > MCP servers** and paste the JSON above with `"tools": ["*"]` added next to `"type"`.

**Agents without MCP** can run the same commands in their shell. Add this to your `AGENTS.md`:

```markdown
To check a change on a real screen, write the steps to a file and run
`npx -y github:delfrinandopranata/open-simulator#v1 run flow.yaml`. For iOS or Android use `cloud flow.yaml --target ios`.
To find a step, run `npx -y github:delfrinandopranata/open-simulator#v1 steps cookies`, and with its name to see how it is written.
Add `--json` for one JSON answer. All steps: https://github.com/delfrinandopranata/open-simulator/blob/main/docs/reference/steps.md
```

Then ask your agent something like:

> Start a browser simulator as an iPhone 15, open http://localhost:3000, sign up with a test address, and show me every screen that looks wrong.

iPhone names use WebKit, so run `npx -y github:delfrinandopranata/open-simulator#v1 setup webkit` once first. Real iOS and Android need the steps [below](run-in-the-cloud.md).

## Keep what it did as a test

An agent that has just tried your sign-up by hand knows the steps of a test for it. Ask for that:

> Sign up as you did before, check that the welcome page shows, and save it as tests/sign-up.yaml.

The tool `simulator_save` writes the steps that passed since the simulator started, and leaves out those that failed. In a browser it then runs the file once from the start, and says whether it passes. After that it needs no agent:

```bash
npx -y github:delfrinandopranata/open-simulator#v1 run tests/sign-up.yaml
```

- It writes only `.yaml` files in the folder that the agent works in, and replaces a file only if the agent asks for that.
- Text that was typed stands in the file as it is. Let the agent type passwords [from a secret](keep-passwords-out-of-reports.md).
- After a [cloud run](run-in-the-cloud.md), it saves the steps of that run, for an iPhone or an Android phone too. A run that passed needs no other try.
- A test for a phone on your own computer is not tried at once, because starting a second phone takes minutes. The answer says how to run it.

## See also

All that the agent can do is in the [list of tools](../reference/agent-tools.md). The server is also listed, with a check of its security, on [mcprush](https://mcprush.com/delfrinandopranata/open-simulator-mcp).
