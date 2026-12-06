// Hand-written sections. Anything between a start and end marker belongs to the writer
// and is carried over when a page is generated again.
//
//   {/* hand-written:start notes */}
//   your text
//   {/* hand-written:end notes */}

export const REGION_NAMES = ['intro', 'notes'] as const

export const startMarker = (name: string): string => `{/* hand-written:start ${name} */}`
export const endMarker = (name: string): string => `{/* hand-written:end ${name} */}`

const ANY_MARKER = /\{\/\* hand-written:(start|end) ([\w-]+) \*\/\}/g

// Returns the text of each region. Throws instead of guessing when markers are damaged,
// because guessing could silently delete someone's writing.
export function readRegions(source: string, file: string): Map<string, string> {
  const regions = new Map<string, string>()
  let open: { name: string; from: number } | null = null
  for (const match of source.matchAll(ANY_MARKER)) {
    const [marker, kind, name] = match
    if (!(REGION_NAMES as readonly string[]).includes(name)) throw new Error(`${file}: unknown hand-written section "${name}"`)
    if (kind === 'start') {
      if (open) throw new Error(`${file}: section "${open.name}" is not closed before "${name}" starts`)
      if (regions.has(name)) throw new Error(`${file}: section "${name}" appears twice`)
      open = { name, from: match.index + marker.length }
    } else {
      if (!open || open.name !== name) throw new Error(`${file}: end marker for "${name}" has no matching start`)
      regions.set(name, source.slice(open.from, match.index).replace(/^\n+|\n+$/g, ''))
      open = null
    }
  }
  if (open) throw new Error(`${file}: section "${open.name}" has no end marker`)
  for (const name of REGION_NAMES) if (!regions.has(name)) throw new Error(`${file}: the "${name}" markers are missing`)
  return regions
}

export function writeRegion(name: string, text: string): string {
  return [startMarker(name), ...(text ? [text] : []), endMarker(name)].join('\n')
}
