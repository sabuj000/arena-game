import { fileURLToPath } from 'node:url'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { z } from 'zod'
import { inputFor, TOOLS } from '../tools.ts'
import type { DescriptionSet } from '../tools.ts'

// Does a better tool description make an agent pick the right tool?
//
// For each task in tasks.json, the model sees the Arena tools and the user's request, and must call one tool.
// We run every task with both description sets (terse = spec summary and bare inputs, documented = written
// for agents) and score the first tool call: right tool, and right values for the arguments that matter.
//
// Scoring rule, the same for both sets: looking up a valid ID before using it is a correct first step.
// So list_leaderboards counts as right for any task whose tool takes a leaderboard_id.
//
// Runs use temperature 0.7, so repeated runs show how consistent the model is, not one fixed answer.
//
// Needs GROQ_API_KEY (free plan) or any OpenAI-compatible endpoint:
//   EVAL_BASE_URL (default https://api.groq.com/openai/v1), EVAL_MODEL (default openai/gpt-oss-20b),
//   EVAL_RUNS (default 5), EVAL_TEMPERATURE (default 0.7),
//   EVAL_REASONING_EFFORT (default low, sent only to gpt-oss models; keeps each call small for free-plan daily limits).

type Expect = { tool: string; args: Record<string, unknown> }
type Task = { id: string; ask: string; expect: Expect; also?: Expect[] }
type Call = { tool: string | null; args: Record<string, unknown> }
type Row = { task: string; set: DescriptionSet; run: number; called: Call; toolRight: boolean; argsRight: boolean; lookedUpFirst: boolean }

const tasks: Task[] = JSON.parse(readFileSync(new URL('./tasks.json', import.meta.url), 'utf8')).tasks
const settings = {
  key: process.env.GROQ_API_KEY?.trim() ?? '',
  url: process.env.EVAL_BASE_URL?.trim() || 'https://api.groq.com/openai/v1',
  model: process.env.EVAL_MODEL?.trim() || 'openai/gpt-oss-20b',
  runs: Number(process.env.EVAL_RUNS ?? 5),
  temperature: Number(process.env.EVAL_TEMPERATURE ?? 0.7),
  reasoningEffort: process.env.EVAL_REASONING_EFFORT?.trim() || 'low',
}

const SYSTEM =
  'You are an assistant connected to the Arena game API through tools. Call exactly one tool: the best first step for the request. ' +
  'If you need an ID you do not have, call the tool that finds it first.'

