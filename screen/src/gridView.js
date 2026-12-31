const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

function compare (a, b) {
  if (typeof a === 'number' && typeof b === 'number') return a - b
  return collator.compare(String(a ?? ''), String(b ?? ''))
}

function haystack (row, fields) {
  return fields
    .map((read) => read(row))
    .filter((value) => value !== null && value !== undefined && value !== '')
    .join(' ')
    .toLowerCase()
}

export function applyView (rows, view = {}) {
  const { fields = [], values = {}, text = '', sort = {} } = view
  const all = rows || []
  const words = text.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const found = words.length === 0
    ? all
    : all.filter((row) => {
      const searchable = haystack(row, fields)
      return words.every((word) => searchable.includes(word))
    })
  const read = sort.column && values[sort.column]
  if (!read) return found
  const sorted = [...found].sort((a, b) => compare(read(a), read(b)))
  return sort.direction === 'descending' ? sorted.reverse() : sorted
}
