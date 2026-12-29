import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { createSandbox } from '../sandbox/sandbox.ts'
import type { Sandbox } from '../sandbox/sandbox.ts'
import { memoryStorage } from '../sandbox/store.ts'
import { registerArenaTools } from './tools.ts'
import type { ArenaCall, DescriptionSet } from './tools.ts'

// Builds the Arena MCP server on top of the sandbox. The sandbox is fictional: nothing here reaches a real service.

export const SERVER_INFO = { name: 'arena-sandbox', version: '0.1.0' }

/** Same rule as the sandbox: sk_test_ keys can do everything, pk_test_ keys only the publishable reads. */
export const KEY_PATTERN = /^(sk|pk)_test_\S+$/

export function sandboxCall(sandbox: Sandbox): ArenaCall {
  return (request, apiKey) => sandbox.call({ ...request, headers: { authorization: `Bearer ${apiKey}` } })
}

export function newSandbox(): Sandbox {
  return createSandbox({ storage: memoryStorage() })
}

export function buildServer(call: ArenaCall, getKey: (authToken: string | undefined) => string, set: DescriptionSet = 'documented'): McpServer {
  const server = new McpServer(SERVER_INFO, {
    instructions:
      'Tools for the Arena sandbox, a fictional game API: leaderboards, players, inventory and purchases. ' +
      'Look up IDs before acting on them. Ask the user before refund_purchase; it cannot be undone.',
  })
  registerArenaTools(server, call, getKey, set)
  return server
}
