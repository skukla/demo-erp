import { money } from '../money'

export function priceText (product) {
  if (product.type !== 'configurable') return money(product.listPrice)
  const range = product.priceRange
  if (!range) return '—'
  if (range.min === range.max) return money(range.min)
  return `${money(range.min)} – ${money(range.max).replace(/^[A-Z]{3}\s*/, '')}`
}

export function variantText (attributes) {
  return (attributes || []).map((a) => a.value).filter(Boolean).join(' · ')
}

export function kindText (product) {
  if (product.type === 'configurable') {
    return `Configurable · ${product.variantCount === 1 ? '1 variant' : `${product.variantCount || 0} variants`}`
  }
  return product.parentSku ? 'Variant' : 'Simple'
}

export function withEdit (product, patch) {
  if (!patch.warehouses) return { ...product, ...patch }
  const quantities = new Map(patch.warehouses.map((w) => [w.code, w.quantity]))
  const warehouses = product.warehouses.map((w) => (quantities.has(w.code) ? { ...w, quantity: quantities.get(w.code) } : w))
  return { ...product, warehouses, stock: warehouses.reduce((sum, w) => sum + w.quantity, 0) }
}

export function withAnswer (row, answer) {
  if (row.type !== 'configurable') return { ...row, ...answer, saving: undefined }
  return { ...row, name: answer.name, updatedAt: answer.updatedAt, saving: undefined }
}

export function withVariantTotals (parent, variants) {
  const prices = variants.map((v) => v.listPrice)
  return {
    ...parent,
    variants,
    stock: variants.reduce((sum, v) => sum + v.stock, 0),
    variantCount: variants.length,
    priceRange: prices.length ? { min: Math.min(...prices), max: Math.max(...prices) } : null
  }
}
