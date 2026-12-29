import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { score } from '../mcp/eval/run.ts'
import { TOOLS } from '../mcp/tools.ts'

// Checks the eval itself, without calling a model.

const tasks = JSON.parse(readFileSync(new URL('../mcp/eval/tasks.json', import.meta.url), 'utf8')).tasks as {
  id: string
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

test('scoring: right tool and args, wrong args, wrong tool, accepted alternative', () => {
  const task = tasks.find((t) => t.id === 't02')!
  assert.deepEqual(score(task as never, { tool: 'get_leaderboard_top', args: { leaderboard_id: 'memory_weekly', limit: 5 } }), { toolRight: true, argsRight: true })
  assert.deepEqual(score(task as never, { tool: 'get_leaderboard_top', args: { leaderboard_id: 'weekly', limit: 5 } }), { toolRight: true, argsRight: false })
  assert.deepEqual(score(task as never, { tool: 'get_player', args: {} }), { toolRight: false, argsRight: false })
  assert.deepEqual(score(task as never, { tool: 'list_leaderboards', args: {} }), { toolRight: true, argsRight: true })
})
