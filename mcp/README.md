# Arena MCP server

An [MCP](https://modelcontextprotocol.io) server for the fictional Arena API, so an AI agent (Claude Desktop, Claude Code, or any MCP client) can read leaderboards, look up players, record scores and handle refunds by asking in plain words. It runs on the sandbox in `sandbox/`, so nothing reaches a real service.

It shows three things an API team has to get right before letting agents in:

1. **The key is checked before MCP sees the request.** With no valid key, the HTTP server answers 401 and no tool can even be listed. Route-level auth on an API does not protect its MCP tools on its own; the FastAPI MCP docs warn about the same gap.
2. **The key comes from the connection, never from the agent.** No tool takes a key or token as an argument, so a model cannot be talked into using a different one. `tests/mcp.test.ts` checks both.
3. **Tool descriptions are documentation for agents.** Each tool comes in two description sets: `terse` (the spec summary and bare inputs, what a server auto-generated from the spec ships) and `documented` (when to use it, what it returns, ID formats, key type, errors, what not to use it for, and a hint per input). `npm run eval:mcp` measures how often an agent picks the right tool with each.

## Tools

| Tool | Arena operation | Key |
| --- | --- | --- |
| `list_leaderboards` | `GET /leaderboards` | sk_ or pk_ |
| `get_leaderboard_top` | `GET /leaderboards/{leaderboard_id}/entries` | sk_ or pk_ |
| `get_player_rank` | `GET /leaderboards/{leaderboard_id}/players/{player_id}` | sk_ |
| `find_player_by_name` | `GET /players` | sk_ |
| `get_player` | `GET /players/{player_id}` | sk_ |
| `create_player` | `POST /players` | sk_ |
| `submit_score` | `POST /leaderboards/{leaderboard_id}/scores` | sk_ |
| `get_player_inventory` | `GET /players/{player_id}/inventory` | sk_ |
| `list_purchases` | `GET /purchases` | sk_ |
| `refund_purchase` (marked destructive) | `POST /purchases/{purchase_id}/refund` | sk_ |

The key column is what the sandbox enforces. The spec lists `GET /leaderboards/{leaderboard_id}/players/{player_id}` for publishable keys too, but the sandbox route accepts only secret keys; that mismatch is outside this change.

## Run it

Requires Node 22.9 or later, then `npm install`.

**Over HTTP** (agents that connect by URL):

```bash
npm run mcp:http
# Arena MCP server (sandbox) on http://127.0.0.1:8787/mcp
```

Connect Claude Code to it:

```bash
claude mcp add --transport http arena http://127.0.0.1:8787/mcp --header "Authorization: Bearer sk_test_demo"
```

**Over stdio** (desktop agents that start the server themselves). In Claude Desktop's `claude_desktop_config.json`, with your own path to this repo:

```json
{
  "mcpServers": {
    "arena": {
      "command": "node",
      "args": ["--experimental-strip-types", "--disable-warning=ExperimentalWarning", "/path/to/arena-game/mcp/stdio.ts"],
      "env": { "ARENA_API_KEY": "sk_test_demo" }
    }
  }
}
```

Use `pk_test_demo` instead to see a read-only agent: it can read leaderboards, and every other tool returns `insufficient_permissions`.

Then ask, for example: "Who is winning the weekly leaderboard?" or "Record 4200 points for NovaKnight on weekly."

## Measure the tool descriptions

1. Get a free API key at [console.groq.com](https://console.groq.com) and put it in `.env.local`:

   ```bash
   GROQ_API_KEY=your-key
   ```

2. Run the eval:

   ```bash
   npm run eval:mcp
   ```

It sends each request in `mcp/eval/tasks.json` to the model with both description sets, 5 times each at temperature 0.7, and scores the first tool call: the right tool, and the right values for the arguments that matter. Checking leaderboard IDs first (`list_leaderboards`) counts as right for any leaderboard task, in both sets. It prints a table, the misses with how often each happened, and saves every call to `mcp/eval/runs/`.

Groq's free plan has a daily token limit per model, so a full run can take more than one sitting. If it stops with "a free-plan limit … is used up", run the same command later: it continues from the saved progress.

| Setting | Default |
| --- | --- |
| `EVAL_MODEL` | `openai/gpt-oss-20b` |
| `EVAL_RUNS` | `5` |
| `EVAL_TEMPERATURE` | `0.7` |
| `EVAL_REASONING_EFFORT` | `low` (gpt-oss models only; keeps each call small) |
| `EVAL_BASE_URL` | `https://api.groq.com/openai/v1` (any OpenAI-compatible endpoint) |

To serve the short descriptions from the server itself, set `ARENA_MCP_DESCRIPTIONS=terse`.

## Files

| File | What it does |
| --- | --- |
| `mcp/tools.ts` | The tools: names, both descriptions, input schemas, and the Arena operation each one calls |
| `mcp/server.ts` | Builds the MCP server on the sandbox |
| `mcp/http.ts` | Streamable HTTP server with the key check in front |
| `mcp/stdio.ts` | Stdio entry point; reads the key from `ARENA_API_KEY` |
| `mcp/eval/` | The tool-choice eval: tasks, runner, saved runs |
| `tests/mcp.test.ts`, `tests/mcp-eval.test.ts` | Auth, tool and eval checks, run by `npm test` |
