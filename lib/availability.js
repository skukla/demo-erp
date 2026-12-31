const { openQty } = require('./orders')
const { LOW_STOCK_THRESHOLD, stockStatus } = require('./stock-status')

function commitsStock (order) {
  return order.header !== 'canceled' && !order.invoice
}

function committedBySku (orders) {
  const committed = new Map()
  for (const order of orders) {
    if (!commitsStock(order)) continue
    for (const line of order.lines || []) {
      const open = openQty(line)
      if (open > 0) committed.set(line.sku, (committed.get(line.sku) || 0) + open)
    }
  }
  return committed
}

function openOrdersFor (orders, skus) {
  const wanted = new Set(Array.isArray(skus) ? skus : [skus])
  const rows = []
  for (const order of orders) {
    if (!commitsStock(order)) continue
    const qty = (order.lines || []).filter((l) => wanted.has(l.sku)).reduce((sum, l) => sum + openQty(l), 0)
    if (qty > 0) rows.push({ number: order.number, partnerId: order.partnerId || null, qty, status: order.status, createdAt: order.createdAt })
  }
  return rows.sort((a, b) => (a.number < b.number ? 1 : -1))
}

function withAvailability (product, committed) {
  if (product.type === 'configurable') {
    const variants = Array.isArray(product.variants) ? product.variants.map((v) => withAvailability(v, committed)) : null
    const total = variants ? variants.reduce((sum, v) => sum + v.committed, 0) : 0
    return { ...product, ...(variants ? { variants } : {}), committed: total, available: (product.stock || 0) - total }
  }
  const qty = committed.get(product.sku) || 0
  return { ...product, committed: qty, available: (product.stock || 0) - qty }
}

function withAvailabilityAll (rows, committed) {
  const decorated = rows.map((p) => (p.type === 'configurable' ? p : withAvailability(p, committed)))
  const byParent = new Map()
  for (const p of decorated) {
    if (p.parentSku) byParent.set(p.parentSku, (byParent.get(p.parentSku) || 0) + p.committed)
  }
  return decorated.map((p) => {
    if (p.type !== 'configurable') return p
    const total = byParent.get(p.sku) || 0
    return { ...p, committed: total, available: (p.stock || 0) - total }
  })
}

const DEFAULT_LEAD_TIME_DAYS = 5

function dayAfter (date, days) {
  const d = new Date(date.getTime())
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

function promiseLine ({ sku, available, requested, leadTimeDays, today = new Date() }) {
  const asked = Math.max(1, Math.trunc(Number(requested) || 1))
  const availableNow = Math.trunc(Number(available) || 0)
  const lead = Number(leadTimeDays) > 0 ? Math.trunc(Number(leadTimeDays)) : DEFAULT_LEAD_TIME_DAYS
  const canPromiseNow = availableNow >= asked
  const promiseDate = canPromiseNow ? dayAfter(today, 0) : dayAfter(today, lead)
  return { sku, requested: asked, availableNow, canPromiseNow, promiseDate, leadTimeDays: lead }
}

module.exports = { LOW_STOCK_THRESHOLD, stockStatus, commitsStock, committedBySku, openOrdersFor, withAvailability, withAvailabilityAll, DEFAULT_LEAD_TIME_DAYS, promiseLine }
