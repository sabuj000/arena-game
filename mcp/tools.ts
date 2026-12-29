import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { ApiRequest, ApiResponse } from '../sandbox/server.ts'

// The Arena tools an AI agent can call. Each tool maps to one Arena API operation in openapi/arena.json.
//
// Every tool comes in two description sets:
// - terse: the operation summary from the spec and bare inputs with no hints. This is what a server
//   auto-generated from openapi/arena.json ships, since the spec's parameters have no descriptions.
// - documented: written for the agent, the way you'd write API docs for a developer: when to use it,
//   what it returns, the ID formats, which key it needs, what not to use it for, and a hint per input.
// npm run eval:mcp measures how often an agent picks the right tool with each set.

export type DescriptionSet = 'terse' | 'documented'

/** Calls the Arena API with the caller's key. The key comes from the connection, never from tool arguments. */
export type ArenaCall = (request: Omit<ApiRequest, 'headers'>, apiKey: string) => ApiResponse

type Shape = Record<string, z.ZodType>

export type ToolDef = {
  name: string
  title: string
  operation: string // METHOD /path, as in openapi/arena.json
  terse: string
  documented: string
  input: Shape
  readOnly: boolean
  destructive: boolean
  toRequest: (args: Record<string, unknown>) => Omit<ApiRequest, 'headers'>
}

const playerId = z.string().describe('Player ID, starts with plr_, for example plr_1001')
const leaderboardId = z.string().describe('Leaderboard ID, for example weekly or lifetime. Call list_leaderboards for all IDs.')
const limit = z.number().int().min(1).max(100).optional().describe('How many results to return, 1 to 100. Default 25.')
const enc = encodeURIComponent

const get = (path: string, query: Record<string, unknown> = {}): Omit<ApiRequest, 'headers'> => ({
  method: 'GET',
  path,
  query: Object.fromEntries(Object.entries(query).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)])),
  body: undefined,
})
const post = (path: string, body: Record<string, unknown>): Omit<ApiRequest, 'headers'> => ({
  method: 'POST',
  path,
  query: {},
  body: Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined)),
})

