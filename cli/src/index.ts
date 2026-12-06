#!/usr/bin/env -S node --experimental-strip-types --disable-warning=ExperimentalWarning
// Entry point: reads the arguments and hands over to one command.
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { generate } from './commands/generate.ts'
import { scaffold } from './commands/new.ts'
import { preview } from './commands/preview.ts'
import { validate } from './commands/validate.ts'

const HELP = `arena-docs: tools for the Arena docs site

  arena-docs generate                 build or refresh API reference pages from the spec
  arena-docs new <type> <slug>        scaffold a guide, how-to or release-note
  arena-docs validate                 check metadata, links, terms and spec sync
  arena-docs preview [--port 3000]    start the docs site locally

Options
  --docs <dir>    arena-docs folder (default: $ARENA_DOCS_DIR, else ../arena-docs)
  --spec <file>   OpenAPI file (default: <docs>/openapi/arena.json)
  --terms <file>  terminology file (default: cli/terms.json)
  --help          show this text`

async function main(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: { docs: { type: 'string' }, spec: { type: 'string' }, terms: { type: 'string' }, port: { type: 'string' }, help: { type: 'boolean' } },
  })
  const [command, ...rest] = positionals
  if (values.help || !command) {
    console.log(HELP)
    return values.help ? 0 : 1
  }
  const docs = resolve(values.docs ?? process.env.ARENA_DOCS_DIR ?? '../arena-docs')
  if (!existsSync(join(docs, 'lib/nav.ts'))) throw new Error(`${docs} does not look like the docs site (no lib/nav.ts). Use --docs <dir>.`)
  const spec = resolve(values.spec ?? join(docs, 'openapi/arena.json'))
  const terms = resolve(values.terms ?? join(dirname(fileURLToPath(import.meta.url)), '../terms.json'))

  if (command === 'generate') return generate(docs, spec)
  if (command === 'validate') return validate(docs, spec, terms)
  if (command === 'preview') return preview(docs, values.port ?? '3000')
  if (command === 'new') {
    if (rest.length !== 2) throw new Error('Usage: arena-docs new <type> <slug>')
    return scaffold(docs, rest[0], rest[1])
  }
  throw new Error(`Unknown command "${command}". Run arena-docs --help.`)
}

// Exit codes: 0 success, 1 validation errors, 2 the command could not run.
main(process.argv.slice(2)).then(
  (code) => (process.exitCode = code),
  (error: Error) => {
    console.error(`arena-docs: ${error.message}`)
    process.exitCode = 2
  },
)
