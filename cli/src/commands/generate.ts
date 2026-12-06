// generate: one reference page per operation in the spec.
// plan() works out what every file should contain without writing anything.
// generate writes that plan; validate compares the plan with what is on disk.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { findPages, read, REFERENCE_DIR, today } from '../lib/files.ts'
import { operationRoute, setOperationGroup } from '../lib/nav.ts'
import { readRegions } from '../lib/regions.ts'
import { renderPage } from '../lib/render.ts'
import { listOperations, loadSpec } from '../lib/spec.ts'

export type PlannedFile = { file: string; current: string | null; next: string }
export type Plan = { files: PlannedFile[]; orphans: string[] }

const reviewDate = (source: string): string | null => source.match(/last_reviewed: '(\d{4}-\d{2}-\d{2})'/)?.[1] ?? null

export function plan(docs: string, specFile: string, date: string = today()): Plan {
  const spec = loadSpec(specFile)
  const operations = listOperations(spec)

  const files: PlannedFile[] = operations.map((info) => {
    const file = join(docs, 'app', operationRoute(info), 'page.mdx')
    const current = existsSync(file) ? read(file) : null
    const regions = current === null ? new Map<string, string>() : readRegions(current, relative(docs, file))
    // Keep the old date if nothing else changed, so running generate twice changes nothing.
    const oldDate = current === null ? null : reviewDate(current)
    const unchanged = oldDate !== null && renderPage(spec, info, oldDate, regions) === current
    return { file, current, next: unchanged ? (current as string) : renderPage(spec, info, date, regions) }
  })

  const navFile = join(docs, 'lib/nav.ts')
  const nav = read(navFile)
  files.push({ file: navFile, current: nav, next: setOperationGroup(nav, operations) })

  // Pages left over from operations that are no longer in the spec.
  const wanted = new Set(files.map((f) => f.file))
  const orphans = findPages(join(docs, REFERENCE_DIR)).filter((f) => !wanted.has(f))
  return { files, orphans }
}

export const changed = (p: Plan): PlannedFile[] => p.files.filter((f) => f.current !== f.next)
export const shortName = (docs: string, file: string): string => relative(docs, file).split(sep).join('/')

export function generate(docs: string, specFile: string, log: (line: string) => void = console.log): number {
  // The whole plan is built first. If any page has damaged markers, nothing is written.
  const result = plan(docs, specFile)
  const updates = changed(result)
  for (const { file, current, next } of updates) {
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, next)
    log(`${current === null ? 'created' : 'updated'}  ${shortName(docs, file)}`)
  }
  // Orphans are reported, never deleted: they may hold hand-written text.
  for (const file of result.orphans) log(`orphan   ${shortName(docs, file)} (not in the spec; move any text you need, then delete it)`)
  log(updates.length ? `${updates.length} file(s) written.` : 'Everything is already up to date.')
  return 0
}
