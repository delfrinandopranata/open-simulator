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
Add `--json` for one JSON answer. Steps: https://github.com/delfrinandopranata/open-simulator/blob/main/docs/reference/steps.md
```

Then ask your agent something like:

> Start a browser simulator as an iPhone 15, open http://localhost:3000, sign up with a test address, and show me every screen that looks wrong.

iPhone names use WebKit, so run `npx -y github:delfrinandopranata/open-simulator#v1 setup webkit` once first. Real iOS and Android need the steps [below](run-in-the-cloud.md).

What the agent can then do is in the [list of tools](../reference/agent-tools.md). The server is also listed, with a check of its security, on [mcprush](https://mcprush.com/delfrinandopranata/open-simulator-mcp).
