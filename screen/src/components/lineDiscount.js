export const DISCOUNT_COLUMN = { key: 'discount', label: 'Discount', width: 106, align: 'end', holds: 'amount' }

const discountOf = (line) => Number(line && line.discount) || 0

export function discountTotal (lines) {
  return Math.round((lines || []).reduce((sum, l) => sum + discountOf(l), 0) * 100) / 100
}

export function withDiscountColumn (columns, lines) {
  if (!(discountTotal(lines) > 0)) return columns
  const at = columns.findIndex((c) => c.key === 'amount')
  return [...columns.slice(0, at), DISCOUNT_COLUMN, ...columns.slice(at)]
}
