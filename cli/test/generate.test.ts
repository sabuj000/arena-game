import assert from 'node:assert/strict'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { changed, generate, plan } from '../src/commands/generate.ts'
import { listOperations, loadSpec } from '../src/lib/spec.ts'
import { makeDocs } from './helpers.ts'

const quiet = () => {}
const PAGE = 'app/docs/api/reference/players/create-a-player/page.mdx'

test('creates one page per operation and lists each in the nav', () => {
  const { docs, spec } = makeDocs()
  generate(docs, spec, quiet)
  const operations = listOperations(loadSpec(spec))
  const nav = readFileSync(join(docs, 'lib/nav.ts'), 'utf8')
  for (const o of operations) {
    assert.ok(existsSync(join(docs, `app/docs/api/reference/${o.resource}/${o.slug}/page.mdx`)))
    assert.ok(nav.includes(`/docs/api/reference/${o.resource}/${o.slug}'`))
  }
  const page = readFileSync(join(docs, PAGE), 'utf8')
  assert.match(page, /<Endpoint method="POST" path="\/v1\/players" \/>/)
  assert.match(page, /name: 'display_name', type: 'string', required: true/)
  assert.match(page, /name: 'display_name_taken', type: '409'/)
})

test('running twice changes nothing, even on a later day', () => {
  const { docs, spec } = makeDocs()
  generate(docs, spec, quiet)
  assert.deepEqual(changed(plan(docs, spec, '2099-01-01')), [])
})

test('keeps hand-written text when the spec changes', () => {
  const { docs, spec } = makeDocs()
  generate(docs, spec, quiet)
  const file = join(docs, PAGE)
  writeFileSync(file, readFileSync(file, 'utf8').replace('{/* hand-written:end notes */}', () => 'My note with $& symbols.\n{/* hand-written:end notes */}'))
  const json = JSON.parse(readFileSync(spec, 'utf8'))
  json.paths['/players'].post.requestBody.content['application/json'].schema.properties.display_name.maxLength = 32
  writeFileSync(spec, JSON.stringify(json))
  generate(docs, spec, quiet)
  const page = readFileSync(file, 'utf8')
  assert.match(page, /My note with \$& symbols\./)
  assert.match(page, /Maximum length 32/)
})

test('writes nothing when a marker is damaged', () => {
  const { docs, spec } = makeDocs()
  generate(docs, spec, quiet)
  const file = join(docs, PAGE)
  const damaged = readFileSync(file, 'utf8').replace('{/* hand-written:end notes */}', 'precious text')
  writeFileSync(file, damaged)
  assert.throws(() => generate(docs, spec, quiet), /no end marker/)
  assert.equal(readFileSync(file, 'utf8'), damaged)
})

test('reports a page for a removed operation without deleting it', () => {
  const { docs, spec } = makeDocs()
  generate(docs, spec, quiet)
  const json = JSON.parse(readFileSync(spec, 'utf8'))
  delete json.paths['/players'].post
  writeFileSync(spec, JSON.stringify(json))
  generate(docs, spec, quiet)
  assert.equal(plan(docs, spec).orphans.length, 1)
  assert.ok(existsSync(join(docs, PAGE)))
})
