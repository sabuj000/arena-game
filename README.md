# Arena game

A demo for the fictional **Arena** gaming API ([docs](https://github.com/sabuj000/arena-docs)). It has three parts:

| Part | What it is |
| --- | --- |
| `sdk/` | A zero-dependency TypeScript SDK generated from `openapi/arena.json` (28 operations, 6 resources). Retries on network errors, 429 and 500, and reuses one idempotency key across retries. |
| `sandbox/` | A working implementation of the whole API that runs in the browser (or Node) over JSON state. Real games call Arena from a server; this exists so the demo needs no backend. |
| `game/` and `components/` | A game hub. One player, inventory, shop and profile are shared by every game, and each game has its own leaderboards. The games are *Arena Reflex* (reaction) and *Memory sequence* (repeat a growing pattern), *Word scramble* (unscramble words against the clock), *Tile merge* (a turn-based sliding puzzle) and *Connect Four* (one player against the system, or two players on one device). |

## How the game uses the API

| Action in the game | API calls |
| --- | --- |
| Pick a name | `POST /players` (errors: `invalid_display_name`, `display_name_taken`) |
| Start a ranked match | `GET /players` (find RivalBot), `POST /matches`, `POST /matches/{id}/start` |
| Use a booster pack | `POST /players/{id}/inventory/consume` |
| Finish a round | `POST /matches/{id}/end`, `POST /leaderboards/{id}/scores` (weekly and lifetime), `POST .../achievements/{id}/unlock`, `POST .../inventory/grants` (coins) |
| Leaderboard | `GET /leaderboards/{id}/entries`, `GET /leaderboards/{id}/players/{player_id}` |
| Shop | `POST /purchases` (test tokens), `GET /purchases`, `POST /purchases/{id}/refund`, `GET /players/{id}/entitlements` |

## Add a game

1. Write a pure, seeded engine in `game/<id>/` with tests.
2. Add the game to `game/registry.ts` with two leaderboards: `best` keeps the highest score, `total` adds scores up. Add both to `sandbox/catalog.ts`.
3. Write a component that takes `GameProps` and register it in `components/games/index.ts`. It calls `closeMatch` with a `Report` to submit the result.

`tests/registry.test.ts` checks that every game has its leaderboards and a component.

The Arena Reflex engine (`game/reflex/engine.ts`) is pure and seeded, so a round is reproducible and tested without a browser.

## Use the SDK

```ts
import { Arena } from './sdk/index.ts'
import { createSandbox } from './sandbox/sandbox.ts'
import { memoryStorage } from './sandbox/store.ts'

const sandbox = createSandbox({ storage: memoryStorage() })
const arena = new Arena({ apiKey: 'sk_test_demo', fetch: sandbox.fetch })

const player = await arena.players.create({ display_name: 'Nova' })
await arena.leaderboards.submitScore('weekly', { player_id: player.id, score: 2400 })
```

Against a real server, omit `fetch` and set `baseUrl`.

## Develop

```
npm install
npm run dev         # play at http://localhost:3000
npm run gen:sdk     # regenerate the SDK after the spec changes
npm test            # sandbox, SDK and spec contract tests
npm run typecheck
```

The contract test checks that the sandbox implements every operation in the spec, returns the documented success status and response fields, and can produce every documented error code with its status.

Sandbox test credentials: keys `sk_test_*` (all operations) and `pk_test_*` (list leaderboards, entries, list achievements); payment tokens `tok_test_success` and `tok_test_declined`.

## MCP server for AI agents

`mcp/` exposes the Arena sandbox to AI agents over [MCP](https://modelcontextprotocol.io): leaderboards, players, scores, inventory and refunds as ten tools. The key is checked before any tool runs and never passed by the agent, and `npm run eval:mcp` measures whether better tool descriptions help an agent pick the right tool. See [mcp/README.md](mcp/README.md).

## Docs CLI (`arena-docs`)

A small TypeScript CLI for the [Arena docs site](https://github.com/sabuj000/arena-docs). It has no runtime dependencies: Node 22 runs the TypeScript directly.

**Why:** reference pages written by hand fall behind the spec, and broken links and inconsistent terms are easy to miss in review. The CLI builds reference pages from the spec and gives CI one command that fails when something is wrong.

### Install

Clone this repository and `arena-docs` side by side. You need Node 22.6 or later.

```
git clone https://github.com/sabuj000/arena-game
git clone https://github.com/sabuj000/arena-docs
cd arena-game
npm install
npm link        # optional: puts `arena-docs` on your PATH (macOS and Linux)
```

Without `npm link`, use `npm run arena-docs -- <command>`.

### Commands

| Command | What it does |
| --- | --- |
| `arena-docs generate` | Writes one reference page per operation to `app/docs/api/reference/` and lists them in `lib/nav.ts` |
| `arena-docs new <type> <slug>` | Scaffolds a `guide`, `how-to` or `release-note` and adds it to the navigation |
| `arena-docs validate` | Checks metadata, internal links, terminology and spec sync |
| `arena-docs preview` | Starts the docs site locally (run `npm install` in `arena-docs` first) |

### Examples

```
arena-docs generate --docs ../arena-docs
arena-docs new how-to refund-a-purchase
arena-docs validate
arena-docs preview --port 3001
```

`--docs` defaults to `$ARENA_DOCS_DIR`, then `../arena-docs`. `--spec` and `--terms` override the spec and the [terminology file](cli/terms.json). With `npm run`, relative paths start from this repository.

Exit codes: `0` passed, `1` validation errors, `2` the command could not run.

### Rules worth knowing

- Page front matter is the site's `export const metadata` block: `title`, `description` and `last_reviewed`.
- A missing `last_reviewed` is an error on pages the CLI created, and a warning on older pages.
- In a generated page, only text between the `hand-written` markers survives regeneration. Keep `##` headings in the `notes` section, not in `intro`, or the docs site's spec check misreads the page.
- `generate` sets `last_reviewed` to today when a page's generated content changes.
- `generate` never deletes a page. It reports pages whose operation left the spec.
- The spec has no parameter descriptions, so generated pages state only types, limits and error statuses.

A tour of the code is in [cli/WALKTHROUGH.md](cli/WALKTHROUGH.md).

## Browser console

`node scripts/build-playground.mjs <dir>` turns the sandbox into plain JavaScript and lists the spec's operations, for a static page that sends requests to the sandbox. Re-run it after any sandbox or spec change. The page lives in sabuj000/Portfolio (`arena-api.html`).

## See also

[Bannerwake](https://github.com/sabuj000/realm-rts) (first called Realm RTS) is another game by the same author: an original real-time strategy game that runs in the browser, with 10 campaign levels, free play and save codes that carry a player's game between devices. [Play it here](https://sabuj000.github.io/realm-rts/). It is a separate project and doesn't use the Arena API.
