// new: scaffold a page from a template and add it to the navigation.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { read, today } from '../lib/files.ts'
import { addNavItem } from '../lib/nav.ts'

const TEMPLATES = join(dirname(fileURLToPath(import.meta.url)), '../../templates')

// For each type: where the page goes, and which navigation group lists it.
export const TYPES: Record<string, { folder: string; group: string }> = {
  guide: { folder: 'guides', group: 'Guides' },
  'how-to': { folder: 'how-to', group: 'How-to' },
  'release-note': { folder: 'changelog', group: 'Release notes' },
}

// "refund-a-purchase" -> "Refund a purchase"
const titleFrom = (slug: string): string => slug[0].toUpperCase() + slug.slice(1).replace(/-/g, ' ')

export function scaffold(docs: string, type: string, slug: string, log: (line: string) => void = console.log): number {
  const target = TYPES[type]
  if (!target) throw new Error(`Unknown type "${type}". Use one of: ${Object.keys(TYPES).join(', ')}`)
  // A strict pattern also stops a slug such as "../x" from writing outside the docs folder.
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) throw new Error('The slug must be lowercase words joined by hyphens, for example refund-a-purchase')

  const route = `/docs/${target.folder}/${slug}`
  const file = join(docs, 'app', route, 'page.mdx')
  if (existsSync(file)) throw new Error(`${file} already exists. Nothing was changed.`)

  const title = titleFrom(slug)
  const values: Record<string, string> = { title, date: today() }
  const page = read(join(TEMPLATES, `${type}.mdx`)).replace(/\{\{(\w+)\}\}/g, (all, key) => values[key] ?? all)

  const navFile = join(docs, 'lib/nav.ts')
  const nav = addNavItem(read(navFile), target.group, title, route) // work this out before writing anything

  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, page)
  writeFileSync(navFile, nav)
  log(`created  app${route}/page.mdx`)
  log(`updated  lib/nav.ts (group "${target.group}")`)
  log('Replace the TODO text. validate fails while any TODO is left.')
  return 0
}