function toolsFor(set: DescriptionSet) {
  return TOOLS.map((t) => {
    const { $schema, ...parameters } = z.toJSONSchema(z.object(inputFor(t, set))) as Record<string, unknown>
    return { type: 'function', function: { name: t.name, description: set === 'documented' ? t.documented : t.terse, parameters } }
  })
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const MAX_WAIT_MS = 120_000 // longer than this means a daily limit, not a busy minute
let pace = 1500 // gap between calls; grows to whatever Groq asks for, so we stop hitting the limit on every call

async function ask(task: Task, set: DescriptionSet): Promise<Call> {
  for (let attempt = 0; attempt < 5; attempt++) {
    let res: Response
    try {
      res = await fetch(`${settings.url}/chat/completions`, {
        method: 'POST',
        signal: AbortSignal.timeout(60_000),
        headers: { Authorization: `Bearer ${settings.key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: settings.model,
          temperature: settings.temperature,
          ...(settings.model.includes('gpt-oss') ? { reasoning_effort: settings.reasoningEffort } : {}),
          tool_choice: 'required',
          tools: toolsFor(set),
          messages: [
            { role: 'system', content: SYSTEM },
            { role: 'user', content: task.ask },
          ],
        }),
      })
    } catch (error) {
      // A timeout or a dropped connection (ECONNRESET, DNS hiccup) is worth another try.
      if (error instanceof Error && (error.name === 'TimeoutError' || error.message === 'fetch failed')) {
        const why = error.name === 'TimeoutError' ? 'no answer in 60 s' : `connection dropped (${(error.cause as { code?: string } | undefined)?.code ?? 'network error'})`
        process.stdout.write(`  ${why}, trying again in ${5 * (attempt + 1)} s\n`)
        await sleep(5000 * (attempt + 1))
        continue
      }
      throw error
    }
    if (res.status === 429 || res.status >= 500) {
      const asked = Number(res.headers.get('retry-after') ?? 0)
      const wait = asked * 1000 || 5000 * (attempt + 1)
      if (wait > MAX_WAIT_MS) {
        throw new Error(
          `Groq asks to wait ${Math.round(wait / 1000)} s (${res.status}), so a free-plan limit for ${settings.model} is used up for now. ` +
            'Progress is saved: run the same command again later to continue from here.',
        )
      }
      process.stdout.write(`  ${res.status === 429 ? 'rate limit' : `server error ${res.status}`}, waiting ${Math.round(wait / 1000)} s\n`)
      if (res.status === 429) pace = Math.max(pace, wait)
      await sleep(wait)
      continue
    }
    if (!res.ok) throw new Error(`${res.status} ${await res.text()}`)
    const data = (await res.json()) as { choices: { message: { tool_calls?: { function: { name: string; arguments: string } }[] } }[] }
    const call = data.choices[0]?.message?.tool_calls?.[0]
    if (!call) return { tool: null, args: {} }
    let args: Record<string, unknown> = {}
    try {
      args = JSON.parse(call.function.arguments || '{}')
    } catch {
      // Unparseable arguments count as wrong arguments.
    }
    return { tool: call.function.name, args }
  }
  throw new Error('The model stayed busy after 5 tries. Wait a minute and run again.')
}

const same = (a: unknown, b: unknown) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase()

const takesLeaderboard = (tool: string) => 'leaderboard_id' in (TOOLS.find((t) => t.name === tool)?.input ?? {})

export function score(task: Task, called: Call): { toolRight: boolean; argsRight: boolean; lookedUpFirst: boolean } {
  // Rule for both sets: checking leaderboard IDs before using one is a correct first step.
  if (called.tool === 'list_leaderboards' && task.expect.tool !== 'list_leaderboards' && takesLeaderboard(task.expect.tool)) {
    return { toolRight: true, argsRight: true, lookedUpFirst: true }
  }
  const options = [task.expect, ...(task.also ?? [])]
  const hit = options.find((o) => o.tool === called.tool)
  if (!hit) return { toolRight: false, argsRight: false, lookedUpFirst: false }
  return { toolRight: true, argsRight: Object.entries(hit.args).every(([k, v]) => same(called.args[k], v)), lookedUpFirst: false }
}

async function main() {
  if (!settings.key) {
    console.error('Set GROQ_API_KEY (free at console.groq.com) in .env.local, then run npm run eval:mcp again.')
    process.exit(1)
  }
  // Progress is saved after every call, so a run stopped by a free-plan limit continues where it left off.
  mkdirSync(new URL('./runs/', import.meta.url), { recursive: true })
  const progressFile = new URL('./runs/progress.json', import.meta.url)
  const sameSettings = (p: { model: string; runs: number; temperature: number; reasoningEffort?: string }) =>
    p.model === settings.model && p.runs === settings.runs && p.temperature === settings.temperature && p.reasoningEffort === settings.reasoningEffort
  let rows: Row[] = []
  if (existsSync(progressFile)) {
    const saved = JSON.parse(readFileSync(progressFile, 'utf8'))
    if (sameSettings(saved)) {
      rows = saved.rows
      console.log(`Continuing a saved run: ${rows.length} calls already done.`)
    }
  }
  const total = tasks.length * 2 * settings.runs
  for (let run = 1; run <= settings.runs; run++) {
    for (const task of tasks) {
      for (const set of ['terse', 'documented'] as DescriptionSet[]) {
        if (rows.some((r) => r.run === run && r.task === task.id && r.set === set)) continue
        const called = await ask(task, set)
        rows.push({ task: task.id, set, run, called, ...score(task, called) })
        writeFileSync(progressFile, JSON.stringify({ model: settings.model, runs: settings.runs, temperature: settings.temperature, reasoningEffort: settings.reasoningEffort, rows }) + '\n')
        process.stdout.write(`\r${rows.length}/${total} calls `)
        await sleep(pace)
      }
    }
  }
  console.log('\n')

  const summary = (['terse', 'documented'] as DescriptionSet[]).map((set) => {
    const mine = rows.filter((r) => r.set === set)
    const pct = (n: number) => Math.round((1000 * n) / mine.length) / 10
    return {
      set,
      calls: mine.length,
      rightTool: pct(mine.filter((r) => r.toolRight).length),
      rightToolAndArgs: pct(mine.filter((r) => r.toolRight && r.argsRight).length),
      lookedUpIdFirst: pct(mine.filter((r) => r.lookedUpFirst).length),
    }
  })
  console.table(summary)
  for (const set of ['terse', 'documented'] as DescriptionSet[]) {
    const misses = rows.filter((r) => r.set === set && !(r.toolRight && r.argsRight))
    const counts = new Map<string, number>()
    for (const m of misses) {
      const wrongArgs = m.toolRight ? ` ${JSON.stringify(m.called.args)}` : ''
      const key = `${m.task}→${m.called.tool ?? 'none'}${wrongArgs}`
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    if (counts.size) console.log(`${set} misses (of ${settings.runs} runs):`, [...counts].map(([k, n]) => `${k} ×${n}`).join(', '))
  }

  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')
  const file = new URL(`./runs/${stamp}.json`, import.meta.url)
  writeFileSync(file, JSON.stringify({ model: settings.model, runs: settings.runs, temperature: settings.temperature, reasoningEffort: settings.reasoningEffort, summary, rows }, null, 2) + '\n')
  rmSync(progressFile, { force: true })
  console.log(`Saved ${file.pathname}`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
