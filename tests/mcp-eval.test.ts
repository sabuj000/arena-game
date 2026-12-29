import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { score } from '../mcp/eval/run.ts'
import { inputFor, TOOLS } from '../mcp/tools.ts'
import { z } from 'zod'

// Checks the eval itself, without calling a model.

const tasks = JSON.parse(readFileSync(new URL('../mcp/eval/tasks.json', import.meta.url), 'utf8')).tasks as {
  id: string
  ask: string
  expect: { tool: string; args: Record<string, unknown> }
  also?: { tool: string }[]
}[]

test('every expected tool exists', () => {
  const names = new Set(TOOLS.map((t) => t.name))
  for (const task of tasks) {
    assert.ok(names.has(task.expect.tool), `${task.id}: ${task.expect.tool}`)
    for (const alt of task.also ?? []) assert.ok(names.has(alt.tool), `${task.id}: ${alt.tool}`)
  }
})

test('every expected argument is a real input of that tool', () => {
  for (const task of tasks) {
    const tool = TOOLS.find((t) => t.name === task.expect.tool)!
    for (const name of Object.keys(task.expect.args)) assert.ok(name in tool.input, `${task.id}: ${tool.name} has no ${name}`)
  }
})

test('scoring: right tool and args, wrong args, wrong tool, ID lookup first', () => {
  const t02 = tasks.find((t) => t.id === 't02')!
  assert.deepEqual(score(t02 as never, { tool: 'get_leaderboard_top', args: { leaderboard_id: 'memory_weekly', limit: 5 } }), { toolRight: true, argsRight: true, lookedUpFirst: false })
  assert.deepEqual(score(t02 as never, { tool: 'get_leaderboard_top', args: { leaderboard_id: 'weekly', limit: 5 } }), { toolRight: true, argsRight: false, lookedUpFirst: false })
  assert.deepEqual(score(t02 as never, { tool: 'get_player', args: {} }), { toolRight: false, argsRight: false, lookedUpFirst: false })
  // The same rule for every leaderboard task, in both description sets.
  for (const id of ['t01', 't02', 't03', 't09', 't16']) {
    const task = tasks.find((t) => t.id === id)!
    assert.deepEqual(score(task as never, { tool: 'list_leaderboards', args: {} }), { toolRight: true, argsRight: true, lookedUpFirst: true }, id)
  }
  // Not for tasks that have nothing to do with leaderboards.
  const t11 = tasks.find((t) => t.id === 't11')!
  assert.equal(score(t11 as never, { tool: 'list_leaderboards', args: {} }).toolRight, false)
})

test('terse inputs carry no hints but keep the rules; documented inputs keep their hints', () => {
  for (const tool of TOOLS) {
    const terse = z.toJSONSchema(z.object(inputFor(tool, 'terse'))) as { properties: Record<string, { description?: string }> }
    const documented = z.toJSONSchema(z.object(inputFor(tool, 'documented'))) as { properties: Record<string, { description?: string }> }
    for (const [name, prop] of Object.entries(terse.properties)) {
      assert.equal(prop.description, undefined, `${tool.name}.${name} still has a hint`)
      assert.ok(documented.properties[name].description, `${tool.name}.${name} has no documented hint`)
    }
  }
  const refund = TOOLS.find((t) => t.name === 'refund_purchase')!
  assert.equal(z.object(inputFor(refund, 'terse')).safeParse({ purchase_id: 'pur_1', reason: 'bad' }).success, false)
})

test('no task copies an example phrase from a tool description, so the eval does not grade its own hints', () => {
  // Multi-word example phrases only; a quoted sample name such as NovaKnight is fine to reuse.
  const phrases = TOOLS.flatMap((t) => [...t.documented.matchAll(/"([^"]+)"/g)].map((m) => m[1].toLowerCase())).filter((p) => p.includes(' '))
  for (const task of tasks) {
    for (const phrase of phrases) assert.ok(!task.ask.toLowerCase().includes(phrase), `${task.id} contains "${phrase}"`)
  }
})
