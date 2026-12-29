import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { startHttpServer } from '../mcp/http.ts'
import { TOOLS } from '../mcp/tools.ts'
import openapi from '../openapi/arena.json' with { type: 'json' }

let server: Server
let base: string

before(async () => {
  server = await startHttpServer({ port: 0 })
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`
})
after(() => server.close())

async function connect(key: string): Promise<Client> {
  const client = new Client({ name: 'arena-test', version: '1.0.0' })
  await client.connect(new StreamableHTTPClientTransport(new URL(base), { requestInit: { headers: { Authorization: `Bearer ${key}` } } }))
  return client
}

const text = (result: unknown) => JSON.parse(((result as { content: { text: string }[] }).content)[0].text)

test('no key: the request is refused before MCP, so no tool can be listed', async () => {
  const res = await fetch(base, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
  })
  assert.equal(res.status, 401)
  assert.equal((await res.json()).error.code, 'invalid_api_key')
})

test('a made-up key is refused the same way', async () => {
  await assert.rejects(connect('live_key_123'))
})

test('every tool maps to an operation in the spec', () => {
  const ops = new Set<string>()
  for (const [path, item] of Object.entries(openapi.paths)) for (const method of Object.keys(item)) ops.add(`${method.toUpperCase()} ${path}`)
  for (const tool of TOOLS) assert.ok(ops.has(tool.operation), `${tool.name}: ${tool.operation} is not in openapi/arena.json`)
})

test('no tool takes an API key or token as an argument', () => {
  for (const tool of TOOLS) {
    for (const name of Object.keys(tool.input)) assert.doesNotMatch(name, /key|token|auth/i, `${tool.name} takes ${name}`)
  }
})

test('a secret key can list tools, create a player, score and read the rank', async () => {
  const client = await connect('sk_test_mcp')
  const { tools } = await client.listTools()
  assert.deepEqual(tools.map((t) => t.name).sort(), TOOLS.map((t) => t.name).sort())
  assert.equal(tools.find((t) => t.name === 'refund_purchase')?.annotations?.destructiveHint, true)

  const player = text(await client.callTool({ name: 'create_player', arguments: { display_name: 'McpTester' } }))
  assert.match(player.id, /^plr_/)
  const found = text(await client.callTool({ name: 'find_player_by_name', arguments: { display_name: 'McpTester' } }))
  assert.equal(found.data[0].id, player.id)

  const score = text(await client.callTool({ name: 'submit_score', arguments: { leaderboard_id: 'weekly', player_id: player.id, score: 999999 } }))
  assert.equal(score.rank, 1)
  const rank = text(await client.callTool({ name: 'get_player_rank', arguments: { leaderboard_id: 'weekly', player_id: player.id } }))
  assert.equal(rank.rank, 1)
  await client.close()
})

test('a publishable key can read the leaderboard but not players', async () => {
  const client = await connect('pk_test_mcp')
  const top = await client.callTool({ name: 'get_leaderboard_top', arguments: { leaderboard_id: 'weekly', limit: 3 } })
  assert.equal(top.isError, false)
  assert.ok(text(top).data.length <= 3)

  const denied = await client.callTool({ name: 'get_player', arguments: { player_id: 'plr_1001' } })
  assert.equal(denied.isError, true)
  assert.equal(text(denied).error.code, 'insufficient_permissions')
  await client.close()
})

test('API errors come back as tool errors with the Arena error code', async () => {
  const client = await connect('sk_test_mcp')
  const missing = await client.callTool({ name: 'get_player', arguments: { player_id: 'plr_nope' } })
  assert.equal(missing.isError, true)
  assert.equal(text(missing).error.code, 'player_not_found')
  await client.close()
})
