// Small helpers for reading the docs site.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

// Where generated pages live, relative to the docs repository.
export const REFERENCE_DIR = 'app/docs/api/reference'

export function findPages(dir: string): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) return findPages(full)
    return entry.name === 'page.mdx' ? [full] : []
  })
}

// <docs>/app/docs/webhooks/page.mdx -> /docs/webhooks
export function routeOf(docs: string, file: string): string {
  return '/' + relative(join(docs, 'app'), file).split(sep).slice(0, -1).join('/')
}

// Windows checkouts can use CRLF line endings, so normalise them.
export const read = (file: string): string => readFileSync(file, 'utf8').replace(/\r\n/g, '\n')

export const today = (): string => new Date().toISOString().slice(0, 10)
