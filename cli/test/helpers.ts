// A tiny throwaway docs site, built around this repo's copy of the spec.
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '../..')
export const TERMS = join(root, 'cli/terms.json')

export function page(body: string, extra = "  last_reviewed: '2026-01-01',\n"): string {
  return `export const metadata = {\n  title: 'Home',\n  description: 'A test page.',\n${extra}}\n\n${body}\n`
}

export function write(docs: string, file: string, text: string): void {
  mkdirSync(dirname(join(docs, file)), { recursive: true })
  writeFileSync(join(docs, file), text)
}

export function makeDocs(): { docs: string; spec: string } {
  const docs = mkdtempSync(join(tmpdir(), 'arena-docs-test-'))
  write(docs, 'lib/nav.ts', "export const nav = [\n  {\n    title: 'Guides',\n    items: [\n    ],\n  },\n]\n")
  write(docs, 'app/page.mdx', page('# Home'))
  mkdirSync(join(docs, 'openapi'), { recursive: true })
  cpSync(join(root, 'openapi/arena.json'), join(docs, 'openapi/arena.json'))
  return { docs, spec: join(docs, 'openapi/arena.json') }
}
