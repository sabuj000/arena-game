// Edits lib/nav.ts in the docs site. Generated entries sit between two comment lines,
// so everything else in the file is left exactly as it was.
import type { OperationInfo } from './spec.ts'

const START = '  // arena-docs:operations:start (generated, do not edit)'
const END = '  // arena-docs:operations:end'

export const operationRoute = (info: OperationInfo): string => `/docs/api/reference/${info.resource}/${info.slug}`

const quote = (text: string): string => `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
const item = (title: string, href: string): string => `      { title: ${quote(title)}, href: ${quote(href)} },`

// The last "]" at the start of a line closes the nav array.
function insertBeforeArrayEnd(source: string, block: string): string {
  const at = source.lastIndexOf('\n]')
  if (at === -1) throw new Error('lib/nav.ts: could not find the end of the nav array')
  return `${source.slice(0, at)}\n${block}${source.slice(at)}`
}

export function setOperationGroup(source: string, operations: OperationInfo[]): string {
  const block = [START, '  {', "    title: 'API operations',", '    items: [', ...operations.map((o) => item(o.op.summary, operationRoute(o))), '    ],', '  },', END].join('\n')
  const from = source.indexOf(START)
  if (from === -1) return insertBeforeArrayEnd(source, block)
  const to = source.indexOf(END, from)
  if (to === -1) throw new Error('lib/nav.ts: the generated block has no end line')
  return source.slice(0, from) + block + source.slice(to + END.length)
}

// Adds one page to a group, creating the group if it does not exist.
export function addNavItem(source: string, group: string, title: string, href: string): string {
  if (source.includes(`href: ${quote(href)}`)) return source
  const at = source.indexOf(`title: ${quote(group)},`)
  if (at === -1) {
    return insertBeforeArrayEnd(source, ['  {', `    title: ${quote(group)},`, '    items: [', item(title, href), '    ],', '  },'].join('\n'))
  }
  const close = source.indexOf('\n    ],', at)
  if (close === -1) throw new Error(`lib/nav.ts: could not find the end of the "${group}" group`)
  return `${source.slice(0, close)}\n${item(title, href)}${source.slice(close)}`
}