export const TOOLS: ToolDef[] = [
  {
    name: 'list_leaderboards',
    title: 'List leaderboards',
    operation: 'GET /leaderboards',
    terse: 'List leaderboards',
    documented:
      'List every leaderboard with its ID, name, sort order and update mode (best score, latest score, or running sum). ' +
      'Use it to find a leaderboard ID before reading rankings or submitting a score. Works with a secret (sk_) or publishable (pk_) key.',
    input: {},
    readOnly: true,
    destructive: false,
    toRequest: () => get('/leaderboards'),
  },
  {
    name: 'get_leaderboard_top',
    title: 'Top of a leaderboard',
    operation: 'GET /leaderboards/{leaderboard_id}/entries',
    terse: 'List entries',
    documented:
      'Get the ranked entries of one leaderboard, best first: rank, player ID, display name and score. ' +
      'Use it for "who is winning", "top 10" or "show the rankings". For one player\'s rank, use get_player_rank instead. ' +
      'Works with a secret (sk_) or publishable (pk_) key. Error: leaderboard_not_found (404).',
    input: { leaderboard_id: leaderboardId, limit },
    readOnly: true,
    destructive: false,
    toRequest: (a) => get(`/leaderboards/${enc(String(a.leaderboard_id))}/entries`, { limit: a.limit }),
  },
  {
    name: 'get_player_rank',
    title: "A player's rank",
    operation: 'GET /leaderboards/{leaderboard_id}/players/{player_id}',
    terse: 'Retrieve a player entry',
    documented:
      "Get one player's rank and score on one leaderboard. Use it for \"where does this player stand\" or \"what rank is plr_1001\". " +
      'Needs the player ID; if you only have a name, call find_player_by_name first. ' +
      'Errors: entry_not_found (404) when the player has no score on that board, leaderboard_not_found (404).',
    input: { leaderboard_id: leaderboardId, player_id: playerId },
    readOnly: true,
    destructive: false,
    toRequest: (a) => get(`/leaderboards/${enc(String(a.leaderboard_id))}/players/${enc(String(a.player_id))}`),
  },
  {
    name: 'find_player_by_name',
    title: 'Find a player by name',
    operation: 'GET /players',
    terse: 'List players',
    documented:
      'Find players by exact display name (case-sensitive), or list players newest first when no name is given. ' +
      'Use it to turn a name like "NovaKnight" into a player ID (plr_...). Optional status filter: active or suspended. Needs a secret (sk_) key.',
    input: {
      display_name: z.string().optional().describe('Exact display name to match, for example NovaKnight'),
      status: z.enum(['active', 'suspended']).optional().describe('Only players with this status'),
      limit,
    },
    readOnly: true,
    destructive: false,
    toRequest: (a) => get('/players', { display_name: a.display_name, status: a.status, limit: a.limit }),
  },
  {
    name: 'get_player',
    title: 'Get a player',
    operation: 'GET /players/{player_id}',
    terse: 'Retrieve a player',
    documented:
      "Get one player's profile by ID: display name, status (active or suspended), metadata and creation time. " +
      'Does not include scores, items or purchases; use get_player_rank, get_player_inventory or list_purchases for those. ' +
      'Needs a secret (sk_) key. Error: player_not_found (404).',
    input: { player_id: playerId },
    readOnly: true,
    destructive: false,
    toRequest: (a) => get(`/players/${enc(String(a.player_id))}`),
  },
  {
    name: 'create_player',
    title: 'Create a player',
    operation: 'POST /players',
    terse: 'Create a player',
    documented:
      'Create a new player with a display name of 3 to 24 characters (letters, numbers, spaces, - or _). Names are unique, ignoring case. ' +
      'Use it only when asked to add or register a player, not to look one up. Needs a secret (sk_) key. ' +
      'Errors: display_name_taken (409), invalid_display_name (422).',
    input: {
      display_name: z.string().min(3).max(24).describe('The new player name, 3 to 24 characters'),
    },
    readOnly: false,
    destructive: false,
    toRequest: (a) => post('/players', { display_name: a.display_name }),
  },
  {
    name: 'submit_score',
    title: 'Submit a score',
    operation: 'POST /leaderboards/{leaderboard_id}/scores',
    terse: 'Submit a score',
    documented:
      'Record a score for a player on a leaderboard and return their new rank. What is kept depends on the board: ' +
      'best score, latest score, or a running sum (see list_leaderboards). Score is a whole number of 0 or more. ' +
      'Needs a secret (sk_) key. Errors: invalid_score (422), player_suspended (422), player_not_found (404), leaderboard_not_found (404).',
    input: {
      leaderboard_id: leaderboardId,
      player_id: playerId,
      score: z.number().int().min(0).describe('The score, a whole number of 0 or more'),
    },
    readOnly: false,
    destructive: false,
    toRequest: (a) =>
      post(`/leaderboards/${enc(String(a.leaderboard_id))}/scores`, { player_id: a.player_id, score: a.score }),
  },
  {
    name: 'get_player_inventory',
    title: "A player's items",
    operation: 'GET /players/{player_id}/inventory',
    terse: 'List a player inventory',
    documented:
      'List the items a player holds and how many of each, for example coins or booster packs. ' +
      'Use it for "what does this player own". For what they paid for, use list_purchases. Needs a secret (sk_) key. Error: player_not_found (404).',
    input: { player_id: playerId },
    readOnly: true,
    destructive: false,
    toRequest: (a) => get(`/players/${enc(String(a.player_id))}/inventory`),
  },
  {
    name: 'list_purchases',
    title: 'List purchases',
    operation: 'GET /purchases',
    terse: 'List purchases',
    documented:
      'List purchases newest first, optionally for one player and by status: pending, succeeded, failed or refunded. ' +
      'Each purchase has an ID (pur_...) needed to refund it. Use it before refund_purchase to find the right purchase. Needs a secret (sk_) key.',
    input: {
      player_id: z.string().optional().describe('Only this player\'s purchases, for example plr_1001'),
      status: z.enum(['pending', 'succeeded', 'failed', 'refunded']).optional().describe('Only purchases with this status'),
      limit,
    },
    readOnly: true,
    destructive: false,
    toRequest: (a) => get('/purchases', { player_id: a.player_id, status: a.status, limit: a.limit }),
  },
  {
    name: 'refund_purchase',
    title: 'Refund a purchase',
    operation: 'POST /purchases/{purchase_id}/refund',
    terse: 'Refund a purchase',
    documented:
      'Refund one succeeded purchase made in the last 14 days and take back the items it granted. This cannot be undone. ' +
      'Confirm the purchase ID with the user first; find it with list_purchases. Reason: customer_request, fraud or other. ' +
      'Needs a secret (sk_) key. Errors: purchase_already_refunded (409), purchase_not_refundable (409), purchase_not_found (404).',
    input: {
      purchase_id: z.string().describe('Purchase ID, starts with pur_'),
      reason: z.enum(['customer_request', 'fraud', 'other']).optional().describe('Why the purchase is refunded. Default other.'),
    },
    readOnly: false,
    destructive: true,
    toRequest: (a) => post(`/purchases/${enc(String(a.purchase_id))}/refund`, { reason: a.reason }),
  },
]

/** The inputs for a description set. Terse drops every input hint and keeps the rules (types, limits, enums). */
export function inputFor(tool: ToolDef, set: DescriptionSet): Shape {
  if (set === 'documented') return tool.input
  return Object.fromEntries(Object.entries(tool.input).map(([name, schema]) => [name, schema.meta({ description: undefined })]))
}

/** Registers every Arena tool on an MCP server. The key for each call comes from getKey, not from the agent. */
export function registerArenaTools(server: McpServer, call: ArenaCall, getKey: (authToken: string | undefined) => string, set: DescriptionSet = 'documented'): void {
  for (const tool of TOOLS) {
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: set === 'documented' ? tool.documented : tool.terse,
        inputSchema: inputFor(tool, set),
        annotations: { readOnlyHint: tool.readOnly, destructiveHint: tool.destructive, openWorldHint: false },
      },
      async (args: Record<string, unknown>, extra: { authInfo?: { token: string } }) => {
        const response = call(tool.toRequest(args), getKey(extra.authInfo?.token))
        const text = JSON.stringify(response.body, null, 2)
        return { content: [{ type: 'text' as const, text }], isError: response.status >= 400 }
      },
    )
  }
}
