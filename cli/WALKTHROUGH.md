# How the CLI works

Read the files in this order. Each section ends with questions an interviewer might ask.

## 1. `src/index.ts`: the entry point

`util.parseArgs` (built into Node) splits the arguments into options and positionals. `main` picks a command and returns an exit code. All thrown errors are caught in one place at the bottom.

- **Why no CLI framework?** Four commands do not justify a dependency.
- **Why `process.exitCode` and not `process.exit()`?** Node can finish flushing output before it stops.
- **Why exit codes 1 and 2?** CI can tell "the docs are wrong" from "the tool could not run".

## 2. `src/lib/spec.ts`: reading the spec

`listOperations` flattens `paths` into a list. The resource comes from the first tag and the page slug from the summary, because the spec has no `operationId`. `resolve` follows a `$ref` to a named schema.

- **What if two summaries collide?** It throws, so one page cannot silently overwrite another.
- **Trade-off:** renaming a summary moves the page. The old one is reported as an orphan.

## 3. `src/lib/render.ts`: spec to MDX

A pure function: spec, operation, date and hand-written text go in, page text comes out. It uses the site's own `Endpoint`, `ParamTable` and `Snippets` components.

- **Why pure?** It is easy to test, and `validate` can reuse it.
- **Why are descriptions so plain?** The spec has none, and the tool does not invent them.
- **Why is the request table above `## Response`?** The docs site's `check-spec.mjs` reads the first table before the first `##` as the request.

## 4. `src/lib/regions.ts`: protecting hand-written text

A regular expression finds start and end markers. Anything unexpected (unknown name, duplicate, missing end) throws.

- **Why fail instead of repairing?** A wrong guess deletes someone's writing.

## 5. `src/commands/generate.ts`: plan, then write

`plan` computes the new content of every file without touching the disk. `generate` writes only the files that differ.

- **Why split them?** `validate` calls the same `plan`, so "in sync" has one definition.
- **How is it idempotent?** If a page renders identically with its old date, the old date stays.
- **Is it atomic?** Not fully. Damaged markers stop it before any write, but a disk error part way through could leave some files written. Git makes that recoverable.

## 6. `src/lib/nav.ts`: editing a source file safely

Generated entries sit between two comment lines. Only that block is replaced.

- **Limit:** this is text editing, not TypeScript parsing, and it assumes the current layout of `nav.ts`. It throws if it cannot find its anchor.

## 7. `src/commands/new.ts`: scaffolding

Reads a template, replaces `{{title}}` and `{{date}}`, writes the page and adds it to the nav. The slug pattern also blocks paths such as `../x`.

## 8. `src/commands/validate.ts`: the checks

Each check returns a list of problems. Code is replaced with spaces before link and term checks, which keeps line numbers correct.

- **Why warnings as well as errors?** "user" and "product" are sometimes right. A check that cries wolf gets switched off.
- **Limit:** regular expressions do not fully parse MDX. A real parser (remark) would be more exact, at the cost of dependencies.
- **Overlap:** the docs site already has its own check scripts. This command adds terminology, review dates and generated-page sync.

## 9. `src/commands/preview.ts`

Runs `npm run dev` in the docs folder. The port is checked first because Windows needs a shell to run npm.

## 10. Tests and CI

`cli/test/` builds a temporary docs site for each test, using Node's built-in test runner. `.github/workflows/docs-validate.yml` checks out both repositories and runs the CLI on every pull request.

- **Known gap:** that workflow runs on pull requests to `arena-game`. A pull request in `arena-docs` is not validated by this CLI until a similar step is added there.
