import { useCallback, useRef, useState } from 'react'

const PREFIX = 'demo-erp.columns.'
const MIN_COLUMN_WIDTH = 80
const FIXED_KINDS = new Set(['line', 'action', 'input', 'serial'])
const KINDS = new Set([...FIXED_KINDS, 'key', 'text', 'date', 'amount', 'quantity', 'status'])

function read (tableId) {
  try {
    return JSON.parse(window.localStorage.getItem(PREFIX + tableId)) || {}
  } catch (e) {
    return {}
  }
}

function store (tableId, sizes) {
  try {
    const chosen = Object.entries(sizes).filter(([, size]) => typeof size === 'number')
    window.localStorage.setItem(PREFIX + tableId, JSON.stringify(Object.fromEntries(chosen)))
  } catch (e) {
  }
}

const isShare = (column) => typeof column.width === 'string'
const isFilling = (size) => typeof size === 'string'
const minOf = (column) => {
  if (column.minWidth !== undefined) return column.minWidth
  return FIXED_KINDS.has(column.holds) ? column.width : MIN_COLUMN_WIDTH
}

export function resizes (column, columns) {
  if (FIXED_KINDS.has(column.holds)) return false
  return !(isShare(column) && column.key === columns[columns.length - 1].key)
}

function takeFromRight (columns, next, at, wanted) {
  let found = 0
  for (const c of columns.slice(at + 1)) {
    if (found >= wanted) break
    if (typeof next[c.key] !== 'number' || !resizes(c, columns)) continue
    const given = Math.min(wanted - found, Math.max(0, next[c.key] - minOf(c)))
    next[c.key] -= given
    found += given
  }
  return found
}

function shareSlack (columns, from, dragged, startWidth, tableWidth) {
  const used = columns.reduce((sum, c) => {
    if (c.key === dragged.key) return sum + startWidth
    return sum + (isFilling(from[c.key]) ? minOf(c) : from[c.key])
  }, 0)
  return Math.max(0, Math.floor(tableWidth - used))
}

export function draggedKey (columns, fromWidths, widths) {
  const moved = columns.find((c) => widths.get(c.key) !== fromWidths.get(c.key))
  return moved ? moved.key : null
}

export function resized (columns, { key, sizes, from, fromWidths, tableWidth }, widths) {
  const dragged = columns.find((c) => c.key === key)
  if (!dragged || !resizes(dragged, columns)) return sizes
  const at = columns.indexOf(dragged)
  const startWidth = fromWidths.get(key)
  const delta = widths.get(key) - startWidth
  const next = { ...from }
  const onlyShare = isFilling(from[key]) && columns.filter((c) => isFilling(from[c.key])).length === 1
  if (onlyShare) {
    if (delta > 0) takeFromRight(columns, next, at, delta)
    const nearest = columns.slice(at + 1).find((c) => typeof next[c.key] === 'number' && resizes(c, columns))
    if (delta < 0 && nearest) next[nearest.key] -= delta
    return next
  }
  const slack = shareSlack(columns, from, dragged, startWidth, tableWidth)
  const found = delta > slack ? takeFromRight(columns, next, at, delta - slack) : 0
  next[key] = startWidth + Math.min(delta, slack + found)
  return next
}

function initial (tableId, columns) {
  for (const c of columns) {
    if (!KINDS.has(c.holds)) throw new Error(`Column ${c.key} of ${tableId} does not say what it holds (gridColumns.js).`)
  }
  const shares = columns.filter(isShare)
  if (shares.length === 0) throw new Error(`Grid ${tableId} has no share column, so it cannot fill its area (gridColumns.js).`)
  const saved = read(tableId)
  const sizes = Object.fromEntries(columns.map((c) => [
    c.key,
    resizes(c, columns) && typeof saved[c.key] === 'number' ? saved[c.key] : c.width
  ]))
  const last = shares[shares.length - 1]
  if (!columns.some((c) => isFilling(sizes[c.key]))) sizes[last.key] = last.width
  return sizes
}

export function useColumnWidths (tableId, columns) {
  const signature = columns.map((c) => c.key).join(',')
  const [state, setState] = useState(() => ({ signature, sizes: initial(tableId, columns) }))
  let sizes = state.sizes
  if (state.signature !== signature) {
    sizes = initial(tableId, columns)
    setState({ signature, sizes })
  }
  const tableRef = useRef(null)
  const drag = useRef(null)
  const latest = useRef(sizes)
  latest.current = sizes

  const onResizeStart = useCallback((widths) => {
    const node = tableRef.current && tableRef.current.UNSAFE_getDOMNode()
    const body = node && node.querySelector('[class*=spectrum-Table-body]')
    drag.current = { from: latest.current, fromWidths: widths, tableWidth: (body || node)?.clientWidth ?? 0 }
  }, [])

  const onResize = useCallback((widths) => {
    const step = drag.current
    if (!step) return
    step.key = step.key || draggedKey(columns, step.fromWidths, widths)
    if (!step.key) return
    setState((s) => ({ ...s, sizes: resized(columns, { ...step, sizes: s.sizes }, widths) }))
  }, [columns])

  const onResizeEnd = useCallback(() => {
    drag.current = null
    setState((s) => {
      store(tableId, s.sizes)
      return s
    })
  }, [tableId])

  const columnProps = useCallback((key) => {
    const column = columns.find((c) => c.key === key)
    return { allowsResizing: resizes(column, columns), minWidth: minOf(column), width: sizes[key] }
  }, [columns, sizes])

  return { tableProps: { ref: tableRef, onResizeStart, onResize, onResizeEnd }, columnProps }
}
