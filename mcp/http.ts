import { fileURLToPath } from 'node:url'
import { createServer } from 'node:http'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { buildServer, KEY_PATTERN, newSandbox, sandboxCall } from './server.ts'
import type { DescriptionSet } from './tools.ts'

// The Arena MCP server over Streamable HTTP, for agents that connect by URL.
//
// The key check happens HERE, before the request reaches MCP. A request with no valid key never
// lists or calls a tool. The tools then read the key from the connection (authInfo), so an agent
// cannot pass a different key, or a player ID it isn't allowed to see, as a tool argument.
// This is the gap the FastAPI MCP docs warn about: route-level auth does not protect MCP tools.

export type HttpOptions = { port?: number; host?: string; descriptions?: DescriptionSet }

type AuthedRequest = IncomingMessage & { auth?: { token: string; clientId: string; scopes: string[] } }

function deny(res: ServerResponse, status: number, code: string, message: string): void {
  res.writeHead(status, { 'Content-Type': 'application/json', 'WWW-Authenticate': 'Bearer realm="arena-sandbox"' })
  res.end(JSON.stringify({ error: { code, message } }))
}

export function startHttpServer(options: HttpOptions = {}): Promise<Server> {
  const host = options.host ?? '127.0.0.1'
  const port = options.port ?? 8787
  const sandbox = newSandbox()
  const call = sandboxCall(sandbox)

  const server = createServer(async (req: AuthedRequest, res) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? host}`)
    if (url.pathname !== '/mcp') return deny(res, 404, 'not_found', 'The MCP endpoint is /mcp.')

    // 1. Authenticate before MCP sees the request.
    const match = /^Bearer (\S+)$/.exec(req.headers.authorization ?? '')
    if (!match || !KEY_PATTERN.test(match[1])) {
      return deny(res, 401, 'invalid_api_key', 'Send Authorization: Bearer sk_test_... (or pk_test_... for read-only leaderboard tools).')
    }
    req.auth = { token: match[1], clientId: 'arena-sandbox-client', scopes: [match[1].startsWith('sk_') ? 'secret' : 'publishable'] }

    // 2. A fresh MCP server per request (stateless). The sandbox data is shared for the life of the process.
    const mcp = buildServer(call, (token) => token ?? '', options.descriptions)
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
    res.on('close', () => {
      transport.close()
      mcp.close()
    })
    try {
      await mcp.connect(transport)
      await transport.handleRequest(req, res)
    } catch (error) {
      if (!res.headersSent) deny(res, 500, 'internal_error', error instanceof Error ? error.message : 'Unknown error')
    }
  })

  return new Promise((resolve) => server.listen(port, host, () => resolve(server)))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 8787)
  const descriptions = process.env.ARENA_MCP_DESCRIPTIONS === 'terse' ? 'terse' : 'documented'
  startHttpServer({ port, descriptions }).then(() => {
    console.log(`Arena MCP server (sandbox) on http://127.0.0.1:${port}/mcp, ${descriptions} tool descriptions`)
    console.log('Connect with the header Authorization: Bearer sk_test_<anything>')
  })
}
