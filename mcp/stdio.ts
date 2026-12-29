import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { buildServer, KEY_PATTERN, newSandbox, sandboxCall } from './server.ts'

// The Arena MCP server over stdio, for desktop agents such as Claude Desktop or Claude Code.
// The key comes from the ARENA_API_KEY environment variable that the agent's config sets, never from the model.

const key = process.env.ARENA_API_KEY?.trim() ?? ''
if (!KEY_PATTERN.test(key)) {
  console.error('Set ARENA_API_KEY to a sandbox key: sk_test_<anything>, or pk_test_<anything> for read-only leaderboard tools.')
  process.exit(1)
}

const descriptions = process.env.ARENA_MCP_DESCRIPTIONS === 'terse' ? 'terse' : 'documented'
const server = buildServer(sandboxCall(newSandbox()), () => key, descriptions)
await server.connect(new StdioServerTransport())
