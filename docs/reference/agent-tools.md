# Tools for agents

The MCP server gives an agent these tools:

| Tool | What it does |
|---|---|
| `simulator_start` | Starts a simulator on this machine |
| `simulator_do` | Runs steps, then returns the elements on screen and a screenshot |
| `simulator_save` | Writes the steps that passed since the start, or in the last cloud run, as a [flow file](steps.md), and for a browser on this machine runs it once in a new one |
| `simulator_stop` | Stops it |
| `simulator_cloud_run` | Runs steps on a fresh GitHub machine and returns the same, or an id if the run takes longer than 50 seconds |
| `simulator_cloud_result` | Returns the result of a cloud run by its id |

The steps that `simulator_do` and `simulator_cloud_run` take are the [steps of a flow](steps.md).

A simulator that nobody uses for 30 minutes stops by itself. `OPEN_SIMULATOR_IDLE_MINUTES` in the environment of the MCP server changes that.
