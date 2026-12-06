import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { generate } from '../src/commands/generate.ts'
import { scaffold } from '../src/commands/new.ts'
import { collect, validate } from '../src/commands/validate.ts'
import { makeDocs, page, TERMS, write } from './helpers.ts'

const quiet = () => {}
const terms = JSON.parse(readFileSync(TERMS, 'utf8'))

function ready() {
  const site = makeDocs()
  generate(site.docs, site.spec, quiet)
  return site
}
const errors = (site: { docs: string; spec: string }) => collect(site.docs, site.spec, terms).filter((p) => p.level === 'error').map((p) => p.message)

test('a freshly generated site passes', () => {
  const site = ready()
  assert.deepEqual(errors(site), [])
  assert.equal(validate(site.docs, site.spec, TERMS, quiet), 0)
})

test('finds broken links and anchors, ignoring code', () => {
  const site = ready()
  write(site.docs, 'app/page.mdx', page('# Home\n\n[a](/docs/nope) [b](/docs/api/reference/players/create-a-player#nope) [c](other)\n\n`[d](/docs/in-code)`'))
  const found = errors(site)
  assert.equal(found.length, 3)
  assert.equal(validate(site.docs, site.spec, TERMS, quiet), 1)
})

test('finds bad metadata', () => {
  const site = ready()
  write(site.docs, 'app/page.mdx', page('# Home', "  last_reviewed: '2026-02-30',\n"))
  assert.match(errors(site).join(), /not a real/)
  write(site.docs, 'app/page.mdx', '# No metadata')
  assert.match(errors(site).join(), /missing `export const metadata`/)
})

test('a missing review date is a warning on old pages and an error on scaffolded ones', () => {
  const site = ready()
  write(site.docs, 'app/page.mdx', page('# Home', ''))
  assert.deepEqual(errors(site), [])
  write(site.docs, 'app/page.mdx', page('# Home', "  doc_type: 'guide',\n"))
  assert.match(errors(site).join(), /no last_reviewed/)
})

test('banned terms fail, context-dependent terms only warn', () => {
  const site = ready()
  write(site.docs, 'app/page.mdx', page('# Home\n\nThe leader board shows each user.'))
  const found = collect(site.docs, site.spec, terms)
  assert.deepEqual(found.map((p) => [p.level, p.line]), [['error', 9], ['warning', 9]])
})

test('finds reference pages that differ from the spec', () => {
  const site = ready()
  const json = JSON.parse(readFileSync(site.spec, 'utf8'))
  json.paths['/players'].post.summary = 'Register a player'
  writeFileSync(site.spec, JSON.stringify(json))
  const found = errors(site).join('\n')
  assert.match(found, /missing\. Run/)
  assert.match(found, /out of sync/) // the nav
  assert.match(found, /no operation in the spec/)
})

test('a hand edit outside the markers counts as out of sync', () => {
  const site = ready()
  const file = join(site.docs, 'app/docs/api/reference/players/create-a-player/page.mdx')
  writeFileSync(file, readFileSync(file, 'utf8').replace('# Create a player', '# Make a player'))
  assert.match(errors(site).join(), /out of sync/)
})

test('a scaffolded page fails until its TODOs are replaced, and is never overwritten', () => {
  const site = ready()
  scaffold(site.docs, 'how-to', 'refund-a-purchase', quiet)
  assert.deepEqual(errors(site), ['unfinished TODO text'])
  assert.match(readFileSync(join(site.docs, 'lib/nav.ts'), 'utf8'), /title: 'How-to'/)
  assert.throws(() => scaffold(site.docs, 'how-to', 'refund-a-purchase', quiet), /already exists/)
  assert.throws(() => scaffold(site.docs, 'how-to', '../escape', quiet), /slug/)
})
