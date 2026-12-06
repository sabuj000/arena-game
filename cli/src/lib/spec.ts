// Reads the OpenAPI spec and turns it into a flat list of operations.
// Only the parts of OpenAPI that Arena uses are typed here.
import { readFileSync } from 'node:fs'

export type Schema = {
  $ref?: string
  type?: string | string[]
  const?: string
  enum?: string[]
  default?: unknown
  minimum?: number
  maximum?: number
  minLength?: number
  maxLength?: number
  maxProperties?: number
  required?: string[]
  properties?: Record<string, Schema>
  items?: Schema
}

type Content = { content?: { 'application/json'?: { schema?: Schema } } }

export type Operation = {
  summary: string
  tags: string[]
  parameters?: { name: string; in: string; required?: boolean; schema: Schema }[]
  requestBody?: Content
  responses: Record<string, Content>
  'x-error-codes'?: { code: string; status: number }[]
  'x-key-types'?: string[]
}

export type Spec = {
  paths: Record<string, Record<string, Operation>>
  components: { schemas: Record<string, Schema> }
}

export type OperationInfo = {
  method: string // "POST"
  path: string // "/players/{player_id}"
  resource: string // "players", from the first tag
  slug: string // "create-a-player", from the summary
  op: Operation
}

export const slugify = (text: string): string => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')

export const loadSpec = (file: string): Spec => JSON.parse(readFileSync(file, 'utf8')) as Spec

export function listOperations(spec: Spec): OperationInfo[] {
  const seen = new Set<string>()
  const list: OperationInfo[] = []
  for (const [path, methods] of Object.entries(spec.paths)) {
    for (const [method, op] of Object.entries(methods)) {
      const info = { method: method.toUpperCase(), path, resource: slugify(op.tags[0]), slug: slugify(op.summary), op }
      // Two operations with the same page address would overwrite each other, so stop early.
      const key = `${info.resource}/${info.slug}`
      if (seen.has(key)) throw new Error(`Two operations would use the page ${key}. Give them different summaries in the spec.`)
      seen.add(key)
      list.push(info)
    }
  }
  return list
}

// "#/components/schemas/Player" -> the Player schema, plus its name.
export function resolve(spec: Spec, schema: Schema): { name: string | null; schema: Schema } {
  if (!schema.$ref) return { name: null, schema }
  const name = schema.$ref.split('/').pop() as string
  const target = spec.components.schemas[name]
  if (!target) throw new Error(`The spec has no schema called ${name}`)
  return { name, schema: target }
}
